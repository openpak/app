package org.openpak.openpak;

import com.getcapacitor.BridgeActivity;

final class DistributionRegistrar {
    private DistributionRegistrar() {}

    static void register(BridgeActivity activity) {
        activity.registerPlugin(AppDistributionPlugin.class);
        activity.registerPlugin(AppUpdaterPlugin.class);
    }
}
