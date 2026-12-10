plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "ir.hamrahai.node"
    compileSdk = 35

    defaultConfig {
        applicationId = "ir.hamrahai.node"
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }
}
