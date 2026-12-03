import { t } from '@kopru/i18n';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';

import { Providers } from './providers';

import './globals.css';

export const metadata: Metadata = {
  title: { default: t('yonetim.sayfaBasligi'), template: `%s · ${t('yonetim.sayfaBasligi')}` },
  robots: { index: false, follow: false },
};

export default async function KokDuzen({ children }: { children: ReactNode }) {
  // Istek basligini okumak sayfalari dinamik cizer: nonce tabanli CSP, Next.js onyukleme betiklerine istek
  // basina nonce yazabilir (S1-12). Tema betigi (next-themes) de ayni nonce'u alir.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="tr" suppressHydrationWarning>
      <body className="antialiased">
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
