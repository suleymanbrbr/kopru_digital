import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { KurumAyarlariEkrani, KurumFormuKarti } from './kurum-ayarlari-ekrani';

import { KurumKutusu, type KurumBaglami } from '@/kurum/baglam';
import { UygulamaHatasi } from '@/lib/api';

const hesapIstek = vi.fn();
const yenile = vi.fn(() => Promise.resolve(null));
vi.mock('@/lib/hesap-istek', () => ({
  hesapIstek: (...a: unknown[]) => hesapIstek(...a) as unknown,
}));
vi.mock('@/oturum/saglayici', () => ({ useOturum: () => ({ yenile }) }));

const kurum = {
  ad: 'Mavi Kule Kurs Merkezi',
  tur: 'kurum',
  saat_dilimi: 'Europe/Istanbul',
  durum: 'aktif',
  ayarlar: {},
  created_at: '2026-08-20T09:00:00.000Z',
};

function goster(rol: KurumBaglami['rol'] = 'yonetici', varyasyon: Partial<typeof kurum> = {}) {
  // Sunucu durumu: PATCH kalici olur, sonraki GET (invalidation) yeni degeri doner.
  let sunucu: Record<string, unknown> = { ...kurum, ...varyasyon };
  hesapIstek.mockImplementation((_yol: string, s?: { yontem?: string; govde?: object }) => {
    if (s?.yontem === 'PATCH') sunucu = { ...sunucu, ...s.govde };
    return Promise.resolve(sunucu);
  });
  const baglam: KurumBaglami = {
    uyelik: { id: 'u1', kurumId: 'kurum-mavi', kurumAd: kurum.ad, rol, vurguRengi: null },
    rol,
    kullaniciAd: 'E',
    acikModuller: [],
  };
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={istemci}>
      <KurumKutusu value={baglam}>
        <KurumAyarlariEkrani />
      </KurumKutusu>
    </QueryClientProvider>,
  );
}

const patchCagrilari = () =>
  hesapIstek.mock.calls.filter(
    (c) => (c[1] as { yontem?: string } | undefined)?.yontem === 'PATCH',
  );

describe('KurumAyarlariEkrani', () => {
  beforeEach(() => {
    hesapIstek.mockReset();
    yenile.mockClear();
  });

  it('degisiklik yokken kaydet pasiftir ve ozeti gosterir', async () => {
    goster();
    expect(await screen.findByLabelText('Kurum adı')).toHaveValue('Mavi Kule Kurs Merkezi');
    expect(screen.getByRole('button', { name: 'Değişiklikleri kaydet' })).toBeDisabled();
    expect(screen.getByText('Değişiklik yok')).toBeInTheDocument();
    expect(screen.getByText('Kurum', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Aktif')).toBeInTheDocument();
    // Yonetici abonelik baglantisi gormez.
    expect(screen.queryByRole('link', { name: 'Aboneliği aç' })).toBeNull();
  });

  it('sahibe abonelik baglantisi gosterir', async () => {
    goster('sahip');
    expect(await screen.findByRole('link', { name: 'Aboneliği aç' })).toHaveAttribute(
      'href',
      '/kurum-mavi/abonelik',
    );
  });

  it('yalniz degisen alani PATCH eder ve oturumu tazeler', async () => {
    const kullanici = userEvent.setup();
    goster();
    const ad = await screen.findByLabelText('Kurum adı');
    await kullanici.clear(ad);
    await kullanici.type(ad, 'Yeni Kule');
    await kullanici.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    await waitFor(() => {
      expect(patchCagrilari()).toHaveLength(1);
    });
    expect(patchCagrilari()[0]).toEqual([
      'kurumlar/kurum-mavi',
      expect.objectContaining({ yontem: 'PATCH', govde: { ad: 'Yeni Kule' } }),
    ]);
    expect(await screen.findByText('Kurum bilgileri kaydedildi.')).toBeInTheDocument();
    await waitFor(() => {
      expect(yenile).toHaveBeenCalledWith({ uyelikId: 'u1' });
    });
    expect(screen.getByRole('button', { name: 'Değişiklikleri kaydet' })).toBeDisabled();
  });

  it('gecersiz rengi alana bagli hatayla reddeder, istek atmaz', async () => {
    const kullanici = userEvent.setup();
    goster();
    const renk = await screen.findByLabelText('Vurgu rengi');
    await kullanici.type(renk, 'mor');
    await kullanici.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(renk).toHaveAttribute('aria-invalid', 'true');
    const hata = screen.getByText(/#RRGGBB biçiminde olmalı \(örneğin/);
    expect(renk.getAttribute('aria-describedby')).toContain(hata.id);
    expect(patchCagrilari()).toHaveLength(0);
  });

  it('bos adi reddeder', async () => {
    const kullanici = userEvent.setup();
    goster();
    await kullanici.clear(await screen.findByLabelText('Kurum adı'));
    await kullanici.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(screen.getByText('Kurum adı boş olamaz.')).toBeInTheDocument();
    expect(patchCagrilari()).toHaveLength(0);
  });

  it('403 gelirse yetki mesajini gosterir', async () => {
    const kullanici = userEvent.setup();
    goster();
    hesapIstek.mockImplementation((_y: string, s?: { yontem?: string }) =>
      s?.yontem === 'PATCH'
        ? Promise.reject(new UygulamaHatasi(403, 'izin_yok', 'x'))
        : Promise.resolve(kurum),
    );
    const ad = await screen.findByLabelText('Kurum adı');
    await kullanici.type(ad, 'X');
    await kullanici.click(screen.getByRole('button', { name: 'Değişiklikleri kaydet' }));
    expect(await screen.findByText('Bu işlem için yetkin yok.')).toBeInTheDocument();
  });

  it('kapi ogretmeni iceri almaz', () => {
    goster('ogretmen');
    expect(screen.queryByLabelText('Kurum adı')).toBeNull();
    expect(hesapIstek).not.toHaveBeenCalled();
  });

  it('kurum.ayar.yaz izni olmayan rol formu salt okunur gorur', () => {
    const baglam: KurumBaglami = {
      uyelik: {
        id: 'u1',
        kurumId: 'kurum-mavi',
        kurumAd: kurum.ad,
        rol: 'ogretmen',
        vurguRengi: null,
      },
      rol: 'ogretmen',
      kullaniciAd: 'E',
      acikModuller: [],
    };
    const istemci = new QueryClient();
    render(
      <QueryClientProvider client={istemci}>
        <KurumKutusu value={baglam}>
          <KurumFormuKarti kurum={{ ...kurum, tur: 'kurum', durum: 'aktif' }} />
        </KurumKutusu>
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('Kurum adı')).toBeDisabled();
    expect(screen.getByLabelText('Saat dilimi')).toBeDisabled();
    expect(screen.getByLabelText('Vurgu rengi')).toBeDisabled();
    expect(screen.getByText(/düzenleme yetkin yok/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Değişiklikleri kaydet' })).toBeNull();
  });

  it('logo varsa gosterir, yoksa bilgi verir', async () => {
    goster('yonetici', { ayarlar: { logo_url: 'https://ornek.test/logo.png' } });
    expect(
      await screen.findByRole('img', { name: 'Mavi Kule Kurs Merkezi logosu' }),
    ).toHaveAttribute('src', 'https://ornek.test/logo.png');
  });
});
