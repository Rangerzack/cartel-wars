import UIKit
import Capacitor
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    // Push alerts (@capacitor/push-notifications): hand the APNs device token, or the failure, to the plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// The app's web view controller (Main.storyboard points here instead of CAPBridgeViewController) so the app's own
/// plugins can be registered with the bridge.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AgeRangePlugin())
    }
}

/// Apple's Declared Age Range API for the 18+ gate (web/src/components/AgeGate.tsx). iOS 26 and later only; anywhere
/// else, or if the person declines to share, it answers "unavailable" or "declined" and the app relies on the 18+
/// confirmation at sign-up. Needs the Declared Age Range capability on the App ID (the entitlement is in
/// App.entitlements and AppRelease.entitlements).
@objc(AgeRangePlugin)
public class AgeRangePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AgeRangePlugin"
    public let jsName = "AgeRange"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "check", returnType: CAPPluginReturnPromise)
    ]

    @objc func check(_ call: CAPPluginCall) {
        let gate = call.getInt("gate") ?? 18
        #if canImport(DeclaredAgeRange)
        if #available(iOS 26.0, *) {
            Task { @MainActor in
                guard let viewController = self.bridge?.viewController else {
                    call.resolve(["status": "unavailable"])
                    return
                }
                do {
                    let response = try await AgeRangeService.shared.requestAgeRange(ageGates: gate, in: viewController)
                    switch response {
                    case .declinedSharing:
                        call.resolve(["status": "declined"])
                    case .sharing(let range):
                        if let lower = range.lowerBound, lower >= gate {
                            call.resolve(["status": "adult"])
                        } else if let upper = range.upperBound, upper < gate {
                            call.resolve(["status": "minor"])
                        } else {
                            call.resolve(["status": "unknown"])
                        }
                    @unknown default:
                        call.resolve(["status": "unknown"])
                    }
                } catch {
                    call.resolve(["status": "unavailable"])
                }
            }
            return
        }
        #endif
        call.resolve(["status": "unavailable"])
    }
}
