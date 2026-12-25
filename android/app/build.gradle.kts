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
        versionCode = 1
        versionName = "0.1-capture-test"
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
}
