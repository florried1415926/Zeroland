#!/usr/bin/env python3
"""Generates the Unit Circle World map: background picture, resource icons and map data.

Run from the repository root:  python3 tools/make_unit_circle_map.py
Writes:
  client/public/maps/unit-circle/background.svg   the picture (no markers; the game draws those)
  client/public/icons/{food,water,shelter,treasure}.svg
  shared/maps/unit-circle.json                     locations, playground, obstacles for collision
"""
import json, math, os, random
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBSTACLES = []  # collision circles: {"x","y","r"}
PLAYGROUND_NAME = "Radian Rotunda"
W, H = 2400, 1800
CX, CY = 1200, 900
R = 640
random.seed(7)
o = []
a = o.append
a(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Inter, DejaVu Sans, sans-serif">')
a('''<defs>
<radialGradient id="grass" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#9fd27f"/><stop offset="1" stop-color="#7fbf68"/></radialGradient>
<pattern id="grid" width="80" height="80" patternUnits="userSpaceOnUse" x="0" y="20"><path d="M80 0H0V80" fill="none" stroke="#6aa85a" stroke-opacity="0.35" stroke-width="2"/></pattern>
<radialGradient id="plaza" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#f4e6c4"/><stop offset="1" stop-color="#e2cf9f"/></radialGradient>
<radialGradient id="lake" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#8fd0f0"/><stop offset="1" stop-color="#4f9fd3"/></radialGradient>
<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#3f6f38"/></marker>
</defs>''')
a(f'<rect width="{W}" height="{H}" fill="url(#grass)"/>')
a(f'<rect width="{W}" height="{H}" fill="url(#grid)"/>')
# grass tufts
for _ in range(260):
    x, y = random.uniform(0, W), random.uniform(0, H)
    if math.hypot(x-CX, y-CY) < 200: continue
    a(f'<path d="M{x:.0f} {y:.0f}l-5 -12M{x:.0f} {y:.0f}l0 -15M{x:.0f} {y:.0f}l5 -12" stroke="#5f9d4f" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/>')
# paths: axes as sandy roads and the unit circle ring road
road = "#e9d9b0"; edge = "#cdb889"
for d, w in ((f"M60 {CY}H{W-60}", 64), (f"M{CX} 60V{H-60}", 64)):
    a(f'<path d="{d}" stroke="{edge}" stroke-width="{w+10}" fill="none" stroke-linecap="round"/>')
    a(f'<path d="{d}" stroke="{road}" stroke-width="{w}" fill="none" stroke-linecap="round"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="none" stroke="{edge}" stroke-width="66"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="{R}" fill="none" stroke="{road}" stroke-width="56"/>')
# axis lines + arrows + labels
a(f'<path d="M90 {CY}H{W-70}" stroke="#3f6f38" stroke-width="4" marker-end="url(#arr)"/>')
a(f'<path d="M{CX} {H-90}V70" stroke="#3f6f38" stroke-width="4" marker-end="url(#arr)"/>')
a(f'<text x="{W-90}" y="{CY-50}" font-size="48" font-style="italic" font-weight="700" fill="#2f5a2a">x</text>')
a(f'<text x="{CX+50}" y="110" font-size="48" font-style="italic" font-weight="700" fill="#2f5a2a">y</text>')
for lbl, x, y in (("1", CX+R+40, CY+70), ("−1", CX-R-90, CY+70), ("1", CX+46, CY-R-40), ("−1", CX+46, CY+R+80)):
    a(f'<text x="{x}" y="{y}" font-size="40" font-weight="700" fill="#2f5a2a">{lbl}</text>')
# quadrant labels
for lbl, x, y in (("I", CX+R*0.42, CY-R*0.42), ("II", CX-R*0.42, CY-R*0.42), ("III", CX-R*0.42, CY+R*0.42), ("IV", CX+R*0.42, CY+R*0.42)):
    a(f'<text x="{x:.0f}" y="{y:.0f}" font-size="120" font-weight="800" fill="#ffffff" fill-opacity="0.35" text-anchor="middle" dominant-baseline="middle">{lbl}</text>')
# obstacles: lakes, tree clusters, rocks (in corners, outside the ring)
def lake(x, y, rx, ry, rot):
    t = math.radians(rot)
    for u in (-0.78, -0.52, -0.26, 0.0, 0.26, 0.52, 0.78):
        half = ry * math.sqrt(1 - u * u)
        OBSTACLES.append({"x": round(x + u * rx * math.cos(t)), "y": round(y + u * rx * math.sin(t)), "r": round(half)})
    a(f'<ellipse cx="{x}" cy="{y}" rx="{rx+10}" ry="{ry+10}" transform="rotate({rot} {x} {y})" fill="#d9c79a"/>')
    a(f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" transform="rotate({rot} {x} {y})" fill="url(#lake)"/>')
    for i in range(3):
        a(f'<path d="M{x-rx*0.4+i*rx*0.3:.0f} {y-ry*0.2+i*ry*0.25:.0f}q20 -12 40 0" stroke="#ffffff" stroke-opacity="0.6" stroke-width="4" fill="none"/>')
def tree(x, y, s=1.0):
    OBSTACLES.append({"x": round(x), "y": round(y - 8 * s), "r": round(32 * s)})
    a(f'<ellipse cx="{x+8*s:.0f}" cy="{y+34*s:.0f}" rx="{38*s:.0f}" ry="{12*s:.0f}" fill="#000" opacity="0.15"/>')
    a(f'<rect x="{x-6*s:.0f}" y="{y+5*s:.0f}" width="{12*s:.0f}" height="{28*s:.0f}" rx="3" fill="#7a5233"/>')
    a(f'<circle cx="{x:.0f}" cy="{y-10*s:.0f}" r="{36*s:.0f}" fill="#3f8a3c"/>')
    a(f'<circle cx="{x-12*s:.0f}" cy="{y-22*s:.0f}" r="{16*s:.0f}" fill="#5aa752"/>')
def rock(x, y, s=1.0):
    OBSTACLES.append({"x": round(x + 1 * s), "y": round(y - 2 * s), "r": round(36 * s)})
    a(f'<path d="M{x-40*s:.0f} {y+18*s:.0f}L{x-28*s:.0f} {y-14*s:.0f}L{x+4*s:.0f} {y-28*s:.0f}L{x+38*s:.0f} {y-6*s:.0f}L{x+42*s:.0f} {y+20*s:.0f}Z" fill="#9aa1a6" stroke="#6f777c" stroke-width="4" stroke-linejoin="round"/>')
    a(f'<path d="M{x-20*s:.0f} {y-6*s:.0f}L{x+4*s:.0f} {y-16*s:.0f}" stroke="#c9cfd2" stroke-width="5" stroke-linecap="round"/>')
lake(310, 300, 210, 130, -12)
lake(2110, 1520, 200, 120, 15)
for (x, y) in [(2060,230),(2150,300),(2240,220),(2100,380),(2230,420),(1990,320)]: tree(x, y, 1.2)
for (x, y) in [(220,1480),(320,1560),(160,1600),(300,1680),(420,1620),(210,1360)]: tree(x, y, 1.2)
for (x, y) in [(1344,505),(1056,1295),(700,1700),(600,1660),(430,520),(2000,1250),(1640,140)]: tree(x, y, 1.0)
for (x, y, s) in [(2050,760,1.3),(2130,830,1.0),(330,1020,1.3),(400,1100,1.0),(1560,1700,1.2),(820,120,1.2),(824,763,1.1),(1595,1044,1.1)]: rock(x, y, s)
# central playground (origin)
a(f'<circle cx="{CX}" cy="{CY}" r="190" fill="#cdb889"/>')
a(f'<circle cx="{CX}" cy="{CY}" r="180" fill="url(#plaza)"/>')
for deg in range(0, 360, 30):
    t = math.radians(deg)
    a(f'<line x1="{CX+150*math.cos(t):.0f}" y1="{CY-150*math.sin(t):.0f}" x2="{CX+172*math.cos(t):.0f}" y2="{CY-172*math.sin(t):.0f}" stroke="#b49a63" stroke-width="5" stroke-linecap="round"/>')
# podium
a(f'<rect x="{CX-90}" y="{CY-10}" width="60" height="50" rx="4" fill="#c0c7cc" stroke="#8a9297" stroke-width="3"/>')
a(f'<rect x="{CX-30}" y="{CY-40}" width="60" height="80" rx="4" fill="#f2c94c" stroke="#c49a1e" stroke-width="3"/>')
a(f'<rect x="{CX+30}" y="{CY+5}" width="60" height="35" rx="4" fill="#d9925b" stroke="#a8683a" stroke-width="3"/>')
a(f'<text x="{CX-60}" y="{CY+25}" font-size="26" font-weight="800" fill="#5a6166" text-anchor="middle">2</text>')
a(f'<text x="{CX}" y="{CY+8}" font-size="30" font-weight="800" fill="#7a5a00" text-anchor="middle">1</text>')
a(f'<text x="{CX+60}" y="{CY+32}" font-size="24" font-weight="800" fill="#6e3f1c" text-anchor="middle">3</text>')
a(f'<rect x="{CX-125}" y="{CY+70}" width="250" height="50" rx="25" fill="#ffffff" fill-opacity="0.85"/>')
a(f'<text x="{CX}" y="{CY+104}" font-size="28" font-weight="700" fill="#4a3b16" text-anchor="middle">{PLAYGROUND_NAME}</text>')
a(f'<text x="{CX}" y="{CY-80}" font-size="30" font-weight="700" fill="#8a7440" text-anchor="middle">(0, 0)</text>')
open(os.path.join(ROOT, "client/public/maps/unit-circle/background.svg"), "w").write("\n".join(o) + "\n</svg>\n")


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
print(f"wrote map: {len(locations)} locations, {len(OBSTACLES)} obstacle circles")
