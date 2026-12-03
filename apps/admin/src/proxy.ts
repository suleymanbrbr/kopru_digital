import { NextResponse, type NextRequest } from 'next/server';

import { OTURUM_CEREZI } from '@/sunucu/bff';
import { cspOlustur, nonceUret } from '@/sunucu/csp';

/**
 * Hafif yonlendirme: oturum cerezi yoksa giris disindaki sayfalara girilmez, varsa giris sayfasi
 * atlanir. Gercek yetki (IP, platform rolu, ikinci adim) her istekte `api` tarafinda denetlenir;
 * sayfalar rol ve ikinci adim durumunu `/api/platform/ben` ile ogrenir.
 */
export function proxy(request: NextRequest) {
  const nonce = nonceUret();
  const csp = cspOlustur(process.env.NODE_ENV === 'production', nonce);
  // Next.js nonce'u istek basligindaki CSP'den okuyup onyukleme betiklerine yazar (S1-12).
  const istekBasliklari = new Headers(request.headers);
  istekBasliklari.set('x-nonce', nonce);
  istekBasliklari.set('Content-Security-Policy', csp);
  const yanit = yonlendir(request, istekBasliklari);
  yanit.headers.set('Content-Security-Policy', csp);
  return yanit;
}

function yonlendir(request: NextRequest, istekBasliklari: Headers): NextResponse {
  const cerezVar = request.cookies.has(OTURUM_CEREZI);
  const { pathname } = request.nextUrl;

  if (!cerezVar && pathname !== '/giris') {
    return NextResponse.redirect(new URL('/giris', request.url));
  }
  if (cerezVar && pathname === '/giris') {
    return NextResponse.redirect(new URL('/kurumlar', request.url));
  }
  return NextResponse.next({ request: { headers: istekBasliklari } });
}

export const config = {
  // API, Next ic dosyalari ve statik varliklar disindaki tum yollar.
  matcher: ['/((?!api|_next|favicon.ico|.*\\..*).*)'],
};
