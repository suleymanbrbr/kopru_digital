/**
 * "Soru çözdüm" formunun ilk açılışta uyguladığı ders (branş) seçimi. Kullanıcı, son kullanılanlar sorgusu
 * bitmeden dersi kendisi seçtiyse (yeni öğrencide sorgu boş döner) seçimi korunur; aksi halde görevden gelen >
 * yerel tercih > sunucudaki son ders sırasıyla varsayılan kullanılır.
 */
export function ilkBrans(girdi: {
  secili: string;
  baslangic?: string | undefined;
  yerel?: string | undefined;
  sunucu?: string | undefined;
}): string {
  if (girdi.secili !== '') return girdi.secili;
  return girdi.baslangic ?? girdi.yerel ?? girdi.sunucu ?? '';
}
