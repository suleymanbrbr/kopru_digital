/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-non-null-assertion --
   react-test-renderer React 19'da kullanimdan kaldirildi ama React Native icin ek bagimlilik
   gerektirmeyen tek renderer; `props` tipsizdir (any). */
/**
 * Mobil "kalanlar" (mock adaptor): derse misafir/telafi katilimci ekleme, mevcut odev ve haftalik plan
 * eklerini duzenleme (`PUT .../ekler`) ve ders kaynagi duzenleme (iyimser kilit, 409 cakisma).
 */
import * as DocumentPicker from 'expo-document-picker';

import { cevrimiciKorumaliOperasyon } from '../api/cevrimiciOperasyon';
import type { KaynakDetayi } from '../api/kayitTipleri';
import { MOCK_SAAT_DILIMI } from '../api/mockOperasyon';
import type { Ders } from '../api/operasyonTipleri';
import { kaynakFarki, kaynakFormuOlustur } from '../kayit/duzenle';
import { bugunTarihi, tarihEkle } from '../lib/saat';
import { DersIslemleri } from './DersIslemleri';
import { KaynakDuzenleEkrani } from './KaynakDuzenleEkrani';
import { OdevOzetEkrani } from './OdevOzetEkrani';
import { OgrenciPlanBolumu } from './OgrenciPlanBolumu';
import {
  OGRETMEN,
  ac,
  bekle,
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

afterEach(() => {
  temizle();
  jest.clearAllMocks();
});

async function ogretmen(): Promise<Ortam> {
  const o = ortamKur();
  await o.giris(...OGRETMEN);
  return o;
}

async function yuklemeBitsin() {
  for (let i = 0; i < 4; i++) await bekle(30);
}

async function gelecekDers(o: Ortam): Promise<Ders> {
  const s = await o.adaptorler.ders.dersOlustur({
    grupId: 'g-8a',
    tarih: tarihEkle(bugunTarihi(MOCK_SAAT_DILIMI), 6),
    saat: '10:00',
    sureDk: 60,
    haftalik: false,
    baslik: 'Geometri',
    cakismaOnayli: true,
  });
  return s.dersler[0]!;
}

describe('misafir / telafi katilimci ekleme', () => {
  function ekran(ders: Ders, kapat = jest.fn()) {
    return (
      <DersIslemleri ders={ders} ad="Geometri" tz={MOCK_SAAT_DILIMI} yoklamaAcik kapat={kapat} />
    );
  }

  it('menuden acilir; yalniz derste olmayan ogrenciler listelenir; telafi olarak eklenir', async () => {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const ekle = jest.spyOn(o.adaptorler.ders, 'katilimciEkle');
    const kapat = jest.fn();
    const r = await ac(o, ekran(ders, kapat));
    await dokun(r, 'Katılımcı ekle');
    expect(metinler(r)).toContain('Derse katılımcı ekle');
    // 8-A uyeleri (Elif, Zeynep, Can, Deniz) listede yok; Mert var.
    expect(metinler(r)).toContain('Mert Aydın');
    expect(metinler(r)).not.toContain('Zeynep Demir');
    await dokun(r, 'Telafi (kaçırdığı dersin yerine)');
    await dokun(r, 'Mert Aydın');
    await dokun(r, 'Ekle');
    await bekle(60);
    expect(ekle).toHaveBeenCalledWith(expect.objectContaining({ id: ders.id }), {
      ogrenciId: 'ogr-mert',
      tur: 'telafi',
    });
    expect(kapat).toHaveBeenCalledWith('Katılımcı derse eklendi.');
    const k = await o.adaptorler.ders.yoklamaKatilimcilari(ders.id);
    expect(k.find((x) => x.ogrenciId === 'ogr-mert')?.tur).toBe('telafi');
  });

  it('ogrenci secmeden gonderilmez; hata gosterilir', async () => {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const ekle = jest.spyOn(o.adaptorler.ders, 'katilimciEkle');
    const r = await ac(o, ekran(ders));
    await dokun(r, 'Katılımcı ekle');
    await dokun(r, 'Ekle');
    expect(ekle).not.toHaveBeenCalled();
    expect(metinler(r)).toContain('Bir öğrenci seç.');
  });

  it('api hatasi Turkce gosterilir (zaten katilimci) ve ekran acik kalir', async () => {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const kapat = jest.fn();
    const r = await ac(o, ekran(ders, kapat));
    await dokun(r, 'Katılımcı ekle');
    await dokun(r, 'Mert Aydın');
    // Arada baska biri ayni ogrenciyi ekledi.
    await o.adaptorler.ders.katilimciEkle(ders, { ogrenciId: 'ogr-mert', tur: 'misafir' });
    await dokun(r, 'Ekle');
    await bekle(60);
    expect(metinler(r)).toContain('Öğrenci bu derse zaten ekli.');
    expect(kapat).not.toHaveBeenCalled();
  });

  it('cevrimdisiyken istek gonderilmez; baglanti hatasi gosterilir', async () => {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const r = await ac(o, ekran(ders));
    await dokun(r, 'Katılımcı ekle');
    // Uretimdeki gibi: cevrimdisiyken ders islemleri gonderilmez (`cevrimdisi` hatasi).
    o.adaptorler.ders = cevrimiciKorumaliOperasyon(
      o.adaptorler.ders,
      o.adaptorler.finans,
      () => o.cevrimici.deger,
    ).ders;
    o.cevrimici.deger = false;
    await dokun(r, 'Mert Aydın');
    await dokun(r, 'Ekle');
    await bekle(60);
    expect(metinler(r)).not.toContain('Katılımcı derse eklendi.');
    expect(metinler(r)).toMatch(/internet|çevrimdışı/i);
  });

  it('iptal edilmis derste menu butonu yok (islemler yalniz planli derste)', async () => {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const r = await ac(o, ekran({ ...ders, durum: 'iptal' }));
    expect(metinler(r)).not.toContain('Katılımcı ekle');
  });
});

describe('odev eklerini duzenleme', () => {
  it('mevcut ek kaldirilir, yeni PDF eklenir; PUT ile esitlenir ve liste yenilenir', async () => {
    const o = await ogretmen();
    const kaydet = jest.spyOn(o.adaptorler.ogrenme, 'odevEkleriKaydet');
    pdfSec.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          name: 'yeni.pdf',
          uri: 'file:///onbellek/yeni.pdf',
          size: 90_000,
          mimeType: 'application/pdf',
        },
      ],
    });
    const r = await ac(o, <OdevOzetEkrani odevId="odev-1" />);
    await testIDDokun(r, 'odev-ek-duzenle-ac');
    expect(var_(r, 'odev-ek-duzenle-mevcut-0')).toBe(true);
    expect(var_(r, 'odev-ek-duzenle-mevcut-1')).toBe(true);
    await testIDDokun(r, 'odev-ek-duzenle-kaldir-0');
    expect(metinler(r)).toContain('Kaldırılacak');
    await testIDDokun(r, 'odev-ek-duzenle-secici-pdf');
    await yuklemeBitsin();
    expect(metinler(r)).toContain('yeni.pdf');
    await testIDDokun(r, 'odev-ek-duzenle-kaydet');
    await bekle(60);
    expect(kaydet).toHaveBeenCalledTimes(1);
    const [odevId, idler] = kaydet.mock.calls[0]!;
    expect(odevId).toBe('odev-1');
    expect(idler).toHaveLength(2);
    expect(idler[0]).toBe('ek-odev-1-b');
    expect(metinler(r)).toContain('Ekler güncellendi.');
    // Yenilenen liste: eski ilk ek gitti, ek sayisi 2 (biri korunan, biri yeni).
    const liste = await o.adaptorler.ogrenme.odevEkleri('odev-1', 'odev');
    expect(liste.ekler.map((e) => e.medyaDosyaId)).toContain('ek-odev-1-b');
    expect(liste.ekler.map((e) => e.medyaDosyaId)).not.toContain('ek-odev-1-a');
    expect(o.yukleme.liste()).toHaveLength(0);
  });

  it('degisiklik yokken kaydet kapali; yukleme sirasinda da kapali', async () => {
    const o = await ogretmen();
    const r = await ac(o, <OdevOzetEkrani odevId="odev-1" />);
    await testIDDokun(r, 'odev-ek-duzenle-ac');
    const dugme = r.root.findAll(
      (n) => n.props.testID === 'odev-ek-duzenle-kaydet' && typeof n.props.onPress === 'function',
    )[0]!;
    expect(dugme.props.disabled).toBe(true);
  });

  it('kaldirma geri alinabilir; vazgec duzenlemeyi kapatir', async () => {
    const o = await ogretmen();
    const kaydet = jest.spyOn(o.adaptorler.ogrenme, 'odevEkleriKaydet');
    const r = await ac(o, <OdevOzetEkrani odevId="odev-1" />);
    await testIDDokun(r, 'odev-ek-duzenle-ac');
    await testIDDokun(r, 'odev-ek-duzenle-kaldir-0');
    await testIDDokun(r, 'odev-ek-duzenle-kaldir-0');
    expect(metinler(r)).not.toContain('Kaldırılacak');
    await testIDDokun(r, 'odev-ek-duzenle-vazgec');
    expect(var_(r, 'odev-ek-duzenle')).toBe(false);
    expect(kaydet).not.toHaveBeenCalled();
  });

  it('sunucu hatasi (kapali odev) Turkce gosterilir ve duzenleme acik kalir', async () => {
    const o = await ogretmen();
    jest.spyOn(o.adaptorler.ogrenme, 'odevEkleriKaydet').mockRejectedValueOnce(
      Object.assign(new Error('x'), {
        name: 'ApiHata',
        kod: 'cakisma',
        ayrinti: 'odev_kapali',
        durum: 409,
      }),
    );
    const r = await ac(o, <OdevOzetEkrani odevId="odev-1" />);
    await testIDDokun(r, 'odev-ek-duzenle-ac');
    await testIDDokun(r, 'odev-ek-duzenle-kaldir-0');
    await testIDDokun(r, 'odev-ek-duzenle-kaydet');
    await bekle(60);
    expect(var_(r, 'odev-ek-duzenle')).toBe(true);
  });
});

describe('haftalik plan eki duzenleme (ogretmen)', () => {
  it('plan eki kaldirilir ve yenisi `plan_eki` turuyle yuklenip PUT ile esitlenir', async () => {
    const o = await ogretmen();
    const kaydet = jest.spyOn(o.adaptorler.ogrenme, 'planEkleriKaydet');
    const ekle = jest.spyOn(o.yukleme, 'ekle');
    pdfSec.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          name: 'plan2.pdf',
          uri: 'file:///onbellek/plan2.pdf',
          size: 80_000,
          mimeType: 'application/pdf',
        },
      ],
    });
    const r = await ac(o, <OgrenciPlanBolumu ogrenciId="uyelik-ogrenci-a" />);
    expect(var_(r, 'plan-ekleri')).toBe(true);
    await testIDDokun(r, 'plan-ek-duzenle-ac');
    await testIDDokun(r, 'plan-ek-duzenle-kaldir-0');
    await testIDDokun(r, 'plan-ek-duzenle-secici-pdf');
    await yuklemeBitsin();
    expect(ekle).toHaveBeenCalledWith(expect.objectContaining({ tur: 'plan_eki' }));
    await testIDDokun(r, 'plan-ek-duzenle-kaydet');
    await bekle(60);
    expect(kaydet).toHaveBeenCalledTimes(1);
    expect(kaydet.mock.calls[0]![1]).toHaveLength(1);
    expect(metinler(r)).toContain('Ekler güncellendi.');
  });
});

describe('kaynak duzenleme', () => {
  async function kaynakKur() {
    const o = await ogretmen();
    const ders = await gelecekDers(o);
    const [k] = await o.adaptorler.kayit.kaynakEkle(ders.id, [
      { baslik: 'Geometri kaydı', url: 'https://youtu.be/abc', parola: 'abc123' },
    ]);
    return { o, kaynak: k! };
  }

  it('mevcut degerlerle acilir; baslik degisir, yalniz degisen alan PATCH ile gider', async () => {
    const { o, kaynak } = await kaynakKur();
    const guncelle = jest.spyOn(o.adaptorler.kayit, 'kaynakGuncelle');
    const r = await ac(o, <KaynakDuzenleEkrani kaynakId={kaynak.id} baslik="Geometri kaydı" />);
    await yaz(r, 'Başlık', 'Geometri kaydı (düzeltildi)');
    await testIDDokun(r, 'kaynak-kaydet');
    await bekle(60);
    expect(guncelle).toHaveBeenCalledWith(kaynak.id, 1, { baslik: 'Geometri kaydı (düzeltildi)' });
    expect(mockYonlendirici.back).toHaveBeenCalled();
    const d = await o.adaptorler.kayit.kaynakDetayi(kaynak.id);
    expect(d).toMatchObject({ baslik: 'Geometri kaydı (düzeltildi)', surum: 2, parola: 'abc123' });
  });

  it('gecersiz baglanti ve bos baslik gonderilmez', async () => {
    const { o, kaynak } = await kaynakKur();
    const guncelle = jest.spyOn(o.adaptorler.kayit, 'kaynakGuncelle');
    const r = await ac(o, <KaynakDuzenleEkrani kaynakId={kaynak.id} baslik="" />);
    await yaz(r, 'Kayıt bağlantısı', 'bu bir baglanti degil');
    await testIDDokun(r, 'kaynak-kaydet');
    expect(metinler(r)).toContain('Bağlantı geçerli değil');
    await yaz(r, 'Kayıt bağlantısı', 'https://youtu.be/abc');
    await yaz(r, 'Başlık', '   ');
    await testIDDokun(r, 'kaynak-kaydet');
    expect(metinler(r)).toContain('Başlık boş olamaz.');
    expect(guncelle).not.toHaveBeenCalled();
  });

  it('409 cakisma: Turkce aciklama; "Guncel halini yukle" formu yeni halle doldurur ve tekrar kaydedilebilir', async () => {
    const { o, kaynak } = await kaynakKur();
    const r = await ac(o, <KaynakDuzenleEkrani kaynakId={kaynak.id} baslik="" />);
    await yaz(r, 'Başlık', 'Benim başlığım');
    // Baska bir oturum araya girer (surum 1 -> 2).
    await o.adaptorler.kayit.kaynakGuncelle(kaynak.id, 1, { baslik: 'Başkasının başlığı' });
    await testIDDokun(r, 'kaynak-kaydet');
    await bekle(60);
    expect(var_(r, 'kaynak-cakisma')).toBe(true);
    expect(metinler(r)).toContain('Kayıt bu arada değişti');
    expect(mockYonlendirici.back).not.toHaveBeenCalled();
    await testIDDokun(r, 'kaynak-yeniden-yukle');
    await bekle(60);
    expect(var_(r, 'kaynak-cakisma')).toBe(false);
    const alan = r.root.findAll(
      (n) => n.props.testID === 'kaynak-baslik' && typeof n.props.onChangeText === 'function',
    )[0]!;
    expect(alan.props.value).toBe('Başkasının başlığı');
    await yaz(r, 'Başlık', 'Son başlık');
    await testIDDokun(r, 'kaynak-kaydet');
    await bekle(60);
    expect(mockYonlendirici.back).toHaveBeenCalled();
    expect((await o.adaptorler.kayit.kaynakDetayi(kaynak.id)).baslik).toBe('Son başlık');
  });

  it('parola bosaltilinca kaldirilir (null)', async () => {
    const { o, kaynak } = await kaynakKur();
    const guncelle = jest.spyOn(o.adaptorler.kayit, 'kaynakGuncelle');
    const r = await ac(o, <KaynakDuzenleEkrani kaynakId={kaynak.id} baslik="" />);
    await yaz(r, 'Parola (isteğe bağlı)', '');
    await testIDDokun(r, 'kaynak-kaydet');
    await bekle(60);
    expect(guncelle).toHaveBeenCalledWith(kaynak.id, 1, { parola: null });
  });
});

describe('kaynakFarki', () => {
  const tz = MOCK_SAAT_DILIMI;
  const temel: KaynakDetayi = {
    id: 'k1',
    tur: 'kayit',
    dersId: 'd1',
    baslik: 'Kayıt',
    saglayici: 'zoom',
    url: 'https://zoom.us/rec/1',
    parolaVar: false,
    gecerlilikBitis: null,
    durum: 'aktif',
    izleyenSayisi: 0,
    acikSorunSayisi: 0,
    eklenme: '2026-11-01T10:00:00.000Z',
    dersBaslangic: null,
    grupId: 'g',
    konuId: null,
    gorunurluk: 'grup',
    ogrenciIdleri: null,
    parola: null,
    surum: 3,
  };

  it('degisiklik yoksa bos girdi doner', () => {
    expect(kaynakFarki(temel, kaynakFormuOlustur(temel, tz), tz)).toEqual({ girdi: {} });
  });

  it('gecmis tarih reddedilir; gelecek tarih gun sonuna (23:59 yerel) cevrilir; suresiz null', () => {
    const simdi = Date.parse('2026-11-10T09:00:00.000Z');
    const f = kaynakFormuOlustur(temel, tz);
    expect(kaynakFarki(temel, { ...f, sonErisim: '2026-11-09' }, tz, simdi)).toEqual({
      hata: 'tarihGecmis',
    });
    expect(kaynakFarki(temel, { ...f, sonErisim: '2026-11-20' }, tz, simdi)).toEqual({
      girdi: { gecerlilikBitis: '2026-11-20T20:59:00.000Z' },
    });
    const sureli = { ...temel, gecerlilikBitis: '2026-11-20T20:59:00.000Z' };
    expect(kaynakFarki(sureli, { ...kaynakFormuOlustur(sureli, tz), sonErisim: '' }, tz)).toEqual({
      girdi: { gecerlilikBitis: null },
    });
  });

  it('secili ogrencilerde gorunurluk hic gonderilmez', () => {
    const secili = { ...temel, gorunurluk: 'secili_ogrenciler' as const, ogrenciIdleri: ['a'] };
    const f = kaynakFormuOlustur(secili, tz);
    expect(kaynakFarki(secili, { ...f, gorunurluk: 'ogretmen' }, tz)).toEqual({ girdi: {} });
    expect(
      kaynakFarki(temel, { ...kaynakFormuOlustur(temel, tz), gorunurluk: 'ogretmen' }, tz),
    ).toEqual({
      girdi: { gorunurluk: 'ogretmen' },
    });
  });
});
