import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Karakter } from './karakter';

import { karakterIcerigi } from '@/lib/karakter/katman';
import { KATMANLAR } from '@/lib/karakter/katmanlar.generated';
import { KARAKTER_SEVINC_OLAYI } from '@/lib/motivasyon/xp';

afterEach(() => {
  vi.useRealTimers();
});

describe('Karakter', () => {
  it('erisilebilir ad "{tur}, aşama {n}" bicimindedir', () => {
    render(<Karakter tur="dinamo" asama={2} />);
    expect(screen.getByRole('img', { name: 'Dinamo, aşama 2' })).toBeTruthy();
  });

  it('kuşanılan kozmetik karakterin ustune cizilir ve ad guncellenir', () => {
    const { container, rerender } = render(<Karakter tur="kivilcim" asama={3} />);
    expect(container.querySelector('[data-testid="kusanim-sapka"]')).toBeNull();

    rerender(
      <Karakter
        tur="kivilcim"
        asama={3}
        kusanilan={[{ slot: 'sapka', kod: 'sapka_kasket' }]}
        kozmetikAdlari={['Kasket']}
      />,
    );
    const katman = container.querySelector('[data-testid="kusanim-sapka"]');
    expect(katman?.getAttribute('data-kozmetik')).toBe('sapka_kasket');
    expect(screen.getByRole('img', { name: 'Kıvılcım, aşama 3, takılı: Kasket' })).toBeTruthy();
  });

  it('her tur x asama x kozmetik katmani bos olmayan SVG uretir', () => {
    for (const tur of ['kivilcim', 'dinamo', 'sedir'] as const) {
      for (const asama of [1, 2, 3, 4, 5] as const) {
        const cipl = karakterIcerigi(KATMANLAR, { tur, asama });
        for (const kod of Object.keys(KATMANLAR.kozmetik)) {
          const z = KATMANLAR.kozmetik[kod];
          const giyili = karakterIcerigi(KATMANLAR, {
            tur,
            asama,
            kusanilan: [{ slot: z?.yuva ?? '', kod }],
          });
          // Kivilcim yumurtasinda goz olmadigi icin gozluk katmani bilerek bos.
          if (z?.yuva === 'gozluk' && tur === 'kivilcim' && asama === 1) continue;
          expect(giyili.length, `${tur}-${String(asama)} ${kod}`).toBeGreaterThan(cipl.length);
        }
      }
    }
  });

  it('canli degilken XP olayina tepki vermez; canliyken ziplar ve sonra durur', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Karakter tur="sedir" asama={2} />);
    const ham = () => container.querySelector('.karakter-hareket');
    act(() => {
      window.dispatchEvent(new CustomEvent(KARAKTER_SEVINC_OLAYI, { detail: { kutlama: false } }));
    });
    expect(ham()?.getAttribute('data-sevinc')).toBe('false');

    rerender(<Karakter tur="sedir" asama={2} canli />);
    expect(ham()?.getAttribute('data-nefes')).toBe('true');
    act(() => {
      window.dispatchEvent(new CustomEvent(KARAKTER_SEVINC_OLAYI, { detail: { kutlama: false } }));
    });
    expect(ham()?.getAttribute('data-sevinc')).toBe('true');
    expect(ham()?.getAttribute('data-ruh-hali')).toBe('mutlu');
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(ham()?.getAttribute('data-sevinc')).toBe('false');
    expect(ham()?.getAttribute('data-ruh-hali')).toBe('normal');
  });

  it('seviye atlama olayi kutlama ifadesini acar', () => {
    const { container } = render(<Karakter tur="sedir" asama={4} canli />);
    act(() => {
      window.dispatchEvent(new CustomEvent(KARAKTER_SEVINC_OLAYI, { detail: { kutlama: true } }));
    });
    expect(container.querySelector('.karakter-hareket')?.getAttribute('data-ruh-hali')).toBe(
      'kutlama',
    );
  });
});
