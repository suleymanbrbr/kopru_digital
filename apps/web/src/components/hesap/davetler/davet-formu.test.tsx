import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DavetFormu } from './davet-formu';

vi.mock('@/lib/hesap-istek', () => ({ hesapIstek: vi.fn() }));
import { hesapIstek } from '@/lib/hesap-istek';

function ac() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DavetFormu
        acik
        degisti={vi.fn()}
        kurumId="k1"
        roller={['ogretmen', 'ogrenci']}
        grupSecilebilir={false}
        sonuc={null}
        sonucAyarla={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('DavetFormu (telefona bagli davet, ADR 0012)', () => {
  it('baglanti kanalinda da telefon ya da e-posta zorunlu; bos hedefle istek atilmaz', async () => {
    ac();
    expect(screen.getByLabelText('Telefon')).toBeInTheDocument();
    expect(screen.queryByLabelText('En çok kullanım')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Daveti oluştur' }));
    expect(
      await screen.findByText('Telefon ya da e-postadan en az birini yaz.'),
    ).toBeInTheDocument();
    expect(hesapIstek).not.toHaveBeenCalled();
  });

  it('yalniz e-posta ile baglanti daveti e-posta alaniyla gonderilir', async () => {
    vi.mocked(hesapIstek).mockRejectedValue(new Error('x'));
    ac();
    await userEvent.type(screen.getByLabelText('E-posta (isteğe bağlı)'), 'Hoca@Ornek.com');
    await userEvent.click(screen.getByRole('button', { name: 'Daveti oluştur' }));
    await waitFor(() => {
      expect(hesapIstek).toHaveBeenCalledTimes(1);
    });
    const [, secenek] = vi.mocked(hesapIstek).mock.calls[0] as [string, { govde: object }];
    expect(secenek.govde).toMatchObject({ kanal: 'baglanti', eposta: 'hoca@ornek.com' });
    expect(secenek.govde).not.toHaveProperty('telefon');
  });

  it('gecerli telefonla +90 onekli govde gonderilir, max_kullanim gonderilmez', async () => {
    vi.mocked(hesapIstek).mockRejectedValue(new Error('x'));
    ac();
    await userEvent.type(screen.getByLabelText('Telefon'), '532 123 45 67');
    await userEvent.click(screen.getByRole('button', { name: 'Daveti oluştur' }));
    await waitFor(() => {
      expect(hesapIstek).toHaveBeenCalledTimes(1);
    });
    const [, secenek] = vi.mocked(hesapIstek).mock.calls[0] as [string, { govde: object }];
    expect(secenek.govde).toMatchObject({ kanal: 'baglanti', telefon: '+905321234567' });
    expect(secenek.govde).not.toHaveProperty('max_kullanim');
  });
});
