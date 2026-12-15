package com.prompter.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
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

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.io.IOException;
import java.io.OutputStream;

public class MainActivity extends Activity {
    // A virtual https address, so the page is allowed to use the camera.
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private PermissionRequest pending;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);

        web.addJavascriptInterface(new Saver(), "AndroidSaver");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return asset(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Never leave the bundled app, which has access to camera and storage.
                return !HOST.equals(request.getUrl().getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // Lets the editor pick a video, photo or music file from the phone.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                try {
                    startActivityForResult(params.createIntent(), 2);
                } catch (Exception e) {
                    picking = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    pending = request;
                    if (has(Manifest.permission.CAMERA) && has(Manifest.permission.RECORD_AUDIO)) {
                        answerPending();
                    } else {
                        requestPermissions(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, 1);
                    }
                });
            }
        });

        if (state == null || web.restoreState(state) == null) {
            web.loadUrl("https://" + HOST + "/index.html");
        }
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void answerPending() {
        if (pending == null) return;
        java.util.List<String> allowed = new java.util.ArrayList<>();
        for (String resource : pending.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource) && has(Manifest.permission.CAMERA)) allowed.add(resource);
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource) && has(Manifest.permission.RECORD_AUDIO)) allowed.add(resource);
        }
        // Refuse the whole request if part is missing; the page then retries with video only.
        if (allowed.size() == pending.getResources().length) pending.grant(allowed.toArray(new String[0]));
        else pending.deny();
        pending = null;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        answerPending();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == 2 && picking != null) {
            picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            picking = null;
        }
    }

    private WebResourceResponse asset(Uri url) {
        if (!HOST.equals(url.getHost())) return null;
        String path = url.getPath() == null ? "" : url.getPath().replaceFirst("^/", "");
        if (path.isEmpty()) path = "index.html";
        String type = path.endsWith(".html") ? "text/html"
                : path.endsWith(".js") ? "text/javascript"
                : path.endsWith(".css") ? "text/css"
                : path.endsWith(".png") ? "image/png"
                : "application/json";
        try {
            return new WebResourceResponse(type, "utf-8", getAssets().open(path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    /** Receives a recorded video from the page in pieces and writes it to Movies/Prompter. */
    private class Saver {
        private Uri uri;
        private Uri last;
        private File raw;
        private String wantedName, wantedMime;
        private OutputStream out;

        /** Opens the Android share sheet for the video that was saved last. */
        @JavascriptInterface
        public boolean share() {
            if (last == null) return false;
            try {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("video/*");
                send.putExtra(Intent.EXTRA_STREAM, last);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(send, "Share video");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(chooser));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Turns the screen for the camera view, even if auto-rotate is off. */
        @JavascriptInterface
        public void orientation(String mode) {
            final int wanted = "landscape".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    : "portrait".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                    : "auto".equals(mode) ? ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
                    : ActivityInfo.SCREEN_ORIENTATION_FULL_USER;
            runOnUiThread(() -> setRequestedOrientation(wanted));
        }

        @JavascriptInterface
        public boolean begin(String name, String mime) {
            try {
                abort();
                wantedName = name.replaceAll("[^A-Za-z0-9._-]", "_");
                wantedMime = mime;
                raw = new File(getCacheDir(), "incoming.tmp");
                out = new FileOutputStream(raw);
                return true;
            } catch (Exception e) {
                abort();
                return false;
            }
        }

        @JavascriptInterface
        public boolean chunk(String base64) {
            try {
                out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                abort();
                return false;
            }
        }

        /**
         * The browser's recorder writes video in pieces with no total length, so other apps
         * see only the first second. Rewrite it as a normal MP4 (no re-encoding), then store it.
         */
        @JavascriptInterface
        public boolean end() {
            File fixed = new File(getCacheDir(), "fixed.mp4");
            try {
                out.close();
                out = null;
                File source = raw;
                String name = wantedName;
                String mime = wantedMime;
                if (remux(raw, fixed)) {
                    source = fixed;
                    mime = "video/mp4";
                    name = name.replaceAll("\\.[A-Za-z0-9]+$", "") + ".mp4";
                }
                ContentValues values = new ContentValues();
                values.put(MediaStore.Video.Media.DISPLAY_NAME, name);
                values.put(MediaStore.Video.Media.MIME_TYPE, mime);
                values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Prompter");
                values.put(MediaStore.Video.Media.IS_PENDING, 1);
                uri = getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                try (InputStream in = new FileInputStream(source);
                     OutputStream dest = getContentResolver().openOutputStream(uri)) {
                    byte[] buf = new byte[256 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) dest.write(buf, 0, n);
                }
                values.clear();
                values.put(MediaStore.Video.Media.IS_PENDING, 0);
                getContentResolver().update(uri, values, null, null);
                last = uri;
                uri = null;
                return true;
            } catch (Exception e) {
                abort();
                return false;
            } finally {
                raw.delete();
                fixed.delete();
            }
        }

        private boolean remux(File src, File dst) {
            MediaExtractor ex = new MediaExtractor();
            MediaMuxer mux = null;
            boolean started = false;
            try {
                ex.setDataSource(src.getAbsolutePath());
                mux = new MediaMuxer(dst.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
                int[] map = new int[ex.getTrackCount()];
                int used = 0;
                for (int i = 0; i < map.length; i++) {
                    MediaFormat f = ex.getTrackFormat(i);
                    String m = f.getString(MediaFormat.KEY_MIME);
                    if (m != null && (m.startsWith("video/") || m.startsWith("audio/"))) {
                        map[i] = mux.addTrack(f);
                        ex.selectTrack(i);
                        used++;
                    } else {
                        map[i] = -1;
                    }
                }
                if (used == 0) return false;
                mux.start();
                started = true;
                ByteBuffer buf = ByteBuffer.allocate(8 * 1024 * 1024);
                MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                while (true) {
                    int size = ex.readSampleData(buf, 0);
                    if (size < 0) break;
                    int flags = (ex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0
                            ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0;
                    info.set(0, size, ex.getSampleTime(), flags);
                    mux.writeSampleData(map[ex.getSampleTrackIndex()], buf, info);
                    ex.advance();
                }
                mux.stop();
                started = false;
                return dst.length() > 0;
            } catch (Exception e) {
                return false;
            } finally {
                ex.release();
                try {
                    if (mux != null) {
                        if (started) mux.stop();
                        mux.release();
                    }
                } catch (Exception ignored) {
                }
            }
        }

        private void abort() {
            try {
                if (out != null) out.close();
            } catch (IOException ignored) {
            }
            if (uri != null) getContentResolver().delete(uri, null, null);
            if (raw != null) raw.delete();
            out = null;
            uri = null;
        }
    }
}
