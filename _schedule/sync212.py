#!/usr/bin/env python3
# =====================================================================
#  sync212.py  --  rebuild econ212/schedule.yml from the ECON 212
#                  Tentative Schedule .tex in Cave.
#
#  Run it from Terminal (no options needed):
#      python3 "_schedule/sync212.py"
#  from inside the peterdoe-quarto folder.  Then preview or push as usual.
#
#  What it does, in plain English:
#    1. Reads every dated row of the .tex table (Mon/Wed/Fri rows, the
#       spring-recess week row, and the two final-exam lines).
#    2. Strips LaTeX formatting and the draft day counters, e.g. "(2/3)".
#    3. Labels each row class / exam / noclass and tags it with its unit
#       (1-4), which the website calendar uses for its colors.
#    4. Keeps any "materials" (file links) you already added in
#       schedule.yml, matched by date, so re-running never loses them.
#    5. Writes econ212/schedule.yml (the file the course page reads).
# =====================================================================

# ------------------------- CONTROL PANEL -----------------------------
# Where the schedule .tex lives (your Cave copy).
TEX_FILE = "~/Mountain/Cave/ECON 212/Syllabus/ECON212_TentativeSchedule.tex"

# The website file this script writes.
YAML_FILE = "econ212/schedule.yml"

# Year of the term (the .tex dates have no year).
YEAR = 2027

# Final-exam rows (the .tex keeps these in macros, so set them here).
#   (ISO date, day label, topic, notes)
FINALS = [
    ("2027-05-05", "Wed May 5", "Final Exam (Sec. 01)", "3:00–5:00 PM; Ch. 17–20 + cumulative"),
    ("2027-05-06", "Thu May 6", "Final Exam (Sec. 02)", "12:30–2:30 PM; Ch. 17–20 + cumulative"),
]

# Put a "Submit on Moodle" button on rows whose notes mention homework?
SUBMIT_ON_HW = True

# Which chapters belong to which unit (for calendar colors).
UNIT_OF_CHAPTER = {5: 1, 6: 1, 7: 1, 8: 2, 9: 2, 10: 2, 11: 2, 14: 3, 15: 3, 16: 3, 17: 4, 18: 4, 19: 4, 20: 4}
# ---------------------------------------------------------------------

import os, re, datetime

try:
    import yaml  # used only to read back materials you added by hand
except ImportError:
    yaml = None

MONTHS = {"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12}


def clean(tex):
    """Turn a LaTeX table cell into plain text."""
    t = re.sub(r"\\dc\{[^}]*\}\{[^}]*\}", "", tex)          # drop draft day counters
    t = re.sub(r"\\dcx\b", "", t)                            # drop draft slack marks
    t = re.sub(r"\\(textbf|textit|emph)\{", "", t)
    t = t.replace("{", "").replace("}", "")
    t = t.replace("\\ ", " ").replace("---", "—").replace("--", "–").replace("\\&", "&").replace("\\", "")
    return re.sub(r"\s+", " ", t).strip()


def unit_for(topic, current):
    """Unit number for a row: from its chapter, its exam number, or the running unit."""
    m = re.match(r"Exam (\d)", topic)
    if m:
        return int(m.group(1))
    m = re.search(r"Ch\. (\d+)", topic)
    if m and int(m.group(1)) in UNIT_OF_CHAPTER:
        return UNIT_OF_CHAPTER[int(m.group(1))]
    if "First Day" in topic:
        return 1
    return current


def q(s):
    """Quote a value for YAML."""
    return "'" + str(s).replace("'", "''") + "'"


# --- read the materials already in schedule.yml, keyed by date ---
old_materials = {}
if yaml and os.path.exists(YAML_FILE):
    for r in yaml.safe_load(open(YAML_FILE, encoding="utf-8")) or []:
        if r.get("materials"):
            old_materials.setdefault(str(r["iso"]), []).extend(r["materials"])

# --- read the .tex table ---
rows, week, unit = [], None, 1
for line in open(os.path.expanduser(TEX_FILE), encoding="utf-8"):
    line = line.strip()
    if line.startswith("%"):
        continue
    wk = re.match(r"^(\d+)\s*&", line)
    if wk:
        week = int(wk.group(1))
    # a normal dated row: "Mon.\ Jan.\ 11 & topic & notes \\"
    m = re.search(r"(Mon|Wed|Fri)\.\\ ([A-Z][a-z]+)\.?\\ (\d+)\}?\s*(?<!\\)&\s*(.*?)\s*(?<!\\)&\s*(.*?)\s*\\\\", line)
    if m:
        dow, mon, day, topic, notes = m.groups()
        iso = datetime.date(YEAR, MONTHS[mon], int(day)).isoformat()
        label = f"{dow} {mon} {int(day)}"
    else:
        # a whole-week row such as "Mar.\ 15--19" (spring recess)
        m = re.search(r"\\textit\{([A-Z][a-z]+)\.\\ (\d+)--(\d+)\}\s*(?<!\\)&\s*(.*?)\s*(?<!\\)&\s*(.*?)\s*\\\\", line)
        if not m:
            continue
        mon, d1, d2, topic, notes = m.groups()
        iso = datetime.date(YEAR, MONTHS[mon], int(d1)).isoformat()
        label = f"{mon} {int(d1)}–{int(d2)}"
    topic, notes = clean(topic), clean(notes)
    if not topic:
        kind = "noclass"          # a bare due-date row (e.g. homework due in exam week)
        week = "Finals" if mon == "May" else week
    elif topic.startswith("Exam"):
        kind = "exam"
    elif notes.startswith("No Class") or notes.startswith("No Day Classes"):
        kind = "noclass"
    else:
        kind = "class"
    if kind != "noclass":
        unit = unit_for(topic, unit)
    rows.append(dict(week=week, iso=iso, day=label, topic=topic, type=kind, notes=notes,
                     unit=unit if kind != "noclass" else None))

for iso, label, topic, notes in FINALS:
    rows.append(dict(week="Finals", iso=iso, day=label, topic=topic, type="exam", notes=notes, unit=4))

# --- write schedule.yml ---
out = [
    "# ECON 212 schedule — the single source of truth for the course page (table, calendar, coming up).",
    f"# GENERATED by _schedule/sync212.py from ECON212_TentativeSchedule.tex on {datetime.date.today().isoformat()}.",
    "# To change dates or topics, edit the .tex and re-run the script; hand edits here are overwritten,",
    "# EXCEPT 'materials' lists, which the script carries over by date.",
    "# Fields: week, iso (YYYY-MM-DD), day, topic, type (class | exam | noclass), unit (1-4, calendar color),",
    "#         notes, submit (true -> 'Submit on Moodle' button), materials (list of {label, href, kind}; kind = lecture-notes | class-notes | handouts | practice-exams).",
    "",
]
for r in rows:
    out.append(f"- week: {r['week'] if isinstance(r['week'], int) else q(r['week'])}")
    out.append(f"  iso: {q(r['iso'])}")
    out.append(f"  day: {q(r['day'])}")
    out.append(f"  topic: {q(r['topic'])}")
    out.append(f"  type: {r['type']}")
    if r["unit"]:
        out.append(f"  unit: {r['unit']}")
    if r["notes"]:
        out.append(f"  notes: {q(r['notes'])}")
    if SUBMIT_ON_HW and "HW:" in r["notes"]:
        out.append("  submit: true")
    for i, mat in enumerate(old_materials.get(r["iso"], [])):
        if i == 0:
            out.append("  materials:")
        out.append(f"  - label: {q(mat['label'])}")
        out.append(f"    href: {q(mat['href'])}")
        if mat.get("kind"):
            out.append(f"    kind: {mat['kind']}")
        for j, a in enumerate(mat.get("alt") or []):   # extra links (key, .tex, Word), kept on re-sync
            if j == 0:
                out.append("    alt:")
            out.append(f"    - label: {q(a['label'])}")
            out.append(f"      href: {q(a['href'])}")
open(YAML_FILE, "w", encoding="utf-8").write("\n".join(out) + "\n")
print(f"Wrote {len(rows)} rows to {YAML_FILE}.")
