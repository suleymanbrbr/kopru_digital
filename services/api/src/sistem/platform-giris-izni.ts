import type { Database } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { isoZaman } from './platform-ortak.js';
import { withSistem, type SistemBaglami } from './with-sistem.js';

export interface GirisIzniSatiri extends Record<string, unknown> {
  id: string;
  telefon_e164: string;
  not: string | null;
  created_at: string;
}

const SUTUNLAR = sql`id, telefon_e164, "not", ${isoZaman('created_at')} as created_at`;

export async function girisIzinleriniListele(
  sistemDb: Database | null,
  baglam: SistemBaglami,
): Promise<GirisIzniSatiri[]> {
  return withSistem(sistemDb, baglam, async (tx) => {
    const rows = await tx.execute<GirisIzniSatiri>(
      sql`select ${SUTUNLAR} from hesap.giris_izinleri order by created_at desc, id desc limit 500`,
    );
    return [...rows];
  });
}

/** Numara zaten listedeyse `null` (cakisma). Denetim kaydi (telefonsuz) ayni islemde yazilir. */
export async function girisIzniEkle(
  sistemDb: Database | null,
  baglam: SistemBaglami & { aktorKullaniciId: string },
  girdi: { telefonE164: string; not: string | null },
): Promise<GirisIzniSatiri | null> {
  const id = uuidv7();
  return withSistem(sistemDb, { ...baglam, hedefTuru: 'giris_izni', hedefId: id }, async (tx) => {
    const rows = await tx.execute<GirisIzniSatiri>(sql`
      insert into hesap.giris_izinleri (id, telefon_e164, "not", ekleyen_kullanici_id)
      values (${id}::uuid, ${girdi.telefonE164}, ${girdi.not}, ${baglam.aktorKullaniciId}::uuid)
      on conflict (telefon_e164) do nothing
      returning ${SUTUNLAR}`);
    return rows[0] ?? null;
  });
}

/** Silindiyse `true`; kayit yoksa `false`. */
export async function girisIzniSil(
  sistemDb: Database | null,
  baglam: SistemBaglami,
  id: string,
): Promise<boolean> {
  return withSistem(sistemDb, { ...baglam, hedefTuru: 'giris_izni', hedefId: id }, async (tx) => {
    const rows = await tx.execute<{ id: string }>(
      sql`delete from hesap.giris_izinleri where id = ${id}::uuid returning id`,
    );
    return rows.length > 0;
  });
}
