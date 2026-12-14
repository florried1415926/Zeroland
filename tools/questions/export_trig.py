"""Writes shared/questions/right-angle.json from trig_bank.py (approved by the teacher on 2026-12-13).
Every typed answer is checked against its true value by server/src/rightangle.test.ts."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trig_bank import BANK
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
out = []
for q in BANK:
    d = {"id": q["id"], "slot": q["slot"], "level": q["level"], "kind": q["kind"], "text": q["text"]}
    if q.get("figure"): d["figure"] = q["figure"]
    if q["kind"] == "choice": d["choices"] = q["choices"]
    d["answer"] = q["answer"]; d["explanation"] = q["explanation"]
    if q["kind"] == "math": d["value"] = q["value"]   # the true value, worked out independently (for the test)
    out.append(d)
with open(os.path.join(ROOT, "shared/questions/right-angle.json"), "w") as f:
    json.dump({"themeId": "right-angle", "questions": out}, f, indent=1, ensure_ascii=False)
    f.write("\n")
print(f"wrote {len(out)} questions, {sum('figure' in q for q in out)} with a drawing")
