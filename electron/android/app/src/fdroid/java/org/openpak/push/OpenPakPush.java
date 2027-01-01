package org.openpak.push;

import android.app.*;
import android.content.*;
import android.os.Build;
import android.os.IBinder;
import android.util.AtomicFile;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

/** App-private UnifiedPush distributor. The connector owns decryption and account routing. */
public final class OpenPakPush extends Service {
    private static final String ORIGIN = "https://push.openpak.org/";
    private static final String DISTRIBUTOR = "org.unifiedpush.android.distributor.";
    private static final String CONNECTOR = "org.unifiedpush.android.connector.";
    private static final String CHANNEL = "openpak.push.connection";
    private static final int NOTICE = 46819;

    private static AtomicFile storage(Context c) {
        return new AtomicFile(new File(c.getNoBackupFilesDir(), "openpak-push.properties"));
    }

    private static synchronized Properties read(Context c) throws IOException {
        Properties p = new Properties();
        try (InputStream in = storage(c).openRead()) {
            p.load(in);
        } catch (FileNotFoundException empty) {
            return p;
        }
        return p;
    }

    private static synchronized void write(Context c, Properties p) throws IOException {
        AtomicFile file = storage(c);
        FileOutputStream out = file.startWrite();
        try {
            p.store(out, null);
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            throw e;
        }
    }

    private static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 24 || c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    private static String newTopic() {
        byte[] secret = new byte[32];
        new SecureRandom().nextBytes(secret);
        return "up" + Base64.encodeToString(secret, Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING);
    }

    // Only this app can send registration intents. No endpoint is shared across apps.
    public static final class Receiver extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            String action = i.getAction();
            String token = i.getStringExtra("token");
            Intent service = new Intent(c, OpenPakPush.class);
            try {
                synchronized (OpenPakPush.class) {
                    Properties p = read(c);
                    if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
                        if (p.isEmpty() || !allowed(c)) return;
                    } else {
                        if (token == null || token.isEmpty()) return;
                        if ((DISTRIBUTOR + "UNREGISTER").equals(action)) {
                            if (p.remove(token) == null) return;
                            write(c, p);
                            if (p.isEmpty()) { c.stopService(service); return; }
                        } else if ((DISTRIBUTOR + "REGISTER").equals(action)) {
                            if (!allowed(c)) {
                                c.sendBroadcast(new Intent(CONNECTOR + "TEMP_UNAVAILABLE").setPackage(c.getPackageName())
                                    .putExtra("token", token));
                                return;
                            }
                            if (!p.containsKey(token)) {
                                p.setProperty(token, newTopic());
                                write(c, p);
                            }
                        } else return;
                    }
                    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(service);
                    else c.startService(service);
                    if ((DISTRIBUTOR + "REGISTER").equals(action)) {
                        c.sendBroadcast(new Intent(CONNECTOR + "NEW_ENDPOINT").setPackage(c.getPackageName())
                            .putExtra("token", token).putExtra("endpoint", ORIGIN + p.getProperty(token) + "?up=1"));
                    }
                }
            } catch (IOException | RuntimeException unavailable) {
                if (token != null && (DISTRIBUTOR + "REGISTER").equals(action))
                    c.sendBroadcast(new Intent(CONNECTOR + "TEMP_UNAVAILABLE").setPackage(c.getPackageName()).putExtra("token", token));
            }
        }
    }

    private final Map<String, Stream> streams = new HashMap<>();
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification.Builder builder;
        String label = getApplicationInfo().loadLabel(getPackageManager()).toString();
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "UnifiedPush", NotificationManager.IMPORTANCE_LOW));
            builder = new Notification.Builder(this, CHANNEL);
        } else builder = new Notification.Builder(this);
        Intent settings = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            android.net.Uri.parse("package:" + getPackageName()));
        startForeground(NOTICE, builder.setContentTitle(label).setContentText("OpenPak · UnifiedPush")
            .setSmallIcon(android.R.drawable.stat_notify_sync_noanim).setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this, 0, settings, PendingIntent.FLAG_IMMUTABLE)).build());
        if (!allowed(this)) { stopSelf(); return START_NOT_STICKY; }
        Properties active;
        try { active = read(this); }
        catch (IOException error) { stopSelf(); return START_NOT_STICKY; }
        for (String token : new HashSet<>(streams.keySet())) {
            if (!streams.get(token).topic.equals(active.getProperty(token))) streams.remove(token).cancel();
        }
        for (String token : active.stringPropertyNames()) {
            if (streams.containsKey(token)) continue;
            Stream stream = new Stream(token, active.getProperty(token));
            streams.put(token, stream);
            executor.execute(stream);
        }
        if (active.isEmpty()) { stopSelf(); return START_NOT_STICKY; }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        for (Stream s : streams.values()) s.cancel();
        executor.shutdownNow();
        super.onDestroy();
    }

    private final class Stream implements Runnable {
        final String token, topic;
        volatile boolean stopped;
        volatile HttpsURLConnection connection;
        volatile Thread worker;
        Stream(String token, String topic) { this.token = token; this.topic = topic; }
        void cancel() {
            stopped = true;
            Thread t = worker;
            if (t != null) t.interrupt();
            HttpsURLConnection c = connection;
            if (c != null) executor.execute(c::disconnect);
        }

        @Override public void run() {
            worker = Thread.currentThread();
            int delay = 2;
            SharedPreferences cursors = getSharedPreferences("openpak.push.cursors", MODE_PRIVATE);
            String cursor = Integer.toHexString(topic.hashCode()) + "." + topic.substring(2, 10);
            while (!stopped) {
                if (!allowed(OpenPakPush.this)) { stopSelf(); return; }
                try {
                    String since = cursors.getString(cursor, "all");
                    if (!since.matches("[A-Za-z0-9]{12}")) since = "all";
                    connection = (HttpsURLConnection) new URL(ORIGIN + topic + "/json?since=" + since).openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setUseCaches(false);
                    connection.setConnectTimeout(10000);
                    connection.setReadTimeout(75000);
                    if (stopped) return;
                    if (connection.getResponseCode() != 200) throw new IOException();
                    try (BufferedReader in = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while (!stopped && (line = in.readLine()) != null) {
                            if (!allowed(OpenPakPush.this)) { stopSelf(); return; }
                            if (line.length() > 16384) throw new IOException();
                            JSONObject event = new JSONObject(line);
                            if (!topic.equals(event.optString("topic"))) continue;
                            delay = 2;
                            String id = event.optString("id");
                            if (!"message".equals(event.optString("event")) || !"base64".equals(event.optString("encoding"))
                                || !id.matches("[A-Za-z0-9]{12}") || id.equals(cursors.getString(cursor, ""))) continue;
                            byte[] data = Base64.decode(event.getString("message"), Base64.DEFAULT);
                            if (data.length > 4096 || stopped || !topic.equals(read(OpenPakPush.this).getProperty(token))) return;
                            sendBroadcast(new Intent(CONNECTOR + "MESSAGE").setPackage(getPackageName())
                                .putExtra("token", token).putExtra("id", id).putExtra("bytesMessage", data));
                            cursors.edit().putString(cursor, id).apply();
                        }
                    }
                } catch (Exception offline) {
                    // URLs are private. Retry without recording exceptions or endpoints.
                } finally {
                    if (connection != null) connection.disconnect();
                    connection = null;
                }
                try { Thread.sleep(1000L * delay + ThreadLocalRandom.current().nextInt(1000)); }
                catch (InterruptedException done) { return; }
                delay = Math.min(120, delay * 2);
            }
        }
    }
}
