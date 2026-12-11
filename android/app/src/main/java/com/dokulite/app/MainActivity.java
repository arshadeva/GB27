package com.dokulite.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * DokuLite: pembuka dokumen ringan. Tampilan dan pembaca dokumen ada di WebView (assets/www),
 * sisi Android mengurus pemilihan file, intent "Buka dengan", file terbaru, pemindaian dokumen,
 * dan menyajikan isi file ke WebView lewat alamat https://appassets.androidplatform.net/__doc/...
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String BASE = "https://" + HOST + "/";
    static final int REQ_PICK = 11;
    static final int REQ_PERM = 12;
    static final int MAX_RECENT = 40;
    static final long MAX_COPY = 80L * 1024 * 1024;

    static final String[] DOC_EXT = {
            "pdf", "doc", "docx", "docm", "dot", "dotx", "dotm", "xls", "xlsx", "xlsm", "xlsb", "xlt", "xltx", "xltm",
            "csv", "tsv", "ppt", "pptx", "pptm", "pps", "ppsx", "ppsm", "pot", "potx", "odt", "ods", "odp", "ott",
            "rtf", "txt", "epub", "md", "json", "xml", "html", "htm", "mht", "mhtml", "log"
    };

    WebView web;
    volatile boolean pageReady = false;
    volatile String pendingOpen = null;
    final Map<String, Doc> docs = new ConcurrentHashMap<>();
    final ExecutorService io = Executors.newCachedThreadPool();

    static class Doc {
        String token, name, mime, src, recentId;
        Uri uri;
        File file;
        long size = -1;
    }

    // ------------------------------------------------------------------ lifecycle

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 21) w.setStatusBarColor(Color.parseColor("#1A56DB"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F3F5F9"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Api(), "Android");
        setContentView(web);
        handleIntent(getIntent());
        web.loadUrl(BASE + "index.html");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    public void onBackPressed() {
        if (web == null || !pageReady) { super.onBackPressed(); return; }
        web.evaluateJavascript("(window.__dl && window.__dl.back) ? window.__dl.back() : 'exit'", value -> {
            if (value == null || !value.contains("handled")) finish();
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            if (pageReady) js("window.__dl && window.__dl.onResume && window.__dl.onResume()");
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.destroy(); web = null; }
        io.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERM) js("window.__dl && window.__dl.onResume && window.__dl.onResume()");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PICK) return;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            js("window.__dl && window.__dl.onCancel && window.__dl.onCancel()");
            return;
        }
        final Uri uri = data.getData();
        boolean persisted = false;
        try {
            getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            persisted = true;
        } catch (Exception ignored) {
        }
        final boolean p = persisted;
        io.execute(() -> {
            Doc d = docFromUri(uri, data.getType(), "pick");
            if (d == null) { jsError("File tidak bisa dibaca."); return; }
            addRecent(d, p);
            deliver(d);
        });
    }

    // ------------------------------------------------------------------ intents

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            Object o = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (o instanceof Uri) uri = (Uri) o;
            if (uri == null) {
                CharSequence txt = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (txt != null) {
                    openSharedText(txt.toString());
                    return;
                }
            }
        }
        if (uri == null) return;
        final Uri u = uri;
        final String type = intent.getType();
        // tandai supaya intent yang sama tidak dibuka ulang saat activity dibuat ulang
        intent.setAction(Intent.ACTION_MAIN);
        io.execute(() -> {
            Doc d = docFromUri(u, type, "intent");
            if (d == null) { jsError("File tidak bisa dibaca dari aplikasi asal."); return; }
            boolean persisted = false;
            try {
                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                persisted = true;
            } catch (Exception ignored) {
            }
            deliver(d);
            if (persisted || d.file != null) addRecent(d, true);
            else copyForRecent(d);
        });
    }

    private void openSharedText(String text) {
        try {
            File dir = new File(getCacheDir(), "shared");
            dir.mkdirs();
            File f = new File(dir, "teks-dibagikan.txt");
            FileOutputStream out = new FileOutputStream(f);
            out.write(text.getBytes("UTF-8"));
            out.close();
            Doc d = new Doc();
            d.file = f;
            d.name = f.getName();
            d.mime = "text/plain";
            d.size = f.length();
            d.src = "intent";
            deliver(d);
        } catch (Exception e) {
            jsError("Teks tidak bisa dibuka.");
        }
    }

    // ------------------------------------------------------------------ documents

    private Doc register(Doc d) {
        d.token = UUID.randomUUID().toString().replace("-", "");
        docs.put(d.token, d);
        return d;
    }

    private Doc docFromUri(Uri uri, String typeHint, String src) {
        try {
            if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
                File f = new File(uri.getPath());
                if (!f.canRead()) return null;
                return docFromFile(f, src);
            }
            Doc d = new Doc();
            d.uri = uri;
            d.src = src;
            d.mime = getContentResolver().getType(uri);
            if (d.mime == null) d.mime = typeHint;
            Cursor c = null;
            try {
                c = getContentResolver().query(uri, null, null, null, null);
                if (c != null && c.moveToFirst()) {
                    int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int si = c.getColumnIndex(OpenableColumns.SIZE);
                    if (ni >= 0 && !c.isNull(ni)) d.name = c.getString(ni);
                    if (si >= 0 && !c.isNull(si)) d.size = c.getLong(si);
                }
            } catch (Exception ignored) {
            } finally {
                if (c != null) c.close();
            }
            if (d.name == null || d.name.isEmpty()) {
                String seg = uri.getLastPathSegment();
                d.name = seg != null ? seg.substring(seg.lastIndexOf('/') + 1) : "dokumen";
            }
            if (d.name.indexOf('.') < 0 && d.mime != null) {
                String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(d.mime);
                if (ext != null) d.name = d.name + "." + ext;
            }
            if (d.size < 0) {
                try {
                    ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(uri, "r");
                    if (pfd != null) { d.size = pfd.getStatSize(); pfd.close(); }
                } catch (Exception ignored) {
                }
            }
            // pastikan benar-benar bisa dibaca
            InputStream test = getContentResolver().openInputStream(uri);
            if (test == null) return null;
            test.close();
            return register(d);
        } catch (Exception e) {
            return null;
        }
    }

    private Doc docFromFile(File f, String src) {
        if (f == null || !f.exists() || !f.canRead() || f.isDirectory()) return null;
        Doc d = new Doc();
        d.file = f;
        d.name = f.getName();
        d.size = f.length();
        d.src = src;
        String ext = extOf(d.name);
        d.mime = ext.isEmpty() ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return register(d);
    }

    private JSONObject docJson(Doc d) {
        JSONObject o = new JSONObject();
        try {
            o.put("token", d.token);
            o.put("name", d.name);
            o.put("size", d.size);
            o.put("mime", d.mime == null ? "" : d.mime);
            o.put("url", "/__doc/" + d.token);
            o.put("src", d.src);
            o.put("recentId", d.recentId == null ? "" : d.recentId);
            o.put("path", d.file != null ? d.file.getAbsolutePath() : "");
        } catch (Exception ignored) {
        }
        return o;
    }

    private void deliver(Doc d) {
        final String json = docJson(d).toString();
        runOnUiThread(() -> {
            if (pageReady) js("window.__dl.onFile(" + json + ")");
            else pendingOpen = json;
        });
    }

    private void js(final String code) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript(code, null);
        });
    }

    private void jsError(String msg) {
        js("window.__dl && window.__dl.onError(" + JSONObject.quote(msg) + ")");
    }

    static String extOf(String name) {
        if (name == null) return "";
        int i = name.lastIndexOf('.');
        return i < 0 ? "" : name.substring(i + 1).toLowerCase(Locale.ROOT);
    }

    // ------------------------------------------------------------------ recent files

    private SharedPreferences prefs() {
        return getSharedPreferences("dokulite", Context.MODE_PRIVATE);
    }

    private synchronized JSONArray loadRecents() {
        try {
            return new JSONArray(prefs().getString("recent", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private synchronized void saveRecents(JSONArray a) {
        prefs().edit().putString("recent", a.toString()).apply();
    }

    private File copyDir() {
        File dir = new File(getFilesDir(), "recent");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private synchronized void addRecent(Doc d, boolean usable) {
        if (!usable) return;
        try {
            String key = d.file != null ? "f:" + d.file.getAbsolutePath() : "u:" + d.uri.toString();
            String id = Integer.toHexString(key.hashCode()) + Long.toHexString(Math.max(0, d.size));
            d.recentId = id;
            JSONObject e = new JSONObject();
            e.put("id", id);
            e.put("name", d.name);
            e.put("size", d.size);
            e.put("mime", d.mime == null ? "" : d.mime);
            e.put("time", System.currentTimeMillis());
            if (d.file != null) e.put("path", d.file.getAbsolutePath());
            else e.put("uri", d.uri.toString());
            JSONArray old = loadRecents();
            JSONArray out = new JSONArray();
            out.put(e);
            for (int i = 0; i < old.length(); i++) {
                JSONObject o = old.optJSONObject(i);
                if (o == null || id.equals(o.optString("id"))) continue;
                if (out.length() >= MAX_RECENT) { dropCopy(o); continue; }
                out.put(o);
            }
            saveRecents(out);
        } catch (Exception ignored) {
        }
    }

    private void dropCopy(JSONObject o) {
        String p = o.optString("path", "");
        if (!p.isEmpty() && p.startsWith(copyDir().getAbsolutePath())) new File(p).delete();
    }

    /** File dari WhatsApp dll. biasanya izinnya sementara: salin supaya tetap bisa dibuka dari "Terbaru". */
    private void copyForRecent(Doc d) {
        if (d.uri == null || d.size > MAX_COPY) return;
        try {
            String safe = d.name.replaceAll("[\\\\/:*?\"<>|]", "_");
            File dir = new File(copyDir(), Long.toHexString(System.currentTimeMillis()));
            dir.mkdirs();
            File f = new File(dir, safe);
            InputStream in = getContentResolver().openInputStream(d.uri);
            if (in == null) return;
            OutputStream out = new FileOutputStream(f);
            byte[] buf = new byte[65536];
            int n;
            long total = 0;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                total += n;
                if (total > MAX_COPY) break;
            }
            in.close();
            out.close();
            if (total > MAX_COPY) { f.delete(); dir.delete(); return; }
            Doc c = new Doc();
            c.file = f;
            c.name = d.name;
            c.size = f.length();
            c.mime = d.mime;
            addRecent(c, true);
            js("window.__dl && window.__dl.onRecentChanged && window.__dl.onRecentChanged()");
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------------ scanning

    private boolean hasAllFilesAccess() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        if (Build.VERSION.SDK_INT >= 23)
            return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        return true;
    }

    private JSONArray scanDocuments() {
        Set<String> exts = new HashSet<>();
        for (String e : DOC_EXT) exts.add(e);
        List<JSONObject> found = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        try {
            Uri files = MediaStore.Files.getContentUri("external");
            String[] proj = {MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.SIZE, MediaStore.Files.FileColumns.DATE_MODIFIED};
            StringBuilder sel = new StringBuilder();
            List<String> args = new ArrayList<>();
            for (String e : DOC_EXT) {
                if (sel.length() > 0) sel.append(" OR ");
                sel.append(MediaStore.Files.FileColumns.DATA).append(" LIKE ?");
                args.add("%." + e);
            }
            Cursor c = getContentResolver().query(files, proj, sel.toString(), args.toArray(new String[0]), null);
            if (c != null) {
                while (c.moveToNext() && found.size() < 8000) {
                    String path = c.getString(0);
                    if (path == null || seen.contains(path)) continue;
                    File f = new File(path);
                    if (!f.isFile()) continue;
                    if (!exts.contains(extOf(f.getName()))) continue;
                    seen.add(path);
                    found.add(fileEntry(f));
                }
                c.close();
            }
        } catch (Exception ignored) {
        }
        if (found.size() < 3) {
            File root = Environment.getExternalStorageDirectory();
            walk(root, exts, found, seen, 0);
        }
        JSONArray a = new JSONArray();
        for (JSONObject o : found) a.put(o);
        return a;
    }

    private JSONObject fileEntry(File f) {
        JSONObject o = new JSONObject();
        try {
            o.put("path", f.getAbsolutePath());
            o.put("name", f.getName());
            o.put("size", f.length());
            o.put("time", f.lastModified());
            File p = f.getParentFile();
            o.put("folder", p != null ? p.getName() : "");
        } catch (Exception ignored) {
        }
        return o;
    }

    private void walk(File dir, Set<String> exts, List<JSONObject> out, Set<String> seen, int depth) {
        if (dir == null || depth > 9 || out.size() >= 8000) return;
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            String n = f.getName();
            if (n.startsWith(".")) continue;
            if (f.isDirectory()) {
                if (depth == 0 && n.equals("Android")) continue;
                walk(f, exts, out, seen, depth + 1);
            } else if (exts.contains(extOf(n))) {
                String p = f.getAbsolutePath();
                if (seen.add(p)) out.add(fileEntry(f));
            }
        }
    }

    // ------------------------------------------------------------------ sharing

    private Uri shareUri(Doc d) {
        if (d.uri != null) return d.uri;
        return DocProvider.uriFor(this, d.file);
    }

    private void shareDoc(Doc d, boolean view) {
        try {
            Uri u = shareUri(d);
            String mime = d.mime == null || d.mime.isEmpty() ? "application/octet-stream" : d.mime;
            Intent i;
            if (view) {
                i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(u, mime);
            } else {
                i = new Intent(Intent.ACTION_SEND);
                i.setType(mime);
                i.putExtra(Intent.EXTRA_STREAM, u);
                i.setClipData(ClipData.newRawUri(d.name, u));
            }
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(i, view ? "Buka dengan" : "Bagikan"));
        } catch (Exception e) {
            Toast.makeText(this, "Tidak ada aplikasi yang bisa dipakai.", Toast.LENGTH_SHORT).show();
        }
    }

    // ------------------------------------------------------------------ serving to WebView

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String p = u.getPath();
            if (p == null || p.equals("/") || p.isEmpty()) p = "/index.html";
            if (p.startsWith("/__doc/")) return serveDoc(p.substring(7), req.getRequestHeaders());
            return serveAsset(p);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (HOST.equals(u.getHost())) return false;
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, u);
                startActivity(i);
            } catch (ActivityNotFoundException ignored) {
            }
            return true;
        }
    }

    static String mimeFor(String path) {
        String ext = extOf(path);
        switch (ext) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "gif": return "image/gif";
            case "ttf": return "font/ttf";
            case "otf": return "font/otf";
            case "woff2": return "font/woff2";
            case "icc": case "bcmap": case "pfb": default: return "application/octet-stream";
        }
    }

    private static Map<String, String> baseHeaders() {
        Map<String, String> h = new HashMap<>();
        h.put("Access-Control-Allow-Origin", "*");
        h.put("Cache-Control", "no-store");
        return h;
    }

    private WebResourceResponse serveAsset(String path) {
        try {
            String clean = path.replace("..", "");
            InputStream in = getAssets().open("www" + clean);
            String mime = mimeFor(clean);
            boolean text = mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml");
            Map<String, String> h = baseHeaders();
            h.put("Cache-Control", "max-age=86400");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", h, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", baseHeaders(),
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    private WebResourceResponse serveDoc(String token, Map<String, String> reqHeaders) {
        Doc d = docs.get(token);
        Map<String, String> h = baseHeaders();
        if (d == null) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        }
        try {
            String range = null;
            if (reqHeaders != null) {
                for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                    if ("range".equalsIgnoreCase(e.getKey())) range = e.getValue();
                }
            }
            long size = d.size;
            if (d.file != null) size = d.file.length();
            if (range != null && size > 0 && range.startsWith("bytes=")) {
                String[] parts = range.substring(6).split("-", -1);
                long start = Long.parseLong(parts[0].trim());
                long end = parts.length > 1 && !parts[1].trim().isEmpty() ? Long.parseLong(parts[1].trim()) : size - 1;
                if (end >= size) end = size - 1;
                if (start <= end) {
                    InputStream in = openAt(d, start);
                    long len = end - start + 1;
                    h.put("Content-Range", "bytes " + start + "-" + end + "/" + size);
                    h.put("Content-Length", String.valueOf(len));
                    h.put("Accept-Ranges", "bytes");
                    return new WebResourceResponse("application/octet-stream", null, 206, "Partial Content", h,
                            new LimitedStream(in, len));
                }
            }
            InputStream in = openAt(d, 0);
            if (size > 0) {
                h.put("Content-Length", String.valueOf(size));
                h.put("Accept-Ranges", "bytes");
            }
            return new WebResourceResponse("application/octet-stream", null, 200, "OK", h, in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 500, "Error", h, new ByteArrayInputStream(new byte[0]));
        }
    }

    private InputStream openAt(Doc d, long start) throws IOException {
        if (d.file != null) {
            FileInputStream fin = new FileInputStream(d.file);
            if (start > 0) fin.getChannel().position(start);
            return fin;
        }
        if (start > 0) {
            try {
                ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(d.uri, "r");
                if (pfd != null) {
                    FileInputStream fin = new ParcelFileDescriptor.AutoCloseInputStream(pfd);
                    fin.getChannel().position(start);
                    return fin;
                }
            } catch (Exception ignored) {
            }
        }
        InputStream in = getContentResolver().openInputStream(d.uri);
        if (in == null) throw new IOException("null stream");
        long left = start;
        while (left > 0) {
            long k = in.skip(left);
            if (k <= 0) {
                if (in.read() < 0) break;
                k = 1;
            }
            left -= k;
        }
        return in;
    }

    static class LimitedStream extends FilterInputStream {
        long left;

        LimitedStream(InputStream in, long len) {
            super(in);
            left = len;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int b = super.read();
            if (b >= 0) left--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (left <= 0) return -1;
            int n = super.read(b, off, (int) Math.min(len, left));
            if (n > 0) left -= n;
            return n;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(super.available(), left);
        }
    }

    // ------------------------------------------------------------------ JS bridge

    private class Api {
        @JavascriptInterface
        public String ready() {
            pageReady = true;
            final String[] out = {""};
            if (pendingOpen != null) {
                out[0] = pendingOpen;
                pendingOpen = null;
            }
            return out[0];
        }

        @JavascriptInterface
        public void pickFile() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                try {
                    startActivityForResult(i, REQ_PICK);
                } catch (ActivityNotFoundException e) {
                    Intent g = new Intent(Intent.ACTION_GET_CONTENT);
                    g.addCategory(Intent.CATEGORY_OPENABLE);
                    g.setType("*/*");
                    try {
                        startActivityForResult(Intent.createChooser(g, "Pilih dokumen"), REQ_PICK);
                    } catch (Exception ex) {
                        jsError("Pemilih file tidak tersedia di HP ini.");
                    }
                }
            });
        }

        @JavascriptInterface
        public String recents() {
            return loadRecents().toString();
        }

        @JavascriptInterface
        public void openRecent(final String id) {
            io.execute(() -> {
                JSONArray a = loadRecents();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o == null || !id.equals(o.optString("id"))) continue;
                    Doc d = null;
                    String path = o.optString("path", "");
                    String uri = o.optString("uri", "");
                    if (!path.isEmpty()) d = docFromFile(new File(path), "recent");
                    else if (!uri.isEmpty()) d = docFromUri(Uri.parse(uri), o.optString("mime", null), "recent");
                    if (d == null) {
                        jsError("File ini sudah tidak bisa dibuka (dipindah, dihapus, atau izinnya habis). Buka lagi lewat \"Pilih File\".");
                        return;
                    }
                    String n = o.optString("name", "");
                    if (!n.isEmpty()) d.name = n;
                    addRecent(d, true);
                    deliver(d);
                    return;
                }
                jsError("File tidak ditemukan di daftar terbaru.");
            });
        }

        @JavascriptInterface
        public void removeRecent(String id) {
            synchronized (MainActivity.this) {
                JSONArray a = loadRecents();
                JSONArray out = new JSONArray();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o == null) continue;
                    if (id.equals(o.optString("id"))) { dropCopy(o); continue; }
                    out.put(o);
                }
                saveRecents(out);
            }
        }

        @JavascriptInterface
        public void clearRecents() {
            synchronized (MainActivity.this) {
                JSONArray a = loadRecents();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o != null) dropCopy(o);
                }
                saveRecents(new JSONArray());
            }
        }

        @JavascriptInterface
        public boolean hasAllFiles() {
            return hasAllFilesAccess();
        }

        @JavascriptInterface
        public void requestAllFiles() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 30) {
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    } catch (Exception e) {
                        try {
                            startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                        } catch (Exception ex) {
                            jsError("Pengaturan izin file tidak bisa dibuka.");
                        }
                    }
                } else if (Build.VERSION.SDK_INT >= 23) {
                    requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE}, REQ_PERM);
                }
            });
        }

        @JavascriptInterface
        public void scan() {
            io.execute(() -> {
                JSONArray a = hasAllFilesAccess() ? scanDocuments() : new JSONArray();
                js("window.__dl.onScan(" + a.toString() + ")");
            });
        }

        @JavascriptInterface
        public void openPath(final String path) {
            io.execute(() -> {
                Doc d = docFromFile(new File(path), "scan");
                if (d == null) { jsError("File tidak bisa dibuka."); return; }
                addRecent(d, true);
                deliver(d);
            });
        }

        @JavascriptInterface
        public void share(String token) {
            final Doc d = docs.get(token);
            if (d != null) runOnUiThread(() -> shareDoc(d, false));
        }

        @JavascriptInterface
        public void openWith(String token) {
            final Doc d = docs.get(token);
            if (d != null) runOnUiThread(() -> shareDoc(d, true));
        }

        @JavascriptInterface
        public void release(String token) {
            docs.remove(token);
        }

        @JavascriptInterface
        public void copyText(final String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("teks", text));
            });
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public String appInfo() {
            try {
                JSONObject o = new JSONObject();
                o.put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName);
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("model", Build.MODEL);
                return o.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(() -> finish());
        }
    }
}
