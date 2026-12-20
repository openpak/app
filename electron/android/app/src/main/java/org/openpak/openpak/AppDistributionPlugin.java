package org.openpak.openpak;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppDistribution")
public class AppDistributionPlugin extends Plugin {
    @PluginMethod
    public void getDistribution(PluginCall call) {
        JSObject res = new JSObject();
        res.put("distribution", BuildConfig.IS_PLAY_BUILD ? "play" : "direct");
        res.put("isPlayBuild", BuildConfig.IS_PLAY_BUILD);
        call.resolve(res);
    }
}
