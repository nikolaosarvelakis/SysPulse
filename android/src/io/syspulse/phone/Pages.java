package io.syspulse.phone;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;

/**
 * The screens of the app. One set comes inside the APK. When the PC has a newer one it is fetched from there, checked,
 * and used from the next start, so there is no new APK to install each time. If a new set does not start, the old one returns.
 */
final class Pages {
    static final int LEVEL = 1; // what this APK can do; pages that need more are not taken
    private final Context app;
    private final SharedPreferences saved;
    private final File root;
    private String version, inside;
    private File dir; // null: the ones in the APK

    Pages(Context app, SharedPreferences saved) {
        this.app = app; this.saved = saved; root = new File(app.getFilesDir(), "pages");
        try { inside = new JSONObject(new String(Link.read(app.getAssets().open("pages.json")), StandardCharsets.UTF_8)).getString("version"); } catch (Exception e) { inside = "0.0.0"; }
        // a new app brings its own pages: those the old one had fetched are not newer than them
        try {
            long code = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).getLongVersionCode();
            if (saved.getLong("code", 0) != code) saved.edit().putLong("code", code).remove("pages").remove("bad").putInt("tries", 0).commit();
        } catch (Exception e) { /* keep what there is */ }
        choose();
    }

    synchronized void choose() {
        version = inside; dir = null;
        if (saved.getInt("tries", 0) > 1) saved.edit().putString("bad", saved.getString("pages", "")).remove("pages").putInt("tries", 0).commit(); // never take that one again
        String got = saved.getString("pages", ""); File d = new File(root, got);
        if (got.matches("\\d+\\.\\d+\\.\\d+") && newer(got, inside) && new File(d, "index.html").exists()) {
            version = got; dir = d;
            saved.edit().putInt("tries", saved.getInt("tries", 0) + 1).commit(); // back to 0 once it has started
        }
        File[] old = root.listFiles();
        if (old != null) for (File f : old) if (!f.getName().equals(got)) delete(f);
    }

    synchronized String version() { return version; }

    /** The fetched pages did not start: back to the ones in the APK. True when there was something to go back from. */
    synchronized boolean giveUp() {
        if (dir == null) return false;
        saved.edit().putInt("tries", 2).commit(); choose(); return true;
    }

    void started() { saved.edit().putInt("tries", 0).apply(); }

    byte[] get(String name) throws IOException {
        if (!name.matches("(fonts/)?[\\w-]+(\\.[\\w-]+)+")) throw new IOException("no such page");
        File d; synchronized (this) { d = dir; }
        byte[] b = Link.read(d == null ? app.getAssets().open("web/" + name) : new FileInputStream(new File(d, name)));
        return b;
    }

    /** list = { version, level, files: { name: sha256 } }, from the PC. True when a new set is in place. */
    synchronized boolean fetch(JSONObject list, Link link) throws Exception {
        String v = list.getString("version");
        if (!v.matches("\\d+\\.\\d+\\.\\d+") || list.getInt("level") > LEVEL || !newer(v, version) || v.equals(saved.getString("pages", "")) || v.equals(saved.getString("bad", ""))) return false;
        File d = new File(root, v + ".part"); delete(d);
        JSONObject files = list.getJSONObject("files");
        for (Iterator<String> i = files.keys(); i.hasNext();) {
            String name = i.next();
            if (!name.matches("(fonts/)?[\\w-]+(\\.[\\w-]+)+")) throw new IOException("bad name");
            Link.Reply r = link.ask("GET", "/api/file?name=" + URLEncoder.encode(name, "UTF-8"), null);
            if (r.status != 200 || !Link.sha256(r.body).equals(files.getString(name))) throw new IOException("bad file " + name);
            File f = new File(d, name); f.getParentFile().mkdirs();
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(r.body); o.getFD().sync(); }
        }
        File done = new File(root, v); delete(done);
        if (!new File(d, "index.html").exists() || !d.renameTo(done)) throw new IOException("incomplete");
        saved.edit().putString("pages", v).putInt("tries", 0).commit();
        return true;
    }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < 3; i++) { int n = Integer.parseInt(x[i]) - Integer.parseInt(y[i]); if (n != 0) return n > 0; }
        return false;
    }

    private static void delete(File f) { File[] in = f.listFiles(); if (in != null) for (File x : in) delete(x); f.delete(); }
}
