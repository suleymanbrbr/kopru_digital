import {
  DUYURU_EK_EN_FAZLA,
  medyaDosyaHazirV1,
  medyaDosyaIslenemediV1,
  medyaDosyaSilindiV1,
  ortakDosyaBaglandiV1,
  ortakDosyaBirakildiV1,
  soruHataKodlari,
  type DuyuruEk,
  type DuyuruEkGirdi,
  type EventOf,
} from '@kopru/contracts';
import { AppError, publishInTx, type Tx } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';

import { OUTBOX_TABLOSU, yeniId, type Islem } from './ortak.js';

/**
 * Duyuru ek dosyalari (docs/schema/bildirim.md "Ek dosya"). Dosya baytlari `medya` servisindedir; burada
 * yalniz medya dosya kimligi, sira ve gorunen ad tutulur. Bir dosya tek duyuruya baglanir; baglama ve birakma
 * `ortak.dosya.baglandi.v1` / `ortak.dosya.birakildi.v1` ile ayni islemde outbox'a yazilir (olaylarda dosya adi
 * yoktur). Dosya sahipligi ve hazir olma denetimi `medya_dosya_kopyalari`ndan yapilir (medya DB'sine dokunulmaz).
 */

export const EK_TURU = 'duyuru_eki';

export const medyaKopyaOlaylari = [
  medyaDosyaHazirV1,
  medyaDosyaIslenemediV1,
  medyaDosyaSilindiV1,
] as const;
export type MedyaKopyaOlayi = EventOf<(typeof medyaKopyaOlaylari)[number]>;

/**
 * `medya.dosya.*` olaylarini `bildirim.medya_dosya_kopyalari`na isler. Kurum baglaminda (RLS) calisir: satir
 * `kurum_id` = olayin kurumu. Sira: UUIDv7 olay kimlikleri zamana gore siralidir; eski olay yeni durumu ezmez,
 * `silindi` kalicidir. `silindi` olayi sahip bilgisi tasimaz: kopya yoksa yok sayilir.
 */
export async function medyaKopyasiniIsle(tx: Islem, olay: MedyaKopyaOlayi): Promise<void> {
  if (olay.type === 'medya.dosya.hazir') {
    const d = olay.data;
    await tx.execute(sql`
      insert into bildirim.medya_dosya_kopyalari as k
        (id, kurum_id, sahip_kullanici_id, tur, durum, mime_tipi, boyut_bayt, kaynak_olay_id)
      values (${d.dosya_id}::uuid, ${olay.kurumId}::uuid, ${d.sahip_kullanici_id}::uuid, ${d.tur}, 'hazir',
              ${d.mime_tipi}, ${d.boyut_bayt}, ${olay.id}::uuid)
      on conflict (id) do update set
        sahip_kullanici_id = excluded.sahip_kullanici_id, tur = excluded.tur, durum = 'hazir',
        mime_tipi = excluded.mime_tipi, boyut_bayt = excluded.boyut_bayt, kaynak_olay_id = excluded.kaynak_olay_id
      where k.durum <> 'silindi' and k.kaynak_olay_id < excluded.kaynak_olay_id`);
    return;
  }
  if (olay.type === 'medya.dosya.islenemedi') {
    const d = olay.data;
    await tx.execute(sql`
      insert into bildirim.medya_dosya_kopyalari as k
        (id, kurum_id, sahip_kullanici_id, tur, durum, mime_tipi, boyut_bayt, kaynak_olay_id)
      values (${d.dosya_id}::uuid, ${olay.kurumId}::uuid, ${d.sahip_kullanici_id}::uuid, ${d.tur},
              'islenemedi', 'application/octet-stream', 0, ${olay.id}::uuid)
      on conflict (id) do update set durum = 'islenemedi', kaynak_olay_id = excluded.kaynak_olay_id
      where k.durum <> 'silindi' and k.kaynak_olay_id < excluded.kaynak_olay_id`);
    return;
  }
  await tx.execute(sql`
    update bildirim.medya_dosya_kopyalari set durum = 'silindi', kaynak_olay_id = ${olay.id}::uuid
     where id = ${olay.data.dosya_id}::uuid and kurum_id = ${olay.kurumId}::uuid
       and kaynak_olay_id < ${olay.id}::uuid`);
}

const uuidDizisi = (idler: readonly string[]) =>
  sql`array[${sql.join(
    idler.map((i) => sql`${i}::uuid`),
    sql`, `,
  )}]::uuid[]`;

const gecersiz = (mesaj: string) => new AppError(422, soruHataKodlari.dosyaGecersiz, mesaj);

export interface EkBaglami {
  kurumId: string;
  kullaniciId: string;
  correlationId: string;
}

interface KopyaSatiri extends Record<string, unknown> {
  id: string;
  sahip_kullanici_id: string;
  tur: string;
  durum: string;
}

/** Dosyalari dogrular ve KILITLER (eszamanli baglama serilesir): ayni kurum, sahibi cagiran, tur, hazir. */
async function dosyalariDogrula(tx: Islem, b: EkBaglami, idler: readonly string[]): Promise<void> {
  if (idler.length === 0) return;
  const satirlar = await tx.execute<KopyaSatiri>(sql`
    select id, sahip_kullanici_id, tur, durum from bildirim.medya_dosya_kopyalari
     where kurum_id = ${b.kurumId} and id = any(${uuidDizisi(idler)}) order by id for update`);
  const harita = new Map(satirlar.map((s) => [s.id, s]));
  for (const id of idler) {
    const k = harita.get(id);
    if (!k) continue;
    if (k.sahip_kullanici_id !== b.kullaniciId || k.tur !== EK_TURU) {
      throw gecersiz('Dosya bu işlem için kullanılamaz (sahip ya da tür uygun değil).');
    }
    if (k.durum === 'islenemedi') {
      throw new AppError(
        422,
        soruHataKodlari.dosyaIslenemedi,
        'Dosya işlenemedi, yeniden yükleyin.',
      );
    }
    if (k.durum === 'silindi') throw gecersiz('Dosya artık yok.');
  }
  const eksik = idler.filter((id) => !harita.has(id));
  if (eksik.length > 0) {
    throw new AppError(409, soruHataKodlari.dosyaHazirDegil, 'Dosya henüz hazır değil.', {
      dosya_idleri: eksik,
    });
  }
  const bagli = await tx.execute<{ medya_dosya_id: string }>(sql`
    select medya_dosya_id from bildirim.duyuru_ekleri where medya_dosya_id = any(${uuidDizisi(idler)})`);
  if (bagli.length > 0) {
    throw new AppError(409, soruHataKodlari.dosyaZatenBagli, 'Dosya zaten bir duyuruya bağlı.');
  }
}

const olayBaglami = (b: EkBaglami) => ({
  kurumId: b.kurumId,
  actor: { tur: 'kullanici' as const, id: b.kullaniciId },
  correlationId: b.correlationId,
});

async function baglandiYaz(tx: Tx, b: EkBaglami, dosyaId: string, duyuruId: string) {
  await publishInTx(
    tx,
    ortakDosyaBaglandiV1.create({
      ...olayBaglami(b),
      data: { dosya_id: dosyaId, bagli_tur: EK_TURU, bagli_id: duyuruId },
    }),
    { table: OUTBOX_TABLOSU },
  );
}

async function birakildiYaz(tx: Tx, b: EkBaglami, dosyaId: string, duyuruId: string) {
  await publishInTx(
    tx,
    ortakDosyaBirakildiV1.create({
      ...olayBaglami(b),
      data: { dosya_id: dosyaId, bagli_tur: EK_TURU, bagli_id: duyuruId, hemen_sil: true },
    }),
    { table: OUTBOX_TABLOSU },
  );
}

/**
 * Taslagin ek kumesini `istenen` listeye (sirasiyla) esitler: yeni dosyalar dogrulanir ve baglanir; listeden
 * cikanlar birakilir (`hemen_sil`). Ad degisimi dosya olayi gerektirmez. Cagiran duyuruyu once kilitleyip
 * yetkiyi ve taslak durumunu denetlemis olmalidir.
 */
export async function ekleriEsitle(
  tx: Tx,
  b: EkBaglami,
  duyuruId: string,
  istenen: readonly DuyuruEkGirdi[],
): Promise<void> {
  if (istenen.length > DUYURU_EK_EN_FAZLA) {
    throw gecersiz(`En fazla ${String(DUYURU_EK_EN_FAZLA)} ek eklenebilir.`);
  }
  const idler = istenen.map((e) => e.medya_dosya_id);
  if (new Set(idler).size !== idler.length) throw gecersiz('Aynı dosya birden çok kez verilemez.');
  const mevcut = await tx.execute<{ medya_dosya_id: string }>(sql`
    select medya_dosya_id from bildirim.duyuru_ekleri
     where kurum_id = ${b.kurumId} and duyuru_id = ${duyuruId} order by sira`);
  const mevcutKume = new Set(mevcut.map((m) => m.medya_dosya_id));
  const yeniler = idler.filter((id) => !mevcutKume.has(id));
  const birakilacak = mevcut.filter((m) => !idler.includes(m.medya_dosya_id));
  await dosyalariDogrula(tx, b, yeniler);

  // Kume degisimi: satirlar silinip istenen sirayla yeniden yazilir (unique `duyuru, sira` cakismaz).
  await tx.execute(
    sql`delete from bildirim.duyuru_ekleri where kurum_id = ${b.kurumId} and duyuru_id = ${duyuruId}`,
  );
  for (const [sira, e] of istenen.entries()) {
    await tx.execute(sql`
      insert into bildirim.duyuru_ekleri (id, kurum_id, created_by, duyuru_id, medya_dosya_id, sira, ad)
      values (${yeniId()}, ${b.kurumId}, ${b.kullaniciId}, ${duyuruId}, ${e.medya_dosya_id}, ${sira}, ${e.ad})`);
  }
  for (const id of yeniler) await baglandiYaz(tx, b, id, duyuruId);
  for (const m of birakilacak) await birakildiYaz(tx, b, m.medya_dosya_id, duyuruId);
}

/** Duyuru silinince tum ekleri birakir (dosyalar hemen silinir) ve ek satirlarini kaldirir. */
export async function ekleriBirak(tx: Tx, b: EkBaglami, duyuruId: string): Promise<number> {
  const mevcut = await tx.execute<{ medya_dosya_id: string }>(sql`
    select medya_dosya_id from bildirim.duyuru_ekleri
     where kurum_id = ${b.kurumId} and duyuru_id = ${duyuruId} order by sira`);
  if (mevcut.length === 0) return 0;
  await tx.execute(
    sql`delete from bildirim.duyuru_ekleri where kurum_id = ${b.kurumId} and duyuru_id = ${duyuruId}`,
  );
  for (const m of mevcut) await birakildiYaz(tx, b, m.medya_dosya_id, duyuruId);
  return mevcut.length;
}

/** Duyurunun ekleri (sirali): yalniz medyada `hazir` olanlar (silinen/islenemeyen dosya gosterilmez). */
export async function duyuruEkleri(
  tx: Islem,
  kurumId: string,
  duyuruId: string,
): Promise<DuyuruEk[]> {
  return tx.execute<DuyuruEk & Record<string, unknown>>(sql`
    select e.medya_dosya_id, e.sira::int as sira, e.ad, m.mime_tipi, m.boyut_bayt::int as boyut_bayt
      from bildirim.duyuru_ekleri e
      join bildirim.medya_dosya_kopyalari m on m.kurum_id = e.kurum_id and m.id = e.medya_dosya_id
     where e.kurum_id = ${kurumId} and e.duyuru_id = ${duyuruId} and m.durum = 'hazir'
     order by e.sira`);
}
