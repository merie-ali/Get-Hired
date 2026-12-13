# Changelog

## [Unreleased] — Status, the Skip rule, questions and answers

### Added
- **Status dropdown** on every card and in the detail view (`New`, `Needs Input`, `Ready`, `Applied`, `Closed`, `Skipped`). Server API:
  `setStatus(jobId, newStatus, expectedCurrent)`. If the cell changed since the page read it, nothing is written (`STALE`).
- **Skip rule:** `Decision = Skip` sets `Status = Skipped`; undoing the Skip turns `Skipped` into `New`. `setDecision` applies it in the
  same call; the installable edit trigger `onTrackerEdit` applies it to edits made by hand in the sheet (typing, paste, fill-down, Delete).
- `installTriggers()` (run once from the editor) and `reconcileSkipped()` (manual backfill).
- **Questions for you:** `Q1: …` lines in `Notes` are shown as questions and answered in the app. Answers are stored in a new tab `Answers`
  (`JobID | QID | Question | Answer | Answered On`). Badge with the number of open questions, “Needs my answer” filter, “Answered
  earlier” history. Server API: `saveAnswer(jobId, qid, text)`.

### Changed
- The app now writes two Tracker columns instead of one: `Decision` and `Status`.
- The rest of `Notes` (everything that is not a `Qn` line) is shown under “Other notes”, collapsed.
- Jobs returned by the server also carry `questions` and `otherNotes`; `getJobs` also returns `answersError`.

### Security
- `Question` and `Answer` are plain-text cells, so text that starts with `=` is never run as a formula. Questions and answers are
  rendered as text only.

### Upgrade notes
1. `clasp push`.
2. In the editor run `installTriggers` once and accept the new permission (`script.scriptapp`).
3. Deploy a new version. The trigger always runs the latest pushed code, not the deployed version.
- The CVs Optimizer project has to adopt the new contract (`docs/PROJECT_BRIEF.md` §12).

## [Unreleased] — Add a job by link

### Added
- A box at the top of the app: paste a job's `https://` link and press “Add job”. The link is appended to a new tab `Inbox`
  (`Date | URL`, created on the first link). Server API: `addJobLink(url)`.
- Links are accepted only as one `https://` link with a real host name (no IP address, no `user@`, no spaces, at most 2000
  characters). A link that is already in the Inbox or in the Tracker (`Job URL` / `Apply URL`) is refused (`DUP_URL`).
- The box works even when the job list fails to load.

### Security
- The app still never writes a Tracker row, a Status or any Tracker column. The new tab is append-only and the URL cell is
  written as plain text.

### Upgrade notes
- No new scopes and no Script Properties: `clasp push` and a new deployment version are enough.
- The CV pipeline has to read the `Inbox` tab and create the Tracker rows (it owns new rows and IDs). Its skill's "who writes"
  contract must list the `Inbox` tab; that skill lives outside this repository.

## [Unreleased] — UI language: English, left-to-right

### Changed
- All UI text is English (labels, buttons, toasts, empty and error states) and the page is `lang="en" dir="ltr"`.
- Server messages (`MSG` in `Code.gs`) and `APP_TITLE` are English; the error codes are unchanged.
- Notes use `dir="auto"`, so Arabic notes still read right-to-left. Arabic company names, file names and search keep
  working (`<bdi>` isolation and the Arabic-normalized search are unchanged).
- Tests: UI strings are asserted in English, the Arabic fixtures stay as Sheet data, and two checks were added
  (LTR layout, Notes direction).

### Upgrade notes
- UI-only change: no new scopes, no Script Properties, no Sheet changes. `clasp push` and a new deployment version are enough.

## V2 — CV / Cover Letter files (UI text below is as shipped: Arabic)

### Added
- Link CV and cover-letter files from one Drive folder to jobs. Links are stored in a new tab `Files`
  (`JobID | Type | FileId | Date`), created on the first link; several files per job, exact duplicates refused.
- Job cards: `CV` / `Cover Letter` buttons open the newest linked file of each type.
- Detail view: «الملفات» section listing the linked files (newest first, «خارج المجلد» for files that left the folder)
  and a form to link a file from the folder list or by pasting a Drive link / file ID.
- Server API: `getFiles(force)` and `linkFile(jobId, type, fileRef)`; Script Property `FILES_FOLDER_ID`;
  OAuth scope `drive.readonly`.

### Changed
- A forced Refresh also re-reads the files; if that fails, its error replaces the «تم تحديث القائمة» toast.
- Error code `EMPTY_TRACKER` is now `EMPTY_TAB`; empty-tab and missing-header messages name the tab.

### Security
- Drive shortcuts cannot be linked (new code `SHORTCUT`) and, like trashed files, are not offered in the folder list.
- File links and the «فتح المجلد في Drive» link are rendered only for `https` URLs on `google.com`.

### Upgrade notes
- Create the Script Property `FILES_FOLDER_ID`, then run a function once from the editor to grant `drive.readonly`
  before deploying the new version.

## V1 — job tracker UI (sanitized baseline)
- Status counters, filters / search / sort, job cards, detail view.
- Go / Skip / Clear write only the `Decision` cell, found by ID under a lock.
- Refresh button and a 60-second cache.
- Server and UI regression suites.
