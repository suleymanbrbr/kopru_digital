import { gunGrupla } from './gunGrupla';

describe('gunGrupla', () => {
  it('bitisik olmayan ayni gunleri tek grupta toplar ve yeniden eskiye siralar', () => {
    const girdi = [
      { id: 'a', gun: '2026-12-13' },
      { id: 'b', gun: '2026-12-16' },
      { id: 'c', gun: '2026-12-13' },
      { id: 'd', gun: '2026-12-15' },
    ];
    const g = gunGrupla(girdi);
    expect(g.map((x) => x.gun)).toEqual(['2026-12-16', '2026-12-15', '2026-12-13']);
    expect(g[2]?.kayitlar.map((k) => k.id)).toEqual(['a', 'c']);
  });

  it('bos listede bos doner', () => {
    expect(gunGrupla([])).toEqual([]);
  });
});
