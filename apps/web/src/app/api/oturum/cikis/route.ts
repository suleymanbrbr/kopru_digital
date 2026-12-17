import { NextResponse, type NextRequest } from 'next/server';

import { ayniKaynakMi, cerezSil, hataYaniti, oturumBelirteci } from '@/sunucu/bff';
import { kimlik } from '@/sunucu/kimlik';
import { taklitCerezSil, taklitOku } from '@/sunucu/taklit';

export async function POST(request: NextRequest) {
  if (!ayniKaynakMi(request)) return hataYaniti('yasak', 'İstek kaynağı geçersiz.', 403);
  // Taklit sirasinda "cikis" yalniz taklidi bitirir; kullanicinin kendi oturumu (varsa) korunur.
  const taklit = taklitOku(request);
  if (taklit) {
    await kimlik()
      .taklitCik(taklit.token)
      .catch(() => undefined);
    const yanit = new NextResponse(null, { status: 204 });
    taklitCerezSil(yanit);
    return yanit;
  }
  const belirtec = oturumBelirteci(request);
  if (belirtec)
    await kimlik()
      .cikis(belirtec)
      .catch(() => undefined);
  const yanit = new NextResponse(null, { status: 204 });
  cerezSil(yanit);
  return yanit;
}
