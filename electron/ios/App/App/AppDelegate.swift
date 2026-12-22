import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    var protectParental = false
    private let cover = UIView()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        guard protectParental, let window = window else { return }
        cover.frame = window.bounds
        cover.backgroundColor = .systemBackground
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        window.addSubview(cover)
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
        cover.removeFromSuperview()
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

import LocalAuthentication

final class CompanionBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ParentalLockPlugin())
    }
}

@objc(ParentalLockPlugin)
public final class ParentalLockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ParentalLockPlugin"
    public let jsName = "ParentalLock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "verify", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "protect", returnType: CAPPluginReturnPromise)
    ]
    private var context: LAContext?

    @objc func protect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let delegate = UIApplication.shared.delegate as? AppDelegate else {
                call.reject("Device protection unavailable.")
                return
            }
            delegate.protectParental = call.getBool("enabled") == true
            if !delegate.protectParental { self.context?.invalidate() }
            call.resolve()
        }
    }

    @objc func verify(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let context = LAContext()
            guard self.context == nil, context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
                call.reject("Enable a device screen lock and try again.")
                return
            }
            self.context = context
            context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Manage parental controls") { success, _ in
                DispatchQueue.main.async {
                    self.context = nil
                    if success { call.resolve() }
                    else { call.reject("Device verification cancelled or unavailable.") }
                }
            }
        }
    }
}
