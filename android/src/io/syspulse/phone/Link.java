package io.syspulse.phone;

import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONArray;

/**
 * The way to the user's PC, and to nothing else. The QR on the PC gives its addresses and the sha256 of its certificate.
 * Any other computer fails while the connection is being made, before the key or any data is sent.
 */
final class Link {
    static final class Reply { int status; byte[] body; }

    /** One PC: where it may be found, and how it is recognised. */
    private static final class Pc {
        final List<String> hosts = new ArrayList<>();
        int port;
        String pin = "", key = "";
        SSLSocketFactory tls;
    }

    private final SharedPreferences saved;
    private volatile Pc pc, next; // next: scanned, but the PC has not accepted us yet

    Link(SharedPreferences saved) {
        this.saved = saved;
        try {
            if (!saved.getString("key", "").isEmpty()) {
                Pc p = make(new JSONArray(saved.getString("hosts", "[]")), saved.getInt("port", 0), saved.getString("pin", ""));
                p.key = saved.getString("key", "");
                pc = p;
            }
        } catch (Exception e) { pc = null; }
    }

    boolean ready() { return pc != null; }

    /** This phone was removed on the PC, or its user disconnected it. */
    void forget() { pc = null; next = null; saved.edit().remove("key").remove("hosts").remove("port").remove("pin").apply(); }

    void scanned(JSONArray hosts, int port, String pin) throws Exception { next = make(hosts, port, pin); }

    /** The PC took the code from the QR and gave us a key. */
    void accepted(String key) {
        Pc p = next;
        if (p == null || key == null || !key.matches("[\\w-]{16,100}")) return;
        p.key = key; pc = p; next = null; keep();
    }

    /** The PC tells where else it can be found, for when the router gives it another address. */
    void hosts(JSONArray hosts) throws Exception {
        Pc p = pc;
        if (p == null) return;
        List<String> all = clean(hosts);
        synchronized (p.hosts) { String works = p.hosts.get(0); all.remove(works); all.add(0, works); p.hosts.clear(); p.hosts.addAll(all); } // the one that just worked stays first
        keep();
    }

    private void keep() {
        Pc p = pc;
        JSONArray h; synchronized (p.hosts) { h = new JSONArray(p.hosts); }
        saved.edit().putString("hosts", h.toString()).putInt("port", p.port).putString("pin", p.pin).putString("key", p.key).apply();
    }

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
        for (String host : hosts) {
            HttpsURLConnection c = (HttpsURLConnection) new URL("https", host, p.port, path).openConnection();
            boolean there = false;
            try {
                c.setSSLSocketFactory(p.tls);
                c.setHostnameVerifier((name, session) -> true); // the certificate itself was compared above
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(2500); c.setReadTimeout(20000);
                c.setRequestMethod(method);
                Pc known = pairing ? pc : p; // when we scan again, the PC replaces the old key instead of listing the phone twice
                if (known != null && known.pin.equals(p.pin) && !known.key.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + known.key);
                if (body != null) { c.setDoOutput(true); c.setFixedLengthStreamingMode(body.length); } // before connecting, or it refuses
                c.connect(); there = true;
                if (body != null) c.getOutputStream().write(body);
                Reply r = new Reply();
                r.status = c.getResponseCode();
                r.body = read(r.status < 400 ? c.getInputStream() : c.getErrorStream());
                if (!host.equals(hosts.get(0))) { synchronized (p.hosts) { p.hosts.remove(host); p.hosts.add(0, host); } if (p == pc) keep(); } // try it first from now on
                return r;
            } catch (IOException e) {
                last = e; c.disconnect();
                if (there) throw e; // it is there: do not send the same thing again to another address
            }
        }
        throw last == null ? new IOException("nowhere to ask") : last;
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
