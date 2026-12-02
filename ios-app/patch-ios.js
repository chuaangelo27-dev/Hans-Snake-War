// Prepares the generated iOS project for the App Store. Safe to run again after every sync.
//  - version ("version") and build number (BUILD_NUMBER env var, or "buildNumber"; never lowered)
//  - Info.plist: no special encryption, all orientations, hidden status bar
//  - app icon and splash screen from resources/
//  - Game Center entitlement
//  - HSWNative module (Game Center, haptics, audio) added to AppDelegate.swift and used by Main.storyboard
const fs = require('fs');
const path = require('path');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const version = pkg.version;

// --- version + build number, entitlements build setting ---
const pbx = 'ios/App/App.xcodeproj/project.pbxproj';
let p = fs.readFileSync(pbx, 'utf8');
const curBuild = Math.max(0, ...[...p.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map(m => +m[1]));
const build = String(Math.max(parseInt(process.env.BUILD_NUMBER || pkg.buildNumber || '1', 10), curBuild));
p = p.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
     .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
if (!p.includes('CODE_SIGN_ENTITLEMENTS')) {
  p = p.replace(/(\n(\s*)INFOPLIST_FILE = App\/Info\.plist;)/g, '$1\n$2CODE_SIGN_ENTITLEMENTS = App/App.entitlements;');
}
fs.writeFileSync(pbx, p);
fs.writeFileSync('ios/App/App/App.entitlements', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.developer.game-center</key>
\t<true/>
</dict>
</plist>
`);

// --- Info.plist ---
const plistPath = 'ios/App/App/Info.plist';
let plist = fs.readFileSync(plistPath, 'utf8');
const setKey = (key, xml) => {
  const re = new RegExp(`<key>${key.replace(/[~]/g, '\\$&')}</key>\\s*(<true/>|<false/>|<string>[^<]*</string>|<array>[\\s\\S]*?</array>)`);
  if (re.test(plist)) plist = plist.replace(re, `<key>${key}</key>\n\t${xml}`);
  else plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t${xml}\n</dict>\n</plist>\n`);
};
setKey('ITSAppUsesNonExemptEncryption', '<false/>');
setKey('UISupportedInterfaceOrientations', '<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>');
setKey('UISupportedInterfaceOrientations~ipad', '<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t\t<string>UIInterfaceOrientationPortraitUpsideDown</string>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>');
setKey('UIStatusBarHidden', '<true/>');
setKey('UIViewControllerBasedStatusBarAppearance', '<false/>');
fs.writeFileSync(plistPath, plist);

// --- icon + splash ---
const copyInto = (src, dir, fallbackName, contents) => {
  if (!fs.existsSync(src) || !fs.existsSync(dir)) return false;
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'Contents.json'), 'utf8'));
  const names = (json.images || []).filter(i => i.filename).map(i => i.filename);
  if (!names.length && contents) { json.images = contents; fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify(json, null, 2)); names.push(fallbackName); }
  for (const n of names) fs.copyFileSync(src, path.join(dir, n));
  return true;
};
const iconOk = copyInto('resources/app-icon-1024.png', 'ios/App/App/Assets.xcassets/AppIcon.appiconset', 'AppIcon-512@2x.png',
  [{ filename: 'AppIcon-512@2x.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }]);
copyInto('resources/splash-2732.png', 'ios/App/App/Assets.xcassets/Splash.imageset');

// --- native module ---
const appDelegate = 'ios/App/App/AppDelegate.swift';
let ad = fs.readFileSync(appDelegate, 'utf8');
ad = ad.replace(/\n?\/\/ HSW-NATIVE-BEGIN[\s\S]*?\/\/ HSW-NATIVE-END\n?/, '\n');
for (const mod of ['GameKit', 'AVFoundation']) {
  if (!new RegExp(`^import ${mod}$`, 'm').test(ad)) ad = ad.replace(/^import Capacitor$/m, `import Capacitor\nimport ${mod}`);
}
ad = ad.trimEnd() + '\n\n' + fs.readFileSync('native/HSWNative.swift', 'utf8');
fs.writeFileSync(appDelegate, ad);
const sb = 'ios/App/App/Base.lproj/Main.storyboard';
let story = fs.readFileSync(sb, 'utf8');
story = story.replace(/customClass="CAPBridgeViewController" customModule="Capacitor"/, 'customClass="HSWViewController" customModule="App" customModuleProvider="target"');
fs.writeFileSync(sb, story);
const nativeOk = story.includes('HSWViewController');

console.log(`iOS project ready: version ${version} (build ${build}), icon ${iconOk ? 'set' : 'missing'}, Game Center ${nativeOk ? 'on' : 'NOT CONNECTED'}`);
