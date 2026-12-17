import { NextResponse, type NextRequest } from 'next/server';

/**
 * Taklit oturumu (ADR 0013): platform yoneticisinin hedef uyeligin gozunden SALT OKUNUR gezintisi.
 *
 * `kopru_taklit` httpOnly cerezi `api`nin verdigi taklit belirtecini (en cok 15 dk, yenilenemez) tasir ve
 * normal `kopru_oturum` cerezinden bagimsizdir: taklit varken BFF normal oturumu hic kullanmaz/degistirmez.
 * Tarayici JS'i belirteci gormez; erisim belirteci olarak yalniz yer tutucu (`TAKLIT_YER_TUTUCU`) alir ve
 * vekiller gercek belirteci cerezden ekler.
 */
export const TAKLIT_CEREZI = 'kopru_taklit';
export const TAKLIT_YER_TUTUCU = 'taklit';

export interface TaklitBelirteci {
  token: string;
  taklitId: string;
  kurumId: string;
  uyelikId: string | null;
  hedefKullaniciId: string;
  /** ISO; belirtecin `imp.bitis` (= `exp`) degeri. */
  bitisAt: string;
}

function json(parca: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(parca, 'base64url').toString('utf8')) as unknown;
    return typeof v === 'object' && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Cerezdeki belirtecin iddialarini IMZA DOGRULAMADAN okur (yalniz arayuz ozeti ve sure kontrolu icin).
 * Gercek dogrulama her istekte `api`dadir; sahte bir cerez yalnizca 401 alir.
 */
export function taklitBelirteciCoz(token: string, simdi = Date.now()): TaklitBelirteci | null {
  const parcalar = token.split('.');
  if (parcalar.length !== 3 || !parcalar[1]) return null;
  const yuk = json(parcalar[1]);
  if (!yuk) return null;
  const imp = yuk.imp;
  const impNesne =
    typeof imp === 'object' && imp !== null ? (imp as Record<string, unknown>) : null;
  const taklitId = impNesne?.taklit_id;
  const exp = yuk.exp;
  if (
    typeof taklitId !== 'string' ||
    typeof exp !== 'number' ||
    typeof yuk.sub !== 'string' ||
    typeof yuk.kurum_id !== 'string'
  ) {
    return null;
  }
  if (exp * 1000 <= simdi) return null;
  return {
    token,
    taklitId,
    kurumId: yuk.kurum_id,
    uyelikId: typeof yuk.uyelik_id === 'string' ? yuk.uyelik_id : null,
    hedefKullaniciId: yuk.sub,
    bitisAt: new Date(exp * 1000).toISOString(),
  };
}

/** Etkin taklit (cerez var ve suresi dolmamis) ya da `null`. */
export function taklitOku(request: NextRequest): TaklitBelirteci | null {
  const ham = request.cookies.get(TAKLIT_CEREZI)?.value;
  return ham ? taklitBelirteciCoz(ham) : null;
}

function guvenliMi(request: NextRequest): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https'
  );
}

export function taklitCerezYaz(
  yanit: NextResponse,
  request: NextRequest,
  token: string,
  bitisAt: string,
): void {
  const kalanSn = Math.floor((Date.parse(bitisAt) - Date.now()) / 1000);
  yanit.cookies.set(TAKLIT_CEREZI, token, {
    httpOnly: true,
    // Lax: admin'den gelen ust duzey yonlendirme zincirinde de cerez gorulsun; durum degistiren BFF
    // isteklerinde ayrica `ayniKaynakMi` kontrolu vardir.
    sameSite: 'lax',
    secure: guvenliMi(request),
    path: '/',
    maxAge: Math.max(1, kalanSn),
  });
}

export function taklitCerezSil(yanit: NextResponse): void {
  yanit.cookies.set(TAKLIT_CEREZI, '', { httpOnly: true, path: '/', maxAge: 0 });
}

/** Taklit oturumunda yazma denemesi: `api` ile ayni kod, istek `api`ye hic gitmez. */
export function taklitSaltOkunurYaniti(): NextResponse {
  return NextResponse.json(
    {
      error: {
        code: 'taklit_salt_okunur',
        message: 'Taklit oturumunda değişiklik yapılamaz.',
      },
    },
    { status: 403, headers: { 'cache-control': 'no-store' } },
  );
}
