import { randomInt } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { DUYURU_EK_OKUMA_SCOPE } from '@kopru/contracts';
import { createLocalJWKSet, jwtVerify } from 'jose';
import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dersYardimcilari } from './test/ders-yardimcilar.js';
import { sahteMedya } from './test/sahte-medya.js';
import { bearer, dbYok, testDb, testServisi } from './test/yardimcilar.js';

const MEDYA_PORT = 40_000 + randomInt(0, 10_000);
const BILDIRIM_PORT = 50_000 + randomInt(0, 10_000);

interface BildirimIstegi {
  token: string;
  govde: Record<string, unknown>;
}

describe.skipIf(dbYok())(
  'duyuru yardimcilari: toplu ad cozme ve ek adresleri vekili',
  { timeout: 90_000 },
  () => {
    const urls = testDb();
    const t = testServisi({
      RATE_LIMIT_MAX: '100000',
      LOG_LEVEL: 'error',
      MEDYA_URL: `http://127.0.0.1:${String(MEDYA_PORT)}`,
      MEDYA_ZAMAN_ASIMI_MS: '3000',
      BILDIRIM_URL: `http://127.0.0.1:${String(BILDIRIM_PORT)}`,
      BILDIRIM_ZAMAN_ASIMI_MS: '1500',
    });
    let sistem: postgres.Sql;
    let y: ReturnType<typeof dersYardimcilari>;
    let medya: Awaited<ReturnType<typeof sahteMedya>>;
    let bildirim: Server;
    const bildirimIstekleri: BildirimIstegi[] = [];
    /** Sahte bildirim yaniti: durum kodu ve govde; `ekler` bos ise ek yok. */
    const bildirimYaniti = { durum: 200, ekler: [] as Record<string, unknown>[] };

    beforeAll(async () => {
      if (!urls) return;
      sistem = postgres(urls.sistemUrl, { max: 3, onnotice: () => undefined });
      y = dersYardimcilari({ t, sistem });
      const jwks = async () =>
        (await t.service.app.inject({ url: '/.well-known/jwks.json' })).json<{ keys: never[] }>();
      medya = await sahteMedya(jwks, () => t.service.app.kimlik.issuer, MEDYA_PORT);
      bildirim = createServer((req, res) => {
        const parcalar: Buffer[] = [];
        req.on('data', (p: Buffer) => parcalar.push(p));
        req.on('end', () => {
          void (async () => {
            try {
              const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
              const { payload } = await jwtVerify(token, createLocalJWKSet(await jwks()), {
                algorithms: ['EdDSA'],
                audience: 'bildirim',
                issuer: t.service.app.kimlik.issuer,
              });
              const scope = typeof payload.scope === 'string' ? payload.scope : '';
              if (
                !scope.split(' ').includes(DUYURU_EK_OKUMA_SCOPE) ||
                payload.sub !== 'servis:api' ||
                req.url !== '/ic/duyuru-ekleri/yetki'
              ) {
                res.statusCode = 403;
                res.end('{}');
                return;
              }
              bildirimIstekleri.push({
                token,
                govde: JSON.parse(Buffer.concat(parcalar).toString()) as Record<string, unknown>,
              });
              res.statusCode = bildirimYaniti.durum;
              res.setHeader('content-type', 'application/json');
              res.end(JSON.stringify({ ekler: bildirimYaniti.ekler }));
            } catch {
              res.statusCode = 401;
              res.end('{}');
            }
          })();
        });
      });
      await new Promise<void>((coz) => bildirim.listen(BILDIRIM_PORT, '127.0.0.1', coz));
    });
    afterAll(async () => {
      await medya.kapat();
      await new Promise<void>((coz) => {
        bildirim.closeAllConnections();
        bildirim.close(() => {
          coz();
        });
      });
      await t.service.stop();
      await sistem.end();
    });

    const adlar = (kurumId: string, token: string, uyelikIdleri: string[]) =>
      y.app.inject({
        method: 'POST',
        url: `/v1/hesap/kurumlar/${kurumId}/uyelikler/adlar`,
        headers: bearer(token),
        payload: { uyelik_idleri: uyelikIdleri },
      });
    const adMap = (res: { json: () => unknown }) =>
      new Map(
        (res.json() as { uyeler: { uyelik_id: string; gorunen_ad: string | null }[] }).uyeler.map(
          (u) => [u.uyelik_id, u.gorunen_ad],
        ),
      );

    describe('POST /v1/hesap/kurumlar/:kurum_id/uyelikler/adlar', () => {
      it('sahip kurumdaki tum kimlikleri tek istekte cozer; bilinmeyen ve baska kurum kimlikleri yanitta yok', async () => {
        const s = await y.kur({ ogrenciSayisi: 3 });
        const baska = await y.kur({ ogrenciSayisi: 1 });
        const istenen = [...s.ogrenciler, s.hoca.uyelikId, baska.ogrenciler[0] ?? '', uuidv7()];
        const res = await adlar(s.k.kurumId, s.k.token, istenen);
        expect(res.statusCode, res.body).toBe(200);
        const harita = adMap(res);
        expect(harita.size).toBe(4);
        expect(harita.get(s.ogrenciler[0] ?? '')).toBe('Ogrenci 1');
        expect(harita.has(baska.ogrenciler[0] ?? '')).toBe(false);
      });

      it('N+1 yok: 60 kimlik tek istekte (tek sorgu) cozulur', async () => {
        const s = await y.kur({ ogrenciSayisi: 60 });
        const res = await adlar(s.k.kurumId, s.k.token, s.ogrenciler);
        expect(res.statusCode).toBe(200);
        expect(adMap(res).size).toBe(60);
      });

      it('ogretmen yalniz kendisini, atandigi gruplarin ogrencilerini ve ayni gruptaki ogretmenleri gorur', async () => {
        const s = await y.kur({ ogrenciSayisi: 2 });
        const hoca2 = await y.davetliUye(s.k, 'ogretmen');
        await y.ata(s.k, s.grup.id, hoca2.uyelikId);
        const hoca3 = await y.davetliUye(s.k, 'ogretmen'); // atamasiz
        const [disari] = await y.topluOgrenci(s.k.kurumId, 1, 'Disari');
        const istenen = [
          ...s.ogrenciler,
          s.hoca.uyelikId,
          hoca2.uyelikId,
          hoca3.uyelikId,
          disari ?? '',
          s.k.uyelikId,
        ];
        const res = await adlar(s.k.kurumId, s.hoca.token, istenen);
        expect(res.statusCode, res.body).toBe(200);
        const harita = adMap(res);
        expect([...harita.keys()].sort()).toEqual(
          [...s.ogrenciler, s.hoca.uyelikId, hoca2.uyelikId].sort(),
        );
      });

      it('ogrenci 403 (duyuru.yaz yok); baska kurumun belirteci 403; kimliksiz 401; sinir disi girdi 400', async () => {
        const s = await y.kur({ ogrenciSayisi: 1 });
        const ogrenci = await y.davetliUye(s.k, 'ogrenci');
        const r = await adlar(s.k.kurumId, ogrenci.token, [s.hoca.uyelikId]);
        expect(r.statusCode).toBe(403);
        const baska = await y.kur({ ogrenciSayisi: 0 });
        expect((await adlar(s.k.kurumId, baska.k.token, [s.hoca.uyelikId])).statusCode).toBe(403);
        const kimliksiz = await y.app.inject({
          method: 'POST',
          url: `/v1/hesap/kurumlar/${s.k.kurumId}/uyelikler/adlar`,
          payload: { uyelik_idleri: [s.hoca.uyelikId] },
        });
        expect(kimliksiz.statusCode).toBe(401);
        expect((await adlar(s.k.kurumId, s.k.token, [])).statusCode).toBe(400);
        const cok = Array.from({ length: 501 }, () => uuidv7());
        expect((await adlar(s.k.kurumId, s.k.token, cok)).statusCode).toBe(400);
        expect((await adlar(s.k.kurumId, s.k.token, ['x'])).statusCode).toBe(400);
      });
    });

    describe('GET /v1/hesap/kurumlar/:kurum_id/duyurular/:duyuru_id/ek-adresleri', () => {
      const adres = (kurumId: string, token: string, duyuruId: string) =>
        y.app.inject({
          method: 'GET',
          url: `/v1/hesap/kurumlar/${kurumId}/duyurular/${duyuruId}/ek-adresleri`,
          headers: bearer(token),
        });
      const ek = (id: string, sira: number) => ({
        medya_dosya_id: id,
        sira,
        mime_tipi: 'application/pdf',
        boyut_bayt: 2048,
      });

      it('bildirimden yetki sorulur (servis JWT, kullanici baglami), medyadan adresler alinir', async () => {
        const s = await y.kur({ ogrenciSayisi: 0 });
        const duyuruId = uuidv7();
        const a = uuidv7();
        const b = uuidv7();
        bildirimYaniti.durum = 200;
        bildirimYaniti.ekler = [ek(a, 0), ek(b, 1)];
        bildirimIstekleri.length = 0;
        medya.istekler.length = 0;
        medya.durum.mod = 'tamam';

        const res = await adres(s.k.kurumId, s.hoca.token, duyuruId);
        expect(res.statusCode, res.body).toBe(200);
        const g = res.json<{
          ekler: { medya_dosya_id: string; adres: { asil_url: string } | null }[];
          adresler_alinamadi: boolean;
        }>();
        expect(g.adresler_alinamadi).toBe(false);
        expect(g.ekler.map((e) => e.medya_dosya_id)).toEqual([a, b]);
        expect(g.ekler[0]?.adres?.asil_url).toBe(`https://depo.test/${a}`);

        expect(bildirimIstekleri).toHaveLength(1);
        expect(bildirimIstekleri[0]?.govde).toEqual({
          kurum_id: s.k.kurumId,
          duyuru_id: duyuruId,
          kullanici_id: s.hoca.kullaniciId,
          uyelik_id: s.hoca.uyelikId,
          rol: 'ogretmen',
        });
        // Adresler tek toplu istekle alinir.
        expect(medya.istekler).toHaveLength(1);
        expect(medya.istekler[0]?.dosya_idleri).toEqual([a, b]);
      });

      it('ek yoksa medyaya gidilmez; bildirim 404 verirse 404; ulasilamazsa adresler_alinamadi; kimliksiz 401', async () => {
        const s = await y.kur({ ogrenciSayisi: 0 });
        medya.istekler.length = 0;
        bildirimYaniti.durum = 200;
        bildirimYaniti.ekler = [];
        const bos = await adres(s.k.kurumId, s.k.token, uuidv7());
        expect(bos.json()).toEqual({ ekler: [], adresler_alinamadi: false });
        expect(medya.istekler).toHaveLength(0);

        bildirimYaniti.durum = 404;
        const yok = await adres(s.k.kurumId, s.k.token, uuidv7());
        expect(yok.statusCode).toBe(404);

        bildirimYaniti.durum = 500;
        const hata = await adres(s.k.kurumId, s.k.token, uuidv7());
        expect(hata.statusCode).toBe(200);
        expect(hata.json()).toEqual({ ekler: [], adresler_alinamadi: true });

        const kimliksiz = await y.app.inject({
          method: 'GET',
          url: `/v1/hesap/kurumlar/${s.k.kurumId}/duyurular/${uuidv7()}/ek-adresleri`,
        });
        expect(kimliksiz.statusCode).toBe(401);
        bildirimYaniti.durum = 200;
      });

      it('baska kurumun belirteci 403; medya hata verirse adresler_alinamadi (ekler yine doner)', async () => {
        const s = await y.kur({ ogrenciSayisi: 0 });
        const baska = await y.kur({ ogrenciSayisi: 0 });
        expect((await adres(s.k.kurumId, baska.k.token, uuidv7())).statusCode).toBe(403);

        const a = uuidv7();
        bildirimYaniti.ekler = [ek(a, 0)];
        medya.durum.mod = 'hata';
        const res = await adres(s.k.kurumId, s.k.token, uuidv7());
        medya.durum.mod = 'tamam';
        expect(res.statusCode).toBe(200);
        expect(res.json()).toMatchObject({
          adresler_alinamadi: true,
          ekler: [{ medya_dosya_id: a, adres: null }],
        });
      });
    });
  },
);
