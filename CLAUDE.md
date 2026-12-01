# CLAUDE.md — peterdoe.com (Quarto)

Peter Doe's research website (Assistant Professor of Economics, Hope College). Quarto website (About, Research, one page per course, and Essays), deployed to GitHub Pages via GitHub Actions at `www.peterdoe.com`. Replaces the old Jekyll "Minimal Light" site in `../Pita-Dough.github.io-main/`, which is kept only as a reference snapshot.

## Structure

- `_quarto.yml`: site config. `render: ["**/*.qmd"]` keeps README.md/CLAUDE.md out of the build. `resources` lists `files/`, `econ212/files/`, `econ312/files/`, `econ395/files/` and `CNAME`, because PDFs are linked only from YAML data files, which Quarto does not scan. Navbar is flat and never collapses: the "Peter Doe" brand (About, `index.qmd`), Research, Faith and Pedagogy, ECON 212, ECON 312, ECON 395, so every page is one click away (rule: never nest pages in a menu, never use a hamburger). No sidebars. Light theme is listed first, so the site always opens in light mode; dark is available from the navbar toggle.
- Light palette (`styles/light.scss`) reproduces the old Minimal Light site: cream background `#fffaf2`, text `#000d12`, teal headings/links `#005169` (weight 500), paper buttons `#2086c9` outline on cream. Portrait is a rounded square (10% radius, 1px `#ddd` frame, 3px padding), `image-width: 11em`.
- `index.qmd`: the About page (the brand link). Quarto `about` page with `template: trestles` (portrait, name, subtitle, link buttons) plus a short bio.
- `research.qmd`: the Research page; a `#papers` div filled by the `papers.yml` listing.
- `papers.yml` + `_paper-list.ejs`: data-driven working-paper list. Fields: `title`, `coauthors` (renders "with X"), `pdf`, `arxiv`, `mathematica`, `code`, `notes` (red italic), `abstract` (Bootstrap collapse button). Order in the YAML is display order (`sort: false`).
- The EJS template is wrapped in a ```` ```{=html} ```` raw block. Without it, Pandoc treats indented template lines as code blocks.
- `styles/papers.css`: paper-list styling; colors come from CSS variables set in the two theme files.
- `.github/workflows/publish.yml`: renders on GitHub and deploys the `_site` artifact (no rendered output in git). No R/Python needed in CI; if R chunks are added later, set `execute: freeze: auto` and commit `_freeze/`.

## Course pages (`econ212/`, `econ312/`, `econ395/`)

- `schedule.yml` in each course folder is the single source of truth. Fields: `week` (number or "Finals"), `iso` (YYYY-MM-DD; deliberately not `date`, which Quarto listings reformat), `day`, `topic`, `type` (class | exam | noclass), `notes`, `submit: true` (adds a "Submit on Moodle" chip), `materials` (list of `{label, href}` pointing into that course's `files/`). Initially generated from the `*_TentativeSchedule.tex` files on 2026-10-01; edit the YAML directly now.
- One page per course (`index.qmd`): Moodle banner, jump links, "Coming up" (next 3 meetings computed client-side from today's date), full schedule (past rows dimmed, next meeting highlighted, card layout under 640px; the Materials column holds the file links), and the course-info table. Two listings over the one YAML, using `_templates/upcoming.ejs` and `schedule.ejs`. Heading ids are explicit (`#coming-up`, `#full-schedule`, `#course-info`) because the listing div is `#schedule`.
- The Moodle URL is passed to templates via `template-params: moodle:` in both listings of the course page, and repeated in its Moodle banner. ECON 312's Moodle URL is still a placeholder (TODO). ECON 395 (Spring 2027) uses a guessed `courses202701.hope.edu` (TODO: confirm); its schedule.yml was generated from `ECON 395/Syllabus/ECON395_TentativeSchedule.tex` on 2026-10-14 and carries no materials yet; the final-exam slot is assumed.
- ECON 212 switched to Spring 2027 on 2026-12-01 (the site was practice; Fall content scrapped). Its `schedule.yml` is now GENERATED from `Cave/ECON 212/Syllabus/ECON212_TentativeSchedule.tex` by `_schedule/sync212.py` (control panel at top; carries `materials` over by date; adds a `unit` field 1-4). Edit the .tex and re-run; do not hand-edit 212's YAML except `materials`. Fall 2026 `schedule.yml` and `index.qmd` are archived in `Cave/Class Archives/ECON 212/Fall 2026/Website/`; Fall PDFs moved out of the published folder to `econ212/_fall2026-files/` (underscore folder, not published). Spring Moodle URL is a guess (`courses202701.hope.edu/`, TODO: course id).
- Calendar view (212): `_templates/calendar.ejs`, listing id `cal` under heading `#calendar`; MWF grid by week, unit tints `--cal-u1..4` and `--cal-exam-bg/fg` in light.scss/dark.scss, CSS at the end of course.css; stacks into a per-week list under 640px. Shows only what schedule.yml holds (no added prose).
- Listings set `page-size: 500` (default 30 would paginate the schedule). Raw HTML tables need `data-quarto-disable-processing="true"` or Quarto forces 50/50 column widths.
- Example materials so far: Ch. 5–7 notes + handouts (212), Ch. 2–5 notes + handouts (312). Never post answer keys (`*_KEY`, `*-ANSWERS`), student info sheets, or copyrighted readings (e.g., the Popper PDF).

## Faith and Pedagogy (`faith-and-pedagogy/`, `_essays/sync.py`, added 2026-10-26)

- Navbar label and page title are "Faith and Pedagogy" (renamed from "Essays" 2026-10-27); folder and URL renamed to `faith-and-pedagogy/` the same day. The tab sits right after Research. The script folder keeps the name `_essays/`.

- Thought pieces, each offered as web text and as a PDF. `faith-and-pedagogy/index.qmd` lists `faith-and-pedagogy/*/index.qmd` (newest first) through `_templates/essays.ejs` (Read + PDF buttons; "Nothing posted yet." when empty). Each essay lives in `faith-and-pedagogy/<slug>/` with its PDF beside `index.qmd`; the front-matter `pdf:` field feeds the listing's PDF button.
- The essay's `.tex` in Cave (~/Mountain/Cave; moved from iCloud Lake 2026-11-11) is the source of truth (first: `Various Meeting:Journal Material/Marquis Response/marquis_response.tex`). `_essays/sync.py` (stdlib Python, run locally, never in CI) rewrites only the block between the BEGIN/END markers and copies `<tex stem>.pdf` to the `pdf_name` in its `ESSAYS` list. It handles the hopeStandard prose dialect (\say with nested quotes, \textit/\emph/\textbf/\textnormal, \href, \url, \section*, \footnote, dashes, escapes) and warns on anything else; `%` comment lines are dropped. Keep one sentence per line.
- `draft: true` + `draft-mode: gone` (in `_quarto.yml`): drafts are hidden in plain `quarto preview` too (Quarto 1.10 honors `gone` there); `quarto preview --profile drafts` uses `_quarto-drafts.yml` (`draft-mode: visible`) to show them. The default render (GitHub) emits an empty stub, drops it from the listing, and does NOT copy its PDF. Do not list essay PDFs under `resources` (project or page level): that would publish a draft's PDF. Quarto finds the PDF from the page's own link once the draft flag is removed.
- `course.css` hides `#title-block-header` site-wide (for the course pages); `essays.css` restores it via `body-classes: essay-page` / `essays-index`. The PDF button sits in `.essay-tools`, which cancels papers.css's chevron rotation of `.bi` inside `.paper-btn`.
- Narrow navbar (<768px, in `course.css`): brand on row one, links beneath it, wrapping to a second line when needed ("Faith and Pedagogy" drops down below ~440px). Above ~700px the side-by-side layout truncates the name, hence the 768 breakpoint. Recheck 320-768px after any navbar label change.

## Booking widget (`_includes/booking.md`)

- Google Calendar appointment schedule, embedded inline (iframe) on the About page only (`index.qmd`, section `## Book a meeting {#book}`), not per course. The About page's "Book a meeting" link button jumps to `#book`; each course page's course-info "book a time" link points to `../index.html#book`. Change the schedule URL in `_includes/booking.md` only.
- Google renders the widget light-only, so it sits on a white `.booking-card` in both themes (CSS at the bottom of `course.css`, which loads site-wide); a fallback link to `calendar.app.google/FCpRk1FR3hVpexGa9` sits under it.

## Side-panel diagrams (`_figures/`)

- Each course page is a three-column grid (`.course-shell` in `styles/course.css`): diagram | content | diagram. Under 1250px the two diagrams become a banner row above the content; under 560px they are hidden (the navbar and page title already name the course). `page-layout: custom` is set in each course's front matter so the grid can use the full window, and Quarto's own title block is hidden (`#title-block-header`) in favor of an `<h1>` inside `.course-main`.
- ECON 212: left = supply and demand with elasticity regions along D (S through the origin, so ε_S = 1); right = monopoly (D, MR, MC, ATC, profit rectangle, DWL triangle). ECON 312: left = the Ch. 8 Slutsky (pivot) decomposition in the lecture notes' own numbers and notation (x-bar, x^s, x^*; p1 4 to 1, m = 12) above the derivative-form equation dx*/dp1 = dx^s/dp1 - x-bar1 dx*/dm, with matching colored braces; right = Edgeworth box (indifference curves through the endowment, lens, contract curve, core). ECON 395: left = the ch. 3 Street-Garden tree (Emily, Nina, Talia; C/D; payoff vectors in the notes' numbers), rollback choices drawn thick in the mover's color, equilibrium leaf (4, 3, 3) shaded; right = the ch. 7 Battle of the Sexes best responses on the notes' (p, q) axes (p = Prob T, q = Prob L), crossing at (B, L), (⅓, ⅓) and (T, R), with the payoff matrix underneath. The panels carry symbols only, no sentences; keep it that way.
- The six `.html` files are generated. Edit parameters (prices, tastes, endowment, labels) in `_figures/build_figures.py`, run `python3 _figures/build_figures.py`, then preview. The script asserts the tangencies, MR = MC, MRS_A = MRS_B along the contract curve, the Street-Garden rollback, and the BoS indifference points.
- The pages pull the files in with `{{< include ../_figures/e212-left.html >}}`; `_`-prefixed folders are never rendered or published.
- Colors come from `--fig-1`, `--fig-2`, `--fig-red` (the third player in 395; text classes `.tc1`–`.tc3`) in `light.scss`/`dark.scss`; line, label and wash classes (`.f-*`) are at the bottom of `course.css`.

## Constraints

- No Google Analytics or other tracking (deliberately removed, October 2026).
- No student information, ever.
- Commit only finished PDFs; replace `files/CV-Doe.pdf` in place.
- Course sections live in this repo for now (same URLs, `peterdoe.com/econ212/`, as a later split into separate project repos would use).

## Spring 2027 reset (2026-12-01)

- Faith and Pedagogy is OFF the site: removed from the navbar and excluded from the build (`"!faith-and-pedagogy/"` in `render`). The folder stays in the repo as content for later; to restore, delete that line and re-add the navbar entry.
- All Fall 2026 course content is archived in `Cave/Class Archives/ECON 212|312/Fall 2026/Website/` (pages, schedule.yml, files). ECON 312 is not offered Spring 2027: its page is a static stub (empty Materials headings, course info).
- Course pages now read: Coming up, Calendar (`_templates/calendar.ejs`, both 212 and 395), Materials (`_templates/materials.ejs`), then the full table schedule collapsed in a `<details>` dropdown (`#full-schedule`), then course info.
- Materials: every file is still attached to its class day in `schedule.yml`, now with a `kind` (lecture-notes | class-notes | handouts | practice-exams | problem-sets [395]). The Materials section groups by kind ("Nothing posted yet." when empty); no kind = "Other". Files go in `econ<course>/files/<kind>/`. Practice exams attach to the exam row.
- Schedules are generated from the Tentative Schedule .tex: `python3 _schedule/sync212.py`, `python3 _schedule/sync395.py` (both keep materials incl. `kind` by date; `\&` in topics handled).
- Verified with `quarto render` 1.6 + screenshots on 2026-12-01.
