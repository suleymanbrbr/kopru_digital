import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdEkrani } from './ad-ekrani';

const adiIsle = vi.fn();
vi.mock('@/oturum/saglayici', () => ({
  useOturum: () => ({ adiIsle, cikis: vi.fn() }),
  erisimBelirteciAl: () => 'erisim',
  belirteciYenile: () => Promise.resolve(null),
}));

function goster(sonra = vi.fn()) {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <AdEkrani sonra={sonra} />
    </QueryClientProvider>,
  );
  return sonra;
}

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  adiIsle.mockClear();
});

describe('AdEkrani', () => {
  it('kisa adi reddeder; gecerli adi PATCH /ben ile kaydeder, oturuma isler ve devam eder', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ gorunen_ad: 'Ayşe Kaya', dil: 'tr', degisen_alanlar: [] }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const sonra = goster();

    const girdi = screen.getByLabelText('Adın ve soyadın');
    await userEvent.type(girdi, 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Devam et' }));
    expect(await screen.findByText('Ad en az 2 karakter olmalı.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.clear(girdi);
    await userEvent.type(girdi, '  Ayşe Kaya ');
    await userEvent.click(screen.getByRole('button', { name: 'Devam et' }));
    await waitFor(() => {
      expect(sonra).toHaveBeenCalled();
    });
    expect(adiIsle).toHaveBeenCalledWith('Ayşe Kaya');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/hesap/ben');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ gorunen_ad: 'Ayşe Kaya' });
  });

  it('bekleyen davet ad tasiyorsa alan onceden dolu gelir', async () => {
    const belirtec = 'a'.repeat(32);
    sessionStorage.setItem('kopru.devam', `/davet/${belirtec}`);
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ kurum_ad: 'Ege Işık', rol: 'ogrenci', hedef_ad: 'Davetli Kişi' }),
      );
    vi.stubGlobal('fetch', fetchMock);
    goster();
    await waitFor(() => {
      expect(screen.getByLabelText('Adın ve soyadın')).toHaveValue('Davetli Kişi');
    });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/api/hesap/davetler/onizle');
  });
});
