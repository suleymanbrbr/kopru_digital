'use client';

import {
  MODUL_KODLARI,
  ModulAyarlariYanitSema,
  ModulAyariYazYanitSema,
  type ModulKodu,
} from '@kopru/contracts';
import { t } from '@kopru/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Puzzle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { BosDurum } from '@/components/bos-durum';
import { HataDurumu } from '@/components/hata-durumu';
import {
  BildirimKutusu,
  basari,
  basarisiz,
  ListeIskeleti,
  type Bildirim,
} from '@/components/hesap/ortak';
import { BolumKapisi } from '@/components/kabuk/bolum-yer-tutucu';
import { SayfaBasligi } from '@/components/kabuk/sayfa-basligi';
import { Alan } from '@/components/operasyon/ortak';
import { dugmeStili } from '@/components/ui/button';
import { Kart } from '@/components/ui/kart';
import { Secim } from '@/components/ui/secim';
import { useKurum } from '@/kurum/baglam';
import { hataMesaji } from '@/lib/api';
import { cn } from '@/lib/cn';
import { hesapIstek } from '@/lib/hesap-istek';
import { useGruplar, useKademeler } from '@/lib/operasyon-verisi';
import { yenidenDene } from '@/lib/sayfali-sorgu';
import { izinli } from '@/lib/yetki';

/** Sahip/yonetici: modulleri kurum ve grup duzeyinde ac/kapa (alt duzey yalniz daraltir). */
export function ModullerEkrani() {
  return (
    <BolumKapisi bolum="moduller">
      <ModullerIcerigi />
    </BolumKapisi>
  );
}

const anahtar = (kurumId: string) => ['hesap', kurumId, 'modul-ayarlari'] as const;

type Deger = 'miras' | 'acik' | 'kapali';

function ModullerIcerigi() {
  const { uyelik, rol } = useKurum();
  const kurumId = uyelik.kurumId;
  const yazabilir = izinli(rol, 'modul.ayar.yaz');
  const istemci = useQueryClient();
  const [bildirim, setBildirim] = useState<Bildirim>(null);
  const gruplar = useGruplar(kurumId);
  const kademeler = useKademeler(kurumId);

  const q = useQuery({
    queryKey: anahtar(kurumId),
    retry: yenidenDene,
    queryFn: () =>
      hesapIstek(`kurumlar/${kurumId}/modul-ayarlari`, { sema: ModulAyarlariYanitSema }),
  });

  const yaz = useMutation({
    mutationFn: (g: {
      modul: ModulKodu;
      kapsam: 'kurum' | 'kademe' | 'grup';
      kapsamId?: string;
      acik: boolean | null;
    }) =>
      hesapIstek(`kurumlar/${kurumId}/modul-ayarlari`, {
        yontem: 'PUT',
        govde: {
          modul_kodu: g.modul,
          kapsam: g.kapsam,
          ...(g.kapsamId ? { kapsam_id: g.kapsamId } : {}),
          acik: g.acik,
        },
        sema: ModulAyariYazYanitSema,
      }),
    onSuccess: async () => {
      setBildirim(basari(t('moduller.kaydedildi')));
      await Promise.all([
        istemci.invalidateQueries({ queryKey: anahtar(kurumId) }),
        // Yan menu ve rota kapilari cozulmus modul listesinden okunur.
        istemci.invalidateQueries({ queryKey: ['kurum-baglami', kurumId] }),
      ]);
    },
    onError: (hata) => {
      setBildirim(basarisiz(hata));
    },
  });

  const kurumKapali = (m: ModulKodu) => q.data?.kurum_etkin[m] === false;
  return (
    <>
      <SayfaBasligi baslik={t('moduller.baslik')} aciklama={t('moduller.aciklama')} />
      <div className="mb-4">
        <BildirimKutusu bildirim={bildirim} />
      </div>
      {!yazabilir ? (
        <Kart>
          <BosDurum
            className="py-14"
            ikon={Puzzle}
            baslik={t('moduller.baslik')}
            aciklama={t('moduller.yetkiYok')}
          />
        </Kart>
      ) : q.isPending ? (
        <Kart>
          <ListeIskeleti satir={6} />
        </Kart>
      ) : q.isError ? (
        <Kart>
          <HataDurumu
            baslik={t('moduller.yuklenemedi')}
            aciklama={hataMesaji(q.error)}
            tekrarDene={() => void q.refetch()}
          />
        </Kart>
      ) : (
        <div className="flex flex-col gap-6">
          <Kart aria-labelledby="modul-kurum" className="overflow-hidden">
            <div className="border-b border-kenar px-4 py-3">
              <h2 id="modul-kurum" className="text-base font-semibold">
                {t('moduller.kurumBolumu')}
              </h2>
              <p className="text-sm text-metin-ikincil">{t('moduller.kurumAciklama')}</p>
            </div>
            <ul>
              {MODUL_KODLARI.map((m) => {
                const acik = !kurumKapali(m);
                return (
                  <li
                    key={m}
                    className="flex items-center justify-between gap-3 border-b border-kenar px-4 py-3 last:border-0"
                  >
                    <span className="font-medium">{t(`modul.${m}`)}</span>
                    <Anahtar
                      etiket={t('moduller.durumEtiketi', {
                        modul: t(`modul.${m}`),
                        durum: t(acik ? 'moduller.acik' : 'moduller.kapali'),
                      })}
                      acik={acik}
                      devre={yaz.isPending}
                      degisti={(yeni) => {
                        yaz.mutate({ modul: m, kapsam: 'kurum', acik: yeni ? null : false });
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          </Kart>

          <AltDuzey
            kimlik="kademe"
            kapsam="kademe"
            baslik={t('moduller.kademeBolumu')}
            aciklama={t('moduller.kademeAciklama')}
            secEtiketi={t('moduller.kademeSec')}
            secmedin={t('moduller.kademeSecmedin')}
            yokMetni={t('moduller.kademeYok')}
            secenekler={kademeler.liste.map((k) => ({ id: k.id, etiket: k.ad }))}
            yukleniyor={kademeler.yukleniyor}
            ayarlar={q.data.ayarlar}
            kurumKapali={kurumKapali}
            devre={yaz.isPending}
            yaz={(g) => {
              yaz.mutate(g);
            }}
          />
          <AltDuzey
            kimlik="grup"
            kapsam="grup"
            baslik={t('moduller.grupBolumu')}
            aciklama={t('moduller.grupAciklama')}
            secEtiketi={t('moduller.grupSec')}
            secmedin={t('moduller.grupSecmedin')}
            yokMetni={t('moduller.grupYok')}
            secenekler={gruplar.secenekler}
            yukleniyor={gruplar.yukleniyor}
            ayarlar={q.data.ayarlar}
            kurumKapali={kurumKapali}
            devre={yaz.isPending}
            yaz={(g) => {
              yaz.mutate(g);
            }}
          />

          <Link href={`/${kurumId}/panel`} className={dugmeStili({ gorunum: 'ikincil' })}>
            {t('moduller.panelGit')}
          </Link>
        </div>
      )}
    </>
  );
}

interface AltDuzeyProps {
  kimlik: string;
  kapsam: 'kademe' | 'grup';
  baslik: string;
  aciklama: string;
  secEtiketi: string;
  secmedin: string;
  yokMetni: string;
  secenekler: { id: string; etiket: string }[];
  yukleniyor: boolean;
  ayarlar: { kapsam: string; kapsam_id: string; modul_kodu: string; acik: boolean }[];
  kurumKapali: (m: ModulKodu) => boolean;
  devre: boolean;
  yaz: (g: {
    modul: ModulKodu;
    kapsam: 'kademe' | 'grup';
    kapsamId: string;
    acik: boolean | null;
  }) => void;
}

/** Kademe ya da grup duzeyinde modul ayari: secilen kapsam icin her modul miras / acik / kapali. */
function AltDuzey(p: AltDuzeyProps) {
  const [secili, setSecili] = useState('');
  const deger = (m: ModulKodu): Deger => {
    const a = p.ayarlar.find(
      (x) => x.kapsam === p.kapsam && x.kapsam_id === secili && x.modul_kodu === m,
    );
    return a ? (a.acik ? 'acik' : 'kapali') : 'miras';
  };
  return (
    <Kart
      aria-labelledby={`modul-${p.kimlik}`}
      className="overflow-hidden"
      data-testid={`modul-${p.kimlik}`}
    >
      <div className="border-b border-kenar px-4 py-3">
        <h2 id={`modul-${p.kimlik}`} className="text-base font-semibold">
          {p.baslik}
        </h2>
        <p className="text-sm text-metin-ikincil">{p.aciklama}</p>
      </div>
      {p.secenekler.length === 0 && !p.yukleniyor ? (
        <p className="px-4 py-5 text-sm text-metin-ikincil">{p.yokMetni}</p>
      ) : (
        <div className="flex flex-col gap-4 p-4">
          <Alan etiket={p.secEtiketi} className="max-w-sm">
            {(o) => (
              <Secim
                {...o}
                value={secili}
                onChange={(e) => {
                  setSecili(e.target.value);
                }}
              >
                <option value="">{p.secmedin}</option>
                {p.secenekler.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.etiket}
                  </option>
                ))}
              </Secim>
            )}
          </Alan>
          {secili ? (
            <ul className="divide-y divide-kenar rounded-orta border border-kenar">
              {MODUL_KODLARI.map((m) => {
                const ustKapali = p.kurumKapali(m);
                const d = ustKapali ? 'kapali' : deger(m);
                return (
                  <li
                    key={m}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <span className="font-medium">{t(`modul.${m}`)}</span>
                    <span className="flex items-center gap-3">
                      {ustKapali ? (
                        <span className="text-sm text-metin-ikincil">
                          {t('moduller.kurumdaKapali')}
                        </span>
                      ) : null}
                      <Secim
                        aria-label={t('moduller.durumEtiketi', {
                          modul: t(`modul.${m}`),
                          durum: t(
                            `moduller.${d === 'miras' ? 'mirasAl' : d === 'acik' ? 'acik' : 'kapali'}`,
                          ),
                        })}
                        className="w-44"
                        disabled={ustKapali || p.devre}
                        value={d}
                        onChange={(e) => {
                          const yeni = e.target.value as Deger;
                          p.yaz({
                            modul: m,
                            kapsam: p.kapsam,
                            kapsamId: secili,
                            acik: yeni === 'miras' ? null : yeni === 'acik',
                          });
                        }}
                      >
                        <option value="miras">{t('moduller.mirasAl')}</option>
                        <option value="acik">{t('moduller.acik')}</option>
                        <option value="kapali">{t('moduller.kapali')}</option>
                      </Secim>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      )}
    </Kart>
  );
}

/** Acik/kapali anahtari (`role="switch"`): klavye (bosluk/enter) ve ekran okuyucu uyumlu. */
function Anahtar({
  etiket,
  acik,
  devre,
  degisti,
}: {
  etiket: string;
  acik: boolean;
  devre: boolean;
  degisti: (acik: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acik}
      aria-label={etiket}
      disabled={devre}
      onClick={() => {
        degisti(!acik);
      }}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-kenar transition-colors disabled:opacity-50',
        acik ? 'bg-birincil' : 'bg-yuzey-ikincil',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'inline-block size-5 rounded-full bg-yuzey shadow transition-transform',
          acik ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}
