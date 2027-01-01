package com.churchchords.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * Looks for a newer release on GitHub and installs it. A release is tagged "v" plus the app's
 * version name (see android/release.ps1). The page gives no addresses: everything downloaded comes
 * from this one repository's latest release, and Android only installs it over this app if it is
 * signed with the same key.
 */
class Updater {
    private static final String LATEST = "https://api.github.com/repos/gerhardkrugerdev/ChurchChords/releases/latest";
    private static final String DOWNLOADS = "https://github.com/gerhardkrugerdev/ChurchChords/releases/download/";
    private static final String FILE = "ChurchChords.apk";
    private static final String RESULT = "com.churchchords.app.INSTALLED";
    private static final int MOST = 100_000_000;

    private static class Release {
        String version, link, digest;
        long size;
    }

    private final Activity app;
    private final Consumer<JSONObject> page;
    private final AtomicBoolean downloading = new AtomicBoolean();
    private BroadcastReceiver results;

    Updater(Activity app, Consumer<JSONObject> page) {
        this.app = app;
        this.page = page;
    }

    /** Tells the page the newer version there is, or "" when this one is the latest. */
    void check() {
        new Thread(() -> {
            try {
                Release found = newer();
                tell("latest", "version", found == null ? "" : found.version);
            } catch (IOException | JSONException e) {
                tell("failed", null, null);
            }
        }).start();
    }

    /** Downloads the newer release and asks Android to install it. Call on the main thread. */
    void install() {
        if (!app.getPackageManager().canRequestPackageInstalls()) {
            try {
                app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + app.getPackageName())));
                tell("permission", null, null);
            } catch (android.content.ActivityNotFoundException e) {
                error("Allow Church Chords to install apps in Android settings.");
            }
            return;
        }
        if (!downloading.compareAndSet(false, true)) return;
        listen();
        new Thread(() -> {
            try {
                Release found = newer();
                if (found == null) tell("latest", "version", "");
                else download(found);
            } catch (IOException | JSONException | RuntimeException e) {
                error("The update could not be downloaded. Check the internet connection and try again.");
            } finally {
                downloading.set(false);
            }
        }).start();
    }

    void close() {
        if (results != null) app.unregisterReceiver(results);
        results = null;
    }

    private Release newer() throws IOException, JSONException {
        HttpURLConnection reply = open(LATEST);
        int status = reply.getResponseCode();
        if (status == 404) return null; // nothing released yet
        if (status != 200) throw new IOException("GitHub answered " + status);
        JSONObject release;
        try (InputStream in = reply.getInputStream()) {
            release = new JSONObject(new String(MainActivity.read(in, 1_000_000), StandardCharsets.UTF_8));
        }
        String tag = release.optString("tag_name");
        // releases tagged any other way, such as v1.4, came before updating and are passed over
        if (!tag.matches("v\\d{4}\\.\\d{2}\\.\\d{2}\\.\\d{2}")) return null;
        Release found = new Release();
        found.version = tag.substring(1);
        String mine;
        try {
            mine = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return null;
        }
        if (found.version.compareTo(mine) <= 0) return null;
        JSONArray files = release.getJSONArray("assets");
        for (int i = 0; i < files.length(); i++) {
            JSONObject file = files.getJSONObject(i);
            if (!FILE.equals(file.optString("name"))) continue;
            found.link = file.getString("browser_download_url");
            found.size = file.getLong("size");
            found.digest = file.optString("digest");
            return found.link.startsWith(DOWNLOADS) && found.size > 0 && found.size <= MOST ? found : null;
        }
        return null;
    }

    /** https to GitHub only. Redirects are followed by hand so that each one is checked. */
    private static HttpURLConnection open(String link) throws IOException {
        URL url = new URL(link);
        for (int hop = 0; hop < 5; hop++) {
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || !("github.com".equals(host) || "api.github.com".equals(host)
                    || host.endsWith(".githubusercontent.com"))) {
                break;
            }
            HttpURLConnection reply = (HttpURLConnection) url.openConnection();
            reply.setInstanceFollowRedirects(false);
            reply.setConnectTimeout(15000);
            reply.setReadTimeout(30000);
            reply.setRequestProperty("User-Agent", "ChurchChords/1.0");
            int status = reply.getResponseCode();
            if (status < 300 || status >= 400 || reply.getHeaderField("Location") == null) return reply;
            url = new URL(url, reply.getHeaderField("Location"));
        }
        throw new IOException("unexpected address");
    }

    /** Streams the APK straight into an install session, then commits it. */
    private void download(Release release) throws IOException {
        PackageInstaller installer = app.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) {
            try {
                installer.abandonSession(old.getSessionId());
            } catch (SecurityException e) {
                // already finished
            }
        }
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(app.getPackageName()); // nothing but this app
        params.setSize(release.size);
        int id = installer.createSession(params);
        boolean committed = false;
        try (PackageInstaller.Session session = installer.openSession(id)) {
            HttpURLConnection reply = open(release.link);
            if (reply.getResponseCode() != 200) throw new IOException("no file");
            MessageDigest hash = sha256();
            long done = 0;
            int shown = -1;
            try (InputStream in = reply.getInputStream();
                 OutputStream out = session.openWrite(FILE, 0, release.size)) {
                byte[] part = new byte[65536];
                for (int n; (n = in.read(part)) > 0; ) {
                    done += n;
                    if (done > release.size) throw new IOException("file too long");
                    out.write(part, 0, n);
                    hash.update(part, 0, n);
                    int percent = (int) (100 * done / release.size);
                    if (percent != shown) tell("progress", "percent", shown = percent);
                }
                session.fsync(out);
            }
            if (done != release.size || !matches(release.digest, hash.digest())) throw new IOException("damaged file");
            Intent result = new Intent(RESULT).setPackage(app.getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT
                    | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(app, id, result, flags).getIntentSender());
            committed = true;
        } finally {
            if (!committed) installer.abandonSession(id);
        }
    }

    /** Android answers the install here: first asking us to show its question, then with the outcome. */
    private void listen() {
        if (results != null) return;
        results = new BroadcastReceiver() {
            @Override
            @SuppressWarnings("deprecation")
            public void onReceive(Context context, Intent intent) {
                int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (ask != null) {
                        tell("installing", null, null);
                        app.startActivity(ask);
                    }
                } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
                    error("The update was not installed.");
                } else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT
                        || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) {
                    error("This update does not fit the copy installed here. Back up your songs before "
                            + "removing the app to install it by hand.");
                } else if (status != PackageInstaller.STATUS_SUCCESS) {
                    error("Android could not install the update.");
                }
            }
        };
        IntentFilter filter = new IntentFilter(RESULT);
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(results, filter, Context.RECEIVER_NOT_EXPORTED);
        else app.registerReceiver(results, filter);
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** GitHub gives "sha256:..." for each file; older answers have none. */
    private static boolean matches(String digest, byte[] got) {
        if (!digest.startsWith("sha256:")) return true;
        StringBuilder hex = new StringBuilder("sha256:");
        for (byte b : got) hex.append(String.format("%02x", b & 0xff));
        return digest.equalsIgnoreCase(hex.toString());
    }

    private void error(String why) {
        tell("error", "text", why);
    }

    private void tell(String type, String name, Object value) {
        try {
            JSONObject event = new JSONObject().put("type", type);
            if (name != null) event.put(name, value);
            page.accept(event);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
