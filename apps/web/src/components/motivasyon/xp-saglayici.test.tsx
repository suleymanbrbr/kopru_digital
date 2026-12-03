import type { MotivasyonOgrenciDurumu } from '@kopru/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { XpSaglayici } from './xp-saglayici';

import { benimAnahtari } from '@/lib/motivasyon/veri';
import { XP_OLAYI } from '@/lib/motivasyon/xp';

const KURUM = '0199a000-0000-7000-8000-000000000001';

let sunucu: MotivasyonOgrenciDurumu;

vi.mock('@/kurum/baglam', () => ({
  useKurum: () => ({
    rol: 'ogrenci',
    uyelik: { kurumId: KURUM },
    acikModuller: ['oyunlastirma'],
  }),
}));
vi.mock('@/lib/hesap-istek', () => ({
  motivasyonIstek: (_yol: string, o: { sema: { parse: (v: unknown) => unknown } }) =>
    Promise.resolve(o.sema.parse(sunucu)),
}));

const hareket = (ad: string, xp: number, dk: number) => ({
  id: `0199a000-0000-7000-8000-${ad.charCodeAt(0).toString(16).padStart(12, '0')}`,
  kural_kodu: 'odev_teslim',
  xp,
  gun: '2026-11-10',
  kismi: false,
  created_at: new Date(Date.UTC(2026, 10, 10, 9, dk)).toISOString(),
});

const durum = (
  toplam: number,
  hareketler: ReturnType<typeof hareket>[],
): MotivasyonOgrenciDurumu => ({
  ogrenci_id: '0199a000-0000-7000-8000-0000000000aa',
  toplam_xp: toplam,
  seviye: 3,
  seviye_baslangic_xp: 60,
  sonraki_seviye_xp: 170,
  sonraki_seviyeye_kalan: 170 - toplam,
  bu_hafta_xp: 40,
  bugun: { gun: '2026-11-10', xp: 40, tavanlar: [] },
  beceriler: [],
  rozetler: { kazanilan: [], kilitli: [], vitrin: [] },
  karakter: null,
  seri: {
    mevcut_seri: 1,
    en_uzun_seri: 1,
    son_aktif_gun: '2026-11-10',
    dondurma_stogu: 0,
    onarim_hakki: 1,
    bozulan_seri: null,
    bozulan_gun: null,
    onarim_bitis_at: null,
  },
  son_hareketler: hareketler,
});

describe('XpSaglayici: art arda kazanimlar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("iki eylemin XP'si ayri ayri ve sirayla gosterilir (ikincisi yutulmaz)", async () => {
    sunucu = durum(100, [hareket('a', 5, 0)]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(benimAnahtari(KURUM), sunucu);
    render(
      <QueryClientProvider client={qc}>
        <XpSaglayici>
          <p>icerik</p>
        </XpSaglayici>
      </QueryClientProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(50));

    // Iki eylem art arda; sunucu ikisini de isledi (iki hareket, toplam +25).
    sunucu = durum(125, [hareket('c', 15, 2), hareket('b', 10, 1), hareket('a', 5, 0)]);
    act(() => {
      window.dispatchEvent(new Event(XP_OLAYI));
      window.dispatchEvent(new Event(XP_OLAYI));
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByTestId('xp-rozeti')).toHaveTextContent('+10 XP');
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.getByTestId('xp-rozeti')).toHaveTextContent('+15 XP');
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(screen.queryByTestId('xp-rozeti')).toBeNull();
  });

  it("ilk eylemin XP'si gosterilirken gelen ikinci eylem de ayrica gosterilir", async () => {
    sunucu = durum(100, [hareket('a', 5, 0)]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(benimAnahtari(KURUM), sunucu);
    render(
      <QueryClientProvider client={qc}>
        <XpSaglayici>
          <p>icerik</p>
        </XpSaglayici>
      </QueryClientProvider>,
    );
    await act(() => vi.advanceTimersByTimeAsync(50));

    sunucu = durum(110, [hareket('b', 10, 1), hareket('a', 5, 0)]);
    act(() => {
      window.dispatchEvent(new Event(XP_OLAYI));
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByTestId('xp-rozeti')).toHaveTextContent('+10 XP');

    // Ilk "+10" hala ekrandayken ikinci eylem (sunucu henuz yazmadi, sonra yazar).
    act(() => {
      window.dispatchEvent(new Event(XP_OLAYI));
    });
    sunucu = durum(125, [hareket('c', 15, 2), hareket('b', 10, 1), hareket('a', 5, 0)]);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByTestId('xp-rozeti')).toHaveTextContent('+15 XP');
  });
});
