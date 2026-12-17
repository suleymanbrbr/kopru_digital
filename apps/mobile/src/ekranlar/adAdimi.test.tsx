/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access --
   react-test-renderer React 19'da kullanimdan kaldirildi ama React Native icin tek renderer. */
/**
 * Ilk giris ad adimi (Ö3): adi olmayan kullanici adini girer; kisa ad reddedilir; ayni uc
 * (`adGuncelle`) ile oturum durumundaki ad dolar (Stack.Protected sonraki adima tasir).
 */
import { t } from '@kopru/i18n';

import { AdAdimi } from './AdAdimi';
import { OGRENCI, ac, dokun, metinler, ortamKur, temizle, yaz, type Ortam } from './testYardimcisi';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), navigate: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../tema/TemaSaglayici', () => ({
  useTema: () => ({
    sema: 'acik',
    renkler: require('../tema/degiskenler').etkinRenkler('acik', null),
  }),
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: () => () => undefined },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

afterEach(temizle);

async function adsizGiris(): Promise<Ortam> {
  const o = ortamKur();
  await o.giris(...OGRENCI);
  const { oturum } = o.servisler;
  const d = oturum.depo.al();
  if (d.asama !== 'giris') throw new Error('giris bekleniyordu');
  oturum.depo.ayarla({ kullanici: { ...d.kullanici, adSoyad: '' } });
  return o;
}

describe('AdAdimi', () => {
  it('baslik ve aciklamayi gosterir', async () => {
    const o = await adsizGiris();
    const r = await ac(o, <AdAdimi />);
    expect(metinler(r)).toContain(t('adAdimi.baslik'));
  });

  it('kisa adi reddeder, gecerli adi kaydeder ve oturum adini doldurur', async () => {
    const o = await adsizGiris();
    const r = await ac(o, <AdAdimi />);

    await yaz(r, t('adAdimi.etiket'), 'A');
    await dokun(r, t('adAdimi.devam'));
    expect(metinler(r)).toContain(t('adAdimi.kisa'));
    const once = o.servisler.oturum.depo.al();
    expect(once.asama === 'giris' && once.kullanici.adSoyad).toBe('');

    await yaz(r, t('adAdimi.etiket'), '  Ayşe Kaya ');
    await dokun(r, t('adAdimi.devam'));
    const sonra = o.servisler.oturum.depo.al();
    expect(sonra.asama === 'giris' && sonra.kullanici.adSoyad).toBe('Ayşe Kaya');
  });
});
