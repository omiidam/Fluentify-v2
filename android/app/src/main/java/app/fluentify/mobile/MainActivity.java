package app.fluentify.mobile;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

import java.util.Locale;

/* Capacitor shell plus the native voice bridge the page already calls.
   Android WebView does not provide speechSynthesis, so every say-button in the
   APK needs this bridge to reach the device TextToSpeech engine. */
public class MainActivity extends BridgeActivity {
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String pendingText = null;
    private float pendingRate = 1.0f;
    private long utteranceSeq = 0;
    private String pendingId = null;
    private volatile String currentUtteranceId = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && tts != null) {
                int lang = tts.setLanguage(Locale.US);
                if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                    tts.setLanguage(Locale.ENGLISH);
                }
                ttsReady = true;
                if (pendingText != null) {
                    String text = pendingText;
                    float rate = pendingRate;
                    String id = pendingId;
                    pendingText = null;
                    pendingId = null;
                    speakNow(text, rate, id);
                }
            }
        });
        if (tts != null) {
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                    if (utteranceId != null && utteranceId.equals(currentUtteranceId)) {
                        emitJs("window.FluentifyTTS&&FluentifyTTS.start('" + utteranceId + "')");
                    }
                }

                @Override
                public void onDone(String utteranceId) {
                    if (utteranceId != null && utteranceId.equals(currentUtteranceId)) {
                        currentUtteranceId = null;
                        emitJs("window.FluentifyTTS&&FluentifyTTS.done('" + utteranceId + "')");
                    }
                }

                @Override
                public void onError(String utteranceId) {
                    if (utteranceId != null && utteranceId.equals(currentUtteranceId)) {
                        currentUtteranceId = null;
                        emitJs("window.FluentifyTTS&&FluentifyTTS.error('" + utteranceId + "')");
                    }
                }

                @Override
                public void onStop(String utteranceId, boolean interrupted) {
                    if (utteranceId != null && utteranceId.equals(currentUtteranceId)) {
                        currentUtteranceId = null;
                    }
                }

                @Override
                public void onRangeStart(String utteranceId, int start, int end, int frame) {
                    if (utteranceId != null && utteranceId.equals(currentUtteranceId)) {
                        emitJs("window.FluentifyTTS&&FluentifyTTS.boundary('" + utteranceId + "',"
                            + start + "," + Math.max(0, end - start) + ")");
                    }
                }
            });
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new TtsBridge(), "AndroidTTS");
            getBridge().getWebView().addJavascriptInterface(new AppBridge(), "AndroidApp");
        }
    }

    /* The page reads the installed versionName here, so the update check
       compares against the APK that is actually on the device. */
    private String versionName() {
        try {
            String name = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            return name == null ? "" : name;
        } catch (Exception e) {
            return "";
        }
    }

    private final class AppBridge {
        @JavascriptInterface
        public String version() {
            return versionName();
        }
    }

    private void emitJs(final String js) {
        runOnUiThread(() -> {
            WebView view = getBridge() != null ? getBridge().getWebView() : null;
            if (view != null) view.evaluateJavascript(js, null);
        });
    }

    private void speakNow(String text, float rate, String id) {
        if (tts == null || text == null) return;
        float safe = Math.max(0.5f, Math.min(1.5f, rate));
        final String utteranceId = (id == null || id.isEmpty())
            ? "fluentify-" + (++utteranceSeq) : id;
        currentUtteranceId = utteranceId;
        tts.setSpeechRate(safe);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
    }

    private final class TtsBridge {
        @JavascriptInterface
        public void speak(String text) {
            speakRate(text, 1.0);
        }

        @JavascriptInterface
        public String speakRate(final String text, final double rate) {
            if (text == null) return "";
            final float safe = (float) Math.max(0.5, Math.min(1.5, rate));
            final String id = "fluentify-" + (++utteranceSeq);
            runOnUiThread(() -> {
                if (!ttsReady) {
                    pendingText = text;
                    pendingRate = safe;
                    pendingId = id;
                    return;
                }
                speakNow(text, safe, id);
            });
            return id;
        }

        @JavascriptInterface
        public boolean hasProgress() {
            return true;
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                pendingText = null;
                pendingId = null;
                currentUtteranceId = null;
                if (tts != null) tts.stop();
            });
        }
    }

    @Override
    public void onDestroy() {
        currentUtteranceId = null;
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ttsReady = false;
        super.onDestroy();
    }
}
