import { NextResponse, type NextRequest } from 'next/server';

import { epostaKodIsteGovdeSema, epostaSema } from '@/oturum/tipler';
import { govdeOku, hataYaniti, hatayiCevir } from '@/sunucu/bff';
import { kimlik } from '@/sunucu/kimlik';

export async function POST(request: NextRequest) {
  const govde = await govdeOku(request, epostaKodIsteGovdeSema);
  if ('yanit' in govde) return govde.yanit;

  const eposta = epostaSema.safeParse(govde.veri.eposta);
  if (!eposta.success) return hataYaniti('eposta_gecersiz', 'E-posta adresi geçersiz.', 400);

  try {
    return NextResponse.json(await kimlik().epostaKodIste(eposta.data));
  } catch (hata) {
    return hatayiCevir(hata);
  }
}
