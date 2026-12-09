package expo.modules.koprubelgetarayici

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android'de otomatik kenar algilama yoktur (ML Kit Document Scanner ve OpenCV bu surumde eklenmedi);
 * arayuz iOS ile ayni tutulur ki JS tek yoldan calissin. `algilamaDestekli` ve
 * `kameraTarayiciDestekli` false oldugu icin JS hicbirini cagirmaz ve dogrudan elle kirpmaya duser;
 * islevler yine de guvenli bicimde `null` doner.
 */
class KopruBelgeTarayiciModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KopruBelgeTarayici")

    Constants(
      "algilamaDestekli" to false,
      "kameraTarayiciDestekli" to false
    )

    AsyncFunction("belgeAlgila") { _: String ->
      null as Map<String, Any>?
    }

    AsyncFunction("perspektifDuzelt") { _: String, _: List<List<Double>> ->
      null as Map<String, Any>?
    }

    AsyncFunction("kameradanTara") {
      null as Map<String, Any>?
    }
  }
}
