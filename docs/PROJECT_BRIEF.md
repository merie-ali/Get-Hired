# Job Vacancies Web App — Project Brief (condensed)

Hand-off of a project designed and built in a chat with Claude: V1 and V2 exist, V3 is redefined (CV pipeline outside the app). Short always-loaded
rules: `CLAUDE.md`. This file: context, reasoning, original prompt. Code/comments/commits/docs in English; app UI in
English, left-to-right (it was Arabic RTL in V1/V2; changed afterwards, see `CHANGELOG.md`); explain things to the owner in Arabic.

## 0. Privacy — overrides everything

Tracked files (code, comments, tests, fixtures, docs, commit messages, screenshots) must hold **zero personal data**.
The owner wants even the first commit clean, because the repo may become public. Never write: Sheet / Drive folder / file /
script / deployment IDs, deployed URLs, the owner's name, e-mail, city, employer, CV or letter content, real job data, API
keys or tokens, real exports (CSV/XLSX/PDF/DOCX) or screenshots of real data.

| Value | Lives in |
|---|---|
| Drive folder ID | Script Property `FILES_FOLDER_ID` (code default `''`) |
| Sheet | not needed: container-bound (`getActiveSpreadsheet`) |
| `scriptId` | `.clasp.json` (git-ignored); repo has only `.clasp.example.json` |
| Time zone | `src/appsscript.json`; the owner decides the value, don't copy it into docs/tests |

Real-looking ID about to be committed → stop and tell the owner. Leaked key → revoke it first, clean history second (§10).

## 1. The project

Google Apps Script **Web App**, container-bound to the Sheet "Job vacancies" (tab **Tracker** = one job per row). The owner
uses an English, left-to-right, mobile-first UI instead of opening the Sheet. Deployed: **Execute as me, access only myself**. Stack:
`Code.gs` (V8), one `Index.html` (inline CSS + vanilla JS, no framework, no build), `appsscript.json`. The Google Sheet
"Job vacancies" is the **single source of truth** (no master file elsewhere). Its Tracker structure is still never altered,
because the CV pipeline and the app both depend on it (§12).

| Version | Scope | Status |
|---|---|---|
| V1 | counters, cards, filters/search/sort, detail view, Go/Skip/Clear (Decision only), Refresh + short cache | done, tested, deployed |
| V2 | CV / Cover Letter files from a Drive folder, linked via new tab `Files` | done, tested; ported onto the V1 baseline (§8 Step 1) |
| V2.1 | add a job by pasting its link; saved in the new tab `Inbox` (the CV pipeline turns Inbox rows into Tracker rows) | done, tested |
| V2.2 | change Status in the app; the Skip rule (Decision = Skip ↔ Status = Skipped) with an edit trigger; questions from Notes answered in the new tab `Answers` | done, tested with mocks |
| V3 | CV pipeline **outside the app** (§8 Step 2, §12); the app only gets an optional attach-form preselect | planned |

## 2. Non-negotiable rules

1. **Never use row numbers** (the owner sorts/filters the Sheet). Find rows by **ID**.
2. **Map columns by header name** from row 1, never by position.
3. **Decision** is `""`, `"Go"` or `"Skip"`; the server whitelists exactly these.
4. The app writes **two Tracker columns, `Decision` and `Status`**, one cell of one job at a time. Flow (`withJobRow_`): lock → read ID
   column → find row → read the row again and **re-check the ID** → write → return the job re-read from the Sheet. `LockService` always.
   **Skip rule** (`statusAfterDecision_`): Decision = Skip → Status = Skipped; Skip undone → Skipped becomes New, any other Status stays.
   Two writers apply it: `setDecision` (both cells in one call) and the edit trigger (edits by hand). Event-driven only: rows are never
   re-checked on load or when Status is edited, because the owner may change a Status on purpose after a Skip.
5. **Every other Tracker column is read-only**, `Notes`, `Package` and the owner's own column `My Input` included. Rows are never added,
   moved or deleted. Status is one of six values (server whitelist), and a write is refused if the cell changed since the page read it.
6. Tabs **Guide** (documentation) and **Archive** (finished jobs): never read, never write.
7. Never rename headers, reorder columns, change IDs or add columns in Tracker. New data → **new tabs** (`Files`, `Inbox`,
   `Answers`), appended after existing tabs.
8. Sheet content is **untrusted** (external job ads; also Drive file names). No `innerHTML`,
   `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`: `textContent`/DOM nodes only. Open only
   `https://` links with `rel="noopener noreferrer"`.
9. API keys only in Script Properties; never in client code or in any response to the client.
10. English UI text, left-to-right, responsive (mobile-first), light/dark following the device. Sheet values are shown as
    written: Arabic text (company names, Notes, file names) keeps its own direction through `<bdi>` / `dir="auto"`.
11. Ambiguity → **choose the simplest option, don't ask** (owner's standing instruction).
12. Server reads with `getDisplayValues()` (no `Date` objects reach the client); Match % parsed to a number.

## 3. Data model

**Tracker** (row 1 = header; A..Q in this order, but code must not depend on order; further columns such as the owner's `My Input` are ignored):
`ID | Title | Category | Company | Location | Work Mode | Salary | Source | Job URL | Apply URL | Date Found | Match % | Hard Stop | Decision | Status | Package | Notes`

| Field | Handling |
|---|---|
| ID | `J001`…, stable, never reused; regex `^[A-Za-z0-9._-]{1,40}$`; rows without ID skipped; duplicate ID blocks writes |
| Title, Category, Company, Location, Work Mode, Salary, Source | free text, untrusted |
| Job URL | link only if valid `https://`; if the cell shows a label but has a hyperlink, use the rich-text link (`getRichTextValues().getLinkUrl()`; failure never breaks loading) |
| Apply URL | link **or** text like `SAME (Apply button on the Job URL page)`; link only if it starts with `https://`, else no button |
| Date Found | real date shown `yyyy-mm-dd`; read as display text; sorts as text; empty last |
| Match % | `"85"`, `"85%"`, `"85,5"` → number, else `null` (shows `—`, sorts last, fails any min-Match filter > 0) |
| Hard Stop | empty = none; starts with `To confirm:` (case-insens.) = a **question**, not an exclusion (`hardStopKind='confirm'`, blue badge); else possible exclusion (`'stop'`, red badge) |
| Decision | `""`/`Go`/`Skip`; writable |
| Status | New, Needs Input, Ready, Applied, Closed, Skipped; writable (a strict dropdown in the Sheet, the same six values in `CONFIG.STATUSES` and `KNOWN_STATUSES`); unknown values still get a counter, empty → "— None —"; `Needs Input` = yellow badge |
| Package | free text, read-only |
| Notes | read-only, mostly Arabic. **Open questions for the owner, one per line:** `Q1: …`, `Q2: …`; numbers are per job and never reused; empty = no questions. A line is a question if it matches `^\s*Q(\d+)\s*[:：.)]\s*(.+?)\s*$`; everything else is "other notes", shown unchanged (an optional score prefix like `T50 M26 D5.` = **T**asks / **M**inimum requirements / **D**ifferentiators also gets chips) |

Job object to the client: one key per field (`id,title,category,company,location,workMode,salary,source,jobUrl,applyUrl,
dateFound,match,hardStop,decision,status,pkg,notes`) + `hardStopKind` + `otherNotes` (Notes without the question lines) +
`questions: [{qid, text, answer, answeredOn, state}]` with `state` = `open` (in Notes, no answer), `answered` (in Notes, with an
answer; still editable) or `resolved` (only the `Answers` row is left; history, with the stored question text).

**`Files`** (V2, created on first link): `JobID | Type | FileId | Date`; append-only; `Type` ∈ {`CV`,`Cover Letter`}; Date is a
real date formatted `yyyy-mm-dd`; several files per job; exact duplicates (job+type+file) refused; no unlink in the UI.

**`Inbox`** (job links, created on first link): `Date | URL`; append-only; `URL` is a plain-text `https://` link. A link that is
already in `Inbox` or in Tracker (`Job URL` / `Apply URL`, also the hyperlink behind a label) is refused; links are compared
without the host's case, the `#fragment` and a trailing slash, but a different query string is a different link. Extra columns
added later (for example `JobID`) are respected. **The app never adds a Tracker row**: new rows and their IDs belong to the CV
pipeline, which processes the Inbox and may mark or delete the rows it has handled.

**`Answers`** (created on the first answer): `JobID | QID | Question | Answer | Answered On`; one row per (JobID, QID). The app appends
rows and updates `Answer` + `Answered On`; `Question` is written once, with the first save. An empty answer clears both cells and
keeps the row. Rows are never deleted, so nothing moves when a job goes to `Archive`. If a key appears twice, the **lowest row of the tab**
(the newest) is the one read and updated. `Question` and `Answer` are plain-text cells (`@`): `=1+1` is stored as typed.

## 4. Server (`Code.gs`)

Layout: 1 CONFIG + `MSG` (English) · 2 `doGet` · 3 public API · 3b edit trigger and editor functions · 4 Tracker domain · 5 Files domain · 5b Inbox domain · 5c questions and answers · 6 generic Sheet helpers ·
7 cache · 8 response/error helpers · 9 extension notes (the V3 chat notes in the code comments are obsolete). Names ending in `_` are private.

**Public API** — every function returns `{ok:true,…}` or `{ok:false, code, error}` (`error` = safe English text):

| Function | Returns | Notes |
|---|---|---|
| `getJobs(force)` | `{jobs, answersError, fetchedAt, cached}` | 60 s cache; `true` bypasses it. `answersError` = why `Answers` could not be read (`''` = fine); the jobs are returned anyway |
| `setDecision(jobId, decision)` | `{job}` | rule 4, with the Skip rule under the same lock; cache cleared in `finally` on **every** attempt, even failed |
| `setStatus(jobId, newStatus, expectedCurrent)` | `{job}` | writes that one cell. The cell no longer holds `expectedCurrent` → nothing written, `{ok:false, code:'STALE', reason:'stale', current, job}` |
| `saveAnswer(jobId, qid, text)` | `{questions}` | trimmed, ≤ 4000 characters (longer is rejected, not cut); empty clears. The `Qn` line is no longer in Notes → nothing written, `{ok:false, code:'GONE', reason:'gone', job}`. Never writes Notes or Status |
| `getFiles(force)` (V2) | `{links, folder:{url,files[]}, fetchedAt, cached}` | `links[]={jobId,type,fileId,date,name,url,inFolder}`; missing `Files` tab → `[]`, reading never creates it |
| `linkFile(jobId, type, fileRef)` (V2) | `{link}` | flow below |
| `addJobLink(url)` | `{link:{date,url}}` | validate (one `https://` link, real host name, no IP / `user@` / spaces, ≤ 2000 chars; rejected, never "fixed") → lock → refuse if Tracker already has it (read-only) → create `Inbox` on first use → refuse if already queued → append `Date | URL` (URL cell formatted as plain text). Tracker is only read; no cache involved |

**Edit trigger and editor functions** (public names, because the editor's Run menu hides `_` functions; the page never calls them; they
throw instead of returning `{ok:false}`, so a failure shows in the editor and in Executions):
- `installTriggers()`: installs one installable edit trigger for `onTrackerEdit`; idempotent; the owner runs it once.
- `onTrackerEdit(e)`: only Tracker, only edits that include the `Decision` column, never row 1. Reads the live values of the edited rows
  under the lock (never `e.value`: it is empty for a paste or a fill-down) and writes only the Status cells that change. The edit event is
  the one place where rows are identified by position; the ID is re-checked before each write and rows without an ID are skipped.
  Script writes never fire it, which is why `setDecision` applies the rule itself. A trigger runs the latest **pushed** code.
- `reconcileSkipped()`: manual backfill, Decision = Skip → Status = Skipped; returns and logs the count; never automatic.

`doGet` serves `Index` with a title and `addMetaTag('viewport','width=device-width, initial-scale=1')`. `run_(fn)` wraps every
public function: `appError_(code,msg)` → `{ok:false,code,error}`; anything else is logged and returned as `UNEXPECTED` with a
generic message (no internals leak). Codes: `NO_SS NO_TRACKER EMPTY_TAB MISSING_HEADER BAD_ID BAD_DECISION NOT_FOUND DUPLICATE
ID_CHANGED BUSY UNEXPECTED` + V2 `NO_FOLDER BAD_TYPE BAD_FILE_REF NO_FILE FILE_TRASHED SHORTCUT NOT_IN_FOLDER DUP_LINK` + job links `BAD_URL DUP_URL`
+ Status and answers `BAD_STATUS STALE BAD_QID BAD_ANSWER GONE`.

**Mechanisms to preserve**
- `getContext_(sheet, fields)`: row 1 → header→index map; `MISSING_HEADER`/`EMPTY_TAB` (English, naming the tab); first duplicate header wins.
  Used for Tracker, Files, Inbox, Answers.
- `findRowById_` reads only the ID column; explicit `NOT_FOUND`/`DUPLICATE`.
- `withJobRow_(id, fn)` is the one write flow for a job (`setDecision`, `setStatus`, `saveAnswer`); `freshJob_` is what they return.
- `attachQuestions_` never throws: a broken `Answers` tab must not hide the jobs or turn a finished write into an error.
- Whitelist validation (`normalizeId_`, `normalizeDecision_`, `normalizeStatus_`, `normalizeFileType_`): reject, never "fix".
- Lock: `getScriptLock().tryLock(10000)`, failure → `BUSY`; writes only under the lock.
- Cache (`CacheService`): keys `tracker:jobs:v2` (bump it when the job object changes), `files:v1`; TTL 60 s (direct Sheet edits show within a minute); values in
  **30,000-char chunks** (100 KB limit, Arabic = 2–3 bytes/char), never splitting a surrogate pair; expired chunk = miss;
  cache errors never break a request. A miss reads **and fills under the same lock a write uses**, otherwise a slow read could
  re-cache pre-write data; no lock → answer uncached.
- `getOrCreateTab_(name, headers)`: creates after all tabs, bold frozen header, only if missing/empty; a tab with wrong headers
  → `MISSING_HEADER`, nothing written.

**`linkFile` order (validate everything before the first write):** (1) validate job ID, type, `fileRef` — a bare ID
`^[A-Za-z0-9_-]{10,100}$` or an `https://drive|docs.google.com/…/d/<id>` or `…/open|uc?id=<id>` URL, ≤ 2000 chars · (2) lock
(`BUSY`) · (3) job exists in Tracker (read-only) · (4) folder from Script Property `FILES_FOLDER_ID` (fallback
`CONFIG.FILES.FOLDER_ID = ''`), `NO_FOLDER` on Drive error · (5) file exists, not trashed, not a Drive shortcut (`SHORTCUT`: it
may point outside the folder), **direct child of the folder** (no sub-folders) · (6) `getOrCreateTab_('Files')`, `getContext_`, refuse duplicates, append one row sized to the last
column, set Date format, flush · (7) return link (`name`,`url` from Drive, `inFolder:true`); `finally`: clear `files:v1`, release
lock. Guarantees: Tracker never written (tests compare snapshots); Drive read-only (never create/move/rename/share); the
folder is listed **once** (the first ≤ 300 direct children Drive returns, skipping trashed files and shortcuts, then
sorted newest first) and names/URLs come from that listing; links whose file left the
folder return `inFolder:false` with no name.

**Manifest:** `timeZone` (owner), `runtimeVersion V8`, `exceptionLogging STACKDRIVER`, `webapp {executeAs USER_DEPLOYING,
access MYSELF}`, scopes: `spreadsheets.currentonly` (V1) + `drive.readonly` (V2) + `script.scriptapp` (V2.2, only to install the edit trigger); no external-request scope is needed. After any
scope change the owner runs a function once from the editor to re-authorize, then deploys a new version. The app runs "as me",
so the owner's account needs access to the Drive folder.

## 5. Client (`Index.html`)

One file, inline CSS, one `'use strict'` IIFE.
- `state = {jobs, byId, loaded, loading, fetchedAt, cached, filters, sort, saving:Set, openId}`.
- `Api`: the only `google.script.run` caller; promise wrapper that **always resolves** `{ok,…}` (transport failure or malformed
  response → English error).
- `h(tag,{cls,text,auto,attrs,on},kids)` builds DOM with `textContent` only; `auto:true` wraps text in `<bdi>`.
  `safeHttpsUrl` (https only, no whitespace, `new URL`); `linkEl` adds `target=_blank rel="noopener noreferrer"
  referrerpolicy=no-referrer`.
- **Home:** Status counters (All first; click toggles the Status filter and syncs the select; `Needs Input` highlighted) →
  filter panel (collapsed on mobile, open on desktop; badge counts active filters; reset button) → sort → count line
  (`Showing N of M jobs`) → cards grid (1/2/3 columns). The second counter, **"Needs my answer"**, is not a Status: it counts jobs with
  an open question, toggles the filter `needsAnswer` and combines with the Status filter.
- **Filters** (client-side): Status, Category, Work Mode, Decision (all/none/Go/Skip), Hard Stop (all/yes/no), min Match %,
  search. **Search:** lower-case + Arabic normalization (strip diacritics/tatweel, `أإآ`→`ا`, `ى`→`ي`); split on spaces; **all
  tokens** must appear in `Title + Company + Notes`. **Sort:** Match % desc (default)/asc, Date Found desc/asc; null/empty always
  last; tie-breakers: the other key, then ID numerically.
- **Card:** title (opens detail), company, chips (Location, Work Mode, Salary), Match % + bar, badges (red Hard Stop / blue To
  confirm / Status, yellow for Needs Input), buttons "Open job" (primary; disabled with hint without a valid https Job URL),
  "Apply" (only if Apply URL is https), "Details", Decision segmented Go/Skip/Clear (Clear disabled when empty), Status dropdown.
- **Detail:** `<dialog>` (full-screen on phones, centered on desktop; Esc, ✕, backdrop-click on desktop). All 16 fields (ID…
  Package) as `dt/dd`, valid URLs as links, Hard Stop callout (red "Possible exclusion (Hard Stop)" / blue "Question awaiting your
  confirmation — not an exclusion"), score chips, "Other notes" (collapsed; missing when empty; `dir="auto"`: Arabic notes render RTL, English LTR; leading `T50 M26 D5.` isolated LTR), Decision buttons, and an
  `.ext` container for extensions. The toast moves into the open dialog so it stays above the modal.
- **Decision flow:** ignore if unchanged; if a save/refresh is running → "please wait"; mark saving (card `.busy`, buttons
  disabled); call `setDecision`; **update the UI only from the returned job**; on error show the server message and change
  nothing; restore focus via `data-fk`.
- **Status flow:** no confirm dialog. The new value is shown at once, `setStatus(id, new, old)` is called, and the old value comes back with an
  error toast if it fails; a stale refusal brings the fresh job. `Applied` / `Closed` show the hint that the job stays in Tracker until the
  assistant moves it to Archive. An empty or unknown Status is shown as a disabled option. One write at a time (`state.saving`).
- **Refresh:** `getJobs(true)`, spinning disabled button, "Last read from the sheet: HH:MM (cached)" line, toast on
  success; a failed refresh keeps the old list + error toast; blocked while a save is in flight.
- **States:** loading (spinner, controls hidden), load error + retry, empty Tracker, empty filter result + reset. An exception
  in a handler must never leave the page stuck on "loading".

**Extension points (V2 and later plug in here, not into the core):**
`Hooks = {cardActions:[], badges:[], detailTop:[], detailSections:[], onLoad:[]}` — `cardActions(job,rowEl)` adds card buttons;
`badges(job,wrapEl)` adds badges (card and dialog); `detailTop(job,bodyEl)` adds a section right below the dialog's buttons;
`detailSections(job,containerEl)` adds a dialog section; `onLoad(force)` loads extra data and may return a
`Promise<string|null>` (error message or null) — on a forced Refresh a reported error replaces the plain "refreshed" toast.
Hooks run in try/catch; `refreshDetail()` re-renders the open dialog. Future UI additions go through these hooks too.

**V2 client module (Files):** `Files` state = `byJob` Map (jobId → links in Sheet order, last = newest), `folderFiles`,
`folderUrl`, `loaded`, `error`. `Files.load(force)` resolves `null` or an error string, never rejects, never toasts.
First-load failure → jobs still work; the Files section shows the error + Retry; a later failed refresh keeps the files on
screen. Cards show `CV` / `Cover Letter` buttons only when linked, opening the **newest** of each type. Detail "Files":
linked files newest first (type chip, name link, date, "outside folder" mark if `inFolder:false`) + attach form: Type select,
select of the folder's files, `dir=ltr` input for a Drive link/ID, button "Link file to job", hint (add the file to the folder
in Drive, then Refresh), link to open the folder. **A pasted value wins over the dropdown** and is sent as typed; empty input →
error toast, no call; button locked while saving (double-click = one request); form rebuilt empty after success. **Safe link:**
use the server `url` only if `https` on a `*.google.com` host, else rebuild `https://drive.google.com/open?id=<validated id>`,
else show the name unlinked. The "open folder" link is shown only under the same https + `*.google.com` rule. On phones the file row shows type + date first, name below.

**Job links module:** `<form id="addJob">` at the top of `<main>`, outside `#controls`, so it also works when the list fails to
load: one text box (`dir=ltr`), "Add job", and a hint that the link goes to the `Inbox` tab. It wires itself and uses only `Api`,
`toast` and `T` from the core. Client check: `safeHttpsUrl` on the trimmed text, else an error toast and no call. Then
`addJobLink(text as typed, trimmed)`; the server validates again. One request at a time (button disabled while saving; Enter twice =
one request). Success clears the box and toasts "Link added to the Inbox tab."; any error keeps the text and shows the server message.
The list is not reloaded: the job shows up after the pipeline has processed the Inbox into Tracker.

**Questions module:** registers in `badges` (count of open questions) and `detailTop`. "Questions for you": one block per question with a
`dir="auto"` textarea and Save (enabled only when the text differs from the saved answer); the line below says "Not saved yet" or "Saved,
waiting for Claude". "Answered earlier (n)" = `resolved` answers, collapsed, read-only. Typed text lives in `Drafts` (by `jobId:qid`), so it
survives re-renders, closing the dialog, Refresh and a failed save; `refreshDetail` also restores focus and caret. If the question left
Notes before the save, the text stays visible in a "Not saved" box until it is discarded. `answersError` is shown above the questions and
replaces the "refreshed" toast. Collapsed blocks remember that they were opened (`state.unfolded`).

**Bugs found and fixed — keep them fixed**
- `restoreFocus` moves focus only when the re-render dropped it: a save that ends while the owner is typing in another box must not steal it.
- Bidi (found while the UI was RTL): English text in RTL cards was left-aligned and `Match %` rendered as `% Match` → `<bdi>`
  isolation (`auto:true`, `setBidiText` for dialog title/company), LTR isolation of the Notes score lead. The UI is LTR now, so
  the label tricks (`<bdi dir="ltr">Match %</bdi>`, `&lrm;` in sort options) are gone, but the `<bdi>` isolation stays for Arabic
  Sheet values, and Notes use `dir="auto"`.
- Toast text: compute the message first, then append the job ID (a ternary/`+` precedence bug showed the wrong text).
- Production gets the viewport meta from `doGet`; tests must inject it into a temp copy of the page.
- On mobile the dialog is full-screen, so backdrop-click-to-close is desktop-only.
- The "refreshed" toast must not hide a Files error → await the hooks' promises before choosing the toast.
- Touch targets ≥ 44 px; no horizontal overflow at 390 px.

## 6. Testing

Two suites, fake data only (`Company 7`, `CV - Jane Doe.pdf`, a made-up city), in `tests/`, not in the Apps Script project.
- **Server** (`node tests/server.test.js src/Code.gs`, ~82 tests): `Code.gs` runs in a Node `vm` with in-memory mocks —
  `SpreadsheetApp` (Tracker; a **Guide** tab behind a `Proxy` that counts any access; optional `Files` tab; `insertSheet`,
  `getNumSheets`; rich-text links), `CacheService` (rejects values > 100 KB), `LockService`, `PropertiesService`, `Session`,
  `Utilities`, `DriveApp` (folders, parents, trashed), `console`. Covers: header mapping (reordered/extra columns, missing
  header → English error); Match %/Hard Stop parsing; rich-text link fallback; whitelists (IDs, decisions, types, file refs);
  `setDecision` writes exactly one cell (plus Status when the Skip rule applies), survives re-sorting, re-checks the ID, handles `DUPLICATE`/`NOT_FOUND`/`ID_CHANGED`,
  never touches other columns or Guide, clears the cache even on failure; `BUSY`; lock always released; cache (chunking over
  100 KB, emoji pairs intact, expiry, force, invalidation); no internals leaked; V2: `getFiles` never creates the tab, `linkFile`
  happy path, every refusal leaves the spreadsheet unchanged, Tracker snapshot equality, 300-file cap, Script Property
  override, Drive down ≠ V1 broken, shortcuts refused and (like trashed files) kept out of the picker — the Drive mock
  returns both from `folder.getFiles()` on purpose; job links: `addJobLink` creates `Inbox` once and appends one row, only the
  `Inbox` tab is written (never Tracker or Guide), ordinary links accepted, non-https / IP / `user@` / spaces / over-long / non-string
  rejected with nothing written, duplicates (in `Inbox`, or in Tracker via `Job URL`, `Apply URL` or the hyperlink behind a label)
  refused, `BUSY`, lock released after every outcome, extra or reordered `Inbox` columns respected, missing `URL` header named, no Drive needed; Status: one cell, whitelist, stale value refused;
  Skip rule on both paths (app; trigger with typing, paste, Delete, whole rows and columns, header row, other columns and tabs, a later
  manual Status kept); `installTriggers` idempotent; `reconcileSkipped` count; questions: Notes parsing, the three states, upsert, clearing,
  `gone`, duplicate rows, formulas / markup / Arabic round-trip, missing tab or header. The Sheet mock turns `=…` into a formula unless the
  cell is plain text, and refuses ranges outside the grid. *Gotcha:* arrays from the `vm` realm fail `deepStrictEqual` → compare via `JSON.stringify`.
- **UI** (`node tests/ui.test.js src/Index.html tests/screens`, ~54 tests): headless Chrome via Playwright with a **stubbed
  `google.script.run`** (`addInitScript` Proxy supporting `withSuccessHandler/withFailureHandler`; answers from `window.__srv`
  with switches `failNext`, `failIds`, `failFilesNext`, `failLink`, `delay`; logs every call in `window.__calls`). Covers:
  loading → cards; counters and default sort; XSS payloads never become markup; https-only links with `rel`; badges; every
  filter + combinations + Arabic search + reset; all sorts; empty states; Go/Skip/Clear call only `setDecision(id,value)` and
  update from the returned job; busy lock and failed-save toast; detail view (16 fields, Notes, chips, callouts, closing);
  Refresh forces a re-read; load error + Retry; mobile layout (no overflow, `lang=en dir=ltr`, title left of Refresh, 44 px, filter toggle); Notes direction follows the text (Arabic RTL, English LTR); no HTML-string APIs in
  the source; V2: files load once with jobs, newest-per-type buttons, Files section, linking, pasted link wins, empty input,
  refusals, double-click guard, hostile file names/URLs, folder-link host check, Files failure ≠ jobs broken (+ Retry), Refresh re-reads files, mobile; job links: the form shows even when the list fails, a valid link is sent
  once as typed (Enter works, nothing else is called), non-https text never reaches the server, server refusals keep the text and unlock the
  button, double click = one request, the pasted text never becomes markup, mobile layout (top of the page, one row, 44 px); Status: the same
  six values as in `Code.gs`, optimistic change, rollback, stale value; questions: badge, filter, direction, save / edit / clear, typed text
  surviving re-renders and failures, question gone, history, markup as text, unreadable `Answers` tab, mobile.
  Screenshots (mobile/desktop × light/dark) go to the git-ignored `tests/screens/` and are reviewed by eye.
  Setup and commands: `TESTING.md` (`npm install`, `npm test`; `playwright-core` drives the installed Chrome, override
  with `CHROME_PATH`).
- **Done = both suites green + screenshots checked.**

## 7. Deployment and updates

Manual: Sheet → Extensions → Apps Script → paste the 3 files (enable "Show appsscript.json manifest file") → Deploy → New
deployment → Web app → Execute as **Me**, access **Only myself** → authorize. Update: Deploy → Manage deployments → pencil →
**New version** → Deploy (URL unchanged). Pre-check from Deploy → Test deployments (`/dev` URL: latest saved code, owner only).

clasp (recommended): `npm i -g @google/clasp && clasp login` (enable the Apps Script API first) · `clasp clone <SCRIPT_ID>
--rootDir src` (creates git-ignored `.clasp.json`) · `clasp push` (pushes `src/` only; **overwrites** the remote project) ·
`clasp deployments` · `clasp deploy -i <DEPLOYMENT_ID> -d "vX.Y"`. Commands change between versions: check `clasp --help`. The
repo is the source of truth: never edit in the browser editor; if it happened, `clasp pull` first.

Layout: `src/` (Code.gs, Index.html, appsscript.json) · `tests/` · `TESTING.md` · `package.json` · `docs/PROJECT_BRIEF.md` ·
`CLAUDE.md` · `README.md` · `CHANGELOG.md` · `.clasp.example.json` · `.gitignore` (at least `.clasp.json`, `.clasprc.json`, `.env*`, `node_modules/`,
`tests/screens/`, `reference/`, `*.csv`, `*.xlsx`, `*.pdf`, `*.docx`).

## 8. Roadmap — the migration plan the owner chose

The **first pushed commit is sanitized V1**; V2 and V3 are developed on top, so no private data is ever in history.

**Step 0 — clean V1 baseline.** Take the V1 files the owner provides → remove personal data (the Sheet ID in the `Code.gs`
header comment; anything matching §0; agree on `timeZone` with the owner — it only hints at a region, changing it changes date
formatting) → create the skeleton of §7, add this brief and `CLAUDE.md` → recreate the V1 tests with fake data and make them
pass → run §10 → commit `feat: V1 job tracker UI (sanitized baseline)` with the GitHub no-reply author. Repo stays **private**.

**Step 1 — V2 on top of V1 (separate commits).** (1) Refactor without behavior change: `getContext_(sheet, fields)` takes a fields
map; cache helpers take a key (`cachedRead_(key, force, readFn)`, `cacheGet_/cachePut_/cacheClear_`); add `getOrCreateTab_`; V1
tests stay green. (2) Server: `CONFIG.FILES` (`FOLDER_ID:''`, `FOLDER_PROP:'FILES_FOLDER_ID'`), V2 messages, `getFiles`, `linkFile`,
Files helpers, `drive.readonly` scope. (3) Client: `Api.getFiles/linkFile`, `Hooks.onLoad` (called from `loadJobs`, Promise-aware
Refresh toast), `linkEl(…, auto)`, Files module + CSS. (4) V2 tests (§6). (5) README: "create Script Property `FILES_FOLDER_ID`".

**Step 2 — V3 CV pipeline (outside the app).** No chat inside the app, no `ANTHROPIC_API_KEY`, no `Chat` tab, no `UrlFetchApp`,
no new manifest scope.
- The pipeline runs from a Claude project through the `cv-pipeline` skill, not from Apps Script.
- Input: Tracker jobs whose Decision is `Go`.
- Output: three files per job, saved **flat** (no sub-folders) in the CV Drive folder, named
  `<ID>-<Position>-<Company>_Long.docx`, `<ID>-<Position>-<Company>_OnePage.docx`, `<ID>-<Position>-<Company>_Design.pdf`.
- App side, optional and later: in the attach form, preselect folder files whose name starts with `<ID>-`. Still read-only Drive,
  still linking only via `linkFile`.

## 9. Decisions, reference material, assumptions

- **Owner decisions:** mobile-first, light/dark by device, UI language Arabic RTL at first and **English LTR since the language change** · V1 → V2 (after the Drive folder
  was supplied) → V3 (CV pipeline) · short 60 s cache + forced Refresh · files picked from the folder list or pasted as link/ID, several per job,
  newest per type on cards · Drive strictly read-only · move to Claude Code + GitHub with a sanitized V1 baseline; private repo while
  developing; if ever public, publish a **fresh audited history** (never flip a messy private repo).
- **Reference:** V2 was ported from a sanitized copy of the original implementation (3 files + suites, 43 server + 31 UI
  tests), kept only in the git-ignored `reference/`. Beyond it, the port refuses Drive shortcuts, skips trashed files and
  shortcuts in the picker, and host-checks the folder link. Any other copy of the original may still hold real IDs (Sheet ID
  in the header comment, Drive folder ID in `CONFIG.FILES.FOLDER_ID`): **never copy them into tracked files.**
- **Assumptions (keep unless changed):** cards show the newest file per type, the dialog lists all · no unlink in V2 · picker lists
  ≤ 300 files (paste a link for older ones) · known statuses are listed even at count 0 · "To confirm:" Hard Stop = question, not
  exclusion · the Notes score prefix is optional (absent → plain Notes).

## 10. Hygiene checklist (before every commit/push)

1. Keep `~/.forbidden.txt` **outside the repo**, one sensitive literal per line (Sheet/folder/script IDs, name, e-mail, city). Run
   `git grep -nIF -f ~/.forbidden.txt` (working tree) and `git rev-list --all | xargs git grep -nIF -f ~/.forbidden.txt` (history):
   both must print nothing. Put the first in `.git/hooks/pre-commit`.
2. Author: `git config user.name "<pseudonym>"`, `user.email "<id>+<user>@users.noreply.github.com"`; enable "Block command line
   pushes that expose my email".
3. Enable secret scanning + push protection.
4. Fixtures: invented values only; screenshots git-ignored.
5. Leak → revoke/rotate keys now; `git filter-repo` or a fresh repo for history. A Drive folder ID isn't a password, but it becomes
   a credential if the folder is shared with "anyone with the link". Don't publish the Web App URL / deployment ID either.

## 11. Working with the owner

Small commits (`feat:`/`fix:`/`test:`/`docs:`/`refactor:`), one feature per branch, tag each released version · run both suites
before any `clasp push`; check UI changes visually (mobile + desktop, light + dark) · simplest design that satisfies §2; no new
dependencies or build step without asking · never touch the owner's real Sheet/Drive/live deployment unless asked; use fake data ·
update this file in the same commit that changes described behavior.

## 12. Contract with the CV pipeline

The pipeline (a Claude project using the `cv-pipeline` skill) and this app share the Sheet and one Drive folder. Changing any of
the items below breaks one side, so change them on both sides together. Placeholders only; real values live in Script Properties.

- **Tracker headers (row 1, exact text):** `ID | Title | Category | Company | Location | Work Mode | Salary | Source | Job URL |
  Apply URL | Date Found | Match % | Hard Stop | Decision | Status | Package | Notes`. Never renamed or reordered by either side; IDs
  are stable (`J001`, …).
- **Who writes Tracker.** App: `Decision` and `Status`, single cells of existing rows. Assistant project (CVs Optimizer): new rows and IDs,
  `Status`, `Notes`, `Package` and the other columns, **never `Decision`**. Both write `Status`, so each side re-reads the cell before writing.
- **Decision values:** `""`, `Go`, `Skip`, set only by the owner (in the app or in the sheet). The pipeline picks up jobs with `Go`.
- **Status values:** `New`, `Needs Input`, `Ready`, `Applied`, `Closed`, `Skipped` (strict dropdown in the Sheet).
- **Skip rule:** `Decision = Skip` sets `Status = Skipped`; when the Skip is undone, `Skipped` becomes `New` and any other Status stays.
  The app applies it in its own writes, the edit trigger in edits by hand. Writes through the Sheets API fire no trigger.
- **`Notes` format:** only open questions for the owner, one per line, no line break inside a question: `Q1: …`, `Q2: …`. Numbers are per job
  and never reused, also after a question was removed (the number is the key in `Answers`). Empty = no questions. The app never writes `Notes`.
- **`Answers` tab headers:** `JobID | QID | Question | Answer | Answered On`, one row per (JobID, QID), written only by the app
  (`saveAnswer`). The assistant reads it, uses a non-empty `Answer` as the owner's confirmed fact, then removes the used `Qn` line from
  `Notes`; it never edits or deletes `Answers` rows. An empty `Answer` = not answered. If a key appears twice, the lowest row wins.
- **`Archive` tab:** the Tracker headers plus `Archived On`; `Status` there is `Applied`, `Interview`, `Rejected` or `Unavailable`. Only the
  assistant moves finished rows there. The app neither reads nor writes it.
- **Columns the app does not use** (for example the owner's `My Input`) may exist after the 17 headers; it ignores them.
- **CV folder:** one flat Drive folder, ID in Script Property `FILES_FOLDER_ID` (`<FOLDER_ID>` in docs). The app reads it with
  `drive.readonly` and links only direct children. File names: `<ID>-<Position>-<Company>_Long.docx`, `_OnePage.docx`,
  `_Design.pdf`.
- **`Files` tab headers:** `JobID | Type | FileId | Date`, written only by the app (`linkFile`); `Type` ∈ {`CV`, `Cover Letter`}.
- **`Inbox` tab headers:** `Date | URL`, written only by the app (`addJobLink`), one appended row per pasted job link. The app never
  creates Tracker rows or IDs; the pipeline reads the Inbox and creates them. **The `cv-pipeline` skill's "who writes" entry must
  list `Status`, `Answers` and `Inbox` as well** (it lives outside this repository).
- New data → new tabs; the `Guide` tab is never touched.

## Appendix — the original V1 prompt (verbatim; only the Sheet ID → `<SHEET_ID>` and the time zone → `<TIME_ZONE>` were replaced; two lines were later edited to match the decisions above: the "mirrors a master file" sentence was removed and the V3 line was replaced)

```text
You are an expert Google Apps Script developer. Build a Web App interface for a Google Sheet that tracks job openings, so I can work with the data through a UI instead of opening the Sheet directly. Implement VERSION 1 ONLY now, but structure the code so versions 2 and 3 can be added later without a rewrite.

## Context
- The file is a Google Sheet named "Job vacancies" (ID: <SHEET_ID>). Use a container-bound script (Extensions > Apps Script) with SpreadsheetApp.getActiveSpreadsheet().
- Tab "Tracker": row 1 is a fixed header; each following row is one job (currently 27). Columns A..Q in order:
  ID | Title | Category | Company | Location | Work Mode | Salary | Source | Job URL | Apply URL | Date Found | Match % | Hard Stop | Decision | Status | Package | Notes
- ID (J001, J002...) is stable and never reused. It is the row key. Never rely on row numbers, because I may sort or filter the Sheet.
- Date Found is a real date (displayed yyyy-mm-dd); Match % is a number. Prefer getDisplayValues() on the server so no Date objects reach the client, and parse Match % to a number.
- Decision: empty, "Go" or "Skip". I set it myself. Status: New, Needs Input, Ready, Applied, Closed, Skipped. Status is maintained elsewhere, so the UI must not write it. *(Original wording; superseded: the app writes Status since V2.2.)*
- A non-empty Hard Stop means a possible exclusion. If it starts with "To confirm:", it is a question needing my confirmation, not an exclusion.
- Notes is mostly Arabic and starts with a score breakdown like "T50 M26 D5." (tasks / minimum requirements / differentiators).
- Job URL is a link. Apply URL may be a link or a text such as "SAME (Apply button on the Job URL page)", so only render it as a link if it starts with https://.
- The tab "Guide" is documentation. Do not touch it.
- Never rename headers, reorder columns, change IDs, or add columns to Tracker. Any new data goes into NEW tabs.

## Version 1 (build now)
1. Home screen: counters by Status, then a job list as cards (mobile-first), sorted by Match % descending by default.
2. Filters and search: Status, Category, Work Mode, minimum Match %, Decision (empty / Go / Skip), has Hard Stop (yes/no), and free-text search over Title, Company and Notes. Sort by Match % or Date Found.
3. Job card: title, company, location, work mode, salary, Match %, a red badge for Hard Stop, a yellow badge for Status "Needs Input", and buttons to open the job and apply links.
4. Detail view: all fields and the full Notes.
5. Buttons Go / Skip / Clear write ONLY to the Decision column. Write by ID: read column A, find the row, re-check that the ID still matches, write, and return the updated job. Use LockService. Accept only "Go", "Skip" or empty on the server.
6. Refresh button. Short CacheService caching, invalidated on every write.

## Technical and security requirements
- Files: Code.gs, Index.html (HtmlService; CSS and JS may be inlined or included) and appsscript.json (timeZone <TIME_ZONE>, minimal OAuth scopes).
- Deploy as Web App: Execute as me, access only myself.
- Arabic RTL UI, responsive, readable font, light/dark following the device. Technical terms and field values stay in English. *(Original wording; superseded: the UI is now English LTR.)*
- Sheet content is untrusted (it comes from external job ads): never inject it with innerHTML; use textContent; open only https:// links with rel="noopener noreferrer".
- Map columns by header name read from row 1, not by hard-coded column numbers.
- Small server functions (getJobs, setDecision), clear Arabic error messages, a loading state and an empty-list state. *(Original wording; messages are English now.)*

## Later (do NOT implement now, but leave a clean place for them)
- V2: CV and cover-letter files: a Drive folder plus a new tab "Files" (JobID, Type, FileId, Date) to link files to jobs and open them from the job card.
- V3: (redefined after this prompt was written; see §8 Step 2 and §12) a CV pipeline outside the app. The original idea, a chat with Claude inside the UI, was dropped.

## Deliverables
- Complete, copy-ready files.
- Step-by-step deployment (Extensions > Apps Script > Deploy > New deployment > Web app) and how to update the deployment after edits.
- A short test checklist: set Go on one job and confirm only its Decision cell changes; apply filters; test on mobile.
- List any assumptions you made at the end. If something is ambiguous, choose the simplest option instead of asking.
```
