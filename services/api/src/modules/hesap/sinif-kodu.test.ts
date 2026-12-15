import { randomUUID } from 'node:crypto';

import { createDb, type Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dbYok, testDb } from '../../test/yardimcilar.js';
import { BasarisizDenemeSiniri, katilimKoduNormallestir, katilimKoduUret } from './sinif-kodu.js';

describe('katilimKoduUret / katilimKoduNormallestir', () => {
  it('8 karakter, CHECK alfabesi; 0 1 I L O hic uretilmez', () => {
    for (let i = 0; i < 500; i++) expect(katilimKoduUret()).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
  });

  it('bosluk/tire/kucuk harfi temizler, gecersiz karakterde null doner', () => {
    expect(katilimKoduNormallestir(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(katilimKoduNormallestir('ABCDEFG0')).toBeNull();
    expect(katilimKoduNormallestir('ABCDEFGI')).toBeNull();
    expect(katilimKoduNormallestir('ABC')).toBeNull();
  });
});

describe.skipIf(dbYok())('BasarisizDenemeSiniri (veritabani, kopyalar arasi paylasimli)', () => {
  const urls = testDb();
  const SIR = 'test-sir-0123456789abcdef0123456789abcdef';
  // Iki ayri havuz + iki ayri sinif ornegi = iki ayri api "kopyasi" (ayni veritabani).
  let dbA: Database;
  let dbB: Database;
  const sonek = randomUUID().slice(0, 8);
  const anahtar = (ad: string) => `${ad}:${sonek}`;

  beforeAll(() => {
    if (!urls) return;
    dbA = createDb({ url: urls.appUrl, max: 2 });
    dbB = createDb({ url: urls.appUrl, max: 2 });
  });
  afterAll(async () => {
    await dbA.close();
    await dbB.close();
  });

  const tekrarDeneSn = async (islem: Promise<void>): Promise<number | undefined> => {
    try {
      await islem;
    } catch (err) {
      return (err as { details?: { tekrar_dene_sn?: number } }).details?.tekrar_dene_sn;
    }
    return undefined;
  };

  it('5. basarisiz denemede 15 dk bloklar, sure dolunca acar', async () => {
    let an = new Date('2030-01-01T00:00:00Z').getTime();
    const sinir = new BasarisizDenemeSiniri(dbA, SIR, 5, 15 * 60_000, () => new Date(an));
    const ip1 = anahtar('ip1');
    for (let i = 0; i < 4; i++) {
      await sinir.basarisiz(ip1);
      await expect(sinir.denetle(ip1)).resolves.toBeUndefined();
    }
    await sinir.basarisiz(ip1);
    await expect(sinir.denetle(ip1)).rejects.toThrow(/geçersiz kod/);
    await expect(sinir.denetle(anahtar('ip2'))).resolves.toBeUndefined();
    an += 14 * 60_000;
    // Kalan sure ~1 dk (hata govdesinde tekrar_dene_sn).
    expect(await tekrarDeneSn(sinir.denetle(ip1))).toBe(60);
    an += 61_000;
    await expect(sinir.denetle(ip1)).resolves.toBeUndefined();
  });

  it('pencere dolunca sayac sifirlanir', async () => {
    let an = new Date('2030-01-01T00:00:00Z').getTime();
    const sinir = new BasarisizDenemeSiniri(dbA, SIR, 3, 1000, () => new Date(an));
    const a = anahtar('pencere');
    await sinir.basarisiz(a);
    await sinir.basarisiz(a);
    an += 2000;
    await sinir.basarisiz(a);
    await expect(sinir.denetle(a)).resolves.toBeUndefined();
  });

  it('birden cok anahtar: biri engelliyse digeri temiz olsa da 429', async () => {
    const sinir = new BasarisizDenemeSiniri(dbA, SIR, 2);
    const ip = anahtar('coklu-ip');
    const kullanici = anahtar('coklu-kullanici');
    await sinir.basarisiz(kullanici);
    await sinir.basarisiz(kullanici);
    await expect(sinir.denetle(ip, kullanici)).rejects.toMatchObject({ statusCode: 429 });
    await expect(sinir.denetle(ip)).resolves.toBeUndefined();
  });

  it('iki kopya ayni sayaci paylasir: 3 + 2 basarisiz deneme toplamda engeller', async () => {
    const kopyaA = new BasarisizDenemeSiniri(dbA, SIR);
    const kopyaB = new BasarisizDenemeSiniri(dbB, SIR);
    const a = anahtar('kopya');
    for (let i = 0; i < 3; i++) await kopyaA.basarisiz(a);
    await expect(kopyaB.denetle(a)).resolves.toBeUndefined();
    for (let i = 0; i < 2; i++) await kopyaB.basarisiz(a);
    // Hangi kopyadan sorulursa sorulsun 5. denemeden sonra engel var.
    await expect(kopyaA.denetle(a)).rejects.toMatchObject({ statusCode: 429 });
    await expect(kopyaB.denetle(a)).rejects.toMatchObject({ statusCode: 429 });
  });

  it('eszamanli artirim kayip vermez (iki kopya, 19 paralel basarisiz, esik 20)', async () => {
    const kopyaA = new BasarisizDenemeSiniri(dbA, SIR, 20);
    const kopyaB = new BasarisizDenemeSiniri(dbB, SIR, 20);
    const a = anahtar('paralel');
    await Promise.all(
      Array.from({ length: 19 }, (_, i) => (i % 2 === 0 ? kopyaA : kopyaB).basarisiz(a)),
    );
    // Kayip artirim olsaydi sayi 19'un altinda kalir ve 20. deneme engeli kurmazdi.
    await expect(kopyaA.denetle(a)).resolves.toBeUndefined();
    await kopyaB.basarisiz(a);
    await expect(kopyaA.denetle(a)).rejects.toMatchObject({ statusCode: 429 });
  });

  it('anahtar duz saklanmaz (yalniz HMAC ozeti)', async () => {
    const sinir = new BasarisizDenemeSiniri(dbA, SIR);
    const a = `ip:203.0.113.${String(Math.floor(Math.random() * 200))}-${sonek}`;
    await sinir.basarisiz(a);
    const [satir] = await dbA.orm.execute<{ n: number }>(
      sql`select count(*)::int as n from hesap.sinif_kodu_denemeleri where anahtar_ozeti like '%203.0.113.%'`,
    );
    expect(satir?.n).toBe(0);
  });
});
