import { NextResponse, type NextRequest } from 'next/server';

import { OTURUM_CEREZI } from '@/sunucu/bff';
import { cspOlustur, ekKaynaklariOku, nonceUret } from '@/sunucu/csp';
import { TAKLIT_CEREZI } from '@/sunucu/taklit';

/** Oturumsuz da acilabilen sayfalar: giris, davet kabulu (sayfa kendi yonlendirmesini yapar), e-posta dogrulama, taklit sonucu. */
function acikYol(yol: string): boolean {
  return (
    yol === '/giris' || yol === '/eposta-dogrula' || yol === '/taklit' || yol.startsWith('/davet/')
  );
}

/**
 * Hafif yonlendirme: oturum cerezi yoksa giris disindaki sayfalara girilmez, varsa giris
 * sayfasi atlanir. Gercek yetki kontrolu BFF ve `api` tarafindadir; cerezin gecerliligi
 * istemcide `/api/oturum/yenile` ile dogrulanir.
 */
export function proxy(request: NextRequest) {
  const uretim = process.env.NODE_ENV === 'production';
  const nonce = nonceUret();
  const csp = cspOlustur({
    uretim,
    nonce,
    ekKaynaklar: ekKaynaklariOku(process.env.WEB_CSP_EK_KAYNAKLAR, uretim),
  });
  // Next.js nonce'u istek basligindaki CSP'den okuyup onyukleme betiklerine yazar; `x-nonce` kok duzenin
  // odeme formu iframe'i icin okudugu kopyadir (S1-12).
  const istekBasliklari = new Headers(request.headers);
  istekBasliklari.set('x-nonce', nonce);
  istekBasliklari.set('Content-Security-Policy', csp);
  const yanit = yonlendir(request, istekBasliklari);
  yanit.headers.set('Content-Security-Policy', csp);
  return yanit;
}

function yonlendir(request: NextRequest, istekBasliklari: Headers): NextResponse {
  // Taklit oturumu da oturumdur (ADR 0013); gecerliligini api her istekte dogrular.
  const cerezVar = request.cookies.has(OTURUM_CEREZI) || request.cookies.has(TAKLIT_CEREZI);
  const { pathname } = request.nextUrl;

  if (!cerezVar && !acikYol(pathname)) {
    return NextResponse.redirect(new URL('/giris', request.url));
  }
  if (cerezVar && pathname === '/giris') {
    return NextResponse.redirect(new URL('/kurum-sec', request.url));
  }
  return NextResponse.next({ request: { headers: istekBasliklari } });
}

export const config = {
  // API, Next ic dosyalari, `.well-known` (uygulama baglantisi dogrulamasi; oturumsuz ve CSP'siz
  // erisilir) ve statik varliklar disindaki tum yollar.
  matcher: ['/((?!api|_next|karakter|favicon.ico|\\.well-known|.*\\..*).*)'],
};
