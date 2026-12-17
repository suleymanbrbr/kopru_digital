import { NextResponse, type NextRequest } from 'next/server';

import { epostaKodDogrulaGovdeSema, epostaSema, kodSema } from '@/oturum/tipler';
import { cerezYaz, govdeOku, hataYaniti, hatayiCevir } from '@/sunucu/bff';
import { kimlik } from '@/sunucu/kimlik';

export async function POST(request: NextRequest) {
  const govde = await govdeOku(request, epostaKodDogrulaGovdeSema);
  if ('yanit' in govde) return govde.yanit;

  const eposta = epostaSema.safeParse(govde.veri.eposta);
  const kod = kodSema.safeParse(govde.veri.kod);
  if (!eposta.success) return hataYaniti('eposta_gecersiz', 'E-posta adresi geçersiz.', 400);
  if (!kod.success) return hataYaniti('otp_gecersiz', 'Kod geçersiz.', 400);

  try {
    const adaptor = kimlik();
    const { oturumBelirteci } = await adaptor.epostaKodDogrula(eposta.data, kod.data);
    const { oturum, oturumBelirteci: yeni } = await adaptor.oturumAl(oturumBelirteci);
    const yanit = NextResponse.json(oturum);
    cerezYaz(yanit, request, yeni ?? oturumBelirteci);
    return yanit;
  } catch (hata) {
    return hatayiCevir(hata);
  }
}
