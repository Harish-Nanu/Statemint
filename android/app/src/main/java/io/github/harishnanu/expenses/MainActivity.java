package io.github.harishnanu.expenses;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DownloadsPlugin.class);
        registerPlugin(GoogleDrivePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // The app scales itself to the screen size (src/state/fit.ts), so the
        // phone's font size setting must not enlarge text on top of that.
        bridge.getWebView().getSettings().setTextZoom(100);
        // No pinch zoom either: the layout already fits the screen.
        bridge.getWebView().getSettings().setSupportZoom(false);
        bridge.getWebView().getSettings().setBuiltInZoomControls(false);

        // Back goes through the app first: it closes a popup or goes up a screen
        // (src/state/back.ts). Only when it has nothing to go back to (Home) does
        // the app move to the background, as Android does for a launcher app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript(
                    "(window.statemintBack ? window.statemintBack() : false)",
                    handled -> {
                        if (!"true".equals(handled)) moveTaskToBack(true);
                    }
                );
            }
        });
    }
}
