'use client';

import { t } from '@kopru/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { Alan, Secim } from '../ui/alan';
import { OnayPenceresi } from '../ui/onay-penceresi';
import { Uyari } from '../ui/uyari';
import { hedefGecerli, hedefGovde, KisiHedefiAlani, type HedefTuru } from './kisi-hedefi';

import { platform } from '@/lib/api';
import type { KurumOlusturGovde, KurumOlusturSonuc } from '@/lib/tipler';

type Tur = KurumOlusturGovde['tur'];
type Rol = NonNullable<KurumOlusturGovde['rol']>;

/**
 * "Kurum oluştur" (kapalı kayıt, ADR 0012): kurumu platform yöneticisi açar, atanan kişi telefonuyla ya da e-postasıyla girer.
 * Bireysel kurumda atanan kişi her zaman sahiptir (yönetici seçeneği kapanır).
 */
export function KurumOlusturPenceresi({ acik, onKapat }: { acik: boolean; onKapat: () => void }) {
  const istemci = useQueryClient();
  const [ad, setAd] = useState('');
  const [tur, setTur] = useState<Tur>('kurum');
  const [hedefTur, setHedefTur] = useState<HedefTuru>('telefon');
  const [hedef, setHedef] = useState('');
  const [rol, setRol] = useState<Rol>('sahip');
  const [gorunenAd, setGorunenAd] = useState('');
  const [sonuc, setSonuc] = useState<KurumOlusturSonuc | null>(null);

  const etkinRol: Rol = tur === 'bireysel' ? 'sahip' : rol;
  const olustur = useMutation({
    mutationFn: () => {
      const govde: KurumOlusturGovde = {
        ad: ad.trim(),
        tur,
        ...hedefGovde(hedefTur, hedef),
        rol: etkinRol,
        ...(gorunenAd.trim() ? { sahip_gorunen_ad: gorunenAd.trim() } : {}),
      };
      return platform.yolla<KurumOlusturSonuc>('kurumlar', govde);
    },
    onSuccess: async (s) => {
      setSonuc(s);
      await istemci.invalidateQueries({ queryKey: ['kurumlar'] });
    },
  });

  if (sonuc) {
    return (
      <OnayPenceresi
        acik={acik}
        onKapat={onKapat}
        baslik={t('yonetim.kurumlar.olusturuldu')}
        onayEtiketi={t('yonetim.kurumlar.olusturYonetimeGit')}
        onOnayla={onKapat}
      >
        <Uyari ton="basari">{sonuc.kurum.ad}</Uyari>
        {sonuc.sahip_yeni_kullanici ? (
          <Uyari ton="bilgi">{t('yonetim.kurumlar.olusturYeniKullanici')}</Uyari>
        ) : null}
        <Link
          href={`/kurumlar/${sonuc.kurum.id}`}
          className="text-sm font-medium text-birincil underline-offset-2 hover:underline"
        >
          {t('yonetim.kurumlar.olusturYonetimeGit')}
        </Link>
      </OnayPenceresi>
    );
  }

  return (
    <OnayPenceresi
      acik={acik}
      onKapat={onKapat}
      baslik={t('yonetim.kurumlar.olusturBaslik')}
      aciklama={t('yonetim.kurumlar.olusturAciklama')}
      onayEtiketi={t('yonetim.kurumlar.olusturEtiket')}
      bekliyor={olustur.isPending}
      hata={olustur.error}
      gecerli={ad.trim().length > 0 && hedefGecerli(hedefTur, hedef)}
      onOnayla={() => {
        olustur.mutate();
      }}
    >
      <Alan
        etiket={t('yonetim.kurumlar.olusturAd')}
        maxLength={200}
        value={ad}
        onChange={(e) => {
          setAd(e.target.value);
        }}
        required
      />
      <Secim
        etiket={t('yonetim.kurumlar.olusturTur')}
        value={tur}
        onChange={(e) => {
          setTur(e.target.value as Tur);
        }}
      >
        <option value="bireysel">{t('yonetim.tur.bireysel')}</option>
        <option value="ekip">{t('yonetim.tur.ekip')}</option>
        <option value="kurum">{t('yonetim.tur.kurum')}</option>
      </Secim>
      <KisiHedefiAlani
        tur={hedefTur}
        deger={hedef}
        turDegisti={setHedefTur}
        degerDegisti={setHedef}
        telefonEtiketi={t('yonetim.kurumlar.olusturTelefon')}
        epostaEtiketi={t('yonetim.kurumlar.olusturEposta')}
      />
      <Secim
        etiket={t('yonetim.kurumlar.olusturRol')}
        value={etkinRol}
        disabled={tur === 'bireysel'}
        onChange={(e) => {
          setRol(e.target.value as Rol);
        }}
      >
        <option value="sahip">{t('yonetim.kurumlar.olusturRolSahip')}</option>
        <option value="yonetici">{t('yonetim.kurumlar.olusturRolYonetici')}</option>
      </Secim>
      <Alan
        etiket={t('yonetim.kurumlar.olusturGorunenAd')}
        maxLength={200}
        value={gorunenAd}
        onChange={(e) => {
          setGorunenAd(e.target.value);
        }}
      />
    </OnayPenceresi>
  );
}
