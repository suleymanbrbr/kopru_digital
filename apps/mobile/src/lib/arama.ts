/**
 * Ada gore istemci tarafi suzme (Turkce buyuk/kucuk harf duyarsiz: "I"/"ı", "İ"/"i").
 * Bos arama listeyi aynen dondurur; `herZaman` dogru donen ogeler (secili oge) suzmede de kalir.
 */
export function adaGoreSuz<T extends { ad: string }>(
  liste: readonly T[],
  arama: string,
  herZaman: (o: T) => boolean = () => false,
): T[] {
  const q = arama.trim().toLocaleLowerCase('tr');
  if (q === '') return [...liste];
  return liste.filter((o) => herZaman(o) || o.ad.toLocaleLowerCase('tr').includes(q));
}
