# Add project specific ProGuard rules here.

# Capacitor bridge: keep plugin and bridge classes from being stripped.
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep public class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keepattributes *Annotation*
-keepattributes JavascriptInterface
# Keep WebView JS interface entry points safe (if added later).
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
