"""Builds "Right on the Angle! - SOHCAHTOA Showdown": a pink, white and gold world of two special right triangles.

The 30-60-90 triangle (left) and the 45-45-90 triangle (right) have ribbon roads for sides. Locations sit at each
corner and at the middle of each side (A, AB, B, BC, C, CA, then D … FD), types taking turns food, water, shelter,
treasure; every label is outside its triangle, and each side's ratio (1, √3, 2 and 1, 1, √2) is under its label.
Pythagoras Plaza is the gathering place. Approved by the teacher on 2026-12-13.

Run: python3 tools/make_right_angle_map.py
Writes client/public/maps/right-angle/background.svg and shared/maps/right-angle.json.
"""
import math, json, random, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
random.seed(5)
W, H = 2400, 1800
PINK, PINK2, HOT, GOLD, GOLD_LO, CREAM = "#ffd6e7", "#ffb8d4", "#e0478b", "#e8b93a", "#a87a00", "#fff7fb"
o = []; a = o.append; OB = []
S3 = math.sqrt(3)
# The two special triangles (map pixels)
A, B, C = (250, 460), (250, 1560), (250 + 1100 / S3, 1560)          # 30-60-90: 30° at A, right angle at B, 60° at C
D, E, F = (2150, 560), (2150, 1560), (1150, 1560)                     # 45-45-90: right angle at E
mid = lambda p, q: ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
G = (1215, 600)  # gathering place
a(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Inter, DejaVu Sans, sans-serif">')
a(f'''<defs>
<radialGradient id="bg" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="#fff0f6"/><stop offset="1" stop-color="#ffd3e5"/></radialGradient>
<pattern id="tris" width="120" height="104" patternUnits="userSpaceOnUse"><path d="M0 104L60 0L120 104" fill="none" stroke="#ffffff" stroke-width="3" opacity=".55"/></pattern>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b3"/><stop offset=".5" stop-color="{GOLD}"/><stop offset="1" stop-color="#c8951f"/></linearGradient>
<linearGradient id="left" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3ef"/><stop offset="1" stop-color="#ffc4dc"/></linearGradient>
<linearGradient id="right" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6dc"/><stop offset="1" stop-color="#ffe0ec"/></linearGradient>
<radialGradient id="plaza" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ffe3ef"/></radialGradient>
</defs>''')
a(f'<rect width="{W}" height="{H}" fill="url(#bg)"/><rect width="{W}" height="{H}" fill="url(#tris)"/>')
def star(x, y, r, fill, op=1):
    a(f'<path transform="translate({x:.0f} {y:.0f})" d="M0 {-r}L{r*.28:.1f} {-r*.28:.1f}L{r} 0L{r*.28:.1f} {r*.28:.1f}L0 {r}L{-r*.28:.1f} {r*.28:.1f}L{-r} 0L{-r*.28:.1f} {-r*.28:.1f}Z" fill="{fill}" opacity="{op}"/>')
def heart(x, y, s, fill, op=1):
    a(f'<path transform="translate({x:.0f} {y:.0f}) scale({s})" d="M0 6C-4 -2 -14 0 -12 7C-10 13 0 19 0 19S10 13 12 7C14 0 4 -2 0 6Z" fill="{fill}" opacity="{op}"/>')
for _ in range(160):  # sparkles and little hearts all over
    x, y = random.uniform(30, W - 30), random.uniform(30, H - 30)
    if random.random() < .7: star(x, y, random.uniform(6, 16), random.choice(["#ffffff", "#f6d36b", "#ffffff"]), .85)
    else: heart(x, y, random.uniform(.8, 1.4), random.choice(["#ff9cc8", "#ffffff"]), .7)

# Ribbon roads along every side: white with gold edges (players walk on these)
def road(pts, w=74):
    d = "M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in pts)
    a(f'<path d="{d}" fill="none" stroke="#c8951f" stroke-width="{w+12}" stroke-linejoin="round" stroke-linecap="round"/>')
    a(f'<path d="{d}" fill="none" stroke="url(#gold)" stroke-width="{w+6}" stroke-linejoin="round" stroke-linecap="round"/>')
    a(f'<path d="{d}" fill="none" stroke="{CREAM}" stroke-width="{w-6}" stroke-linejoin="round" stroke-linecap="round"/>')
    a(f'<path d="{d}" fill="none" stroke="#ffc2dc" stroke-width="4" stroke-dasharray="2 26" stroke-linecap="round"/>')
# pearl paths from the plaza to both triangles
for tgt in [(A[0] + 140, A[1] + 120), (D[0] - 120, D[1] + 60), (1050, 1560)]:
    x0, y0 = G; n = 16
    for k in range(1, n):
        t = k / n; x = x0 + (tgt[0] - x0) * t; y = y0 + (tgt[1] - y0) * t + math.sin(t * math.pi) * 40
        a(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="9" fill="#ffffff" stroke="#f3b6cf" stroke-width="3"/>')
a(f'<path d="M{A[0]} {A[1]}L{B[0]} {B[1]}L{C[0]:.0f} {C[1]}Z" fill="url(#left)"/>')
a(f'<path d="M{D[0]} {D[1]}L{E[0]} {E[1]}L{F[0]} {F[1]}Z" fill="url(#right)"/>')
road([A, B, C, A]); road([D, E, F, D])

# Triangle markings: right-angle squares, angle arcs and side lengths (1, √3, 2 and 1, 1, √2)
def right_square(p, dx, dy, s=70):
    a(f'<path d="M{p[0]+dx*s} {p[1]}V{p[1]+dy*s}H{p[0]}" fill="none" stroke="{HOT}" stroke-width="6" transform="translate({dx*46} {dy*46})"/>')
def arc(p, a1, a2, r, label, lr):
    x1, y1 = p[0] + r * math.cos(math.radians(a1)), p[1] - r * math.sin(math.radians(a1))
    x2, y2 = p[0] + r * math.cos(math.radians(a2)), p[1] - r * math.sin(math.radians(a2))
    a(f'<path d="M{x1:.0f} {y1:.0f}A{r} {r} 0 0 {1 if a2 < a1 else 0} {x2:.0f} {y2:.0f}" fill="none" stroke="{HOT}" stroke-width="6"/>')
    am = math.radians((a1 + a2) / 2)
    a(f'<text x="{p[0]+lr*math.cos(am):.0f}" y="{p[1]-lr*math.sin(am)+16:.0f}" font-size="46" font-weight="800" fill="{HOT}" text-anchor="middle">{label}</text>')
right_square(B, 1, -1); right_square(E, -1, -1)
arc(A, 270, 300, 190, "30°", 270)                         # at A: down the leg (270°) to the hypotenuse (300°)
arc(C, 180, 120, 150, "60°", 225)
arc(D, 270, 225, 150, "45°", 225)
arc(F, 0, 45, 150, "45°", 225)
def side(p, q, t, label, off):
    x, y = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t
    a(f'<text x="{x+off[0]:.0f}" y="{y+off[1]:.0f}" font-size="54" font-weight="800" fill="{GOLD_LO}" text-anchor="middle" font-family="Georgia, serif" font-style="italic">{label}</text>')


# Cute obstacles: cotton-candy trees, gift boxes and a heart fountain
def candy_tree(x, y, s=1.0, c="#ffb3d1"):
    OB.append({"x": round(x), "y": round(y - 20 * s), "r": round(44 * s)})
    a(f'<ellipse cx="{x+6*s:.0f}" cy="{y+44*s:.0f}" rx="{40*s:.0f}" ry="{11*s:.0f}" fill="#c43c7d" opacity=".15"/>')
    a(f'<rect x="{x-5*s:.0f}" y="{y:.0f}" width="{10*s:.0f}" height="{44*s:.0f}" rx="4" fill="#fff" stroke="#e8b6cb" stroke-width="3"/>')
    for dx, dy, r in [(-22, -18, 28), (20, -20, 30), (0, -44, 32), (0, -14, 30)]:
        a(f'<circle cx="{x+dx*s:.0f}" cy="{y+dy*s:.0f}" r="{r*s:.0f}" fill="{c}"/>')
    a(f'<circle cx="{x-12*s:.0f}" cy="{y-52*s:.0f}" r="{10*s:.0f}" fill="#fff" opacity=".6"/>')
def gift(x, y, s=1.0, c="#ff7ab6"):
    OB.append({"x": round(x), "y": round(y), "w": round(84 * s), "h": round(84 * s)})
    a(f'<rect x="{x-42*s:.0f}" y="{y-34*s:.0f}" width="{84*s:.0f}" height="{76*s:.0f}" rx="8" fill="{c}" stroke="#c43c7d" stroke-width="3"/>')
    a(f'<rect x="{x-48*s:.0f}" y="{y-48*s:.0f}" width="{96*s:.0f}" height="{22*s:.0f}" rx="6" fill="{c}" stroke="#c43c7d" stroke-width="3"/>')
    a(f'<path d="M{x-8*s:.0f} {y-48*s:.0f}h{16*s:.0f}v{90*s:.0f}h{-16*s:.0f}z" fill="url(#gold)"/>')
    a(f'<path d="M{x:.0f} {y-48*s:.0f}c{-30*s:.0f} {-30*s:.0f} {-40*s:.0f} {6*s:.0f} 0 0c{40*s:.0f} {6*s:.0f} {30*s:.0f} {-30*s:.0f} 0 0" fill="#ffe28a" stroke="{GOLD_LO}" stroke-width="3"/>')
def fountain(x, y):
    OB.append({"x": x, "y": y, "r": 95})
    a(f'<ellipse cx="{x}" cy="{y+20}" rx="110" ry="60" fill="#fff" stroke="#f3b6cf" stroke-width="6"/>')
    a(f'<ellipse cx="{x}" cy="{y+18}" rx="90" ry="44" fill="#ffc8e0"/>')
    a(f'<rect x="{x-12}" y="{y-60}" width="24" height="70" rx="8" fill="#fff" stroke="#f3b6cf" stroke-width="4"/>')
    heart(x, y - 92, 3.0, "#ff7ab6"); heart(x, y - 92, 1.6, "#ffd1e6")
    for k in range(5): a(f'<circle cx="{x-60+k*30}" cy="{y+10+(k%2)*12}" r="6" fill="#fff" opacity=".8"/>')
fountain(470, 1230)                                   # inside the 30-60-90 triangle
def cake(x, y):  # a three-tier strawberry cake with gold drizzle and candles, inside the 45-45-90 triangle
    OB.append({"x": x, "y": y - 30, "r": 110})
    a(f'<ellipse cx="{x+8}" cy="{y+70}" rx="125" ry="26" fill="#c43c7d" opacity=".15"/>')
    a(f'<ellipse cx="{x}" cy="{y+62}" rx="120" ry="22" fill="#fff" stroke="#f3b6cf" stroke-width="5"/>')
    for (w, h, top, col) in [(200, 62, y - 4, "#ffb3d1"), (150, 54, y - 58, "#ffd1e6"), (100, 46, y - 104, "#ff9cc8")]:
        a(f'<rect x="{x-w/2}" y="{top}" width="{w}" height="{h}" rx="14" fill="{col}" stroke="#e0609a" stroke-width="3"/>')
        a(f'<path d="M{x-w/2+6} {top+10}' + "".join(f"q{w/16:.0f} 16 {w/8:.0f} 0" for _ in range(8)) + f'" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>')
    for k, dx in enumerate((-46, -14, 18, 46)):
        a(f'<ellipse cx="{x+dx}" cy="{y+30}" rx="11" ry="9" fill="#ff4d6d"/>')
    for dx in (-24, 0, 24):
        a(f'<rect x="{x+dx-4}" y="{y-134}" width="8" height="30" rx="3" fill="#fff" stroke="#f3b6cf" stroke-width="2"/>')
        a(f'<path d="M{x+dx} {y-152}q8 10 0 16q-8 -6 0 -16z" fill="#ffd54a"/>')
    heart(x, y - 92, 1.2, "#fff", .9)
cake(1830, 1360)
for (x, y, s, c) in [(110, 130, 1.1, "#ffb3d1"), (230, 230, 0.9, "#ffd1e6"), (600, 180, 1.0, "#ffc2dc"),
                     (1840, 160, 1.1, "#ffb3d1"), (2010, 260, 0.9, "#ffd1e6"), (2290, 170, 1.0, "#ffc2dc"),
                     (2300, 1700, 1.0, "#ffb3d1"), (90, 1720, 0.9, "#ffd1e6"), (1010, 1720, 0.9, "#ffc2dc"), (680, 700, 0.9, "#ffd1e6"),
                     (1600, 760, 0.95, "#ffb3d1")]:
    candy_tree(x, y, s, c)
gift(820, 360, 0.8, "#ffd54a"); gift(2290, 940, 0.8, "#ff9cc8")

# Title banner and SOH · CAH · TOA balloons
a(f'<path d="M760 64H1640L1610 132L1640 200H760L790 132Z" fill="url(#gold)" stroke="#c8951f" stroke-width="5"/>')
a(f'<path d="M800 80H1600V184H800Z" fill="#ff6fa8" stroke="#fff" stroke-width="5"/>')
a(f'<text x="1200" y="150" font-size="68" font-weight="900" fill="#fff" text-anchor="middle" letter-spacing="1">Right on the Angle!</text>')
a(f'<text x="1200" y="248" font-size="38" font-weight="800" fill="{HOT}" text-anchor="middle" letter-spacing="6">SOHCAHTOA SHOWDOWN</text>')
# (kept clear of Pythagoras Plaza, where everyone gathers at the end of the match)
for k, (txt, x, y, col) in enumerate([("SOH", 930, 950, "#ff7ab6"), ("CAH", 1265, 990, "#e8b93a"), ("TOA", 1460, 930, "#ff9cc8")]):
    a(f'<path d="M{x} {y+62}q-8 40 6 80" stroke="#c9a0b4" stroke-width="3" fill="none"/>')
    a(f'<ellipse cx="{x}" cy="{y}" rx="66" ry="72" fill="{col}" stroke="#fff" stroke-width="5"/>')
    a(f'<ellipse cx="{x-24}" cy="{y-28}" rx="14" ry="20" fill="#fff" opacity=".45"/>')
    a(f'<text x="{x}" y="{y+16}" font-size="40" font-weight="900" fill="#fff" text-anchor="middle">{txt}</text>')
    OB.append({"x": x, "y": y, "r": 70})
# The plaza (the game draws the gathering ring and podium on top)
a(f'<circle cx="{G[0]}" cy="{G[1]}" r="190" fill="url(#gold)" opacity=".9"/><circle cx="{G[0]}" cy="{G[1]}" r="178" fill="url(#plaza)"/>')
for k in range(12):
    t = k * math.pi / 6
    heart(G[0] + 150 * math.cos(t), G[1] + 150 * math.sin(t) - 8, 1.1, "#ff9cc8", .9)
a('</svg>')
os.makedirs(os.path.join(ROOT, "client/public/maps/right-angle"), exist_ok=True)
open(os.path.join(ROOT, "client/public/maps/right-angle/background.svg"), "w").write("\n".join(o) + "\n")
# Locations: around each triangle A → AB → B → BC → C → CA, types food, water, shelter, treasure in turn
pts = [("A", A), ("AB", mid(A, B)), ("B", B), ("BC", mid(B, C)), ("C", C), ("CA", mid(C, A)),
       ("D", D), ("DE", mid(D, E)), ("E", E), ("EF", mid(E, F)), ("F", F), ("FD", mid(F, D))]
types = ["food", "water", "shelter", "treasure"]
# Each label sits outside its triangle: away from the triangle's centre for a corner, along the outward normal for a side.
def outward(name, p):
    tri = (A, B, C) if name[0] in "ABC" else (D, E, F)
    cx, cy = sum(q[0] for q in tri) / 3, sum(q[1] for q in tri) / 3
    if len(name) == 1:
        return math.degrees(math.atan2(p[1] - cy, p[0] - cx))
    P, Q = {"A": A, "B": B, "C": C, "D": D, "E": E, "F": F}[name[0]], {"A": A, "B": B, "C": C, "D": D, "E": E, "F": F}[name[1]]
    nx, ny = Q[1] - P[1], -(Q[0] - P[0])
    if nx * (p[0] - cx) + ny * (p[1] - cy) < 0: nx, ny = -nx, -ny
    return math.degrees(math.atan2(ny, nx))
RATIO = {"AB": "√3", "BC": "1", "CA": "2", "DE": "1", "EF": "1", "FD": "√2"}
locs = []
for i, (l, p) in enumerate(pts):
    ang = 90 if l in ("C", "F") else round(outward(l, p))   # C and F sit close together: both labels go below
    locs.append({"label": l, "type": types[i % 4], "x": round(p[0]), "y": round(p[1]), "labelAngle": ang})
    if l in RATIO:   # the side's ratio, right under its label pill
        lx, ly = p[0] + math.cos(math.radians(ang)) * 100, p[1] + math.sin(math.radians(ang)) * 100
        dx, dy = (-30, 76) if l == "FD" else (0, 76)        # under the label (FD's a little left, clear of its icon)
        o.insert(-1, f'<text x="{lx+dx:.0f}" y="{ly+dy:.0f}" font-size="50" font-weight="700" fill="{GOLD_LO}" stroke="#fff" stroke-width="10" paint-order="stroke" text-anchor="middle" font-family="Georgia, serif" font-style="italic">{RATIO[l]}</text>')
os.makedirs(os.path.join(ROOT, "client/public/maps/right-angle"), exist_ok=True)
open(os.path.join(ROOT, "client/public/maps/right-angle/background.svg"), "w").write("\n".join(o) + "\n")
for l in locs:
    l["id"] = "loc-" + l["label"].lower()
data = {
    "id": "right-angle",
    "name": "Right on the Angle! - SOHCAHTOA Showdown",
    "description": "Two special right triangles in a pink and gold park. Find the six trig functions and SOHCAHTOA your way to the top.",
    "accent": "#e0478b",
    # On the start screen: the whole height of the screen, kept to the right, so about two-thirds of the picture shows beside the card
    "startView": {"size": "auto calc(100% - 80px)", "position": "right 40px center"},
    "width": W, "height": H,
    "background": "/maps/right-angle/background.svg",
    "playground": {"x": G[0], "y": G[1], "r": 150, "name": "Pythagoras Plaza"},
    "podium": {"first": {"x": G[0], "y": G[1] - 64}, "second": {"x": G[0] - 60, "y": G[1] - 34}, "third": {"x": G[0] + 60, "y": G[1] - 19}},
    "spawn": {"margin": 100},
    "locations": [{k: l[k] for k in ("id", "type", "label", "x", "y", "labelAngle")} for l in locs],
    "obstacles": OB,
    "names": {"food": "Strawberry Donut", "water": "Pink Drink", "shelter": "Castle Tower", "treasure": "Triangle Gem"},
    "icons": {"food": "donut", "water": "pinkdrink", "shelter": "castle", "treasure": "trigem"},
    "drawGathering": True,
}
with open(os.path.join(ROOT, "shared/maps/right-angle.json"), "w") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write("\n")
md = min(math.hypot(p["x"] - q["x"], p["y"] - q["y"]) for i, p in enumerate(locs) for q in locs[i + 1:])
print(f"wrote map: {len(locs)} locations (closest pair {round(md)} px apart), {len(OB)} blocked areas")
