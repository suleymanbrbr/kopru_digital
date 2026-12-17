import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KurumOlusturPenceresi } from './kurum-olustur';

function ac() {
  const istemci = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <KurumOlusturPenceresi acik onKapat={vi.fn()} />
    </QueryClientProvider>,
  );
}

function sahteApi(yanit: unknown, durum = 201) {
  const fetchMock = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify(yanit), { status: durum })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('KurumOlusturPenceresi', () => {
  it('ad ve telefon olmadan gönderilemez', async () => {
    ac();
    const dugme = screen.getByRole('button', { name: 'Kurumu oluştur' });
    expect(dugme).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Kurum adı'), 'Atlas Dershanesi');
    expect(dugme).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin telefonu/), '+905321234567');
    expect(dugme).toBeEnabled();
  });

  it('yönetici rolü seçilerek POST /api/platform/kurumlar gönderilir; yeni hesap bilgisi gösterilir', async () => {
    const fetchMock = sahteApi({
      kurum: { id: '0197c9c0-0000-7000-8000-000000000001', ad: 'Atlas Dershanesi' },
      sahip_yeni_kullanici: true,
    });
    ac();
    await userEvent.type(screen.getByLabelText('Kurum adı'), 'Atlas Dershanesi');
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin telefonu/), '+905321234567');
    await userEvent.selectOptions(screen.getByLabelText('Atanacak kişinin rolü'), 'yonetici');
    await userEvent.click(screen.getByRole('button', { name: 'Kurumu oluştur' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const [adres, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(adres).toBe('/api/platform/kurumlar');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      ad: 'Atlas Dershanesi',
      tur: 'kurum',
      telefon: '+905321234567',
      rol: 'yonetici',
    });
    expect(await screen.findByText(/yeni bir hesap açıldı/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kurum sayfasını aç' })).toHaveAttribute(
      'href',
      '/kurumlar/0197c9c0-0000-7000-8000-000000000001',
    );
  });

  it('e-posta yöntemiyle kurum oluşturulur: gövdede yalnız e-posta vardır', async () => {
    const fetchMock = sahteApi({
      kurum: { id: '0197c9c0-0000-7000-8000-000000000003', ad: 'Ege Dershanesi' },
      sahip_yeni_kullanici: true,
    });
    ac();
    await userEvent.type(screen.getByLabelText('Kurum adı'), 'Ege Dershanesi');
    await userEvent.selectOptions(screen.getByLabelText('Giriş yöntemi'), 'eposta');
    const dugme = screen.getByRole('button', { name: 'Kurumu oluştur' });
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin e-postası/), 'bozuk');
    expect(dugme).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(/Atanacak kişinin e-postası/));
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin e-postası/), 'Mudur@Ornek.com');
    await userEvent.click(dugme);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    const govde = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(govde).toMatchObject({ ad: 'Ege Dershanesi', eposta: 'mudur@ornek.com' });
    expect(govde).not.toHaveProperty('telefon');
  });

  it('bireysel kurumda rol seçimi kapanır ve sahip gönderilir', async () => {
    const fetchMock = sahteApi({
      kurum: { id: '0197c9c0-0000-7000-8000-000000000002', ad: 'Ayşe Hoca' },
      sahip_yeni_kullanici: false,
    });
    ac();
    await userEvent.type(screen.getByLabelText('Kurum adı'), 'Ayşe Hoca');
    await userEvent.selectOptions(screen.getByLabelText('Kurum türü'), 'bireysel');
    expect(screen.getByLabelText('Atanacak kişinin rolü')).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin telefonu/), '+905321234567');
    await userEvent.click(screen.getByRole('button', { name: 'Kurumu oluştur' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(init.body as string)).toMatchObject({ tur: 'bireysel', rol: 'sahip' });
  });

  it('api hatası Türkçe gösterilir (telefon geçersiz)', async () => {
    sahteApi({ error: { code: 'gecersiz_telefon', message: 'x' } }, 400);
    ac();
    await userEvent.type(screen.getByLabelText('Kurum adı'), 'Atlas');
    await userEvent.type(screen.getByLabelText(/Atanacak kişinin telefonu/), '1234567');
    await userEvent.click(screen.getByRole('button', { name: 'Kurumu oluştur' }));
    expect(
      await screen.findByText(/Girilen bilgilerde eksik|Telefon numarası geçersiz|geçersiz/i),
    ).toBeInTheDocument();
  });
});
