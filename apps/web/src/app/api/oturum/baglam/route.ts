import { NextResponse, type NextRequest } from 'next/server';

import { hataYaniti, hatayiCevir, oturumGerekli } from '@/sunucu/bff';
import { kimlik } from '@/sunucu/kimlik';
import { taklitOku } from '@/sunucu/taklit';

/** Etkin kurumun cozulmus modul listesi. Istemci bellekteki erisim belirtecini Bearer olarak yollar. */
export async function GET(request: NextRequest) {
  const kurumId = request.nextUrl.searchParams.get('kurumId');
  // Taklitte gercek belirtec cerezdedir; istemcinin yolladigi yer tutucu yok sayilir (ADR 0013).
  const taklit = taklitOku(request);
  const oturum = taklit ? { belirtec: '' } : oturumGerekli(request);
  if ('yanit' in oturum) return oturum.yanit;

  const erisim =
    taklit?.token ?? /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!erisim) return hataYaniti('yetkisiz', 'Oturum açmanız gerekiyor.', 401);
  if (!kurumId) return hataYaniti('dogrulama_hatasi', 'kurumId gerekli.', 400);
  if (taklit && kurumId !== taklit.kurumId) {
    return hataYaniti('yasak', 'Taklit yalnızca seçilen kurum için geçerlidir.', 403);
  }

  try {
    return NextResponse.json(await kimlik().kurumBaglami(oturum.belirtec, erisim, kurumId));
  } catch (hata) {
    return hatayiCevir(hata);
  }
}
