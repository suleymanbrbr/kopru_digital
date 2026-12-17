import { createDb, withTenant, type Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { dbYok, hataMetni, rastgeleTelefon, testDb } from './test/yardimcilar.js';

/** `hesap.ogrenci_profilleri` icin kiraci izolasyonu (`api_app`, NOBYPASSRLS) ve kisitlar. */
describe.skipIf(dbYok())('hesap.ogrenci_profilleri: RLS izolasyonu ve kisitlar', () => {
  const urls = testDb();
  const kurumA = uuidv7();
  const kurumB = uuidv7();
  const kullaniciA = uuidv7();
  const kullaniciB = uuidv7();
  const ogrenciA = uuidv7();
  const ogrenciB = uuidv7();
  const ogretmenA = uuidv7();
  let sistem: postgres.Sql;
  let app: Database;

  const ctxA = () => ({ kurumId: kurumA, kullaniciId: kullaniciA });

  beforeAll(async () => {
    if (!urls) return;
    sistem = postgres(urls.sistemUrl, { max: 2, onnotice: () => undefined });
    app = createDb({ url: urls.appUrl, max: 4 });
    for (const id of [kullaniciA, kullaniciB]) {
      await sistem`insert into hesap.kullanicilar (id, telefon_e164) values (${id}, ${rastgeleTelefon()})`;
    }
    for (const [kurum, sahip, ogrenci] of [
      [kurumA, kullaniciA, ogrenciA],
      [kurumB, kullaniciB, ogrenciB],
    ] as const) {
      await sistem`insert into hesap.kurumlar (id, ad, tur, olusturan_kullanici_id) values (${kurum}, 'Kurum', 'kurum', ${sahip})`;
      const kullanici = uuidv7();
      await sistem`insert into hesap.kullanicilar (id, telefon_e164) values (${kullanici}, ${rastgeleTelefon()})`;
      await sistem`insert into hesap.uyelikler (id, kurum_id, kullanici_id, rol) values (${ogrenci}, ${kurum}, ${kullanici}, 'ogrenci')`;
      await sistem`insert into hesap.ogrenci_profilleri (id, kurum_id, uyelik_id, hedef_sinav, notlar, yas_alti_18) values (${uuidv7()}, ${kurum}, ${ogrenci}, 'lgs', 'not', true)`;
    }
    await sistem`insert into hesap.uyelikler (id, kurum_id, kullanici_id, rol) values (${ogretmenA}, ${kurumA}, ${kullaniciA}, 'ogretmen')`;
  });

  afterAll(async () => {
    await app.close();
    await sistem.end();
  });

  it('A baglami yalniz A profilini gorur; B icin hazirlanmis sorgu bos doner', async () => {
    const hepsi = await withTenant(app, ctxA(), (tx) =>
      tx.execute<{ kurum_id: string }>(sql`select kurum_id from hesap.ogrenci_profilleri`),
    );
    expect(hepsi.map((r) => r.kurum_id)).toEqual([kurumA]);
    const crafted = await withTenant(app, ctxA(), (tx) =>
      tx.execute(sql`select * from hesap.ogrenci_profilleri where kurum_id = ${kurumB}`),
    );
    expect(crafted).toHaveLength(0);
  });

  it('baglam yokken hicbir satir gorunmez (fail-closed)', async () => {
    const rows = await app.orm.execute<{ n: number }>(
      sql`select count(*)::int n from hesap.ogrenci_profilleri`,
    );
    expect(rows[0]?.n).toBe(0);
  });

  it('A baglami B profilini guncelleyemez/silemez', async () => {
    const guncel = await withTenant(app, ctxA(), (tx) =>
      tx.execute(
        sql`update hesap.ogrenci_profilleri set notlar = 'x' where kurum_id = ${kurumB} returning id`,
      ),
    );
    expect(guncel).toHaveLength(0);
    const silinen = await withTenant(app, ctxA(), (tx) =>
      tx.execute(sql`delete from hesap.ogrenci_profilleri where kurum_id = ${kurumB} returning id`),
    );
    expect(silinen).toHaveLength(0);
    const [b] = await sistem<{ notlar: string }[]>`
      select notlar from hesap.ogrenci_profilleri where kurum_id = ${kurumB}`;
    expect(b?.notlar).toBe('not');
  });

  it('A baglamindan B kurumuna INSERT reddedilir; B ogrencisi A kurumuna baglanamaz; kisitlar calisir', async () => {
    expect(
      await hataMetni(
        withTenant(app, ctxA(), (tx) =>
          tx.execute(sql`
            insert into hesap.ogrenci_profilleri (id, kurum_id, uyelik_id) values (${uuidv7()}, ${kurumB}, ${ogrenciB})`),
        ),
      ),
    ).toMatch(/row-level security|uyelik_rolu_uygun_degil/);
    // Bilesik FK: A kurumu adina B'nin ogrencisine profil acilamaz.
    expect(
      await hataMetni(
        withTenant(app, ctxA(), (tx) =>
          tx.execute(sql`
            insert into hesap.ogrenci_profilleri (id, kurum_id, uyelik_id) values (${uuidv7()}, ${kurumA}, ${ogrenciB})`),
        ),
      ),
    ).toMatch(/violates|uyelik_rolu_uygun_degil/);
    // Yalniz ogrenci uyeligine profil acilir.
    expect(
      await hataMetni(
        withTenant(app, ctxA(), (tx) =>
          tx.execute(sql`
            insert into hesap.ogrenci_profilleri (id, kurum_id, uyelik_id) values (${uuidv7()}, ${kurumA}, ${ogretmenA})`),
        ),
      ),
    ).toBeTruthy();
    // Ogrenci basina tek profil, gecerli hedef sinav.
    expect(
      await hataMetni(
        withTenant(app, ctxA(), (tx) =>
          tx.execute(sql`
            insert into hesap.ogrenci_profilleri (id, kurum_id, uyelik_id) values (${uuidv7()}, ${kurumA}, ${ogrenciA})`),
        ),
      ),
    ).toMatch(/uniq|duplicate/);
    expect(
      await hataMetni(
        withTenant(app, ctxA(), (tx) =>
          tx.execute(
            sql`update hesap.ogrenci_profilleri set hedef_sinav = 'yok' where uyelik_id = ${ogrenciA}`,
          ),
        ),
      ),
    ).toMatch(/hedef_sinav_chk/);
  });
});
