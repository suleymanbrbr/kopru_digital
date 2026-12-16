import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SiniflarEkrani } from './siniflar-ekrani';

import { KurumKutusu, type KurumBaglami } from '@/kurum/baglam';
import type * as HesapIstek from '@/lib/hesap-istek';

const istek = vi.hoisted(() => vi.fn());

vi.mock('@/lib/hesap-istek', async (onceki) => ({
  ...(await onceki<typeof HesapIstek>()),
  servisIstek: istek,
  hesapIstek: (yol: string, secenekler?: unknown): unknown => istek('hesap', yol, secenekler),
}));

const KURUM = '00000000-0000-4000-8000-0000000000aa';
const K5 = '00000000-0000-4000-8000-000000000005';
const K6 = '00000000-0000-4000-8000-000000000006';

const baglam = (rol: KurumBaglami['rol'] = 'yonetici') =>
  ({
    uyelik: { kurumId: KURUM },
    rol,
    kullaniciAd: 'Y',
    acikModuller: [],
  }) as unknown as KurumBaglami;

let sayac = 0;
const sinif = (ad: string, ek: Record<string, unknown> = {}) => ({
  id: `00000000-0000-4000-8000-${String(++sayac).padStart(12, '1')}`,
  tur: 'sinif',
  ad,
  sube_id: null,
  kademe_id: null,
  kapasite: null,
  renk: null,
  durum: 'aktif',
  arsivlendi_at: null,
  uye_sayisi: 3,
  surum: 1,
  created_at: '2026-12-01T09:00:00Z',
  ogrenci_ad: null,
  ...ek,
});

function yanitla(gruplar: unknown[], atamalar: unknown[] = []) {
  istek.mockImplementation((_servis: string, yol: string) => {
    if (yol.includes('/kademeler')) {
      return Promise.resolve({
        kademeler: [
          { id: K5, ad: '5. Sınıf', seviye: 5, sira: 50 },
          { id: K6, ad: '6. Sınıf', seviye: 6, sira: 60 },
        ],
      });
    }
    if (yol.includes('/atamalar')) {
      return Promise.resolve({ atamalar, kapsam: 'kurum', sonraki_imlec: null });
    }
    return Promise.resolve({ gruplar, kapsam: 'kurum', sonraki_imlec: null });
  });
}

function goster(rol: KurumBaglami['rol'] = 'yonetici') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <KurumKutusu.Provider value={baglam(rol)}>
        <SiniflarEkrani />
      </KurumKutusu.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  istek.mockReset();
});

describe('SiniflarEkrani', () => {
  it('siniflari kademe basliklari altinda, ogrenci sayisi ve atamalarla gosterir', async () => {
    const a = sinif('6-A', { kademe_id: K6, uye_sayisi: 12 });
    yanitla(
      [a, sinif('5-A', { kademe_id: K5 }), sinif('Serbest')],
      [
        {
          id: '00000000-0000-4000-8000-0000000000b1',
          grup_id: a.id,
          ogretmen_id: '00000000-0000-4000-8000-0000000000c1',
          ogretmen_ad: 'Burcu Tekin',
          brans_kodu: 'matematik',
          baslangic_tarihi: '2026-09-01',
          bitis_tarihi: null,
          ana_ogretmen: true,
        },
      ],
    );
    goster();

    const bolum6 = (await screen.findByRole('heading', { name: /6\. Sınıf/ })).closest('section');
    if (!bolum6) throw new Error('kademe bolumu yok');
    const satir = within(bolum6).getByRole('link', { name: /6-A/ });
    expect(satir).toHaveAttribute('href', `/${KURUM}/gruplar/${a.id}`);
    expect(satir).toHaveTextContent('12 öğrenci');
    expect(await within(satir).findByText('Matematik · Burcu Tekin')).toBeInTheDocument();

    const basliklar = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(basliklar[0]).toMatch(/5\. Sınıf/);
    expect(basliklar.at(-1)).toMatch(/Kademesiz/);
  });

  it('yalniz tur=sinif ve aktif durumla ister; arsiv anahtari durumu hepsi yapar', async () => {
    yanitla([sinif('6-A')]);
    goster();
    await screen.findByRole('link', { name: /6-A/ });
    const ilk = istek.mock.calls.find(([, yol]) => String(yol).includes('/gruplar?'));
    expect(String(ilk?.[1])).toContain('tur=sinif');
    expect(String(ilk?.[1])).toContain('durum=aktif');

    await userEvent.click(screen.getByRole('checkbox', { name: 'Arşivdeki sınıfları göster' }));
    await vi.waitFor(() => {
      const cagrilar = istek.mock.calls.map(([, yol]) => String(yol));
      expect(cagrilar.some((y) => y.includes('durum=hepsi'))).toBe(true);
    });
  });

  it('arsivdeki sinif varsayilan olarak gizlenir', async () => {
    yanitla([sinif('6-A'), sinif('Eski 7-A', { durum: 'arsiv' })]);
    goster();
    await screen.findByRole('link', { name: /6-A/ });
    expect(screen.queryByRole('link', { name: /Eski 7-A/ })).not.toBeInTheDocument();
  });

  it('sinif yoksa bos durum ve olusturma eylemi gosterir', async () => {
    yanitla([]);
    goster();
    expect(await screen.findByRole('heading', { name: 'Henüz sınıf yok' })).toBeInTheDocument();
    // Baslikta ve bos durumda olmak uzere iki olusturma dugmesi.
    expect(screen.getAllByRole('button', { name: 'Sınıf oluştur' })).toHaveLength(2);
  });

  it('sinif olusturma penceresi turu sormaz, kademe secimi sunar', async () => {
    yanitla([]);
    goster();
    await screen.findByRole('heading', { name: 'Henüz sınıf yok' });
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Sınıf oluştur' }).at(0) ?? document.body,
    );
    const pencere = await screen.findByRole('dialog');
    expect(within(pencere).getByLabelText('Sınıf adı')).toBeInTheDocument();
    expect(within(pencere).getByLabelText('Kademe (isteğe bağlı)')).toBeInTheDocument();
    expect(within(pencere).queryByLabelText('Tür')).not.toBeInTheDocument();
  });

  it('liste yuklenemezse hata durumu ve tekrar dene gosterir', async () => {
    istek.mockRejectedValue(new Error('x'));
    goster();
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Sınıflar yüklenemedi',
    );
    expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeInTheDocument();
  });
});
