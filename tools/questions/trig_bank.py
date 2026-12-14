"""Question bank for "Right on the Angle! - SOHCAHTOA Showdown" (special right triangles and the six trig functions), draft 1.

Locations go around each triangle: A, AB, B, BC, C, CA (30-60-90) then D, DE, E, EF, F, FD (45-45-90).
Types take turns: Strawberry Donut (food), Pink Drink (water), Castle Tower (shelter), Triangle Gem (treasure).

Levels (as the teacher set them):
  fundamental: sin/cos/tan of 30°, 45°, 60°; the six trig functions of an angle in a triangle with its sides given
  medium:      csc/sec/cot of 30°, 45°, 60°; a missing side from one side and a trig value; the Pythagorean theorem;
               the set-up to find an angle (multiple choice, e.g. sin⁻¹(4/5))
  hard:        two-step problems, and the set-up of word problems (multiple choice, not solving them)
About half the questions use the special triangles and half use other right triangles.

Pictures (draft 2): fundamental and medium questions on other right triangles show the triangle instead of describing
it in words; no pictures on hard questions or on the two special triangles.

Fields: id, slot, level, kind ("math": typed exact answer with the √ keypad | "choice": multiple choice, first is correct),
text, answer, explanation, value (math only: the true value, worked out independently, which check_trig.py compares).
"""
from math import sqrt, sin, cos, tan, radians
from figures import tri

LOCS = ["a", "ab", "b", "bc", "c", "ca", "d", "de", "e", "ef", "f", "fd"]
d = radians


def q(id, slot, level, kind, text, answer, explanation, choices=None, value=None, figure=None):
    out = {"id": id, "slot": slot, "level": level, "kind": kind, "text": text, "answer": answer, "explanation": explanation}
    if figure:
        assert level != "hard", id   # the teacher asked for no pictures in hard questions
        out["figure"] = figure
    if kind == "choice":
        assert choices and choices[0] == answer and len(set(choices)) == 4, id
        out["choices"] = choices
    else:
        assert value is not None, id
        out["value"] = value
    return out


def loc(i):
    return f"loc-{LOCS[i]}"


BANK = [
    # ---------------- Fundamental ----------------
    q("T-01", loc(0), "fundamental", "math", "Find sin 30°.", "1/2",
      "In a 30-60-90 triangle the sides are 1, √3, 2. The side opposite 30° is 1 and the hypotenuse is 2, so sin 30° = 1/2.", value=sin(d(30))),
    q("T-02", loc(1), "fundamental", "math", "Find cos 30°.", "√3/2",
      "Next to the 30° angle is the long leg √3; the hypotenuse is 2. cos = adjacent/hypotenuse = √3/2.", value=cos(d(30))),
    q("T-03", loc(2), "fundamental", "math", "Find tan 45°.", "1",
      "A 45-45-90 triangle has legs 1 and 1, so tan 45° = opposite/adjacent = 1/1 = 1.", value=tan(d(45))),
    q("T-04", loc(3), "fundamental", "math", "Find sin 45°.", "√2/2",
      "The sides are 1, 1, √2. sin 45° = 1/√2, which is √2/2 after rationalizing.", value=sin(d(45))),
    q("T-05", loc(4), "fundamental", "math", "Find cos 60°.", "1/2",
      "Next to the 60° angle is the short leg 1; the hypotenuse is 2. cos 60° = 1/2.", value=cos(d(60))),
    q("T-06", loc(5), "fundamental", "math", "Find tan 60°.", "√3",
      "Opposite 60° is the long leg √3, next to it is the short leg 1. tan 60° = √3/1 = √3.", value=tan(d(60))),
    q("T-07", loc(6), "fundamental", "math",
      "Find sin θ.", "3/5",
      "The side across from θ is 3 and the hypotenuse is 5. SOH: sin θ = opposite/hypotenuse = 3/5.", value=3 / 5, figure=tri(4, 3, "br", "h", labels={"h": "4", "v": "3", "hyp": "5"})),
    q("T-08", loc(7), "fundamental", "math",
      "Find cos θ.", "12/13",
      "The side next to θ (not the hypotenuse) is 12. CAH: cos θ = adjacent/hypotenuse = 12/13.", value=12 / 13, figure=tri(5, 12, "bl", "v", labels={"h": "5", "v": "12", "hyp": "13"})),
    q("T-09", loc(8), "fundamental", "math",
      "Find tan X.", "15/8",
      "From X, the opposite side is YZ = 15 and the adjacent side is XZ = 8. TOA: tan X = 15/8.", value=15 / 8, figure=tri(8, 15, "br", None, labels={"h": "8", "v": "15", "hyp": "17"}, vertices=("X", "Z", "Y"))),
    q("T-10", loc(9), "fundamental", "math",
      "Find csc θ.", "25/7",
      "csc is the reciprocal of sin. sin θ = 7/25, so csc θ = hypotenuse/opposite = 25/7.", value=25 / 7, figure=tri(24, 7, "bl", "h", labels={"h": "24", "v": "7", "hyp": "25"})),
    q("T-11", loc(10), "fundamental", "math",
      "Find sec θ.", "5/3",
      "sec is the reciprocal of cos. cos θ = 6/10, so sec θ = hypotenuse/adjacent = 10/6 = 5/3.", value=10 / 6, figure=tri(8, 6, "br", "v", labels={"h": "8", "v": "6", "hyp": "10"})),
    q("T-12", loc(11), "fundamental", "math", "Find tan 30°.", "√3/3",
      "Opposite 30° is 1, next to it is √3. tan 30° = 1/√3, which is √3/3 after rationalizing.", value=tan(d(30))),

    # ---------------- Medium ----------------
    q("T-13", loc(0), "medium", "math", "Find csc 30°.", "2",
      "csc 30° = 1/sin 30° = 1/(1/2) = 2. (Hypotenuse 2 over the opposite side 1.)", value=1 / sin(d(30))),
    q("T-14", loc(1), "medium", "math", "Find sec 45°.", "√2",
      "sec 45° = 1/cos 45° = hypotenuse/adjacent = √2/1 = √2.", value=1 / cos(d(45))),
    q("T-15", loc(2), "medium", "math", "Find cot 60°.", "√3/3",
      "cot 60° = adjacent/opposite = 1/√3 = √3/3.", value=1 / tan(d(60))),
    q("T-16", loc(3), "medium", "math", "Find sec 30°.", "2√3/3",
      "sec 30° = hypotenuse/adjacent = 2/√3 = 2√3/3 after rationalizing.", value=1 / cos(d(30))),
    q("T-17", loc(4), "medium", "math", "Find csc 60°.", "2√3/3",
      "csc 60° = hypotenuse/opposite = 2/√3 = 2√3/3 after rationalizing.", value=1 / sin(d(60))),
    q("T-18", loc(5), "medium", "math", "Find cot 45°.", "1",
      "cot 45° = adjacent/opposite = 1/1 = 1.", value=1 / tan(d(45))),
    q("T-19", loc(6), "medium", "math",
      "A right triangle has a 30° angle and a hypotenuse of 12. How long is the side opposite the 30° angle?", "6",
      "sin 30° = x/12, so x = 12 · 1/2 = 6. (In a 30-60-90 triangle the short leg is half the hypotenuse.)", value=12 * sin(d(30))),
    q("T-20", loc(7), "medium", "math",
      "sin θ = 3/5. Find x.", "12",
      "x is opposite θ, so sin θ = x/20 = 3/5 and x = 20 · 3/5 = 12.", value=20 * 3 / 5, figure=tri(4, 3, "br", "h", labels={"v": "x", "hyp": "20"})),
    q("T-21", loc(8), "medium", "math", "Find x.", "10",
      "x is the hypotenuse. Pythagorean theorem: 6² + 8² = 36 + 64 = 100, and √100 = 10.", value=sqrt(6 ** 2 + 8 ** 2), figure=tri(8, 6, "bl", None, labels={"h": "8", "v": "6", "hyp": "x"})),
    q("T-22", loc(9), "medium", "math", "Find x.", "12",
      "x is a leg: 5² + x² = 13², so x² = 169 − 25 = 144 and x = 12.", value=sqrt(13 ** 2 - 5 ** 2), figure=tri(12, 5, "br", None, labels={"h": "x", "v": "5", "hyp": "13"})),
    q("T-23", loc(10), "medium", "choice",
      "Which set-up finds angle A?", "A = sin⁻¹(4/5)",
      "Opposite and hypotenuse go with sine (SOH), so A = sin⁻¹(4/5).",
      ["A = sin⁻¹(4/5)", "A = cos⁻¹(4/5)", "A = tan⁻¹(4/5)", "A = sin⁻¹(5/4)"], figure=tri(3, 4, "br", "h", angle_label="A", labels={"v": "4", "hyp": "5"})),
    q("T-24", loc(11), "medium", "choice",
      "Which set-up finds angle A?", "A = tan⁻¹(24/7)",
      "Opposite and adjacent go with tangent (TOA), so A = tan⁻¹(24/7).",
      ["A = tan⁻¹(24/7)", "A = tan⁻¹(7/24)", "A = sin⁻¹(24/7)", "A = cos⁻¹(7/24)"], figure=tri(24, 7, "br", "v", angle_label="A", labels={"h": "24", "v": "7"})),

    # ---------------- Hard ----------------
    q("T-25", loc(0), "hard", "math", "In a 30-60-90 triangle, the long leg is 6. How long is the hypotenuse?", "4√3",
      "The long leg is √3 times the short leg, so the short leg is 6/√3 = 2√3. The hypotenuse is twice that: 4√3.", value=6 / sin(d(60))),
    q("T-26", loc(1), "hard", "math", "In a 45-45-90 triangle, the hypotenuse is 8. How long is each leg?", "4√2",
      "Each leg = hypotenuse/√2 = 8/√2 = 8√2/2 = 4√2.", value=8 * cos(d(45))),
    q("T-27", loc(2), "hard", "math", "In a 30-60-90 triangle, the hypotenuse is 10. How long is the long leg?", "5√3",
      "Step 1: the short leg is half the hypotenuse, 5. Step 2: the long leg is √3 times the short leg, 5√3.", value=10 * sin(d(60))),
    q("T-28", loc(3), "hard", "math", "Solve for x: 12 sin 30° = x + 2", "4",
      "sin 30° = 1/2, so 12 · 1/2 = 6. Then 6 = x + 2, so x = 4.", value=12 * sin(d(30)) - 2),
    q("T-29", loc(4), "hard", "math", "Solve for x: 2x = 8 cos 60°", "2",
      "cos 60° = 1/2, so 8 · 1/2 = 4. Then 2x = 4, so x = 2.", value=8 * cos(d(60)) / 2),
    q("T-30", loc(5), "hard", "math", "A 45-45-90 triangle has a hypotenuse of 6√2. What is its area?", "18",
      "Step 1: each leg is 6√2/√2 = 6. Step 2: area = (1/2) · 6 · 6 = 18.", value=0.5 * (6 * sqrt(2) * cos(d(45))) ** 2),
    q("T-31", loc(6), "hard", "choice",
      "A 20 ft ladder leans against a wall and makes a 60° angle with the ground. Which equation finds how high up the wall it reaches (h)?",
      "sin 60° = h/20",
      "The height is opposite the 60° angle and the ladder is the hypotenuse: SOH gives sin 60° = h/20.",
      ["sin 60° = h/20", "cos 60° = h/20", "tan 60° = h/20", "sin 60° = 20/h"]),
    q("T-32", loc(7), "hard", "choice",
      "A tree casts a 30 m shadow when the sun's angle of elevation is 35°. Which equation finds the tree's height (h)?",
      "tan 35° = h/30",
      "The height is opposite the 35° angle and the shadow is adjacent to it: TOA gives tan 35° = h/30.",
      ["tan 35° = h/30", "sin 35° = h/30", "cos 35° = h/30", "tan 35° = 30/h"]),
    q("T-33", loc(8), "hard", "choice",
      "A ramp rises 2 ft and makes a 5° angle with the ground. Which equation finds the length of the ramp (L)?",
      "sin 5° = 2/L",
      "The rise is opposite the 5° angle and the ramp itself is the hypotenuse: SOH gives sin 5° = 2/L.",
      ["sin 5° = 2/L", "tan 5° = 2/L", "cos 5° = 2/L", "sin 5° = L/2"]),
    q("T-34", loc(9), "hard", "choice",
      "A plane flying 3000 ft high sees the airport at a 25° angle of depression. Which equation finds the horizontal distance to the airport (d)?",
      "tan 25° = 3000/d",
      "The angle of depression equals the angle of elevation from the airport. The height 3000 is opposite it and d is adjacent: tan 25° = 3000/d.",
      ["tan 25° = 3000/d", "tan 25° = d/3000", "sin 25° = 3000/d", "cos 25° = 3000/d"]),
    q("T-35", loc(10), "hard", "choice",
      "A 10 ft ladder reaches 8 ft up a wall. Which set-up finds the angle θ between the ladder and the ground?",
      "θ = sin⁻¹(8/10)",
      "The height 8 is opposite θ and the ladder 10 is the hypotenuse, so θ = sin⁻¹(8/10).",
      ["θ = sin⁻¹(8/10)", "θ = cos⁻¹(8/10)", "θ = tan⁻¹(8/10)", "θ = sin⁻¹(10/8)"]),
    q("T-36", loc(11), "hard", "math",
      "In a right triangle, cos θ = 5/13 and the hypotenuse is 26. How long is the side opposite θ?", "24",
      "Step 1: adjacent = 26 · 5/13 = 10. Step 2: 10² + b² = 26², so b² = 676 − 100 = 576 and b = 24.", value=sqrt(26 ** 2 - (26 * 5 / 13) ** 2)),

    # ---------------- Backups for Strawberry Donut, Pink Drink and Castle Tower ----------------
    q("T-B01", "backup-living", "fundamental", "math", "Find sin 60°.", "√3/2",
      "Opposite 60° is the long leg √3 and the hypotenuse is 2, so sin 60° = √3/2.", value=sin(d(60))),
    q("T-B02", "backup-living", "fundamental", "math", "Find cos 45°.", "√2/2",
      "cos 45° = 1/√2 = √2/2 after rationalizing.", value=cos(d(45))),
    q("T-B03", "backup-living", "fundamental", "math",
      "Find sin θ.", "3/5",
      "sin θ = opposite/hypotenuse = 9/15 = 3/5.", value=9 / 15, figure=tri(12, 9, "bl", "h", labels={"h": "12", "v": "9", "hyp": "15"})),
    q("T-B04", "backup-living", "medium", "math", "A right triangle has a 45° angle and legs of 5. How long is the hypotenuse?", "5√2",
      "In a 45-45-90 triangle the hypotenuse is √2 times a leg: 5√2.", value=5 / cos(d(45))),
    q("T-B05", "backup-living", "medium", "math", "A right triangle has legs 1 and 1. How long is the hypotenuse?", "√2",
      "1² + 1² = 2, so the hypotenuse is √2. That's the 45-45-90 triangle.", value=sqrt(2)),
    q("T-B06", "backup-living", "medium", "choice",
      "Which set-up finds angle A?", "A = cos⁻¹(12/13)",
      "Adjacent and hypotenuse go with cosine (CAH), so A = cos⁻¹(12/13).",
      ["A = cos⁻¹(12/13)", "A = sin⁻¹(12/13)", "A = tan⁻¹(12/13)", "A = cos⁻¹(13/12)"], figure=tri(12, 5, "bl", "h", angle_label="A", labels={"h": "12", "hyp": "13"})),
    q("T-B07", "backup-living", "hard", "math", "In a 30-60-90 triangle, the long leg is 9. How long is the short leg?", "3√3",
      "Short leg = long leg/√3 = 9/√3 = 9√3/3 = 3√3.", value=9 / tan(d(60))),
    q("T-B08", "backup-living", "hard", "choice",
      "From the top of a 40 m lighthouse, a boat is seen at a 20° angle of depression. Which equation finds the boat's distance from the lighthouse (d)?",
      "tan 20° = 40/d",
      "The angle at the boat is also 20°. The height 40 is opposite it and d is adjacent: tan 20° = 40/d.",
      ["tan 20° = 40/d", "tan 20° = d/40", "sin 20° = 40/d", "cos 20° = d/40"]),
    q("T-B09", "backup-living", "hard", "math", "Solve for x: x · sec 60° = 10", "5",
      "sec 60° = 1/cos 60° = 2. Then 2x = 10, so x = 5.", value=10 * cos(d(60))),

    # ---------------- Backups for Triangle Gem ----------------
    q("T-B10", "backup-treasure", "fundamental", "math",
      "Find tan θ.", "5/12",
      "TOA: tan θ = opposite/adjacent = 5/12.", value=5 / 12, figure=tri(5, 12, "br", "v", labels={"h": "5", "v": "12", "hyp": "13"})),
    q("T-B11", "backup-treasure", "fundamental", "choice", "In SOHCAHTOA, what does CAH mean?", "cos = adjacent/hypotenuse",
      "C-A-H: Cosine is Adjacent over Hypotenuse.",
      ["cos = adjacent/hypotenuse", "cos = opposite/hypotenuse", "cos = adjacent/opposite", "cos = hypotenuse/adjacent"]),
    q("T-B12", "backup-treasure", "fundamental", "math",
      "Find cot θ.", "4/3",
      "cot is the reciprocal of tan. tan θ = 3/4, so cot θ = adjacent/opposite = 4/3.", value=4 / 3, figure=tri(3, 4, "bl", "v", labels={"h": "3", "v": "4", "hyp": "5"})),
    q("T-B13", "backup-treasure", "medium", "math",
      "tan θ = 3/4. Find x.", "6",
      "x is opposite θ and 8 is next to it, so tan θ = x/8 = 3/4 and x = 8 · 3/4 = 6.", value=8 * 3 / 4, figure=tri(4, 3, "bl", "h", labels={"h": "8", "v": "x"})),
    q("T-B14", "backup-treasure", "medium", "math", "Find csc 45°.", "√2",
      "csc 45° = hypotenuse/opposite = √2/1 = √2.", value=1 / sin(d(45))),
    q("T-B15", "backup-treasure", "medium", "math", "A right triangle has legs 1 and √3. How long is the hypotenuse?", "2",
      "1² + (√3)² = 1 + 3 = 4, so the hypotenuse is 2. That's the 30-60-90 triangle.", value=sqrt(1 + 3)),
    q("T-B16", "backup-treasure", "hard", "math", "In a 45-45-90 triangle, each leg is √6. How long is the hypotenuse?", "2√3",
      "Hypotenuse = leg · √2 = √6 · √2 = √12 = 2√3.", value=sqrt(6) / cos(d(45))),
    q("T-B17", "backup-treasure", "hard", "choice",
      "A hiker walks 500 m up a straight trail that rises at a 12° angle. Which equation finds how much height she gains (h)?",
      "sin 12° = h/500",
      "The trail is the hypotenuse and the height gained is opposite the 12° angle: sin 12° = h/500.",
      ["sin 12° = h/500", "cos 12° = h/500", "tan 12° = h/500", "sin 12° = 500/h"]),
    q("T-B18", "backup-treasure", "hard", "math",
      "In a right triangle, tan θ = 8/15 and the hypotenuse is 34. How long is the side adjacent to θ?", "30",
      "Step 1: the sides are 8k, 15k and 17k (8² + 15² = 17²). Step 2: 17k = 34, so k = 2 and the adjacent side is 15 · 2 = 30.", value=34 * 15 / 17),
]
