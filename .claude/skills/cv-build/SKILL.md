---
name: cv-build
description: Build and check the CV PDF, Word files and cover letter PDF for a job, upload them to Drive and mark the job Ready. Use after tailor-cv and cover-letter, or to rebuild.
---

# Build the package

`PY` is `python` from `my-data/settings.json`; `DIR` is the job's folder. Quote paths.

```text
PY pipeline/tools/build_cv.py "DIR"                                      -> DIR/design/<Name>-CV.pdf
PY pipeline/tools/check_ats.py "DIR/design/<Name>-CV.pdf" "DIR/onepage.md"
PY pipeline/tools/check_facts.py "DIR/onepage.md" my-data/master-cv.md my-data/confirmations.md
PY pipeline/tools/check_facts.py "DIR/cover-letter.txt" my-data/master-cv.md my-data/confirmations.md "DIR/ad.md"
PY pipeline/tools/build_letter.py "DIR" --position "<title>" --company "<company>" --role "<role line>"
PY pipeline/tools/build_docx.py "DIR/long.md" "DIR/<ID>-<Position>-<Company>_Long.docx"
PY pipeline/tools/build_docx.py "DIR/onepage.md" "DIR/<ID>-<Position>-<Company>_OnePage.docx" --compact
```

## Required before delivering
- `check_ats.py` passes every check, at most 2 pages, fonts embedded, no missing words. On a date at the foot
  of page 1, rebuild with `--bottom-mm 22`.
- Look at the PDFs (render a page to an image).
- Read every `check_facts.py` flag and fix it or confirm it with the person. Numbers quoted from the ad in a
  letter are not claims. A clean run does not prove the text is true: reread it against the master CV.
- On a rebuild: `check_keywords.py ad.md <old PDF> <new PDF>` loses nothing.

## Deliver
1. Upload to Drive if configured, following `pipeline/guides/drive-files.md` (old files go to `_old`).
2. Set `Package` and, after looking at the application form, `Apply Method`.
3. Check live that the ad is still open and no `Qn` is open, then set Status `Ready`.
4. Tell the person the files, the apply link and anything they must answer.

Design changes: `pipeline/guides/cv-design.md`.
