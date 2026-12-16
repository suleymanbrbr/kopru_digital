/** `+905321234567` -> `+90 5** *** ** 67` (yalniz son iki hane). */
export function telefonuMaskele(e164: string | null): string | null {
  if (!e164) return null;
  const son = e164.slice(-2);
  return `${e164.slice(0, 3)} ***${'*'.repeat(Math.max(0, e164.length - 8))} ${son}`.replace(
    /\s+/g,
    ' ',
  );
}

/**
 * Giris izni listesi icin: kayitlari ayirt etmek amaciyla son DORT hane gorunur.
 * `+905321234567` -> `+90 5** *** 12 34`. Turkiye disi/beklenmeyen bicimde `+90` ayrimi yapilmaz:
 * `+441234567890` -> `+44 ****** 78 90`. Denetim kaydi ve diger uclar `telefonuMaskele` (son iki hane) kullanir.
 */
export function telefonuSonDortHaneyleMaskele(e164: string | null): string | null {
  if (!e164) return null;
  const turkiye = /^\+90(\d)\d{5}(\d{2})(\d{2})$/.exec(e164);
  if (turkiye) return `+90 ${turkiye[1] ?? ''}** *** ${turkiye[2] ?? ''} ${turkiye[3] ?? ''}`;
  if (e164.length < 9) return telefonuMaskele(e164);
  const ulke = e164.slice(0, 3);
  const orta = '*'.repeat(e164.length - 7);
  return `${ulke} ${orta} ${e164.slice(-4, -2)} ${e164.slice(-2)}`;
}

/** `ayse@ornek.com` -> `a***@o***.com` (yerel kismin ilk harfi, alan adinin ilk harfi ve uzantisi). */
export function epostayiMaskele(eposta: string | null): string | null {
  if (!eposta) return null;
  const [yerel = '', alan = ''] = eposta.split('@');
  const nokta = alan.lastIndexOf('.');
  const uzanti = nokta >= 0 ? alan.slice(nokta) : '';
  const govde = nokta >= 0 ? alan.slice(0, nokta) : alan;
  return `${yerel.slice(0, 1)}***@${govde.slice(0, 1)}***${uzanti}`;
}
