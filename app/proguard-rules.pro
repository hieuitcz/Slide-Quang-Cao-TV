# Release builds do not minify (see app/build.gradle.kts), so this file is
# mostly a placeholder. The JavascriptInterface bridge must be kept if
# minification is ever turned on.
-keepclassmembers class com.hieule.cleanyourtv.CytvBridge {
    @android.webkit.JavascriptInterface *;
}
