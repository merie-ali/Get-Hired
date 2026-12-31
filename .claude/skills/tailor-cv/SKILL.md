---
name: tailor-cv
description: Tailor the CV to one job (a Go row or a pasted ad). Gives a long CV, a one-page CV and a short report, using only confirmed facts. This is the first step of an application package.
---

# Tailor the CV

A `Go` is the request for the whole package: this skill, then cover-letter, then cv-build.
Read `pipeline/guides/cv-playbook.md` in full first.

## Inputs
- The ad in full: the saved ad, else the live URL only if the whole ad loads, else ask for a paste. Never
  rebuild an ad from memory.
- Facts: `my-data/master-cv.md` and `my-data/confirmations.md` (which wins), plus `Answers` rows for this job
  and for `GEN`. Earlier tailored CVs are not sources.
- The row's `My Input` (see sheet-rules).
- `cv.never_claim` and `cv.confidential_names` in settings.

## Steps
1. Split the ad into tasks, minimum requirements and differentiators; note hard stops apart from the score.
2. Match table, item against evidence, weights 60/30/10 (within about 3 points).
3. Long CV, one column: lead each section with the evidence closest to the ad's tasks. Action verb, task, real
   result. Ad keywords only where the practice is confirmed. Keep every fact; name every deletion.
4. One-page CV from the finished long CV only, by the playbook's cutting order; rescore.
5. Short report as in the playbook.

## Missing facts
Ask only about an experience, skill or tool the ad explicitly requires and that nothing mentions. One short
question each. If the person is away: a `Qn:` line in Notes, Status `Needs Input`, go on to another job.

## Save
In `my-data/applications/<ID> <Title> - <Company>/`: `ad.md`, `long.md`, `onepage.md` in the format of
`pipeline/templates/cv.md` (name and contact from settings), and `apply-link.md`. If the employer is unnamed,
ask. Show the report in chat; do not save it. A pasted ad with no row is not added to the sheet unless asked.
Then continue with cover-letter and cv-build.
