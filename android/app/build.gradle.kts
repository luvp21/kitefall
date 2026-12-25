plugins {
    id("com.android.application")
}

android {
    namespace = "com.badabhai.app"
    buildToolsVersion = "37.0.0"
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "com.badabhai.app"
        minSdk = 29
        targetSdk = 36
        versionCode = 2
        versionName = "0.2"
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") } // Phones only, which keeps the download small.
    }

    buildFeatures { buildConfig = true }

    val webUrl = providers.gradleProperty("badaBhaiWebUrl")
    buildTypes {
        // A USB cable with `adb reverse tcp:3111 tcp:3111` makes the laptop's server reachable as localhost.
        debug { buildConfigField("String", "WEB_URL", "\"${webUrl.getOrElse("http://localhost:3111/bubble")}\"") }
        release {
            buildConfigField("String", "WEB_URL", "\"${webUrl.getOrElse("https://bada-bhai.vercel.app/bubble")}\"")
            // Good enough for sharing the file directly. An app store needs its own key.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}

dependencies {
    // Reads the screen on the phone itself. This model covers Hindi and English.
    implementation("com.google.mlkit:text-recognition-devanagari:16.0.1")
    testImplementation("junit:junit:4.13.2")
}
