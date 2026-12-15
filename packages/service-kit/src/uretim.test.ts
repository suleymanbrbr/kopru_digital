import { describe, expect, it, vi } from 'vitest';

import { createEnvSchema, EnvError, loadEnv } from './env.js';
import {
  ortakUretimKurallari,
  uretimYapilandirmasiniDenetle,
  yerelAdresMi,
  yerTutucuUyarilariniYaz,
  type UretimKurali,
} from './uretim.js';

const kurallar = (...k: Partial<UretimKurali>[]): UretimKurali[] =>
  k.map((kural, i) => ({
    ihlal: true,
    degisken: `DEGISKEN_${String(i)}`,
    mesaj: 'hatalı',
    ...kural,
  }));

const uretim = (izinli: string[] = []) => ({
  NODE_ENV: 'production' as const,
  URETIM_YER_TUTUCU_IZINLI: izinli,
});

describe('uretimYapilandirmasiniDenetle', () => {
  it('uretimde guvenlik ihlalini reddeder; izin listesi atlatamaz', () => {
    const k = kurallar({ degisken: 'BETTER_AUTH_SECRET', mesaj: 'dev sırrı' });
    expect(() => uretimYapilandirmasiniDenetle(uretim(), k)).toThrow(EnvError);
    expect(() =>
      uretimYapilandirmasiniDenetle(uretim(['sms', 'push', 'eposta', 'earsiv']), k),
    ).toThrow(/BETTER_AUTH_SECRET: dev sırrı/);
  });

  it('izinsiz yer tutucuyu reddeder ve izin yolunu soyler', () => {
    const k = kurallar({ degisken: 'SMS_SAGLAYICI', yerTutucu: 'sms' });
    expect(() => uretimYapilandirmasiniDenetle(uretim(), k)).toThrow(
      /SMS_SAGLAYICI: .*URETIM_YER_TUTUCU_IZINLI=sms/,
    );
    expect(() => uretimYapilandirmasiniDenetle(uretim(['push']), k)).toThrow(/SMS_SAGLAYICI/);
  });

  it('izin listesindeki yer tutucuyu kabul eder ve adlarini (sirali, tekil) dondurur', () => {
    const k = kurallar(
      { yerTutucu: 'sms' },
      { yerTutucu: 'earsiv' },
      { yerTutucu: 'sms' },
      { ihlal: false, yerTutucu: 'push' },
    );
    expect(uretimYapilandirmasiniDenetle(uretim(['sms', 'earsiv', 'push']), k)).toEqual([
      'earsiv',
      'sms',
    ]);
  });

  it('tum ihlalleri tek hatada listeler (ilk hatada durmaz)', () => {
    const k = kurallar(
      { degisken: 'A', mesaj: 'bir' },
      { degisken: 'B', mesaj: 'iki', yerTutucu: 'sms' },
      { degisken: 'C', mesaj: 'uc' },
      { degisken: 'D', ihlal: false },
    );
    const hata = (() => {
      try {
        uretimYapilandirmasiniDenetle(uretim(['push']), k);
      } catch (e) {
        return e as EnvError;
      }
      return undefined;
    })();
    expect(hata).toBeInstanceOf(EnvError);
    expect(hata?.issues).toHaveLength(3);
    expect(hata?.message).toMatch(/A: bir[\s\S]*B: iki[\s\S]*C: uc/);
    expect(hata?.message).not.toMatch(/D:/);
  });

  it('gelistirmede ve testte etkisizdir', () => {
    const k = kurallar({ degisken: 'A' }, { yerTutucu: 'sms' });
    for (const NODE_ENV of ['development', 'test'] as const) {
      expect(uretimYapilandirmasiniDenetle({ NODE_ENV, URETIM_YER_TUTUCU_IZINLI: [] }, k)).toEqual(
        [],
      );
    }
  });
});

describe('ortakUretimKurallari', () => {
  it('uretimde bos TRUST_PROXY reddedilir, doluysa gecer', () => {
    expect(() =>
      uretimYapilandirmasiniDenetle(uretim(), ortakUretimKurallari({ TRUST_PROXY: [] })),
    ).toThrow(/TRUST_PROXY/);
    expect(
      uretimYapilandirmasiniDenetle(
        uretim(),
        ortakUretimKurallari({ TRUST_PROXY: ['172.30.0.0/16'] }),
      ),
    ).toEqual([]);
  });
});

describe('URETIM_YER_TUTUCU_IZINLI ortam degiskeni', () => {
  const schema = createEnvSchema({ defaultPort: 4000 });
  it('virgullu listeyi ayristirir', () => {
    const env = loadEnv(schema, { source: { URETIM_YER_TUTUCU_IZINLI: ' sms, earsiv ,push' } });
    expect(env.URETIM_YER_TUTUCU_IZINLI).toEqual(['sms', 'earsiv', 'push']);
    expect(loadEnv(schema, { source: {} }).URETIM_YER_TUTUCU_IZINLI).toEqual([]);
  });

  it('bilinmeyen adi (yazim hatasi) her ortamda reddeder', () => {
    expect(() => loadEnv(schema, { source: { URETIM_YER_TUTUCU_IZINLI: 'sms,smss' } })).toThrow(
      /URETIM_YER_TUTUCU_IZINLI.*smss/,
    );
  });
});

describe('yerelAdresMi', () => {
  it('yerel ana makineleri tanir', () => {
    expect(yerelAdresMi('http://localhost:9000')).toBe(true);
    expect(yerelAdresMi('http://127.0.0.1:9000')).toBe(true);
    expect(yerelAdresMi('http://s3:9000')).toBe(false);
    expect(yerelAdresMi('https://s3.staging.ornek.com.tr')).toBe(false);
    expect(yerelAdresMi(undefined)).toBe(false);
  });
});

describe('yerTutucuUyarilariniYaz', () => {
  it('her yer tutucu icin bir warn yazar', () => {
    const warn = vi.fn();
    yerTutucuUyarilariniYaz({ warn }, ['earsiv', 'sms']);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]?.[0]).toEqual({ yer_tutucu: 'earsiv' });
    expect(warn.mock.calls[1]?.[1]).toMatch(/YER TUTUCU.*sms/);
    yerTutucuUyarilariniYaz({ warn }, undefined);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
