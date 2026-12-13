# Job Vacancies Web App

A Google Apps Script web app, container-bound to a Google Sheet, that gives an English, left-to-right, mobile-first UI over a
job-tracking Sheet: Status counters, filters and search, job cards, a detail view, Go / Skip decisions, Status changes, answers to
the open questions of a job and (V2) CV / Cover Letter files from a Drive folder. No framework, no build step.

| Path | What |
|---|---|
| `src/` | the Apps Script project: `Code.gs`, `Index.html`, `appsscript.json` |
| `tests/` | server and UI test suites, see [TESTING.md](TESTING.md) |
| `docs/PROJECT_BRIEF.md` | full context: data model, API contract, rules, roadmap |
| `CHANGELOG.md` | what changed in each version |

## What the app is allowed to change
- **Tracker tab:** only the `Decision` cell (`Go`, `Skip` or empty) and the `Status` cell (six fixed values) of a job, found by ID.
  `Skip` also sets `Status` to `Skipped`; undoing the Skip sets it to `New`. No other column, no added, moved or deleted rows.
- **Answers tab:** created on the first answer (`JobID | QID | Question | Answer | Answered On`). The app appends rows and updates
  `Answer` and `Answered On`; it never deletes a row and never writes `Notes`.
- **Files tab (V2):** created on the first link; the app only appends rows (`JobID | Type | FileId | Date`).
- **Inbox tab:** created when the first job link is pasted; the app only appends rows (`Date | URL`). It never adds a Tracker row.
- **Drive:** read-only (`drive.readonly`). Files are never created, moved, renamed or shared.

## Setup and deployment
1. **Code.** With [clasp](https://github.com/google/clasp) (enable the Apps Script API in your Google account first):
   ```bash
   npm i -g @google/clasp
   clasp login
   cp .clasp.example.json .clasp.json   # put your script ID in it; .clasp.json is git-ignored
   clasp push                           # pushes src/ and overwrites the online project
   ```
   The repository is the source of truth: do not edit in the browser editor.
2. **Files folder (V2).** In the Apps Script editor: Project Settings → Script Properties → add
   `FILES_FOLDER_ID` = the ID of your Drive folder (the part after `/folders/` in its URL).
   Keep `CONFIG.FILES.FOLDER_ID` in `Code.gs` empty. The app runs as you, so your account needs access to the folder.
3. **Authorize the new scope.** V2 adds `drive.readonly`. After pushing, run any function once from the editor
   (for example `getFiles`) and accept the permission prompt.
4. **Edit trigger (once).** In the Apps Script editor, choose the function `installTriggers` next to “Run”, press Run and accept the
   permission prompt (the new scope `script.scriptapp`). The Execution log says “The edit trigger is installed.” From then on, a `Skip`
   typed, pasted or deleted by hand in the sheet updates `Status` as well. Running it again changes nothing.
   Optional: `reconcileSkipped` sets `Status = Skipped` on older `Skip` rows; it reports how many it changed and never runs by itself.
5. **Deploy.** First time: Deploy → New deployment → Web app → Execute as **Me**, access **Only myself**.
   Updates: Deploy → Manage deployments → edit → **New version** (the URL stays the same), or
   `clasp deploy -i <DEPLOYMENT_ID> -d "vX.Y"`.

**Linking a file:** put the CV / cover letter directly in the folder (not in a sub-folder, not as a shortcut), press
Refresh in the app, open the job → “Files” → pick the type and the file (or paste its Drive link) → “Link file to job”.

**Adding a job:** paste the job's `https://` link in the box at the top of the app and press “Add job”. The link is saved in the
`Inbox` tab; it shows up in the list once whoever processes the Inbox (the CV pipeline) has added it to the Tracker. A link that is
already in the Inbox or the Tracker is refused. No re-authorization is needed: the feature only writes to the sheet.

**Status:** pick a value in the dropdown on the card or in the detail view. If the cell was changed in the sheet in the meantime, nothing
is written and the app shows the current value. `Applied` and `Closed` jobs stay in the list until the assistant moves them to `Archive`.

**Questions for you:** lines such as `Q1: …` in `Notes` are shown as questions in the detail view, with a box for the answer. The badge on
the card and the “Needs my answer” counter show what is still open. A saved answer says “Saved, waiting for Claude” and can be edited
until the question disappears from `Notes`; then it moves to “Answered earlier”.

## Tests
```bash
npm install
npm test
```
Details in [TESTING.md](TESTING.md). Both suites must pass, and UI changes must be checked on the screenshots
(mobile + desktop, light + dark), before every `clasp push`.

## Privacy
No real IDs (Sheet, Drive folder or file, script, deployment), deployed URLs, personal data, API keys or real job data
in any tracked file or commit. Real values live in Script Properties or in git-ignored files. See `CLAUDE.md`.
