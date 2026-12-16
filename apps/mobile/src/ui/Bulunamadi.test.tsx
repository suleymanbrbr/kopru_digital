/* eslint-disable @typescript-eslint/no-deprecated, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access --
   react-test-renderer: bkz. ekranlar.test.tsx; jest.mock icinde require tipsizdir. */
import { t } from '@kopru/i18n';
import { act } from 'react';
import { create } from 'react-test-renderer';

import { BulunamadiDurumu } from './Durumlar';

jest.mock('../tema/TemaSaglayici', () => ({
  useTema: () => ({
    sema: 'acik',
    renkler: require('../tema/degiskenler').etkinRenkler('acik', null),
  }),
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

describe('BulunamadiDurumu', () => {
  it('genel hata degil, Turkce "Bulunamadi" metnini gosterir', () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(<BulunamadiDurumu />);
    });
    const metin = JSON.stringify(r.toJSON());
    expect(metin).toContain(t('mobil.durum.bulunamadiBaslik'));
    expect(metin).toContain(t('mobil.durum.bulunamadiAciklama'));
    expect(metin).not.toContain(t('mobil.durum.hataBaslik'));
    act(() => {
      r.unmount();
    });
  });
});
