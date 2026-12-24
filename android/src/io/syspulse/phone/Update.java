package io.syspulse.phone;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * A newer app from GitHub, or from the user's own PC over the same checked connection as everything else. Android installs it, and only when it
 * is signed with the same key as this one. The user is asked by Android; from the second time on, Android 12 and newer may not ask.
 */
final class Update {
    interface Told { void done(int status, String text); }
    static volatile Told told; // the open screen, if there is one

    private Update() { }

    private static File file(Context c) { return new File(new File(c.getCacheDir(), "update"), "SysPulse.apk"); }
    static void clean(Context c) { file(c).delete(); }

    /** Where the newest release is. Only a test build may look somewhere else (build.js --test). */
    private static String home(Context c) {
        if ((c.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) try {
            String u = new JSONObject(new String(Link.read(c.getAssets().open("pages.json")), StandardCharsets.UTF_8)).optString("home"); if (!u.isEmpty()) return u;
        } catch (Exception e) { /* the real one */ }
        return "https://github.com/nikolaosarvelakis/SysPulse/releases/latest/download/";
    }
    private static Link.Reply get(Context c, String name, int most) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(home(c) + name).openConnection();
        try {
            h.setConnectTimeout(10000); h.setReadTimeout(20000); h.setUseCaches(false); h.setRequestProperty("User-Agent", "SysPulse-update-check");
            Link.Reply r = new Link.Reply(); r.status = h.getResponseCode(); r.body = new byte[0];
            if (r.status != 200) return r;
            if (h.getContentLengthLong() > most) throw new IOException("too big");
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16384];
            try (InputStream i = h.getInputStream()) { for (int n; (n = i.read(b)) > 0;) { o.write(b, 0, n); if (o.size() > most) throw new IOException("too big"); } }
            r.body = o.toByteArray(); return r;
        } finally { h.disconnect(); }
    }
    /** What the newest release has for phones: { version, size, sha256 }. 404: nothing. */
    static Link.Reply newest(Context c) throws IOException { return get(c, "SysPulse-phone.json", 10000); }

    /** apk = { version, size, sha256, from }, from: github or pc. Returns once Android has taken over. */
    static synchronized void run(Context c, Link link, JSONObject apk) throws Exception {
        boolean git = "github".equals(apk.optString("from"));
        Link.Reply r = git ? get(c, "SysPulse-phone.apk", 60000000) : link.ask("GET", "/api/apk", null);
        if (r.status != 200 || r.body.length != apk.getInt("size") || !Link.sha256(r.body).equals(apk.getString("sha256"))) throw new IOException("The file did not arrive whole.");
        File f = file(c); f.getParentFile().mkdirs();
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(r.body); o.getFD().sync(); }
        PackageManager m = c.getPackageManager(); PackageInfo got = m.getPackageArchiveInfo(f.getPath(), 0), mine = m.getPackageInfo(c.getPackageName(), 0);
        if (got == null || !got.packageName.equals(mine.packageName) || got.getLongVersionCode() <= mine.getLongVersionCode()) { f.delete(); throw new IOException("The file is not a newer SysPulse."); }

        PackageInstaller all = m.getPackageInstaller();
        for (PackageInstaller.SessionInfo s : all.getMySessions()) try { all.abandonSession(s.getSessionId()); } catch (Exception e) { /* it had ended */ }
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(c.getPackageName()); p.setSize(r.body.length);
        if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = all.createSession(p);
        try (PackageInstaller.Session s = all.openSession(id)) {
            try (OutputStream o = s.openWrite("app", 0, r.body.length)) { o.write(r.body); s.fsync(o); }
            s.commit(PendingIntent.getBroadcast(c, 2, new Intent(c, Done.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender()); // (Android writes its answer in it)
        }
    }

    /** What Android says about it. After a success this app is closed by Android, so mostly the other answers arrive here. */
    public static final class Done extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) {
            int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE); String text = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            Told t = told;
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                try { c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); if (t != null) t.done(102, ""); return; } catch (Exception e) { status = PackageInstaller.STATUS_FAILURE; }
            }
            if (status == PackageInstaller.STATUS_SUCCESS) return;
            if (status != PackageInstaller.STATUS_FAILURE_ABORTED && status != PackageInstaller.STATUS_FAILURE_STORAGE && status != PackageInstaller.STATUS_FAILURE_CONFLICT && file(c).exists()) try {
                // some phones only take it through their own installer
                c.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://" + Give.NAME + "/SysPulse.apk"), "application/vnd.android.package-archive").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION));
                if (t != null) t.done(102, ""); return;
            } catch (Exception e) { /* say it did not work */ }
            if (t != null) t.done(status == PackageInstaller.STATUS_FAILURE_ABORTED ? 499 : status == PackageInstaller.STATUS_FAILURE_STORAGE ? 507 : 500, text == null ? "" : text);
        }
    }

    /** Lets the installer of the phone read that one file, and nothing else. */
    public static final class Give extends ContentProvider {
        static final String NAME = "io.syspulse.phone.update";
        @Override public boolean onCreate() { return true; }
        @Override public String getType(Uri u) { return "application/vnd.android.package-archive"; }
        @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
            if (!"r".equals(mode)) throw new FileNotFoundException();
            return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
        }
        @Override public Cursor query(Uri u, String[] want, String a, String[] b, String s) {
            MatrixCursor m = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }); m.addRow(new Object[] { "SysPulse.apk", file(getContext()).length() }); return m;
        }
        @Override public Uri insert(Uri u, ContentValues v) { return null; }
        @Override public int delete(Uri u, String s, String[] a) { return 0; }
        @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
    }
}
