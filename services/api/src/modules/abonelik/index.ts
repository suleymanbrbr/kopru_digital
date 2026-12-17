import { defineModule } from '../define-module.js';
import { odemeYollari } from './odeme-yollari.js';
import { webhookYollari } from './webhook-yollari.js';
import { abonelikYollari } from './yollar.js';

/**
 * abonelik modulu: plan katalogu, kurum abonelikleri (deneme, aktif, ek sure, askida), plan limitleri ve
 * sahip uc noktalari (`/v1/abonelik/kurumlar/:kurum_id/...`), odeme saglayicilari (iyzico web odemesi,
 * RevenueCat magaza webhook'u), cift kanal engeli ve e-Arsiv fatura isi. Kimlik katmani (`app.kimlik`) yoksa
 * rotalar kaydolmaz.
 */
export const abonelikModule = defineModule('abonelik', async (app) => {
  if (!app.hasDecorator('kimlik')) return;
  await app.register(abonelikYollari);
  // Odeme kanallari (`odemeKanallariPlugin`) tanimliysa: odeme baslatma/gecmis ve webhook/donus uclari.
  if (app.hasDecorator('abonelikOdeme')) {
    await app.register(odemeYollari);
    await app.register(webhookYollari);
  }
});

// hesap modulu: kurum olusturmada deneme, kontrol sirasi adim 4 (402) ve uye eklemede plan limiti.
export {
  abonelikGerekli,
  planAylikUstSiniri,
  planLimitiniDenetle,
  yazmaKapisi,
  yazmaKilitliMi,
} from './abonelik-deposu.js';
export { denemeBaslat } from './yazma.js';

// Platform paneli ve odeme saglayicisi paketi icin dis yuzey.
export { aboneligiAktiflestir, type OlayBaglami } from './yazma.js';
export { kurumsalAboneligiAktiflestir } from './kurumsal.js';
// Platform paneli (`/platform/kurumlar/:id/abonelik`): okuma ve duzeltme eylemleri.
export {
  kurumsalAktivasyonIslemi,
  platformAbonelikEylemi,
  platformAbonelikOku,
  platformAbonelikOzeti,
  platformAboneligiAskiyaAl,
  platformAboneligiIptalEt,
  platformDenemeyiUzat,
  platformEkSureVer,
  platformMagazaUrunKodlariniAyarla,
  platformPlanlariListele,
  platformPlanDegistir,
} from './platform.js';
export type { AbonelikVePlan } from './abonelik-deposu.js';
export { abonelikGecisIsiZamanla, abonelikGecisleriCalistir } from './gecis-isi.js';
export {
  odemeKanallariOlustur,
  odemeKanallariPlugin,
  type OdemeKanallari,
} from './odeme-kanallari.js';
export { odemeIsiZamanla } from './odeme-isi.js';
export { bekleyenOlaylariIsle, olayiIsle } from './odeme-isleme.js';
export { faturalariKes } from './fatura-isi.js';
export { type EArsivSaglayici } from './earsiv.js';
export { SahteOdemeSaglayici } from './saglayici.js';
