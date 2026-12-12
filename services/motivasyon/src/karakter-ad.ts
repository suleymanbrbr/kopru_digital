import { KARAKTER_AD_AZAMI } from '@kopru/contracts';

import {
  KELIME_YASAKLI,
  MASUM_KELIMELER,
  PARCA_YASAKLI,
  SADECE_RAKAMLI_YASAKLI,
} from './karakter-ad-liste.js';

export { YASAKLI_KELIMELER } from './karakter-ad-liste.js';

/**
 * Karakter adi suzgeci. Kurallar:
 *  - kirpilmis ad 1-24 karakter; yalniz harf (Unicode), rakam ve tek bosluk; bosluk basta/sonda olamaz;
 *    ayni sozcukte Latin ile Kiril/Yunan harfi karisik olamaz ("bicim"; gorunumu ayni harflerle atlatma);
 *  - 7 ya da daha cok rakam (telefon, TC kimlik, IBAN benzeri) ya da "1488" yasaklidir (kisisel veri/nefret);
 *  - yasakli liste (`karakter-ad-liste.ts`: kufur, hakaret, cinsellik, nefret, siddet, teror, siyasi figur,
 *    tarihi suclu, iletisim bilgisi): ad su indirgemelerden gecirilip taranir:
 *      Turkce buyuk/kucuk harf (I/i, I/i), aksan ve Turkce harfler (s/c/g/o/u), gorunumu ayni Kiril/Yunan
 *      harfleri, rakamla harf degistirme (0->o 1->i 3->e 4->a 5->s 7->t; ayrica 1->l), rakamlari silme ya da
 *      ayirac sayma ("amk123", "a1m2k"), harf tekrari ("siiiktir", "yarrak"), bosluk ve tek harfli parcalari
 *      birlestirme ("o r o s p u", "A M K"), BuyukHarfIleBitisik yazim ("SiktirGit");
 *  - kisa/masum sozcukle cakisan koklerde yalniz TAM kelime eslesir (KELIME), uzun kokler birlesik adin icinde
 *    aranir (PARCA); boylece "Sikke", "Basik", "Kayarak", "Amasya", "Hancock", "Besiktas" reddedilmez.
 */

const ASCII: Record<string, string> = {
  ı: 'i',
  ğ: 'g',
  ü: 'u',
  ş: 's',
  ö: 'o',
  ç: 'c',
  ß: 'ss',
  ø: 'o',
  æ: 'ae',
  đ: 'd',
  ł: 'l',
};
/** Latin harfiyle ayni gorunen Kiril ve Yunan harfleri. */
const BENZER: Record<string, string> = {
  а: 'a',
  в: 'b',
  е: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  α: 'a',
  β: 'b',
  ε: 'e',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
};
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

/** Kucuk harf, aksansiz ASCII, benzer harfler Latin'e. Rakamlara dokunmaz. */
function kucukAscii(ad: string): string {
  return ad
    .replaceAll('İ', 'i')
    .replaceAll('I', 'ı')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/./gu, (c) => ASCII[c] ?? BENZER[c] ?? c);
}

function leetle(s: string, bir: 'i' | 'l' = 'i'): string {
  return s.replace(/[013457]/g, (c) => (c === '1' ? bir : (LEET[c] ?? c)));
}

/** Kucuk harf, aksansiz ASCII, leet rakamlar harfe. */
export function adiIndirge(ad: string): string {
  return leetle(kucukAscii(ad));
}

const tekrarsiz = (s: string) => s.replace(/(.)\1+/gu, '$1');

// --- Liste kumeleri (acilista bir kez) ---------------------------------------------------------
/** Girdi + harf tekrari azaltilmis hali. `en_az`: tekrarsiz hali bu uzunluktan kisaysa eklenmez. */
function genislet(liste: readonly string[], enAz = 0): Set<string> {
  const k = new Set<string>();
  for (const e of liste) {
    k.add(e);
    const t = tekrarsiz(e);
    if (t.length >= enAz) k.add(t);
  }
  return k;
}
const KELIME = genislet(KELIME_YASAKLI, 3);
const PARCA = [...genislet(PARCA_YASAKLI, 5)];
const RAKAMLI = genislet(SADECE_RAKAMLI_YASAKLI);
const MASUM = new Set(MASUM_KELIMELER);

interface Parca {
  t: string;
  /** Asil sozcuk rakam iceriyordu. */
  rakamli: boolean;
}

/** Ardisik tek harfli parcalari ("a m k") birlestirir. */
function birlestir(parcalar: Parca[]): Parca[] {
  const cikis: Parca[] = [];
  for (let i = 0; i < parcalar.length;) {
    let j = i;
    let t = '';
    let rakamli = false;
    while (j < parcalar.length && parcalar[j]?.t.length === 1) {
      t += parcalar[j]?.t ?? '';
      rakamli ||= parcalar[j]?.rakamli ?? false;
      j++;
    }
    if (j - i >= 2) {
      cikis.push({ t, rakamli });
      i = j;
    } else {
      const p = parcalar[i];
      if (p) cikis.push(p);
      i++;
    }
  }
  return cikis;
}

/** Bir yazim varyantini (hem aynen hem harf tekrari azaltilmis) listelere karsi tarar. */
function varyantYasakli(girdi: Parca[], rakamliKontrol: boolean): boolean {
  const parcalar = birlestir(girdi.filter((p) => p.t.length > 0 && !MASUM.has(p.t)));
  for (const tekrar of [false, true]) {
    const dizi = tekrar ? parcalar.map((p) => ({ ...p, t: tekrarsiz(p.t) })) : parcalar;
    const birlesik = dizi.map((p) => p.t).join('');
    if (KELIME.has(birlesik) || dizi.some((p) => KELIME.has(p.t))) return true;
    if (PARCA.some((y) => birlesik.includes(y))) return true;
    if (rakamliKontrol && dizi.some((p) => p.rakamli && RAKAMLI.has(p.t))) return true;
  }
  return false;
}

/** Ad liste ya da kisisel veri desenine (cok rakam) takiliyor mu? */
function yasakliMi(ad: string): boolean {
  const rakamlar = ad.replace(/\D/gu, '');
  if (rakamlar.length >= 7 || rakamlar.includes('1488')) return true;
  // BuyukHarfIleBitisik yazimi ayir ("SiktirGit" -> "Siktir Git")
  const parcalar = kucukAsciiTokenlar(ad.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'));
  const rakamli = (t: string) => /\d/.test(t);
  const varyantlar: [Parca[], boolean][] = [
    [parcalar.map((t) => ({ t: leetle(t, 'i'), rakamli: rakamli(t) })), true],
    [parcalar.map((t) => ({ t: leetle(t, 'l'), rakamli: rakamli(t) })), true],
    // rakamlari sil: "a1m2k" -> "amk"
    [parcalar.map((t) => ({ t: t.replace(/\d/g, ''), rakamli: rakamli(t) })), false],
    // rakami ayirac say: "amk123" -> "amk", "123"
    [
      parcalar.flatMap((t) =>
        t
          .split(/\d+/)
          .filter(Boolean)
          .map((x) => ({ t: x, rakamli: rakamli(t) })),
      ),
      false,
    ],
  ];
  return varyantlar.some(([v, rk]) => varyantYasakli(v, rk));
}

function kucukAsciiTokenlar(ad: string): string[] {
  return ad.split(' ').map(kucukAscii);
}

const IZINLI_BICIM = /^[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u;
const LATIN = /\p{Script=Latin}/u;
const KIRIL_YUNAN = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;

export type AdSonucu = { uygun: true; ad: string } | { uygun: false; neden: 'bicim' | 'yasakli' };

export function karakterAdiniDegerlendir(girdi: string): AdSonucu {
  const ad = girdi.trim().replace(/\s+/g, ' ');
  if (ad.length < 1 || Array.from(ad).length > KARAKTER_AD_AZAMI || !IZINLI_BICIM.test(ad)) {
    return { uygun: false, neden: 'bicim' };
  }
  if (ad.split(' ').some((s) => LATIN.test(s) && KIRIL_YUNAN.test(s))) {
    return { uygun: false, neden: 'bicim' };
  }
  if (yasakliMi(ad)) return { uygun: false, neden: 'yasakli' };
  return { uygun: true, ad };
}
