package expo.modules.koprubelgetarayici

import android.app.Activity
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android: Google ML Kit Document Scanner ("Sayfayi tara"). Tarayici kendi arayuzunde kenar algilama,
 * kirpma ve perspektif duzeltmeyi yapar; ilk sayfa JPEG olarak doner.
 *
 * ML Kit'in galeriden secilmis hazir bir fotograf icin kose onerisi veren bir API'si yoktur; bu yuzden
 * `algilamaDestekli` false kalir, `belgeAlgila`/`perspektifDuzelt` null doner ve JS galeri
 * fotografinda dogrudan elle kirpmaya duser (iOS'taki Vision akisi Android'de yok).
 * Arayuz (fonksiyon adlari, donus bicimi) iOS ile ayni tutulur.
 */
class KopruBelgeTarayiciModule : Module() {
  private var bekleyen: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("KopruBelgeTarayici")

    Constants {
      mapOf(
        "algilamaDestekli" to false,
        "kameraTarayiciDestekli" to playHizmetleriVar()
      )
    }

    AsyncFunction("belgeAlgila") { _: String ->
      null as Map<String, Any>?
    }

    AsyncFunction("perspektifDuzelt") { _: String, _: List<List<Double>> ->
      null as Map<String, Any>?
    }

    // ML Kit belge tarayicisi; ilk sayfayi dondurur, iptalde null.
    AsyncFunction("kameradanTara") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ekran_yok", "Belge tarayicisi acilacak ekran bulunamadi.", null)
        return@AsyncFunction
      }
      if (!playHizmetleriVar()) {
        promise.reject("kamera_desteklenmiyor", "Bu cihazda belge tarayicisi desteklenmiyor.", null)
        return@AsyncFunction
      }
      if (bekleyen != null) {
        promise.reject("mesgul", "Belge tarayicisi zaten acik.", null)
        return@AsyncFunction
      }
      bekleyen = promise

      val secenekler = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(false)
        .setPageLimit(1)
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
        .build()

      GmsDocumentScanning.getClient(secenekler)
        .getStartScanIntent(activity)
        .addOnSuccessListener { niyet ->
          try {
            activity.startIntentSenderForResult(niyet, ISTEK_KODU, null, 0, 0, 0)
          } catch (e: Exception) {
            bitir { it.reject("kamera_hatasi", e.message ?: "Belge tarayicisi acilamadi.", e) }
          }
        }
        .addOnFailureListener { e ->
          bitir { it.reject("kamera_hatasi", e.message ?: "Belge tarayicisi acilamadi.", e) }
        }
    }

    OnActivityResult { _, yuk ->
      if (yuk.requestCode != ISTEK_KODU) return@OnActivityResult
      if (yuk.resultCode != Activity.RESULT_OK) {
        // Kullanici vazgecti.
        bitir { it.resolve(null) }
        return@OnActivityResult
      }
      try {
        val sonuc = GmsDocumentScanningResult.fromActivityResultIntent(yuk.data)
        val sayfa = sonuc?.pages?.firstOrNull()
        if (sayfa == null) {
          bitir { it.resolve(null) }
        } else {
          val boyut = boyutOku(sayfa.imageUri)
          bitir {
            it.resolve(
              mapOf(
                "uri" to sayfa.imageUri.toString(),
                "genislik" to boyut.first,
                "yukseklik" to boyut.second
              )
            )
          }
        }
      } catch (e: Exception) {
        bitir { it.reject("kamera_hatasi", e.message ?: "Tarama sonucu okunamadi.", e) }
      }
    }
  }

  private fun bitir(islem: (Promise) -> Unit) {
    val p = bekleyen ?: return
    bekleyen = null
    islem(p)
  }

  private fun playHizmetleriVar(): Boolean {
    val baglam = appContext.reactContext ?: return false
    return GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(baglam) ==
      ConnectionResult.SUCCESS
  }

  /** Goruntuyu cozmeden genislik/yukseklik okur. */
  private fun boyutOku(uri: Uri): Pair<Int, Int> {
    val baglam = appContext.reactContext ?: return Pair(0, 0)
    val ayar = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    baglam.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, ayar) }
    return Pair(ayar.outWidth, ayar.outHeight)
  }

  companion object {
    private const val ISTEK_KODU = 48213
  }
}
