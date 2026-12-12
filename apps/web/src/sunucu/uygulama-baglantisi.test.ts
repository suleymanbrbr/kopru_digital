import { describe, expect, it } from 'vitest';

import { appleDogrulamaBelgesi, assetlinksBelgesi } from './uygulama-baglantisi';

import { GET as aasa } from '@/app/.well-known/apple-app-site-association/route';
import { GET as assetlinks } from '@/app/.well-known/assetlinks.json/route';

const IZ = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(
  ':',
);

describe('uygulama baglantisi belgeleri', () => {
  it('apple belgesi TeamID.bundleId ve davet yolunu icerir', () => {
    expect(
      appleDogrulamaBelgesi({ KOPRU_APPLE_TEAM_ID: 'ABCDE12345', APP_BUNDLE_ID: 'com.x.app' }),
    ).toEqual({
      applinks: {
        details: [{ appIDs: ['ABCDE12345.com.x.app'], components: [{ '/': '/davet/*' }] }],
      },
    });
  });
  it('bos APP_BUNDLE_ID varsayilan paket adina duser', () => {
    expect(
      appleDogrulamaBelgesi({ KOPRU_APPLE_TEAM_ID: 'ABCDE12345', APP_BUNDLE_ID: '  ' }),
    ).toEqual({
      applinks: {
        details: [
          { appIDs: ['ABCDE12345.com.koprudigital.app'], components: [{ '/': '/davet/*' }] },
        ],
      },
    });
  });
  it('eksik ya da gecersiz team id icin belge yok', () => {
    expect(appleDogrulamaBelgesi({})).toBeNull();
    expect(appleDogrulamaBelgesi({ KOPRU_APPLE_TEAM_ID: 'kisa' })).toBeNull();
  });
  it('assetlinks paket adi ve birden cok parmak izi', () => {
    const b = assetlinksBelgesi({
      KOPRU_ANDROID_SHA256: `${IZ.toLowerCase()}, ${IZ},gecersiz`,
    }) as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
    expect(b[0]?.target.package_name).toBe('com.koprudigital.app');
    expect(b[0]?.target.sha256_cert_fingerprints).toEqual([IZ, IZ]);
  });
  it('parmak izi yoksa ya da bozuksa belge yok', () => {
    expect(assetlinksBelgesi({})).toBeNull();
    expect(assetlinksBelgesi({ KOPRU_ANDROID_SHA256: 'AA:BB' })).toBeNull();
  });
  it('uc yanitlari: ortam yokken 404, varken application/json', async () => {
    delete process.env.KOPRU_APPLE_TEAM_ID;
    delete process.env.KOPRU_ANDROID_SHA256;
    expect(aasa().status).toBe(404);
    expect(assetlinks().status).toBe(404);
    process.env.KOPRU_APPLE_TEAM_ID = 'ABCDE12345';
    process.env.KOPRU_ANDROID_SHA256 = IZ;
    try {
      const a = aasa();
      expect(a.status).toBe(200);
      expect(a.headers.get('content-type')).toBe('application/json');
      expect(await a.json()).toHaveProperty('applinks');
      expect(await assetlinks().json()).toHaveLength(1);
    } finally {
      delete process.env.KOPRU_APPLE_TEAM_ID;
      delete process.env.KOPRU_ANDROID_SHA256;
    }
  });
});
