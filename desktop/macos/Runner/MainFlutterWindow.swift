import Cocoa
import FlutterMacOS

class MainFlutterWindow: NSWindow {
  override func awakeFromNib() {
    let flutterViewController = FlutterViewController()
    let windowFrame = self.frame
    self.contentViewController = flutterViewController
    self.setFrame(windowFrame, display: true)

    RegisterGeneratedPlugins(registry: flutterViewController)

    let clipboard = FlutterMethodChannel(
      name: "org.openpak.community/clipboard",
      binaryMessenger: flutterViewController.engine.binaryMessenger)
    clipboard.setMethodCallHandler { call, result in
      guard call.method == "readPng" else {
        result(FlutterMethodNotImplemented)
        return
      }
      let board = NSPasteboard.general
      guard let data = board.data(forType: .png) ?? board.data(forType: .tiff),
            let bitmap = NSBitmapImageRep(data: data) else {
        result(nil)
        return
      }
      guard bitmap.pixelsWide <= 4096, bitmap.pixelsHigh <= 4096,
            bitmap.pixelsWide * bitmap.pixelsHigh <= 12_000_000 else {
        result(FlutterError(code: "size", message: "Image too large", details: nil))
        return
      }
      guard let png = bitmap.representation(using: .png, properties: [:]) else {
        result(FlutterError(code: "image", message: "Cannot encode PNG", details: nil))
        return
      }
      result(FlutterStandardTypedData(bytes: png))
    }
    super.awakeFromNib()
  }
}
