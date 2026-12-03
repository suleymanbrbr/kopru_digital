import type { MotivasyonOgrenciDurumu } from '@kopru/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RozetlerKarti } from './rozetler';

import { benimAnahtari } from '@/lib/motivasyon/veri';

const KURUM = '0199a000-0000-7000-8000-000000000001';

const istek = vi.fn<(yol: string, govde: unknown) => Promise<unknown>>();
vi.mock('@/lib/hesap-istek', () => ({
  motivasyonIstek: (
    yol: string,
    o: { govde?: unknown; sema: { parse: (v: unknown) => unknown } },
  ) => istek(yol, o.govde).then((v: unknown) => o.sema.parse(v)),
}));

type Rozetler = MotivasyonOgrenciDurumu['rozetler'];

const rozet = (kod: string, ad: string) => ({
  kod,
  ad,
  aciklama: `${ad} açıklaması`,
  kategori: 'emek' as const,
  kademe: 'bronz' as const,
  kazanildi_at: '2026-11-01T09:00:00.000Z',
});

const rozetler = (vitrin: string[]): Rozetler => ({
  kazanilan: [
    rozet('a', 'Ödev Başlangıç'),
    rozet('b', 'Odak Başlangıç'),
    rozet('c', 'Seri Başlangıç'),
    rozet('d', 'Soru Başlangıç'),
  ],
  kilitli: [],
  vitrin,
});

function ciz(r: Rozetler) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RozetlerKarti rozetler={r} kurumId={KURUM} />
    </QueryClientProvider>,
  );
  return qc;
}

describe('RozetlerKarti: vitrin', () => {
  beforeEach(() => {
    istek.mockReset();
  });

  it('vitrindeki rozetleri gosterir; bos vitrinde yonlendirici metin', () => {
    ciz(rozetler(['c', 'a']));
    const liste = screen.getByTestId('rozet-vitrin-liste');
    expect(liste.textContent).toContain('Seri Başlangıç');
    expect(liste.textContent).toContain('Ödev Başlangıç');
    expect(liste.textContent).not.toContain('Odak Başlangıç');
  });

  it('vitrine ekleme sunucuya vitrinin tamamini yazar ve ekran guncellenir', async () => {
    istek.mockResolvedValue({ vitrin: ['a', 'b'] });
    const qc = ciz(rozetler(['a']));
    qc.setQueryData(benimAnahtari(KURUM), { rozetler: rozetler(['a']) });
    await userEvent.click(
      screen.getByRole('button', { name: 'Odak Başlangıç rozetini vitrine ekle' }),
    );
    await waitFor(() => {
      expect(istek).toHaveBeenCalledWith(`kurumlar/${KURUM}/benim/rozet-vitrini`, {
        rozet_kodlari: ['a', 'b'],
      });
    });
  });

  it('vitrin doluyken (3) yeni rozet eklenmez; uyari gosterilir ve sunucuya gidilmez', async () => {
    ciz(rozetler(['a', 'b', 'c']));
    await userEvent.click(
      screen.getByRole('button', { name: 'Soru Başlangıç rozetini vitrine ekle' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Vitrin dolu');
    expect(istek).not.toHaveBeenCalled();
  });

  it('vitrinden cikarma kalanlari yazar', async () => {
    istek.mockResolvedValue({ vitrin: ['a', 'c'] });
    ciz(rozetler(['a', 'b', 'c']));
    await userEvent.click(
      screen.getByRole('button', { name: 'Odak Başlangıç rozetini vitrinden çıkar' }),
    );
    await waitFor(() => {
      expect(istek).toHaveBeenCalledWith(`kurumlar/${KURUM}/benim/rozet-vitrini`, {
        rozet_kodlari: ['a', 'c'],
      });
    });
  });
});
