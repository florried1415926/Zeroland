#!/usr/bin/env python3
"""Generates the Unit Circle World map: an antique English tower clock (Big Ben style) on a honey-stone wall.

The 12 locations sit on the clock's blue chapter ring at the standard angles; the minute hand points up the
y-axis and the hour hand along the x-axis; gears, the pendulum and the weights in the side niches and four
small cogs on the face are the blocked areas. Approved by the teacher on 2026-12-13.

Run from the repository root:  python3 tools/make_unit_circle_map.py
Writes:
  client/public/maps/unit-circle/background.svg   the picture (no markers; the game draws those)
  client/public/icons/{food,water,shelter,treasure}.svg
  shared/maps/unit-circle.json                     locations, playground, obstacles for collision
"""
import json, math, os, random
from html import escape
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBSTACLES = []  # collision shapes: circles {"x","y","r"} and rectangles {"x","y","w","h"} (centre, size)
PLAYGROUND_NAME = "Radian Rotunda"
W, H = 2400, 1800
CX, CY = 1200, 900
R = 640
random.seed(11)
GOLD, GOLD_HI, GOLD_LO = "#d4a63a", "#f3d27a", "#8a6a1c"
BLUE, BLUE2 = "#1f3a5f", "#2c4f7c"
SERIF = "Georgia, 'Times New Roman', serif"
o = []; a = o.append
P = lambda r, deg: (CX + r * math.cos(math.radians(deg)), CY - r * math.sin(math.radians(deg)))
a(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="{SERIF}">')
a(f'''<defs>
<pattern id="stone" width="160" height="80" patternUnits="userSpaceOnUse"><rect width="160" height="80" fill="#cdb68a"/>
 <path d="M0 0H160M0 40H160M0 0V40M80 40V80" stroke="#b09a6c" stroke-width="3"/></pattern>
<radialGradient id="wallshade" cx="50%" cy="50%" r="75%"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#3a2a10" stop-opacity="0.35"/></radialGradient>
<radialGradient id="glass" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#fdf9ec"/><stop offset="1" stop-color="#eadcb6"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{GOLD_HI}"/><stop offset="0.5" stop-color="{GOLD}"/><stop offset="1" stop-color="{GOLD_LO}"/></linearGradient>
<radialGradient id="brass" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#f0cf7a"/><stop offset="1" stop-color="#a67c26"/></radialGradient>
<radialGradient id="boss" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#fbe6a6"/><stop offset="1" stop-color="#c79a3a"/></radialGradient>
<linearGradient id="niche" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e261c"/><stop offset="1" stop-color="#1c1712"/></linearGradient>
<marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="{GOLD_LO}"/></marker>
</defs>''')
# 1. honey-stone tower wall
a(f'<rect width="{W}" height="{H}" fill="url(#stone)"/><rect width="{W}" height="{H}" fill="url(#wallshade)"/>')
a(f'<text x="{CX}" y="58" font-size="40" letter-spacing="18" fill="#8e7646" text-anchor="middle" font-weight="700">TEMPVS · FVGIT</text>')

def gear(cx, cy, r, teeth, fill="url(#brass)", spokes=5, ob=True, escape_=False):
    pts = []
    for i in range(teeth * 2):
        ang = 2 * math.pi * i / (teeth * 2)
        if escape_:
            rr = r + 16 if i % 2 == 0 else r - 6
        else:
            rr = r + 12 if i % 2 == 0 else r - 4
        w = math.pi / (teeth * 2) * 0.55
        for d in (-w, w):
            pts.append((cx + rr * math.cos(ang + d), cy + rr * math.sin(ang + d)))
    d = "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z"
    a(f'<circle cx="{cx+5}" cy="{cy+7}" r="{r+8}" fill="#000" opacity="0.14"/>')
    a(f'<path d="{d}" fill="{fill}" stroke="{GOLD_LO}" stroke-width="3" stroke-linejoin="round"/>')
    a(f'<circle cx="{cx}" cy="{cy}" r="{r*0.72:.0f}" fill="none" stroke="{GOLD_LO}" stroke-width="3" opacity="0.7"/>')
    for k in range(spokes):
        t = 2 * math.pi * k / spokes + 0.3
        a(f'<path d="M{cx:.0f} {cy:.0f}L{cx+r*0.72*math.cos(t):.0f} {cy+r*0.72*math.sin(t):.0f}" stroke="{GOLD_LO}" stroke-width="{max(5, r*0.09):.0f}" stroke-linecap="round" opacity="0.75"/>')
    a(f'<circle cx="{cx}" cy="{cy}" r="{max(8, r*0.16):.0f}" fill="#f6dc8e" stroke="{GOLD_LO}" stroke-width="3"/>')
    if ob: OBSTACLES.append({"x": round(cx), "y": round(cy), "r": round(r + 10)})

# 2. side niches: the clockwork behind the face
def niche(x0, x1):
    xm = (x0 + x1) / 2
    a(f'<path d="M{x0} 1690V330Q{x0} 170 {xm} 110Q{x1} 170 {x1} 330V1690Z" fill="url(#niche)" stroke="#9c8250" stroke-width="10"/>')
    a(f'<path d="M{x0+18} 1690V336Q{x0+18} 190 {xm} 134Q{x1-18} 190 {x1-18} 336V1690" fill="none" stroke="#7a643a" stroke-width="3" opacity="0.8"/>')
niche(36, 344); niche(2056, 2364)
# left: gear train and the pendulum
gear(190, 400, 112, 24); gear(272, 585, 58, 13); gear(120, 610, 46, 11)
a(f'<rect x="150" y="690" width="80" height="22" rx="6" fill="{GOLD_LO}"/>')                # suspension bracket
a(f'<rect x="182" y="705" width="16" height="560" fill="url(#gold)" stroke="{GOLD_LO}" stroke-width="2"/>')  # rod
a(f'<ellipse cx="200" cy="1300" rx="96" ry="98" fill="#000" opacity="0.25"/>')
a(f'<circle cx="190" cy="1290" r="92" fill="url(#brass)" stroke="{GOLD_LO}" stroke-width="5"/><circle cx="160" cy="1255" r="22" fill="#fff" opacity="0.35"/>')
OBSTACLES.append({"x": 190, "y": 1290, "r": 100})
gear(190, 1560, 100, 22)
# right: escapement wheel, and the two driving weights on chains
gear(2210, 400, 112, 15, escape_=True); gear(2120, 590, 56, 12); gear(2290, 610, 44, 10)
for (x, top, bot) in [(2150, 680, 1060), (2275, 680, 1220)]:
    for y in range(top, bot, 22):
        a(f'<ellipse cx="{x}" cy="{y+11}" rx="7" ry="11" fill="none" stroke="#b38f3d" stroke-width="4"/>')
    a(f'<ellipse cx="{x+8}" cy="{bot+250}" rx="50" ry="16" fill="#000" opacity="0.25"/>')
    a(f'<rect x="{x-45}" y="{bot}" width="90" height="240" rx="14" fill="url(#brass)" stroke="{GOLD_LO}" stroke-width="5"/>')
    a(f'<path d="M{x-45} {bot+40}H{x+45}M{x-45} {bot+200}H{x+45}" stroke="{GOLD_LO}" stroke-width="4"/>')
    OBSTACLES.append({"x": x, "y": bot + 120, "w": 100, "h": 250})
gear(2210, 1600, 92, 20)

# 3. the gilded square frame with blue spandrels
x0, y0, S = 380, 80, 1640
a(f'<rect x="{x0-16}" y="{y0-16}" width="{S+32}" height="{S+32}" fill="url(#gold)" stroke="{GOLD_LO}" stroke-width="4"/>')
a(f'<rect x="{x0}" y="{y0}" width="{S}" height="{S}" fill="{BLUE}"/>')
a(f'<rect x="{x0+10}" y="{y0+10}" width="{S-20}" height="{S-20}" fill="none" stroke="{GOLD}" stroke-width="3"/>')
# 4. gilt tracery in the four corners: quatrefoils and a rosette
def quatrefoil(x, y, s):
    for (dx, dy) in [(0, -1), (1, 0), (0, 1), (-1, 0)]:
        a(f'<circle cx="{x+dx*s*0.5:.0f}" cy="{y+dy*s*0.5:.0f}" r="{s*0.5:.0f}" fill="none" stroke="{GOLD}" stroke-width="5"/>')
    a(f'<circle cx="{x}" cy="{y}" r="{s*0.22:.0f}" fill="{GOLD}"/>')
for (sx, sy) in [(-1, -1), (1, -1), (-1, 1), (1, 1)]:
    cx_, cy_ = CX + sx * 660, CY + sy * 660
    quatrefoil(cx_, cy_, 60)
    quatrefoil(CX + sx * 760, CY + sy * 500, 30); quatrefoil(CX + sx * 500, CY + sy * 760, 30)
    a(f'<path d="M{CX+sx*600} {CY+sy*780}Q{CX+sx*700} {CY+sy*700} {CX+sx*780} {CY+sy*600}" fill="none" stroke="{GOLD}" stroke-width="4"/>')

# 5. the dial: gold rim, opal glass, faint cast-iron tracery
a(f'<circle cx="{CX}" cy="{CY}" r="806" fill="url(#gold)" stroke="{GOLD_LO}" stroke-width="4"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="784" fill="url(#glass)"/>')
for rr in (250, 420, 540):
    a(f'<circle cx="{CX}" cy="{CY}" r="{rr}" fill="none" stroke="#5a4a2c" stroke-width="3" opacity="0.2"/>')
for k in range(60):
    x1, y1 = P(200, k * 6); x2, y2 = P(585, k * 6)
    a(f'<path d="M{x1:.0f} {y1:.0f}L{x2:.0f} {y2:.0f}" stroke="#5a4a2c" stroke-width="2" opacity="0.13"/>')
for k in range(60):  # little Gothic cusps around the inside of the chapter ring
    xa, ya = P(585, k * 6); xb, yb = P(585, k * 6 + 6); xm, ym = P(560, k * 6 + 3)
    a(f'<path d="M{xa:.0f} {ya:.0f}Q{xm:.0f} {ym:.0f} {xb:.0f} {yb:.0f}" fill="none" stroke="#5a4a2c" stroke-width="2" opacity="0.2"/>')
# outer ring of gilt fleurs between the chapter ring and the rim
for k in range(12):
    x, y = P(740, k * 30 + 15)
    a(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="9" fill="{GOLD}" stroke="{GOLD_LO}" stroke-width="2"/>')
for k in range(48):
    x1, y1 = P(712, k * 7.5); x2, y2 = P(770, k * 7.5)
    a(f'<path d="M{x1:.0f} {y1:.0f}L{x2:.0f} {y2:.0f}" stroke="{GOLD_LO}" stroke-width="2" opacity="0.35"/>')
# 6. the chapter ring: the road the players walk on, deep blue with gold minute marks
a(f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="none" stroke="{GOLD}" stroke-width="104"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="none" stroke="{BLUE}" stroke-width="92"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="{R+30}" fill="none" stroke="{GOLD}" stroke-width="2" opacity="0.7"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="{R-30}" fill="none" stroke="{GOLD}" stroke-width="2" opacity="0.7"/>')
for k in range(60):
    big = k % 5 == 0
    x1, y1 = P(R + 30, k * 6); x2, y2 = P(R + (8 if big else 18), k * 6)
    a(f'<path d="M{x1:.0f} {y1:.0f}L{x2:.0f} {y2:.0f}" stroke="{GOLD_HI}" stroke-width="{6 if big else 3}"/>')
for k in range(12):  # gold lozenges at the hours
    deg = k * 30; t = math.radians(deg)
    pts = [P(R - 22, deg), P(R - 4, deg + 2.2), P(R + 14, deg), P(R - 4, deg - 2.2)]
    a('<path d="M' + "L".join(f"{x:.0f} {y:.0f}" for x, y in pts) + f'Z" fill="{GOLD_HI}"/>')
# 7. axes: gilt bars with arrowheads, x and y, 1 and -1
a(f'<path d="M430 {CY}H{1990}" stroke="{GOLD_LO}" stroke-width="5" marker-end="url(#arr)" opacity="0.9"/>')
a(f'<path d="M{CX} {1670}V{130}" stroke="{GOLD_LO}" stroke-width="5" marker-end="url(#arr)" opacity="0.9"/>')
a(f'<text x="{1965}" y="{CY-26}" font-size="56" font-style="italic" font-weight="700" fill="{GOLD_HI}">x</text>')
a(f'<text x="{CX+28}" y="{168}" font-size="56" font-style="italic" font-weight="700" fill="{GOLD_HI}">y</text>')
for lbl, x, y in (("1", CX+R+70, CY+66), ("−1", CX-R-118, CY+66), ("1", CX-78, CY-R-56), ("−1", CX-120, CY+R+96)):
    a(f'<text x="{x}" y="{y}" font-size="44" font-weight="700" fill="{BLUE}">{escape(lbl)}</text>')
# 8. quadrant numerals
for lbl, x, y in (("I", CX+R*0.42, CY-R*0.42), ("II", CX-R*0.42, CY-R*0.42), ("III", CX-R*0.42, CY+R*0.42), ("IV", CX+R*0.42, CY+R*0.42)):
    a(f'<text x="{x:.0f}" y="{y:.0f}" font-size="150" font-weight="700" fill="{BLUE}" fill-opacity="0.22" text-anchor="middle" dominant-baseline="middle">{lbl}</text>')
# 9. the hands, Prussian blue and gold: minute hand up the y-axis, hour hand along the x-axis
def hand(deg, length, width):
    tip = P(length, deg); base = P(200, deg); tail = P(-110, deg)
    n = math.radians(deg + 90); nx, ny = math.cos(n), -math.sin(n)
    w = width
    b1 = (base[0] + nx * w, base[1] + ny * w); b2 = (base[0] - nx * w, base[1] - ny * w)
    t1 = (tail[0] + nx * w * 0.6, tail[1] + ny * w * 0.6); t2 = (tail[0] - nx * w * 0.6, tail[1] - ny * w * 0.6)
    mid = P(length - 70, deg)
    m1 = (mid[0] + nx * w * 1.9, mid[1] + ny * w * 1.9); m2 = (mid[0] - nx * w * 1.9, mid[1] - ny * w * 1.9)
    d = f"M{t1[0]:.0f} {t1[1]:.0f}L{b1[0]:.0f} {b1[1]:.0f}L{m1[0]:.0f} {m1[1]:.0f}L{tip[0]:.0f} {tip[1]:.0f}L{m2[0]:.0f} {m2[1]:.0f}L{b2[0]:.0f} {b2[1]:.0f}L{t2[0]:.0f} {t2[1]:.0f}Z"
    a(f'<path d="{d}" fill="{BLUE2}" fill-opacity="0.85" stroke="{GOLD}" stroke-width="4" stroke-linejoin="round" transform="translate(6 8)" opacity="0.25"/>')
    a(f'<path d="{d}" fill="{BLUE2}" fill-opacity="0.85" stroke="{GOLD}" stroke-width="4" stroke-linejoin="round"/>')
    c = P(length - 70, deg)
    a(f'<circle cx="{c[0]:.0f}" cy="{c[1]:.0f}" r="{w*0.9:.0f}" fill="none" stroke="{GOLD}" stroke-width="3"/>')
hand(90, 555, 13)   # minute hand to 12
hand(0, 440, 17)    # hour hand to 3
# 10. little brass cogs lying on the dial (obstacles, where the rocks used to be)
for (x, y) in [(824, 763), (1595, 1044), (1344, 505), (1056, 1295)]:
    gear(x, y, 36, 10, spokes=4)
# 11. the centre: Radian Rotunda as the clock's gilded boss, with the podium
a(f'<circle cx="{CX}" cy="{CY}" r="194" fill="{GOLD_LO}"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="184" fill="url(#boss)"/>')
for k in range(24):
    x1, y1 = P(150, k * 15); x2, y2 = P(176, k * 15)
    a(f'<path d="M{x1:.0f} {y1:.0f}L{x2:.0f} {y2:.0f}" stroke="{GOLD_LO}" stroke-width="{5 if k % 2 == 0 else 3}" stroke-linecap="round"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="140" fill="none" stroke="{GOLD_LO}" stroke-width="3" opacity="0.6"/>')
a(f'<rect x="{CX-90}" y="{CY-10}" width="60" height="50" rx="4" fill="#c0c7cc" stroke="#8a9297" stroke-width="3"/>')
a(f'<rect x="{CX-30}" y="{CY-40}" width="60" height="80" rx="4" fill="#f2c94c" stroke="#a87a00" stroke-width="3"/>')
a(f'<rect x="{CX+30}" y="{CY+5}" width="60" height="35" rx="4" fill="#d9925b" stroke="#a8683a" stroke-width="3"/>')
a(f'<text x="{CX-60}" y="{CY+25}" font-size="26" font-weight="800" fill="#5a6166" text-anchor="middle" font-family="Inter, DejaVu Sans, sans-serif">2</text>')
a(f'<text x="{CX}" y="{CY+8}" font-size="30" font-weight="800" fill="#7a5a00" text-anchor="middle" font-family="Inter, DejaVu Sans, sans-serif">1</text>')
a(f'<text x="{CX+60}" y="{CY+32}" font-size="24" font-weight="800" fill="#6e3f1c" text-anchor="middle" font-family="Inter, DejaVu Sans, sans-serif">3</text>')
a(f'<rect x="{CX-125}" y="{CY+70}" width="250" height="50" rx="25" fill="{BLUE}"/>')
a(f'<text x="{CX}" y="{CY+104}" font-size="28" font-weight="700" fill="{GOLD_HI}" text-anchor="middle">{PLAYGROUND_NAME}</text>')
a(f'<text x="{CX}" y="{CY-80}" font-size="30" font-weight="700" fill="{GOLD_LO}" text-anchor="middle">(0, 0)</text>')
a('</svg>')
open(os.path.join(ROOT, "client/public/maps/unit-circle/background.svg"), "w").write("\n".join(o) + "\n")


# Resource icons (the game draws these on top of the picture)
ICONS = {
    "food": '<ellipse cx="48" cy="52" rx="29" ry="24" fill="#c98a45" stroke="#8a5523" stroke-width="3"/><ellipse cx="48" cy="48" rx="29" ry="22" fill="#e0a85e"/><path d="M24 44q24 -18 48 0" stroke="#f1c98a" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="48" cy="49" rx="9" ry="6.5" fill="#8a5523"/><ellipse cx="48" cy="50" rx="7" ry="4.5" fill="#ffffff"/><g fill="#fff5dc"><ellipse cx="33" cy="40" rx="2.6" ry="1.5" transform="rotate(-20 33 40)"/><ellipse cx="42" cy="35" rx="2.6" ry="1.5" transform="rotate(10 42 35)"/><ellipse cx="55" cy="35" rx="2.6" ry="1.5" transform="rotate(-15 55 35)"/><ellipse cx="64" cy="41" rx="2.6" ry="1.5" transform="rotate(25 64 41)"/><ellipse cx="30" cy="52" rx="2.6" ry="1.5" transform="rotate(40 30 52)"/><ellipse cx="66" cy="54" rx="2.6" ry="1.5" transform="rotate(-35 66 54)"/><ellipse cx="38" cy="61" rx="2.6" ry="1.5" transform="rotate(15 38 61)"/><ellipse cx="57" cy="62" rx="2.6" ry="1.5" transform="rotate(-10 57 62)"/></g>',
    "water": '<path d="M48 20C68 46 70 54 70 58A22 22 0 0 1 26 58C26 54 28 46 48 20Z" fill="#2f8fe0"/><path d="M38 56a10 10 0 0 0 8 10" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round"/>',
    "shelter": '<path d="M20 68L48 22L76 68Z" fill="#b5713c" stroke="#7c4a24" stroke-width="3" stroke-linejoin="round"/><path d="M40 68L48 50L56 68Z" fill="#5a3418"/>',
    "treasure": '<rect x="20" y="40" width="56" height="30" rx="4" fill="#f2c94c" stroke="#a87a00" stroke-width="3"/><path d="M20 40q28 -28 56 0" fill="#ffe27a" stroke="#a87a00" stroke-width="3"/><path d="M20 52H76" stroke="#a87a00" stroke-width="3"/><rect x="42" y="45" width="12" height="15" rx="2" fill="#ffffff" stroke="#a87a00" stroke-width="2"/><path d="M30 30l3 -7l3 7l-3 2z" fill="#ffffff" opacity="0.9"/><path d="M66 26l2 -5l2 5l-2 1.5z" fill="#ffffff" opacity="0.9"/>',
}
# Treasure gets a golden disc so it can't be confused with the brown shelter tent.
DISCS = {"treasure": ("#fff3b0", "#d4a017", "1", "5")}
for kind, body in ICONS.items():
    fill, stroke, opacity, width = DISCS.get(kind, ("#ffffff", "#3a3a3a", "0.35", "4"))
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">'
           f'<circle cx="48" cy="48" r="44" fill="{fill}" stroke="{stroke}" stroke-opacity="{opacity}" stroke-width="{width}"/>'
           + body + '</svg>\n')
    open(os.path.join(ROOT, f"client/public/icons/{kind}.svg"), "w").write(svg)

SPOTS = [(30, "food", "π/6"), (45, "water", "π/4"), (60, "treasure", "π/3"),
         (120, "shelter", "2π/3"), (135, "food", "3π/4"), (150, "water", "5π/6"),
         (210, "treasure", "7π/6"), (225, "shelter", "5π/4"), (240, "food", "4π/3"),
         (300, "water", "5π/3"), (315, "treasure", "7π/4"), (330, "shelter", "11π/6")]
locations = []
for deg, kind, label in SPOTS:
    t = math.radians(deg)
    locations.append({"id": f"loc-{deg}", "type": kind, "label": label,
                      "x": round(CX + R * math.cos(t)), "y": round(CY - R * math.sin(t))})

data = {
    "id": "unit-circle",
    "name": "Unit Circle World",
    "description": "A giant tower clock. Find food, water, shelter and treasure on the angles of the unit circle.",
    "accent": "#1f3a5f",
    "width": W, "height": H,
    "background": "/maps/unit-circle/background.svg",
    "playground": {"x": CX, "y": CY, "r": 180, "name": PLAYGROUND_NAME},
    # Where a character stands on each podium step during the ceremony (the steps are in the picture)
    "podium": {"first": {"x": CX, "y": CY - 64}, "second": {"x": CX - 60, "y": CY - 34}, "third": {"x": CX + 60, "y": CY - 19}},
    "spawn": {"margin": 100},
    "locations": locations,
    "obstacles": OBSTACLES,
}
with open(os.path.join(ROOT, "shared/maps/unit-circle.json"), "w") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write("\n")
print(f"wrote map: {len(locations)} locations, {len(OBSTACLES)} blocked areas")
