-keep class org.vosk.** { *; }
-keep class com.sun.jna.** { *; }
-keepclasseswithmembernames class * { native <methods>; }

# JNA also contains desktop AWT helpers, which are never used on Android.
# These optional desktop classes are absent from the Android boot classpath.
-dontwarn java.awt.Component
-dontwarn java.awt.GraphicsEnvironment
-dontwarn java.awt.HeadlessException
-dontwarn java.awt.Window
