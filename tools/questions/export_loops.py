"""Writes shared/questions/oops-loops.json from loops_bank.py (approved by the teacher on 2026-12-12).
Run check_loops.py first: it runs every snippet in Java."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from loops_bank import BANK
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
out = []
for q in BANK:
    d = {"id": q["id"], "slot": q["slot"], "level": q["level"], "kind": q["kind"], "text": q["text"]}
    if q["code"]: d["code"] = q["code"]
    if q["kind"] == "choice": d["choices"] = q["choices"]
    d["answer"] = q["answer"]; d["explanation"] = q["explanation"]
    out.append(d)
with open(os.path.join(ROOT, "shared/questions/oops-loops.json"), "w") as f:
    json.dump({"themeId": "oops-loops", "questions": out}, f, indent=2, ensure_ascii=False)
    f.write("\n")
print(f"wrote {len(out)} questions")
