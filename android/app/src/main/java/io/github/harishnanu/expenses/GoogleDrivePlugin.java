package io.github.harishnanu.expenses;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Google sign-in for Drive sync (plan N1). Google Play services shows its own
 * account picker and keeps the grant; Google knows the app by its package name
 * and signing key (the Android OAuth client in the Statemint Cloud project).
 * Only the drive.file permission is asked for: files Statemint created.
 */
@CapacitorPlugin(name = "GoogleDrive")
public class GoogleDrivePlugin extends Plugin {

    private static final String DRIVE_FILE = "https://www.googleapis.com/auth/drive.file";

    private ActivityResultLauncher<IntentSenderRequest> picker;
    private PluginCall waiting;

    @Override
    public void load() {
        picker = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall call = waiting;
                waiting = null;
                if (call == null) return;
                if (result.getResultCode() != Activity.RESULT_OK) {
                    call.reject("Sign-in was cancelled", "CANCELLED");
                    return;
                }
                try {
                    AuthorizationResult auth = Identity.getAuthorizationClient(getActivity())
                        .getAuthorizationResultFromIntent(result.getData());
                    resolveToken(call, auth);
                } catch (ApiException e) {
                    call.reject("Sign-in failed", "FAILED", e);
                }
            }
        );
    }

    /** Gets a Drive access token; with interactive, shows Google's sign-in if needed. */
    @PluginMethod
    public void authorize(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_FILE)))
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(auth -> {
                if (!auth.hasResolution()) {
                    resolveToken(call, auth);
                    return;
                }
                PendingIntent intent = auth.getPendingIntent();
                if (!interactive || intent == null) {
                    call.reject("Sign in needed", "NEEDS_SIGN_IN");
                    return;
                }
                if (waiting != null) waiting.reject("Sign-in was cancelled", "CANCELLED");
                waiting = call;
                picker.launch(new IntentSenderRequest.Builder(intent.getIntentSender()).build());
            })
            .addOnFailureListener(e -> call.reject("Sign-in failed", "FAILED", e));
    }

    private void resolveToken(PluginCall call, AuthorizationResult auth) {
        String token = auth.getAccessToken();
        if (token == null) {
            call.reject("No access token", "FAILED");
            return;
        }
        JSObject result = new JSObject();
        result.put("accessToken", token);
        call.resolve(result);
    }

    /** Drops a token Drive refused, so the next authorize gets a new one. */
    @PluginMethod
    public void clearToken(PluginCall call) {
        String token = call.getString("token");
        new Thread(() -> {
            try {
                if (token != null) GoogleAuthUtil.clearToken(getContext(), token);
            } catch (Exception ignored) {
                // Nothing cached: nothing to clear.
            }
            call.resolve();
        }).start();
    }

    /** Sign out: gives up Statemint's access to Drive, so the next sign-in asks again. */
    @PluginMethod
    public void signOut(PluginCall call) {
        String token = call.getString("token");
        new Thread(() -> {
            if (token != null) {
                try {
                    HttpURLConnection connection = (HttpURLConnection) new URL("https://oauth2.googleapis.com/revoke").openConnection();
                    connection.setRequestMethod("POST");
                    connection.setDoOutput(true);
                    connection.setConnectTimeout(10000);
                    connection.setReadTimeout(10000);
                    connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                    try (OutputStream out = connection.getOutputStream()) {
                        out.write(("token=" + URLEncoder.encode(token, "UTF-8")).getBytes(StandardCharsets.UTF_8));
                    }
                    connection.getResponseCode();
                    connection.disconnect();
                } catch (Exception ignored) {
                    // Offline: the grant stays with Google, but this device forgets it.
                }
                try {
                    GoogleAuthUtil.clearToken(getContext(), token);
                } catch (Exception ignored) {
                    // Nothing cached.
                }
            }
            call.resolve();
        }).start();
    }

    /** Opens a web page (the Drive folder) in the browser or the Drive app. */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Not a web address");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the page", e);
        }
    }
}
