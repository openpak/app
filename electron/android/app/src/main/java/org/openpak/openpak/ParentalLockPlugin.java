package org.openpak.openpak;

import android.app.KeyguardManager;
import android.view.WindowManager;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ParentalLock")
public class ParentalLockPlugin extends Plugin {
    private BiometricPrompt prompt;

    @PluginMethod
    public void protect(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            int secure = WindowManager.LayoutParams.FLAG_SECURE;
            if (call.getBoolean("enabled", false)) {
                getActivity().getWindow().addFlags(secure);
            } else {
                if (prompt != null) prompt.cancelAuthentication();
                getActivity().getWindow().clearFlags(secure);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void verify(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            KeyguardManager manager = getActivity().getSystemService(KeyguardManager.class);
            if (manager == null || !manager.isDeviceSecure() || prompt != null) {
                call.reject("Enable a device screen lock and try again.");
                return;
            }
            prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getActivity()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationError(int code, CharSequence error) {
                        prompt = null;
                        call.reject("Device verification cancelled or unavailable.");
                    }

                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        prompt = null;
                        call.resolve();
                    }
                });
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Verify to manage parental controls")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                .build());
        });
    }
}
