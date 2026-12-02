// HSW-NATIVE-BEGIN
// Hans Snake War native module: Game Center, haptics and audio session.
// patch-ios.js appends this block to ios/App/App/AppDelegate.swift (no Xcode project edits needed).

/// Replaces Capacitor's default view controller so the HSWNative module is registered.
class HSWViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HSWNativePlugin())
    }
}

@objc(HSWNativePlugin)
public class HSWNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HSWNativePlugin"
    public let jsName = "HSWNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcSignIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcSubmitScore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcUnlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "gcShow", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        // Mix with the player's own music and respect the silent switch, like most casual games.
        try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: [])
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    // MARK: Haptics
    @objc func haptic(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "light"
        DispatchQueue.main.async {
            switch kind {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "heavy": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
            }
            call.resolve()
        }
    }

    // MARK: Game Center
    private var signInCall: CAPPluginCall?

    @objc func gcSignIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let player = GKLocalPlayer.local
            if player.isAuthenticated {
                call.resolve(["signedIn": true, "name": player.displayName])
                return
            }
            self.signInCall = call
            player.authenticateHandler = { [weak self] viewController, error in
                if let vc = viewController {
                    self?.bridge?.viewController?.present(vc, animated: true)
                    return
                }
                guard let pending = self?.signInCall else { return }
                self?.signInCall = nil
                let ok = GKLocalPlayer.local.isAuthenticated
                pending.resolve([
                    "signedIn": ok,
                    "name": ok ? GKLocalPlayer.local.displayName : "",
                    "error": error?.localizedDescription ?? ""
                ])
            }
        }
    }

    @objc func gcSubmitScore(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let score = call.getInt("score") else {
            call.reject("id and score are required"); return
        }
        guard GKLocalPlayer.local.isAuthenticated else { call.reject("Not signed in to Game Center"); return }
        GKLeaderboard.submitScore(score, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [id]) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    @objc func gcUnlock(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("id is required"); return }
        guard GKLocalPlayer.local.isAuthenticated else { call.reject("Not signed in to Game Center"); return }
        let achievement = GKAchievement(identifier: id)
        achievement.percentComplete = call.getDouble("percent") ?? 100
        achievement.showsCompletionBanner = true
        GKAchievement.report([achievement]) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    @objc func gcShow(_ call: CAPPluginCall) {
        let what = call.getString("what") ?? "dashboard"
        DispatchQueue.main.async {
            let state: GKGameCenterViewControllerState
            switch what {
            case "leaderboards": state = .leaderboards
            case "achievements": state = .achievements
            default: state = .dashboard
            }
            GKAccessPoint.shared.trigger(state: state) { }
            call.resolve()
        }
    }
}
// HSW-NATIVE-END
