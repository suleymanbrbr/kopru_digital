import { EnvError } from '@kopru/service-kit';
import { describe, expect, it } from 'vitest';

import { loadServiceEnv } from './config.js';

const gecerliUretim = {
  NODE_ENV: 'production',
  AUTH_ENABLED: 'true',
  JWKS_URL: 'http://api:4000/.well-known/jwks.json',
  TRUST_PROXY: '172.30.0.0/16',
  PUSH_SAGLAYICI: 'expo',
};

describe('bildirim üretim yapılandırma denetimi', () => {
  it('expo ile üretimde açılır', () => {
    expect(loadServiceEnv(gecerliUretim).yerTutucular).toEqual([]);
  });

  it('log push sağlayıcısı üretimde reddedilir', () => {
    const kaynak = { ...gecerliUretim, PUSH_SAGLAYICI: 'log' };
    expect(() => loadServiceEnv(kaynak)).toThrow(EnvError);
    expect(() => loadServiceEnv(kaynak)).toThrow(/PUSH_SAGLAYICI.*URETIM_YER_TUTUCU_IZINLI=push/);
  });

  it('push izin listesiyle kabul edilir ve env üzerinde görünür', () => {
    const env = loadServiceEnv({
      ...gecerliUretim,
      PUSH_SAGLAYICI: 'log',
      URETIM_YER_TUTUCU_IZINLI: 'push',
    });
    expect(env.yerTutucular).toEqual(['push']);
  });

  it('sms izni push yer tutucusunu kabul ettirmez', () => {
    expect(() =>
      loadServiceEnv({ ...gecerliUretim, PUSH_SAGLAYICI: 'log', URETIM_YER_TUTUCU_IZINLI: 'sms' }),
    ).toThrow(/PUSH_SAGLAYICI/);
  });

  it('boş TRUST_PROXY ve AUTH_ENABLED=false izin listesiyle atlanamaz', () => {
    expect(() =>
      loadServiceEnv({ ...gecerliUretim, TRUST_PROXY: '', URETIM_YER_TUTUCU_IZINLI: 'push,sms' }),
    ).toThrow(/TRUST_PROXY/);
    expect(() =>
      loadServiceEnv({ ...gecerliUretim, AUTH_ENABLED: 'false', URETIM_YER_TUTUCU_IZINLI: 'push' }),
    ).toThrow(/AUTH_ENABLED/);
  });

  it('geliştirmede log push sorun değil', () => {
    expect(loadServiceEnv({ NODE_ENV: 'development' }).yerTutucular).toEqual([]);
  });
});
