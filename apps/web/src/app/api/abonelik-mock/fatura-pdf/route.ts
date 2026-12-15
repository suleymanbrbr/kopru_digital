import { NextResponse, type NextRequest } from 'next/server';

import { mockModu } from '@/sunucu/kimlik';

/**
 * Yalniz mock modu: `GET /api/abonelik/kurumlar/:id/faturalar/:id/pdf-adresi` mock'unun dondurdugu "imzali"
 * adresin karsiligi. Gercekte adres medya deposuna (presigned GET) gider; burada tek sayfalik yer tutucu PDF doner.
 */
const YER_TUTUCU_PDF = [
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
].join('\n');

export function GET(request: NextRequest) {
  if (!mockModu()) return new NextResponse(null, { status: 404 });
  const no = (request.nextUrl.searchParams.get('fatura') ?? 'fatura').replace(
    /[^A-Za-z0-9_-]/g,
    '',
  );
  return new NextResponse(YER_TUTUCU_PDF, {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${no}.pdf"`,
      'cache-control': 'no-store',
    },
  });
}
