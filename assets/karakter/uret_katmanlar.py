# =====================================================================================================
# Birlesim, kozmetik katmanlari ve ruh hali ifadeleri (uret.py'deki govde cizimlerinin ustune).
#
# Kaynak dogruluk: bu betik ve uret.py. Cikti (assets/karakter altina):
#   svg/<tur>-<asama>.svg      plaka + govde (kozmetiksiz, tam belge)
#   katmanlar.json             web ve mobilin ayni sekilde birlestirdigi parcalar (govde, kozmetik, ruh hali)
#   onizleme.html              gelistirici onizlemesi (tum kozmetikler x 15 karakter)
# Kullanim: python3 assets/karakter/uret_katmanlar.py
# Katman sirasi (alttan uste): arka (arka plan/cerceve ya da varsayilan plaka) < govde < ruh hali
#   < aksesuar < gozluk < sapka.
# Kozmetik kodlari sunucudaki katalogdan gelir (services/motivasyon); burada yalniz CIZIMLER vardir.
# =====================================================================================================
import json
import math
import os

from uret import (DA, DD, DG, KB, KD, SD, SF, dantenna, dinamo, kivilcim, sedir, star)

SC_ = {("kivilcim", 4): .86, ("kivilcim", 5): .76, ("sedir", 3): .92, ("sedir", 4): .88, ("sedir", 5): .82, ("dinamo", 5): .92}
TURLER = ("kivilcim", "dinamo", "sedir")
CIZIM = {"kivilcim": kivilcim, "dinamo": dinamo, "sedir": sedir}


def sar(tur, n, ic):
    k = SC_.get((tur, n))
    return f'<g transform="translate(128 238) scale({k}) translate(-128 -238)">{ic}</g>' if k and ic else ic


# --- Tur bazli ek renkler ----------------------------------------------------------------------------
YUZ = {"kivilcim": KB, "dinamo": DD, "sedir": SF}  # gozlerin oturdugu yuzey (ifade ortusu)
MUREKKEP = {"kivilcim": KD, "dinamo": DG, "sedir": SD}  # kapali goz / kas cizgisi
CERCEVE_KOYU = {"kivilcim": "#3B1F4A", "dinamo": "#F4F7FB", "sedir": "#2B3A2E"}
CERCEVE_BILGIN = {"kivilcim": "#5B3A29", "dinamo": "#FFB84D", "sedir": "#5B3A29"}
PLAKA = {"kivilcim": "#4A3157", "dinamo": "#2F4A6D", "sedir": "#33563F"}


def E(x, y, r, sekil="c", kapak=None):
    return {"x": x, "y": y, "r": r, "sekil": sekil, "kapak": kapak or r + 2}


def _d(x, y, er):
    return E(x, y, er, "r", er + 3)


# Baglanti noktalari ("anchor sheet"): govde cizim koordinatlarinda (olceklemeden once).
#  sapka=(x, y, genislik, aci, imza_yeniden)  y = sapkanin oturdugu taban cizgisi
#  goz=[...]  boyun=(x, y, genislik)  kitap=(x, y, olcek)
ANK = {
    ("kivilcim", 1): dict(sapka=(128, 78, 72, -4, 0), goz=[], boyun=(128, 186, 112), kitap=(150, 206, 1.0)),
    ("kivilcim", 2): dict(sapka=(128, 106, 72, -6, 0), goz=[E(102, 150, 11), E(154, 150, 11)], boyun=(128, 198, 104), kitap=(128, 206, .95)),
    ("kivilcim", 3): dict(sapka=(128, 66, 74, -6, 0), goz=[E(106, 108, 11), E(150, 108, 11)], boyun=(128, 152, 84), kitap=(128, 208, .95)),
    ("kivilcim", 4): dict(sapka=(128, 68, 76, -6, 0), goz=[E(106, 114, 10), E(150, 114, 10)], boyun=(128, 148, 86), kitap=(128, 210, 1.0)),
    ("kivilcim", 5): dict(sapka=(128, 66, 76, -6, 0), goz=[E(108, 116, 8), E(148, 116, 8)], boyun=(128, 148, 88), kitap=(128, 210, 1.0)),
    ("dinamo", 1): dict(sapka=(128, 66, 86, 0, 1), goz=[E(128, 108, 10, "c", 19)], boyun=(128, 144, 108), kitap=(128, 184, .9)),
    ("dinamo", 2): dict(sapka=(128, 100, 96, 0, 1), goz=[_d(102.1, 142, 10), _d(153.9, 142, 10)], boyun=(128, 184, 130), kitap=(128, 198, .95)),
    ("dinamo", 3): dict(sapka=(128, 68, 96, 0, 1), goz=[_d(102, 106, 9), _d(154, 106, 9)], boyun=(128, 152, 88), kitap=(128, 198, .95)),
    ("dinamo", 4): dict(sapka=(128, 56, 46, 0, 0), goz=[_d(99.9, 98, 9), _d(156.1, 98, 9)], boyun=(128, 146, 86), kitap=(128, 200, .95)),
    ("dinamo", 5): dict(sapka=(128, 60, 44, 0, 0), goz=[_d(98.8, 100, 9), _d(157.2, 100, 9)], boyun=(128, 146, 88), kitap=(128, 208, .85)),
    ("sedir", 1): dict(sapka=(128, 86, 76, -4, 0), goz=[E(112, 176, 5), E(144, 176, 5)], boyun=(128, 204, 86), kitap=(150, 208, .9)),
    ("sedir", 2): dict(sapka=(128, 72, 78, -6, 0), goz=[E(104, 116, 10), E(152, 116, 10)], boyun=(128, 162, 92), kitap=(128, 206, .95)),
    ("sedir", 3): dict(sapka=(128, 74, 80, -6, 0), goz=[E(104, 112, 10), E(152, 112, 10)], boyun=(128, 158, 92), kitap=(128, 208, .95)),
    ("sedir", 4): dict(sapka=(128, 72, 80, -6, 0), goz=[E(104, 114, 10), E(152, 114, 10)], boyun=(128, 160, 104), kitap=(128, 210, 1.0)),
    ("sedir", 5): dict(sapka=(128, 72, 80, -6, 0), goz=[E(104, 116, 10), E(152, 116, 10)], boyun=(128, 162, 112), kitap=(128, 210, 1.0)),
}


def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


# --- Sapkalar (birim: taban ortasi (0,0), genislik 100, yukari = -y) ---------------------------------------
HAT = {
    "sapka_kasket": (46, lambda: (
        '<path d="M-46 2C-46 -32 -22 -46 4 -46C32 -46 46 -28 46 2Z" fill="#3A5BA0"/>'
        '<path d="M-46 2C-46 -10 -40 -20 -30 -26C-34 -12 -30 -2 -22 2Z" fill="#2C4780"/>'
        '<path d="M14 -2C44 -6 76 -2 88 8C60 14 34 10 12 6Z" fill="#2C4780"/>'
        '<path d="M-46 -2H44V6H-46Z" fill="#2C4780"/>'
        '<circle cx="4" cy="-46" r="4.5" fill="#FFD166"/>'
        '<path d="M-26 -30C-18 -38 -8 -40 0 -40" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".35"/>')),
    "sapka_tac": (44, lambda: (
        '<path d="M-44 4V-30L-24 -12L0 -42L24 -12L44 -30V4Z" fill="#FFD166"/>'
        '<path d="M-44 -8H44V4H-44Z" fill="#E0A526"/>'
        '<circle cx="-44" cy="-32" r="5" fill="#FF6B6B"/><circle cx="0" cy="-44" r="5.5" fill="#FF6B6B"/><circle cx="44" cy="-32" r="5" fill="#FF6B6B"/>'
        '<circle cx="-18" cy="-2" r="3.5" fill="#fff" opacity=".8"/><circle cx="18" cy="-2" r="3.5" fill="#fff" opacity=".8"/><circle cx="0" cy="-2" r="3.5" fill="#8CF2E8"/>')),
    "sapka_mezuniyet": (46, lambda: (
        '<path d="M-32 -16V2Q0 14 32 2V-16L0 -4Z" fill="#1B2236"/>'
        '<polygon points="-62,-26 0,-46 62,-26 0,-8" fill="#26324D"/>'
        '<polygon points="-62,-26 0,-46 0,-42 -52,-26" fill="#fff" opacity=".18"/>'
        '<path d="M0 -27L50 -17V6" stroke="#FFD166" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
        '<rect x="45.5" y="4" width="9" height="14" rx="3" fill="#FFD166"/><circle cx="0" cy="-27" r="4" fill="#FFD166"/>')),
    "sapka_bere": (60, lambda: (
        '<path d="M-46 4C-50 -30 -26 -50 0 -50C26 -50 50 -30 46 4Z" fill="#E8556A"/>'
        '<path d="M-10 -48C-14 -34 -14 -18 -12 -6M12 -48C14 -34 14 -18 12 -6M-30 -40C-34 -28 -34 -16 -32 -6M30 -40C34 -28 34 -16 32 -6" stroke="#C73D55" stroke-width="3" fill="none" stroke-linecap="round"/>'
        '<rect x="-48" y="-12" width="96" height="16" rx="7" fill="#C73D55"/>'
        '<circle cx="0" cy="-56" r="9.5" fill="#FFF1D6"/><circle cx="-3" cy="-59" r="3" fill="#fff" opacity=".8"/>')),
    "sapka_kasif": (46, lambda: (
        '<path d="M-30 0C-30 -30 -18 -42 0 -42C18 -42 30 -30 30 0Z" fill="#D8B26E"/>'
        '<path d="M-30 -14H30V-4H-30Z" fill="#7A4E2D"/>'
        '<ellipse cx="0" cy="2" rx="64" ry="10" fill="#C9A15B"/>'
        '<ellipse cx="0" cy="5" rx="64" ry="8" fill="#A47E3E" opacity=".55"/>'
        '<path d="M-18 -34C-12 -40 -6 -41 0 -41" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".35"/>')),
}


def donustur(ox, oy, x, y, s, rot):
    """Birim koordinat (ox, oy) -> mutlak (x, y); sapka donusumu ile ayni."""
    a = math.radians(rot)
    return (x + s * (ox * math.cos(a) - oy * math.sin(a)), y + s * (ox * math.sin(a) + oy * math.cos(a)))


def sapka(kod, tur, n):
    x, y, w, rot, imza = ANK[(tur, n)]["sapka"]
    h, cizim = HAT[kod]
    s = w / 100.0
    g = f'<g transform="translate({f(x)} {f(y + 4)}) rotate({rot}) scale({f(s)})">{cizim()}</g>'
    if imza and tur == "dinamo":
        # Anten sapkanin icinden cikar (imza ogeyi gizleme kurali): sapka tepesine yeniden cizilir.
        tx, ty = donustur(0, -h + 8, x, y + 4, s, rot)
        g += dantenna(round(tx, 1), round(ty, 1), 12)
    return g


# --- Gozlukler ------------------------------------------------------------------------------------------
def yildiz_noktalari(cx, cy, r):
    pts = []
    for i in range(10):
        a = math.pi * i / 5 - math.pi / 2
        rr = r if i % 2 == 0 else r * .5
        pts.append(f"{cx + rr * math.cos(a):.1f},{cy + rr * math.sin(a):.1f}")
    return " ".join(pts)


def lens_yaricapi(g):
    if g["sekil"] == "r":
        return g["r"] + 5
    if g["kapak"] > g["r"] + 5:  # tek gozlu kapsul: monokl
        return 17
    return max(g["r"] + 8, 13)


def gozluk(kod, tur, n):
    goz = ANK[(tur, n)]["goz"]
    if not goz:
        return ""
    out = ""
    ls = [(g["x"], g["y"], lens_yaricapi(g)) for g in goz]
    c = {"gozluk_yuvarlak": CERCEVE_KOYU[tur], "gozluk_bilgin": CERCEVE_BILGIN[tur], "gozluk_yildiz": "#E0A526"}[kod]
    for x, y, r in ls:
        if kod == "gozluk_yuvarlak":
            out += f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="#fff" fill-opacity=".16" stroke="{c}" stroke-width="3.5"/>'
            out += f'<path d="M{f(x - r * .6)} {f(y - r * .35)}Q{f(x - r * .3)} {f(y - r * .8)} {f(x + r * .15)} {f(y - r * .8)}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".7"/>'
        elif kod == "gozluk_bilgin":
            out += f'<rect x="{f(x - r * 1.05)}" y="{f(y - r * .8)}" width="{f(r * 2.1)}" height="{f(r * 1.6)}" rx="{f(r * .4)}" fill="#fff" fill-opacity=".16" stroke="{c}" stroke-width="5"/>'
            out += f'<path d="M{f(x - r * .7)} {f(y - r * .45)}L{f(x - r * .2)} {f(y - r * .45)}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>'
        else:
            out += f'<polygon points="{yildiz_noktalari(x, y + 1, r + 5)}" fill="#FFD166" fill-opacity=".34" stroke="{c}" stroke-width="3.5" stroke-linejoin="round"/>'
    if len(ls) == 2:
        (x1, y1, r1), (x2, y2, r2) = ls
        out += f'<path d="M{f(x1 + r1 - 1)} {f(y1 - 2)}Q{f((x1 + x2) / 2)} {f(y1 - 8)} {f(x2 - r2 + 1)} {f(y2 - 2)}" stroke="{c}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
        out += f'<path d="M{f(x1 - r1)} {f(y1)}L{f(x1 - r1 - 12)} {f(y1 - 2)}M{f(x2 + r2)} {f(y2)}L{f(x2 + r2 + 12)} {f(y2 - 2)}" stroke="{c}" stroke-width="3.5" stroke-linecap="round"/>'
    return out


# --- Aksesuarlar ----------------------------------------------------------------------------------------
def atki(tur, n):
    x, y, w = ANK[(tur, n)]["boyun"]
    s = w / 100.0
    return (f'<g transform="translate({f(x)} {f(y)}) scale({f(s)})">'
            '<path d="M-52 -6Q0 16 52 -6L54 10Q0 34 -54 10Z" fill="#3A5BA0"/>'
            '<path d="M-28 4L-24 20M-4 10L-2 26M20 8L22 24M40 2L42 16" stroke="#FFE6A7" stroke-width="4.5" stroke-linecap="round"/>'
            '<path d="M18 16L46 14L52 52L26 56Z" fill="#3A5BA0"/>'
            '<path d="M24 32L49 30M25 42L51 40" stroke="#FFE6A7" stroke-width="4.5" stroke-linecap="round"/>'
            '<path d="M-52 -6Q0 16 52 -6" stroke="#fff" stroke-width="2.5" fill="none" opacity=".3"/></g>')


def kitap(tur, n):
    x, y, s = ANK[(tur, n)]["kitap"]
    el = {"kivilcim": KB, "dinamo": DA, "sedir": SF}[tur]
    return (f'<g transform="translate({f(x)} {f(y)}) scale({f(s)})">'
            '<rect x="-21" y="-16" width="42" height="32" rx="5" fill="#2F6BDD"/>'
            '<rect x="-17" y="-13" width="36" height="26" rx="3" fill="#FFF8E7"/>'
            '<path d="M-9 -6H11M-9 0H11M-9 6H5" stroke="#B6C2D9" stroke-width="2.5" stroke-linecap="round"/>'
            '<rect x="-21" y="-16" width="5" height="32" rx="2" fill="#1F4FAE"/>'
            f'<ellipse cx="-14" cy="14" rx="6" ry="4.5" fill="{el}"/><ellipse cx="14" cy="14" rx="6" ry="4.5" fill="{el}"/></g>')


# --- Arka plan ve cerceve (stil rehberi bolum 13) -----------------------------------------------------
def sahne(kod):
    cp = f'<clipPath id="kc-{kod}"><circle cx="128" cy="128" r="119"/></clipPath>'
    if kod == "arka_plan_orman":
        g = ('<circle cx="128" cy="128" r="119" fill="#2D6A4F"/>'
             '<circle cx="190" cy="62" r="16" fill="#FFE59A" opacity=".9"/>'
             '<path d="M20 190L52 96L84 190Z" fill="#1F5039"/><path d="M60 196L96 76L132 196Z" fill="#245C43"/>'
             '<path d="M150 196L186 84L224 196Z" fill="#1F5039"/><path d="M196 190L224 112L252 190Z" fill="#245C43"/>'
             '<ellipse cx="128" cy="250" rx="150" ry="52" fill="#3D8B5E"/>'
             '<circle cx="46" cy="204" r="3" fill="#FFE59A"/><circle cx="206" cy="212" r="3" fill="#FFE59A"/><circle cx="72" cy="224" r="2.5" fill="#fff" opacity=".7"/>')
    elif kod == "arka_plan_gece":
        g = ('<circle cx="128" cy="128" r="119" fill="#1B2440"/>'
             '<circle cx="186" cy="64" r="22" fill="#FFE9A8"/><circle cx="196" cy="58" r="19" fill="#1B2440"/>'
             + star(52, 66, 7, "#FFF1D6") + star(98, 40, 5, "#FFF1D6") + star(34, 132, 5, "#FFF1D6") + star(222, 140, 6, "#FFF1D6")
             + '<circle cx="76" cy="100" r="2" fill="#fff"/><circle cx="150" cy="34" r="2" fill="#fff"/><circle cx="214" cy="104" r="2" fill="#fff"/><circle cx="24" cy="178" r="2" fill="#fff"/>'
             '<ellipse cx="128" cy="252" rx="150" ry="48" fill="#2C3A68"/>')
    elif kod == "arka_plan_gokyuzu":
        g = ('<circle cx="128" cy="128" r="119" fill="#2F6FB3"/>'
             '<circle cx="70" cy="64" r="18" fill="#FFD166"/>'
             '<ellipse cx="170" cy="70" rx="34" ry="12" fill="#fff" opacity=".92"/><ellipse cx="150" cy="82" rx="24" ry="10" fill="#fff" opacity=".92"/><ellipse cx="196" cy="84" rx="22" ry="9" fill="#fff" opacity=".92"/>'
             '<ellipse cx="60" cy="120" rx="26" ry="9" fill="#fff" opacity=".8"/><ellipse cx="80" cy="130" rx="18" ry="8" fill="#fff" opacity=".8"/>'
             '<ellipse cx="128" cy="252" rx="150" ry="50" fill="#3B8F63"/>')
    else:  # arka_plan_yildiz
        g = ('<circle cx="128" cy="128" r="119" fill="#3B2A6B"/>'
             + star(60, 62, 10, "#FFD166") + star(196, 52, 8, "#FF9EC4") + star(40, 150, 7, "#8CF2E8") + star(220, 132, 9, "#FFD166")
             + star(112, 34, 6, "#8CF2E8") + star(160, 40, 5, "#FF9EC4")
             + '<circle cx="86" cy="96" r="2.5" fill="#fff"/><circle cx="170" cy="100" r="2.5" fill="#fff"/><circle cx="26" cy="104" r="2" fill="#fff"/><circle cx="232" cy="188" r="2.5" fill="#fff"/><circle cx="30" cy="196" r="2.5" fill="#fff"/>'
             '<ellipse cx="128" cy="252" rx="150" ry="48" fill="#52408F"/>')
    return f'<defs>{cp}</defs><g clip-path="url(#kc-{kod})">{g}</g><ellipse cx="128" cy="236" rx="96" ry="14" fill="#000" opacity=".16"/>'


def cerceve(kod):
    renk, koyu, acik = ("#C9D2DE", "#8895A8", "#FFFFFF") if kod == "cerceve_gumus" else ("#F2B632", "#B87F10", "#FFE08A")
    nokta = lambda x, y: f'<circle cx="{x}" cy="{y}" r="5" fill="{renk}" stroke="{koyu}" stroke-width="1.5"/>'
    return (f'<circle cx="128" cy="128" r="121" fill="none" stroke="{renk}" stroke-width="9"/>'
            f'<circle cx="128" cy="128" r="116.5" fill="none" stroke="{koyu}" stroke-width="2"/>'
            f'<circle cx="128" cy="128" r="125.5" fill="none" stroke="{koyu}" stroke-width="1.5" opacity=".6"/>'
            f'<path d="M44 58A106 106 0 0 1 104 24" stroke="{acik}" stroke-width="3" stroke-linecap="round" fill="none" opacity=".85"/>'
            + nokta(128, 7) + nokta(128, 249) + nokta(7, 128) + nokta(249, 128))


def plaka(tur):
    # Arka plan kozmetigi yokken: tur tonlu yumusak sahne yuvarlagi (govdeyi her iki temada zeminden ayirir).
    return f'<circle cx="128" cy="128" r="119" fill="{PLAKA[tur]}"/><ellipse cx="128" cy="236" rx="104" ry="20" fill="#000" opacity=".14"/>'


# --- Ruh hali ifadeleri ---------------------------------------------------------------------------------
def goz_kapagi(g, yuz):
    if g["sekil"] == "r":
        r = g["r"]
        return f'<rect x="{f(g["x"] - r * .75 - 3)}" y="{f(g["y"] - r - 3)}" width="{f(r * 1.5 + 6)}" height="{f(r * 2 + 6)}" rx="5" fill="{yuz}"/>'
    return f'<circle cx="{f(g["x"])}" cy="{f(g["y"])}" r="{f(g["kapak"])}" fill="{yuz}"/>'


def kivilcimlar(tur, n, ruh):
    x, y = ANK[(tur, n)]["sapka"][0:2]
    s = ""
    if ruh == "kutlama":
        s += star(x - 62, y + 18, 7, "#FFD166") + star(x + 64, y + 10, 8, "#FF9EC4") + star(x - 44, y - 22, 5, "#8CF2E8") + star(x + 46, y - 30, 6, "#FFD166")
        s += f'<circle cx="{f(x - 70)}" cy="{f(y + 46)}" r="3" fill="#FF9EC4"/><circle cx="{f(x + 72)}" cy="{f(y + 40)}" r="3" fill="#8CF2E8"/>'
    elif ruh == "mutlu":
        s += star(x + 56, y - 6, 7, "#FFD166") + star(x - 54, y + 8, 5, "#FFD166")
    elif ruh == "uykulu":
        s += (f'<circle cx="{f(x + 52)}" cy="{f(y - 2)}" r="4" fill="#BFD7FF" opacity=".95"/><circle cx="{f(x + 64)}" cy="{f(y - 18)}" r="6" fill="#BFD7FF" opacity=".95"/>'
              f'<circle cx="{f(x + 80)}" cy="{f(y - 38)}" r="8.5" fill="#BFD7FF" opacity=".95"/>')
    return s


def ruh_hali(tur, n, ruh):
    if ruh == "normal":
        return ""
    yuz, ink = YUZ[tur], MUREKKEP[tur]
    out = ""
    for g in ANK[(tur, n)]["goz"]:
        x, y, r = g["x"], g["y"], g["r"]
        c = r if g["sekil"] == "c" else r * .95
        ci = DA if (tur == "dinamo" and n == 1) else ink
        kal = "3" if r < 8 else "3.6"
        if ruh in ("mutlu", "kutlama"):
            out += goz_kapagi(g, yuz)
            out += f'<path d="M{f(x - c)} {f(y + c * .45)}Q{f(x)} {f(y - c * 1.15)} {f(x + c)} {f(y + c * .45)}" stroke="{ci}" stroke-width="{kal}" fill="none" stroke-linecap="round"/>'
        elif ruh == "uykulu":
            out += goz_kapagi(g, yuz)
            out += f'<path d="M{f(x - c)} {f(y - c * .2)}Q{f(x)} {f(y + c * .95)} {f(x + c)} {f(y - c * .2)}" stroke="{ci}" stroke-width="{kal}" fill="none" stroke-linecap="round"/>'
        elif ruh == "odak":
            if g["sekil"] == "r":
                out += f'<rect x="{f(x - r * .75 - 3)}" y="{f(y - r - 3)}" width="{f(r * 1.5 + 6)}" height="{f(r + 3 + r * .12)}" rx="3" fill="{yuz}"/>'
                out += f'<path d="M{f(x - r * .75 - 1)} {f(y + r * .1)}H{f(x + r * .75 + 1)}" stroke="{ci}" stroke-width="3" stroke-linecap="round"/>'
            else:
                k = g["kapak"]
                out += f'<path d="M{f(x - k)} {f(y - r * .12)}A{f(k)} {f(k)} 0 0 1 {f(x + k)} {f(y - r * .12)}Z" fill="{yuz}"/>'
                out += f'<path d="M{f(x - r - 1)} {f(y - r * .12)}H{f(x + r + 1)}" stroke="{ci}" stroke-width="3" stroke-linecap="round"/>'
    return out + kivilcimlar(tur, n, ruh)


RUHLAR = ("mutlu", "kutlama", "uykulu", "odak")
SAPKALAR = tuple(HAT)
GOZLUKLER = ("gozluk_yuvarlak", "gozluk_bilgin", "gozluk_yildiz")
AKSESUARLAR = ("aksesuar_atki", "aksesuar_kitap")
SAHNELER = ("arka_plan_orman", "arka_plan_gece", "arka_plan_gokyuzu", "arka_plan_yildiz")
CERCEVELER = ("cerceve_gumus", "cerceve_altin")


def anahtar(tur, n):
    return f"{tur}-{n}"


def uret_katmanlar():
    taban, kozmetik, ruh = {}, {}, {r: {} for r in RUHLAR}
    for tur in TURLER:
        for n in range(1, 6):
            k = anahtar(tur, n)
            taban[k] = sar(tur, n, CIZIM[tur](n))
            for r in RUHLAR:
                ruh[r][k] = sar(tur, n, ruh_hali(tur, n, r))

    def hepsi(fn, kod):
        return {anahtar(t, n): sar(t, n, fn(kod, t, n)) for t in TURLER for n in range(1, 6)}

    for kod in SAPKALAR:
        kozmetik[kod] = {"yuva": "sapka", "katman": "on", "parca": hepsi(sapka, kod)}
    for kod in GOZLUKLER:
        kozmetik[kod] = {"yuva": "gozluk", "katman": "on", "parca": hepsi(gozluk, kod)}
    kozmetik["aksesuar_atki"] = {"yuva": "aksesuar", "katman": "on", "parca": hepsi(lambda _k, t, n: atki(t, n), "")}
    kozmetik["aksesuar_kitap"] = {"yuva": "aksesuar", "katman": "on", "parca": hepsi(lambda _k, t, n: kitap(t, n), "")}
    for kod in SAHNELER:
        kozmetik[kod] = {"yuva": "arka_plan", "katman": "arka", "parca": {"*": sahne(kod)}}
    for kod in CERCEVELER:
        kozmetik[kod] = {"yuva": "cerceve", "katman": "arka", "parca": {"*": cerceve(kod)}}
    # Bilinmeyen kod icin yuva bazli yedek: ad/kosul/kod degisse de yuva gorunur kalir.
    yedek = {"sapka": "sapka_kasket", "gozluk": "gozluk_yuvarlak", "aksesuar": "aksesuar_atki", "arka_plan": "arka_plan_gece", "cerceve": "cerceve_gumus"}
    return {"surum": 1, "taban": taban, "plaka": {t: plaka(t) for t in TURLER}, "ruhHali": ruh, "kozmetik": kozmetik, "yedek": yedek}


def belge(ic, etiket=None):
    r = f' role="img" aria-label="{etiket}"' if etiket else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"{r}>{ic}</svg>\n'


def birlestir(K, tur, n, kodlar=(), ruh="normal"):
    """Uygulamalarin yaptigi birlestirmenin birebir Python karsiligi (onizleme ve duman testi icin)."""
    k = anahtar(tur, n)
    koz = K["kozmetik"]

    def kat(kod):
        z = koz[kod]["parca"]
        return z.get(k) or z.get("*") or ""

    arka = "".join(kat(c) for c in kodlar if koz[c]["katman"] == "arka")
    sahnesiz = not any(koz[c]["yuva"] == "arka_plan" for c in kodlar)
    sira = {"aksesuar": 0, "gozluk": 1, "sapka": 2}
    on = sorted((c for c in kodlar if koz[c]["katman"] == "on"), key=lambda c: sira[koz[c]["yuva"]])
    return (K["plaka"][tur] if sahnesiz else "") + arka + K["taban"][k] + (K["ruhHali"][ruh][k] if ruh != "normal" else "") + "".join(kat(c) for c in on)


if __name__ == "__main__":
    kok = os.path.dirname(os.path.abspath(__file__))
    K = uret_katmanlar()
    os.makedirs(os.path.join(kok, "svg"), exist_ok=True)
    for tur in TURLER:
        for n in range(1, 6):
            with open(os.path.join(kok, "svg", f"{tur}-{n}.svg"), "w") as d:
                d.write(belge(birlestir(K, tur, n)))
    with open(os.path.join(kok, "katmanlar.json"), "w") as d:
        json.dump(K, d, ensure_ascii=False, separators=(",", ":"))
    ad = {"kivilcim": "Kıvılcım", "dinamo": "Dinamo", "sedir": "Sedir"}
    html = ['<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Yol Arkadaşı · Önizleme</title>',
            '<style>:root{color-scheme:light dark;--bg:#f3efe6;--fg:#26324d;--card:#fff;--mut:#6b7280}@media (prefers-color-scheme:dark){:root{--bg:#121826;--fg:#e8ecf4;--card:#1b2236;--mut:#9aa4b8}}',
            'body{margin:0;padding:24px;background:var(--bg);color:var(--fg);font:15px/1.4 system-ui,sans-serif}h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px}.s{margin:0 0 16px;color:var(--mut)}',
            '.g{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:10px}figure{margin:0;background:var(--card);border-radius:16px;padding:8px;text-align:center}figure svg{width:100%;height:auto;display:block}figcaption{font-size:11px;color:var(--mut)}.sm{display:flex;gap:12px;align-items:flex-end;margin:8px 0}</style></head><body>',
            '<h1>Yol Arkadaşı: SVG çizimleri</h1><p class="s">3 tür × 5 aşama; kozmetik ve ruh hali katmanları. Kaynak: <code>uret.py</code> + <code>uret_katmanlar.py</code> → <code>katmanlar.json</code>.</p>']

    def blok(baslik, kodlar, ruh="normal"):
        html.append(f"<h2>{baslik}</h2>")
        for tur in TURLER:
            html.append('<div class="g">')
            for n in range(1, 6):
                html.append(f'<figure>{belge(birlestir(K, tur, n, kodlar, ruh), f"{ad[tur]}, aşama {n}")}<figcaption>{ad[tur]} · aşama {n}</figcaption></figure>')
            html.append("</div>")

    blok("Çıplak", ())
    for r in RUHLAR:
        blok(f"Ruh hali: {r}", (), r)
    for kod in list(SAPKALAR) + list(GOZLUKLER) + list(AKSESUARLAR) + list(SAHNELER) + list(CERCEVELER):
        blok(kod, (kod,))
    blok("Kombinasyon: kasket + yuvarlak gözlük + atkı + orman + gümüş çerçeve (mutlu)", ("sapka_kasket", "gozluk_yuvarlak", "aksesuar_atki", "arka_plan_orman", "cerceve_gumus"), "mutlu")
    blok("Kombinasyon: taç + yıldız gözlük + kitap + gece + altın çerçeve (kutlama)", ("sapka_tac", "gozluk_yildiz", "aksesuar_kitap", "arka_plan_gece", "cerceve_altin"), "kutlama")
    html.append('<h2>48 px</h2><div class="sm">' + "".join(belge(birlestir(K, t, n)).replace('width="256" height="256"', 'width="48" height="48"') for t in TURLER for n in range(1, 6)) + "</div></body></html>")
    with open(os.path.join(kok, "onizleme.html"), "w") as d:
        d.write("\n".join(html))
    print(f"svg: 15, katmanlar.json: {os.path.getsize(os.path.join(kok, 'katmanlar.json')) // 1024} KB")
