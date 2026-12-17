import { createHash, randomBytes } from 'node:crypto';

import type { Rol } from '@kopru/contracts';
import type { Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { platformDenetimYaz } from './platform-denetim.js';
import { isoZaman } from './platform-ortak.js';
import { withSistem, type SistemBaglami } from './with-sistem.js';

/** Taklit belirtecinin azami omru (`taklit_kayitlari_sure_chk`, ADR 0004). */
export const TAKLIT_OMRU_DK = 15;

/** Web aktarim kodunun omru (ADR 0013): kod URL'de tasinir, bu yuzden cok kisa ve tek kullanimliktir. */
export const AKTARIM_OMRU_SN = 60;

/** Aktarim kodu: 256 bit rastgele; veritabaninda yalniz SHA-256 ozeti tutulur. */
export function aktarimKoduUret(): { kod: string; ozet: string } {
  const kod = randomBytes(32).toString('base64url');
  return { kod, ozet: aktarimOzeti(kod) };
}

export function aktarimOzeti(kod: string): string {
  return createHash('sha256').update(kod).digest('hex');
}

const ROL_ONCELIGI: readonly Rol[] = ['sahip', 'yonetici', 'ogretmen', 'ogrenci', 'veli'];

export type TaklitBaslatSonucu =
  | { durum: 'hedef_yok' }
  | { durum: 'hedef_platform_kullanicisi' }
  | {
      durum: 'tamam';
      taklitId: string;
      bitisAt: Date;
      uyelikId: string;
      rol: Rol;
      roller: Rol[];
      /** Web'e aktarim icin tek kullanimlik kod ve bitisi. */
      aktarimKodu: string;
      aktarimBitisAt: Date;
    };

/**
 * Taklit kaydini acar. Hedef: aktif bir kullanici, o kurumda aktif uyeligi var, platform kullanicisi degil
 * (platform yetkisi taklitle devralinamaz). Denetim satiri (`platform.taklit_baslat`, neden dahil) ve
 * `taklit_kayitlari` satiri ayni islemde yazilir.
 */
export async function platformTaklitBaslat(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  girdi: { hedefKullaniciId: string; kurumId: string; neden: string },
): Promise<TaklitBaslatSonucu> {
  const taklitId = uuidv7();
  return withSistem(
    sistemDb,
    { ...baglam, hedefTuru: 'taklit', hedefId: taklitId, taklitKayitId: taklitId },
    async (tx) => {
      const [hedef] = await tx.execute<{ platform_rolu: string }>(sql`
        select platform_rolu from hesap.kullanicilar
        where id = ${girdi.hedefKullaniciId}::uuid and durum = 'aktif'`);
      if (!hedef) return { durum: 'hedef_yok' };
      if (hedef.platform_rolu !== 'yok') return { durum: 'hedef_platform_kullanicisi' };
      const uyelikler = await tx.execute<{ id: string; rol: Rol }>(sql`
        select id, rol from hesap.uyelikler
        where kurum_id = ${girdi.kurumId}::uuid and kullanici_id = ${girdi.hedefKullaniciId}::uuid
          and durum = 'aktif'`);
      const secilen = [...uyelikler].sort(
        (a, b) => ROL_ONCELIGI.indexOf(a.rol) - ROL_ONCELIGI.indexOf(b.rol),
      )[0];
      if (!secilen) return { durum: 'hedef_yok' };
      const aktarim = aktarimKoduUret();
      const [kayit] = await tx.execute<{ bitis_at: string; aktarim_bitis_at: string }>(sql`
        insert into hesap.taklit_kayitlari
          (id, platform_kullanici_id, hedef_kullanici_id, hedef_kurum_id, neden, baslangic_at, bitis_at, ip,
           aktarim_ozeti, aktarim_bitis_at)
        values (${taklitId}::uuid, ${baglam.aktorKullaniciId}::uuid, ${girdi.hedefKullaniciId}::uuid,
                ${girdi.kurumId}::uuid, ${girdi.neden}, now(),
                now() + make_interval(mins => ${TAKLIT_OMRU_DK}), ${baglam.ip ?? null}::inet,
                ${aktarim.ozet}, now() + make_interval(secs => ${AKTARIM_OMRU_SN}))
        returning ${isoZaman('bitis_at')} as bitis_at, ${isoZaman('aktarim_bitis_at')} as aktarim_bitis_at`);
      if (!kayit) throw new Error('taklit kaydı yazılamadı');
      return {
        durum: 'tamam',
        taklitId,
        bitisAt: new Date(kayit.bitis_at),
        uyelikId: secilen.id,
        rol: secilen.rol,
        roller: [...new Set(uyelikler.map((u) => u.rol))],
        aktarimKodu: aktarim.kod,
        aktarimBitisAt: new Date(kayit.aktarim_bitis_at),
      };
    },
  );
}

export type TaklitSonlandirSonucu = 'tamam' | 'yok' | 'yasak' | 'zaten_bitti';

/** Erken sonlandirma. Yalniz taklidi baslatan veya platform yoneticisi sonlandirabilir. */
export async function platformTaklitSonlandir(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  girdi: { taklitId: string; yonetici: boolean },
): Promise<TaklitSonlandirSonucu> {
  const sureSn = await taklitSuresiSn(sistemDb, girdi.taklitId);
  return withSistem(
    sistemDb,
    {
      ...baglam,
      hedefTuru: 'taklit',
      hedefId: girdi.taklitId,
      taklitKayitId: girdi.taklitId,
      ayrinti: { ...baglam.ayrinti, ...(sureSn === null ? {} : { sure_sn: sureSn }) },
    },
    async (tx) => {
      const [kayit] = await tx.execute<{
        platform_kullanici_id: string;
        hedef_kurum_id: string;
        sonlandirildi: boolean;
        bitti: boolean;
      }>(sql`
        select platform_kullanici_id, hedef_kurum_id, (sonlandirildi_at is not null) as sonlandirildi,
               (bitis_at <= now()) as bitti
        from hesap.taklit_kayitlari where id = ${girdi.taklitId}::uuid for update`);
      if (!kayit) return 'yok';
      if (kayit.platform_kullanici_id !== baglam.aktorKullaniciId && !girdi.yonetici)
        return 'yasak';
      if (kayit.sonlandirildi || kayit.bitti) return 'zaten_bitti';
      await tx.execute(sql`
        update hesap.taklit_kayitlari set sonlandirildi_at = now() where id = ${girdi.taklitId}::uuid`);
      return 'tamam';
    },
  );
}

/** Taklidin baslangicindan simdiye (en cok bitisine) gecen sure; denetim kaydina `sure_sn` olarak yazilir. */
async function taklitSuresiSn(sistemDb: Database | null, taklitId: string): Promise<number | null> {
  if (!sistemDb) return null;
  const [satir] = await sistemDb.orm.execute<{ sure: string | null }>(sql`
    select floor(extract(epoch from least(now(), bitis_at) - baslangic_at))::text as sure
    from hesap.taklit_kayitlari where id = ${taklitId}::uuid`);
  return satir?.sure != null ? Math.max(0, Number(satir.sure)) : null;
}

/**
 * Web'den "Taklitten cik": taklit belirtecinin kendi kaydini sonlandirir (belirtec zaten canli dogrulanmistir).
 * Idempotenttir: zaten bitmis kayitta `zaten_bitti`.
 */
export async function platformTaklitCik(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  taklitId: string,
): Promise<'tamam' | 'zaten_bitti' | 'yok'> {
  const sureSn = await taklitSuresiSn(sistemDb, taklitId);
  return withSistem(
    sistemDb,
    {
      ...baglam,
      hedefTuru: 'taklit',
      hedefId: taklitId,
      taklitKayitId: taklitId,
      ayrinti: { kaynak: 'web', ...(sureSn === null ? {} : { sure_sn: sureSn }) },
    },
    async (tx) => {
      const [kayit] = await tx.execute<{ aktif: boolean }>(sql`
        select (sonlandirildi_at is null and bitis_at > now()) as aktif
        from hesap.taklit_kayitlari where id = ${taklitId}::uuid for update`);
      if (!kayit) return 'yok';
      if (!kayit.aktif) return 'zaten_bitti';
      await tx.execute(sql`
        update hesap.taklit_kayitlari set sonlandirildi_at = now() where id = ${taklitId}::uuid`);
      return 'tamam';
    },
  );
}

export type AktarimYenileSonucu =
  | { durum: 'yok' | 'yasak' | 'bitti' }
  | { durum: 'tamam'; aktarimKodu: string; aktarimBitisAt: Date };

/**
 * Admin "Web'de ac": etkin taklit icin yeni aktarim kodu uretir (oncekini gecersiz kilar). Yalnizca taklidi baslatan
 * ya da platform yoneticisi.
 */
export async function platformTaklitAktarimYenile(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  girdi: { taklitId: string; yonetici: boolean },
): Promise<AktarimYenileSonucu> {
  return withSistem(
    sistemDb,
    { ...baglam, hedefTuru: 'taklit', hedefId: girdi.taklitId, taklitKayitId: girdi.taklitId },
    async (tx) => {
      const [kayit] = await tx.execute<{ platform_kullanici_id: string; aktif: boolean }>(sql`
        select platform_kullanici_id, (sonlandirildi_at is null and bitis_at > now()) as aktif
        from hesap.taklit_kayitlari where id = ${girdi.taklitId}::uuid for update`);
      if (!kayit) return { durum: 'yok' };
      if (kayit.platform_kullanici_id !== baglam.aktorKullaniciId && !girdi.yonetici)
        return { durum: 'yasak' };
      if (!kayit.aktif) return { durum: 'bitti' };
      const aktarim = aktarimKoduUret();
      const [guncel] = await tx.execute<{ aktarim_bitis_at: string }>(sql`
        update hesap.taklit_kayitlari
        set aktarim_ozeti = ${aktarim.ozet}, aktarim_kullanildi_at = null,
            aktarim_bitis_at = least(now() + make_interval(secs => ${AKTARIM_OMRU_SN}), bitis_at)
        where id = ${girdi.taklitId}::uuid
        returning ${isoZaman('aktarim_bitis_at')} as aktarim_bitis_at`);
      if (!guncel) throw new Error('aktarım kodu yazılamadı');
      return {
        durum: 'tamam',
        aktarimKodu: aktarim.kod,
        aktarimBitisAt: new Date(guncel.aktarim_bitis_at),
      };
    },
  );
}

export type AktarimDegistirSonucu =
  | { durum: 'gecersiz' }
  | {
      durum: 'tamam';
      taklitId: string;
      aktorId: string;
      hedefKullaniciId: string;
      kurumId: string;
      bitisAt: Date;
      uyelikId: string;
      rol: Rol;
      roller: Rol[];
    };

/**
 * Aktarim kodunu TEK KULLANIMLIK olarak tuketir: kod ozeti eslesir, suresi dolmamis, kullanilmamis, taklit etkin ve
 * taklit eden platform kullanicisi hala yetkili olmali. Tek `update ... where kullanildi is null` ile atomik; yarisi
 * kaybeden ya da tekrar deneyen `gecersiz` alir. Basarisiz denemeler ayrintisiz ayni sonucu dondurur.
 */
export async function platformTaklitAktarimDegistir(
  sistemDb: Database | null,
  baglam: { ip?: string | undefined; istekId?: string | undefined },
  kod: string,
): Promise<AktarimDegistirSonucu> {
  const ozet = aktarimOzeti(kod);
  return withSistem(
    sistemDb,
    {
      eylem: 'taklit.aktarim',
      neden: 'Taklit oturumu web uygulamasına aktarıldı',
      ...(baglam.ip ? { ip: baglam.ip } : {}),
      ...(baglam.istekId ? { istekId: baglam.istekId } : {}),
    },
    async (tx) => {
      const [satir] = await tx.execute<{
        id: string;
        platform_kullanici_id: string;
        hedef_kullanici_id: string;
        hedef_kurum_id: string;
        bitis_at: string;
      }>(sql`
        update hesap.taklit_kayitlari t
        set aktarim_kullanildi_at = now()
        where t.aktarim_ozeti = ${ozet} and t.aktarim_kullanildi_at is null and t.aktarim_bitis_at > now()
          and t.sonlandirildi_at is null and t.bitis_at > now()
          and exists (select 1 from hesap.kullanicilar p where p.id = t.platform_kullanici_id
                      and p.durum = 'aktif' and p.platform_rolu in ('destek', 'yonetici'))
        returning t.id, t.platform_kullanici_id, t.hedef_kullanici_id, t.hedef_kurum_id,
                  ${isoZaman('t.bitis_at')} as bitis_at`);
      if (!satir) return { durum: 'gecersiz' };
      const uyelikler = await tx.execute<{ id: string; rol: Rol }>(sql`
        select id, rol from hesap.uyelikler
        where kurum_id = ${satir.hedef_kurum_id}::uuid and kullanici_id = ${satir.hedef_kullanici_id}::uuid
          and durum = 'aktif'`);
      const secilen = [...uyelikler].sort(
        (a, b) => ROL_ONCELIGI.indexOf(a.rol) - ROL_ONCELIGI.indexOf(b.rol),
      )[0];
      if (!secilen) return { durum: 'gecersiz' };
      // Denetim: aktarimin hangi taklide ait oldugu (kod degeri yazilmaz).
      await tx.execute(sql`
        insert into hesap.denetim_kayitlari
          (id, kurum_id, created_by, aktor_kullanici_id, taklit_kayit_id, eylem, hedef_turu, hedef_id, neden, istek_id, ip)
        values (${uuidv7()}, ${satir.hedef_kurum_id}::uuid, ${satir.platform_kullanici_id}::uuid,
                ${satir.platform_kullanici_id}::uuid, ${satir.id}::uuid, 'taklit.web_acildi', 'taklit',
                ${satir.id}::uuid, 'Taklit oturumu web uygulamasında açıldı', ${baglam.istekId ?? null},
                ${baglam.ip ?? null}::inet)`);
      return {
        durum: 'tamam',
        taklitId: satir.id,
        aktorId: satir.platform_kullanici_id,
        hedefKullaniciId: satir.hedef_kullanici_id,
        kurumId: satir.hedef_kurum_id,
        bitisAt: new Date(satir.bitis_at),
        uyelikId: secilen.id,
        rol: secilen.rol,
        roller: [...new Set(uyelikler.map((u) => u.rol))],
      };
    },
  );
}

export interface GecerliTaklit {
  taklitId: string;
  aktorId: string;
  kurumId: string;
  hedefKullaniciId: string;
}

/**
 * Taklit belirtecinin her istekte yapilan canli dogrulamasi: kayit sonlandirilmamis, suresi dolmamis, belirtecin
 * hedef/kurumuyla ayni ve taklit eden platform kullanicisi hala yetkili. Denetim satiri yazmaz
 * (istegin denetimi `taklitIstegiDenetle` ile).
 */
export async function taklitGecerliMi(
  sistemDb: Database,
  girdi: { taklitId: string; hedefKullaniciId: string; kurumId: string },
): Promise<GecerliTaklit | null> {
  const rows = await sistemDb.orm.execute<{ platform_kullanici_id: string }>(sql`
    select t.platform_kullanici_id from hesap.taklit_kayitlari t
    join hesap.kullanicilar p on p.id = t.platform_kullanici_id
      and p.durum = 'aktif' and p.platform_rolu in ('destek', 'yonetici')
    where t.id = ${girdi.taklitId}::uuid and t.hedef_kullanici_id = ${girdi.hedefKullaniciId}::uuid
      and t.hedef_kurum_id = ${girdi.kurumId}::uuid
      and t.sonlandirildi_at is null and t.bitis_at > now()`);
  const satir = rows[0];
  if (!satir) return null;
  return {
    taklitId: girdi.taklitId,
    aktorId: satir.platform_kullanici_id,
    kurumId: girdi.kurumId,
    hedefKullaniciId: girdi.hedefKullaniciId,
  };
}

/** Taklit belirteciyle gelen her istegin denetim satiri (`taklit_kayit_id` ile). */
export async function taklitIstegiDenetle(
  sistemDb: Database | null,
  girdi: {
    taklitId: string;
    aktorId: string;
    kurumId: string;
    hedefKullaniciId: string;
    yontem: string;
    yol: string;
    durum: number;
    ip?: string | undefined;
    istekId?: string | undefined;
  },
): Promise<void> {
  await platformDenetimYaz(sistemDb, {
    eylem: 'taklit.istek',
    neden: 'Taklit oturumu isteği',
    aktorKullaniciId: girdi.aktorId,
    kurumId: girdi.kurumId,
    taklitKayitId: girdi.taklitId,
    hedefTuru: 'kullanici',
    hedefId: girdi.hedefKullaniciId,
    ...(girdi.ip ? { ip: girdi.ip } : {}),
    ...(girdi.istekId ? { istekId: girdi.istekId } : {}),
    ayrinti: { yontem: girdi.yontem, yol: girdi.yol, durum: girdi.durum },
  });
}
