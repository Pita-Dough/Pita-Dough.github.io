#!/usr/bin/env python3
# =====================================================================
#  post_announcements.py  --  put one class day's approved announcements
#                             on a course page.
#
#  Run from inside the peterdoe-quarto folder:
#      python3 _schedule/post_announcements.py 212 2027-01-13
#  (or give the .txt path instead of the date). Other uses:
#      python3 _schedule/post_announcements.py 212 --list
#      python3 _schedule/post_announcements.py 212 --remove 2027-01-13
#
#  What it does:
#    1. Finds ECON<course>_<date>_announcements.txt in
#       Cave/ECON <course>/Posted Class Notes/<any term>/ (the file the
#       class-audio-notes workflow writes).
#    2. REFUSES while the file still holds its "VERIFY BEFORE POSTING"
#       block: resolve the items, delete the block, then run again.
#    3. Privacy hold: refuses if a roster name (whole word) or a
#       student-reference pattern appears. It prints line numbers only,
#       never the name. If a hit is an ordinary word (a month, "Will"),
#       check it and rerun with --reviewed.
#    4. Turns CAPITALIZED headings and "- " items into one entry and
#       writes it into econ<course>/announcements.yml (replacing any
#       entry with the same date). The page shows the newest 3 class
#       days open and folds the rest.
#
#  announcements.yml is JSON (which is valid YAML), so this script needs
#  only the standard library. Edit it by hand if you like; keep it JSON.
#  Standard library only. Never run in CI.
# =====================================================================
import argparse, datetime as dt, glob, json, os, re, sys

CAVE = os.path.expanduser(os.environ.get("CAVE_DIR", "~/Mountain/Cave"))
SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEADER = ("# ECON {c} announcements, newest first. WRITTEN by _schedule/post_announcements.py from the\n"
          "# approved announcements .txt in Cave. JSON (valid YAML): keep it JSON if you edit by hand.\n"
          "# Fields: iso (YYYY-MM-DD), day (label shown), groups: [{{heading, items: [text, ...]}}].\n")

def die(msg):
    sys.exit("STOPPED: " + msg)

def yml_path(c):
    return os.path.join(SITE, f"econ{c}", "announcements.yml")

def load(c):
    p = yml_path(c)
    if not os.path.exists(p):
        return []
    body = "\n".join(l for l in open(p, encoding="utf-8").read().splitlines() if not l.lstrip().startswith("#"))
    try:
        return json.loads(body or "[]")
    except json.JSONDecodeError as e:
        die(f"{p} is no longer valid JSON ({e}). Fix it by hand first.")

def save(c, posts):
    posts = sorted(posts, key=lambda p: p["iso"], reverse=True)
    p = yml_path(c)
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(HEADER.format(c=c) + json.dumps(posts, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, p)

def find_txt(c, arg):
    if os.path.exists(os.path.expanduser(arg)):
        return os.path.expanduser(arg)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", arg):
        die(f"'{arg}' is neither a file nor a date (YYYY-MM-DD).")
    hits = glob.glob(os.path.join(CAVE, f"ECON {c}", "Posted Class Notes", "*", f"ECON{c}_{arg}_announcements.txt"))
    if len(hits) != 1:
        die(f"found {len(hits)} files named ECON{c}_{arg}_announcements.txt under Posted Class Notes/.")
    return hits[0]

def roster_tokens(c):
    term = None
    try:
        for line in open(os.path.join(CAVE, "Misc", "Current Terms.txt"), encoding="utf-8"):
            m = re.match(rf"\s*ECON {c}\s*:\s*(.+?)\s*$", line)
            if m:
                term = m.group(1)
    except OSError:
        pass
    if not term:
        return None
    rp = os.path.join(CAVE, f"ECON {c}", "Student Records", term, "Roster", "roster_entries.tex")
    if not os.path.exists(rp):
        return None
    toks = set()
    for m in re.finditer(r"\\\w+\{[^}]*\}\{([^}]*)\}", open(rp, encoding="utf-8").read()):
        for t in re.findall(r"[A-Za-z][A-Za-z'\-]+", m.group(1)):
            if len(t) >= 3:
                toks.add(t.lower())
    return toks

PATTERNS = [(r"\bStudent\s*\d", "student-label"),
            (r"\b(a|one|another) student\b", "student-reference"),
            (r"\bstudents? (said|asked|thought|answered|suggested|argued)\b", "student-reference"),
            (r"\b(two|three|four|several|a few|some)\s+students\b", "count")]

def privacy_hits(lines, toks):
    hits = []
    for n, line in enumerate(lines, 1):
        low = line.lower()
        if toks:
            for w in re.findall(r"[a-z][a-z'\-]+", low):
                if w in toks:
                    hits.append((n, "roster-token")); break
        for pat, kind in PATTERNS:
            if re.search(pat, line, re.I):
                hits.append((n, kind))
    return hits

def parse(lines):
    groups, cur, item = [], None, None
    body = [l.rstrip() for l in lines]
    # Drop the title line ("ECON 212 -- Announcements ...") and rules of dashes.
    while body and not body[0].strip():
        body.pop(0)
    if body and body[0].lstrip().upper().startswith("ECON"):
        body.pop(0)
    for raw in body:
        s = raw.strip()
        if not s or re.fullmatch(r"[-=_*\s]{3,}", s):
            item = None if not s else item
            continue
        bullet = re.match(r"^[-•*]\s+(.*)$", s) or re.match(r"^\d+[.)]\s+(.*)$", s)
        if bullet and not raw.startswith((" ", "\t")) or (bullet and item is None):
            if cur is None:
                cur = {"heading": "", "items": []}; groups.append(cur)
            cur["items"].append(bullet.group(1)); item = cur["items"]
        elif raw.startswith((" ", "\t")) and item is not None:
            item[-1] += " " + s
        elif len(s) <= 70 and not s.endswith((".", "?", "!")):
            cur = {"heading": s, "items": []}; groups.append(cur); item = None
        else:  # a stray sentence with no bullet: keep it as an item
            if cur is None:
                cur = {"heading": "", "items": []}; groups.append(cur)
            cur["items"].append(s); item = cur["items"]
    return [g for g in groups if g["items"]]

def main():
    ap = argparse.ArgumentParser(description="Post a class day's announcements to the course page.")
    ap.add_argument("course", choices=["212", "312", "395"])
    ap.add_argument("source", nargs="?", help="date YYYY-MM-DD or path to the announcements .txt")
    ap.add_argument("--list", action="store_true", help="list posted dates")
    ap.add_argument("--remove", metavar="YYYY-MM-DD", help="take one date's announcements down")
    ap.add_argument("--reviewed", action="store_true", help="post despite roster-token hits you checked by eye")
    a = ap.parse_args()
    c = a.course
    posts = load(c)
    if a.list:
        for p in sorted(posts, key=lambda p: p["iso"], reverse=True):
            print(p["iso"], " ", sum(len(g["items"]) for g in p["groups"]), "items")
        print(f"{len(posts)} class day(s) posted for ECON {c}."); return
    if a.remove:
        kept = [p for p in posts if p["iso"] != a.remove]
        if len(kept) == len(posts):
            die(f"nothing posted for {a.remove}.")
        save(c, kept); print(f"Removed {a.remove} from econ{c}/announcements.yml."); return
    if not a.source:
        die("give a date (YYYY-MM-DD) or the .txt path.")
    path = find_txt(c, a.source)
    m = re.search(r"(\d{4}-\d{2}-\d{2})", os.path.basename(path))
    if not m:
        die("the file name carries no date (expected ECON<course>_<YYYY-MM-DD>_announcements.txt).")
    iso = m.group(1)
    text = open(path, encoding="utf-8").read()
    if re.search(r"VERIFY BEFORE POSTING", text, re.I):
        die("the VERIFY BEFORE POSTING block is still in the file. Resolve it, delete it, run again.")
    lines = text.splitlines()
    toks = roster_tokens(c)
    if toks is None:
        print("Note: no roster found for the current term, so the roster-name check was skipped.")
    hits = privacy_hits(lines, toks)
    real = [h for h in hits if h[1] != "roster-token"]
    if real:
        die("privacy check: " + ", ".join(f"line {n} ({k})" for n, k in real) + ". Fix the .txt and run again.")
    if hits and not a.reviewed:
        die("privacy check: roster-token on " + ", ".join(f"line {n}" for n, _ in hits)
            + ". If each is an ordinary word (a month, a verb), rerun with --reviewed; otherwise fix the .txt.")
    groups = parse(lines)
    if not groups:
        die("found no announcement items in the file.")
    d = dt.date.fromisoformat(iso)
    entry = {"iso": iso, "day": f"{d:%A}, {d:%B} {d.day}", "groups": groups}
    replaced = any(p["iso"] == iso for p in posts)
    save(c, [p for p in posts if p["iso"] != iso] + [entry])
    n = sum(len(g["items"]) for g in groups)
    print(f"{'Replaced' if replaced else 'Posted'} {iso}: {len(groups)} heading(s), {n} item(s) -> econ{c}/announcements.yml")
    print("Preview:  quarto preview      Publish: commit and push as usual.")

if __name__ == "__main__":
    main()
