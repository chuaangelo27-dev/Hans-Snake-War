# Building Hans Snake War for iPhone and iPad

Full instructions: "Hans Snake War: Apple App Store Publishing Guide" doc.

With a Mac (Xcode 26+, Node 22+):

    cd ios-app
    npm install
    npm run setup        # creates ios/, adds Game Center, haptics, icon, splash
    npm run open         # opens Xcode: set your Team, then Product > Archive

After changing the game: raise "version" (and "buildNumber" on a Mac) in package.json, then `npm run sync`.
Without a Mac: .github/workflows/ios.yml builds on GitHub and uploads to App Store Connect.
Secrets: APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8.

Game Center IDs (create these in App Store Connect exactly as written): see app-store/game-center.md
