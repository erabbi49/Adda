plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "com.rabbi.phoneid"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.rabbi.phoneid"
        minSdk = 26
        targetSdk = 34
        versionCode = 4
        versionName = "1.3.0"
        ndk { abiFilters += listOf("arm64-v8a") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].jniLibs.srcDirs("src/main/jniLibs")
}
dependencies {
    implementation("androidx.work:work-runtime-ktx:2.10.0")
}
