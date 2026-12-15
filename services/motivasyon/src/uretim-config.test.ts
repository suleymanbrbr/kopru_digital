import { EnvError } from '@kopru/service-kit';
import { describe, expect, it } from 'vitest';

import { loadServiceEnv } from './config.js';

const gecerliUretim = {
  NODE_ENV: 'production',
  AUTH_ENABLED: 'true',
  JWKS_URL: 'http://api:4000/.well-known/jwks.json',
  TRUST_PROXY: '172.30.0.0/16',
  PLATFORM_IP_IZINLI: '203.0.113.0/24',
};

describe('motivasyon üretim yapılandırma denetimi', () => {
  it('tam yapılandırmayla üretimde açılır', () => {
    expect(loadServiceEnv(gecerliUretim).yerTutucular).toEqual([]);
  });

  it('boş PLATFORM_IP_IZINLI ve TRUST_PROXY üretimde tek hatada listelenir; izin listesi atlatamaz', () => {
    const kaynak = {
      ...gecerliUretim,
      PLATFORM_IP_IZINLI: '',
      TRUST_PROXY: '',
      URETIM_YER_TUTUCU_IZINLI: 'sms,earsiv,push,eposta',
    };
    try {
      loadServiceEnv(kaynak);
      throw new Error('hata bekleniyordu');
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      expect((e as EnvError).issues).toHaveLength(2);
      expect((e as EnvError).message).toMatch(/PLATFORM_IP_IZINLI/);
      expect((e as EnvError).message).toMatch(/TRUST_PROXY/);
    }
  });

  it('AUTH_ENABLED=false üretimde reddedilir', () => {
    expect(() => loadServiceEnv({ ...gecerliUretim, AUTH_ENABLED: 'false' })).toThrow(
      /AUTH_ENABLED/,
    );
  });

  it('geliştirmede boş liste sorun değil', () => {
    expect(loadServiceEnv({ NODE_ENV: 'development' }).PLATFORM_IP_IZINLI).toEqual([]);
  });
});
