#!/usr/bin/env python3
"""Checks the Unit Circle World question bank and writes shared/questions/unit-circle.json.

Run from the repository root:  python3 tools/questions/export_unit_circle.py   (needs: pip install sympy)
Refuses to write the file if any answer is wrong, a wrong choice is also correct,
or a question uses its own location's angle.
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import re
from sympy import sympify, simplify, pi, zoo, Mod, nsimplify
from unit_circle_bank import Q, LOCS

def parse(s):
    s = s.strip().replace("−", "-")
    if s == "undefined": return zoo
    if s.startswith("{"):
        return {parse(p) for p in s.strip("{}").split(",")}
    if s in ("I", "II", "III", "IV"): return s
    is_deg = s.endswith("°")
    s = s.rstrip("°")
    s = re.sub(r"√(\d+)", r"sqrt(\1)", s)
    s = re.sub(r"(\d)(sqrt|π)", r"\1*\2", s)
    s = s.replace("π", "pi")
    v = sympify(s)
    return ("deg", v) if is_deg else v

def same(a, b):
    if isinstance(a, set) or isinstance(b, set):
        if isinstance(a, tuple): a = {a[1] * pi / 180}
        if not isinstance(a, set): a = {a}
        if isinstance(b, set) and any(isinstance(e, tuple) for e in b): b = {e[1]*pi/180 if isinstance(e, tuple) else e for e in b}
        if not isinstance(b, set): b = {b}
        return len(a) == len(b) and all(any(simplify(p - q) == 0 for q in b) for p in a)
    if isinstance(a, tuple): a = a[1]
    if isinstance(b, tuple): b = b[1]
    if a == zoo or b == zoo: return a == b
    if isinstance(a, str) or isinstance(b, str): return a == b
    return simplify(a - b) == 0

def quadrant(theta):
    t = Mod(theta, 2*pi)
    for name, lo, hi in (("I",0,pi/2),("II",pi/2,pi),("III",pi,3*pi/2),("IV",3*pi/2,2*pi)):
        if lo < t < hi: return name

def coterminal(a, b):
    return simplify(Mod(a - b, 2*pi)) == 0

living_angles = [a for (t, a) in LOCS.values() if t != "Treasure"]
treasure_angles = [a for (t, a) in LOCS.values() if t == "Treasure"]
problems = 0
for q in Q:
    ans = parse(q["answer"])
    check = q["check"]
    if isinstance(check, str) and q["text"].startswith("In which quadrant"):
        check = quadrant(q["angles"][0]); assert check == q["check"], (q["id"], check)
    if not same(ans, check):
        print("WRONG ANSWER", q["id"], q["answer"], check); problems += 1
    if q["kind"] == "choice":
        ch = q["choices"]
        if len(ch) != 4 or len(set(ch)) != 4: print("CHOICES", q["id"]); problems += 1
        if ch[0] != q["answer"]: print("FIRST CHOICE NOT ANSWER", q["id"]); problems += 1
        for c in ch[1:]:
            if same(parse(c), check): print("DISTRACTOR ALSO CORRECT", q["id"], c); problems += 1
    if q["kind"] == "math" and (q["answer"] == "undefined" or q["answer"].startswith("{")):
        print("TYPED BUT SHOULD BE CHOICE", q["id"]); problems += 1
    if q["slot"] in LOCS:
        own = LOCS[q["slot"]][1]
        bad = [a for a in q["angles"] if coterminal(a, own)]
    else:
        pool = living_angles if q["slot"] == "backup-living" else treasure_angles
        bad = [a for a in q["angles"] if any(coterminal(a, o) for o in pool)]
    if bad: print("USES OWN ANGLE", q["id"], bad); problems += 1


if problems:
    sys.exit(f"{problems} problem(s): question file not written")

# Same order and IDs as the review spreadsheet: main questions by location, then backups.
order = ["loc-30","loc-45","loc-60","loc-120","loc-135","loc-150","loc-210","loc-225","loc-240","loc-300","loc-315","loc-330","backup-living","backup-treasure"]
lv = {"Fundamental": 0, "Medium": 1, "Hard": 2}
qs = sorted(Q, key=lambda q: (order.index(q["slot"]), lv[q["level"]]))
out, mi, bi = [], 0, 0
for q in qs:
    if q["slot"].startswith("backup"):
        bi += 1; qid = f"UC-B{bi:02d}"
        avoid = [lid for lid, (t, a) in LOCS.items() if any(coterminal(x, a) for x in q["angles"])]
    else:
        mi += 1; qid = f"UC-{mi:02d}"
        avoid = []
    item = {"id": qid, "slot": q["slot"], "level": q["level"].lower(), "kind": q["kind"], "text": q["text"]}
    if q["kind"] == "choice":
        item["choices"] = q["choices"]  # the first is correct; the server shuffles
    item["answer"] = q["answer"]
    item["explanation"] = q["explanation"]
    if avoid:
        item["avoidAt"] = avoid
    out.append(item)
data = {"themeId": "unit-circle", "questions": out}
path = os.path.join(ROOT, "shared/questions/unit-circle.json")
with open(path, "w") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write("\n")
print(f"{len(out)} questions checked and written to {os.path.relpath(path, ROOT)}")
