package app.roost.cardgame;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;

/** Shows the game, which is packed inside the app. */
public class MainActivity extends Activity {
    /** Android reserves this address for pages that come from inside an app. */
    private static final String HOST = "appassets.androidplatform.net";

    private WebView web;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.table));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.table));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);          // keeps the saved game and settings
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        // The page reads this to know which version of the app it is running in.
        web.getSettings().setUserAgentString(web.getSettings().getUserAgentString() + " RoostAndroid/" + version());
        web.setWebViewClient(new Files());
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            pad(view, insets);
            return insets;
        });
        setContentView(frame);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException impossible) {
            return "dev";
        }
    }

    /** Keeps the game clear of the status bar, camera notch and navigation buttons. */
    @SuppressWarnings("deprecation")
    private static void pad(android.view.View view, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(i.left, i.top, i.right, i.bottom);
        } else {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        }
    }

    /** Back closes whatever is open, then leaves the game running in the background. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');if(d){d.close();return true}return false})()",
                closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) {
                String path = request.getUrl().getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                try {
                    return new WebResourceResponse(type(path), "utf-8", getAssets().open(path.substring(1)));
                } catch (IOException missing) {
                    // answered below
                }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }
            return null;    // anything else is fetched from the internet as usual
        }

        /** The app only ever shows its own page. Links to other sites, such as downloads, open in the browser, and feedback opens the mail app. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            String scheme = request.getUrl().getScheme();
            boolean mail = "mailto".equals(scheme);
            if (mail || "https".equals(scheme)) {
                try {
                    startActivity(new Intent(mail ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException nothingToOpenIt) {
                    // nothing on this device can open it
                }
            }
            return true;
        }
    }

    private static String type(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        return "application/octet-stream";
    }
}
