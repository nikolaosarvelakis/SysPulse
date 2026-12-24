package io.syspulse.phone;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;

/** The Wrapped as a picture: Android asks which app to send it with. Only that one file can be read by others. */
public final class Share extends ContentProvider {
    private static final String TITLE = "SysPulse Wrapped.png";
    private static File file(Context c) { return new File(c.getCacheDir(), "wrapped.png"); }

    /** Keeps the picture, before anyone asks to send it. */
    static synchronized boolean ready(Activity a, String png) {
        try {
            byte[] b = Base64.decode(png, Base64.DEFAULT);
            if (b.length < 8 || b[0] != (byte) 0x89 || b[1] != 'P') return false;
            File f = file(a), part = new File(a.getCacheDir(), "wrapped.part"); // (whole or not at all: another app may still be reading the one before)
            try (FileOutputStream o = new FileOutputStream(part)) { o.write(b); }
            return part.renameTo(f);
        } catch (Exception e) { return false; }
    }

    static boolean now(Activity a) {
        try {
            if (!file(a).isFile()) return false;
            // (a new address every time, or the apps show the picture before it)
            Uri u = Uri.parse("content://io.syspulse.phone.share/" + System.currentTimeMillis() + ".png");
            Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newUri(a.getContentResolver(), TITLE, u)); // (the small picture in the list)
            a.runOnUiThread(() -> {
                try { a.startActivity(Intent.createChooser(i, null)); } catch (Exception e) { /* no app for pictures */ }
            });
            return true;
        } catch (Exception e) { return false; }
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "image/png"; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] want, String s, String[] b, String o) {
        MatrixCursor m = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }); m.addRow(new Object[] { TITLE, file(getContext()).length() }); return m;
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
