import { ROZET_VITRIN_ENFAZLA } from '@kopru/contracts';
import { AppError, type Tx } from '@kopru/service-kit';
import { sql } from 'drizzle-orm';

import { modulKontrol, zamanBilgisi, type Kimlik } from './odak-ortak.js';
import { ogrenciKilitle } from './ortak.js';

/** Ogrencinin vitrinindeki rozet kodlari, vitrin sirasiyla. */
export async function vitrinOku(tx: Tx, kurumId: string, ogrenciId: string): Promise<string[]> {
  const satirlar = await tx.execute<{ rozet_kodu: string }>(sql`
    select rozet_kodu from motivasyon.rozet_vitrini
     where kurum_id = ${kurumId} and ogrenci_id = ${ogrenciId} order by sira`);
  return satirlar.map((s) => s.rozet_kodu);
}

/**
 * Vitrinin tamamini degistirir (ogrenci, kendi vitrini). En cok 3 rozet; yalniz kazanilmis rozet secilebilir
 * (422 `rozet_kazanilmamis`; veritabaninda bilesik FK de zorlar). Ogrenci satirina kilit alinir: eszamanli iki
 * yazma sira catismasi yerine sirayla uygulanir. Idempotent (ayni liste ayni sonucu verir).
 */
export async function vitrinYaz(
  tx: Tx,
  k: Kimlik,
  kodlar: readonly string[],
  an: Date,
): Promise<string[]> {
  const z = await zamanBilgisi(tx, k.kurumId, an);
  await modulKontrol(tx, k.kurumId, k.uyelikId, z.gun);
  if (kodlar.length > ROZET_VITRIN_ENFAZLA || new Set(kodlar).size !== kodlar.length) {
    throw new AppError(422, 'vitrin_gecersiz', 'Vitrinde en çok 3 farklı rozet olabilir.');
  }
  await ogrenciKilitle(tx, k.uyelikId);
  if (kodlar.length > 0) {
    const kazanilan = await tx.execute<{ rozet_kodu: string }>(sql`
      select rozet_kodu from motivasyon.ogrenci_rozetleri
       where kurum_id = ${k.kurumId} and ogrenci_id = ${k.uyelikId}
         and rozet_kodu in (${sql.join(
           kodlar.map((c) => sql`${c}`),
           sql`, `,
         )})`);
    if (kazanilan.length !== kodlar.length) {
      throw new AppError(
        422,
        'rozet_kazanilmamis',
        'Vitrine yalnızca kazandığın rozetleri koyabilirsin.',
      );
    }
  }
  await tx.execute(sql`
    delete from motivasyon.rozet_vitrini where kurum_id = ${k.kurumId} and ogrenci_id = ${k.uyelikId}`);
  for (const [i, kod] of kodlar.entries()) {
    await tx.execute(sql`
      insert into motivasyon.rozet_vitrini (ogrenci_id, sira, kurum_id, rozet_kodu)
      values (${k.uyelikId}, ${i + 1}, ${k.kurumId}, ${kod})`);
  }
  return vitrinOku(tx, k.kurumId, k.uyelikId);
}
