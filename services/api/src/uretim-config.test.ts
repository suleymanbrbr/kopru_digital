import { EnvError } from '@kopru/service-kit';
import { describe, expect, it } from 'vitest';

import { loadServiceEnv } from './config.js';

const gecerliUretim = {
  NODE_ENV: 'production',
  BETTER_AUTH_SECRET: 'uretim-icin-uretilmis-sir-0123456789abcdef',
  TRUST_PROXY: '172.30.0.0/16',
  PLATFORM_IP_IZINLI: '203.0.113.0/24',
  PUBLIC_URL: 'https://api.ornek.com.tr',
  WEB_URL: 'https://app.ornek.com.tr',
  EPOSTA_SAGLAYICI: 'smtp',
  SMTP_HOST: 'smtp.ornek.com.tr',
  URETIM_YER_TUTUCU_IZINLI: 'sms,earsiv',
};

const hataMesaji = (source: Record<string, string>) => {
  try {
    loadServiceEnv(source);
  } catch (e) {
    expect(e).toBeInstanceOf(EnvError);
    return (e as EnvError).message;
  }
  throw new Error('hata bekleniyordu');
};

describe('api üretim yapılandırma denetimi', () => {
  it('izin listesiyle yer tutucu sağlayıcılar kabul edilir ve env üzerinde görünür', () => {
    const env = loadServiceEnv(gecerliUretim);
    expect(env.yerTutucular).toEqual(['earsiv', 'sms']);
  });

  it('izinsiz sms/earsiv/eposta yer tutucusu üretimde açılışı durdurur (hepsi listelenir)', () => {
    const mesaj = hataMesaji({
      ...gecerliUretim,
      EPOSTA_SAGLAYICI: 'log',
      URETIM_YER_TUTUCU_IZINLI: '',
    });
    expect(mesaj).toMatch(/SMS_SAGLAYICI/);
    expect(mesaj).toMatch(/EARSIV_SAGLAYICI/);
    expect(mesaj).toMatch(/EPOSTA_SAGLAYICI/);
  });

  it('eposta yer tutucusu yalnız `eposta` izniyle kabul edilir', () => {
    const kaynak = { ...gecerliUretim, EPOSTA_SAGLAYICI: 'log' };
    expect(() => loadServiceEnv(kaynak)).toThrow(/EPOSTA_SAGLAYICI/);
    expect(
      loadServiceEnv({ ...kaynak, URETIM_YER_TUTUCU_IZINLI: 'sms,earsiv,eposta' }).yerTutucular,
    ).toEqual(['earsiv', 'eposta', 'sms']);
  });

  const guvenlik: [string, Record<string, string>, RegExp][] = [
    [
      'dev BETTER_AUTH_SECRET',
      { BETTER_AUTH_SECRET: 'dev-only-secret-change-me-0123456789abcdef' },
      /BETTER_AUTH_SECRET/,
    ],
    ['varsayılan BETTER_AUTH_SECRET', { BETTER_AUTH_SECRET: '' }, /BETTER_AUTH_SECRET/],
    ['sahte ödeme', { ODEME_IYZICO: 'sahte' }, /ODEME_IYZICO/],
    ['sandbox iyzico adresi', { ODEME_IYZICO: 'gercek' }, /IYZICO_BASE_URL/],
    ['boş PLATFORM_IP_IZINLI', { PLATFORM_IP_IZINLI: '' }, /PLATFORM_IP_IZINLI/],
    ['boş TRUST_PROXY', { TRUST_PROXY: '' }, /TRUST_PROXY/],
    ['varsayılan PUBLIC_URL', { PUBLIC_URL: 'http://localhost:4000' }, /PUBLIC_URL/],
    ['varsayılan WEB_URL', { WEB_URL: 'http://localhost:3000' }, /WEB_URL/],
    ['yerel SMTP', { SMTP_HOST: 'localhost' }, /SMTP_HOST/],
    [
      'dev kaynak parola anahtarı',
      { KAYNAK_PAROLA_ANAHTARI: '3p+O6VwOWiCQLYoyrCe9w/HPIFGaYewkci2CI4WCK2c=' },
      /KAYNAK_PAROLA_ANAHTARI/,
    ],
  ];
  for (const [ad, ek, desen] of guvenlik) {
    it(`${ad} üretimde reddedilir ve izin listesiyle ATLANAMAZ`, () => {
      const izinli = 'sms,earsiv,eposta,push';
      expect(() =>
        loadServiceEnv({ ...gecerliUretim, ...ek, URETIM_YER_TUTUCU_IZINLI: izinli }),
      ).toThrow(desen);
    });
  }

  it('AUTH_ENABLED=false üretimde reddedilir (izin listesi atlatamaz)', () => {
    expect(() =>
      loadServiceEnv({ ...gecerliUretim, AUTH_ENABLED: 'false', URETIM_YER_TUTUCU_IZINLI: 'sms' }),
    ).toThrow(/AUTH_ENABLED/);
  });

  describe('SMS_SAGLAYICI=demo (giriş izin listesi + sabit demo kodu)', () => {
    const demo = {
      ...gecerliUretim,
      URETIM_YER_TUTUCU_IZINLI: 'earsiv',
      SMS_SAGLAYICI: 'demo',
      GIRIS_IZIN_LISTESI: 'zorunlu',
      DEMO_GIRIS_KODU: '482915',
      GIRIS_IZINLI_TELEFONLAR: '+905551110001, +905552220002',
    };

    it('zorunlu izin listesi ve güçlü kodla kabul edilir; sms izni gerekmez ama yer tutucu olarak görünür', () => {
      const env = loadServiceEnv(demo);
      expect(env.yerTutucular).toEqual(['earsiv', 'sms']);
      expect(env.GIRIS_IZINLI_TELEFONLAR).toEqual(['+905551110001', '+905552220002']);
    });

    it('izin listesi kapalıysa reddedilir; `sms` izni de atlatamaz', () => {
      const kural = { ...demo, GIRIS_IZIN_LISTESI: 'kapali' };
      expect(() => loadServiceEnv(kural)).toThrow(/GIRIS_IZIN_LISTESI=zorunlu/);
      expect(() => loadServiceEnv({ ...kural, URETIM_YER_TUTUCU_IZINLI: 'sms' })).toThrow(
        /GIRIS_IZIN_LISTESI=zorunlu/,
      );
    });

    it('DEMO_GIRIS_KODU yoksa (üretimde ve geliştirmede) açılmaz', () => {
      const { DEMO_GIRIS_KODU: _k, ...kodsuz } = demo;
      expect(() => loadServiceEnv(kodsuz)).toThrow(/DEMO_GIRIS_KODU/);
      expect(() => loadServiceEnv({ ...kodsuz, NODE_ENV: 'development' })).toThrow(
        /DEMO_GIRIS_KODU/,
      );
    });

    it('biçimi bozuk kod reddedilir', () => {
      for (const kod of ['12345', '1234567', 'abcdef']) {
        expect(() => loadServiceEnv({ ...demo, DEMO_GIRIS_KODU: kod })).toThrow(/DEMO_GIRIS_KODU/);
      }
    });

    for (const zayif of ['111111', '000000', '123456', '654321', '234567', '987654', '901234']) {
      it(`zayıf kod ${zayif} üretimde reddedilir`, () => {
        expect(() => loadServiceEnv({ ...demo, DEMO_GIRIS_KODU: zayif })).toThrow(/zayıf kod/);
      });
    }

    it('zayıf olmayan kodlar kabul edilir; geliştirmede zayıf kod denetlenmez', () => {
      for (const iyi of ['482915', '123457', '121212', '100001']) {
        expect(loadServiceEnv({ ...demo, DEMO_GIRIS_KODU: iyi }).yerTutucular).toContain('sms');
      }
      expect(
        loadServiceEnv({ ...demo, NODE_ENV: 'development', DEMO_GIRIS_KODU: '123456' })
          .yerTutucular,
      ).toEqual([]);
    });

    it('geçersiz izinli telefon açılışta hata verir', () => {
      expect(() =>
        loadServiceEnv({ ...demo, GIRIS_IZINLI_TELEFONLAR: '+905551110001,abc' }),
      ).toThrow(/GIRIS_IZINLI_TELEFONLAR/);
    });

    it('log modu davranışı değişmedi: izinsiz üretimde reddedilir, izinle kabul edilir', () => {
      expect(() =>
        loadServiceEnv({ ...gecerliUretim, URETIM_YER_TUTUCU_IZINLI: 'earsiv' }),
      ).toThrow(/SMS_SAGLAYICI/);
      expect(loadServiceEnv(gecerliUretim).yerTutucular).toEqual(['earsiv', 'sms']);
    });
  });

  it('geliştirmede ve testte hiçbir üretim kuralı işlemez', () => {
    for (const NODE_ENV of ['development', 'test']) {
      const env = loadServiceEnv({ NODE_ENV });
      expect(env.yerTutucular).toEqual([]);
    }
  });
});
