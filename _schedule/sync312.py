#!/usr/bin/env python3
# =====================================================================
#  sync312.py  --  rebuild econ312/schedule.yml from the ECON 312
#                  Tentative Schedule .tex in Cave (Fall 2026 retrospective).
#
#  Run from inside the peterdoe-quarto folder:
#      python3 _schedule/sync312.py
#
#  1. Reads every dated row of the .tex table (+ the final-exam line).
#  2. Applies OVERRIDES below: what class actually did on recorded days
#     (ECON 312/CLASS_COVERAGE.md), and the quizzes' real names.
#  3. Tags each row with its unit 1-5 (the five sections), for calendar colors
#     and the Materials dropdowns.
#  4. Keeps the 'materials' already in schedule.yml, matched by date.
#  Hand edits to topics/notes are overwritten; put them in OVERRIDES.
# =====================================================================

# ------------------------- CONTROL PANEL -----------------------------
TEX_FILE = "~/Mountain/Cave/ECON 312/Syllabus/ECON312_TentativeSchedule.tex"
YAML_FILE = "econ312/schedule.yml"
YEAR = 2026

# (ISO date, day label, topic, notes) for the final-exam line (the .tex keeps it in macros).
FINALS = [
    ("2026-12-16", "Wed Dec 16", "Final Exam — What Prices Do", "12:30–2:30 PM; Ch. 35, 36, 32, 34 + cumulative"),
]

# Chapter -> unit (= the five sections of the course).
UNIT_OF_CHAPTER = {0: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1,
                   8: 2, 9: 2, 14: 2, 15: 2,
                   19: 3, 20: 3, 21: 3, 22: 3,
                   23: 4, 24: 4, 25: 4, 28: 4,
                   32: 5, 34: 5, 35: 5, 36: 5}

# Edits applied to a row before its unit is computed. Keys are ISO dates; values may set topic / notes.
#   'recorded' = class recording in CLASS_COVERAGE.md (what was actually taught).
OVERRIDES = {
    "2026-09-21": dict(topic="Quiz 1 — Basic Consumers"),                       # in-class quiz (exam1-1.tex says Quiz 1)
    "2026-10-21": dict(notes="PS 4 assigned"),                                  # PS4.tex \assigned
    "2026-10-28": dict(notes="PS 4 due"),                                       # PS4.tex \due
    "2026-11-04": dict(notes="Sec. 3 presentations (half period); PS 5 assigned"),
    "2026-11-11": dict(notes="PS 5 due"),
    "2026-11-13": dict(topic="Ch. 28: Oligopoly (cont.)"),                      # recorded: Stackelberg finished, Cournot
    "2026-11-16": dict(topic="Ch. 28: Oligopoly (practice: Cournot and Stackelberg)", notes=""),  # recorded
    "2026-11-18": dict(notes="Ch. 19–25, 28"),                                  # Exam 4 coverage (exam4-real.tex)
    "2026-11-20": dict(topic="Ch. 32: Exchange", notes="Virtual class (pre-recorded lecture)"),    # recorded
    "2026-11-23": dict(topic="Virtual class", notes=""),                        # planned Ch. 35 was moved; no recording, topic unknown
    "2026-11-30": dict(topic="Ch. 32: Exchange (cont.)"),                       # recorded
    "2026-12-02": dict(topic="Ch. 32: Exchange (cont.)"),                       # recorded
    "2026-12-04": dict(topic="Ch. 35: Externalities"),                          # recorded
    "2026-12-07": dict(topic="Ch. 35: Externalities (cont.)"),                  # recorded
}
# ---------------------------------------------------------------------

import os, re, datetime, yaml

MONTHS = {"Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12}


def clean(tex):
    t = re.sub(r"\\(textbf|textit|emph)\{", "", tex)
    t = t.replace("{", "").replace("}", "")
    t = t.replace("\\ ", " ").replace("---", "—").replace("--", "–").replace("\\&", "&").replace("\\", "")
    return re.sub(r"\s+", " ", t).strip()


def unit_for(topic, current):
    m = re.match(r"(?:Exam|Quiz) (\d)", topic)
    if m:
        return int(m.group(1))
    m = re.search(r"Ch\. (\d+)", topic)
    if m and int(m.group(1)) in UNIT_OF_CHAPTER:
        return UNIT_OF_CHAPTER[int(m.group(1))]
    return current


old_materials = {}
if os.path.exists(YAML_FILE):
    for r in yaml.safe_load(open(YAML_FILE, encoding="utf-8")) or []:
        if r.get("materials"):
            old_materials[str(r["iso"])] = r["materials"]

_tex = os.path.expanduser(TEX_FILE)
if not os.path.exists(_tex):
    _tex = os.path.expanduser(TEX_FILE.replace("~/Mountain/Cave", "~/mnt/Cave"))
rows, week, unit = [], None, 1
for line in open(_tex, encoding="utf-8"):
    line = line.strip()
    if line.startswith("%"):
        continue
    wk = re.match(r"^(\d+)\s*&", line)
    if wk:
        week = int(wk.group(1))
    m = re.search(r"(Mon|Wed|Fri)\.\\ ([A-Z][a-z]+)\.\\ (\d+)\}?\s*(?<!\\)&\s*(.*?)\s*(?<!\\)&\s*(.*?)\s*\\\\", line)
    if not m:
        continue
    dow, mon, day, topic, notes = m.groups()
    iso = datetime.date(YEAR, MONTHS[mon], int(day)).isoformat()
    topic, notes = clean(topic), clean(notes)
    ov = OVERRIDES.get(iso, {})
    topic, notes = ov.get("topic", topic), ov.get("notes", notes)
    if re.match(r"(Exam|Quiz) \d", topic):
        kind = "exam"
    elif notes.startswith("No Class") or notes.startswith("No Day Classes"):
        kind = "noclass"
    else:
        kind = "class"
    if kind != "noclass":
        unit = unit_for(topic, unit)
    rows.append(dict(week=week, iso=iso, day=f"{dow} {mon} {int(day)}", topic=topic, type=kind,
                     **({"unit": unit} if kind != "noclass" else {}), **({"notes": notes} if notes else {})))

for iso, label, topic, notes in FINALS:
    rows.append(dict(week="Finals", iso=iso, day=label, topic=topic, type="exam", unit=5, notes=notes))

for r in rows:
    if r["iso"] in old_materials:
        r["materials"] = old_materials[r["iso"]]

head = f"""# ECON 312, Fall 2026: the term as taught (retrospective; the course is not offered Spring 2027).
# GENERATED by _schedule/sync312.py from ECON312_TentativeSchedule.tex on {datetime.date.today().isoformat()}.
# Topics/notes: edit OVERRIDES in the script (recorded days come from CLASS_COVERAGE.md), not here.
# 'materials' are carried over by date. Fields: label, href, kind, alt ([{{label, href}}] extra links such as the key).
# kind = course-docs | handouts | problem-sets | exams | practice-exams | templates.   final-real is NEVER posted.
"""
open(YAML_FILE, "w", encoding="utf-8").write(head + "\n" + yaml.safe_dump(rows, sort_keys=False, allow_unicode=True, width=200))
print(f"Wrote {len(rows)} rows to {YAML_FILE}.")
