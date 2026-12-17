import { NextResponse, type NextRequest } from 'next/server';

import { KimlikHatasi, kimlik } from '@/sunucu/kimlik';
import { taklitBelirteciCoz, taklitCerezSil, taklitCerezYaz } from '@/sunucu/taklit';

/**
 * Admin panelinin actigi taklit baglantisi (`/api/taklit/gecis?kod=...`, ADR 0013): tek kullanimlik, 60 sn
 * gecerli kodu HEMEN taklit belirtecine cevirir, httpOnly cerezi kurar ve kod icermeyen adrese 303 ile
 * yonlendirir; kod hicbir sayfa yuklenmeden tuketildigi icin gecmiste/Referer'da gecersizdir.
 * `proxy.ts` kapsami disindadir (oturumsuz tarayicida da calisir).
 */
export async function GET(request: NextRequest) {
  const kod = request.nextUrl.searchParams.get('kod') ?? '';
  const git = (yol: string) => {
    // Goreli `Location`: konteynerde `request.url` ic baglanti adresidir (0.0.0.0:3000); tarayici goreli
    // adresi kendi (genel) kokune gore cozer.
    const yanit = new NextResponse(null, { status: 303, headers: { location: yol } });
    yanit.headers.set('cache-control', 'no-store');
    yanit.headers.set('referrer-policy', 'no-referrer');
    return yanit;
  };
  if (kod.length < 16 || kod.length > 128) return git('/taklit?durum=gecersiz');

  try {
    const { token } = await kimlik().taklitDegistir(kod);
    const ozet = taklitBelirteciCoz(token);
    if (!ozet) return git('/taklit?durum=gecersiz');
    const yanit = git(`/${ozet.kurumId}/panel`);
    taklitCerezYaz(yanit, request, token, ozet.bitisAt);
    return yanit;
  } catch (hata) {
    const yanit = git(
      hata instanceof KimlikHatasi ? '/taklit?durum=gecersiz' : '/taklit?durum=hata',
    );
    taklitCerezSil(yanit);
    return yanit;
  }
}
