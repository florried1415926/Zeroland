"""Runs every code snippet in the "Oops! Infinite Loops!" bank through real Java and checks the answers.
Run: python3 tools/questions/check_loops.py   (needs java on the path)"""
import re, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from loops_bank import BANK

TMP = Path(tempfile.mkdtemp())
norm = lambda s: re.sub(r"\s+", " ", s.replace("−", "-")).strip().lower()


def run(code: str, seconds: float = 4.0):
    """Returns (output, finished). finished=False means it was still running (an infinite loop)."""
    src = TMP / "Q.java"
    src.write_text("public class Q { public static void main(String[] args) {\n" + code + "\n} }\n")
    try:
        p = subprocess.run(["java", str(src)], capture_output=True, text=True, timeout=seconds)
        if p.returncode != 0:
            raise SystemExit(f"Java error:\n{code}\n{p.stderr}")
        return p.stdout, True
    except subprocess.TimeoutExpired as e:
        out = e.stdout.decode() if isinstance(e.stdout, bytes) else (e.stdout or "")
        return out, False


problems = []
def expect(cond, qid, msg):
    if not cond:
        problems.append(f"{qid}: {msg}")

for q in BANK:
    qid, code, ans = q["id"], q["code"], q["answer"]
    if qid == "L-06":
        out, done = run(code)
        expect(done and out == "", qid, f"should print nothing, got {out!r}")
    elif qid == "L-07":
        want, _ = run(code)
        for k, header in enumerate(q["choices"]):
            out, _ = run(header + " { System.out.print(i + \" \"); }")
            expect((out == want) == (k == 0), qid, f"choice {k}: {out!r}")
    elif qid in ("L-04", "L-B02"):
        continue  # concept questions: no code to run
    elif qid == "L-10":
        out, done = run(code, 2)
        expect(not done and set(out) == {"0"} and len(out) > 100, qid, "should print 0 forever")
    elif qid == "L-16":
        for k, header in enumerate(q["choices"]):
            out, _ = run(header + " { " + code + " }")
            expect((norm(out) == "1 2 3 4 5") == (k == 0), qid, f"choice {k}: {out!r}")
    elif qid == "L-26":
        out, done = run(code.replace(f'System.out.print(i);', 'System.out.print(i); i++;'))
        expect(done and out == "0123456789", qid, f"fix gives {out!r}")
        for wrong in [code.replace("i < 10", "i <= 10"), code.replace("int i = 0", "int i = 1")]:
            _, d = run(wrong, 2)
            expect(not d, qid, "a wrong fix should still loop forever")
    elif qid == "L-31":
        for k, c in enumerate(q["choices"]):
            _, done = run(c, 2)
            expect(done == (k != 0), qid, f"choice {k} finished={done}")
    elif qid == "L-B08":
        changes = [code.replace("i != 10", "i < 10"), code.replace("int i = 1", "int i = 3"), code.replace("i += 2", "i += 4"), code.replace("i != 10", "i != 12")]
        for k, c in enumerate(changes):
            _, done = run(c, 2)
            expect(done == (k == 0), qid, f"change {k} finished={done}")
    elif q["text"].startswith("How many"):
        out, done = run(code)
        expect(done and str(len(out)) == ans, qid, f"printed {len(out)} characters, answer {ans}")
    else:
        out, done = run(code)
        expect(done and norm(out) == norm(ans), qid, f"Java printed {out!r}, answer {ans!r}")
    if q["kind"] == "choice":
        expect(len(set(norm(c) for c in q["choices"])) == 4, qid, "choices must differ")

# Structure: one question per location and level; 3 backups per level and pool
levels = ["fundamental", "medium", "hard"]
for i in range(12):
    for lv in levels:
        n = sum(1 for q in BANK if q["slot"] == f"loc-{i}" and q["level"] == lv)
        expect(n == 1, f"loc-{i}", f"{lv}: {n} questions")
for pool in ("backup-living", "backup-treasure"):
    for lv in levels:
        n = sum(1 for q in BANK if q["slot"] == pool and q["level"] == lv)
        expect(n == 3, pool, f"{lv}: {n} backups")
typed = sum(1 for q in BANK if q["kind"] == "text")
print(f"{len(BANK)} questions · {typed} typed ({typed * 100 // len(BANK)}%) · {len(BANK) - typed} multiple choice")
print("\n".join(problems) if problems else "All answers match what Java prints.")
sys.exit(1 if problems else 0)
