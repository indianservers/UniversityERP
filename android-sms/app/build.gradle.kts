plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "app.bestschool.sms"
    compileSdk = 36
    buildFeatures { buildConfig = true }
    if (providers.gradleProperty("sideBySideTest").isPresent) {
        buildTypes.getByName("debug").applicationIdSuffix = ".testbuild"
    }
    defaultConfig { applicationId = "app.bestschool.sms"; minSdk = 26; targetSdk = 36; versionCode = 16; versionName = "3.1"; testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner" }
    // Supply the existing Play upload key externally; never commit signing credentials.
    val uploadStore = System.getenv("BESTSCHOOL_UPLOAD_KEYSTORE")
    if (!uploadStore.isNullOrBlank()) {
        signingConfigs.create("upload") {
            storeFile = file(uploadStore)
            storePassword = System.getenv("BESTSCHOOL_UPLOAD_STORE_PASSWORD")
            keyAlias = System.getenv("BESTSCHOOL_UPLOAD_KEY_ALIAS")
            keyPassword = System.getenv("BESTSCHOOL_UPLOAD_KEY_PASSWORD")
        }
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("upload")
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
dependencies {
    implementation("com.klinkerapps:android-smsmms:5.2.6")
    implementation("androidx.activity:activity:1.11.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
