import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UyelerKarti } from './kurum-uyeler';

import { RolSaglayici } from '@/lib/oturum';

const KURUM = '0197c9c0-0000-7000-8000-0000000000aa';
const UYE = '0197c9c0-0000-7000-8000-0000000000bb';

const liste = {
  uyelikler: [
    {
      uyelik_id: UYE,
      kullanici_id: '0197c9c0-0000-7000-8000-0000000000cc',
      rol: 'ogretmen',
      durum: 'aktif',
      gorunen_ad: 'Mehmet Hoca',
      telefon_maskeli: '+90 *** *** 45 67',
      eposta_maskeli: null,
      created_at: '2026-12-01T10:00:00.000Z',
    },
  ],
  sonraki_imlec: null,
};

function kur(rol: 'destek' | 'yonetici') {
  const cagrilar: { adres: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((adres: string, init?: RequestInit) => {
      cagrilar.push({ adres, ...(init ? { init } : {}) });
      const govde = init?.method === 'PUT' ? { uyelik_id: UYE } : liste;
      return Promise.resolve(new Response(JSON.stringify(govde), { status: 200 }));
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RolSaglayici value={rol}>
        <UyelerKarti kurumId={KURUM} onTaklit={vi.fn()} />
      </RolSaglayici>
    </QueryClientProvider>,
  );
  return cagrilar;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UyelerKarti (platform üye yönetimi)', () => {
  it('destek rolü yalnız okur: ekle/rol/pasifleştir/çıkar düğmeleri yok', async () => {
    kur('destek');
    expect(await screen.findByText('Mehmet Hoca')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Üye ekle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pasifleştir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Çıkar/ })).not.toBeInTheDocument();
  });

  it('yönetici e-postayla üye ekler: gövdede telefon yok, e-posta küçük harfle gider', async () => {
    const cagrilar = kur('yonetici');
    await userEvent.click(await screen.findByRole('button', { name: 'Üye ekle' }));
    await userEvent.selectOptions(screen.getByLabelText('Giriş yöntemi'), 'eposta');
    const ekle = screen.getByRole('button', { name: 'Üyeyi ekle' });
    await userEvent.type(screen.getByLabelText('E-posta'), 'Hoca@Ornek.com');
    await userEvent.type(screen.getByLabelText(/Neden/), 'Yeni dönem kadro ataması yapıldı');
    await userEvent.click(ekle);
    await waitFor(() => {
      expect(cagrilar.some((c) => c.init?.method === 'POST')).toBe(true);
    });
    const post = cagrilar.find((c) => c.init?.method === 'POST');
    expect(post?.adres).toBe(`/api/platform/kurumlar/${KURUM}/uyelikler`);
    const govde = JSON.parse(post?.init?.body as string) as Record<string, unknown>;
    expect(govde).toMatchObject({ eposta: 'hoca@ornek.com', rol: 'ogretmen' });
    expect(govde).not.toHaveProperty('telefon');
  });

  it('yönetici: pasifleştirme nedenle birlikte PUT .../durum olarak gider', async () => {
    const cagrilar = kur('yonetici');
    await userEvent.click(await screen.findByRole('button', { name: 'Pasifleştir: Mehmet Hoca' }));
    const onay = screen.getByRole('button', { name: 'Pasifleştir' });
    expect(onay).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Neden/), 'Dönem sonu izin nedeniyle askıya alındı');
    await userEvent.click(onay);
    await waitFor(() => {
      expect(cagrilar.some((c) => c.init?.method === 'PUT')).toBe(true);
    });
    const put = cagrilar.find((c) => c.init?.method === 'PUT');
    expect(put?.adres).toBe(`/api/platform/kurumlar/${KURUM}/uyelikler/${UYE}/durum`);
    expect(JSON.parse(put?.init?.body as string)).toEqual({
      durum: 'askida',
      neden: 'Dönem sonu izin nedeniyle askıya alındı',
    });
  });

  it('yönetici: rol değiştirme yalnız kadro rollerini sunar (mevcut rol hariç)', async () => {
    kur('yonetici');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Rolü değiştir: Mehmet Hoca' }),
    );
    const secenekler = within(screen.getByLabelText('Yeni rol'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(secenekler).toEqual(expect.arrayContaining(['Kurum sahibi', 'Yönetici']));
    expect(secenekler).not.toContain('Öğretmen');
  });
});
