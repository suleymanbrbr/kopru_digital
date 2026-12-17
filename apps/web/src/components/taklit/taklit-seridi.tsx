'use client';

import { t } from '@kopru/i18n';
import { Eye } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Dugme } from '@/components/ui/button';
import { useOturum } from '@/oturum/saglayici';

function kalanMetni(ms: number): string {
  const toplam = Math.max(0, Math.floor(ms / 1000));
  const dk = Math.floor(toplam / 60);
  const sn = toplam % 60;
  return `${String(dk)}:${String(sn).padStart(2, '0')}`;
}

/**
 * Taklit oturumunun her sayfada gorunen, kapatilamayan seridi (ADR 0013): kimin adina, salt okunur, kalan sure
 * ve "Taklitten cik". Arayuz katmani kullanici kolayligidir; yazma yasagi `api`de (ve BFF'de) zorlanir.
 *
 * Ek olarak taklitte form gonderimleri (Enter dahil) yakalanip engellenir ve gonderme dugmeleri
 * devre disi gorunur (`html[data-taklit]`, `globals.css`).
 */
export function TaklitSeridi() {
  const { durum, taklitCik } = useOturum();
  const oturum = durum.tur === 'hazir' ? durum.oturum : null;
  const taklit = oturum?.taklit ?? null;
  const bitisAt = oturum?.bitisAt ?? null;
  const kutu = useRef<HTMLElement>(null);
  const [simdi, setSimdi] = useState(() => Date.now());
  const [cikiliyor, setCikiliyor] = useState(false);
  const cikildi = useRef(false);
  const [uyari, setUyari] = useState(false);

  useEffect(() => {
    if (!taklit) return;
    const kok = document.documentElement;
    kok.dataset.taklit = '1';
    const olc = () => {
      kok.style.setProperty('--taklit-h', `${String(kutu.current?.offsetHeight ?? 0)}px`);
    };
    olc();
    const izleyici = new ResizeObserver(olc);
    if (kutu.current) izleyici.observe(kutu.current);

    let zamanlayici: ReturnType<typeof setTimeout> | undefined;
    const engelle = (olay: Event) => {
      olay.preventDefault();
      olay.stopPropagation();
      setUyari(true);
      clearTimeout(zamanlayici);
      zamanlayici = setTimeout(() => {
        setUyari(false);
      }, 5000);
    };
    document.addEventListener('submit', engelle, true);
    return () => {
      document.removeEventListener('submit', engelle, true);
      izleyici.disconnect();
      clearTimeout(zamanlayici);
      delete kok.dataset.taklit;
      kok.style.removeProperty('--taklit-h');
    };
  }, [taklit]);

  useEffect(() => {
    if (!taklit) return;
    const aralik = setInterval(() => {
      setSimdi(Date.now());
    }, 1000);
    return () => {
      clearInterval(aralik);
    };
  }, [taklit]);

  const kalanMs = bitisAt ? Date.parse(bitisAt) - simdi : 0;
  const bitti = Boolean(taklit) && kalanMs <= 0;
  const cik = () => {
    if (cikildi.current) return;
    cikildi.current = true;
    setCikiliyor(true);
    void taklitCik();
  };
  // Sure dolunca belirtec zaten gecersizdir: otomatik cikis oturumu ve cerezi temizler.
  useEffect(() => {
    if (bitti && !cikildi.current) {
      cikildi.current = true;
      void taklitCik();
    }
  }, [bitti, taklitCik]);

  if (!taklit) return null;
  const ad = oturum?.kullanici.ad ?? '';
  return (
    <section
      ref={kutu}
      aria-label={t('taklit.baslik')}
      data-taklit-seridi
      className="sticky top-[var(--afis-h,0px)] z-[49] flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-uyari/50 bg-uyari-yumusak px-4 py-2 text-sm text-metin"
    >
      <Eye className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 font-medium">
        {ad ? t('taklit.serit', { ad }) : t('taklit.seritAdsiz')}
        <span className="ml-2 font-normal text-metin-ikincil tabular-nums">
          {t('taklit.kalan', { sure: kalanMetni(kalanMs) })}
        </span>
      </p>
      {uyari ? (
        <p role="alert" className="font-medium text-hata">
          {t('taklit.saltOkunurUyari')}
        </p>
      ) : null}
      <Dugme gorunum="ikincil" boyut="sm" onClick={cik} disabled={cikiliyor} data-taklit-cik>
        {cikiliyor ? t('taklit.cikiliyor') : t('taklit.cik')}
      </Dugme>
    </section>
  );
}
