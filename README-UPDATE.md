# Hans Snake War 1.1 update

New: loading screen, first-game tutorial, 10 achievements, Game Center leaderboard (iPhone),
haptics (iPhone and Android), sound that mixes with your music and follows the silent switch.

How to apply (Windows):
1. Unzip this file.
2. Copy the folders game, ios-app, android-app and app-store into your
   "hans-snake-war-complete" folder. When Windows asks, choose "Replace the files in the destination".
   Your android\ folder, upload-key.jks and keystore.properties are not in this zip, so they stay as they are.
3. Android: in android-app run  npm run sync  then build as before.
   package.json already sets versionCode 4; raise it if you uploaded 4 or higher before.
4. iPhone: follow the Apple guide (Step 3 builds, Step 6b sets up Game Center).
5. itch.io: upload hans-snake-war-web.zip as a new HTML build.
