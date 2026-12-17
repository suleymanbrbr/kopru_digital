'use client';

import { useRouter } from 'next/navigation';

import { AdEkrani } from '@/components/giris/ad-ekrani';
import { devamOku } from '@/lib/devam';
import { Koruma } from '@/oturum/koruma';

export function AdIstemci() {
  const router = useRouter();
  return (
    <Koruma ekran="ad">
      {() => (
        <AdEkrani
          sonra={() => {
            router.replace(devamOku() ?? '/kurum-sec');
          }}
        />
      )}
    </Koruma>
  );
}
