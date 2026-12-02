import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val supabaseUrl = providers.gradleProperty("SUPABASE_URL").orElse("").get()
val supabaseKey = providers.gradleProperty("SUPABASE_PUBLISHABLE_KEY").orElse("").get()
val signingStoreFile = System.getenv("ANDROID_KEYSTORE_PATH")
val signingStorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val signingKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
val signingKeyPassword = System.getenv("ANDROID_KEY_PASSWORD")

android {
    namespace = "tz.co.mwiseco.teachers"
    compileSdk = 35
    defaultConfig {
        applicationId = "tz.co.mwiseco.teachers"
        minSdk = 23
        targetSdk = 35
        versionCode = providers.gradleProperty("VERSION_CODE").orElse("1").get().toInt()
        versionName = providers.gradleProperty("VERSION_NAME").orElse("1.0.0").get()
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_PUBLISHABLE_KEY", "\"$supabaseKey\"")
    }
    signingConfigs {
        if (!signingStoreFile.isNullOrBlank() && !signingStorePassword.isNullOrBlank()
            && !signingKeyAlias.isNullOrBlank() && !signingKeyPassword.isNullOrBlank()) {
            create("release") {
                storeFile = file(signingStoreFile)
                storePassword = signingStorePassword
                keyAlias = signingKeyAlias
                keyPassword = signingKeyPassword
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (signingConfigs.findByName("release") != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}


// Generate the launcher PNG from the exact original logo already embedded in BrandLogo.kt.
val originalLogoResDir = layout.buildDirectory.dir("generated/res/originalMwisecoLogo")
val generateOriginalMwisecoLogo by tasks.registering {
    val logoSource = layout.projectDirectory.file("src/main/java/tz/co/mwiseco/teachers/BrandLogo.kt")
    inputs.file(logoSource)
    outputs.file(originalLogoResDir.map { it.file("drawable-nodpi/ic_mwiseco_original.png") })
    doLast {
        val source = logoSource.asFile.readText()
        val logoBlock = source.substringAfter("private val MWISECO_LOGO_PARTS = listOf(").substringBefore("\n)")
        val parts = Regex("\\\"([A-Za-z0-9+/=]+)\\\"").findAll(logoBlock).map { it.groupValues[1] }.toList()
        check(parts.isNotEmpty()) { "Original MWISECO logo data not found in BrandLogo.kt" }
        val png = Base64.getDecoder().decode(parts.joinToString(""))
        val output = originalLogoResDir.get().file("drawable-nodpi/ic_mwiseco_original.png").asFile
        output.parentFile.mkdirs()
        output.writeBytes(png)
    }
}
android.sourceSets.getByName("main").res.srcDir(originalLogoResDir)
tasks.named("preBuild").configure { dependsOn(generateOriginalMwisecoLogo) }

dependencies {
    implementation(files("libs/smartappupdates-2.0.0.aar"))
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3:1.3.1")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
