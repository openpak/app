package org.openpak.openpak;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {
    private static final Set<String> ALLOWED_HOSTS = new HashSet<>(Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    ));
    private static final int MAX_REDIRECTS = 5;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private static boolean isAllowedUrl(String rawUrl) {
        if ("https://staff.openpak.org/api/v1/mobile/app/apk".equals(rawUrl)) return true;
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            URL u = new URL(rawUrl);
            if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
            String host = u.getHost();
            return host != null && ALLOWED_HOSTS.contains(host.toLowerCase(Locale.US));
        } catch (Exception e) {
            return false;
        }
    }

    private static byte[] hexToBytes(String hex) {
        if (hex == null || hex.length() != 64) return null;
        byte[] out = new byte[32];
        for (int i = 0; i < 32; i++) {
            int hi = Character.digit(hex.charAt(i * 2), 16);
            int lo = Character.digit(hex.charAt(i * 2 + 1), 16);
            if (hi < 0 || lo < 0) return null;
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }

    private static byte[] sha256File(File file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buf = new byte[16384];
            int read;
            while ((read = in.read(buf)) != -1) {
                md.update(buf, 0, read);
            }
        }
        return md.digest();
    }

    private File updatesDir() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject res = new JSObject();
        JSArray abis = new JSArray();
        if (Build.SUPPORTED_ABIS != null) {
            for (String abi : Build.SUPPORTED_ABIS) {
                abis.put(abi);
            }
        }
        res.put("abis", abis);
        boolean canInstall = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || getContext().getPackageManager().canRequestPackageInstalls();
        res.put("canInstall", canInstall);
        call.resolve(res);
    }

    @PluginMethod
    public void downloadAndVerify(PluginCall call) {
        final String url = call.getString("url", "");
        final String expectedSha = call.getString("sha256", "");
        final String rawName = call.getString("fileName", "openpak-update.apk");

        if (!isAllowedUrl(url)) {
            call.reject("Update download URL is outside the trusted release host.");
            return;
        }
        final byte[] expectedBytes = hexToBytes(expectedSha != null ? expectedSha.trim() : null);
        if (expectedBytes == null) {
            call.reject("Invalid SHA-256 checksum.");
            return;
        }

        final String baseName = new File(rawName != null ? rawName : "openpak-update.apk").getName()
            .replaceAll("[^a-zA-Z0-9._-]", "_");
        final String safeName = baseName.endsWith(".apk") ? baseName : baseName + ".apk";

        executor.execute(() -> {
            File dir = updatesDir();
            File finalFile = new File(dir, safeName);
            File partFile = new File(dir, "." + safeName + ".part");
            try {
                // Reuse already-staged verified APK if matching digest.
                if (finalFile.exists() && finalFile.isFile()) {
                    byte[] existingHash = sha256File(finalFile);
                    if (MessageDigest.isEqual(existingHash, expectedBytes)) {
                        JSObject done = new JSObject();
                        done.put("filePath", finalFile.getAbsolutePath());
                        done.put("sha256", expectedSha.trim().toLowerCase(Locale.US));
                        call.resolve(done);
                        return;
                    }
                    finalFile.delete();
                }

                HttpURLConnection conn = openTrustedConnection(url);
                try {
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        throw new IOException("Download server responded with HTTP " + code);
                    }
                    long total = conn.getContentLengthLong();
                    MessageDigest md = MessageDigest.getInstance("SHA-256");
                    long received = 0;
                    int lastPct = -1;

                    try (InputStream in = new BufferedInputStream(conn.getInputStream());
                         FileOutputStream out = new FileOutputStream(partFile)) {
                        byte[] buf = new byte[16384];
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            md.update(buf, 0, read);
                            out.write(buf, 0, read);
                            received += read;
                            if (total > 0) {
                                int pct = (int) Math.min(99, (received * 100L) / total);
                                if (pct >= lastPct + 2) {
                                    lastPct = pct;
                                    JSObject ev = new JSObject();
                                    ev.put("progress", pct);
                                    notifyListeners("downloadProgress", ev);
                                }
                            }
                        }
                    }

                    byte[] actual = md.digest();
                    if (!MessageDigest.isEqual(actual, expectedBytes)) {
                        partFile.delete();
                        throw new SecurityException("Update rejected: SHA-256 digest verification failed.");
                    }

                    if (finalFile.exists()) {
                        finalFile.delete();
                    }
                    if (!partFile.renameTo(finalFile)) {
                        throw new IOException("Failed to finalize downloaded APK.");
                    }

                    JSObject progressDone = new JSObject();
                    progressDone.put("progress", 100);
                    notifyListeners("downloadProgress", progressDone);

                    JSObject res = new JSObject();
                    res.put("filePath", finalFile.getAbsolutePath());
                    res.put("sha256", expectedSha.trim().toLowerCase(Locale.US));
                    call.resolve(res);
                } finally {
                    conn.disconnect();
                }
            } catch (Exception err) {
                if (partFile.exists()) {
                    partFile.delete();
                }
                call.reject(err.getMessage() != null ? err.getMessage() : "Failed to download update.");
            }
        });
    }

    private HttpURLConnection openTrustedConnection(String startUrl) throws IOException {
        String current = startUrl;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!isAllowedUrl(current)) {
                throw new SecurityException("Redirected outside trusted release hosts.");
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "OpenPakCommunity-Android");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new IOException("Redirect response missing Location header.");
                }
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects while downloading update.");
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        final String filePath = call.getString("filePath", "");
        final String expectedSha = call.getString("sha256", "");
        final byte[] expectedBytes = hexToBytes(expectedSha != null ? expectedSha.trim() : null);
        if (filePath == null || filePath.isEmpty() || expectedBytes == null) {
            call.reject("Missing staged APK metadata.");
            return;
        }

        executor.execute(() -> {
            try {
                File dir = updatesDir().getCanonicalFile();
                File target = new File(filePath).getCanonicalFile();
                String prefix = dir.getPath() + File.separator;
                if (!target.getPath().startsWith(prefix) || !target.isFile()) {
                    call.reject("Staged APK path is invalid.");
                    return;
                }

                byte[] actual = sha256File(target);
                if (!MessageDigest.isEqual(actual, expectedBytes)) {
                    target.delete();
                    call.reject("Staged APK failed integrity re-verification and was removed.");
                    return;
                }

                android.content.pm.PackageManager pm = getContext().getPackageManager();
                String pkg = getContext().getPackageName();
                android.content.pm.PackageInfo candidate = pm.getPackageArchiveInfo(target.getPath(), android.content.pm.PackageManager.GET_SIGNATURES);
                android.content.pm.PackageInfo installed = pm.getPackageInfo(pkg, android.content.pm.PackageManager.GET_SIGNATURES);
                if (candidate == null || !pkg.equals(candidate.packageName) || candidate.versionCode <= installed.versionCode
                    || candidate.signatures == null || !Arrays.equals(candidate.signatures, installed.signatures)) {
                    target.delete();
                    call.reject("This update does not match the installed app or is not newer.");
                    return;
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(permIntent);
                    JSObject res = new JSObject();
                    res.put("permissionRequired", true);
                    call.resolve(res);
                    return;
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    target
                );
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(installIntent);

                JSObject res = new JSObject();
                res.put("permissionRequired", false);
                call.resolve(res);
            } catch (Exception err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "Unable to launch Android installer.");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
