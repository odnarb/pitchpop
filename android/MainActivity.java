package com.odnarb.pitchpop;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PAGE = "https://" + HOST + "/index.html";
    private static final int MIC = 10, OPEN = 11, SAVE = 12;
    private WebView game;
    private PermissionRequest mic;
    private ValueCallback<Uri[]> picker;
    private byte[] pendingWave;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xff0c091d);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        game = new WebView(this);
        game.setBackgroundColor(0xff0c091d);
        frame.addView(game);
        setContentView(frame);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        game.setWebViewClient(new LocalAssets());
        game.setWebChromeClient(new GameChrome());
        game.addJavascriptInterface(new WaveExport(), "PitchPopAndroid");
        game.loadUrl(PAGE);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
    }

    private static boolean local(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getAuthority());
    }

    // This HTTPS origin exists only in the WebView. There is no network permission.
    private final class LocalAssets extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return !local(req.getUrl()) || !"/index.html".equals(req.getUrl().getPath());
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri url = req.getUrl();
            String path = url.getPath();
            if (local(url) && path != null && path.matches("/(index\\.html|(assets|src)/[A-Za-z0-9-]+\\.[a-z0-9]+)")) {
                String type = mime(path);
                try {
                    if (type != null) {
                        WebResourceResponse file = new WebResourceResponse(type, null, getAssets().open(path.substring(1)));
                        file.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                                "default-src 'none'; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                                + "img-src 'self'; font-src 'self'; worker-src blob:; frame-src 'none'; base-uri 'none'"));
                        return file;
                    }
                } catch (IOException missing) {
                    // Return a closed response even if a packaged asset is missing.
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null, null);
        }

        private String mime(String path) {
            switch (path.substring(path.lastIndexOf('.') + 1)) {
                case "html": return "text/html";
                case "css": return "text/css";
                case "js": return "text/javascript";
                case "svg": return "image/svg+xml";
                case "webp": return "image/webp";
                case "woff2": return "font/woff2";
                default: return null;
            }
        }
    }

    private final class GameChrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            if (mic != null || !local(request.getOrigin())
                    || !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                request.deny();
                return;
            }
            mic = request;
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                finishMic(true);
            } else {
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
            }
        }

        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            if (mic == request) mic = null;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                    FileChooserParams params) {
            if (picker != null) picker.onReceiveValue(null);
            picker = callback;
            // Some document providers give .lrc files an unknown MIME type.
            boolean audio = Arrays.stream(params.getAcceptTypes()).anyMatch(t -> t.startsWith("audio/"));
            if (!openDocument(Intent.ACTION_OPEN_DOCUMENT, audio ? "audio/*" : "*/*", OPEN, null)) {
                picker = null;
                callback.onReceiveValue(null);
            }
            return true;
        }
    }

    private void finishMic(boolean granted) {
        PermissionRequest request = mic;
        mic = null;
        if (request == null) return;
        if (granted) request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else request.deny();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == MIC) finishMic(results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED);
    }

    private boolean openDocument(String action, String type, int request, String name) {
        Intent intent = new Intent(action).addCategory(Intent.CATEGORY_OPENABLE).setType(type);
        if (name != null) intent.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(intent, request);
            return true;
        } catch (ActivityNotFoundException e) {
            message("No file picker available");
            return false;
        }
    }

    // Only the bundled page has access. A tap still opens Android's Save dialog,
    // and only the document selected there can be written.
    private final class WaveExport {
        @JavascriptInterface public void saveWav(String name, String data) {
            if (name == null || !name.matches("PitchPop-[a-zA-Z0-9-]{1,100}\\.wav")
                    || data == null || data.length() > 18 * 1024 * 1024) return;
            byte[] bytes;
            try {
                bytes = Base64.decode(data, Base64.NO_WRAP);
            } catch (IllegalArgumentException invalid) {
                return;
            }
            if (bytes.length < 44 || bytes[0] != 'R' || bytes[1] != 'I' || bytes[2] != 'F'
                    || bytes[3] != 'F' || bytes[8] != 'W' || bytes[9] != 'A'
                    || bytes[10] != 'V' || bytes[11] != 'E') return;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || pendingWave != null) return;
                if (openDocument(Intent.ACTION_CREATE_DOCUMENT, "audio/wav", SAVE, name)) pendingWave = bytes;
            });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        boolean valid = uri != null && "content".equals(uri.getScheme());
        if (code == OPEN && picker != null) {
            picker.onReceiveValue(valid ? new Uri[]{uri} : null);
            picker = null;
        } else if (code == SAVE) {
            byte[] bytes = pendingWave;
            pendingWave = null;
            if (valid && bytes != null) new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(bytes);
                } catch (IOException | SecurityException failure) {
                    message("Could not save this take");
                    return;
                }
                message("WAV saved");
            }, "PitchPop-save").start();
        }
    }

    private void message(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_SHORT).show());
    }

    private void back() {
        game.evaluateJavascript("window.pitchPopBack?.()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() { back(); }

    @Override protected void onStop() {
        finishMic(false);
        game.evaluateJavascript("window.pitchPopStop?.()", null);
        game.onPause();
        super.onStop();
    }

    @Override protected void onStart() {
        super.onStart();
        game.onResume();
    }

    @Override protected void onDestroy() {
        if (picker != null) picker.onReceiveValue(null);
        finishMic(false);
        game.destroy();
        super.onDestroy();
    }
}
