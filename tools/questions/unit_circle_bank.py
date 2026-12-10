"""Unit Circle World question bank (approved Dec 10, 2026), with automatic answer checks.

Each question: id, slot (location id or backup pool), level, kind ('choice' | 'math'),
text, choices (choice only, correct first; the game shuffles), answer, explanation,
check (sympy value or set the answer must equal), angles (angles the question or its
answer uses, for the "never ask about your own location's angle" rule).
"""
from sympy import pi, sin, cos, tan, sec, csc, cot, sqrt, Rational as R, S, Interval, solveset, Symbol, Eq, zoo, nan, oo

x = Symbol("x", real=True)
I02pi = Interval.Ropen(0, 2 * pi)
UND = "undefined"

def sol(eq):
    return set(solveset(eq, x, I02pi))

def deg(d):
    return d * pi / 180

LOCS = {  # location id: (type, angle)
    "loc-30": ("Food", pi / 6), "loc-45": ("Water", pi / 4), "loc-60": ("Treasure", pi / 3),
    "loc-120": ("Shelter", 2 * pi / 3), "loc-135": ("Food", 3 * pi / 4), "loc-150": ("Water", 5 * pi / 6),
    "loc-210": ("Treasure", 7 * pi / 6), "loc-225": ("Shelter", 5 * pi / 4), "loc-240": ("Food", 4 * pi / 3),
    "loc-300": ("Water", 5 * pi / 3), "loc-315": ("Treasure", 7 * pi / 4), "loc-330": ("Shelter", 11 * pi / 6),
}

Q = []
def q(id, slot, level, kind, text, answer, explanation, check, angles, choices=None):
    Q.append(dict(id=id, slot=slot, level=level, kind=kind, text=text, choices=choices, answer=answer,
                  explanation=explanation, check=check, angles=angles))

F, M, H = "Fundamental", "Medium", "Hard"

# ---------------- Living locations: main questions ----------------
# Fundamental: multiple choice
q("UC-01", "loc-30", F, "choice", "Convert 45° to radians.", "π/4",
  "Multiply by π/180: 45 · π/180 = π/4.", deg(45), [deg(45)], ["π/4", "π/3", "π/6", "π/2"])
q("UC-02", "loc-45", F, "choice", "What is sin(π/6)?", "1/2",
  "On the unit circle, π/6 is the point (√3/2, 1/2); sine is the y-coordinate.", sin(pi / 6), [pi / 6], ["1/2", "√3/2", "√2/2", "1"])
q("UC-03", "loc-135", F, "choice", "Convert 2π/3 to degrees.", "120°",
  "Multiply by 180/π: (2π/3) · 180/π = 120°.", 120, [2 * pi / 3], ["120°", "150°", "135°", "240°"])
q("UC-04", "loc-150", F, "choice", "In which quadrant does 225° lie?", "III",
  "225° is between 180° and 270°, so it is in Quadrant III.", "III", [deg(225)], ["III", "II", "IV", "I"])
q("UC-05", "loc-240", F, "choice", "What is cos(π/3)?", "1/2",
  "On the unit circle, π/3 is the point (1/2, √3/2); cosine is the x-coordinate.", cos(pi / 3), [pi / 3], ["1/2", "√3/2", "√2/2", "0"])
q("UC-06", "loc-300", F, "choice", "What is tan(π/4)?", "1",
  "tan = sin/cos = (√2/2)/(√2/2) = 1.", tan(pi / 4), [pi / 4], ["1", "√3", "√3/3", "0"])
q("UC-07", "loc-120", F, "choice", "Convert 300° to radians.", "5π/3",
  "300 · π/180 = 5π/3.", deg(300), [deg(300)], ["5π/3", "4π/3", "7π/4", "11π/6"])
q("UC-08", "loc-225", F, "choice", "In which quadrant does 5π/6 lie?", "II",
  "5π/6 is between π/2 and π, so it is in Quadrant II.", "II", [5 * pi / 6], ["II", "I", "III", "IV"])
q("UC-09", "loc-330", F, "choice", "What is cos(π/6)?", "√3/2",
  "On the unit circle, π/6 is the point (√3/2, 1/2); cosine is the x-coordinate.", cos(pi / 6), [pi / 6], ["√3/2", "1/2", "√2/2", "√3"])

# Medium: about half multiple choice, half typed
q("UC-10", "loc-30", M, "math", "Find cos(3π/4). Give an exact answer.", "−√2/2",
  "3π/4 is in Quadrant II with reference angle π/4, and cosine is negative there: −√2/2.", cos(3 * pi / 4), [3 * pi / 4])
q("UC-11", "loc-45", M, "choice", "Which angle is coterminal with −π/3?", "5π/3",
  "Add 2π: −π/3 + 2π = 5π/3.", 5 * pi / 3, [-pi / 3], ["5π/3", "2π/3", "4π/3", "π/3"])
q("UC-12", "loc-135", M, "math", "Find sec(π/3).", "2",
  "sec = 1/cos, and cos(π/3) = 1/2, so sec(π/3) = 2.", sec(pi / 3), [pi / 3])
q("UC-13", "loc-150", M, "choice", "What is the reference angle of 7π/4?", "π/4",
  "7π/4 is in Quadrant IV; its distance to 2π is 2π − 7π/4 = π/4.", pi / 4, [7 * pi / 4], ["π/4", "3π/4", "π/3", "π/6"])
q("UC-14", "loc-240", M, "math", "Find tan(5π/6). Give an exact answer.", "−√3/3",
  "5π/6 is in Quadrant II with reference angle π/6. tan(π/6) = √3/3, and tangent is negative in Quadrant II.", tan(5 * pi / 6), [5 * pi / 6])
q("UC-15", "loc-300", M, "choice", "What is csc(π/6)?", "2",
  "csc = 1/sin, and sin(π/6) = 1/2, so csc(π/6) = 2.", csc(pi / 6), [pi / 6], ["2", "1/2", "2√3/3", "√2"])
q("UC-16", "loc-120", M, "math", "Find sin(π/4). Give an exact answer.", "√2/2",
  "π/4 is in Quadrant I. On the unit circle it is the point (√2/2, √2/2), and sine is the y-coordinate: √2/2.", sin(pi / 4), [pi / 4])
q("UC-17", "loc-225", M, "choice", "What is cot(−π/4)?", "−1",
  "−π/4 is in Quadrant IV, where cos > 0 and sin < 0, so cot = cos/sin = −1.", cot(-pi / 4), [-pi / 4], ["−1", "1", "0", UND])
q("UC-18", "loc-330", M, "choice", "Convert −210° to radians.", "−7π/6",
  "−210 · π/180 = −7π/6.", deg(-210), [deg(-210)], ["−7π/6", "−5π/6", "−7π/4", "−2π/3"])

# Hard: mostly typed; two-solution equations and "undefined" are multiple choice
q("UC-19", "loc-30", H, "math", "Find sec(−7π/6). Give an exact answer.", "−2√3/3",
  "−7π/6 + 2π = 5π/6, and cos(5π/6) = −√3/2. So sec = −2/√3 = −2√3/3.", sec(-7 * pi / 6), [-7 * pi / 6])
q("UC-20", "loc-45", H, "math", "Find csc(−3π/4). Give an exact answer.", "−√2",
  "−3π/4 + 2π = 5π/4, and sin(5π/4) = −√2/2. So csc = −2/√2 = −√2.", csc(-3 * pi / 4), [-3 * pi / 4])
q("UC-21", "loc-135", H, "choice", "Solve cos x = −1/2 for 0 ≤ x < 2π.", "{2π/3, 4π/3}",
  "Cosine is −1/2 in Quadrants II and III with reference angle π/3: π − π/3 = 2π/3 and π + π/3 = 4π/3.",
  sol(Eq(cos(x), -R(1, 2))), [2 * pi / 3, 4 * pi / 3], ["{2π/3, 4π/3}", "{π/3, 5π/3}", "{2π/3, 5π/3}", "{5π/6, 7π/6}"])
q("UC-22", "loc-150", H, "math", "Find cot(570°). Give an exact answer.", "√3",
  "570° − 360° = 210°, in Quadrant III with reference angle 30°. cot(30°) = √3, and cotangent is positive in Quadrant III.", cot(deg(570)), [deg(570)])
q("UC-23", "loc-240", H, "math", "Find cos(−11π/3). Give an exact answer.", "1/2",
  "Add 4π: −11π/3 + 4π = π/3, and cos(π/3) = 1/2.", cos(-11 * pi / 3), [-11 * pi / 3])
q("UC-24", "loc-300", H, "choice", "Solve tan x = −1 for 0 ≤ x < 2π.", "{3π/4, 7π/4}",
  "Tangent is −1 in Quadrants II and IV with reference angle π/4: 3π/4 and 7π/4.",
  sol(Eq(tan(x), -1)), [3 * pi / 4, 7 * pi / 4], ["{3π/4, 7π/4}", "{π/4, 5π/4}", "{3π/4, 5π/4}", "{5π/4, 7π/4}"])
q("UC-25", "loc-120", H, "choice", "What is sec(−450°)?", UND,
  "−450° + 720° = 270°, and cos(270°) = 0. sec = 1/cos, so it is undefined.", zoo, [deg(-450)], [UND, "0", "1", "−1"])
q("UC-26", "loc-225", H, "math", "Solve sin x = −1 for 0 ≤ x < 2π.", "3π/2",
  "Sine is −1 only at the bottom of the unit circle, (0, −1), which is 3π/2.", sol(Eq(sin(x), -1)), [3 * pi / 2])
q("UC-27", "loc-330", H, "math", "Find tan(−405°). Give an exact answer.", "−1",
  "−405° + 720° = 315°, in Quadrant IV with reference angle 45°. tan(45°) = 1, and tangent is negative in Quadrant IV.", tan(deg(-405)), [deg(-405)])

# ---------------- Treasure locations: main questions (harder) ----------------
q("UC-28", "loc-60", F, "choice", "Convert −135° to radians.", "−3π/4",
  "−135 · π/180 = −3π/4.", deg(-135), [deg(-135)], ["−3π/4", "−5π/4", "−2π/3", "−3π/2"])
q("UC-29", "loc-210", F, "choice", "In which quadrant does −5π/3 lie?", "I",
  "−5π/3 + 2π = π/3, which is in Quadrant I.", "I", [-5 * pi / 3], ["I", "II", "III", "IV"])
q("UC-30", "loc-315", F, "choice", "What is sec(π/4)?", "√2",
  "sec = 1/cos, and cos(π/4) = √2/2, so sec(π/4) = 2/√2 = √2.", sec(pi / 4), [pi / 4], ["√2", "√2/2", "2", "2√3/3"])
q("UC-31", "loc-60", M, "math", "Find csc(−5π/6). Give an exact answer.", "−2",
  "−5π/6 + 2π = 7π/6, and sin(7π/6) = −1/2. So csc = −2.", csc(-5 * pi / 6), [-5 * pi / 6])
q("UC-32", "loc-210", M, "choice", "Which angle between 0 and 2π is coterminal with 17π/4?", "π/4",
  "Subtract 2π twice: 17π/4 − 4π = π/4.", pi / 4, [17 * pi / 4], ["π/4", "3π/4", "5π/4", "7π/4"])
q("UC-33", "loc-315", M, "math", "Find cot(−240°). Give an exact answer.", "−√3/3",
  "−240° + 360° = 120°, in Quadrant II with reference angle 60°. cot(60°) = √3/3, and cotangent is negative in Quadrant II.", cot(deg(-240)), [deg(-240)])
q("UC-34", "loc-60", H, "choice", "Solve 2 sin x + 1 = 0 for 0 ≤ x < 2π.", "{7π/6, 11π/6}",
  "Step 1: sin x = −1/2. Step 2: sine is negative in Quadrants III and IV with reference angle π/6: 7π/6 and 11π/6.",
  sol(Eq(2 * sin(x) + 1, 0)), [7 * pi / 6, 11 * pi / 6], ["{7π/6, 11π/6}", "{5π/6, 7π/6}", "{π/6, 5π/6}", "{4π/3, 5π/3}"])
q("UC-35", "loc-210", H, "choice", "Solve tan²x = 3 for 0 ≤ x < 2π.", "{π/3, 2π/3, 4π/3, 5π/3}",
  "Step 1: tan x = √3 or tan x = −√3. Step 2: reference angle π/3 in all four quadrants: π/3, 2π/3, 4π/3, 5π/3.",
  sol(Eq(tan(x) ** 2, 3)), [pi / 3, 2 * pi / 3, 4 * pi / 3, 5 * pi / 3],
  ["{π/3, 2π/3, 4π/3, 5π/3}", "{π/3, 4π/3}", "{π/3, 2π/3}", "{π/3, 5π/3}"])
q("UC-36", "loc-315", H, "math", "Solve 2 sin x + 2 = 0 for 0° ≤ x < 360°. Give your answer in degrees.", "270°",
  "Step 1: sin x = −1. Step 2: sine is −1 only at 270°.", {deg(270)}, [deg(270)])

# ---------------- Backups: living locations ----------------
# (use only angles on the axes or at treasure locations, so they never show a living location's own angle)
q("UC-B01", "backup-living", F, "choice", "Convert 60° to radians.", "π/3",
  "60 · π/180 = π/3.", deg(60), [deg(60)], ["π/3", "π/6", "π/4", "2π/3"])
q("UC-B02", "backup-living", F, "choice", "In which quadrant does 7π/4 lie?", "IV",
  "7π/4 is between 3π/2 and 2π, so it is in Quadrant IV.", "IV", [7 * pi / 4], ["IV", "III", "II", "I"])
q("UC-B03", "backup-living", F, "choice", "What is sin(π/2)?", "1",
  "π/2 is the top of the unit circle, (0, 1); sine is the y-coordinate.", sin(pi / 2), [pi / 2], ["1", "0", "−1", UND])
q("UC-B04", "backup-living", M, "math", "Find cos(7π/6). Give an exact answer.", "−√3/2",
  "7π/6 is in Quadrant III with reference angle π/6, and cosine is negative there: −√3/2.", cos(7 * pi / 6), [7 * pi / 6])
q("UC-B05", "backup-living", M, "choice", "Which angle is coterminal with −π/4?", "7π/4",
  "Add 2π: −π/4 + 2π = 7π/4.", 7 * pi / 4, [-pi / 4], ["7π/4", "3π/4", "5π/4", "π/4"])
q("UC-B06", "backup-living", M, "math", "Find csc(π/3). Give an exact answer.", "2√3/3",
  "csc = 1/sin, and sin(π/3) = √3/2, so csc = 2/√3 = 2√3/3.", csc(pi / 3), [pi / 3])
q("UC-B07", "backup-living", H, "math", "Find sec(−5π/3). Give an exact answer.", "2",
  "−5π/3 + 2π = π/3, and cos(π/3) = 1/2, so sec = 2.", sec(-5 * pi / 3), [-5 * pi / 3])
q("UC-B08", "backup-living", H, "choice", "Solve cos x = 0 for 0 ≤ x < 2π.", "{π/2, 3π/2}",
  "Cosine is the x-coordinate; it is 0 at the top and bottom of the circle: π/2 and 3π/2.",
  sol(Eq(cos(x), 0)), [pi / 2, 3 * pi / 2], ["{π/2, 3π/2}", "{0, π}", "{π/2}", "{π, 3π/2}"])
q("UC-B09", "backup-living", H, "choice", "What is cot(3π)?", UND,
  "3π − 2π = π, and sin(π) = 0. cot = cos/sin, so it is undefined.", zoo, [3 * pi], [UND, "0", "−1", "1"])

# ---------------- Backups: treasure locations (harder) ----------------
# (use only angles on the axes or at living locations, so they never show a treasure location's own angle)
q("UC-B10", "backup-treasure", F, "choice", "Convert 510° to radians.", "17π/6",
  "510 · π/180 = 17π/6.", deg(510), [deg(510)], ["17π/6", "13π/6", "19π/6", "7π/2"])
q("UC-B11", "backup-treasure", F, "choice", "In which quadrant does −2π/3 lie?", "III",
  "−2π/3 + 2π = 4π/3, which is in Quadrant III.", "III", [-2 * pi / 3], ["III", "II", "IV", "I"])
q("UC-B12", "backup-treasure", F, "choice", "What is cot(π/6)?", "√3",
  "cot = cos/sin = (√3/2)/(1/2) = √3.", cot(pi / 6), [pi / 6], ["√3", "√3/3", "1", "2"])
q("UC-B13", "backup-treasure", M, "math", "Find sec(5π/4). Give an exact answer.", "−√2",
  "5π/4 is in Quadrant III, where cos(5π/4) = −√2/2. So sec = −2/√2 = −√2.", sec(5 * pi / 4), [5 * pi / 4])
q("UC-B14", "backup-treasure", M, "choice", "What is the reference angle of −11π/6?", "π/6",
  "−11π/6 + 2π = π/6, which is already in Quadrant I, so the reference angle is π/6.", pi / 6, [-11 * pi / 6],
  ["π/6", "π/3", "5π/6", "11π/6"])
q("UC-B15", "backup-treasure", M, "math", "Find tan(−4π/3). Give an exact answer.", "−√3",
  "−4π/3 + 2π = 2π/3, in Quadrant II with reference angle π/3. tan(π/3) = √3, and tangent is negative in Quadrant II.", tan(-4 * pi / 3), [-4 * pi / 3])
q("UC-B16", "backup-treasure", H, "choice", "Solve √3 tan x + 1 = 0 for 0 ≤ x < 2π.", "{5π/6, 11π/6}",
  "Step 1: tan x = −1/√3 = −√3/3. Step 2: tangent is negative in Quadrants II and IV with reference angle π/6: 5π/6 and 11π/6.",
  sol(Eq(sqrt(3) * tan(x) + 1, 0)), [5 * pi / 6, 11 * pi / 6], ["{5π/6, 11π/6}", "{π/6, 5π/6}", "{2π/3, 5π/3}", "{5π/6, 5π/3}"])
q("UC-B17", "backup-treasure", H, "choice", "Solve 2 sin²x = 2 for 0 ≤ x < 2π.", "{π/2, 3π/2}",
  "Step 1: sin²x = 1, so sin x = 1 or sin x = −1. Step 2: that happens at π/2 and 3π/2.",
  sol(Eq(2 * sin(x) ** 2, 2)), [pi / 2, 3 * pi / 2], ["{π/2, 3π/2}", "{π/2}", "{0, π}", "{0, π/2, π, 3π/2}"])
q("UC-B18", "backup-treasure", H, "math", "Solve 2 cos x + 2 = 0 for 0° ≤ x < 360°. Give your answer in degrees.", "180°",
  "Step 1: cos x = −1. Step 2: cosine is −1 only at 180°.", {deg(180)}, [deg(180)])
