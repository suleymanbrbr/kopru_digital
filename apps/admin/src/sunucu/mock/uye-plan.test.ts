import { beforeEach, describe, expect, it } from 'vitest';

import { durumuSifirla, mockErisimAl, mockKodDogrula, mockPlatform, MOCK_KOD } from '.';

const kod = (y: { govde?: unknown }) => (y.govde as { error?: { code?: string } }).error?.code;

function dogrulanmis(telefon = '532 123 45 67') {
  const g = mockKodDogrula(telefon, MOCK_KOD).govde as { oturum_belirteci: string };
  const e = mockErisimAl(g.oturum_belirteci)?.belirtec ?? '';
  mockPlatform({
    erisim: e,
    yontem: 'POST',
    yol: 'ikinci-adim/kur',
    sorgu: new URLSearchParams(),
    govde: {},
  });
  mockPlatform({
    erisim: e,
    yontem: 'POST',
    yol: 'ikinci-adim/onayla',
    sorgu: new URLSearchParams(),
    govde: { kod: MOCK_KOD },
  });
  return e;
}

const cagri = (e: string, yontem: string, yol: string, govde?: unknown, sorgu = '') =>
  mockPlatform({ erisim: e, yontem, yol, sorgu: new URLSearchParams(sorgu), govde });

beforeEach(() => {
  durumuSifirla();
});

interface UyeYanit {
  uyelikler: { uyelik_id: string; kullanici_id: string; rol: string; telefon_maskeli: string }[];
  sonraki_imlec: string | null;
}

describe('mock kurum üyeleri', () => {
  it('sayfalar, role göre süzer; taklit hedefi listeden seçilebilir', () => {
    const e = dogrulanmis();
    const kurum = (cagri(e, 'GET', 'kurumlar').govde as { kurumlar: { id: string }[] }).kurumlar[0];
    const url = `kurumlar/${kurum?.id}/uyelikler`;
    const s1 = cagri(e, 'GET', url, undefined, 'limit=10').govde as UyeYanit;
    expect(s1.uyelikler).toHaveLength(10);
    expect(s1.sonraki_imlec).not.toBeNull();
    const s2 = cagri(e, 'GET', url, undefined, `limit=10&imlec=${s1.sonraki_imlec}`)
      .govde as UyeYanit;
    expect(s2.uyelikler[0]?.uyelik_id).not.toBe(s1.uyelikler[0]?.uyelik_id);
    const ogretmenler = cagri(e, 'GET', url, undefined, 'rol=ogretmen').govde as UyeYanit;
    expect(ogretmenler.uyelikler.every((u) => u.rol === 'ogretmen')).toBe(true);
    expect(JSON.stringify(ogretmenler)).not.toMatch(/"eposta":/);

    const hedef = ogretmenler.uyelikler[0];
    const t = cagri(e, 'POST', 'taklit', {
      hedef_kullanici_id: hedef?.kullanici_id,
      kurum_id: kurum?.id,
      neden: 'Üye listesinden taklit',
    });
    expect(t.durum).toBe(200);
    expect((t.govde as { rol: string }).rol).toBe('ogretmen');
    expect(cagri(e, 'GET', 'kurumlar/0190a100-0000-7000-8000-00000000ffff/uyelikler').durum).toBe(
      404,
    );
  });
});

describe('mock planlar', () => {
  it('listeler; yönetici ürün kodunu yazar/siler, çakışma 409, destek 403, denetlenir', () => {
    const e = dogrulanmis();
    const liste = cagri(e, 'GET', 'planlar').govde as {
      planlar: { kod: string; surum: number; magaza_urun_kodlari: unknown }[];
    };
    expect(liste.planlar.map((p) => p.kod)).toContain('ekip');
    const yol = 'planlar/ekip/magaza-urun-kodlari';
    expect(cagri(e, 'PATCH', yol, { apple: 'com.kopru.ekip' }).durum).toBe(400); // neden yok
    const yaz = cagri(e, 'PATCH', yol, { apple: 'com.kopru.ekip', neden: 'mağaza tanımı yapıldı' });
    expect(yaz.durum).toBe(200);
    const sonra = cagri(e, 'GET', 'planlar').govde as typeof liste;
    expect(
      sonra.planlar.filter((p) => p.kod === 'ekip').every((p) => p.magaza_urun_kodlari !== null),
    ).toBe(true);
    const catisma = cagri(e, 'PATCH', 'planlar/kurum/magaza-urun-kodlari', {
      apple: 'com.kopru.ekip',
      neden: 'mağaza tanımı yapıldı',
    });
    expect(catisma.durum).toBe(409);
    expect(cagri(e, 'PATCH', yol, { apple: null, neden: 'mağaza tanımı silindi' }).durum).toBe(200);
    expect(
      (cagri(e, 'GET', 'planlar').govde as typeof liste).planlar.every(
        (p) => p.magaza_urun_kodlari === null,
      ),
    ).toBe(true);
    expect(
      cagri(e, 'PATCH', 'planlar/yok/magaza-urun-kodlari', {
        apple: 'com.kopru.y',
        neden: 'mağaza tanımı yapıldı',
      }).durum,
    ).toBe(404);

    const destek = dogrulanmis('501 123 45 67');
    expect(cagri(destek, 'GET', 'planlar').durum).toBe(200);
    const yasak = cagri(destek, 'PATCH', yol, {
      apple: 'com.kopru.z',
      neden: 'mağaza tanımı yapıldı',
    });
    expect(yasak.durum).toBe(403);
    expect(kod(yasak)).toBe('platform_izin_yok');
    const denetim = cagri(e, 'GET', 'denetim', undefined, 'eylem=platform.*').govde as {
      kayitlar: { eylem: string }[];
    };
    expect(denetim.kayitlar.some((k) => k.eylem === 'platform.plan_magaza_kodlari')).toBe(true);
  });
});
