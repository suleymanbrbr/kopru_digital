import type { KatalogKodu, KonuSeviye } from '@kopru/contracts';
import type { Database, Tx } from '@kopru/service-kit';
import { and, desc, isNotNull, isNull, eq } from 'drizzle-orm';

import { bransler, mufredatSurumleri } from '../db/schema.js';
import {
  mufredatKonuEkle,
  mufredatSurumKonulari,
  mufredatTaslakAc,
} from '../modules/ogrenme/index.js';
import {
  bransAnahtari,
  duzlestir,
  konuAdiNormallestir,
  mufredatDosyasiDenetle,
  type DuzKonu,
  type MufredatDosyasi,
} from '../mufredat-veri.js';
import { withSistem } from './with-sistem.js';

/**
 * Katalog dosyasindan (`services/api/mufredat/*.json`) TASLAK katalog surumu uretir (api_sistem, RLS atlanir).
 * Platform editoruyle ayni yazma yolunu kullanir (`taslakAc` + `konuEkle`): her konu bir `ekle` degisikligi olarak
 * `mufredat_degisiklikleri`ne duser; yayin ve atama platform editorunden yapilir (bu betik yayinlamaz).
 *
 * Idempotent: yuklemeden once taslakta (taslak yoksa son yayinli surumde) `brans/unite/konu/alt konu` yoluyla
 * eslesen konular atlanir, yalniz eksikler eklenir. Ikinci calistirma hicbir sey yapmaz (taslak bile acmaz).
 */

/** Betikle yuklenen degisikliklerin `olusturan_id` degeri (gercek kullanici degil; FK yok). */
export const MUFREDAT_YUKLEME_AKTORU = '00000000-0000-7000-8000-00000000bf01';

export interface YuklemeRaporu {
  katalog_kodu: KatalogKodu;
  /** Konulari eklenen (ya da kuru calismada eklenecek) taslak surum; yoksa null (degisiklik yok). */
  taslak_surum_no: number | null;
  taslak_acildi: boolean;
  dosyada: Record<KonuSeviye, number>;
  mevcut: Record<KonuSeviye, number>;
  eklenen: Record<KonuSeviye, number>;
}

const sifir = (): Record<KonuSeviye, number> => ({ unite: 0, konu: 0, alt_konu: 0 });
const say = (liste: readonly DuzKonu[]): Record<KonuSeviye, number> => {
  const s = sifir();
  for (const k of liste) s[k.seviye]++;
  return s;
};

interface Plan {
  taslakNo: number | null;
  sonYayinliNo: number | null;
  /** Taslakta ya da son yayinli surumde var olan konular: anahtar -> kimlik. */
  mevcut: Map<string, string>;
  eksik: DuzKonu[];
}

async function planla(tx: Tx, katalog: KatalogKodu, hedef: DuzKonu[]): Promise<Plan> {
  const [taslak] = await tx
    .select({ no: mufredatSurumleri.surum_no })
    .from(mufredatSurumleri)
    .where(
      and(
        eq(mufredatSurumleri.katalog_kodu, katalog),
        isNull(mufredatSurumleri.yayinlandi_at),
        isNull(mufredatSurumleri.iptal_edildi_at),
      ),
    );
  const [yayinli] = await tx
    .select({ no: mufredatSurumleri.surum_no })
    .from(mufredatSurumleri)
    .where(
      and(
        eq(mufredatSurumleri.katalog_kodu, katalog),
        isNotNull(mufredatSurumleri.yayinlandi_at),
        isNull(mufredatSurumleri.iptal_edildi_at),
      ),
    )
    .orderBy(desc(mufredatSurumleri.surum_no))
    .limit(1);
  const bakilan = taslak?.no ?? yayinli?.no ?? 0;
  const agac = await mufredatSurumKonulari(tx, katalog, bakilan);
  const kimlikle = new Map(agac.map((k) => [k.id, k]));
  const onbellek = new Map<string, string>();
  const anahtarOf = (id: string): string => {
    const b = onbellek.get(id);
    if (b) return b;
    const k = kimlikle.get(id);
    if (!k) throw new Error(`ust konu bulunamadi: ${id}`);
    const kok = bransAnahtari(k.brans_kodu, k.sinif_seviyesi ?? null);
    const a = `${k.ust_id ? anahtarOf(k.ust_id) : kok}/${konuAdiNormallestir(k.ad)}`;
    onbellek.set(id, a);
    return a;
  };
  const mevcut = new Map<string, string>();
  for (const k of agac) mevcut.set(anahtarOf(k.id), k.id);
  return {
    taslakNo: taslak?.no ?? null,
    sonYayinliNo: yayinli?.no ?? null,
    mevcut,
    eksik: hedef.filter((k) => !mevcut.has(k.anahtar)),
  };
}

export async function mufredatTaslakYukle(
  db: Database,
  veri: MufredatDosyasi,
  secenek: { dosyaAdi: string; kuru?: boolean; aktorId?: string },
): Promise<YuklemeRaporu> {
  const katalog = veri.katalog_kodu;
  const hedef = duzlestir(veri);

  // Brans kodlari ortak.bransler'e karsi (JSON'da FK olmaz) ve anlamsal denetim: yazmadan once.
  const gecerli = new Set(
    (await db.orm.select({ kod: bransler.kod }).from(bransler)).map((b) => b.kod),
  );
  const hatalar = mufredatDosyasiDenetle(veri, gecerli);
  if (hatalar.length > 0) throw new Error(`Katalog dosyası geçersiz:\n- ${hatalar.join('\n- ')}`);

  const rapor = (p: Plan, eklenen: DuzKonu[], taslakAcildi: boolean): YuklemeRaporu => ({
    katalog_kodu: katalog,
    taslak_surum_no: eklenen.length > 0 ? p.taslakNo : null,
    taslak_acildi: taslakAcildi,
    dosyada: say(hedef),
    mevcut: say(hedef.filter((k) => p.mevcut.has(k.anahtar))),
    eklenen: say(eklenen),
  });

  const once = await db.orm.transaction((tx) => planla(tx, katalog, hedef));
  if (once.eksik.length === 0) return rapor(once, [], false);
  if (secenek.kuru) {
    return rapor(
      { ...once, taslakNo: once.taslakNo ?? (once.sonYayinliNo ?? 0) + 1 },
      once.eksik,
      once.taslakNo === null,
    );
  }

  const aktorId = secenek.aktorId ?? MUFREDAT_YUKLEME_AKTORU;
  const not = `Katalog dosyasından yükleme (${secenek.dosyaAdi})`.slice(0, 1000);
  return withSistem(
    db,
    {
      eylem: 'sistem.mufredat_yukle',
      neden: `${katalog} müfredat katalog taslağı dosyadan yüklendi (betik)`,
      hedefTuru: 'mufredat_katalog',
      ayrinti: { katalog_kodu: katalog, dosya: secenek.dosyaAdi },
    },
    async (tx) => {
      // Kilit altinda yeniden planla (arada baska yukleme olduysa cift eklemeyelim).
      const plan = await planla(tx, katalog, hedef);
      if (plan.eksik.length === 0) return rapor(plan, [], false);
      let taslakAcildi = false;
      let taslakNo = plan.taslakNo;
      if (taslakNo === null) {
        const t = await mufredatTaslakAc(tx, katalog, {
          ad: veri.surum_adi,
          ...(veri.aciklama ? { aciklama: veri.aciklama } : {}),
        });
        taslakNo = t.surum_no;
        taslakAcildi = true;
      }
      const kimlik = new Map(plan.mevcut);
      for (const k of plan.eksik) {
        const ustId = k.ust_anahtar ? kimlik.get(k.ust_anahtar) : undefined;
        if (k.ust_anahtar && !ustId) throw new Error(`ust konu yazilamadi: ${k.ust_anahtar}`);
        const s = await mufredatKonuEkle(tx, katalog, aktorId, {
          brans_kodu: k.brans_kodu,
          seviye: k.seviye,
          ad: k.ad,
          sira: k.sira,
          not,
          ...(ustId ? { ust_id: ustId } : {}),
          ...(k.kazanim_kodu ? { kazanim_kodu: k.kazanim_kodu } : {}),
          ...(k.sinif_seviyesi ? { sinif_seviyesi: k.sinif_seviyesi } : {}),
        });
        kimlik.set(k.anahtar, s.konu.id);
      }
      return rapor({ ...plan, taslakNo }, plan.eksik, taslakAcildi);
    },
  );
}
