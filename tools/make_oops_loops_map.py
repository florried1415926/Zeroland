"""Builds "Oops! Infinite Loops!": a dark, colourful code-themed theme park around an ∞-shaped race track.
Writes client/public/maps/oops-loops/background.svg and shared/maps/oops-loops.json.
Run: python3 tools/make_oops_loops_map.py"""
import math, json, os
from html import escape
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
W, H = 2400, 1800
CX, CY = 1200, 900
A, B = 740, 920          # ∞ (Gerono lemniscate): x = A sin t, y = B sin t cos t
TRACK = 120               # track width
# Darcula-like colours (IntelliJ / Java editors)
BG, GRID = "#1b1d23", "#232630"
ORANGE, PURPLE, GREEN, YELLOW, BLUE, PINK, CYAN, GREY = "#cc7832", "#9876aa", "#6a8759", "#ffc66d", "#6897bb", "#ff79c6", "#8be9fd", "#a9b7c6"

def pt(t):
    return CX + A * math.sin(t), CY + B * math.sin(t) * math.cos(t)

def path(t0, t1, n=400):
    pts = [pt(t0 + (t1 - t0) * i / n) for i in range(n + 1)]
    return "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts)

full = path(0, 2 * math.pi) + " Z"
o = []
o.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
o.append('<defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
         '<pattern id="checker" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#fff"/><rect x="12" y="12" width="12" height="12" fill="#fff"/><rect x="12" width="12" height="12" fill="#111"/><rect y="12" width="12" height="12" fill="#111"/></pattern></defs>')
o.append(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
# faint code grid + faint "source code" text in the ground
for x in range(0, W + 1, 60): o.append(f'<line x1="{x}" y1="0" x2="{x}" y2="{H}" stroke="{GRID}" stroke-width="2"/>')
for y in range(0, H + 1, 60): o.append(f'<line x1="0" y1="{y}" x2="{W}" y2="{y}" stroke="{GRID}" stroke-width="2"/>')
code = ["for (int lap = 0; lap < laps; lap++) {", "    while (!finished) {", "        speed++;", "    }", "}", "do { cheer(); } while (racing);",
        "// TODO: stop the loop", "i++;  i--;  i += 2;", "break;  continue;"]
for k, line in enumerate(code * 2):
    x = [80, 1700, 120, 1750, 140, 1640, 90, 1720, 160][k % 9]
    y = 70 + k * 92
    if 260 < y < 1560 and 300 < x < 2100: continue
    o.append(f'<text x="{x}" y="{y}" font-family="monospace" font-size="30" fill="#2c303b">{escape(line)}</text>')

# grass-like park lawns inside the two loops
LOBE = round(0.66 * A)
o.append(f'<ellipse cx="{CX-LOBE}" cy="{CY}" rx="{round(A*0.36)}" ry="{round(B*0.3)}" fill="#1f2a24"/><ellipse cx="{CX+LOBE}" cy="{CY}" rx="{round(A*0.36)}" ry="{round(B*0.3)}" fill="#1f2a24"/>')

# the ∞ track: kerb, asphalt, lane lines, dashed centre
o.append(f'<path d="{full}" fill="none" stroke="{ORANGE}" stroke-width="{TRACK+26}" stroke-linejoin="round"/>')
o.append(f'<path d="{full}" fill="none" stroke="#ffffff" stroke-width="{TRACK+26}" stroke-dasharray="30 30" stroke-linejoin="round" opacity="0.85"/>')
o.append(f'<path d="{full}" fill="none" stroke="#2f3340" stroke-width="{TRACK}" stroke-linejoin="round"/>')
o.append(f'<path d="{full}" fill="none" stroke="{YELLOW}" stroke-width="5" stroke-dasharray="36 30" opacity="0.8"/>')
# direction arrows along the track
for k in range(16):
    t = 0.2 + k * (2 * math.pi / 16)
    x, y = pt(t); x2, y2 = pt(t + 0.01)
    ang = math.degrees(math.atan2(y2 - y, x2 - x))
    o.append(f'<g transform="translate({x:.0f},{y:.0f}) rotate({ang:.1f})"><path d="M-18,-16 L14,0 L-18,16 Z" fill="{CYAN}" opacity="0.75"/></g>')
# start / finish line just after the crossing
sx, sy = pt(0.34); sx2, sy2 = pt(0.35); a = math.degrees(math.atan2(sy2 - sy, sx2 - sx))
o.append(f'<g transform="translate({sx:.0f},{sy:.0f}) rotate({a:.1f})"><rect x="-12" y="-{TRACK//2}" width="24" height="{TRACK}" fill="url(#checker)"/></g>')
o.append(f'<text x="{sx-40:.0f}" y="{sy+120:.0f}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="34" fill="{YELLOW}" filter="url(#glow)">START · lap = 0</text>')

# rides inside the loops (blocked areas in the game)
def ferris(cx, cy, r, label, color):
    pastel = ["#ff9ecf", "#ffd166", "#8be9fd", "#9be38b", "#c9a7ff", "#ffb38a", "#a0e7e5", "#ffc8dd", "#fff3a3"]
    s = []
    # legs and a little ticket platform
    s.append(f'<path d="M{cx-120},{cy+r+80} L{cx},{cy} L{cx+120},{cy+r+80}" fill="none" stroke="#c7cedb" stroke-width="16" stroke-linecap="round"/>')
    s.append(f'<rect x="{cx-150}" y="{cy+r+70}" width="300" height="26" rx="13" fill="#c9a7ff"/>')
    # rim with bulbs, spokes
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{color}" stroke-width="14" filter="url(#glow)"/>')
    s.append(f'<circle cx="{cx}" cy="{cy}" r="{r-38}" fill="none" stroke="{color}" stroke-width="5" opacity="0.7"/>')
    for k in range(24):
        a = k * math.pi / 12
        s.append(f'<circle cx="{cx + r*math.cos(a):.0f}" cy="{cy + r*math.sin(a):.0f}" r="5" fill="#fff6c2" filter="url(#glow)"/>')
    for k in range(9):
        a = -math.pi / 2 + k * 2 * math.pi / 9
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        s.append(f'<line x1="{cx}" y1="{cy}" x2="{x:.0f}" y2="{y:.0f}" stroke="{color}" stroke-width="5" opacity="0.8"/>')
        # a round cabin hanging below the rim, with a little smiling rider
        c = pastel[k % len(pastel)]
        s.append(f'<line x1="{x:.0f}" y1="{y:.0f}" x2="{x:.0f}" y2="{y+18:.0f}" stroke="#c7cedb" stroke-width="4"/>')
        s.append(f'<path d="M{x-26:.0f},{y+18:.0f} H{x+26:.0f} V{y+40:.0f} A26,22 0 0 1 {x-26:.0f},{y+40:.0f} Z" fill="{c}" stroke="#1b1d23" stroke-width="3"/>')
        s.append(f'<circle cx="{x:.0f}" cy="{y+30:.0f}" r="10" fill="#ffe0bd"/>'
                 f'<circle cx="{x-3.5:.1f}" cy="{y+28:.0f}" r="1.8" fill="#1b1d23"/><circle cx="{x+3.5:.1f}" cy="{y+28:.0f}" r="1.8" fill="#1b1d23"/>'
                 f'<path d="M{x-4:.0f},{y+32:.0f} Q{x:.0f},{y+36:.0f} {x+4:.0f},{y+32:.0f}" stroke="#1b1d23" stroke-width="1.8" fill="none"/>')
    # smiling hub
    s.append(f'<circle cx="{cx}" cy="{cy}" r="34" fill="#ffd166" stroke="#1b1d23" stroke-width="4"/>'
             f'<circle cx="{cx-11}" cy="{cy-6}" r="4" fill="#1b1d23"/><circle cx="{cx+11}" cy="{cy-6}" r="4" fill="#1b1d23"/>'
             f'<path d="M{cx-12},{cy+8} Q{cx},{cy+20} {cx+12},{cy+8}" stroke="#1b1d23" stroke-width="4" fill="none" stroke-linecap="round"/>'
             f'<circle cx="{cx-20}" cy="{cy+6}" r="5" fill="#ff9ecf" opacity="0.8"/><circle cx="{cx+20}" cy="{cy+6}" r="5" fill="#ff9ecf" opacity="0.8"/>')
    # neon sign on the platform
    s.append(f'<rect x="{cx-90}" y="{cy+r+100}" width="180" height="58" rx="14" fill="#1b1d23" stroke="{color}" stroke-width="5"/>')
    s.append(f'<text x="{cx}" y="{cy+r+141}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="40" fill="{color}" filter="url(#glow)">{label}</text>')
    return "".join(s)
o.append(ferris(CX - LOBE, CY - 70, 140, "while", "#c9a7ff"))
# a roller-coaster style loop-the-loop
def coaster(cx, cy):
    rail = PINK
    path_d = (f"M{cx-220},{cy+150} C{cx-150},{cy+150} {cx-140},{cy+20} {cx-70},{cy+20} "
              f"C{cx-20},{cy+20} {cx+20},{cy-60} {cx-10},{cy-110} C{cx-40},{cy-170} {cx-120},{cy-130} {cx-90},{cy-70} "
              f"C{cx-60},{cy-10} {cx+60},{cy+40} {cx+110},{cy-60} C{cx+140},{cy-130} {cx+200},{cy-60} {cx+230},{cy+150}")
    s = []
    # supports
    for k in range(-200, 240, 44):
        s.append(f'<line x1="{cx+k}" y1="{cy+170}" x2="{cx+k}" y2="{cy-20}" stroke="#3a3f4d" stroke-width="7"/>')
    s.append(f'<line x1="{cx-230}" y1="{cy+172}" x2="{cx+240}" y2="{cy+172}" stroke="#c7cedb" stroke-width="10" stroke-linecap="round"/>')
    # rails with ties and lights
    s.append(f'<path d="{path_d}" fill="none" stroke="{rail}" stroke-width="18" stroke-linecap="round" filter="url(#glow)"/>')
    s.append(f'<path d="{path_d}" fill="none" stroke="#ffffff" stroke-width="4" stroke-dasharray="4 18" stroke-linecap="round"/>')
    # three little cars with happy riders, on the first climb
    cars = [(cx-180, cy+128, -8), (cx-132, cy+102, -28), (cx-92, cy+60, -42)]
    colors = ["#ffd166", "#8be9fd", "#9be38b"]
    for (x, y, a), c in zip(cars, colors):
        s.append(f'<g transform="translate({x},{y}) rotate({a})">'
                 f'<rect x="-26" y="-22" width="52" height="30" rx="10" fill="{c}" stroke="#1b1d23" stroke-width="3"/>'
                 f'<circle cx="-14" cy="10" r="7" fill="#1b1d23"/><circle cx="14" cy="10" r="7" fill="#1b1d23"/>'
                 f'<circle cx="0" cy="-30" r="12" fill="#ffe0bd" stroke="#1b1d23" stroke-width="2"/>'
                 f'<circle cx="-4" cy="-32" r="2" fill="#1b1d23"/><circle cx="4" cy="-32" r="2" fill="#1b1d23"/>'
                 f'<ellipse cx="0" cy="-25" rx="4" ry="3" fill="#1b1d23"/>'
                 f'<path d="M-10,-40 L-16,-54 M10,-40 L16,-54" stroke="#ffe0bd" stroke-width="5" stroke-linecap="round"/>'
                 f'</g>')
    # sparkles
    for (x, y) in [(cx+60, cy-150), (cx+190, cy-120), (cx-180, cy-60), (cx+10, cy+90)]:
        s.append(f'<path d="M{x},{y-14} L{x+4},{y-4} L{x+14},{y} L{x+4},{y+4} L{x},{y+14} L{x-4},{y+4} L{x-14},{y} L{x-4},{y-4} Z" fill="#fff6c2" filter="url(#glow)"/>')
    # neon sign
    s.append(f'<rect x="{cx-70}" y="{cy+188}" width="140" height="58" rx="14" fill="#1b1d23" stroke="{PINK}" stroke-width="5"/>')
    s.append(f'<text x="{cx}" y="{cy+230}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="40" fill="{PINK}" filter="url(#glow)">for</text>')
    return "".join(s)
o.append(f'<g transform="translate({CX + LOBE - 60},{CY - 50}) scale(0.88) translate({-(CX + LOBE)},{-(CY - 40)})">' + coaster(CX + LOBE, CY - 40) + "</g>")

# park buildings around the outside (blocked areas)
def stand(x, y, w, h, title, color, sub=""):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="18" fill="#262a35" stroke="{color}" stroke-width="6"/>'
            f'<rect x="{x}" y="{y}" width="{w}" height="44" rx="18" fill="{color}" opacity="0.9"/>'
            f'<text x="{x+w/2}" y="{y+32}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="28" fill="#1b1d23">{escape(title)}</text>'
            + (f'<text x="{x+w/2}" y="{y+h/2+38}" text-anchor="middle" font-family="monospace" font-size="26" fill="{color}">{sub}</text>' if sub else ""))
o.append(stand(50, 50, 330, 170, "do { } while", GREEN, "bumper cars"))
o.append(stand(2020, 50, 330, 170, "break;", ORANGE, "exit ride"))
o.append(stand(50, 1580, 330, 170, "continue;", BLUE, "carousel"))
o.append(stand(2020, 1580, 330, 170, "nested loops", PURPLE, "maze"))
# grandstands top and bottom of the crossing
for y, label in [(60, "System.out.println(\"Go!\");"), (1630, "// spectators")]:
    o.append(f'<rect x="900" y="{y}" width="600" height="110" rx="12" fill="#262a35" stroke="{GREY}" stroke-width="4"/>')
    for r in range(3): o.append(f'<line x1="920" y1="{y+28+r*28}" x2="1480" y2="{y+28+r*28}" stroke="#3a3f4d" stroke-width="10"/>')
    o.append(f'<text x="1200" y="{y-14 if y < 900 else y+150}" text-anchor="middle" font-family="monospace" font-size="30" fill="{GREY}">{escape(label)}</text>')
# neon signs and lamp posts
for (x, y, t, c) in [(150, 900, "for", ORANGE), (2250, 900, "while", PURPLE), (700, 900, "", GREEN), (1700, 900, "", PINK)]:
    if not t: continue
    o.append(f'<text x="{x}" y="{y}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="64" fill="{c}" filter="url(#glow)">{t}</text>')
# title banner
o.append(f'<text x="{CX}" y="250" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="48" fill="{PINK}" filter="url(#glow)">Oops! Infinite Loops!</text>')
o.append("</svg>")
os.makedirs(os.path.join(ROOT, "client/public/maps/oops-loops"), exist_ok=True)
open(os.path.join(ROOT, "client/public/maps/oops-loops/background.svg"), "w").write("\n".join(o) + "\n")

# Locations along the track in driving order, beside the track (outward from each loop's middle)
ts_right = [0.6, 1.03, 1.4, 1.74, 2.11, 2.54]
ts = ts_right + [t + math.pi for t in ts_right]
types = ["food", "water", "shelter", "treasure"]
locs = []
for i, t in enumerate(ts):
    x, y = pt(t)
    lobe_c = (CX + (LOBE if i < 6 else -LOBE), CY)
    dx, dy = x - lobe_c[0], y - lobe_c[1]
    d = math.hypot(dx, dy)
    lx, ly = x + dx / d * 175, y + dy / d * 175
    locs.append({"id": f"loc-{i}", "type": types[i % 4], "label": f"i = {i}", "x": round(lx), "y": round(ly)})

# Blocked areas: the rides inside the loops, the corner stands and the grandstands. The track itself is open.
FX, FY = CX - LOBE, CY - 70                       # Ferris wheel centre
KX, KY = CX + LOBE - 60, CY - 50                  # roller coaster (drawn at 0.88 scale)
rect = lambda x, y, w, h: {"x": round(x + w / 2), "y": round(y + h / 2), "w": round(w), "h": round(h)}
OBSTACLES = [
    {"x": FX, "y": FY, "r": 178},                 # wheel and its cabins
    rect(FX - 150, FY + 140, 300, 160),           # legs, platform and the "while" sign
    rect(KX - 0.88 * 150, KY - 0.88 * 175, 0.88 * 395, 0.88 * 425),   # coaster track, supports and "for" sign
    rect(50, 50, 330, 170), rect(2020, 50, 330, 170), rect(50, 1580, 330, 170), rect(2020, 1580, 330, 170),  # corner stands
    rect(900, 60, 600, 110), rect(900, 1630, 600, 110),                                                     # grandstands
]
GATHER = {"x": CX, "y": CY, "r": 150, "name": "Infinity Junction"}
data = {
    "id": "oops-loops",
    "name": "Oops! Infinite Loops!",
    "description": "A theme park around an ∞ race track. Answer Java loop questions at i = 0 … i = 11.",
    "accent": "#7c4dff",
    "width": W, "height": H,
    "background": "/maps/oops-loops/background.svg",
    "playground": GATHER,
    "podium": {"first": {"x": CX, "y": CY - 64}, "second": {"x": CX - 60, "y": CY - 34}, "third": {"x": CX + 60, "y": CY - 19}},
    "spawn": {"margin": 100},
    "locations": locs,
    "obstacles": OBSTACLES,
    "names": {"food": "Bytes", "water": "Java", "shelter": "Server Room", "treasure": "Storage"},
    "icons": {"food": "food", "water": "soup", "shelter": "server", "treasure": "keyboard"},
    "drawGathering": True,
}
with open(os.path.join(ROOT, "shared/maps/oops-loops.json"), "w") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write("\n")
md = min(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) for k, a in enumerate(locs) for b in locs[k + 1:])
print(f"wrote map: {len(locs)} locations (closest pair {round(md)} px apart), {len(OBSTACLES)} blocked areas")
