"""Small right-triangle drawings for questions (SVG text, about 1–2 KB each).

tri(h, v, right, angle, labels, ...) draws a right triangle with a horizontal leg of length h and a vertical leg of
length v (in proportion), the right angle at the bottom-left ("bl") or bottom-right ("br") corner, an angle mark at
the end of the horizontal leg ("h") or the top of the vertical leg ("v"), and text on the sides:
labels = {"h": "4", "v": "3", "hyp": "5"} (leave a side out to draw it without a number).
"""
from html import escape
import math

INK, LINE, FILL, MARK = "#1d1d1f", "#c43c7d", "#fde4ef", "#e0478b"
FONT = "Inter, Arial, sans-serif"


def tri(h, v, right="br", angle=None, angle_label="θ", labels=None, vertices=None):
    labels = labels or {}
    # Very long, thin triangles (like 7-24-25) are drawn a little less thin so the marked angle stays readable.
    MAXR = 2.0
    if h / v > MAXR: v = h / MAXR
    if v / h > MAXR: h = v / MAXR
    W, H, PAD = 360, 230, 46
    s = min((W - 2 * PAD) / h, (H - 2 * PAD) / v)
    w, t = h * s, v * s
    x0 = (W - w) / 2
    yb = H - PAD + 6 - (H - 2 * PAD - t) / 2           # bottom line, centred vertically
    if right == "br":
        R, Hv, Vv = (x0 + w, yb), (x0, yb), (x0 + w, yb - t)   # right angle, end of horizontal leg, top of vertical leg
    else:
        R, Hv, Vv = (x0, yb), (x0 + w, yb), (x0, yb - t)
    cx, cy = (R[0] + Hv[0] + Vv[0]) / 3, (R[1] + Hv[1] + Vv[1]) / 3
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="{FONT}">']
    o.append(f'<path d="M{R[0]:.1f} {R[1]:.1f}L{Hv[0]:.1f} {Hv[1]:.1f}L{Vv[0]:.1f} {Vv[1]:.1f}Z" fill="{FILL}" stroke="{LINE}" stroke-width="3" stroke-linejoin="round"/>')
    # right-angle square
    q = 16
    dx = -q if right == "br" else q
    o.append(f'<path d="M{R[0]+dx:.1f} {R[1]:.1f}V{R[1]-q:.1f}H{R[0]:.1f}" fill="none" stroke="{LINE}" stroke-width="2.5"/>')

    def text(x, y, s, size=22, color=INK, weight=700, italic=False):
        st = ' font-style="italic"' if italic else ""
        o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" font-weight="{weight}" fill="{color}" text-anchor="middle" dominant-baseline="middle"{st}>{escape(s)}</text>')

    # side labels, just outside each side
    def side(p, q2, lab):
        mx, my = (p[0] + q2[0]) / 2, (p[1] + q2[1]) / 2
        nx, ny = mx - cx, my - cy
        n = math.hypot(nx, ny) or 1
        is_var = lab.isalpha()
        text(mx + nx / n * 24, my + ny / n * 22, lab, 24 if is_var else 22, INK, 700, is_var)
    if "h" in labels: side(R, Hv, labels["h"])
    if "v" in labels: side(R, Vv, labels["v"])
    if "hyp" in labels: side(Hv, Vv, labels["hyp"])
    # the marked angle: an arc inside the triangle and its letter
    if angle:
        P, A1, A2 = (Hv, R, Vv) if angle == "h" else (Vv, R, Hv)
        a1 = math.atan2(A1[1] - P[1], A1[0] - P[0])
        a2 = math.atan2(A2[1] - P[1], A2[0] - P[0])
        half = abs(((a2 - a1 + math.pi) % (2 * math.pi)) - math.pi) / 2
        r = 30 if half > math.radians(20) else 40
        lr = min(95, max(50, 15 / math.sin(half) + 8))   # a narrow angle puts its letter further out, clear of both sides
        sweep = 1 if ((a2 - a1) % (2 * math.pi)) < math.pi else 0
        o.append(f'<path d="M{P[0]+r*math.cos(a1):.1f} {P[1]+r*math.sin(a1):.1f}A{r} {r} 0 0 {sweep} {P[0]+r*math.cos(a2):.1f} {P[1]+r*math.sin(a2):.1f}" fill="none" stroke="{MARK}" stroke-width="2.5"/>')
        am = a1 + (((a2 - a1 + math.pi) % (2 * math.pi)) - math.pi) / 2
        text(P[0] + lr * math.cos(am), P[1] + lr * math.sin(am), angle_label, 22, MARK, 700, True)
    # vertex letters (e.g. X, Y, Z), outside each corner
    if vertices:
        for name, P in zip(vertices, (Hv, R, Vv)):   # order: end of horizontal leg, right angle, top of vertical leg
            nx, ny = P[0] - cx, P[1] - cy
            n = math.hypot(nx, ny) or 1
            text(P[0] + nx / n * 20, P[1] + ny / n * 20, name, 22, INK, 800)
    o.append("</svg>")
    return "".join(o)
