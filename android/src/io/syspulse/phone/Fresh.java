package io.syspulse.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The phone asks its PCs by itself, on the alarm of Widgets.java, so the app opens with new numbers also when the PC is off by then.
 * What it brings waits in a file of its own for each PC; the pages take it from there (Bridge.fresh), so only they ever write their own file.
 */
final class Fresh {
    private Fresh() { }
    static volatile boolean front; // the app is open: its pages ask by themselves
    private static final int KEEP = 40; // sessions with their charts, as many as the pages keep
    private static final long HOUR = 3600000L;

    /** After the phone was turned on, or after an update of the app: the alarm is set again. */
    public static final class Boot extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { Widgets.plan(c); } }

    private static File file(Context c, String id) { return new File(c.getFilesDir(), "fresh-" + id + ".json"); }
    /** What was brought after that moment, or "". */
    static String since(Context c, String id, long after) {
        if (Widgets.saved(c).getLong("fresh-" + id, 0) <= after) return "";
        try { return new String(new AtomicFile(file(c, id)).readFully(), StandardCharsets.UTF_8); } catch (Exception e) { return ""; }
    }
    /** Which sessions the pages have already: { id: mark }. */
    static void known(Context c, String id, String marks) { Widgets.saved(c).edit().putString("known-" + id, marks).apply(); }
    static void forget(Context c, String id) { new AtomicFile(file(c, id)).delete(); Widgets.saved(c).edit().remove("fresh-" + id).remove("known-" + id).commit(); }

    /** One round. At most half a minute, because Android gives a sleeping app only a little time. */
    static synchronized void round(Context c) {
        SharedPreferences saved = Widgets.saved(c); long now = System.currentTimeMillis(), tried = saved.getLong("tried", 0), end = now + 30000;
        if (now >= tried && now - tried < (wifi(c) ? 4 * 60000L : HOUR - 60000L)) return; // (away from the Wi-Fi there is little hope: once an hour is enough)
        saved.edit().putLong("tried", now).commit();
        JSONArray all; try { all = new JSONArray(new Link(saved).devices()); } catch (Exception e) { return; }
        for (int turn = 0; turn < 2; turn++) for (int i = 0; i < all.length(); i++) { // the chosen PC first
            JSONObject d = all.optJSONObject(i); if (d == null || d.optBoolean("on") != (turn == 0) || System.currentTimeMillis() > end) continue;
            try { ask(c, saved, d.getString("id"), end); } catch (Exception e) { /* off or somewhere else: what we have stays */ }
        }
    }

    private static void ask(Context c, SharedPreferences saved, String id, long end) throws Exception {
        Link l = new Link(saved, id);
        if (Widgets.any(c)) { Link.Reply w = l.ask("GET", "/api/widget", null); if (w.status == 200) Widgets.put(c, id, text(w), null); }
        if (front) return;
        Link.Reply live = l.ask("GET", "/api/live?calm=1", null); if (live.status != 200) return; // (401: removed on the PC. The pages say so when you open them)
        AtomicFile f = new AtomicFile(file(c, id)); JSONObject was; try { was = new JSONObject(new String(f.readFully(), StandardCharsets.UTF_8)); } catch (Exception e) { was = new JSONObject(); }
        JSONObject had = was.optJSONObject("all"); String rev = had == null ? "" : had.optString("rev");
        Link.Reply a = l.ask("GET", "/api/all" + (rev.matches("[0-9a-f]+") ? "?rev=" + rev : ""), null); if (a.status != 200) return;
        JSONObject all = new JSONObject(text(a));
        if (all.optBoolean("same")) { if (had == null) return; had.put("at", all.getLong("at")); all = had; }
        else if (had != null && all.optInt("up", 999) < 90) all = had; // (SysPulse just opened there and does not know its fans and parts yet)

        // the charts of the sessions the pages do not have
        JSONObject got = was.optJSONObject("got"), next = new JSONObject(), known; try { known = new JSONObject(saved.getString("known-" + id, "{}")); } catch (Exception e) { known = new JSONObject(); }
        JSONArray list = all.optJSONArray("sessions"); int charts = all.optInt("charts");
        for (int i = 0; list != null && i < Math.min(KEEP, list.length()); i++) {
            JSONObject s = list.getJSONObject(i); String sid = s.getString("id"), mark = mark(s, charts);
            if (s.optBoolean("live") || mark.equals(known.optString(sid))) continue;
            JSONObject old = got == null ? null : got.optJSONObject(sid);
            if (old != null && mark.equals(old.optString("mark"))) { next.put(sid, old); continue; }
            if (System.currentTimeMillis() > end) continue; // the next round brings it
            Link.Reply r = l.ask("GET", "/api/session?id=" + java.net.URLEncoder.encode(sid, "UTF-8"), null);
            if (r.status == 200) next.put(sid, new JSONObject(text(r)).put("mark", mark));
        }
        long at = System.currentTimeMillis();
        byte[] out = new JSONObject().put("at", at).put("all", all).put("live", new JSONObject(text(live))).put("got", next).toString().getBytes(StandardCharsets.UTF_8);
        FileOutputStream o = f.startWrite();
        try { o.write(out); f.finishWrite(o); } catch (Exception e) { f.failWrite(o); throw e; }
        if (new Link(saved).devices().contains(id)) saved.edit().putLong("fresh-" + id, at).commit(); else forget(c, id); // (removed while it was being asked)
    }
    private static String text(Link.Reply r) { return new String(r.body, StandardCharsets.UTF_8); }

    /** The same words as mark() in the pages (app.js): when they change, the charts are asked again. */
    private static String mark(JSONObject s, int charts) {
        JSONObject f = s.optJSONObject("fps");
        return word(s, "name") + "|" + word(s, "secs") + "|" + word(f, "avg") + "|" + word(f, "low1") + (charts > 0 ? "|c" + charts : "");
    }
    private static String word(JSONObject o, String k) { return o == null || o.isNull(k) ? "" : String.valueOf(o.opt(k)); }

    private static boolean wifi(Context c) {
        try {
            ConnectivityManager m = c.getSystemService(ConnectivityManager.class);
            for (Network n : m.getAllNetworks()) { NetworkCapabilities a = m.getNetworkCapabilities(n); if (a != null && (a.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || a.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) return true; }
            return false;
        } catch (Exception e) { return true; }
    }
}
