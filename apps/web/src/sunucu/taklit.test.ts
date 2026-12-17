import { NextRequest, NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { POST as cikisPost } from '../app/api/taklit/cikis/route';
import { GET as gecisGet } from '../app/api/taklit/gecis/route';
import {
  TAKLIT_CEREZI,
  taklitBelirteciCoz,
  taklitCerezSil,
  taklitCerezYaz,
  taklitOku,
} from './taklit';
import { servisVekili, type VekilTanimi } from './vekil';

const UUID = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b';
const KURUM = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2c';

function jwt(yuk: Record<string, unknown>): string {
  const b = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b({ alg: 'EdDSA' })}.${b(yuk)}.imza`;
}
const gelecek = () => Math.floor(Date.now() / 1000) + 600;
const taklitJwt = (ek: Record<string, unknown> = {}) =>
  jwt({
    sub: UUID,
    kurum_id: KURUM,
    uyelik_id: UUID,
    imp: { taklit_id: UUID },
    exp: gelecek(),
    ...ek,
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('taklit belirteci cozumu', () => {
  it('imp iddiali gecerli belirteci ozetler', () => {
    const o = taklitBelirteciCoz(taklitJwt());
    expect(o).toMatchObject({
      taklitId: UUID,
      kurumId: KURUM,
      uyelikId: UUID,
      hedefKullaniciId: UUID,
    });
  });

  it('suresi dolmus, taklit olmayan ve bozuk belirteci reddeder', () => {
    expect(taklitBelirteciCoz(taklitJwt({ exp: 1 }))).toBeNull();
    expect(taklitBelirteciCoz(jwt({ sub: UUID, kurum_id: KURUM, exp: gelecek() }))).toBeNull();
    expect(taklitBelirteciCoz('x.y')).toBeNull();
    expect(taklitBelirteciCoz('a.b.c')).toBeNull();
  });
});

describe('taklit cerezi', () => {
  it('httpOnly, SameSite=Lax ve belirtecin kalan omruyle yazilir; silinir', () => {
    const istek = new NextRequest('http://localhost/api/taklit/gecis');
    const yanit = NextResponse.json({});
    taklitCerezYaz(yanit, istek, taklitJwt(), new Date(Date.now() + 300_000).toISOString());
    const set = yanit.headers.get('set-cookie') ?? '';
    expect(set).toContain(`${TAKLIT_CEREZI}=`);
    expect(set.toLowerCase()).toContain('httponly');
    expect(set.toLowerCase()).toContain('samesite=lax');
    expect(Number(/Max-Age=(\d+)/i.exec(set)?.[1])).toBeLessThanOrEqual(300);
    const sil = NextResponse.json({});
    taklitCerezSil(sil);
    expect(sil.headers.get('set-cookie')).toContain('Max-Age=0');
    const okunan = new NextRequest('http://localhost/x', {
      headers: { cookie: `${TAKLIT_CEREZI}=${taklitJwt()}` },
    });
    expect(taklitOku(okunan)?.taklitId).toBe(UUID);
  });
});

describe('servis vekili taklitte', () => {
  const tanim: VekilTanimi = {
    servis: 'ders',
    izinli: [/^kurumlar\/[a-z0-9-]+\/dersler$/],
    mock: () => ({ durum: 200 }),
  };
  const istek = (yontem: string, ek: Record<string, string> = {}) =>
    new NextRequest(`http://localhost/api/ders/kurumlar/${KURUM}/dersler`, {
      method: yontem,
      headers: {
        host: 'localhost',
        authorization: 'Bearer istemci-yer-tutucu',
        cookie: `${TAKLIT_CEREZI}=${taklitJwt()}`,
        ...ek,
      },
      ...(yontem === 'GET' ? {} : { body: '{}' }),
    });

  it('GET disi istek api ye hic gitmeden 403 taklit_salt_okunur alir', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MOCK', '0');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const yontem of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const yanit = await servisVekili(tanim, istek(yontem), ['kurumlar', KURUM, 'dersler']);
      expect(yanit.status, yontem).toBe(403);
      expect(((await yanit.json()) as { error: { code: string } }).error.code).toBe(
        'taklit_salt_okunur',
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('GET te istemci basligi yok sayilir, cerezdeki taklit belirteci api ye gider', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MOCK', '0');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const cerezBelirteci = taklitJwt();
    const yanit = await servisVekili(
      tanim,
      istek('GET', { cookie: `${TAKLIT_CEREZI}=${cerezBelirteci}` }),
      ['kurumlar', KURUM, 'dersler'],
    );
    expect(yanit.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(init.headers.authorization).toBe(`Bearer ${cerezBelirteci}`);
  });
});

describe('taklit gecis ve cikis rotalari', () => {
  it('gecersiz ya da eksik kod bilgi sayfasina yonlenir, cerez kurmaz', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MOCK', '0');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const kisa = await gecisGet(new NextRequest('http://localhost/api/taklit/gecis?kod=x'));
    expect(kisa.status).toBe(303);
    expect(kisa.headers.get('location')).toBe('/taklit?durum=gecersiz');
    // Konteynerde istek adresi ic baglanti adresidir; yonlendirme ona dayanmamali.
    const ic = await gecisGet(new NextRequest('http://0.0.0.0:3000/api/taklit/gecis?kod=x'));
    expect(ic.headers.get('location')).toBe('/taklit?durum=gecersiz');
    expect(kisa.headers.get('set-cookie') ?? '').not.toContain(`${TAKLIT_CEREZI}=ey`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gecerli kod belirtece cevrilir: httpOnly cerez + kodsuz yonlendirme; ikinci kullanim reddedilir', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MOCK', '0');
    const belirtec = taklitJwt();
    let kullanildi = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        if (kullanildi) {
          return Promise.resolve(
            new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'x' } }), {
              status: 401,
              headers: { 'content-type': 'application/json' },
            }),
          );
        }
        kullanildi = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              taklit_id: UUID,
              access_token: belirtec,
              token_type: 'Bearer',
              expires_in: 600,
              bitis_at: new Date(Date.now() + 600_000).toISOString(),
              kurum_id: KURUM,
              hedef_kullanici_id: UUID,
              uyelik_id: UUID,
              rol: 'ogretmen',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }),
    );
    const kod = 'a'.repeat(43);
    const ilk = await gecisGet(new NextRequest(`http://localhost/api/taklit/gecis?kod=${kod}`));
    expect(ilk.status).toBe(303);
    expect(ilk.headers.get('location')).toBe(`/${KURUM}/panel`);
    expect(ilk.headers.get('location')).not.toContain(kod);
    expect(ilk.headers.get('referrer-policy')).toBe('no-referrer');
    const cerez = ilk.headers.get('set-cookie') ?? '';
    expect(cerez).toContain(`${TAKLIT_CEREZI}=${belirtec}`);
    expect(cerez.toLowerCase()).toContain('httponly');

    const tekrar = await gecisGet(new NextRequest(`http://localhost/api/taklit/gecis?kod=${kod}`));
    expect(tekrar.headers.get('location')).toBe('/taklit?durum=gecersiz');
    expect(tekrar.headers.get('set-cookie') ?? '').toContain('Max-Age=0');
  });

  it('taklitten cikis api yi cagirir, taklit cerezini siler, normal oturum cerezine dokunmaz', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MOCK', '0');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ taklit_id: UUID, sonlandirildi: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const belirtec = taklitJwt();
    const yanit = await cikisPost(
      new NextRequest('http://localhost/api/taklit/cikis', {
        method: 'POST',
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          cookie: `${TAKLIT_CEREZI}=${belirtec}; kopru_oturum=normal`,
        },
        body: '{}',
      }),
    );
    expect(yanit.status).toBe(204);
    const istek = fetchMock.mock.calls[0]?.[0] as Request;
    expect(istek.url).toContain('/v1/hesap/taklit/cikis');
    expect(istek.method).toBe('POST');
    expect(istek.headers.get('authorization')).toBe(`Bearer ${belirtec}`);
    const cerez = yanit.headers.get('set-cookie') ?? '';
    expect(cerez).toContain(`${TAKLIT_CEREZI}=;`);
    expect(cerez).not.toContain('kopru_oturum');
  });

  it('baska kaynaktan cikis istegi reddedilir', async () => {
    const yanit = await cikisPost(
      new NextRequest('http://localhost/api/taklit/cikis', {
        method: 'POST',
        headers: { host: 'localhost', origin: 'http://evil.test' },
        body: '{}',
      }),
    );
    expect(yanit.status).toBe(403);
  });
});
