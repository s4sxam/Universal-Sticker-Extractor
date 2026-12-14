import UIKit
import Capacitor
import ImageIO

final class StickerBridgeController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(StickerStoryPlugin())
    }
}

@objc(StickerStoryPlugin)
public final class StickerStoryPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StickerStoryPlugin"
    public let jsName = "StickerStory"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareSticker", returnType: CAPPluginReturnPromise)
    ]

    private var url: URL? {
        guard let id = Bundle.main.object(forInfoDictionaryKey: "StickerStoryAppID") as? String,
              id.range(of: "^[1-9][0-9]{3,24}$", options: .regularExpression) != nil else { return nil }
        return URL(string: "instagram-stories://share?source_application=" + id)
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let available = self.url.map { UIApplication.shared.canOpenURL($0) } ?? false
            call.resolve(["installed": available])
        }
    }

    private func color(_ call: CAPPluginCall, _ key: String, _ fallback: String) -> String {
        guard let value = call.getString(key),
              value.range(of: "^#[a-fA-F0-9]{6}$", options: .regularExpression) != nil else { return fallback }
        return value
    }

    @objc func shareSticker(_ call: CAPPluginCall) {
        guard let encoded = call.getString("stickerBase64"), encoded.utf8.count <= 11184812,
              let data = Data(base64Encoded: encoded), data.count <= 8 * 1024 * 1024,
              data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]),
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = info[kCGImagePropertyPixelWidth] as? Int, (1...4096).contains(width),
              let height = info[kCGImagePropertyPixelHeight] as? Int, (1...4096).contains(height) else {
            call.reject("Invalid PNG.")
            return
        }
        DispatchQueue.main.async {
            guard let url = self.url, UIApplication.shared.canOpenURL(url) else {
                call.reject("Instagram is unavailable.")
                return
            }
            let item: [String: Any] = [
                "com.instagram.sharedSticker.stickerImage": data,
                "com.instagram.sharedSticker.backgroundTopColor": self.color(call, "topColor", "#161325"),
                "com.instagram.sharedSticker.backgroundBottomColor": self.color(call, "bottomColor", "#33334A")
            ]
            UIPasteboard.general.setItems([item], options: [
                .expirationDate: Date().addingTimeInterval(300), .localOnly: true
            ])
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() }
                else { call.reject("Couldn’t open Instagram.") }
            }
        }
    }
}
