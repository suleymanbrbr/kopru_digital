'use client';

import { t } from '@kopru/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Alan } from '../ui/alan';
import { Dugme } from '../ui/dugme';
import { Uyari } from '../ui/uyari';

import { bff } from '@/lib/api';
import { hataMetni } from '@/lib/hata';

/** Giris: yalniz telefon OTP (ADR 0004). Belirtecler cerezde kalir; sonra ikinci adim ekranina gidilir. */
export function GirisFormu() {
  const router = useRouter();
  const istemci = useQueryClient();
  const [telefon, setTelefon] = useState('');
  const [kod, setKod] = useState('');
  const [kodIstendi, setKodIstendi] = useState(false);

  const bitir = () => {
    istemci.clear();
    router.replace('/dogrulama');
  };

  const kodIste = useMutation({
    mutationFn: () => bff.yolla('oturum/kod-iste', { telefon }),
    onSuccess: () => {
      setKodIstendi(true);
    },
  });
  const kodDogrula = useMutation({
    mutationFn: () => bff.yolla('oturum/kod-dogrula', { telefon, kod }),
    onSuccess: bitir,
  });
  const hata = (kodIstendi ? kodDogrula : kodIste).error;
  const bekliyor = kodIste.isPending || kodDogrula.isPending;

  const gonder = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    if (kodIstendi) kodDogrula.mutate();
    else kodIste.mutate();
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div>
        <ShieldCheck className="size-9 text-birincil" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">{t('yonetim.giris.baslik')}</h1>
        <p className="mt-1 text-sm text-metin-ikincil">{t('yonetim.giris.aciklama')}</p>
      </div>

      <div className="rounded-buyuk border border-kenar bg-yuzey p-5">
        <form onSubmit={gonder} className="flex flex-col gap-4">
          <Alan
            etiket={t('yonetim.giris.telefon')}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={telefon}
            disabled={kodIstendi}
            onChange={(e) => {
              setTelefon(e.target.value);
            }}
            required
          />
          {kodIstendi ? (
            <Alan
              etiket={t('yonetim.giris.kod')}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={kod}
              onChange={(e) => {
                setKod(e.target.value);
              }}
              yardim={t('yonetim.giris.kodGonderildi')}
              required
            />
          ) : null}

          {hata ? <Uyari ton="hata" baslik={hataMetni(hata)} /> : null}

          <div className="flex flex-wrap gap-2">
            <Dugme type="submit" disabled={bekliyor} className="flex-1">
              {kodIstendi ? t('yonetim.giris.kodDogrula') : t('yonetim.giris.kodGonder')}
            </Dugme>
            {kodIstendi ? (
              <Dugme
                gorunum="ikincil"
                onClick={() => {
                  setKodIstendi(false);
                  setKod('');
                  kodDogrula.reset();
                }}
              >
                {t('yonetim.giris.yenidenKod')}
              </Dugme>
            ) : null}
          </div>
        </form>
      </div>
    </main>
  );
}
