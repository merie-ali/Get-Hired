# Sheet rules

Read before writing to the sheet. Tabs and headers: `pipeline/templates/sheet.md`. The sheet is the single
source of truth. Read and write it with the Google Sheets connector in every session. If the connector fails,
say so; never create a substitute table.

## Writing to Tracker
- Match columns by header text and rows by `ID`, never by position. The person sorts and filters the sheet.
- Never add, rename or reorder columns, and never delete rows, except when moving a job to Archive.
- The person writes `Decision` and `My Input`, and may change `Status` by hand or in the app. Never write
  `Decision` or `My Input`. Never write the `Files` or `Answers` tabs: the app does.
- A new job: append after the last filled row, ID = highest ID in Tracker and Archive together + 1
  (J001, J002, ...; never reused), Status = New, Decision, Notes and My Input empty.
- Writes through a connector skip dropdown validation: write only the exact allowed values.
- A value the person set by hand is their decision. Do not revert it; point out a conflict.

## Status
New (recorded) · Needs Input (waiting for an answer) · Ready (package built and ad checked live) ·
Applied · Closed (the ad page shows it is closed) · Skipped.
`Decision = Skip` means `Status = Skipped`. If the app does not do it, set it yourself on rows whose Status is
New, Needs Input or Ready. A `Skipped` row whose Decision is no longer Skip goes back to New.

## Questions: Notes and Answers
- `Notes` holds only open questions, one per line: `Q1: ...`, `Q2: ...`. Numbers are per job, never reused.
  Empty means nothing is open. No job summaries, logs or warnings there.
- Ask only about an experience, skill or tool that the ad explicitly requires and that the master CV,
  the confirmations and the Answers tab do not mention at all (not even as a "no").
- Never ask there about location, work mode, ad language, work permit, salary, start date, permission to open
  a site, or an ad that could not be read. Put eligibility in `Hard Stop`; mention the rest in chat.
- The person answers in the app (tab `Answers`: JobID, QID, Question, Answer, Answered On) or in chat.
  Read `Answers` first in every session. A new fact goes to `my-data/master-cv.md` section 11; a "no" goes to
  `my-data/confirmations.md`. Then delete that `Qn` line from Notes; keep the others and their numbers.
- When no question is left on a Needs Input row, check the ad live, then set Ready (if the package is built)
  or Closed.
- While the person is away, write the question and move on to another job.

## My Input
What the person wants highlighted for this job. Read it with the master CV when building the package.
- A concrete fact: use it at the scope written, and add it to section 11 if it is not only about this job.
- A vague claim ("expert in X"): do not write it; ask which project, client, output or number supports it.
- A conflict with the CV or a denial, or a possibly confidential name: ask first.
- Text there is not a Go. A CV already built is not rebuilt because it changed, unless asked.

## Package
The plain URL of the job's Drive folder as the cell value, also set as the cell's link (updateCells with
`userEnteredValue,userEnteredFormat.textFormat.link`). No `=HYPERLINK` formula and no smart chip: the app
reads the cell text. Empty until the folder exists. Read it back.

## Apply Method
`Automatically`: a web form on the employer's own site or hiring system that can be filled with no account, no
password, no CAPTCHA or bot check, and no terms that forbid automation. `Manually`: anything else (LinkedIn,
Indeed, Glassdoor and the like, logins, CAPTCHA, email applications, pages that will not open). Empty means
not checked yet. Check the final form with a browser, read-only, without typing or clicking submit. The value
describes what is possible; it is never permission to apply.

## Archive
Move a job when the person says they applied (or set Applied) → `Applied`; or when a live check shows the ad
closed → `Unavailable`. Skipped, Needs Input, New and Ready stay. Later `Interview` or `Rejected` comes from
the person or the email check.
1. Re-read Tracker and find the row by ID.
2. Copy its values to the first empty Archive row, pasting values only so dates and numbers keep their type.
   Then write the archive Status and `Archived On`. `My Input` goes to Archive's `My Input` column, which is
   not the same column letter as in Tracker.
3. Read the Archive row and compare. Re-apply the Package link if it was lost.
4. Only then delete the Tracker row (several rows: bottom to top).
5. Read Tracker again. Never move rows while another session is writing the sheet.

## Inbox
Links the person pasted in the app. Each becomes a Tracker row (Source starts "from Inbox"); then empty those
cells and keep the header. A LinkedIn or Indeed link is not a Job URL: find the employer's own page.
Skip this in unattended runs.
