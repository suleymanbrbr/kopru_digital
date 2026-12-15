import { describe, expect, it } from 'vitest';

import { loadServiceEnv } from './config.js';

const gecerliUretim = {
  NODE_ENV: 'production',
  AUTH_ENABLED: 'true',
  JWKS_URL: 'http://api:4000/.well-known/jwks.json',
  TRUST_PROXY: '172.30.0.0/16',
  S3_ENDPOINT: 'http://s3:9000',
  S3_GENEL_ENDPOINT: 'https://s3.ornek.com.tr',
  S3_ACCESS_KEY_ID: 'uretim-erisim-kimligi',
  S3_SECRET_ACCESS_KEY: 'uretim-gizli-anahtar-0123456789',
};

describe('medya üretim yapılandırma denetimi', () => {
  it('tam yapılandırmayla üretimde açılır', () => {
    expect(loadServiceEnv(gecerliUretim).yerTutucular).toEqual([]);
  });

  const ihlaller: [string, Record<string, string>, RegExp][] = [
    ['S3_ENDPOINT yok', { S3_ENDPOINT: '' }, /S3_ENDPOINT/],
    ['localhost S3_ENDPOINT', { S3_ENDPOINT: 'http://localhost:9000' }, /S3_ENDPOINT.*localhost/],
    ['S3_GENEL_ENDPOINT yok', { S3_GENEL_ENDPOINT: '' }, /S3_GENEL_ENDPOINT/],
    ['MinIO dev erişim kimliği', { S3_ACCESS_KEY_ID: 'kopru' }, /varsayılan kimlik/],
    ['MinIO dev gizli anahtarı', { S3_SECRET_ACCESS_KEY: 'kopru-dev-secret' }, /varsayılan kimlik/],
    [
      'minioadmin',
      { S3_ACCESS_KEY_ID: 'minioadmin', S3_SECRET_ACCESS_KEY: 'minioadmin' },
      /varsayılan kimlik/,
    ],
    ['boş TRUST_PROXY', { TRUST_PROXY: '' }, /TRUST_PROXY/],
  ];
  for (const [ad, ek, desen] of ihlaller) {
    it(`${ad} üretimde reddedilir ve izin listesi atlatamaz`, () => {
      expect(() =>
        loadServiceEnv({
          ...gecerliUretim,
          ...ek,
          URETIM_YER_TUTUCU_IZINLI: 'sms,earsiv,push,eposta',
        }),
      ).toThrow(desen);
    });
  }

  it('geliştirmede yerel MinIO varsayılanları kabul edilir', () => {
    const env = loadServiceEnv({
      NODE_ENV: 'development',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_ACCESS_KEY_ID: 'kopru',
      S3_SECRET_ACCESS_KEY: 'kopru-dev-secret',
    });
    expect(env.yerTutucular).toEqual([]);
  });
});
