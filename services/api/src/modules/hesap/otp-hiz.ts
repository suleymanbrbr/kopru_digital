import { errorCodes } from '@kopru/contracts';
import { AppError, type Database } from '@kopru/service-kit';
import { and, eq, gt, sql, type SQL } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';

import { otpIstekleri } from '../../db/schema.js';

const ADRES_SAATLIK = 5;
const IP_SAATLIK = 20;
const SAAT_MS = 3_600_000;

/**
 * OTP istek sayaci (ADR 0004): telefon ya da e-posta adresi basina saatte 5, IP basina saatte 20. Telefon ve
 * e-posta kodlari ayni tabloyu ve ayni IP kovasini paylasir (tanimlayici bicimleri carpismaz). Sayac, kod gonderimi
 * denenmeden once yazilir; gonderim basarisiz olsa da hak harcanir (numaralandirma ve kotuye kullanim sinirlari).
 */
export async function otpHizKontrolu(
  db: Pick<Database, 'orm'>,
  hedef: { tur: 'telefon' | 'eposta'; tanimlayici: string },
  ip: string,
): Promise<void> {
  const sinir = new Date(Date.now() - SAAT_MS);
  const { tanimlayici } = hedef;
  await db.orm.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tanimlayici}))`);
    const sayi = async (kosul: SQL | undefined): Promise<number> => {
      const [satir] = await tx
        .select({ n: sql<string>`count(*)` })
        .from(otpIstekleri)
        .where(and(kosul, gt(otpIstekleri.created_at, sinir)));
      return Number(satir?.n ?? 0);
    };
    /** Penceredeki en eski istek dusunce bir hak acilir; istemci bu sureyi gosterebilir. */
    const beklemeSn = async (kosul: SQL | undefined): Promise<number> => {
      const [satir] = await tx
        .select({ en_eski: sql<Date | null>`min(${otpIstekleri.created_at})` })
        .from(otpIstekleri)
        .where(and(kosul, gt(otpIstekleri.created_at, sinir)));
      const enEski = satir?.en_eski ? new Date(satir.en_eski).getTime() : Date.now();
      return Math.max(1, Math.ceil((enEski + SAAT_MS - Date.now()) / 1000));
    };
    const adresKosulu = eq(otpIstekleri.tanimlayici, tanimlayici);
    if ((await sayi(adresKosulu)) >= ADRES_SAATLIK) {
      throw new AppError(
        429,
        errorCodes.rateLimited,
        hedef.tur === 'telefon'
          ? 'Bu numara için çok fazla kod istendi. Bir saat sonra tekrar deneyin.'
          : 'Bu adres için çok fazla kod istendi. Bir saat sonra tekrar deneyin.',
        { retry_after_sn: await beklemeSn(adresKosulu) },
      );
    }
    const ipKosulu = sql`${otpIstekleri.ip} = ${ip}::inet`;
    if ((await sayi(ipKosulu)) >= IP_SAATLIK) {
      throw new AppError(
        429,
        errorCodes.rateLimited,
        'Çok fazla kod istediniz. Bir saat sonra tekrar deneyin.',
        { retry_after_sn: await beklemeSn(ipKosulu) },
      );
    }
    await tx.insert(otpIstekleri).values({ id: uuidv7(), tanimlayici, ip });
  });
}
