import { createHmac, randomInt } from 'node:crypto';

import {
  KATILIM_KODU_ALFABESI,
  KATILIM_KODU_UZUNLUK,
  type KatilimKoduSema,
} from '@kopru/contracts';
import { AppError, type Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';

import type { sinifKatilimKodlari } from '../../db/schema.js';

/** Veritabani CHECK'i ile ayni desen: `^[2-9A-HJKMNP-Z]{8}$`. */
const KOD_DESENI = /^[2-9A-HJKMNP-Z]{8}$/;

/** Kriptografik rastgele, onyargisiz (`randomInt`) 8 karakterlik kod. */
export function katilimKoduUret(): string {
  let kod = '';
  for (let i = 0; i < KATILIM_KODU_UZUNLUK; i++) {
    kod += KATILIM_KODU_ALFABESI.charAt(randomInt(KATILIM_KODU_ALFABESI.length));
  }
  return kod;
}

/** Kullanici girdisini temizler (bosluk/tire, kucuk harf); desene uymuyorsa `null`. */
export function katilimKoduNormallestir(girdi: string): string | null {
  const kod = girdi.replace(/[\s-]/g, '').toUpperCase();
  return KOD_DESENI.test(kod) ? kod : null;
}

type KodSatiri = typeof sinifKatilimKodlari.$inferSelect;

export const katilimKoduYaniti = (k: KodSatiri): z.infer<typeof KatilimKoduSema> => ({
  id: k.id,
  grup_id: k.grup_id,
  kod: k.kod,
  aktif: k.aktif,
  expires_at: k.expires_at?.toISOString() ?? null,
  max_kullanim: k.max_kullanim,
  kullanim_sayisi: k.kullanim_sayisi,
  iptal_at: k.iptal_at?.toISOString() ?? null,
  created_at: k.created_at.toISOString(),
});
const DAKIKA_MS = 60_000;

/** IP anahtari icin basarisiz deneme esigi (ortak NAT'taki sinifi kilitlememek icin kullanicidan yuksek). */
export const IP_BASARISIZ_ESIGI = 30;

/**
 * Basarisiz kod cozme denemesi sayaci (docs/schema/api.md): 15 dakika icinde 5 basarisiz
 * deneme -> anahtar 15 dakika bloklanir (`429`). Katilim yolu kullanici anahtarina 5, IP anahtarina
 * `IP_BASARISIZ_ESIGI` uygular.
 *
 * Sayac `hesap.sinif_kodu_denemeleri` tablosundadir; boylece kac api kopyasi calisirsa calissin sinir
 * toplamda 5'tir (kopya basina degil). Artirma tek atomik `insert ... on conflict do update` ifadesidir;
 * iki kopya ayni anda basarisiz sayarsa kayip artirim olmaz. Anahtarlar duz saklanmaz: `HMAC-SHA256(sir,
 * anahtar)` ozeti yazilir (sir tum kopyalarda ayni olan `BETTER_AUTH_SECRET`). Zamanlar veritabani saatindendir
 * (kopyalar arasi saat kaymasi etkisiz); testler `simdi` ile saati enjekte eder. Suresi dolan satirlari
 * gunluk bakim siler (`sistem/kimlik-temizlik.ts`); okurken suresi dolmus kayit yok sayilir.
 */
export class BasarisizDenemeSiniri {
  constructor(
    private readonly db: Database,
    private readonly sir: string,
    private readonly azami = 5,
    private readonly pencereMs = 15 * DAKIKA_MS,
    private readonly simdi?: () => Date,
  ) {}

  private ozet(anahtar: string): string {
    return createHmac('sha256', this.sir)
      .update(`kopru-sinif-kodu-deneme-v1|${anahtar}`)
      .digest('base64url');
  }

  private an() {
    return this.simdi ? sql`${this.simdi().toISOString()}::timestamptz` : sql`now()`;
  }

  /** Anahtarlardan biri engelliyse `429` firlatir. */
  async denetle(...anahtarlar: string[]): Promise<void> {
    if (anahtarlar.length === 0) return;
    const ozetler = sql.join(
      anahtarlar.map((a) => sql`${this.ozet(a)}`),
      sql`, `,
    );
    const [engel] = await this.db.orm.execute<{ bekle_sn: string | null }>(sql`
      select ceil(extract(epoch from (max(engel_bitis) - ${this.an()})))::text as bekle_sn
      from hesap.sinif_kodu_denemeleri
      where anahtar_ozeti in (${ozetler}) and engel_bitis > ${this.an()}`);
    if (engel?.bekle_sn != null) {
      throw new AppError(
        429,
        'rate_limited',
        'Çok fazla geçersiz kod denediniz. Lütfen daha sonra tekrar deneyin.',
        { tekrar_dene_sn: Number(engel.bekle_sn) },
      );
    }
  }

  async basarisiz(...anahtarlar: string[]): Promise<void> {
    if (anahtarlar.length === 0) return;
    const an = this.an();
    const pencere = sql`make_interval(secs => ${this.pencereMs / 1000})`;
    const satirlar = sql.join(
      anahtarlar.map((a) => sql`(${uuidv7()}::uuid, ${this.ozet(a)}, ${an}, 1, null::timestamptz)`),
      sql`, `,
    );
    // Pencere (ilk basarisiz denemeden itibaren) dolduysa sayac 1'den baslar; sayi esige varinca engel kurulur.
    // `set` ifadeleri satirin ESKI degerlerini okur, bu yuzden "yeni sayi" iki kez hesaplanir.
    await this.db.orm.execute(sql`
      insert into hesap.sinif_kodu_denemeleri as t (id, anahtar_ozeti, pencere_basi, sayi, engel_bitis)
      values ${satirlar}
      on conflict (anahtar_ozeti) do update set
        sayi = case when t.pencere_basi + ${pencere} > ${an} then t.sayi + 1 else 1 end,
        pencere_basi = case when t.pencere_basi + ${pencere} > ${an} then t.pencere_basi else ${an} end,
        engel_bitis = case
          when (case when t.pencere_basi + ${pencere} > ${an} then t.sayi + 1 else 1 end) >= ${this.azami}
            then ${an} + ${pencere}
          when t.pencere_basi + ${pencere} > ${an} then t.engel_bitis
          else null end`);
  }
}
