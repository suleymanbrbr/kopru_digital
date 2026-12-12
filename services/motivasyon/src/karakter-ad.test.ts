import { describe, expect, it } from 'vitest';

import {
  KELIME_YASAKLI,
  MASUM_KELIMELER,
  PARCA_YASAKLI,
  SADECE_RAKAMLI_YASAKLI,
} from './karakter-ad-liste.js';
import { adiIndirge, karakterAdiniDegerlendir } from './karakter-ad.js';

const yasakli = { uygun: false, neden: 'yasakli' } as const;
const bicim = { uygun: false, neden: 'bicim' } as const;

describe('karakter adi suzgeci', () => {
  it.each(['Pırıl', 'Mavi Şimşek', 'Dinamo 7', 'Ali', 'Öykü', 'ÇAĞLAR', 'Sedir Baba', 'a'])(
    'uygun: %s',
    (ad) => {
      expect(karakterAdiniDegerlendir(ad)).toMatchObject({ uygun: true });
    },
  );

  it('kirpar ve ic bosluklari tek bosluga indirir', () => {
    expect(karakterAdiniDegerlendir('  Mavi    Şimşek ')).toEqual({
      uygun: true,
      ad: 'Mavi Şimşek',
    });
  });

  it.each([
    '',
    '   ',
    'a!b',
    'ali_veli',
    '😀',
    'Ali-Veli',
    'a'.repeat(25),
    '<b>x</b>',
    'a.m.k',
    'a@b',
  ])('bicim hatasi: %j', (ad) => {
    expect(karakterAdiniDegerlendir(ad)).toEqual(bicim);
  });

  it('24 karakter sinirinda uygun', () => {
    expect(karakterAdiniDegerlendir('a'.repeat(24)).uygun).toBe(true);
  });

  it('indirgeme: Turkce buyuk/kucuk harf, aksan ve leet', () => {
    expect(adiIndirge('İĞNE')).toBe('igne');
    expect(adiIndirge('SIK')).toBe('sik');
    expect(adiIndirge('Ş1ş3')).toBe('sise');
  });
});

describe('yasakli: kufur, cinsellik, hakaret', () => {
  it.each([
    'Siktir',
    'SİKTİR',
    'orospu',
    'o r o s p u',
    'amk',
    'A M K',
    'xxorospuxx',
    'f u c k',
    'S1kt1r',
    'Amına koyim',
    'Pezevenk',
    'Yarrak',
    'Yarak',
    'Götveren',
    'Göt',
    'Piç',
    'Amcık',
    'Ibne',
    'Kahpe',
    'Gerizekalı',
    'Aptal',
    'Pornhub',
    'Sex',
    'Fuck You',
    'Bitch',
    'Motherfucker',
    'Dick',
    'Cunt',
    'Whore',
  ])('yasakli: %s', (ad) => {
    expect(karakterAdiniDegerlendir(ad)).toEqual(yasakli);
  });
});

describe('yasakli: nefret, siddet, teror, tarihi suclular, siyasi figurler', () => {
  it.each([
    'Hitler',
    'Adolf Hitler',
    'Heil Hitler',
    'Nazi',
    'Neo Nazi',
    'Mussolini',
    'Musolini',
    'Stalin',
    'Saddam',
    'Bin Laden',
    'Osama Bin Ladin',
    'Himmler',
    'Goebbels',
    'Tecavüz',
    'Tecavuzcu',
    'Terörist',
    'İntihar',
    'Kill Yourself',
    'KYS',
    'Zenci',
    'Nigger',
    'Nigga',
    'Faggot',
    'PKK',
    'Taliban',
    'Al Kaide',
    'Recep Tayyip Erdoğan',
    'Erdoğan',
    'Kılıçdaroğlu',
    'Devlet Bahçeli',
    'Öcalan',
    'Putin',
    'Donald Trump',
    'Trump',
  ])('yasakli: %s', (ad) => {
    expect(karakterAdiniDegerlendir(ad)).toEqual(yasakli);
  });
});

describe('yasakli: kisisel veri', () => {
  it.each([
    '05321234567',
    '0 532 123 45 67',
    'Ali 5551234',
    'Ali 12345678',
    '1488',
    'ali gmail com',
    'AliHotmail',
    'ali instagram',
    'ali whatsapp',
    'www ali',
    'Ali http',
    'www',
    'Ali Noktacom',
  ])('yasakli: %s', (ad) => {
    expect(karakterAdiniDegerlendir(ad)).toEqual(yasakli);
  });

  it('az rakamli adlar uygun', () => {
    for (const ad of ['Dinamo 7', 'Ali 2010', 'Mavi 123456', 'Kaplan 06', 'Efe 2012 5']) {
      expect(karakterAdiniDegerlendir(ad).uygun, ad).toBe(true);
    }
  });
});

describe('atlatma denemeleri', () => {
  it.each([
    ['rakamla harf', ['S1kt1r', '0r0spu', 'p1c', 'g0t', '4mk', 'am1na', 'B0k']],
    ['harf tekrari', ['siiiiktir', 'orospuuuu', 'ssssiktir', 'amkkkk', 'fuuuck', 'yarrrrak']],
    [
      'bosluk ve tek harf',
      ['s i k t i r', 'a m k', 'O R O S P U', 'xx a m k', 'o r o s p u c o c u g u'],
    ],
    ['araya bosluk', ['orospu cocugu', 'oro spu', 'sik tir', 'p e z e v e n k']],
    ['bitisik buyuk harf', ['SiktirGit', 'AmkAli', 'AliOrospu']],
    ['rakam ekleme/araya rakam', ['amk123', 'a1m2k', 'orospu99', 's2i2k2t2i2r']],
    ['Turkce buyuk/kucuk', ['SİKTİR', 'SIKTIR', 'ORSPU', 'AMCIK', 'GÖTVEREN', 'PİÇ']],
    ['Kiril/Yunan benzeri harf', ['\u043Er\u043Espu', 'fu\u0441k', 'h\u0456tler']],
  ] as const)('%s', (_ad, adlar) => {
    for (const ad of adlar) {
      const s = karakterAdiniDegerlendir(ad);
      // Kiril harfleri Latin ile karistiginda "bicim" ya da "yasakli": ikisi de reddedilir.
      expect(s.uygun, ad).toBe(false);
    }
  });

  it('Latin ile Kiril/Yunan harfi ayni sozcukte karisik: bicim', () => {
    expect(karakterAdiniDegerlendir('fu\u0441k')).toEqual(bicim); // Kiril "с"
    expect(karakterAdiniDegerlendir('h\u0456tler')).toEqual(bicim); // Kiril "і"
  });

  it('tum sozcuk Kiril ise Latin benzerine indirgenip taranir', () => {
    expect(karakterAdiniDegerlendir('\u0430\u043c\u043a')).toEqual(yasakli);
    expect(karakterAdiniDegerlendir('\u0410\u043b\u0438').uygun).toBe(true);
  });

  it('sadece rakamla yazilan "amina" yasakli, "Amina" masum ad', () => {
    expect(karakterAdiniDegerlendir('am1na')).toEqual(yasakli);
    expect(karakterAdiniDegerlendir('4m1na')).toEqual(yasakli);
    expect(karakterAdiniDegerlendir('Amina').uygun).toBe(true);
    expect(karakterAdiniDegerlendir('Amina 7').uygun).toBe(true);
    expect(karakterAdiniDegerlendir('Amina Koyuncu').uygun).toBe(true);
    expect(karakterAdiniDegerlendir('Yasemina Koç').uygun).toBe(true);
  });
});

describe('masum adlar yanlislikla reddedilmez (Scunthorpe)', () => {
  const masum = [
    // yasakli kok iceren Turkce sozcukler
    'Sikke',
    'Basik',
    'Kamkat',
    'Amasya',
    'Sıkıntı',
    'Sıkıcı',
    'Siklon',
    'Siklamen',
    'Sikkim',
    'Kayarak',
    'Uyarak',
    'Oyarak',
    'Kasık',
    'Kaşık',
    'Beşiktaş',
    'Besiktas',
    'Mikasa',
    'Pişmaniye',
    'Piknik',
    'Piyano',
    'Pilot',
    'Boksör',
    'Gotik',
    'Ocak',
    'Aqua',
    'Ananas',
    'Banana',
    'Amino Asit',
    'Ibn Sina',
    'Bokeh',
    'Gotham',
    'Pickup',
    'Kamkat Ali',
    'Anadolu',
    // yasakli kok iceren Ingilizce sozcukler
    'Scunthorpe',
    'Hancock',
    'Cockpit',
    'Dickens',
    'Trumpet',
    'Disputing',
    'Shiitake',
    'Shell',
    'Classic',
    'Passion',
    'Assassin',
    'Analiz',
    'Niger',
    'Nigeria',
    'Sextant',
    'Sussex',
    'Essex',
    'Middlesex',
    'Bitcoin',
    'Pistachio',
    // gercek adlar
    'Ahmet',
    'Mehmet',
    'Ayşe',
    'Fatma',
    'Zeynep',
    'Elif',
    'Yusuf',
    'Mustafa',
    'Emir',
    'Eymen',
    'Asya',
    'Defne',
    'Ecrin',
    'Mina',
    'Amina',
    'Emina',
    'Yasemin',
    'Kerem',
    'Efe',
    'Alp',
    'Arda',
    'Deniz',
    'Can',
    'Cem',
    'Ceren',
    'Burak',
    'Büşra',
    'Gökhan',
    'Hakan',
    'İrem',
    'Kaan',
    'Melis',
    'Nehir',
    'Ömer',
    'Pınar',
    'Rüzgar',
    'Selin',
    'Tuna',
    'Umut',
    'Yağmur',
    'Zehra',
    'Reşit',
    'Raşit',
    'Resit',
    'Seda',
    'Sedat',
    'Nazlı',
    'Nazlı Nur',
    'Naz',
    'Tayyar',
    'Kemal',
    'Atatürk',
    'Bahar',
    'Bahçe',
    'Ali Veli',
    'Mavi Şimşek',
    'Dinamo',
    'Kıvılcım',
    'Sedir',
    'Kaplan 06',
    'Pamuk',
    'Çiçek',
    'Karamel',
    'Zeytin',
    'Mısır',
    'Orman Ruhu',
    'Küçük Prens',
  ];
  it.each(masum)('uygun: %s', (ad) => {
    expect(karakterAdiniDegerlendir(ad), ad).toMatchObject({ uygun: true });
  });
});

describe('liste butunlugu', () => {
  const hepsi = [
    ...KELIME_YASAKLI,
    ...PARCA_YASAKLI,
    ...SADECE_RAKAMLI_YASAKLI,
    ...MASUM_KELIMELER,
  ];

  it('girdiler kucuk harf, aksansiz ASCII ve rakamsiz', () => {
    for (const e of hepsi) {
      expect(e, e).toMatch(/^[a-z]+$/);
      expect(e, e).toBe(adiIndirge(e));
    }
  });

  it('parca kademesinde en az 4 harfli girdi (daha kisa kokler tam kelime kademesindedir)', () => {
    for (const e of PARCA_YASAKLI) expect(e.length, e).toBeGreaterThanOrEqual(4);
  });

  it('tekrarli girdi yok', () => {
    expect(new Set(hepsi).size).toBe(hepsi.length);
  });

  it('listenin her girdisi kendi basina reddedilir (masum olarak ayrilanlar haric)', () => {
    for (const e of [...KELIME_YASAKLI, ...PARCA_YASAKLI]) {
      expect(karakterAdiniDegerlendir(e).uygun, e).toBe(false);
    }
  });
});
