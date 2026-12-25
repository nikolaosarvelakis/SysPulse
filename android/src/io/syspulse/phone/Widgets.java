package io.syspulse.phone;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The boxes on the home screen: screen time of today, and the temperatures of all time. They ask the PC every ten minutes or every hour
 * while the phone is awake. With the PC off they keep the last numbers and say when those are from.
 */
final class Widgets {
    private Widgets() { }

    static class Box extends AppWidgetProvider {
        @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); plan(c); later(this, c); }
        @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c); }
        @Override public void onDisabled(Context c) { if (!any(c)) stop(c); }
    }
    public static final class Screen extends Box { }
    public static final class Apps extends Box { }
    public static final class Cpu extends Box { }
    public static final class Gpu extends Box { }
    /** The alarm. */
    public static final class Refresh extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { later(this, c); } }

    private static final Class<?>[] KINDS = { Screen.class, Apps.class, Cpu.class, Gpu.class };
    static final String[] NAMES = { "screen", "apps", "cpu", "gpu" }; // in the same order
    static Class<?> kind(String id) { for (int i = 0; i < NAMES.length; i++) if (NAMES[i].equals(id)) return KINDS[i]; return null; }
    private static int[] ids(Context c, Class<?> k) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, k)); }
    /** Those that are on the home screen already, such as "cpu,gpu". */
    static String added(Context c) { StringBuilder b = new StringBuilder(); for (String id : NAMES) if (ids(c, kind(id)).length > 0) b.append(b.length() > 0 ? "," : "").append(id); return b.toString(); }
    static boolean any(Context c) { for (Class<?> k : KINDS) if (ids(c, k).length > 0) return true; return false; }
    static SharedPreferences saved(Context c) { return c.getSharedPreferences("app", Context.MODE_PRIVATE); }

    // ---- when to ask: not exact and never waking the phone, so it costs almost no battery
    private static PendingIntent alarm(Context c) { return PendingIntent.getBroadcast(c, 1, new Intent(c, Refresh.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    static void plan(Context c) {
        if (!any(c)) return;
        long ms = saved(c).getInt("every", 10) * 60000L;
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).setInexactRepeating(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + ms, ms, alarm(c));
    }
    private static void stop(Context c) { ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(alarm(c)); }

    private static void later(BroadcastReceiver r, Context c) {
        if (!any(c)) { stop(c); return; }
        final BroadcastReceiver.PendingResult wait = r.goAsync(); final Context app = c.getApplicationContext();
        new Thread(() -> { try { ask(app); } catch (Exception e) { /* the PC is off or somewhere else: the last numbers stay */ } finally { wait.finish(); } }).start();
    }
    static void ask(Context c) throws Exception {
        Link l = new Link(saved(c)); String id = l.id(); Link.Reply a = l.ask("GET", "/api/widget", null);
        if (a.status == 200) put(c, id, new String(a.body, StandardCharsets.UTF_8), null);
    }

    /** New numbers of the PC with this id, from the app or from the alarm. Each PC keeps its own, and the chosen one is drawn. look: the colours of the app, null keeps the ones we have. */
    static void put(Context c, String id, String json, String look) throws Exception {
        JSONObject o = new JSONObject(json); o.put("at", System.currentTimeMillis());
        saved(c).edit().putString("widget-" + id, o.toString()).commit();
        if (look != null) look(c, look); else draw(c);
    }
    static void look(Context c, String look) throws Exception { saved(c).edit().putString("widgetLook", new JSONObject(look).toString()).commit(); draw(c); }

    // ---- drawing
    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        JSONObject d = read(c, chosen(c)), look = read(c, "widgetLook");
        for (Class<?> k : KINDS) for (int id : ids(c, k)) m.updateAppWidget(id, view(c, k, d, look, m.getAppWidgetOptions(id)));
    }
    private static String chosen(Context c) { return "widget-" + saved(c).getString("cur", ""); }
    private static JSONObject read(Context c, String key) { try { return new JSONObject(saved(c).getString(key, "{}")); } catch (Exception e) { return new JSONObject(); } }
    private static int color(JSONObject look, String key, int def) { try { return Color.parseColor(look.getString(key)); } catch (Exception e) { return def; } }

    /** How it will look, for the question Android asks before it adds one. */
    static Bundle preview(Context c, Class<?> k) { Bundle b = new Bundle(); b.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, view(c, k, read(c, chosen(c)), read(c, "widgetLook"), new Bundle())); return b; }
    private static RemoteViews view(Context c, Class<?> k, JSONObject d, JSONObject looks, Bundle size) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        JSONObject own = looks.optJSONObject(k == Screen.class ? "screen" : k == Apps.class ? "apps" : k == Cpu.class ? "cpu" : "gpu"), look = own == null ? looks : own;
        int bg = color(look, "bg", 0xff303135), ink = color(look, "ink", 0xfff0efec), soft = color(look, "soft", 0xffa6a5a0), accent = color(look, "accent", 0xffff5a1f);
        back(c, v, (bg & 0xffffff) | Math.round(2.55f * Math.max(0, Math.min(100, look.optInt("a", 100)))) << 24, size);
        v.setTextColor(R.id.label, soft); v.setTextColor(R.id.value, ink); v.setTextColor(R.id.small, soft); v.setTextColor(R.id.stamp, soft);
        boolean screen = k == Screen.class; String label, value = "--", small = "Open SysPulse once";
        int[] week = null; int[] range = null; JSONArray rows = null;
        if (screen) {
            label = "Screen today"; JSONArray w = d.optJSONArray("week");
            if (w != null && w.length() == 7) {
                week = new int[7]; for (int i = 0; i < 7; i++) week[i] = w.optInt(i);
                value = time(week[6]); boolean today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()).equals(d.optString("day"));
                if (!today) label = "Screen " + day(d.optString("day"));
                small = d.optInt("avg") > 0 ? "7 day average " + time(d.optInt("avg")) : today ? "Today" : "";
            }
        } else if (k == Apps.class) {
            boolean w = "week".equals(looks.optString("appsOf")), today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()).equals(d.optString("day"));
            label = w ? "Apps this week" : today || !d.has("day") ? "Apps today" : "Apps " + day(d.optString("day"));
            JSONObject a = d.optJSONObject("apps"); rows = a == null ? null : a.optJSONArray(w ? "week" : "day");
            if (rows != null) small = "Nothing counted yet"; else if (d.has("at")) small = "Needs the newer SysPulse";
        } else {
            label = k == Cpu.class ? "CPU average" : "GPU average"; JSONObject t = d.optJSONObject(k == Cpu.class ? "cpu" : "gpu");
            if (t != null) { range = new int[] { t.optInt("lo"), t.optInt("avg"), t.optInt("hi") }; value = range[1] + "°"; small = "Min " + range[0] + "°  Max " + range[2] + "°"; }
            else if (d.has("at")) small = "Not measured yet";
        }
        long at = d.optLong("at"); boolean same = new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date(at)).equals(new SimpleDateFormat("yyyyMMdd", Locale.US).format(new Date()));
        v.setTextViewText(R.id.stamp, at == 0 ? "" : new SimpleDateFormat(same ? "HH:mm" : "d/M HH:mm", Locale.US).format(new Date(at)));
        int w = Math.max(110, size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 160)) - 30, high = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 150);
        float fs = Math.max(0.5f, c.getResources().getConfiguration().fontScale); // (bigger letters in the settings of the phone need more room)
        int h = Math.round(high - 36 - 70 * fs); // what is left for the bars
        // a narrow one gets shorter words, so the number is never cut
        if (screen && small.startsWith("7 day average ")) { String t = small.substring(14); for (String s : new String[] { "7 day average " + t, "7 day avg " + t, "Avg " + t }) { small = s; if (wide(s, fs) <= w) break; } }
        // a low one gets a smaller number, and the lowest leaves out its name
        boolean low = high < 16 + 58 * fs; float room4 = (high - (low ? 8 : 16)) / fs - (low ? 17 : 34);
        v.setTextViewTextSize(R.id.value, TypedValue.COMPLEX_UNIT_SP, Math.max(13, Math.min(30, room4 / 1.2f)));
        v.setViewPadding(R.id.inside, Math.round(15 * c.getResources().getDisplayMetrics().density), Math.round((low ? 4 : 8) * c.getResources().getDisplayMetrics().density), Math.round(15 * c.getResources().getDisplayMetrics().density), Math.round((low ? 4 : 8) * c.getResources().getDisplayMetrics().density));
        v.setViewVisibility(R.id.head, low && k != Apps.class ? View.GONE : View.VISIBLE);
        if (low && range != null) small = (k == Cpu.class ? "CPU  " : "GPU  ") + small;
        v.setTextViewText(R.id.label, label); v.setTextViewText(R.id.value, value); v.setTextViewText(R.id.small, small);
        // the apps and games: as many as fit
        boolean list = rows != null && rows.length() > 0;
        v.removeAllViews(R.id.rows); v.setViewVisibility(R.id.rows, list ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.value, k == Apps.class ? View.GONE : View.VISIBLE); v.setViewVisibility(R.id.small, list ? View.GONE : View.VISIBLE);
        if (list) {
            int fit = Math.max(1, Math.min(rows.length(), (int) ((high - 16 - 17 * fs) / (12.5f + 17 * fs)))); float px = c.getResources().getDisplayMetrics().density; double most = Math.max(1, rows.optJSONArray(0).optDouble(1, 1));
            StringBuilder all = new StringBuilder();
            for (int i = 0; i < fit; i++) {
                JSONArray r = rows.optJSONArray(i); if (r == null) continue;
                RemoteViews one = new RemoteViews(c.getPackageName(), R.layout.widget_row); String t = time(r.optInt(1)); all.append(all.length() > 0 ? ", " : "").append(r.optString(0)).append(' ').append(t);
                one.setTextViewText(R.id.name, r.optString(0)); one.setTextColor(R.id.name, ink); one.setTextViewText(R.id.time, t); one.setTextColor(R.id.time, ink);
                one.setImageViewBitmap(R.id.bar, line((float) (r.optInt(1) / most), Math.min(w, 420), r.optInt(2) == 1 ? accent : ink, r.optInt(2) == 1 ? 255 : 130, soft, px)); v.addView(R.id.rows, one);
            }
            small = all.toString();
        }
        boolean room = h >= 26 && (week != null || range != null);
        v.setViewVisibility(R.id.chart, room ? View.VISIBLE : View.GONE);
        if (room) v.setImageViewBitmap(R.id.chart, chart(week, range, Math.min(w, 420), Math.min(h, range != null ? 28 : 90), accent, soft, c.getResources().getDisplayMetrics().density));
        v.setContentDescription(R.id.back, label + ", " + (k == Apps.class ? "" : value + ", ") + small);
        Intent open = new Intent(c, Main.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** The background, in one plain colour with its own transparency. Not a colour filter over a white shape: on Xiaomi phones (HyperOS) that stays grey. */
    private static void back(Context c, RemoteViews v, int argb, Bundle size) {
        if (Build.VERSION.SDK_INT >= 31) {
            v.setInt(R.id.back, "setBackgroundColor", argb);
            v.setViewOutlinePreferredRadius(R.id.back, 24, TypedValue.COMPLEX_UNIT_DIP); v.setBoolean(R.id.back, "setClipToOutline", true); return;
        }
        float px = c.getResources().getDisplayMetrics().density; // (Android 10 and 11 cannot round it by themselves: a drawn one)
        int w = Math.round(px * Math.max(110, size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 160))), h = Math.round(px * Math.max(40, size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 150)));
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); p.setColor(argb); new Canvas(b).drawRoundRect(0, 0, w, h, 24 * px, 24 * px, p);
        v.setInt(R.id.back, "setBackgroundColor", 0); v.setImageViewBitmap(R.id.back, b);
    }

    /** The last seven days as bars, or where the average is between the lowest and the highest. */
    private static Bitmap chart(int[] week, int[] range, int wdp, int hdp, int accent, int soft, float px) {
        int w = Math.round(wdp * px), h = Math.round(hdp * px); Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas g = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (week != null) {
            int most = 1; for (int x : week) most = Math.max(most, x);
            float gap = 5 * px, one = (w - 6 * gap) / 7, r = Math.min(4 * px, one / 2);
            for (int i = 0; i < 7; i++) { float t = week[i] == 0 ? 2 * px : Math.max(4 * px, h * (week[i] / (float) most)); p.setColor(week[i] == 0 ? soft : accent); p.setAlpha(week[i] == 0 ? 90 : i == 6 ? 255 : 130); g.drawRoundRect(i * (one + gap), h - t, i * (one + gap) + one, h, r, r, p); }
        } else {
            float t = 8 * px, y = (h - t) / 2, at = range[2] > range[0] ? (range[1] - range[0]) / (float) (range[2] - range[0]) : 0.5f, x = t + at * (w - 2 * t);
            p.setColor(soft); p.setAlpha(70); g.drawRoundRect(0, y, w, y + t, t / 2, t / 2, p);
            p.setColor(accent); g.drawRoundRect(0, y, x, y + t, t / 2, t / 2, p); g.drawCircle(x, h / 2f, t * 0.95f, p);
        }
        return b;
    }
    private static Bitmap line(float part, int wdp, int color, int alpha, int soft, float px) {
        int w = Math.round(wdp * px), h = Math.round(4 * px); Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888); Canvas g = new Canvas(b); Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(soft); p.setAlpha(55); g.drawRoundRect(0, 0, w, h, h / 2f, h / 2f, p);
        p.setColor(color); p.setAlpha(alpha); g.drawRoundRect(0, 0, Math.max(h, w * part), h, h / 2f, h / 2f, p);
        return b;
    }
    private static float wide(String s, float fs) { Paint p = new Paint(); p.setTextSize(12.5f * fs); return p.measureText(s); }
    private static String time(int m) { return m < 60 ? m + "m" : m / 60 + "h " + String.format(Locale.US, "%02d", m % 60) + "m"; }
    private static String day(String iso) { try { return new SimpleDateFormat("EEE d MMM", Locale.UK).format(new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(iso)); } catch (Exception e) { return iso; } }
}
