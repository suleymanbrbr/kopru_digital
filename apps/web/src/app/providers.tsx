'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';

import { PlatformMesaji } from '@/components/platform-mesaji';
import { TaklitSeridi } from '@/components/taklit/taklit-seridi';
import { OturumSaglayici } from '@/oturum/saglayici';

// Zod 4 varsayilan olarak `Function("")` ile eval destegini dener; nonce tabanli CSP (script-src'de
// `'unsafe-eval'` yok, S1-12) bu denemeyi konsol ihlali olarak raporlar. JIT kapatilir, davranis degismez.
z.config({ jitless: true });

export function Providers({ children, nonce }: { children: ReactNode; nonce?: string }) {
  const [istemci] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <ThemeProvider
      nonce={nonce}
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <QueryClientProvider client={istemci}>
        <PlatformMesaji />
        <OturumSaglayici>
          <TaklitSeridi />
          {children}
        </OturumSaglayici>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
