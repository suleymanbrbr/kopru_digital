'use client';

import { t } from '@kopru/i18n';

import { Dugme } from '@/components/ui/button';

/** Taklit baglantisi gecersiz / taklitten cikildi: kullaniciyi (destek personelini) yonlendiren sade ekran. */
export function TaklitSonuc({
  baslik,
  aciklama,
  kapatilabilir,
}: {
  baslik: string;
  aciklama: string;
  kapatilabilir: boolean;
}) {
  return (
    <section aria-labelledby="taklit-sonuc-baslik" className="flex flex-col gap-4">
      <h1 id="taklit-sonuc-baslik" className="text-2xl font-semibold tracking-tight">
        {baslik}
      </h1>
      <p className="text-metin-ikincil">{aciklama}</p>
      {kapatilabilir ? (
        <div>
          <Dugme
            onClick={() => {
              window.close();
            }}
          >
            {t('taklit.sekmeyiKapat')}
          </Dugme>
        </div>
      ) : null}
    </section>
  );
}
