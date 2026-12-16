/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-non-null-assertion --
   react-test-renderer React 19'da kullanimdan kaldirildi ama React Native icin ek bagimlilik
   gerektirmeyen tek renderer; `props` tipsizdir (any). */
/**
 * Ogretmenin odev ve duyuruya dosya eklemesi (PDF + fotograf, yerel moduller sahte) ve ders formunun
 * tarih/saat secicisi. Yukleme mock medya adaptoruyle kalici kuyruktan (izin -> PUT -> tamam -> hazir) gecer.
 */
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { act } from 'react';
import { Alert, Platform } from 'react-native';

import { yerelDenUtc } from '../lib/saat';
import { DersFormu } from './DersFormu';
import { DuyuruYaz } from './duyuru/DuyuruYaz';
import { OdevVerEkrani } from './OdevVerEkrani';
import {
  OGRETMEN,
  ac,
  bekle,
  bul,
  dokun,
  metinler,
  ortamKur,
  temizle,
  testIDDokun,
  var_,
  yaz,
  type Ortam,
} from './testYardimcisi';

const mockYonlendirici = {
  push: jest.fn(),
  back: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
  canGoBack: () => true,
};
jest.mock('expo-router', () => ({
  useRouter: () => mockYonlendirici,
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
jest.mock('../karakter/Companion', () => ({ Companion: () => null }));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));
jest.mock('../foto/hazirla', () => ({
  fotoHazirla: jest.fn(async (uri: string) => ({
    uri: `${uri}.jpg`,
    genislik: 1000,
    yukseklik: 800,
    bayt: 300_000,
    kalite: 0.8,
  })),
}));

const pdfSec = DocumentPicker.getDocumentAsync as jest.Mock;
const galeri = ImagePicker.launchImageLibraryAsync as jest.Mock;

afterEach(() => {
  temizle();
  jest.clearAllMocks();
});

async function ogretmen(): Promise<Ortam> {
  const o = ortamKur();
  await o.giris(...OGRETMEN);
  return o;
}

function pdfDosyasi(ad: string, boyut = 120_000, mimeType = 'application/pdf') {
  return { name: ad, uri: `file:///onbellek/${ad}`, size: boyut, mimeType };
}

/** Kuyruktaki yuklemelerin bitmesini bekler (mock medya gecikmesiz). */
async function yuklemeBitsin() {
  for (let i = 0; i < 4; i++) await bekle(30);
}

describe('Odev ver: dosya ekleri', () => {
  it('PDF secilir, yuklenir ve odev `ekDosyaIdleri` ile olusur', async () => {
    const o = await ogretmen();
    const ver = jest.spyOn(o.adaptorler.ogrenme, 'odevVer');
    const ekle = jest.spyOn(o.yukleme, 'ekle');
    pdfSec.mockResolvedValueOnce({ canceled: false, assets: [pdfDosyasi('soru-seti.pdf')] });
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'konu-alani');
    await testIDDokun(r, 'konu-konu-m-uslu');
    await testIDDokun(r, 'ek-secici-pdf');
    await yuklemeBitsin();
    expect(pdfSec).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/pdf' }));
    expect(metinler(r)).toContain('soru-seti.pdf');
    expect(metinler(r)).toContain('Hazır');
    await dokun(r, 'Ödevi ver');
    expect(ver).toHaveBeenCalledTimes(1);
    const girdi = ver.mock.calls[0]![0];
    expect(girdi.ekDosyaIdleri).toHaveLength(1);
    expect(ekle).toHaveBeenCalledWith(
      expect.objectContaining({ tur: 'odev_eki', mimeTipi: 'application/pdf' }),
    );
    // Basarili kayittan sonra kuyruk temizlenir.
    expect(o.yukleme.liste()).toHaveLength(0);
  });

  it('galeriden fotograf JPEG olarak hazirlanip eklenir', async () => {
    const o = await ogretmen();
    galeri.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///galeri/a.heic', width: 4000, height: 3000 }],
    });
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-foto');
    await yuklemeBitsin();
    expect(metinler(r)).toContain('Fotoğraf 1.jpg');
    expect(o.yukleme.liste()[0]).toMatchObject({ tur: 'odev_eki', mimeTipi: 'image/jpeg' });
  });

  it('galeri acikken yukleniyor gostergesi yalniz fotograf dugmesinde doner', async () => {
    const o = await ogretmen();
    let kapat: (v: unknown) => void = () => undefined;
    galeri.mockReturnValueOnce(new Promise((res) => (kapat = res)));
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-foto');
    const durum = (id: string) =>
      r.root.findAll((n) => n.props.testID === id && n.props.accessibilityState != null)[0]!.props
        .accessibilityState as { busy: boolean; disabled: boolean };
    expect(durum('ek-secici-foto')).toEqual({ busy: true, disabled: true });
    expect(durum('ek-secici-pdf')).toEqual({ busy: false, disabled: true });
    await act(async () => {
      kapat({ canceled: true, assets: null });
    });
    await bekle();
    expect(durum('ek-secici-foto').busy).toBe(false);
  });

  it('tur ve boyut sinirlari web ile ayni metinle reddedilir; kuyruga girmez', async () => {
    const o = await ogretmen();
    pdfSec.mockResolvedValueOnce({
      canceled: false,
      assets: [
        pdfDosyasi('buyuk.pdf', 21 * 1024 * 1024),
        pdfDosyasi('bos.pdf', 0),
        pdfDosyasi('anket.docx', 5000, 'application/msword'),
      ],
    });
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-pdf');
    const m = metinler(r);
    expect(m).toContain('buyuk.pdf: dosya 20 MB sınırını aşıyor.');
    expect(m).toContain('bos.pdf: dosya boş.');
    expect(m).toContain('anket.docx: yalnızca PDF, JPEG, PNG ve WebP eklenebilir.');
    expect(o.yukleme.liste()).toHaveLength(0);
  });

  it('odevde en fazla 10 dosya (web ile ayni); fazlasi reddedilir', async () => {
    const o = await ogretmen();
    pdfSec.mockResolvedValueOnce({
      canceled: false,
      assets: Array.from({ length: 11 }, (_, i) => pdfDosyasi(`d${String(i)}.pdf`)),
    });
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-pdf');
    expect(metinler(r)).toContain('En fazla 10 dosya eklenebilir.');
    expect(o.yukleme.liste()).toHaveLength(10);
  });

  it('secim iptal edilirse hicbir sey olmaz; kaldir dosyayi kuyruktan siler', async () => {
    const o = await ogretmen();
    pdfSec.mockResolvedValueOnce({ canceled: true, assets: null });
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-pdf');
    expect(o.yukleme.liste()).toHaveLength(0);
    pdfSec.mockResolvedValueOnce({ canceled: false, assets: [pdfDosyasi('a.pdf')] });
    await testIDDokun(r, 'ek-secici-pdf');
    await yuklemeBitsin();
    expect(o.yukleme.liste()).toHaveLength(1);
    await testIDDokun(r, 'ek-secici-kaldir-0');
    expect(o.yukleme.liste()).toHaveLength(0);
    expect(var_(r, 'ek-secici-ogesi-0')).toBe(false);
  });

  it('secici acilamazsa hata metni gosterilir', async () => {
    const o = await ogretmen();
    pdfSec.mockRejectedValueOnce(new Error('yok'));
    const r = await ac(o, <OdevVerEkrani />);
    await testIDDokun(r, 'ek-secici-pdf');
    expect(metinler(r)).toContain('Dosya seçici açılamadı. Yeniden dene.');
  });
});

describe('Duyuru yaz: dosya ekleri', () => {
  it('taslak `ekler` (medya kimligi + ad) ile kaydedilir', async () => {
    const o = await ogretmen();
    const taslak = jest.spyOn(o.adaptorler.bildirim, 'duyuruTaslak');
    const ekle = jest.spyOn(o.yukleme, 'ekle');
    pdfSec.mockResolvedValueOnce({ canceled: false, assets: [pdfDosyasi('program.pdf')] });
    const r = await ac(o, <DuyuruYaz />);
    await yaz(r, 'Başlık', 'Sınav programı');
    await act(async () => {
      (bul(r, 'duyuru-govde-girdi').props.onChangeText as (v: string) => void)('Ekte program var.');
    });
    await testIDDokun(r, 'duyuru-hedef-g-8a');
    await testIDDokun(r, 'ek-secici-pdf');
    await yuklemeBitsin();
    expect(metinler(r)).toContain('program.pdf');
    await testIDDokun(r, 'duyuru-taslak-dugme');
    await bekle(60);
    expect(taslak).toHaveBeenCalledTimes(1);
    const g = taslak.mock.calls[0]![0];
    expect(g.ekler).toEqual([{ medya_dosya_id: expect.any(String), ad: 'program.pdf' }]);
    expect(ekle).toHaveBeenCalledWith(expect.objectContaining({ tur: 'duyuru_eki' }));
    expect(mockYonlendirici.replace).toHaveBeenCalled();
  });

  it('yukleme surerken kaydetmeye izin verilmez', async () => {
    const o = await ogretmen();
    const taslak = jest.spyOn(o.adaptorler.bildirim, 'duyuruTaslak');
    // Cevrimdisi: yukleme sirada kalir.
    o.cevrimici.deger = false;
    pdfSec.mockResolvedValueOnce({ canceled: false, assets: [pdfDosyasi('a.pdf')] });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const r = await ac(o, <DuyuruYaz />);
    await yaz(r, 'Başlık', 'Başlık');
    await act(async () => {
      (bul(r, 'duyuru-govde-girdi').props.onChangeText as (v: string) => void)('Metin');
    });
    await testIDDokun(r, 'duyuru-hedef-g-8a');
    await testIDDokun(r, 'ek-secici-pdf');
    await bekle(60);
    expect(metinler(r)).toContain('Dosyalar yükleniyor; bitince kaydedebilirsin.');
    expect(bul(r, 'duyuru-taslak-dugme').props.accessibilityState.disabled).toBe(true);
    expect(taslak).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('Duyuru yaz: dogrulama hatasi', () => {
  it('eksik alanlar icin hata gosterilir ve alanlar duzeltilince kaybolur', async () => {
    const o = await ogretmen();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const r = await ac(o, <DuyuruYaz />);
    await testIDDokun(r, 'duyuru-yayinla-dugme');
    expect(metinler(r)).toContain('Başlık, metin ve alıcı seçimi gerekli.');
    await yaz(r, 'Başlık', 'Başlık');
    expect(metinler(r)).not.toContain('Başlık, metin ve alıcı seçimi gerekli.');
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('Ders formu: tarih ve saat secici', () => {
  it('saat secimi Istanbul saatine gore SS:DD olarak yazilir ve ders o saatte olusur', async () => {
    const o = await ogretmen();
    const olustur = jest.spyOn(o.adaptorler.ders, 'dersOlustur');
    const r = await ac(o, <DersFormu />);
    await dokun(r, 'Elif Kaya · Birebir');
    const alan = r.root.findAll(
      (n) =>
        typeof n.props.accessibilityLabel === 'string' &&
        n.props.accessibilityLabel.startsWith('Saat: ') &&
        typeof n.props.onPress === 'function',
    )[0]!;
    // Erisilebilirlik: etiket ve ipucu var.
    expect(alan.props.accessibilityHint).toBe('Seçiciyi açmak için çift dokun.');
    await dokun(r, alan.props.accessibilityLabel as string);
    const secici = r.root.findAll((n) => (n.type as unknown) === 'DateTimePickerMock')[0]!;
    expect(secici.props.locale).toBe('tr-TR');
    expect(secici.props.is24Hour).toBe(true);
    expect(secici.props.timeZoneName).toBe('Europe/Istanbul');
    // 14:30 Istanbul = 11:30 UTC; cihaz saat diliminden bagimsiz 14:30 yazilmali.
    const gun = new Date().toISOString().slice(0, 10);
    await act(async () => {
      secici.props.onValueChange({ nativeEvent: {} }, new Date(`${gun}T11:30:00Z`));
    });
    expect(metinler(r)).toContain('14:30');
    await dokun(r, 'Haftalık dersleri kaydet');
    expect(olustur.mock.calls[0]?.[0]).toMatchObject({ saat: '14:30' });
  });

  it('tarih secimi kurum gunune cevrilir; bitis tarihi temizlenebilir', async () => {
    const o = await ogretmen();
    const r = await ac(o, <DersFormu />);
    await testIDDokun(r, 'ders-gun');
    const secici = r.root.findAll((n) => (n.type as unknown) === 'DateTimePickerMock')[0]!;
    // 23:30 UTC = ertesi gun 02:30 Istanbul: Istanbul tarihi yazilmali.
    await act(async () => {
      secici.props.onValueChange({ nativeEvent: {} }, new Date('2030-03-09T23:30:00Z'));
    });
    expect(metinler(r)).toContain('10 Mart 2030 Pazar');
    await dokun(r, 'Tamam: Gün');
    expect(r.root.findAll((n) => (n.type as unknown) === 'DateTimePickerMock')).toHaveLength(0);
    // Bitis: baslangic gunuyle acilir, secilince temizle dugmesi gorunur.
    await testIDDokun(r, 'ders-bitis');
    const bitisSecici = r.root.findAll((n) => (n.type as unknown) === 'DateTimePickerMock')[0]!;
    await act(async () => {
      bitisSecici.props.onValueChange({ nativeEvent: {} }, new Date('2030-04-09T09:00:00Z'));
    });
    expect(metinler(r)).toContain('9 Nisan 2030 Salı');
    await dokun(r, 'Bitiş tarihini temizle');
    expect(metinler(r)).toContain('Seçilmedi');
  });

  it('Android: sistem diyalogu Istanbul saat dilimi ve 24 saatle acilir', async () => {
    const eski = Platform.OS;
    Platform.OS = 'android';
    try {
      const o = await ogretmen();
      const r = await ac(o, <DersFormu />);
      await testIDDokun(r, 'ders-saat');
      const open = DateTimePickerAndroid.open as jest.Mock;
      expect(open).toHaveBeenCalledTimes(1);
      expect(open.mock.calls[0]![0]).toMatchObject({
        mode: 'time',
        is24Hour: true,
        timeZoneName: 'Europe/Istanbul',
      });
      // Secilen an kurum saatine cevrilip forma yazilir.
      const gun = new Date().toISOString().slice(0, 10);
      await act(async () => {
        open.mock.calls[0]![0].onValueChange(
          { nativeEvent: {} },
          new Date(yerelDenUtc(gun, '18:05', 'Europe/Istanbul')),
        );
      });
      expect(metinler(r)).toContain('18:05');
    } finally {
      Platform.OS = eski;
    }
  });
});
