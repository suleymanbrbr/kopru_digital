'use client';

import { FaturaPdfAdresiYanitSema, type FaturaGecmisiYanitSema } from '@kopru/contracts';
import { kurusBicimle, t } from '@kopru/i18n';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import type { z } from 'zod';

import { DahaFazla, tarihYaz } from '@/components/hesap/ortak';
import { Dugme } from '@/components/ui/button';
import { Kart } from '@/components/ui/kart';
import { Rozet } from '@/components/ui/rozet';
import { UygulamaHatasi, hataMesaji } from '@/lib/api';
import { abonelikIstek } from '@/lib/hesap-istek';

type Fatura = z.output<typeof FaturaGecmisiYanitSema>['faturalar'][number];

const faturaTonu = { bekliyor: 'uyari', kesildi: 'basari', hata: 'hata', iptal: 'notr' } as const;

/** PDF yoksa neden: hazirlanan fatura ile PDF'i henuz gelmemis (ya da hic uretilmeyecek) fatura ayri anlatilir. */
function pdfAciklamasi(f: Fatura): string {
  if (f.durum === 'bekliyor') return t('abonelik.gecmis.pdfHazirlaniyor');
  if (f.durum === 'kesildi') return t('abonelik.gecmis.pdfHazirDegil');
  return t('abonelik.gecmis.pdfYok');
}

interface Acilan {
  faturaNo: string;
  adres: string;
}

/**
 * Sahibin fatura listesi: tablo, durum etiketi ve "PDF indir". PDF'in imzali adresi (kisa omurlu) tikla
 * istenir ve yeni sekmede acilir; adres listede tutulmaz. PDF hazir degilse dugme devre disidir ve nedeni
 * yazilir.
 */
export function FaturaTablosu({
  kurumId,
  faturalar,
  daha,
  yukleniyor,
  yukle,
  yenile,
}: {
  kurumId: string;
  faturalar: readonly Fatura[];
  daha: boolean;
  yukleniyor: boolean;
  yukle: () => void;
  /** PDF'in hazir olmadigi (409) anlasilinca listeyi tazelemek icin. */
  yenile: () => void;
}) {
  const [acilan, setAcilan] = useState<Acilan | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bekleyen, setBekleyen] = useState<string | null>(null);

  const adresAl = useMutation({
    mutationFn: (f: Fatura) =>
      abonelikIstek(`kurumlar/${kurumId}/faturalar/${f.id}/pdf-adresi`, {
        sema: FaturaPdfAdresiYanitSema,
      }),
    onMutate: (f) => {
      setBekleyen(f.id);
      setHata(null);
      setAcilan(null);
    },
    onSuccess: (yanit, f) => {
      const a = document.createElement('a');
      a.href = yanit.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      setAcilan({ faturaNo: f.fatura_no ?? '', adres: yanit.url });
    },
    onError: (err) => {
      if (err instanceof UygulamaHatasi && err.kod === 'fatura_pdf_hazir_degil') {
        setHata(t('abonelik.gecmis.pdfHazirDegilHata'));
        yenile();
      } else {
        setHata(hataMesaji(err));
      }
    },
    onSettled: () => {
      setBekleyen(null);
    },
  });

  return (
    <Kart aria-labelledby="abonelik-faturalar" className="overflow-hidden">
      <h2 id="abonelik-faturalar" className="border-b border-kenar px-5 py-3 text-lg font-semibold">
        {t('abonelik.gecmis.faturaBaslik')}
      </h2>
      {hata ? (
        <p role="alert" className="border-b border-kenar px-5 py-3 text-sm text-hata">
          {hata}
        </p>
      ) : null}
      {acilan ? (
        <p role="status" className="border-b border-kenar px-5 py-3 text-sm text-metin-ikincil">
          {t('abonelik.gecmis.pdfAcildi', { no: acilan.faturaNo })}{' '}
          <a
            href={acilan.adres}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-birincil underline"
          >
            {t('abonelik.gecmis.pdfBuradanAc')}
          </a>
        </p>
      ) : null}
      {faturalar.length === 0 ? (
        <p className="px-5 py-6 text-sm text-metin-ikincil">{t('abonelik.gecmis.faturaYok')}</p>
      ) : (
        <div
          className="overflow-x-auto"
          role="region"
          aria-label={t('abonelik.gecmis.faturaTablo')}
          tabIndex={0}
        >
          <table className="w-full text-left text-sm" data-testid="fatura-gecmisi">
            <caption className="sr-only">{t('abonelik.gecmis.faturaTablo')}</caption>
            <thead className="border-b border-kenar text-metin-ikincil">
              <tr>
                <th scope="col" className="px-5 py-2 font-medium">
                  {t('abonelik.gecmis.faturaNo')}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t('abonelik.gecmis.tarih')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('abonelik.gecmis.tutar')}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t('abonelik.gecmis.durum')}
                </th>
                <th scope="col" className="px-5 py-2 font-medium">
                  {t('abonelik.gecmis.pdf')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-kenar">
              {faturalar.map((f) => {
                const aciklamaId = `fatura-pdf-${f.id}`;
                const hazir = f.pdf_dosya_id !== null;
                const ad = f.fatura_no ?? t(`abonelik.gecmis.faturaTur.${f.tur}`);
                return (
                  <tr key={f.id} data-testid="fatura-satiri">
                    <th scope="row" className="px-5 py-3 font-medium">
                      <span className="block">{f.fatura_no ?? '—'}</span>
                      <span className="block text-xs font-normal text-metin-ikincil">
                        {t(`abonelik.gecmis.faturaTur.${f.tur}`)}
                      </span>
                    </th>
                    <td className="px-3 py-3">{f.kesim_at ? tarihYaz(f.kesim_at) : '—'}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <span className="font-medium">{kurusBicimle(f.toplam_kurus)}</span>
                      <span className="block text-xs text-metin-ikincil">
                        {t('abonelik.gecmis.kdvAyrinti', { kdv: kurusBicimle(f.kdv_kurus) })}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Rozet ton={faturaTonu[f.durum]}>
                        {t(`abonelik.gecmis.faturaDurum.${f.durum}`)}
                      </Rozet>
                    </td>
                    <td className="px-5 py-3">
                      <Dugme
                        type="button"
                        gorunum="ikincil"
                        boyut="sm"
                        disabled={!hazir || bekleyen !== null}
                        aria-describedby={hazir ? undefined : aciklamaId}
                        aria-label={t('abonelik.gecmis.pdfIndirAdli', { no: ad })}
                        onClick={() => {
                          adresAl.mutate(f);
                        }}
                      >
                        <Download aria-hidden />
                        {bekleyen === f.id
                          ? t('abonelik.gecmis.pdfHazirlaniyorDugme')
                          : t('abonelik.gecmis.pdfIndir')}
                      </Dugme>
                      {hazir ? null : (
                        <p id={aciklamaId} className="mt-1 text-xs text-metin-ikincil">
                          {pdfAciklamasi(f)}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <DahaFazla daha={daha} yukleniyor={yukleniyor} yukle={yukle} />
    </Kart>
  );
}
