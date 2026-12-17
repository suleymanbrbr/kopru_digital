import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GirisAkisi } from './giris-akisi';

const kodIste = vi.fn();
const epostaKodIste = vi.fn();
vi.mock('@/oturum/saglayici', () => ({
  useOturum: () => ({
    kodIste,
    kodDogrula: vi.fn(),
    epostaKodIste,
    epostaKodDogrula: vi.fn(),
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

describe('GirisAkisi', () => {
  beforeEach(() => {
    kodIste.mockReset();
    epostaKodIste.mockReset();
  });

  it('gecersiz numarada hata gosterir ve kod istemez', async () => {
    render(<GirisAkisi denemeIpucu={false} />);
    await userEvent.type(screen.getByLabelText('Telefon numaran'), '123');
    await userEvent.click(screen.getByRole('button', { name: 'Kod gönder' }));
    expect(await screen.findByText(/Geçerli bir cep telefonu/)).toBeInTheDocument();
    expect(kodIste).not.toHaveBeenCalled();
  });

  it('numarayi bicimlendirir ve gecerliyse kod ekranina gecer', async () => {
    kodIste.mockResolvedValue({ yenidenSn: 30 });
    render(<GirisAkisi denemeIpucu />);
    const girdi = screen.getByLabelText('Telefon numaran');
    await userEvent.type(girdi, '5321234567');
    expect(girdi).toHaveValue('532 123 45 67');
    expect(screen.getByText(/Deneme ortamındasın/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Kod gönder' }));
    await waitFor(() => {
      expect(kodIste).toHaveBeenCalledWith('532 123 45 67');
    });
    expect(await screen.findByText(/numarasına 6 haneli bir kod gönderdik/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Yeni kod için 30 sn bekle/ })).toBeDisabled();
  });

  it('e-posta kapaliyken yontem secici gosterilmez', () => {
    render(<GirisAkisi denemeIpucu={false} />);
    expect(screen.queryByRole('tab', { name: 'E-posta' })).not.toBeInTheDocument();
  });

  it('e-posta aciksa sekme secilir, adres kucuk harfe cevrilip kod istenir, kod ekranina gecilir', async () => {
    epostaKodIste.mockResolvedValue({ yenidenSn: 60 });
    render(<GirisAkisi denemeIpucu={false} epostaAcik />);
    const telefonSekmesi = screen.getByRole('tab', { name: 'Telefon' });
    expect(telefonSekmesi).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(screen.getByRole('tab', { name: 'E-posta' }));
    expect(screen.getByRole('tab', { name: 'E-posta' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.type(screen.getByLabelText('E-posta adresin'), ' Hoca@Ornek.com ');
    await userEvent.click(screen.getByRole('button', { name: 'Kod gönder' }));
    await waitFor(() => {
      expect(epostaKodIste).toHaveBeenCalledWith('hoca@ornek.com');
    });
    expect(kodIste).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/hoca@ornek.com adresine 6 haneli bir kod gönderdik/),
    ).toBeInTheDocument();
    expect(screen.getByText('E-postana gelen 6 haneli kodu gir')).toBeInTheDocument();
  });

  it('gecersiz e-postada hata gosterir ve kod istemez; ok tuslariyla sekme degisir', async () => {
    render(<GirisAkisi denemeIpucu={false} epostaAcik />);
    screen.getByRole('tab', { name: 'Telefon' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'E-posta' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.type(screen.getByLabelText('E-posta adresin'), 'bozuk');
    await userEvent.click(screen.getByRole('button', { name: 'Kod gönder' }));
    expect(await screen.findByText(/Geçerli bir e-posta adresi gir/)).toBeInTheDocument();
    expect(epostaKodIste).not.toHaveBeenCalled();
  });
});
