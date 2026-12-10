import { assetlinksBelgesi, belgeYaniti } from '@/sunucu/uygulama-baglantisi';

export const dynamic = 'force-dynamic';

export function GET() {
  return belgeYaniti(assetlinksBelgesi(process.env));
}
