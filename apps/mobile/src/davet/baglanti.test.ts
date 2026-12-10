import { redirectSystemPath } from '../app/+native-intent';
import { davetYolunaCevir } from './baglanti';

describe('davetYolunaCevir', () => {
  it('https davet baglantisini davet ekranina cevirir', () => {
    expect(davetYolunaCevir('https://app.koprudigital.com/davet/abc_123-X')).toBe(
      '/davet/abc_123-X',
    );
    expect(davetYolunaCevir('https://app.koprudigital.com/davet/abc/?utm=1')).toBe('/davet/abc');
  });
  it('kopru:// derin baglantisiyla ayni yolu uretir', () => {
    expect(davetYolunaCevir('kopru://davet/abc123')).toBe('/davet/abc123');
    expect(davetYolunaCevir('kopru://davet/abc123')).toBe(
      davetYolunaCevir('https://app.koprudigital.com/davet/abc123'),
    );
  });
  it('baska https yollarini kok ekrana gonderir', () => {
    expect(davetYolunaCevir('https://app.koprudigital.com/giris')).toBe('/');
    expect(davetYolunaCevir('https://app.koprudigital.com/davet/')).toBe('/');
    expect(davetYolunaCevir('https://app.koprudigital.com/davet/a/b')).toBe('/');
  });
  it('uygulama ici yollara ve diger kopru:// baglantilarina dokunmaz', () => {
    expect(davetYolunaCevir('/ders/12')).toBe('/ders/12');
    expect(davetYolunaCevir('kopru://ders/12')).toBe('kopru://ders/12');
  });
  it('+native-intent ayni cevirimi yapar', () => {
    expect(
      redirectSystemPath({ path: 'https://app.koprudigital.com/davet/tok1', initial: true }),
    ).toBe('/davet/tok1');
  });
});
