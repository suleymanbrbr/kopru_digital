import { apiHatasiMi } from '../api/tipler';
import type { KvDepo } from '../depo/kv';

/** Kuyrukta bekleyen bir degisiklik (ornegin yoklama). */
export interface KuyrukIsi {
  /** `istek_id`: istemcide uretilen idempotency anahtari; her denemede ayni gonderilir. */
  istekId: string;
  /** Isleyici anahtari, ornegin 'yoklama.kaydet'. */
  tur: string;
  /** JSON'a cevrilebilir yuk. */
  yuk: unknown;
  /** Isin ait oldugu kapsam (uyelik). Yalnizca etkin kapsamin isleri gonderilir. */
  kapsam: string;
  olusturulduAt: number;
  deneme: number;
  sonrakiDenemeAt: number;
  sonHata?: string;
  /** Son hatanin makine kodu (api `ayrinti` ya da adaptor kodu); arayuz Turkce mesaj secer. */
  sonHataKodu?: string;
}

export type IsIsleyici = (is: KuyrukIsi) => Promise<void>;

export interface AgGozlemcisi {
  cevrimiciMi: () => boolean;
  /** Baglanti degisince cagrilir; dondurulen fonksiyon aboneligi kaldirir. */
  abone: (dinleyici: (cevrimici: boolean) => void) => () => void;
}

export interface KuyrukSecenekleri {
  depo: KvDepo;
  yeniId: () => string;
  /** Gecerli kapsam (uyelik kimligi); yoksa null -> hicbir is gonderilmez. */
  kapsam: () => string | null;
  cevrimiciMi?: () => boolean;
  simdi?: () => number;
  anahtar?: string;
  enFazlaDeneme?: number;
  /** n. basarisiz denemeden sonra beklenecek ms. */
  gecikme?: (deneme: number) => number;
}

export interface BosaltmaSonucu {
  gonderilen: number;
  bekleyen: number;
  basarisiz: number;
}

interface Kalici {
  surum: 1;
  bekleyen: KuyrukIsi[];
  basarisiz: KuyrukIsi[];
}

/**
 * Uygulama kuyrugu ayarlari. Bekleme ustel artar, 60 sn'de tavan yapar (baglanti gelince en gec
 * 1 dakikada eslesme). Gecici ag/5xx hatasinda yaklasik 2 saat denenir (ilk 6 deneme ~63 sn,
 * sonrasi dakikada bir); ancak bundan sonra is `basarisiz`a duser.
 */
export const YOKLAMA_KUYRUGU = {
  gecikmeTavanMs: 60_000,
  enFazlaDeneme: 125,
  gecikme: (deneme: number) => Math.min(2 ** deneme * 1000, 60_000),
} as const;

/** `yetkisiz` sonrasi ayni isin yeniden denenmeden once beklenecek sure. */
export const YETKISIZ_BEKLEME_MS = 20_000;

const ustelGecikme = (deneme: number) => Math.min(2 ** deneme * 1000, 5 * 60_000);

/**
 * Kalici, sirali (FIFO) cevrimdisi mutasyon kuyrugu. Cevrimici olunca `bosalt` ile tekrar oynatilir.
 *  - Tekrar edilebilir hata (ag, 5xx): is kuyrukta kalir, ustel geri cekilme ile yeniden denenir;
 *    siradaki isler beklemeye alinir (sira korunur).
 *  - Kalici hata (4xx): is `basarisiz` listesine tasinir, kuyruk devam eder.
 *  - `yetkisiz`: is korunur, bosaltma durur (oturum yenilenince devam).
 */
export class OfflineKuyruk {
  private durum: Kalici;
  private readonly isleyiciler = new Map<string, IsIsleyici>();
  private readonly dinleyiciler = new Set<() => void>();
  private suruyor: Promise<BosaltmaSonucu> | null = null;
  private zamanlayici: ReturnType<typeof setTimeout> | null = null;
  /** `baglan` aktifken (ag izleniyor) bosaltma bitince yeniden deneme zamanlanir. */
  private ag: AgGozlemcisi | null = null;
  /** Bosaltma surerken yeni is eklendi: bitince bir tur daha calisir. */
  private tekrarBosalt = false;
  private readonly anahtar: string;

  constructor(private readonly sec: KuyrukSecenekleri) {
    this.anahtar = sec.anahtar ?? 'kopru.kuyruk.v1';
    this.durum = this.oku();
  }

  private simdi() {
    return this.sec.simdi?.() ?? Date.now();
  }

  private oku(): Kalici {
    const bos: Kalici = { surum: 1, bekleyen: [], basarisiz: [] };
    const ham = this.sec.depo.getString(this.anahtar);
    if (!ham) return bos;
    try {
      const v = JSON.parse(ham) as Partial<Kalici>;
      if (v.surum !== 1 || !Array.isArray(v.bekleyen) || !Array.isArray(v.basarisiz)) return bos;
      return { surum: 1, bekleyen: v.bekleyen, basarisiz: v.basarisiz };
    } catch {
      return bos;
    }
  }

  private yaz() {
    this.sec.depo.set(this.anahtar, JSON.stringify(this.durum));
    this.dinleyiciler.forEach((d) => {
      d();
    });
  }

  kaydet(tur: string, isleyici: IsIsleyici) {
    this.isleyiciler.set(tur, isleyici);
  }

  /** Isi ekler. Ayni `istekId` zaten kuyrukta/basarisizsa tekrar eklenmez. */
  ekle(tur: string, yuk: unknown, secenek?: { istekId?: string }): KuyrukIsi {
    const istekId = secenek?.istekId ?? this.sec.yeniId();
    const var_ = [...this.durum.bekleyen, ...this.durum.basarisiz].find(
      (i) => i.istekId === istekId,
    );
    if (var_) return var_;
    const is: KuyrukIsi = {
      istekId,
      tur,
      yuk,
      kapsam: this.sec.kapsam() ?? '',
      olusturulduAt: this.simdi(),
      deneme: 0,
      sonrakiDenemeAt: 0,
    };
    this.durum = { ...this.durum, bekleyen: [...this.durum.bekleyen, is] };
    if (this.suruyor) this.tekrarBosalt = true;
    this.yaz();
    return is;
  }

  bekleyenler(): readonly KuyrukIsi[] {
    return this.durum.bekleyen;
  }

  basarisizlar(): readonly KuyrukIsi[] {
    return this.durum.basarisiz;
  }

  /** Basarisiz bir isi yeniden kuyruga alir. */
  yenidenDene(istekId: string) {
    const is = this.durum.basarisiz.find((i) => i.istekId === istekId);
    if (!is) return;
    this.durum = {
      ...this.durum,
      basarisiz: this.durum.basarisiz.filter((i) => i.istekId !== istekId),
      bekleyen: [...this.durum.bekleyen, { ...is, deneme: 0, sonrakiDenemeAt: 0 }],
    };
    this.yaz();
  }

  /** Geri cekilmedeki isi beklemeden dener (kullanici "yeniden dene"ye basti). */
  hemenDene(istekId: string): Promise<BosaltmaSonucu> {
    this.durum = {
      ...this.durum,
      bekleyen: this.durum.bekleyen.map((i) =>
        i.istekId === istekId ? { ...i, sonrakiDenemeAt: 0 } : i,
      ),
    };
    this.yaz();
    return this.bosalt();
  }

  sil(istekId: string) {
    this.durum = {
      ...this.durum,
      bekleyen: this.durum.bekleyen.filter((i) => i.istekId !== istekId),
      basarisiz: this.durum.basarisiz.filter((i) => i.istekId !== istekId),
    };
    this.yaz();
  }

  abone(dinleyici: () => void) {
    this.dinleyiciler.add(dinleyici);
    return () => this.dinleyiciler.delete(dinleyici);
  }

  /** Tek seferde bir bosaltma calisir; eszamanli cagrilar ayni sonucu bekler. */
  bosalt(): Promise<BosaltmaSonucu> {
    this.suruyor ??= this.calistir().finally(() => {
      this.suruyor = null;
      // Zamanlama bosaltmayi kim cagirirsa cagirsin (ekran, ag olayi, zamanlayici) bitisine baglidir.
      this.planla();
      if (this.tekrarBosalt) {
        this.tekrarBosalt = false;
        void this.bosalt();
      }
    });
    return this.suruyor;
  }

  private sonuc(gonderilen: number): BosaltmaSonucu {
    return {
      gonderilen,
      bekleyen: this.durum.bekleyen.length,
      basarisiz: this.durum.basarisiz.length,
    };
  }

  private async calistir(): Promise<BosaltmaSonucu> {
    let gonderilen = 0;
    const cevrimici = this.sec.cevrimiciMi ?? (() => true);
    const enFazla = this.sec.enFazlaDeneme ?? 8;
    const gecikme = this.sec.gecikme ?? ustelGecikme;

    for (;;) {
      const kapsam = this.sec.kapsam();
      if (!cevrimici() || kapsam === null) break;
      const is = this.durum.bekleyen.find((i) => i.kapsam === kapsam);
      if (!is || is.sonrakiDenemeAt > this.simdi()) break;

      const isleyici = this.isleyiciler.get(is.tur);
      if (!isleyici) break; // isleyici henuz kayitli degil; isi koru

      try {
        await isleyici(is);
        this.durum = { ...this.durum, bekleyen: this.durum.bekleyen.filter((i) => i !== is) };
        this.yaz();
        gonderilen += 1;
      } catch (e) {
        if (apiHatasiMi(e) && e.kod === 'yetkisiz') {
          // Is korunur; ama sik sik (ve donguyle) denenmez: kisa bir ara verilir, kullanici "yeniden dene"
          // ile `hemenDene` cagirabilir.
          this.guncelle(is, {
            sonHataKodu: 'yetkisiz',
            sonrakiDenemeAt: this.simdi() + YETKISIZ_BEKLEME_MS,
          });
          break;
        }
        const tekrar = !apiHatasiMi(e) || e.yenidenDenenebilir;
        const deneme = is.deneme + 1;
        const hata = e instanceof Error ? e.message : String(e);
        const hataKodu = apiHatasiMi(e) ? (e.ayrinti ?? e.kod) : undefined;
        if (tekrar && deneme < enFazla) {
          this.guncelle(is, {
            deneme,
            sonHata: hata,
            ...(hataKodu ? { sonHataKodu: hataKodu } : {}),
            sonrakiDenemeAt: this.simdi() + gecikme(deneme),
          });
          break;
        }
        this.durum = {
          ...this.durum,
          bekleyen: this.durum.bekleyen.filter((i) => i !== is),
          basarisiz: [
            ...this.durum.basarisiz,
            { ...is, deneme, sonHata: hata, ...(hataKodu ? { sonHataKodu: hataKodu } : {}) },
          ],
        };
        this.yaz();
      }
    }
    return this.sonuc(gonderilen);
  }

  private guncelle(is: KuyrukIsi, degisim: Partial<KuyrukIsi>) {
    this.durum = {
      ...this.durum,
      bekleyen: this.durum.bekleyen.map((i) => (i === is ? { ...i, ...degisim } : i)),
    };
    this.yaz();
  }

  /**
   * Agi izler: cevrimici olunca bosaltir; geri cekilme bekleyen is varsa zamanlayiciyla tekrar dener.
   * Dondurulen fonksiyon her seyi birakir.
   */
  baglan(ag: AgGozlemcisi): () => void {
    this.ag = ag;
    const birak = ag.abone((cevrimici) => {
      if (cevrimici) void this.bosalt();
      else this.planla();
    });
    if (ag.cevrimiciMi()) void this.bosalt();
    return () => {
      birak();
      this.ag = null;
      if (this.zamanlayici) clearTimeout(this.zamanlayici);
      this.zamanlayici = null;
    };
  }

  /** Geri cekilmedeki ilk is icin zamanlayici kurar; `bosalt` bitisinde ve ag degisince cagrilir. */
  private planla() {
    if (this.zamanlayici) clearTimeout(this.zamanlayici);
    this.zamanlayici = null;
    const ag = this.ag;
    if (!ag) return;
    const siradaki = this.durum.bekleyen[0];
    if (!siradaki || !ag.cevrimiciMi()) return;
    const bekleme = Math.max(siradaki.sonrakiDenemeAt - this.simdi(), 0);
    if (bekleme === 0 && siradaki.deneme === 0) return;
    this.zamanlayici = setTimeout(() => {
      this.zamanlayici = null;
      void this.bosalt();
    }, bekleme + 50);
  }
}
