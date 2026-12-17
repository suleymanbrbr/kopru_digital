import {
  OgrenciProfilGuncelleSema,
  OgrenciProfilSema,
  errorCodes,
  hesapGrupUyesiDegistiV1,
  hesapUyelikDegistiV1,
  izinVarMi,
  type Rol,
} from '@kopru/contracts';
import { AppError, withTenant, type ServicePlugin, type Tx } from '@kopru/service-kit';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import { z } from 'zod';

import {
  grupUyeleri,
  kademeler,
  kullanicilar,
  ogrenciProfilleri,
  uyelikler,
} from '../../db/schema.js';
import { grupUyesiOlayVerisi } from './grup-deposu.js';
import { uyeKapsamKosullari } from './kapsam.js';
import type { YetkiBaglami } from './kimlik.js';
import { olayYaz, type OlayBaglami } from './olaylar.js';
import { telefonuMaskele } from './platform/maskele.js';
import { requirePermission } from './yetki.js';

const parametre = z.object({ kurum_id: z.uuid(), uyelik_id: z.uuid() });

function yetkiAl(request: { yetki: YetkiBaglami | null }): YetkiBaglami {
  if (!request.yetki) throw new AppError(403, errorCodes.izinYok, 'Bu işlem için yetkiniz yok.');
  return request.yetki;
}

const kiraci = (y: YetkiBaglami) => ({
  kurumId: y.kurumId,
  kullaniciId: y.kullaniciId,
  roller: [y.rol],
});
const baglam = (y: YetkiBaglami, correlationId: string): OlayBaglami => ({
  kurumId: y.kurumId,
  actor: { tur: 'kullanici', id: y.kullaniciId },
  correlationId,
});
const ogrenciYok = () => new AppError(404, errorCodes.notFound, 'Öğrenci bulunamadı.');

/** Kapsamdaki ogrenci uyeligi (kapsam disi ya da ogrenci olmayan = 404). Satiri kilitler. */
async function ogrenciBul(tx: Tx, y: YetkiBaglami, uyelikId: string, kilit = true) {
  const sorgu = tx
    .select()
    .from(uyelikler)
    .where(
      and(
        eq(uyelikler.id, uyelikId),
        eq(uyelikler.kurum_id, y.kurumId),
        eq(uyelikler.rol, 'ogrenci'),
        ...uyeKapsamKosullari(tx, y),
      ),
    );
  const [satir] = kilit ? await sorgu.for('update') : await sorgu;
  if (!satir) throw ogrenciYok();
  return satir;
}

async function profilYaniti(tx: Tx, y: YetkiBaglami, uyelikId: string) {
  const [s] = await tx
    .select({
      u: uyelikler,
      ad: sql<string | null>`coalesce(${uyelikler.gorunen_ad}, ${kullanicilar.gorunen_ad})`,
      telefon: kullanicilar.telefon_e164,
      kademe_ad: kademeler.ad,
      hedef_sinav: ogrenciProfilleri.hedef_sinav,
      notlar: ogrenciProfilleri.notlar,
      yas_alti_18: ogrenciProfilleri.yas_alti_18,
    })
    .from(uyelikler)
    .innerJoin(kullanicilar, eq(kullanicilar.id, uyelikler.kullanici_id))
    .leftJoin(
      kademeler,
      and(eq(kademeler.kurum_id, uyelikler.kurum_id), eq(kademeler.id, uyelikler.kademe_id)),
    )
    .leftJoin(
      ogrenciProfilleri,
      and(
        eq(ogrenciProfilleri.kurum_id, uyelikler.kurum_id),
        eq(ogrenciProfilleri.uyelik_id, uyelikler.id),
      ),
    )
    .where(and(eq(uyelikler.id, uyelikId), eq(uyelikler.kurum_id, y.kurumId)));
  if (!s) throw ogrenciYok();
  const yanit: z.infer<typeof OgrenciProfilSema> = {
    uyelik_id: s.u.id,
    gorunen_ad: s.ad,
    durum: s.u.durum as z.infer<typeof OgrenciProfilSema>['durum'],
    kademe_id: s.u.kademe_id,
    kademe_ad: s.kademe_ad,
    hedef_sinav: (s.hedef_sinav ?? null) as z.infer<typeof OgrenciProfilSema>['hedef_sinav'],
    notlar: s.notlar ?? null,
    yas_alti_18: s.yas_alti_18 ?? false,
    telefon_maskeli: telefonuMaskele(s.telefon),
    katildi_at: s.u.katildi_at?.toISOString() ?? null,
    ayrildi_at: s.u.ayrildi_at?.toISOString() ?? null,
    yapi_duzenlenebilir: izinVarMi(y.rol, 'uyelik.yaz'),
  };
  return yanit;
}

async function uyelikOlayi(tx: Tx, b: OlayBaglami, u: typeof uyelikler.$inferSelect) {
  await olayYaz(tx, hesapUyelikDegistiV1, b, {
    uyelik_id: u.id,
    kullanici_id: u.kullanici_id,
    rol: u.rol as Rol,
    durum: u.durum as 'davetli' | 'aktif' | 'askida' | 'ayrildi',
    sube_id: u.sube_id,
    kademe_id: u.kademe_id,
  });
}

/**
 * Ogrenci profili ve yasam dongusu (`/v1/hesap/kurumlar/:kurum_id/ogrenciler/:uyelik_id/*`): profil
 * okuma/yazma (hedef sinav, notlar, 18 yas alti), elle kademe degistirme, arsivleme ve arsivden cikarma.
 * Arsiv = uyelik `ayrildi`; silme yoktur, kayit ve gecmis korunur.
 */
export const ogrenciYollari: ServicePlugin = (app) => {
  const { db } = app.kimlik;

  app.get(
    '/kurumlar/:kurum_id/ogrenciler/:uyelik_id/profil',
    {
      preHandler: requirePermission('ogrenci.profil.oku', { scope: 'grup' }),
      schema: {
        tags: ['hesap'],
        summary:
          'Ogrenci profili (yalniz personel): hedef sinav, ogretmen notlari, 18 yas alti bayragi, kademe ve maskeli telefon. Kapsam disi ogrenci 404.',
        params: parametre,
        response: { 200: OgrenciProfilSema },
      },
    },
    async (request) => {
      const y = yetkiAl(request);
      return withTenant(db, kiraci(y), async (tx) => {
        await ogrenciBul(tx, y, request.params.uyelik_id, false);
        return profilYaniti(tx, y, request.params.uyelik_id);
      });
    },
  );

  app.patch(
    '/kurumlar/:kurum_id/ogrenciler/:uyelik_id/profil',
    {
      preHandler: requirePermission('ogrenci.profil.yaz', { scope: 'grup' }),
      schema: {
        tags: ['hesap'],
        summary:
          'Ogrenci profilini guncelle. `kademe_id` (elle sinif/kademe degistirme) ayrica `uyelik.yaz` izni ister.',
        params: parametre,
        body: OgrenciProfilGuncelleSema,
        response: { 200: OgrenciProfilSema },
      },
    },
    async (request) => {
      const y = yetkiAl(request);
      const b = request.body;
      if (b.kademe_id !== undefined && !izinVarMi(y.rol, 'uyelik.yaz')) {
        throw new AppError(403, errorCodes.izinYok, 'Kademeyi yalnız yönetim değiştirebilir.');
      }
      return withTenant(db, kiraci(y), async (tx) => {
        const u = await ogrenciBul(tx, y, request.params.uyelik_id);
        if (u.durum === 'ayrildi') {
          throw new AppError(409, errorCodes.conflict, 'Arşivlenmiş öğrenci düzenlenemez.');
        }
        if (b.kademe_id !== undefined) {
          if (b.kademe_id !== null) {
            const [k] = await tx
              .select({ id: kademeler.id, arsivlendi_at: kademeler.arsivlendi_at })
              .from(kademeler)
              .where(and(eq(kademeler.id, b.kademe_id), eq(kademeler.kurum_id, y.kurumId)));
            if (!k) throw new AppError(404, errorCodes.notFound, 'Kademe bulunamadı.');
            if (k.arsivlendi_at) throw new AppError(409, errorCodes.conflict, 'Kademe arşivde.');
          }
          if (b.kademe_id !== u.kademe_id) {
            const [yeni] = await tx
              .update(uyelikler)
              .set({ kademe_id: b.kademe_id })
              .where(eq(uyelikler.id, u.id))
              .returning();
            if (yeni) await uyelikOlayi(tx, baglam(y, request.correlationId), yeni);
          }
        }
        const alanlar = {
          ...(b.hedef_sinav !== undefined && { hedef_sinav: b.hedef_sinav }),
          ...(b.notlar !== undefined && { notlar: b.notlar === '' ? null : b.notlar }),
          ...(b.yas_alti_18 !== undefined && { yas_alti_18: b.yas_alti_18 }),
        };
        if (Object.keys(alanlar).length > 0) {
          await tx
            .insert(ogrenciProfilleri)
            .values({
              id: uuidv7(),
              kurum_id: y.kurumId,
              created_by: y.kullaniciId,
              uyelik_id: u.id,
              ...alanlar,
            })
            .onConflictDoUpdate({
              target: [ogrenciProfilleri.kurum_id, ogrenciProfilleri.uyelik_id],
              set: alanlar,
            });
        }
        return profilYaniti(tx, y, u.id);
      });
    },
  );

  app.post(
    '/kurumlar/:kurum_id/ogrenciler/:uyelik_id/arsivle',
    {
      preHandler: requirePermission('uyelik.yaz', { scope: 'sube' }),
      schema: {
        tags: ['hesap'],
        summary:
          'Ogrenciyi arsivle (uyelik `ayrildi`): etkin grup uyelikleri biter, gecmis ve finans kayitlari korunur. Tekrari etkisizdir.',
        params: parametre,
        response: { 200: OgrenciProfilSema },
      },
    },
    async (request) => {
      const y = yetkiAl(request);
      const b = baglam(y, request.correlationId);
      return withTenant(db, kiraci(y), async (tx) => {
        const u = await ogrenciBul(tx, y, request.params.uyelik_id);
        if (u.durum === 'davetli') {
          throw new AppError(409, errorCodes.conflict, 'Davetli üyelik arşivlenemez.');
        }
        if (u.durum !== 'ayrildi') {
          const [yeni] = await tx
            .update(uyelikler)
            .set({ durum: 'ayrildi', ayrildi_at: new Date() })
            .where(eq(uyelikler.id, u.id))
            .returning();
          const bitenler = await tx
            .update(grupUyeleri)
            .set({ bitis_tarihi: sql`current_date` })
            .where(and(eq(grupUyeleri.ogrenci_id, u.id), isNull(grupUyeleri.bitis_tarihi)))
            .returning();
          for (const satir of bitenler) {
            await olayYaz(tx, hesapGrupUyesiDegistiV1, b, grupUyesiOlayVerisi(satir));
          }
          if (yeni) await uyelikOlayi(tx, b, yeni);
        }
        return profilYaniti(tx, y, u.id);
      });
    },
  );

  app.post(
    '/kurumlar/:kurum_id/ogrenciler/:uyelik_id/arsivden-cikar',
    {
      preHandler: requirePermission('uyelik.yaz', { scope: 'sube' }),
      schema: {
        tags: ['hesap'],
        summary:
          'Arsivlenmis ogrenciyi yeniden etkinlestir (gruplara yeniden eklenmesi gerekir). Tekrari etkisizdir.',
        params: parametre,
        response: { 200: OgrenciProfilSema },
      },
    },
    async (request) => {
      const y = yetkiAl(request);
      return withTenant(db, kiraci(y), async (tx) => {
        const u = await ogrenciBul(tx, y, request.params.uyelik_id);
        if (u.durum === 'ayrildi') {
          const [yeni] = await tx
            .update(uyelikler)
            .set({ durum: 'aktif', ayrildi_at: null })
            .where(eq(uyelikler.id, u.id))
            .returning();
          if (yeni) await uyelikOlayi(tx, baglam(y, request.correlationId), yeni);
        } else if (u.durum !== 'aktif') {
          throw new AppError(409, errorCodes.conflict, 'Yalnız arşivdeki öğrenci geri alınabilir.');
        }
        return profilYaniti(tx, y, u.id);
      });
    },
  );
  return Promise.resolve();
};
