package org.openpak.openpak;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppDistribution")
public class AppDistributionPlugin extends Plugin {
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null || text.length() > 4096 || text.toString().trim().isEmpty()) return;
        JSObject payload = new JSObject();
        payload.put("text", text.toString());
        notifyListeners("sharedText", payload, true);
        intent.removeExtra(Intent.EXTRA_TEXT);
    }

    // Before Android 13 the runtime permission alone cannot tell whether
    // the player disabled notifications in the system app settings.
    @PluginMethod
    public void notificationSettings(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    // A public inbox destination only. Never forward a notification or session.
    @PluginMethod
    public void openCommunityInbox(PluginCall call) {
        Intent inbox = new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://community.openpak.org/channels/@me"));
        inbox.setPackage("org.openpak.community");
        try {
            getActivity().startActivity(inbox);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            call.unavailable("Community inbox unavailable");
        }
    }

    @PluginMethod
    public void getDistribution(PluginCall call) {
        JSObject res = new JSObject();
        res.put("distribution", BuildConfig.IS_PLAY_BUILD ? "play" : "direct");
        res.put("isPlayBuild", BuildConfig.IS_PLAY_BUILD);
        res.put("pushConfigured", getContext().getResources().getIdentifier(
            "google_app_id", "string", getContext().getPackageName()) != 0);
        call.resolve(res);
    }
}
