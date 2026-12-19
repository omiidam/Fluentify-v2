package app.fluentify.mobile;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;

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
                    pendingText = null;
                    speakNow(text, rate);
                }
            }
        });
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

    private void speakNow(String text, float rate) {
        if (tts == null || text == null) return;
        float safe = Math.max(0.5f, Math.min(1.5f, rate));
        tts.setSpeechRate(safe);
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "fluentify");
    }

    private final class TtsBridge {
        @JavascriptInterface
        public void speak(String text) {
            speakRate(text, 1.0);
        }

        @JavascriptInterface
        public void speakRate(final String text, final double rate) {
            if (text == null) return;
            final float safe = (float) Math.max(0.5, Math.min(1.5, rate));
            runOnUiThread(() -> {
                if (!ttsReady) {
                    pendingText = text;
                    pendingRate = safe;
                    return;
                }
                speakNow(text, safe);
            });
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> {
                pendingText = null;
                if (tts != null) tts.stop();
            });
        }
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        ttsReady = false;
        super.onDestroy();
    }
}
