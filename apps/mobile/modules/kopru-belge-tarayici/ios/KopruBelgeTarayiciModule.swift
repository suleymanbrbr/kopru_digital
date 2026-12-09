import CoreImage
import CoreImage.CIFilterBuiltins
import ExpoModulesCore
import ImageIO
import UIKit
import Vision
import VisionKit

/// Soru fotografi icin belge tarayici: Vision ile sayfa dortgenini bulur, Core Image ile perspektifi
/// duzeltir, gercek cihazda VisionKit belge kamerasini acar. Tum koordinatlar 0..1 ve sol ustten baslar
/// (Vision/Core Image alt soldan basladigi icin burada cevrilir). Kose sirasi: sol ust, sag ust, sag alt, sol alt.
public class KopruBelgeTarayiciModule: Module {
  private var kameraTemsilcisi: BelgeKameraTemsilcisi?

  public func definition() -> ModuleDefinition {
    Name("KopruBelgeTarayici")

    Constants {
      return [
        "algilamaDestekli": true,
        "kameraTarayiciDestekli": VNDocumentCameraViewController.isSupported,
      ]
    }

    // Goruntude sayfa dortgenini arar; bulunamazsa nil doner (JS elle kirpmaya duser).
    AsyncFunction("belgeAlgila") { (uri: String) -> [String: Any]? in
      guard let cg = Self.kucukGoruntu(Self.adres(uri), enUzun: 1280) else {
        throw BelgeHatasi("goruntu_okunamadi")
      }
      return Self.dortgenBul(cg)
    }

    // Verilen koselerle perspektifi duzeltir; EXIF yonu uygulanmis dik bir JPEG yazar.
    AsyncFunction("perspektifDuzelt") { (uri: String, koseler: [[Double]]) -> [String: Any] in
      guard koseler.count == 4, koseler.allSatisfy({ $0.count == 2 }) else {
        throw BelgeHatasi("gecersiz_koseler")
      }
      return try Self.duzelt(Self.adres(uri), koseler: koseler)
    }

    // VisionKit belge kamerasi (yalnizca gercek cihaz). Ilk sayfayi dondurur; iptalde nil.
    AsyncFunction("kameradanTara") { (promise: Promise) in
      DispatchQueue.main.async {
        guard VNDocumentCameraViewController.isSupported else {
          promise.reject("kamera_desteklenmiyor", "Bu cihazda belge kamerasi desteklenmiyor.")
          return
        }
        guard let ust = self.appContext?.utilities?.currentViewController() else {
          promise.reject("ekran_yok", "Belge kamerasi acilacak ekran bulunamadi.")
          return
        }
        let temsilci = BelgeKameraTemsilcisi { [weak self] sonuc in
          self?.kameraTemsilcisi = nil
          switch sonuc {
          case .iptal: promise.resolve(nil)
          case .tamam(let s): promise.resolve(s)
          case .hata(let e): promise.reject("kamera_hatasi", e.localizedDescription)
          }
        }
        self.kameraTemsilcisi = temsilci
        let vc = VNDocumentCameraViewController()
        vc.delegate = temsilci
        ust.present(vc, animated: true)
      }
    }
  }

  // MARK: - Yardimcilar

  fileprivate static func adres(_ s: String) -> URL {
    if let u = URL(string: s), u.scheme != nil { return u }
    return URL(fileURLWithPath: s)
  }

  /// EXIF yonu uygulanmis, uzun kenari `enUzun` olan kucuk goruntu (algilama icin).
  fileprivate static func kucukGoruntu(_ url: URL, enUzun: Int) -> CGImage? {
    guard let kaynak = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    let secenek: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: enUzun,
      kCGImageSourceShouldCacheImmediately: true,
    ]
    return CGImageSourceCreateThumbnailAtIndex(kaynak, 0, secenek as CFDictionary)
  }

  /// Vision ile en iyi dortgeni bulur: once belge bolutleme, olmazsa dikdortgen algilama.
  fileprivate static func dortgenBul(_ cg: CGImage) -> [String: Any]? {
    var adaylar: [VNRectangleObservation] = []

    let belge = VNDetectDocumentSegmentationRequest()
    let isleyici = VNImageRequestHandler(cgImage: cg, options: [:])
    if (try? isleyici.perform([belge])) != nil, let o = belge.results, !o.isEmpty {
      adaylar = o
    }
    if adaylar.isEmpty {
      let dikdortgen = VNDetectRectanglesRequest()
      dikdortgen.maximumObservations = 6
      dikdortgen.minimumConfidence = 0.5
      dikdortgen.minimumSize = 0.25
      dikdortgen.minimumAspectRatio = 0.3
      dikdortgen.quadratureTolerance = 30
      let ikinci = VNImageRequestHandler(cgImage: cg, options: [:])
      if (try? ikinci.perform([dikdortgen])) != nil, let o = dikdortgen.results {
        adaylar = o
      }
    }
    // En buyuk alanli aday.
    guard let g = adaylar.max(by: { alan($0) < alan($1) }) else { return nil }
    func n(_ p: CGPoint) -> [Double] { [Double(p.x), Double(1 - p.y)] }
    return [
      "koseler": [n(g.topLeft), n(g.topRight), n(g.bottomRight), n(g.bottomLeft)],
      "guven": Double(g.confidence),
    ]
  }

  fileprivate static func alan(_ g: VNRectangleObservation) -> CGFloat {
    let p = [g.topLeft, g.topRight, g.bottomRight, g.bottomLeft]
    var s: CGFloat = 0
    for i in 0..<4 {
      let a = p[i]
      let b = p[(i + 1) % 4]
      s += a.x * b.y - b.x * a.y
    }
    return abs(s) / 2
  }

  fileprivate static func duzelt(_ url: URL, koseler: [[Double]]) throws -> [String: Any] {
    guard let ci = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else {
      throw BelgeHatasi("goruntu_okunamadi")
    }
    let e = ci.extent
    func nokta(_ p: [Double]) -> CGPoint {
      CGPoint(x: e.origin.x + CGFloat(p[0]) * e.width, y: e.origin.y + CGFloat(1 - p[1]) * e.height)
    }
    let filtre = CIFilter.perspectiveCorrection()
    filtre.inputImage = ci
    filtre.topLeft = nokta(koseler[0])
    filtre.topRight = nokta(koseler[1])
    filtre.bottomRight = nokta(koseler[2])
    filtre.bottomLeft = nokta(koseler[3])
    guard let cikti = filtre.outputImage else { throw BelgeHatasi("duzeltme_basarisiz") }
    let kutu = cikti.extent.integral
    guard kutu.width >= 1, kutu.height >= 1 else { throw BelgeHatasi("duzeltme_basarisiz") }

    let baglam = CIContext()
    let renk = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    let kalite = CIImageRepresentationOption(
      rawValue: kCGImageDestinationLossyCompressionQuality as String)
    guard
      let veri = baglam.jpegRepresentation(of: cikti, colorSpace: renk, options: [kalite: 0.92])
    else { throw BelgeHatasi("duzeltme_basarisiz") }

    let hedef = FileManager.default.temporaryDirectory
      .appendingPathComponent("belge-\(UUID().uuidString).jpg")
    try veri.write(to: hedef)
    return [
      "uri": hedef.absoluteString,
      "genislik": Int(kutu.width),
      "yukseklik": Int(kutu.height),
    ]
  }
}

struct BelgeHatasi: Error, CustomStringConvertible {
  let kod: String
  init(_ kod: String) { self.kod = kod }
  var description: String { kod }
}

enum BelgeKameraSonucu {
  case iptal
  case tamam([String: Any])
  case hata(Error)
}

final class BelgeKameraTemsilcisi: NSObject, VNDocumentCameraViewControllerDelegate {
  private let bitti: (BelgeKameraSonucu) -> Void
  init(bitti: @escaping (BelgeKameraSonucu) -> Void) { self.bitti = bitti }

  func documentCameraViewController(
    _ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan
  ) {
    controller.dismiss(animated: true)
    guard scan.pageCount > 0 else {
      bitti(.hata(BelgeHatasi("sayfa_yok")))
      return
    }
    let g = scan.imageOfPage(at: 0)
    guard let jpeg = g.jpegData(compressionQuality: 0.92) else {
      bitti(.hata(BelgeHatasi("sayfa_yok")))
      return
    }
    let hedef = FileManager.default.temporaryDirectory
      .appendingPathComponent("tarama-\(UUID().uuidString).jpg")
    do {
      try jpeg.write(to: hedef)
      bitti(
        .tamam([
          "uri": hedef.absoluteString,
          "genislik": Int(g.size.width * g.scale),
          "yukseklik": Int(g.size.height * g.scale),
        ]))
    } catch {
      bitti(.hata(error))
    }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    controller.dismiss(animated: true)
    bitti(.iptal)
  }

  func documentCameraViewController(
    _ controller: VNDocumentCameraViewController, didFailWithError error: Error
  ) {
    controller.dismiss(animated: true)
    bitti(.hata(error))
  }
}
