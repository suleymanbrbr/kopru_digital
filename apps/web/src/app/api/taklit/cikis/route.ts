import { NextResponse, type NextRequest } from 'next/server';

import { ayniKaynakMi, hataYaniti } from '@/sunucu/bff';
import { kimlik } from '@/sunucu/kimlik';
import { taklitCerezSil, taklitOku } from '@/sunucu/taklit';

/**
 * "Taklitten cik": `api` taklit kaydini kapatir (belirtec her serviste hemen gecersiz) ve taklit cerezi silinir.
 * `api` hata verse de cerez silinir (belirtec zaten en cok 15 dk yasar). Normal `kopru_oturum` cerezine dokunulmaz.
 */
export async function POST(request: NextRequest) {
  if (!ayniKaynakMi(request)) return hataYaniti('yasak', 'İstek kaynağı geçersiz.', 403);
  const taklit = taklitOku(request);
  if (taklit) {
    await kimlik()
      .taklitCik(taklit.token)
      .catch(() => undefined);
  }
  const yanit = new NextResponse(null, { status: 204 });
  taklitCerezSil(yanit);
  return yanit;
}
