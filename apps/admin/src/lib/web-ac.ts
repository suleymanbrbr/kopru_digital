/**
 * Taklidi web uygulamasinda yeni sekmede acar (`aktarim_adresi`: 60 sn gecerli, tek kullanimlik kod; ADR 0013).
 * `noopener`: acilan sayfa admin penceresine erisemez. Acilamadiysa (acilir pencere engeli) `false` doner.
 */
export function webdeAc(adres: string): boolean {
  const pencere = window.open(adres, '_blank', 'noopener,noreferrer');
  return pencere !== null;
}
