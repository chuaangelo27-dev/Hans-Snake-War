// Prepares the generated Android project for Google Play. Safe to run again after every sync.
//  - Android 16 (API 36) compile/target SDK, minSdk 24
//  - version code/name (VERSION_CODE env var or "versionCode" in package.json; never lowered)
//  - release signing from android/keystore.properties (never committed)
//  - game icon + splash screen, vibration permission for haptics
//  - resizeable activity (Android 16 ignores orientation locks on large screens)
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const versionName = pkg.version;
const wantedCode = parseInt(process.env.VERSION_CODE || pkg.versionCode || '1', 10);

const vg = 'android/variables.gradle';
let v = fs.readFileSync(vg, 'utf8');
v = v.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24')
     .replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 36')
     .replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 36');
fs.writeFileSync(vg, v);

const bg = 'android/app/build.gradle';
let b = fs.readFileSync(bg, 'utf8');
const cur = (b.match(/versionCode\s+(\d+)/) || [0, 0])[1] | 0;
const versionCode = Math.max(wantedCode, cur); // never lower a version code already in the project
b = b.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
     .replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
if (!b.includes('keystore.properties')) {
  b = b.replace(/android\s*\{/, `def keystoreProps = new Properties()
def keystoreFile = rootProject.file('keystore.properties')
if (keystoreFile.exists()) { keystoreProps.load(new FileInputStream(keystoreFile)) }

android {
    signingConfigs {
        release {
            if (keystoreFile.exists()) {
                storeFile file(keystoreProps['storeFile'])
                storePassword keystoreProps['storePassword']
                keyAlias keystoreProps['keyAlias']
                keyPassword keystoreProps['keyPassword']
            }
        }
    }`);
  b = b.replace(/buildTypes\s*\{\s*release\s*\{/, `buildTypes {
        release {
            signingConfig keystoreFile.exists() ? signingConfigs.release : null`);
}
fs.writeFileSync(bg, b);

const mf = 'android/app/src/main/AndroidManifest.xml';
let m = fs.readFileSync(mf, 'utf8');
if (!m.includes('android:resizeableActivity')) {
  m = m.replace('<activity', '<activity android:resizeableActivity="true" android:screenOrientation="unspecified"');
}
if (!m.includes('android.permission.VIBRATE')) {
  m = m.replace(/(<manifest[^>]*>)/, '$1\n    <uses-permission android:name="android.permission.VIBRATE" />');
}
fs.writeFileSync(mf, m);

// game icon + splash screen (replaces Capacitor's placeholder logo)
const resSrc = 'resources/android/res';
if (fs.existsSync(resSrc)) fs.cpSync(resSrc, 'android/app/src/main/res', { recursive: true, force: true });

const gi = 'android/.gitignore';
let g = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
if (!g.includes('keystore.properties')) fs.writeFileSync(gi, g + '\nkeystore.properties\n*.jks\n*.keystore\n');

console.log(`Android project ready: API 36, versionCode ${versionCode}, versionName ${versionName}, signing ${fs.existsSync('android/keystore.properties') ? 'ON' : 'not configured yet'}, icon ${fs.existsSync(resSrc) ? 'set' : 'missing'}`);
