package io.syspulse.phone;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.AtomicFile;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows the same screens as the PC, from the phone's own storage, so it opens with the PC off and without internet. */
public final class Main extends Activity {
    private static final String HOME = "appassets.androidplatform.net"; // reserved for apps' own files, it is never asked over the network
    private static final int CAMERA = 2;
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html"); TYPES.put("js", "text/javascript"); TYPES.put("css", "text/css");
        TYPES.put("woff2", "font/woff2"); TYPES.put("png", "image/png"); TYPES.put("webmanifest", "application/manifest+json");
    }

    private final ExecutorService work = Executors.newCachedThreadPool();
    private FrameLayout frame;
    private WebView web;
    private SharedPreferences saved;
    private String asked = ""; // syspulse://pair?u=… from the browser, until the pages take it
    private Link link;
    private Pages pages;
    private PermissionRequest camera;
    private volatile boolean alive; // the pages have started
    private final Runnable check = () -> { if (!alive && pages.giveUp()) show(); };

    @Override protected void onCreate(Bundle old) {
        super.onCreate(old);
        saved = getSharedPreferences("app", MODE_PRIVATE);
        link = new Link(saved); pages = new Pages(this, saved); states(); Widgets.plan(this);
        frame = new FrameLayout(this);
        frame.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED;
            }
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        setContentView(frame);
        Update.clean(this);
        Update.told = (status, text) -> { String js = "typeof nativeUpdate === 'function' && nativeUpdate(" + status + "," + JSONObject.quote(text) + ")"; runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); }); };
        asked = linkOf(getIntent());
        open();
        paint(saved.getInt("side", Color.BLACK), saved.getBoolean("light", false));
    }

    /** What the pages keep of the chosen PC: each PC has a file of its own. */
    private AtomicFile state() { return new AtomicFile(new File(getFilesDir(), "state-" + link.id() + ".json")); }
    private void states() {
        File one = new File(getFilesDir(), "state.json"); // of the first versions, that knew only one PC
        if (one.exists() && (link.id().isEmpty() || !one.renameTo(state().getBaseFile()))) one.delete();
        String known = link.devices(); File[] all = getFilesDir().listFiles((d, n) -> n.startsWith("state-") || n.startsWith("fresh-"));
        if (all != null) for (File f : all) if (!f.getName().matches("(state|fresh)-[0-9a-f]{16}\\.json.*") || !known.contains(f.getName().substring(6, 22))) f.delete(); // of PCs that were removed
    }

    /** The colour around the pages (behind the clock and the buttons of the phone) follows the App color. */
    private void paint(int side, boolean light) {
        frame.setBackgroundColor(side); web.setBackgroundColor(side);
        if (Build.VERSION.SDK_INT >= 30) {
            int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(light ? both : 0, both);
        } else frame.setSystemUiVisibility(light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
    }

    /** Only our own link, and only as text: the pages check it and ask the user before anything happens. */
    private static String linkOf(Intent i) {
        Uri u = i == null || !Intent.ACTION_VIEW.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 ? null : i.getData();
        return u != null && "syspulse".equals(u.getScheme()) && "pair".equals(u.getHost()) && u.toString().length() < 2000 ? u.toString() : "";
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String u = linkOf(i);
        if (u.isEmpty()) return;
        if (alive) web.evaluateJavascript("nativeLink(" + JSONObject.quote(u) + ")", null); else asked = u;
    }

    private void open() {
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web = new WebView(this); web.setBackgroundColor(saved.getInt("side", Color.BLACK));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
                if ("https".equals(u.getScheme()) && HOME.equals(u.getHost()) && "GET".equals(r.getMethod())) try {
                    String name = "/".equals(u.getPath()) ? "index.html" : u.getPath().substring(1), type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
                    if (type != null) return new WebResourceResponse(type, type.startsWith("text") ? "utf-8" : null, new ByteArrayInputStream(pages.get(name)));
                } catch (Exception e) { /* not one of ours */ }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0])); // nothing goes out from the pages
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                return !("https".equals(u.getScheme()) && HOME.equals(u.getHost()));
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                frame.removeAllViews(); v.destroy(); open(); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean ours = HOME.equals(r.getOrigin().getHost()) && r.getResources().length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]);
                if (!ours) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                if (camera != null) camera.deny();
                camera = r; requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA);
            }
        });
        web.addJavascriptInterface(new Bridge(), "SysPulseApp");
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        show();
    }

    private void show() {
        alive = false; web.clearCache(true); web.loadUrl("https://" + HOME + "/");
        frame.removeCallbacks(check); frame.postDelayed(check, 10000);
    }

    @Override public void onRequestPermissionsResult(int what, String[] names, int[] got) {
        if (what != CAMERA || camera == null) return;
        if (got.length > 0 && got[0] == PackageManager.PERMISSION_GRANTED) camera.grant(camera.getResources()); else camera.deny();
        camera = null;
    }

    /** The page knows what is open on top. When nothing is, the app goes to the background. */
    @Override public void onBackPressed() { web.evaluateJavascript("typeof nativeBack === 'function' && nativeBack()", done -> { if (!"true".equals(done)) moveTaskToBack(true); }); }
    @Override protected void onPause() { super.onPause(); web.onPause(); Fresh.front = false; }
    @Override protected void onResume() { super.onResume(); web.onResume(); Fresh.front = true; }
    @Override protected void onDestroy() { Update.told = null; work.shutdownNow(); frame.removeAllViews(); web.destroy(); super.onDestroy(); }

    private void answer(String id, int status, String text) {
        String js = "nativeDone(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(text) + ")";
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
    }

    /** What the pages may ask from the phone. */
    private final class Bridge {
        @JavascriptInterface public String load() {
            try { return new String(state().readFully(), StandardCharsets.UTF_8); } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public synchronized boolean save(String json) {
            if (!link.ready()) return false;
            AtomicFile state = state(); FileOutputStream o = null;
            try { o = state.startWrite(); o.write(json.getBytes(StandardCharsets.UTF_8)); state.finishWrite(o); return true; }
            catch (Exception e) { if (o != null) state.failWrite(o); return false; }
        }
        /** What the phone brought from the PC by itself after that moment, or "" (Fresh.java). And which sessions the pages have already. */
        @JavascriptInterface public String fresh(String after) { try { return Fresh.since(Main.this, link.id(), Long.parseLong(after)); } catch (Exception e) { return ""; } }
        @JavascriptInterface public void known(String marks) { if (link.ready()) Fresh.known(Main.this, link.id(), marks); }
        @JavascriptInterface public boolean linked() { return link.ready(); }
        @JavascriptInterface public boolean scanned(String hosts, int port, String pin) {
            try { link.scanned(new JSONArray(hosts), port, pin); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public synchronized void accepted(String key) { link.accepted(key); Widgets.plan(Main.this); Widgets.draw(Main.this); refresh(); }
        @JavascriptInterface public void hosts(String hosts) { try { link.hosts(new JSONArray(hosts)); } catch (Exception e) { /* keep the old ones */ } }
        /** Asks the PC. The answer arrives in nativeDone(id, status, text); status 0 means the PC was not found. */
        @JavascriptInterface public void ask(String id, String path, String body) {
            work.execute(() -> {
                try {
                    byte[] b = body == null ? null : body.getBytes(StandardCharsets.UTF_8);
                    Link.Reply r = link.ask(b == null ? "GET" : "POST", path, b);
                    answer(id, r.status, new String(r.body, StandardCharsets.UTF_8));
                } catch (Exception e) { answer(id, 0, String.valueOf(e.getMessage())); }
            });
        }
        @JavascriptInterface public void fetchPages(String id, String list) {
            work.execute(() -> {
                try { answer(id, pages.fetch(new JSONObject(list), link) ? 200 : 204, ""); } catch (Exception e) { answer(id, 0, String.valueOf(e.getMessage())); }
            });
        }
        /** May this app install its own update? Android has a switch for it, off at first. */
        @JavascriptInterface public boolean canUpdate() { return getPackageManager().canRequestPackageInstalls(); }
        @JavascriptInterface public boolean allowUpdate() {
            try { startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); return true; } catch (Exception e) { return false; }
        }
        /** Asks GitHub for the newest app. 200: { version, size, sha256 }. */
        @JavascriptInterface public void newest(String id) {
            work.execute(() -> { try { Link.Reply r = Update.newest(Main.this); answer(id, r.status, new String(r.body, StandardCharsets.UTF_8)); } catch (Exception e) { answer(id, 0, String.valueOf(e.getMessage())); } });
        }
        /** apk = { version, size, sha256, from }, as GitHub or the PC gave it. 200: Android has it now; what follows arrives in nativeUpdate(status, text). */
        @JavascriptInterface public void update(String id, String apk) {
            work.execute(() -> { try { Update.run(Main.this, link, new JSONObject(apk)); answer(id, 200, ""); } catch (Exception e) { answer(id, 0, String.valueOf(e.getMessage())); } });
        }
        /** The PCs this phone knows, and which one it shows. The widgets change with it: first its last numbers, then the new ones. */
        @JavascriptInterface public String devices() { return link.devices(); }
        @JavascriptInterface public synchronized boolean choose(String id) {
            if (!link.choose(id)) return false;
            Widgets.draw(Main.this); refresh(); return true;
        }
        @JavascriptInterface public void name(String name) { link.name(name); }
        private void refresh() { if (Widgets.any(Main.this)) work.execute(() -> { try { Widgets.ask(Main.this); } catch (Exception e) { /* that PC is off: its last numbers stay */ } }); }
        @JavascriptInterface public void unlink() { link.forget(); }
        @JavascriptInterface public void forget() { remove(link.id()); }
        @JavascriptInterface public synchronized void remove(String id) {
            if (!id.matches("[0-9a-f]{16}")) return;
            link.remove(id); saved.edit().remove("widget-" + id).commit(); Fresh.forget(Main.this, id); states(); Widgets.plan(Main.this); Widgets.draw(Main.this);
        }
        @JavascriptInterface public String link() { String u = asked; asked = ""; return u; }
        @JavascriptInterface public void bars(String side, boolean light) {
            int c;
            try { c = Color.parseColor(side.length() == 4 ? "#" + side.charAt(1) + side.charAt(1) + side.charAt(2) + side.charAt(2) + side.charAt(3) + side.charAt(3) : side); } catch (Exception e) { return; }
            saved.edit().putInt("side", c).putBoolean("light", light).apply();
            runOnUiThread(() -> { if (!isDestroyed()) paint(c, light); });
        }
        /** The boxes on the home screen (Widgets.java). */
        @JavascriptInterface public void widget(String json, String look) { try { Widgets.put(Main.this, link.id(), json, look); } catch (Exception e) { /* the last ones stay */ } }
        @JavascriptInterface public void widgetLook(String look) { try { Widgets.look(Main.this, look); } catch (Exception e) { /* the last one stays */ } }
        @JavascriptInterface public boolean shareReady(String png) { return Share.ready(Main.this, png); }
        @JavascriptInterface public boolean shareNow() { return Share.now(Main.this); }
        @JavascriptInterface public boolean share(String png) { return Share.ready(Main.this, png) && Share.now(Main.this); }
        @JavascriptInterface public boolean pin(String id) {
            Class<?> k = Widgets.kind(id); AppWidgetManager m = getSystemService(AppWidgetManager.class);
            if (k != null && Widgets.added(Main.this).contains(id)) return true; // (it is there already: never a second one)
            return k != null && m != null && m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(new ComponentName(Main.this, k), Widgets.preview(Main.this, k), null);
        }
        /** The version of the app itself (version() is that of its pages, which the PC can renew). */
        @JavascriptInterface public String app() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }
        @JavascriptInterface public String kinds() { return String.join(",", Widgets.NAMES); }
        @JavascriptInterface public String added() { return Widgets.added(Main.this); }
        @JavascriptInterface public int every() { return saved.getInt("every", 10); }
        @JavascriptInterface public void setEvery(int minutes) { saved.edit().putInt("every", minutes == 60 ? 60 : 10).commit(); Widgets.plan(Main.this); }
        @JavascriptInterface public void buzz() { runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)); }
        @JavascriptInterface public String version() { return pages.version(); }
        @JavascriptInterface public String model() { // the name its owner sees, such as Xiaomi 15
            String n = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME);
            return n == null || n.isEmpty() ? Build.MODEL : n;
        }
        @JavascriptInterface public void started() { alive = true; pages.started(); }
        @JavascriptInterface public void restart() { runOnUiThread(() -> { pages.choose(); show(); }); }
    }
}
