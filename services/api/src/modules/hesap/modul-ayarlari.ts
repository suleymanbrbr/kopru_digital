import { MODUL_KODLARI, type ModulKodu } from '@kopru/contracts';
import type { Tx } from '@kopru/service-kit';
import { sql, type SQL } from 'drizzle-orm';

export interface ModulBaglami {
  kademeId?: string | null;
  grupId?: string | null;
}

/**
 * Modul bu baglam icin acik mi? Oncelik kurum > kademe > grup; alt duzey yalnizca daraltir
 * (ADR 0004). Cozumleme `hesap.modul_acik_mi` SQL fonksiyonundadir ve kiraci baglami (RLS)
 * icindeki bir islemde cagrilmalidir. Kademe verilmezse grubun kademesi kullanilir.
 */
export async function modulAcikMi(
  tx: Tx,
  kurumId: string,
  modul: ModulKodu,
  baglam: ModulBaglami = {},
): Promise<boolean> {
  const rows = await tx.execute<{ acik: boolean }>(
    sql`select hesap.modul_acik_mi(${kurumId}::uuid, ${modul}, ${baglam.kademeId ?? null}::uuid, ${baglam.grupId ?? null}::uuid) as acik`,
  );
  return rows[0]?.acik ?? true;
}

/**
 * Tum modullerin durumu tek sorguda; her modul icin `hesap.modul_acik_mi` ile ayni cozumleme
 * (tekil uc ile ayni sonuc).
 */
export async function modulDurumlari(
  tx: Tx,
  kurumId: string,
  baglam: ModulBaglami = {},
): Promise<Record<ModulKodu, boolean>> {
  const kodlar = sql.join(
    MODUL_KODLARI.map((k) => sql`(${k})`),
    sql`, `,
  );
  const rows = await tx.execute<{ kod: ModulKodu; acik: boolean }>(
    sql`select m.kod, hesap.modul_acik_mi(${kurumId}::uuid, m.kod, ${baglam.kademeId ?? null}::uuid, ${baglam.grupId ?? null}::uuid) as acik
        from (values ${kodlar}) as m(kod)`,
  );
  const sonuc = Object.fromEntries(MODUL_KODLARI.map((k) => [k, true])) as Record<
    ModulKodu,
    boolean
  >;
  for (const r of rows) sonuc[r.kod] = r.acik;
  return sonuc;
}

/**
 * Modul grup duzeyinde (kademe ve kurum duzeyi dahil, ADR 0004) kapali olan gruplar. `grupIdleri`
 * verilmezse kurumun tum gruplari (arsivlenmisler dahil) taranir. Tum gruplar tek sorguda, grup basina
 * `hesap.modul_acik_mi` ile cozulur (tekil `modulAcikMi` ile ayni sonuc; grup basina ayri sorgu, 50 gruplu
 * kurumda raporu yuzlerce gidis-donuse boguyordu). Rapor ve gosterge uclari kapali grubun verisini disarida
 * birakmak icin kullanir.
 */
export async function kapaliGruplariBul(
  tx: Tx,
  kurumId: string,
  modul: ModulKodu,
  grupIdleri?: readonly string[],
): Promise<Set<string>> {
  if (grupIdleri) return kapaliBaglamlar(tx, kurumId, modul, 'grup', grupIdleri);
  const rows = await tx.execute<{ id: string }>(
    sql`select g.id from hesap.gruplar g
        where g.kurum_id = ${kurumId}::uuid
          and hesap.modul_acik_mi(${kurumId}::uuid, ${modul}, null, g.id) is false`,
  );
  return new Set(rows.map((r) => r.id));
}

/** Modulun kademe duzeyinde (kurum duzeyi dahil) kapali oldugu kademeler; tek sorgu. */
export function kapaliKademeleriBul(
  tx: Tx,
  kurumId: string,
  modul: ModulKodu,
  kademeIdleri: readonly string[],
): Promise<Set<string>> {
  return kapaliBaglamlar(tx, kurumId, modul, 'kademe', kademeIdleri);
}

async function kapaliBaglamlar(
  tx: Tx,
  kurumId: string,
  modul: ModulKodu,
  tur: 'kademe' | 'grup',
  idler: readonly string[],
): Promise<Set<string>> {
  const tekil = [...new Set(idler)];
  if (tekil.length === 0) return new Set();
  const degerler = sql.join(
    tekil.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );
  const kademe = tur === 'kademe' ? sql`b.id` : sql`null::uuid`;
  const grup = tur === 'grup' ? sql`b.id` : sql`null::uuid`;
  const rows = await tx.execute<{ id: string }>(
    sql`select b.id from (values ${degerler}) as b(id)
        where hesap.modul_acik_mi(${kurumId}::uuid, ${modul}, ${kademe}, ${grup}) is false`,
  );
  return new Set(rows.map((r) => r.id));
}

/** `kolon not in (kimlikler)` (uuid); kume bossa her satiri kabul eden kosul. */
export function kimliklerDisindaKosulu(kolon: SQL, kimlikler: ReadonlySet<string>): SQL {
  if (kimlikler.size === 0) return sql`true`;
  return sql`${kolon} not in (${sql.join(
    [...kimlikler].map((g) => sql`${g}::uuid`),
    sql`, `,
  )})`;
}
