package com.churchchords.app;

import android.app.Activity;

import org.json.JSONObject;

import java.util.function.Consumer;

/**
 * Stands in for the GitHub updater in the Google Play build (build.ps1 -Play). Play updates its own
 * apps and does not allow an app to install itself, so this does nothing.
 */
class Updater {
    Updater(Activity app, Consumer<JSONObject> page) {
    }

    void check() {
    }

    void install() {
    }

    void close() {
    }
}
