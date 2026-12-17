/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment --
   react-test-renderer React 19'da kullanimdan kaldirildi ama React Native icin ek bagimlilik
   gerektirmeyen tek renderer; `props` tipsizdir (any). */
/** Giris ekrani: Telefon / E-posta secimi ve e-posta kodu akisi (mock adaptor). */
import Giris from '../app/(auth)/giris';
import Kod from '../app/(auth)/kod';
import { ac, bekle, dokun, etiketVarMi, metinler, ortamKur, temizle, yaz } from './testYardimcisi';

const mockYonlendirici = {
  push: jest.fn(),
  back: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  canGoBack: () => true,
};
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockYonlendirici,
  useLocalSearchParams: () => mockParams,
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

/** Test ortami `davet` yoneticisi kurmaz; giris ekrani yalniz bekleyen davet olup olmadigini okur. */
function ortam() {
  const o = ortamKur();
  Object.assign(o.servisler, {
    davet: { durum: { kullan: (sec: (d: { asama: string }) => unknown) => sec({ asama: 'yok' }) } },
  });
  return o;
}

afterEach(() => {
  temizle();
  jest.clearAllMocks();
  mockParams = {};
});

describe('giris ekrani: Telefon / E-posta', () => {
  it('e-posta secenegi yalniz sunucu e-postayi destekliyorsa gorunur', async () => {
    const o = ortam();
    jest.spyOn(o.adaptorler.auth, 'girisYontemleri').mockResolvedValue({ eposta: false });
    const r = await ac(o, <Giris />);
    expect(etiketVarMi(r, 'E-posta')).toBe(false);
    expect(metinler(r)).toContain('Telefon numaran');
  });

  it('e-posta secilince adres istenir; gecersiz adreste kod istenmez, gecerliyle kod ekranina gidilir', async () => {
    const o = ortam();
    const iste = jest.spyOn(o.adaptorler.auth, 'epostaOtpIste');
    const r = await ac(o, <Giris />);
    expect(etiketVarMi(r, 'E-posta')).toBe(true);
    expect(etiketVarMi(r, 'Telefon')).toBe(true);

    await dokun(r, 'E-posta');
    expect(metinler(r)).toContain('E-posta adresinle giriş yap');

    await yaz(r, 'E-posta adresin', 'bozuk');
    await dokun(r, 'Kod gönder');
    expect(metinler(r)).toContain('Geçerli bir e-posta adresi gir');
    expect(iste).not.toHaveBeenCalled();

    await yaz(r, 'E-posta adresin', ' Hoca@Ornek.com ');
    await dokun(r, 'Kod gönder');
    await bekle(120);
    expect(iste).toHaveBeenCalledWith('hoca@ornek.com');
    expect(mockYonlendirici.push).toHaveBeenCalledWith({
      pathname: '/kod',
      params: { eposta: 'hoca@ornek.com', sn: '30' },
    });
  });

  it('kod ekrani e-posta adresini gosterir ve kodu e-posta dogrulamasina yollar', async () => {
    mockParams = { eposta: 'hoca@ornek.com', sn: '30' };
    const o = ortam();
    const dogrula = jest.spyOn(o.adaptorler.auth, 'epostaOtpDogrula');
    const telefonDogrula = jest.spyOn(o.adaptorler.auth, 'otpDogrula');
    const r = await ac(o, <Kod />);
    expect(metinler(r)).toContain('hoca@ornek.com adresine 6 haneli bir kod gönderdik');
    expect(etiketVarMi(r, 'Adresi değiştir')).toBe(true);

    await yaz(r, '6 haneli doğrulama kodu', '123456');
    await bekle(150);
    expect(dogrula).toHaveBeenCalledWith('hoca@ornek.com', '123456');
    expect(telefonDogrula).not.toHaveBeenCalled();
  });
});
