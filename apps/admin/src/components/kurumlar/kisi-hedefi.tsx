'use client';

import { t } from '@kopru/i18n';

import { Alan, Secim } from '../ui/alan';

/** Platformdan atanan kisinin giris yolu: telefon ya da e-posta (yalniz biri; ADR 0004, 2026-12-17 notu). */
export type HedefTuru = 'telefon' | 'eposta';

const EPOSTA_DESENI = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function hedefGecerli(tur: HedefTuru, deger: string): boolean {
  const d = deger.trim();
  return tur === 'telefon' ? d.length >= 7 : d.length <= 254 && EPOSTA_DESENI.test(d);
}

/** Api govdesine eklenecek alan: `{ telefon }` ya da `{ eposta }` (kucuk harfe cevrilmis). */
export function hedefGovde(
  tur: HedefTuru,
  deger: string,
): { telefon: string } | { eposta: string } {
  const d = deger.trim();
  return tur === 'telefon' ? { telefon: d } : { eposta: d.toLowerCase() };
}

export function KisiHedefiAlani({
  tur,
  deger,
  turDegisti,
  degerDegisti,
  telefonEtiketi,
  epostaEtiketi,
}: {
  tur: HedefTuru;
  deger: string;
  turDegisti: (t: HedefTuru) => void;
  degerDegisti: (d: string) => void;
  telefonEtiketi: string;
  epostaEtiketi: string;
}) {
  return (
    <>
      <Secim
        etiket={t('yonetim.kisiHedefi.tur')}
        value={tur}
        onChange={(e) => {
          turDegisti(e.target.value as HedefTuru);
          degerDegisti('');
        }}
      >
        <option value="telefon">{t('yonetim.kisiHedefi.telefon')}</option>
        <option value="eposta">{t('yonetim.kisiHedefi.eposta')}</option>
      </Secim>
      {tur === 'telefon' ? (
        <Alan
          key="telefon"
          etiket={telefonEtiketi}
          yardim={t('yonetim.kurumlar.olusturTelefonIpucu')}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={20}
          value={deger}
          onChange={(e) => {
            degerDegisti(e.target.value);
          }}
          required
        />
      ) : (
        <Alan
          key="eposta"
          etiket={epostaEtiketi}
          yardim={t('yonetim.kisiHedefi.epostaIpucu')}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          value={deger}
          onChange={(e) => {
            degerDegisti(e.target.value);
          }}
          required
        />
      )}
    </>
  );
}
