/**
 * Kayitlari giris gunune gore gruplar. Api kayit kimligine gore (olusturulma sirasi) siralar; cevrimdisi
 * girilip gec gonderilen kayit gunune ait olsa da listede daha yukarida gelebilir. Bu yuzden ayni gun
 * bitisik olmayabilir: gunler tek grupta birlesir (tekrarlayan baslik/anahtar olmaz) ve yeniden eskiye
 * siralanir; grup icinde api sirasi korunur.
 */
export function gunGrupla<T extends { gun: string }>(
  kayitlar: readonly T[],
): { gun: string; kayitlar: T[] }[] {
  const harita = new Map<string, T[]>();
  for (const k of kayitlar) {
    const liste = harita.get(k.gun);
    if (liste) liste.push(k);
    else harita.set(k.gun, [k]);
  }
  return [...harita.entries()]
    .map(([gun, liste]) => ({ gun, kayitlar: liste }))
    .sort((a, b) => (a.gun < b.gun ? 1 : a.gun > b.gun ? -1 : 0));
}
