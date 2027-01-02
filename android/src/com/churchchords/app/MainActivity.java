package com.churchchords.app;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Shows the web app from the APK, and does the few things a WebView cannot do itself. */
public class MainActivity extends Activity {
    // A host reserved for this purpose. The page is never fetched from the network.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_FILES = 1;
    private static final int USE_MIC = 2;
    private static final int USE_BLUETOOTH = 3;
    private static final int TURN_ON_BLUETOOTH = 4;
    private static final int TAKE_PHOTO = 5;

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private Uri photo; // the picture the camera is taking (or took), until the page has read it
    private PermissionRequest listening; // the tuner, waiting for the microphone to be allowed
    private boolean loaded;
    private Session session; // the band session, once one has been asked for
    private Updater updater;
    private Runnable wanted; // what to do when Bluetooth has been allowed and switched on
    private String received; // a set file waiting for the page to be ready

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        updater = new Updater(this, event -> runOnUiThread(
                () -> web.evaluateJavascript("updateEvent(" + event + ")", null)));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(18, 50, 77));
        root.addView(web);
        // keep the app clear of the status bar, navigation bar and keyboard
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // the song library
        settings.setAllowFileAccess(false);
        settings.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new Chooser());
        web.loadUrl("https://" + HOST + "/index.html");
        // Android 13 and later: from target 36 on, Back no longer arrives at onBackPressed
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        // not when reopened from the recent apps list, which would import the same file again
        if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            receive(getIntent());
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receive(intent);
    }

    /** Reads a set file sent to the app by another app. The page checks what is in it. */
    @SuppressWarnings("deprecation")
    private void receive(Intent intent) {
        Uri from = Intent.ACTION_VIEW.equals(intent.getAction()) ? intent.getData()
                : Intent.ACTION_SEND.equals(intent.getAction()) ? (Uri) intent.getParcelableExtra(Intent.EXTRA_STREAM)
                : null;
        // content: only, so another app cannot point us at our own private files
        if (from == null || !"content".equals(from.getScheme())) return;
        try (InputStream in = getContentResolver().openInputStream(from)) {
            received = new String(read(in, 5_000_000), StandardCharsets.UTF_8);
        } catch (IOException | SecurityException e) {
            received = ""; // the page reports that it could not be read
        }
        deliver();
    }

    private void deliver() {
        if (!loaded || received == null) return;
        web.evaluateJavascript("openShared(" + JSONObject.quote(received) + ")", null);
        received = null;
    }

    private class Assets extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            loaded = true;
            deliver();
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if ("blob".equals(url.getScheme()) || "data".equals(url.getScheme())) return null;
            String path = url.getPath();
            if (HOST.equals(url.getHost()) && path != null) {
                String name = path.equals("/") ? "index.html" : path.substring(1);
                String type = name.endsWith(".html") ? "text/html" : name.endsWith(".js") ? "text/javascript"
                        : name.endsWith(".png") ? "image/png" : "text/plain";
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open("web/" + name));
                } catch (IOException e) {
                    // fall through to "not found"
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null,
                    new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (HOST.equals(url.getHost())) return false;
            // the repo link in Settings goes to the browser; the app itself never browses
            String path = url.getPath();
            if ("https".equals(url.getScheme()) && "github.com".equals(url.getHost())
                    && path != null && path.startsWith("/gerhardkrugerdev/ChurchChords")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (android.content.ActivityNotFoundException e) {
                    // no browser installed
                }
            }
            return true;
        }
    }

    /** The Import button, and the tuner's microphone. */
    private class Chooser extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            // the microphone only, and only for our own page
            if (!HOST.equals(request.getOrigin().getHost())
                    || !java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                request.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                if (listening != null) listening.deny();
                listening = request;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, USE_MIC);
            }
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (listening == request) listening = null;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            discardPhoto();
            boolean pictures = params.getAcceptTypes().length > 0;
            for (String type : params.getAcceptTypes()) pictures &= type.startsWith("image/");
            if (pictures && params.isCaptureEnabled() && takePhoto()) return true;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(pictures ? "image/*" : "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !pictures);
            startActivityForResult(intent, PICK_FILES);
            return true;
        }
    }

    /**
     * Opens the camera app to photograph a chord sheet. The camera app (not this one) holds the
     * camera permission; it writes the picture to a new entry in Pictures, which discardPhoto removes.
     * Returns false when there is no camera app, so the caller can offer the gallery instead.
     */
    private boolean takePhoto() {
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, "chord-sheet-" + System.currentTimeMillis() + ".jpg");
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        values.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Church Chords");
        photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (photo == null) return false;
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, photo)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(intent, TAKE_PHOTO);
            return true;
        } catch (android.content.ActivityNotFoundException e) {
            discardPhoto();
            return false;
        }
    }

    /** Removes the picture takePhoto made. Pictures chosen from the gallery are never touched. */
    private void discardPhoto() {
        if (photo == null) return;
        try {
            getContentResolver().delete(photo, null, null);
        } catch (RuntimeException e) {
            // already gone
        }
        photo = null;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == USE_BLUETOOTH) {
            Runnable then = wanted;
            wanted = null;
            if (then == null) return;
            for (int result : results) {
                if (result != PackageManager.PERMISSION_GRANTED) {
                    sessionError("Allow Nearby devices (or Location) for Church Chords in Android settings.");
                    return;
                }
            }
            if (results.length > 0) withBluetooth(then);
            return;
        }
        if (request != USE_MIC || listening == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            listening.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            listening.deny();
        }
        listening = null;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == TURN_ON_BLUETOOTH) {
            Runnable then = wanted;
            wanted = null;
            if (then == null) return;
            if (result == RESULT_OK) withBluetooth(then);
            else sessionError("Bluetooth is off.");
            return;
        }
        if (request == TAKE_PHOTO) {
            if (picking == null) return;
            Uri[] taken = null;
            if (result == RESULT_OK && photo != null) taken = new Uri[]{photo};
            else discardPhoto(); // cancelled: drop the empty entry
            picking.onReceiveValue(taken);
            picking = null;
            return;
        }
        if (request != PICK_FILES || picking == null) return;
        Uri[] chosen = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                chosen = new Uri[many.getItemCount()];
                for (int i = 0; i < chosen.length; i++) chosen[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                chosen = new Uri[]{data.getData()};
            }
        }
        picking.onReceiveValue(chosen);
        picking = null;
    }

    /** Runs something once Bluetooth is allowed and on, asking for both if need be. */
    private void withBluetooth(Runnable then) {
        String[] needed = Build.VERSION.SDK_INT >= 31
                ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
                        Manifest.permission.BLUETOOTH_ADVERTISE}
                : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
        for (String permission : needed) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                wanted = then;
                requestPermissions(needed, USE_BLUETOOTH);
                return;
            }
        }
        BluetoothAdapter adapter = ((BluetoothManager) getSystemService(BLUETOOTH_SERVICE)).getAdapter();
        if (adapter == null) {
            sessionError("This device has no Bluetooth.");
        } else if (!adapter.isEnabled()) {
            wanted = then;
            startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), TURN_ON_BLUETOOTH);
        } else {
            if (session == null) session = new Session(adapter, this::toPage);
            then.run();
        }
    }

    private void toPage(JSONObject event) {
        runOnUiThread(() -> web.evaluateJavascript("sessionEvent(" + event + ")", null));
    }

    private void sessionError(String why) {
        web.evaluateJavascript("sessionEvent({type:'error',text:" + JSONObject.quote(why) + "})", null);
    }

    /** Ends any session, and forgets one still waiting for Bluetooth. */
    private void stopSession() {
        wanted = null;
        if (session != null) session.stop();
    }

    @Override
    protected void onDestroy() {
        stopSession();
        updater.close();
        super.onDestroy();
    }

    private class Bridge {
        @JavascriptInterface
        public String deviceName() {
            return Build.MODEL;
        }

        /** The app's version, for the Settings screen. */
        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException e) {
                return "";
            }
        }

        /** Is there a newer release? The page hears back through updateEvent(). */
        @JavascriptInterface
        public void updateCheck() {
            updater.check();
        }

        @JavascriptInterface
        public void updateInstall() {
            runOnUiThread(() -> updater.install());
        }

        /** The page has read the photo it was given: take the camera's copy out of the gallery. */
        @JavascriptInterface
        public void discardPhoto() {
            runOnUiThread(MainActivity.this::discardPhoto);
        }

        @JavascriptInterface
        public void sessionHost(String name) {
            runOnUiThread(() -> withBluetooth(() -> session.host(name)));
        }

        @JavascriptInterface
        public void sessionScan() {
            runOnUiThread(() -> withBluetooth(() -> session.scan()));
        }

        @JavascriptInterface
        public void sessionJoin(String address, int port) {
            runOnUiThread(() -> withBluetooth(() -> session.join(address, port)));
        }

        @JavascriptInterface
        public void sessionSend(String text) {
            runOnUiThread(() -> {
                if (session != null) session.send(text);
            });
        }

        @JavascriptInterface
        public void sessionStop() {
            runOnUiThread(MainActivity.this::stopSession);
        }

        /** Back up and Share: save to Downloads, and for Share also offer to send it. */
        @JavascriptInterface
        public boolean saveFile(String name, String text, boolean share) {
            ContentResolver files = getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, name);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
            Uri saved = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (saved == null) return false;
            try (OutputStream out = files.openOutputStream(saved)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                files.delete(saved, null, null);
                return false;
            }
            if (share) {
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_STREAM, saved)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(name, saved));
                runOnUiThread(() -> startActivity(Intent.createChooser(send, "Share set")));
            }
            return true;
        }

        /** "Add song" from a link: gets that one page and hands it to the page to read. */
        @JavascriptInterface
        public void fetchPage(String link) {
            new Thread(() -> {
                String html = download(link);
                String result = html == null ? "null" : JSONObject.quote(html);
                runOnUiThread(() -> web.evaluateJavascript("pageFetched(" + result + ")", null));
            }).start();
        }

        /** Save as PDF. */
        @JavascriptInterface
        public void print(String title) {
            runOnUiThread(() -> {
                PrintDocumentAdapter page = web.createPrintDocumentAdapter(title);
                PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                try {
                    printer.print(title, new Finishing(page), new PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                } catch (IllegalStateException e) {
                    // a print dialog is already opening
                }
            });
        }
    }

    /** Only https pages on the one song site, including after any redirect. */
    private static String download(String link) {
        try {
            URL url = new URL(link);
            for (int hop = 0; hop < 4; hop++) {
                if (!"https".equals(url.getProtocol()) || !"tabs.ultimate-guitar.com".equals(url.getHost())) return null;
                HttpURLConnection page = (HttpURLConnection) url.openConnection();
                page.setInstanceFollowRedirects(false);
                page.setConnectTimeout(15000);
                page.setReadTimeout(15000);
                page.setRequestProperty("User-Agent", "ChurchChords/1.0");
                int status = page.getResponseCode();
                if (status >= 300 && status < 400 && page.getHeaderField("Location") != null) {
                    url = new URL(url, page.getHeaderField("Location"));
                    continue;
                }
                if (status != 200) return null;
                try (InputStream in = page.getInputStream()) {
                    return new String(read(in, 3_000_000), StandardCharsets.UTF_8);
                }
            }
        } catch (IOException e) {
            // no connection, bad address
        }
        return null;
    }

    static byte[] read(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[8192];
        for (int n; (n = in.read(part)) > 0 && all.size() < limit; ) all.write(part, 0, n);
        return all.toByteArray();
    }

    /** Tells the page when printing is over, as a browser would. */
    private class Finishing extends PrintDocumentAdapter {
        private final PrintDocumentAdapter page;

        Finishing(PrintDocumentAdapter page) {
            this.page = page;
        }

        @Override
        public void onStart() {
            page.onStart();
        }

        @Override
        public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal cancel,
                             LayoutResultCallback callback, Bundle extras) {
            page.onLayout(before, after, cancel, callback, extras);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal cancel,
                            WriteResultCallback callback) {
            page.onWrite(pages, to, cancel, callback);
        }

        @Override
        public void onFinish() {
            page.onFinish();
            web.evaluateJavascript("dispatchEvent(new Event('afterprint'))", null);
        }
    }

    /** Android 12 and earlier. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    /** The Back button leaves Play mode or an open song before it leaves the app. */
    private void back() {
        web.evaluateJavascript("goBack()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
}
