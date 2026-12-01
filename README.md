# peterdoe.com

Personal research and teaching website, built with [Quarto](https://quarto.org) and deployed to GitHub Pages by GitHub Actions.

## Everyday edits

| To change… | Edit |
|---|---|
| About page (the "Peter Doe" button): bio text | `index.qmd` |
| Name, title, sidebar links (Scholar, CV, email), portrait | the YAML header of `index.qmd` |
| Research page text | `research.qmd` |
| Working papers (add, reorder, abstracts, notes) | `papers.yml` (PDFs go in `files/`) |
| CV | replace `files/CV-Doe.pdf` in place (same filename keeps all links valid) |
| Course schedule, due dates, handout links | `econ212/schedule.yml`, `econ312/schedule.yml`, `econ395/schedule.yml` (PDFs go in that course's `files/`) |
| Course info (rooms, times, textbook), Moodle link | `econ212/index.qmd`, `econ312/index.qmd`, `econ395/index.qmd` (one page per course) |
| Add a course | copy a `econ###/` folder, then add one `navbar` entry in `_quarto.yml` |
| Office-hours booking widget (Google Calendar) | `_includes/booking.md` (shown on the About page) |
| Side-panel diagrams on course pages | `_figures/build_figures.py` (then run it; see CLAUDE.md) |
| Faith and Pedagogy essays: text + PDF | write in the essay's `.tex`, compile it, then run `python3 _essays/sync.py` (see below) |
| Add an essay | copy `faith-and-pedagogy/marquis-response/`, edit its front matter, add one entry to `ESSAYS` in `_essays/sync.py` |
| Publish an unfinished essay | delete `draft: true` from its `faith-and-pedagogy/<slug>/index.qmd` |
| Colors / fonts | `styles/light.scss`, `styles/dark.scss`; paper-list layout in `styles/papers.css` |

## Preview locally

```bash
quarto preview
```

## Publish

Commit and push to `main`. The workflow in `.github/workflows/publish.yml` renders the site and deploys it; nothing in `_site/` is ever committed.
One-time repo setting: **Settings → Pages → Source: GitHub Actions**, custom domain `www.peterdoe.com`.

## Faith and Pedagogy essays

Each essay's `.tex` (in Cave, outside this repo) is the single source of truth.
`python3 _essays/sync.py` converts its body to Markdown, one sentence per line, between the BEGIN/END markers of `faith-and-pedagogy/<slug>/index.qmd`, and copies the compiled PDF beside it.
It warns if the PDF is older than the `.tex`. LaTeX `%` comment lines never reach the web page.
Pages marked `draft: true` are hidden everywhere by default, including plain `quarto preview`.
To see them locally, with a "Draft" banner, run `quarto preview --profile drafts` (the profile is `_quarto-drafts.yml`); GitHub never uses it.
Note that a public repo still exposes a draft's source once it is committed; commit the essay folder when you are happy for the text to be readable on GitHub.

## Rules of thumb

- Commit finished PDFs only, never every recompile (git keeps every version forever).
- No student information on this site.
- No analytics: there is deliberately no `google-analytics` key in `_quarto.yml`.
