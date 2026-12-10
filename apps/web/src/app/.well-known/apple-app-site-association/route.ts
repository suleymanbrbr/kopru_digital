import { appleDogrulamaBelgesi, belgeYaniti } from '@/sunucu/uygulama-baglantisi';

export const dynamic = 'force-dynamic';

export function GET() {
  return belgeYaniti(appleDogrulamaBelgesi(process.env));
}
