package org.openpak.openpak;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ParentalLockPlugin.class);
        registerPlugin(ConsoleStreamPlugin.class);
        DistributionRegistrar.register(this);
        super.onCreate(savedInstanceState);
    }
}
