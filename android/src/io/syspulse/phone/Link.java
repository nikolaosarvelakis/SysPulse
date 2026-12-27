package io.syspulse.phone;

import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The way to the user's PC, and to nothing else. The QR on the PC gives its addresses and the sha256 of its certificate.
 * Any other computer fails while the connection is being made, before the key or any data is sent.
 * There may be more than one PC ("pcs"); all requests go to the chosen one ("cur").
 */
final class Link {
    static final class Reply { int status; byte[] body; }

    /** One PC: where it may be found, and how it is recognised. */
    private static final class Pc {
        final List<String> hosts = new ArrayList<>();
        int port;
        String pin = "", key = "", name = "";
        String id() { return pin.substring(0, 16); }
        SSLSocketFactory tls;
    }

    private final SharedPreferences saved;
    private volatile Pc pc, next; // next: scanned, but the PC has not accepted us yet

    private static final Object LOCK = new Object(); // the widgets ask with a Link of their own: the list is always read again before it changes

    Link(SharedPreferences saved) {
        this.saved = saved;
        synchronized (LOCK) {
            if (saved.contains("key")) try { // the first versions knew only one PC
                Pc p = make(new JSONArray(saved.getString("hosts", "[]")), saved.getInt("port", 0), saved.getString("pin", ""));
                p.key = saved.getString("key", ""); put(p);
                saved.edit().putString("cur", p.id()).putString("widget-" + p.id(), saved.getString("widget", "{}")).commit();
            } catch (Exception e) { /* it was not whole */ } finally { saved.edit().remove("key").remove("hosts").remove("port").remove("pin").remove("widget").commit(); }
            pc = find(saved.getString("cur", ""));
        }
    }

    /** The way to one of the known PCs, also when another one is chosen. */
    Link(SharedPreferences saved, String id) { this.saved = saved; synchronized (LOCK) { pc = find(id); } }

    // ---- the PCs this phone knows
    private JSONArray list() { try { return new JSONArray(saved.getString("pcs", "[]")); } catch (Exception e) { return new JSONArray(); } }
    private Pc find(String id) {
        JSONArray l = list();
        for (int i = 0; i < l.length(); i++) try {
            JSONObject o = l.getJSONObject(i);
            if (!o.getString("pin").startsWith(id) || id.length() != 16) continue;
            Pc p = make(o.getJSONArray("hosts"), o.getInt("port"), o.getString("pin")); p.key = o.getString("key"); p.name = o.optString("name"); return p;
        } catch (Exception e) { /* not this one */ }
        return null;
    }
    private static JSONObject json(Pc p) throws Exception {
        JSONArray h; synchronized (p.hosts) { h = new JSONArray(p.hosts); }
        return new JSONObject().put("hosts", h).put("port", p.port).put("pin", p.pin).put("key", p.key).put("name", p.name);
    }
    /** Adds it, or writes it again where it was. */
    private void put(Pc p) throws Exception {
        JSONArray l = list(), out = new JSONArray(); boolean was = false;
        for (int i = 0; i < l.length(); i++) { JSONObject o = l.getJSONObject(i); boolean same = p.pin.equals(o.optString("pin")); out.put(same ? json(p) : o); was |= same; }
        if (!was) out.put(json(p));
        saved.edit().putString("pcs", out.toString()).commit();
    }
    private void drop(String pin) {
        JSONArray l = list(), out = new JSONArray();
        for (int i = 0; i < l.length(); i++) { JSONObject o = l.optJSONObject(i); if (o != null && !pin.equals(o.optString("pin"))) out.put(o); }
        saved.edit().putString("pcs", out.toString()).commit();
    }

    boolean ready() { return pc != null; }

    /** Which PC the numbers on this phone belong to; empty when there is none. */
    String id() { Pc p = pc; return p == null ? "" : p.id(); }
    /** For the pages: [{ id, name, on }], never a key. */
    String devices() {
        JSONArray l = list(), out = new JSONArray(); String cur = id();
        for (int i = 0; i < l.length(); i++) try { JSONObject o = l.getJSONObject(i); String id = o.getString("pin").substring(0, 16); out.put(new JSONObject().put("id", id).put("name", o.optString("name")).put("on", id.equals(cur))); } catch (Exception e) { /* skip it */ }
        return out.toString();
    }
    boolean choose(String id) {
        synchronized (LOCK) { Pc p = find(id); if (p == null) return false; pc = p; next = null; saved.edit().putString("cur", id).commit(); return true; }
    }
    /** What the PC calls itself. A PC that lost its settings comes back as a new one with the same name and place: the old one goes. */
    void name(String name) {
        synchronized (LOCK) {
            Pc p = pc; if (p == null || name == null || name.isEmpty()) return;
            p.name = name.length() > 40 ? name.substring(0, 40) : name; keep(p);
            JSONArray l = list();
            for (int i = 0; i < l.length(); i++) {
                JSONObject o = l.optJSONObject(i); JSONArray h = o == null ? null : o.optJSONArray("hosts");
                if (h == null || p.pin.equals(o.optString("pin")) || !p.name.equals(o.optString("name")) || o.optInt("port") != p.port) continue;
                for (int j = 0; j < h.length(); j++) if (p.hosts.contains(h.optString(j))) { drop(o.optString("pin")); break; }
            }
        }
    }

    /** This phone was removed on the PC, or its user disconnected it. The other PCs stay. */
    void forget() { synchronized (LOCK) { Pc p = pc; pc = null; next = null; if (p != null) drop(p.pin); } }

    /** One PC goes from this phone, the chosen one or another. */
    void remove(String id) { if (id.equals(id())) { forget(); return; } synchronized (LOCK) { Pc p = find(id); if (p != null) drop(p.pin); } }

    void scanned(JSONArray hosts, int port, String pin) throws Exception { next = make(hosts, port, pin); }

    /** The PC took the code from the QR and gave us a key. It becomes the chosen one. */
    void accepted(String key) {
        synchronized (LOCK) {
            Pc p = next;
            if (p == null || key == null || !key.matches("[\\w-]{16,100}")) return;
            Pc was = find(p.id()); if (was != null) p.name = was.name;
            p.key = key; next = null;
            try { put(p); } catch (Exception e) { return; }
            pc = p; saved.edit().putString("cur", p.id()).commit();
        }
    }

    /** The PC tells where else it can be found, for when the router gives it another address. */
    void hosts(JSONArray hosts) throws Exception {
        Pc p = pc;
        if (p == null) return;
        List<String> all = clean(hosts);
        synchronized (p.hosts) { String works = p.hosts.get(0); all.remove(works); all.add(0, works); p.hosts.clear(); p.hosts.addAll(all); } // the one that just worked stays first
        keep(p);
    }

    /** Only when it is still in the list: it may have been removed while it was being asked. */
    private void keep(Pc p) { synchronized (LOCK) { if (find(p.id()) != null) try { put(p); } catch (Exception e) { /* the old one stays */ } } }

    private static List<String> clean(JSONArray hosts) throws Exception {
        List<String> out = new ArrayList<>();
        for (int i = 0; i < hosts.length() && out.size() < 6; i++) {
            String h = hosts.getString(i);
            if ((h.matches("\\d{1,3}(\\.\\d{1,3}){3}") || h.matches("[A-Za-z0-9-]{1,63}\\.local")) && !out.contains(h)) out.add(h);
        }
        return out;
    }

    private static Pc make(JSONArray hosts, int port, final String pin) throws Exception {
        Pc p = new Pc();
        p.hosts.addAll(clean(hosts)); p.port = port; p.pin = pin;
        if (p.hosts.isEmpty() || port < 1 || port > 65535 || !pin.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("not a PC");
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(null, new TrustManager[] { new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] chain, String type) throws CertificateException { throw new CertificateException(); }
            @Override public void checkServerTrusted(X509Certificate[] chain, String type) throws CertificateException {
                String got;
                try { got = sha256(chain[0].getEncoded()); } catch (Exception e) { throw new CertificateException(e); }
                if (!MessageDigest.isEqual(got.getBytes(), pin.getBytes())) throw new CertificateException("another computer");
            }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } }, null);
        p.tls = c.getSocketFactory();
        return p;
    }

    static String sha256(byte[] b) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
        return s.toString();
    }

    Reply ask(String method, String path, byte[] body) throws IOException {
        boolean pairing = path.equals("/api/pair");
        Pc p = pairing ? next : pc;
        if (p == null || !path.startsWith("/api/")) throw new IOException("no PC");
        List<String> hosts; synchronized (p.hosts) { hosts = new ArrayList<>(p.hosts); }
        IOException last = null;
        for (int n = 0; n < hosts.size(); n++) {
            if (n == 1) { List<String> open = answering(hosts.subList(1, hosts.size()), p.port); hosts = new ArrayList<>(hosts.subList(0, 1)); hosts.addAll(open); if (open.isEmpty()) break; } // left home, or the PC is off
            String host = hosts.get(n);
            HttpsURLConnection c = (HttpsURLConnection) new URL("https", host, p.port, path).openConnection();
            boolean there = false;
            try {
                c.setSSLSocketFactory(p.tls);
                c.setHostnameVerifier((name, session) -> true); // the certificate itself was compared above
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(2500); c.setReadTimeout(20000);
                c.setRequestMethod(method);
                Pc known = pairing ? find(p.id()) : p; // when we scan again, the PC replaces the old key instead of listing the phone twice
                if (known != null && !known.key.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + known.key);
                if (body != null) { c.setDoOutput(true); c.setFixedLengthStreamingMode(body.length); } // before connecting, or it refuses
                c.connect(); there = true;
                if (body != null) c.getOutputStream().write(body);
                Reply r = new Reply();
                r.status = c.getResponseCode();
                r.body = read(r.status < 400 ? c.getInputStream() : c.getErrorStream());
                if (!host.equals(hosts.get(0))) { synchronized (p.hosts) { p.hosts.remove(host); p.hosts.add(0, host); } if (!pairing) keep(p); } // try it first from now on
                return r;
            } catch (IOException e) {
                last = e; c.disconnect();
                if (there) throw e; // it is there: do not send the same thing again to another address
            }
        }
        throw last == null ? new IOException("nowhere to ask") : last;
    }

    /** Knocks on all these addresses at the same time, so it takes one wait and not one for each. Sends nothing. First the one that answered first. */
    private static List<String> answering(List<String> hosts, int port) {
        List<String> open = new ArrayList<>(); CountDownLatch left = new CountDownLatch(hosts.size());
        for (String h : hosts) {
            Thread t = new Thread(() -> {
                try (Socket s = new Socket()) { s.connect(new InetSocketAddress(h, port), 2500); synchronized (open) { open.add(h); open.notifyAll(); } }
                catch (Exception e) { /* not there */ } finally { left.countDown(); synchronized (open) { open.notifyAll(); } }
            });
            t.setDaemon(true); t.start();
        }
        long end = System.nanoTime() + 3_000_000_000L;
        synchronized (open) {
            try { for (long ms; open.isEmpty() && left.getCount() > 0 && (ms = (end - System.nanoTime()) / 1_000_000) > 0;) open.wait(ms); if (!open.isEmpty() && left.getCount() > 0) open.wait(150); } // (a moment for the others: one of them may be another computer)
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
            return new ArrayList<>(open);
        }
    }

    static byte[] read(InputStream in) throws IOException {
        if (in == null) return new byte[0];
        try (InputStream i = in) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384];
            for (int n; (n = i.read(b)) > 0;) { o.write(b, 0, n); if (o.size() > 40_000_000) throw new IOException("too big"); }
            return o.toByteArray();
        }
    }
}
