# Building Hans Snake War for Android 16+ and Google Play

Full step-by-step instructions are in the "Hans Snake War: Google Play Publishing Guide" doc.

Quick reference (Node 22+, Android Studio with the API 36 SDK, Gradle JDK 21):

    cd android-app
    npm install
    npm run setup          # first time only: creates android/ and sets API 36
    npm run keystore       # first time only: creates android/keystore.properties; fill in passwords
    npm run sync           # after every game change; last line should say "signing ON"
    cd android && gradlew.bat bundleRelease assembleRelease

Before each Play upload, raise "versionCode" in package.json (the script never lowers it).

Outputs:
- android/app/build/outputs/bundle/release/app-release.aab   (upload to Google Play)
- android/app/build/outputs/apk/release/app-release.apk      (install on your phone)
