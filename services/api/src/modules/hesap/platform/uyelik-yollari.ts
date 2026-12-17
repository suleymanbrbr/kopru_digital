import {
  PlatformKurumGuncelleGirdiSema,
  PlatformKurumGuncelleYanitSema,
  PlatformUyelikDurumGirdiSema,
  PlatformUyelikEkleGirdiSema,
  PlatformUyelikEkleYanitSema,
  PlatformUyelikParamSema,
  PlatformUyelikRolGirdiSema,
  PlatformUyelikSema,
  errorCodes,
  hesapKurumDegistiV1,
  hesapHataKodlari,
  hesapUyelikDegistiV1,
  type Rol,
} from '@kopru/contracts';
import { AppError, type ServicePlugin, type Tx } from '@kopru/service-kit';
import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { z } from 'zod';

import { atamalar, kurumlar, uyelikler } from '../../../db/schema.js';
import {
  kullaniciyiBulVeyaOlustur,
  platformKurumIslemiSistem,
  type PlatformKisiGirdisi,
} from '../../../sistem/platform-kurum-olustur.js';
import { birebirGrupOlustur } from '../grup-deposu.js';
import { olayYaz, type OlayBaglami } from '../olaylar.js';
import { telefonuNormallestir } from '../telefon.js';
import { epostayiMaskele, telefonuMaskele } from './maskele.js';
import { denetimAlanlari, platformIslem, sistemDbAl } from './ortak.js';

const tag = ['platform'];
const YONETICI = 'yonetici' as const;
const YONETIM_ROLLERI: readonly string[] = ['sahip', 'yonetici'];
const KADRO_ROLLERI: readonly string[] = ['sahip', 'yonetici', 'ogretmen'];

type PlatformUyelik = z.infer<typeof PlatformUyelikSema>;

interface UyelikOzetSatiri extends Record<string, unknown> {
  uyelik_id: string;
  kullanici_id: string;
  rol: string;
  durum: string;
  gorunen_ad: string | null;
  telefon_e164: string | null;
  eposta: string | null;
  created_at: string;
}

/** Uyelik + kullanici bilgisini platform yanit bicimine cevirir (telefon yalniz maskeli). */
async function uyelikYaniti(tx: Tx, uyelikId: string): Promise<PlatformUyelik> {
  const [s] = await tx.execute<UyelikOzetSatiri>(sql`
    select u.id as uyelik_id, u.kullanici_id, u.rol, u.durum,
           coalesce(nullif(u.gorunen_ad, ''), nullif(k.gorunen_ad, '')) as gorunen_ad,
           k.telefon_e164, k.eposta::text as eposta, to_char(u.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as created_at
    from hesap.uyelikler u join hesap.kullanicilar k on k.id = u.kullanici_id
    where u.id = ${uyelikId}::uuid`);
  if (!s) throw new Error('üyelik bulunamadı');
  return {
    uyelik_id: s.uyelik_id,
    kullanici_id: s.kullanici_id,
    rol: s.rol as PlatformUyelik['rol'],
    durum: s.durum as PlatformUyelik['durum'],
    gorunen_ad: s.gorunen_ad,
    telefon_maskeli: telefonuMaskele(s.telefon_e164),
    eposta_maskeli: epostayiMaskele(s.eposta),
    created_at: s.created_at,
  };
}

/** Kurum satirini kilitler (yonetici sayimi ve kurum duzenleme es zamanli islemlere karsi korunur). */
async function kurumuKilitle(tx: Tx, kurumId: string): Promise<{ durum: string; tur: string }> {
  const [k] = await tx
    .select({ durum: kurumlar.durum, tur: kurumlar.tur })
    .from(kurumlar)
    .where(eq(kurumlar.id, kurumId))
    .for('update');
  if (!k) throw new AppError(404, errorCodes.notFound, 'Kurum bulunamadı.');
  return k;
}

/**
 * Kurum en az bir etkin sahip ya da yonetici ile kalmali (ADR 0012). `haric` uyeligi sayim disi birakir:
 * o uyelik etkin yonetim rolunden cikarken cagrilir.
 */
async function sonYoneticiKorumasi(tx: Tx, kurumId: string, haric: string): Promise<void> {
  const [kalan] = await tx
    .select({ id: uyelikler.id })
    .from(uyelikler)
    .where(
      and(
        eq(uyelikler.kurum_id, kurumId),
        eq(uyelikler.durum, 'aktif'),
        inArray(uyelikler.rol, ['sahip', 'yonetici']),
        ne(uyelikler.id, haric),
      ),
    )
    .limit(1);
  if (!kalan) {
    throw new AppError(
      409,
      errorCodes.sonYoneticiEngeli,
      'Kurumun son etkin sahibi ya da yöneticisi çıkarılamaz veya rolü düşürülemez; önce başka bir sahip/yönetici ekleyin.',
    );
  }
}

const uyelikBulunamadi = () => new AppError(404, errorCodes.notFound, 'Üyelik bulunamadı.');

/**
 * Platform yoneticisinin kurum ici tam yetkisi (ADR 0012): uye ekleme (telefonla), rol degistirme, pasiflestirme
 * ve cikarma, kurum adi/saat dilimi duzenleme. Hepsi yalniz `yonetici` platform rolu + ikinci adim + IP izni,
 * `api_sistem` islemi ve denetim kaydi (kisisel veri yok) ile. Silme yoktur: `askida` (geri acilir) ve `ayrildi`
 * (kayit arsivde kalir). Kurum ici veri islerini platform taklit ile yapar; burada yeniden yazilmaz.
 */
export const platformUyelikYollari: ServicePlugin = (app) => {
  const { kimlik } = app;

  app.post(
    '/kurumlar/:kurum_id/uyelikler',
    {
      config: { platformEylem: 'platform.uyelik_ekle', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Kuruma telefon ya da e-postayla üye ekle (sahip, yönetici, öğretmen, öğrenci)',
        description:
          'Telefon ya da e-posta (yalnız biri). Telefon E.164’e normalleştirilir; kullanıcı yoksa oluşturulur (e-posta adresi doğrulanmamış açılır; ilk e-posta kodu girişinde doğrulanır). Aynı rolde askıda/ayrılmış üyelik varsa yeniden etkinleştirilir; etkin ise `409 zaten_uye`. Plan limiti platformdan eklemede uygulanmaz. Telefon/e-posta denetime yazılmaz.',
        params: PlatformUyelikParamSema.pick({ kurum_id: true }),
        body: PlatformUyelikEkleGirdiSema,
        response: { 201: PlatformUyelikEkleYanitSema },
      },
    },
    async (request, reply) => {
      const { kurum_id: kurumId } = request.params;
      const girdi = request.body;
      const telefon = girdi.telefon !== undefined ? telefonuNormallestir(girdi.telefon) : null;
      if (girdi.telefon !== undefined && !telefon) {
        throw new AppError(400, errorCodes.gecersizTelefon, 'Geçerli bir telefon numarası girin.');
      }
      const kisi: PlatformKisiGirdisi = telefon
        ? { telefonE164: telefon, gorunenAd: girdi.gorunen_ad ?? null }
        : { eposta: girdi.eposta?.trim().toLowerCase() ?? '', gorunenAd: girdi.gorunen_ad ?? null };
      denetimAlanlari(request, {
        kurumId,
        hedefTuru: 'uyelik',
        ayrinti: { rol: girdi.rol },
      });
      const aktor = request.platform?.kullaniciId ?? '';
      const baglam: OlayBaglami = {
        kurumId,
        actor: { tur: 'kullanici', id: aktor },
        correlationId: request.correlationId,
      };
      const sonuc = await platformIslem(
        request,
        (b) =>
          platformKurumIslemiSistem(sistemDbAl(kimlik), b, async (tx) => {
            const kurum = await kurumuKilitle(tx, kurumId);
            const k = await kullaniciyiBulVeyaOlustur(tx, kisi);
            const [mevcut] = await tx
              .select()
              .from(uyelikler)
              .where(
                and(
                  eq(uyelikler.kurum_id, kurumId),
                  eq(uyelikler.kullanici_id, k.kullaniciId),
                  eq(uyelikler.rol, girdi.rol),
                ),
              );
            let uyelikId: string;
            let yeniden = false;
            if (!mevcut) {
              uyelikId = uuidv7();
              await tx.insert(uyelikler).values({
                id: uyelikId,
                kurum_id: kurumId,
                kullanici_id: k.kullaniciId,
                rol: girdi.rol,
                durum: 'aktif',
                gorunen_ad: girdi.gorunen_ad ?? k.gorunenAd,
                katildi_at: new Date(),
                created_by: aktor,
              });
            } else if (mevcut.durum === 'aktif') {
              throw new AppError(
                409,
                hesapHataKodlari.zatenUye,
                'Bu kişi kurumda zaten bu role sahip.',
              );
            } else {
              uyelikId = mevcut.id;
              yeniden = true;
              await tx
                .update(uyelikler)
                .set({ durum: 'aktif', ayrildi_at: null, katildi_at: new Date() })
                .where(eq(uyelikler.id, mevcut.id));
            }
            await olayYaz(tx, hesapUyelikDegistiV1, baglam, {
              uyelik_id: uyelikId,
              kullanici_id: k.kullaniciId,
              rol: girdi.rol,
              durum: 'aktif',
              sube_id: mevcut?.sube_id ?? null,
              kademe_id: mevcut?.kademe_id ?? null,
            });
            // Solo hoca akisi (davet kabulu ile ayni): bireysel kurumda ogrenci icin birebir grup acilir.
            if (girdi.rol === 'ogrenci' && kurum.tur === 'bireysel') {
              await birebirGrupOlustur(tx, {
                kurumId,
                ogrenciId: uyelikId,
                kullaniciId: k.kullaniciId,
                baglam,
              });
            }
            return {
              uyelik: await uyelikYaniti(tx, uyelikId),
              yeni_kullanici: k.yeniKullanici,
              yeniden_etkinlestirildi: yeniden,
            };
          }),
        { neden: girdi.neden },
      );
      return reply.status(201).send(sonuc);
    },
  );

  app.put(
    '/kurumlar/:kurum_id/uyelikler/:uyelik_id/rol',
    {
      config: { platformEylem: 'platform.uyelik_rol_degistir', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Üyelik rolünü değiştir (sahip, yönetici, öğretmen arası)',
        description:
          'Öğrenci/veli üyeliği ve etkin ataması olan öğretmen `409 rol_degistirilemez`. Kullanıcının hedef rolde üyeliği varsa `409`. Kurumun son etkin sahibi/yöneticisinin rolü düşürülemez (`409 son_yonetici_engeli`).',
        params: PlatformUyelikParamSema,
        body: PlatformUyelikRolGirdiSema,
        response: { 200: PlatformUyelikSema },
      },
    },
    async (request) => {
      const { kurum_id: kurumId, uyelik_id: uyelikId } = request.params;
      const { rol: yeniRol, neden } = request.body;
      denetimAlanlari(request, {
        kurumId,
        hedefTuru: 'uyelik',
        hedefId: uyelikId,
        ayrinti: { yeni_rol: yeniRol },
      });
      const baglam: OlayBaglami = {
        kurumId,
        actor: { tur: 'kullanici', id: request.platform?.kullaniciId ?? '' },
        correlationId: request.correlationId,
      };
      return platformIslem(
        request,
        (b) =>
          platformKurumIslemiSistem(sistemDbAl(kimlik), b, async (tx) => {
            await kurumuKilitle(tx, kurumId);
            const [u] = await tx
              .select()
              .from(uyelikler)
              .where(and(eq(uyelikler.id, uyelikId), eq(uyelikler.kurum_id, kurumId)))
              .for('update');
            if (!u) throw uyelikBulunamadi();
            if (u.rol === yeniRol) return uyelikYaniti(tx, uyelikId);
            if (!KADRO_ROLLERI.includes(u.rol) || u.durum === 'ayrildi' || u.durum === 'davetli') {
              throw new AppError(
                409,
                errorCodes.rolDegistirilemez,
                'Bu üyeliğin rolü değiştirilemez (öğrenci/veli ya da kurumdan ayrılmış).',
              );
            }
            const [cakisan] = await tx
              .select({ id: uyelikler.id })
              .from(uyelikler)
              .where(
                and(
                  eq(uyelikler.kurum_id, kurumId),
                  eq(uyelikler.kullanici_id, u.kullanici_id),
                  eq(uyelikler.rol, yeniRol),
                ),
              );
            if (cakisan) {
              throw new AppError(
                409,
                errorCodes.conflict,
                'Bu kişinin kurumda zaten hedef rolde üyeliği var.',
              );
            }
            if (u.rol === 'ogretmen') {
              const [atama] = await tx
                .select({ id: atamalar.id })
                .from(atamalar)
                .where(
                  and(
                    eq(atamalar.ogretmen_id, uyelikId),
                    or(
                      isNull(atamalar.bitis_tarihi),
                      sql`${atamalar.bitis_tarihi} >= current_date`,
                    ),
                  ),
                )
                .limit(1);
              if (atama) {
                throw new AppError(
                  409,
                  errorCodes.rolDegistirilemez,
                  'Etkin grup ataması olan öğretmenin rolü değiştirilemez; önce atamaları bitirin.',
                );
              }
            }
            if (
              u.durum === 'aktif' &&
              YONETIM_ROLLERI.includes(u.rol) &&
              !YONETIM_ROLLERI.includes(yeniRol)
            ) {
              await sonYoneticiKorumasi(tx, kurumId, uyelikId);
            }
            await tx.update(uyelikler).set({ rol: yeniRol }).where(eq(uyelikler.id, uyelikId));
            await olayYaz(tx, hesapUyelikDegistiV1, baglam, {
              uyelik_id: uyelikId,
              kullanici_id: u.kullanici_id,
              rol: yeniRol,
              durum: u.durum as 'aktif' | 'askida',
              sube_id: u.sube_id,
              kademe_id: null,
            });
            return uyelikYaniti(tx, uyelikId);
          }),
        { neden },
      );
    },
  );

  app.put(
    '/kurumlar/:kurum_id/uyelikler/:uyelik_id/durum',
    {
      config: { platformEylem: 'platform.uyelik_durum_degistir', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Üyeliği pasifleştir (askida), çıkar (ayrildi) ya da yeniden etkinleştir (aktif)',
        description:
          'Silme yoktur: kayıt arşivde kalır. Kurumun son etkin sahibi/yöneticisi `askida`/`ayrildi` yapılamaz (`409 son_yonetici_engeli`). Aynı durum tekrarı etkisizdir.',
        params: PlatformUyelikParamSema,
        body: PlatformUyelikDurumGirdiSema,
        response: { 200: PlatformUyelikSema },
      },
    },
    async (request) => {
      const { kurum_id: kurumId, uyelik_id: uyelikId } = request.params;
      const { durum: yeni, neden } = request.body;
      denetimAlanlari(request, {
        kurumId,
        hedefTuru: 'uyelik',
        hedefId: uyelikId,
        ayrinti: { yeni_durum: yeni },
      });
      const baglam: OlayBaglami = {
        kurumId,
        actor: { tur: 'kullanici', id: request.platform?.kullaniciId ?? '' },
        correlationId: request.correlationId,
      };
      return platformIslem(
        request,
        (b) =>
          platformKurumIslemiSistem(sistemDbAl(kimlik), b, async (tx) => {
            await kurumuKilitle(tx, kurumId);
            const [u] = await tx
              .select()
              .from(uyelikler)
              .where(and(eq(uyelikler.id, uyelikId), eq(uyelikler.kurum_id, kurumId)))
              .for('update');
            if (!u) throw uyelikBulunamadi();
            if (u.durum === yeni) return uyelikYaniti(tx, uyelikId);
            if (u.durum === 'davetli') {
              throw new AppError(
                409,
                errorCodes.conflict,
                'Davetli üyelik bu yolla değiştirilemez.',
              );
            }
            if (u.durum === 'aktif' && YONETIM_ROLLERI.includes(u.rol)) {
              await sonYoneticiKorumasi(tx, kurumId, uyelikId);
            }
            await tx
              .update(uyelikler)
              .set(
                yeni === 'ayrildi'
                  ? { durum: yeni, ayrildi_at: new Date() }
                  : yeni === 'aktif'
                    ? { durum: yeni, ayrildi_at: null }
                    : { durum: yeni },
              )
              .where(eq(uyelikler.id, uyelikId));
            await olayYaz(tx, hesapUyelikDegistiV1, baglam, {
              uyelik_id: uyelikId,
              kullanici_id: u.kullanici_id,
              rol: u.rol as Rol,
              durum: yeni,
              sube_id: u.sube_id,
              kademe_id: u.kademe_id,
            });
            return uyelikYaniti(tx, uyelikId);
          }),
        { neden },
      );
    },
  );

  app.put(
    '/kurumlar/:kurum_id',
    {
      config: { platformEylem: 'platform.kurum_guncelle', platformRolu: YONETICI },
      schema: {
        tags: tag,
        summary: 'Kurum adı ve saat dilimini düzenle',
        description:
          'Durum değişikliği `askiya-al` / `ac` uçlarıyla yapılır. `hesap.kurum.degisti.v1` yayımlanır.',
        params: PlatformUyelikParamSema.pick({ kurum_id: true }),
        body: PlatformKurumGuncelleGirdiSema,
        response: { 200: PlatformKurumGuncelleYanitSema },
      },
    },
    async (request) => {
      const { kurum_id: kurumId } = request.params;
      const { ad, saat_dilimi: saatDilimi, neden } = request.body;
      if (saatDilimi !== undefined) {
        try {
          new Intl.DateTimeFormat('tr-TR', { timeZone: saatDilimi });
        } catch {
          throw new AppError(400, errorCodes.validation, 'Geçersiz saat dilimi.');
        }
      }
      denetimAlanlari(request, {
        kurumId,
        hedefTuru: 'kurum',
        hedefId: kurumId,
        ayrinti: { ad_degisti: ad !== undefined, saat_dilimi_degisti: saatDilimi !== undefined },
      });
      const baglam: OlayBaglami = {
        kurumId,
        actor: { tur: 'kullanici', id: request.platform?.kullaniciId ?? '' },
        correlationId: request.correlationId,
      };
      return platformIslem(
        request,
        (b) =>
          platformKurumIslemiSistem(sistemDbAl(kimlik), b, async (tx) => {
            await kurumuKilitle(tx, kurumId);
            const [k] = await tx
              .update(kurumlar)
              .set({
                ...(ad !== undefined ? { ad } : {}),
                ...(saatDilimi !== undefined ? { saat_dilimi: saatDilimi } : {}),
                surum: sql`${kurumlar.surum} + 1`,
              })
              .where(eq(kurumlar.id, kurumId))
              .returning();
            if (!k) throw new AppError(404, errorCodes.notFound, 'Kurum bulunamadı.');
            await olayYaz(tx, hesapKurumDegistiV1, baglam, {
              kurum_id: k.id,
              ad: k.ad,
              tur: k.tur as 'bireysel' | 'ekip' | 'kurum',
              saat_dilimi: k.saat_dilimi,
              durum: k.durum as 'aktif' | 'askida' | 'kapali',
            });
            return { id: k.id, ad: k.ad, saat_dilimi: k.saat_dilimi };
          }),
        { neden },
      );
    },
  );

  return Promise.resolve();
};
