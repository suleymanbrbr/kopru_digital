'use client';

import { GUNLUK_SORU_EN_FAZLA_FOTOGRAF } from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { RotateCcw, Trash2 } from 'lucide-react';

import { FotoAlani, type GunlukFotoDeposu } from './foto-alani';

import { SoruGorseli } from '@/components/soru/ekler';
import { Dugme } from '@/components/ui/button';
import { Iskelet } from '@/components/ui/kart';
import { cn } from '@/lib/cn';
import { useHucreDetayi, type Kayit } from '@/lib/gunluk-soru/veri';

/**
 * Ayni gun kayit duzeltmede fotograf yonetimi: kayittaki fotograflar (adresler ogrencinin kendi hucre
 * ayrintisindan gelir) gorulur ve kaldirilmak uzere isaretlenir, yenileri mevcut yukleme hattiyla eklenir.
 * Kayit `PATCH dosya_idleri` ile korunan + yeni kimliklerle yapilir (kume degismediyse hic gonderilmez);
 * toplam en cok 5 fotograf.
 */
export function DuzeltFotolari({
  kurumId,
  kayit,
  kaldirilan,
  degistir,
  depo,
}: {
  kurumId: string;
  kayit: Kayit;
  /** Kaydedince kayittan cikarilacak mevcut dosya kimlikleri. */
  kaldirilan: ReadonlySet<string>;
  degistir: (dosyaId: string) => void;
  depo: GunlukFotoDeposu;
}) {
  const detay = useHucreDetayi(kurumId, undefined, {
    brans: kayit.brans_kodu,
    konuId: kayit.konu_id,
    zorluk: kayit.zorluk,
    donem: '7',
  });
  const adresler = new Map(
    detay.data?.kayitlar
      .find((k) => k.kaynak === 'gunluk' && k.id === kayit.id)
      ?.dosyalar.map((d) => [d.medya_dosya_id, d.adres] as const) ?? [],
  );
  const mevcut = [...kayit.dosyalar].sort((a, b) => a.sira - b.sira);
  const korunan = mevcut.filter((d) => !kaldirilan.has(d.medya_dosya_id)).length;
  const toplam = korunan + depo.fotograflar.length;
  const dolu = toplam >= GUNLUK_SORU_EN_FAZLA_FOTOGRAF;

  return (
    <div className="flex flex-col gap-3" data-testid="duzelt-fotolari">
      <p className="text-sm text-metin-ikincil">{t('gunlukSoru.form.fotoDuzeltIpucu')}</p>
      <p role="status" className="text-sm font-medium tabular-nums" data-testid="foto-sayac">
        {t('gunlukSoru.form.fotoSayac', { n: toplam, en: GUNLUK_SORU_EN_FAZLA_FOTOGRAF })}
      </p>
      {mevcut.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm text-metin-ikincil">{t('gunlukSoru.form.fotoMevcut')}</h4>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="mevcut-fotolar">
            {mevcut.map((d, i) => {
              const cikacak = kaldirilan.has(d.medya_dosya_id);
              return (
                <li
                  key={d.medya_dosya_id}
                  data-testid="mevcut-foto"
                  className="flex flex-col gap-2 rounded-orta border border-kenar bg-yuzey p-2"
                >
                  <div className={cn(cikacak && 'opacity-40')}>
                    {detay.isPending ? (
                      <Iskelet className="aspect-[4/3] w-full" />
                    ) : (
                      <SoruGorseli
                        adres={adresler.get(d.medya_dosya_id) ?? null}
                        alt={t('gunlukSoru.form.fotoMevcutAlt', { sira: i + 1 })}
                        yenile={() => void detay.refetch()}
                      />
                    )}
                  </div>
                  {cikacak ? (
                    <p className="text-sm text-hata">{t('gunlukSoru.form.fotoKaldirilacak')}</p>
                  ) : null}
                  <Dugme
                    type="button"
                    gorunum="hayalet"
                    boyut="sm"
                    disabled={cikacak && dolu}
                    aria-label={
                      cikacak
                        ? t('gunlukSoru.form.fotoGeriAlEtiket', { sira: i + 1 })
                        : t('gunlukSoru.form.fotoKaldirEtiket', { sira: i + 1 })
                    }
                    onClick={() => {
                      degistir(d.medya_dosya_id);
                    }}
                  >
                    {cikacak ? <RotateCcw aria-hidden /> : <Trash2 aria-hidden />}
                    {cikacak ? t('gunlukSoru.form.fotoGeriAl') : t('gunlukSoru.form.fotoKaldir')}
                  </Dugme>
                </li>
              );
            })}
          </ul>
          {dolu && kaldirilan.size > 0 ? (
            <p className="text-sm text-metin-ikincil">{t('gunlukSoru.form.fotoGeriAlDolu')}</p>
          ) : null}
        </div>
      ) : null}
      <FotoAlani depo={depo} yokMetni={false} />
    </div>
  );
}
