/**
 * Job vacancies — Web App  |  VERSION 2  (V1 job UI + V2 CV / cover-letter files + job links)
 * -----------------------------------------------------------------------------
 * Container-bound script for the Google Sheet "Job vacancies".
 *
 * Rules this file enforces:
 *   - Tracker columns are located by the header text in row 1, never by position.
 *   - Rows are located by ID, never by row number (the Sheet may be sorted or filtered).
 *   - In Tracker only two columns are ever written, one cell at a time: Decision ("Go", "Skip" or empty) and
 *     Status (one of CONFIG.STATUSES). Every other column is read-only; "Guide" and "Archive" are never touched.
 *   - Decision = Skip sets Status = Skipped, and undoing the Skip sets it back to New (statusAfterDecision_).
 *     The app applies the rule when it writes Decision; an installable edit trigger applies it to edits made by hand.
 *   - Tracker headers, column order and IDs are never changed; no columns are added.
 *   - V2 data lives in a NEW tab "Files" (JobID | Type | FileId | Date). The app only appends rows to it.
 *   - Job links pasted in the UI go to a NEW tab "Inbox" (Date | URL). The app only appends rows to it; whoever
 *     processes the Inbox creates the Tracker rows and their IDs. The app never adds a Tracker row.
 *   - Open questions are read from Notes ("Q1: ..."), the owner's answers go to a NEW tab "Answers" (one row per job and
 *     question). The app appends rows there and updates Answer / Answered On; it never deletes a row or writes Notes.
 *   - Drive is read-only (scope drive.readonly): files are never created, moved, renamed or shared.
 *     A file can be linked only if it sits directly inside the configured Drive folder
 *     (not in a sub-folder, not trashed, not a shortcut).
 *
 * Layout of this file:
 *   1. CONFIG and UI messages
 *   2. Web app entry point (doGet)
 *   3. Public API called from the browser (getJobs, setDecision, setStatus, saveAnswer, getFiles, linkFile, addJobLink)
 *   3b. Edit trigger and functions the owner runs from the editor (onTrackerEdit, installTriggers, reconcileSkipped)
 *   4. Tracker domain logic (read rows, find by ID, build job objects)
 *   5. Files domain logic (V2: Drive folder, "Files" tab, link validation)
 *   5b. Inbox domain logic (job links pasted in the UI, "Inbox" tab)
 *   5c. Questions and answers (questions in Notes, "Answers" tab)
 *   6. Generic Sheet helpers (also reusable for the Chat tab in V3)
 *   7. Cache helpers
 *   8. Response and error helpers
 *   9. Extension points for V3 (comments only, nothing implemented)
 *
 * Functions whose names end with "_" are private: google.script.run cannot call them.
 */

/* =============================================================================
 * 1. CONFIG
 * ========================================================================== */

var CONFIG = {
  APP_TITLE: 'Job Vacancies',

  TRACKER: {
    SHEET: 'Tracker',
    // client key -> header text in row 1 of Tracker. Do not reorder or rename headers in the Sheet.
    FIELDS: {
      id: 'ID',
      title: 'Title',
      category: 'Category',
      company: 'Company',
      location: 'Location',
      workMode: 'Work Mode',
      salary: 'Salary',
      source: 'Source',
      jobUrl: 'Job URL',
      applyUrl: 'Apply URL',
      dateFound: 'Date Found',
      match: 'Match %',
      hardStop: 'Hard Stop',
      decision: 'Decision',
      status: 'Status',
      pkg: 'Package',
      notes: 'Notes'
    },
    URL_FIELDS: ['jobUrl', 'applyUrl']
  },

  // Accepted by setDecision. Empty string means "clear".
  DECISIONS: ['Go', 'Skip'],

  // Accepted by setStatus; the same six values as the dropdown in the Sheet and KNOWN_STATUSES in Index.html.
  STATUSES: ['New', 'Needs Input', 'Ready', 'Applied', 'Closed', 'Skipped'],

  EDIT_HANDLER: 'onTrackerEdit',          // handler of the installable edit trigger (installTriggers)

  // V2: CV and cover-letter files.
  FILES: {
    SHEET: 'Files',                       // NEW tab, created on the first link. Never part of Tracker.
    // client key -> header text. Order here = column order when the tab is created.
    FIELDS: { jobId: 'JobID', type: 'Type', fileId: 'FileId', date: 'Date' },
    TYPES: ['CV', 'Cover Letter'],        // accepted by linkFile
    // Drive folder that holds the files. Set the Script Property FILES_FOLDER_ID to your folder's ID
    // (Project Settings > Script Properties). Keep this default EMPTY in the repository.
    FOLDER_ID: '',
    FOLDER_PROP: 'FILES_FOLDER_ID',
    MAX_FOLDER_FILES: 300,                // direct children listed in the picker (newest first)
    SHORTCUT_MIME: 'application/vnd.google-apps.shortcut',   // a shortcut may point outside the folder
    CACHE_KEY: 'files:v1'
  },

  // Job links pasted in the UI. The app only APPENDS rows here; whoever processes the Inbox turns them into
  // Tracker rows. Extra columns added to the tab later are respected (columns are found by header text).
  INBOX: {
    SHEET: 'Inbox',                       // NEW tab, created on the first link. Never part of Tracker.
    FIELDS: { date: 'Date', url: 'URL' }, // order here = column order when the tab is created
    MAX_URL_CHARS: 2000
  },

  // The owner's answers to the questions in Notes, one row per (JobID, QID). If a key is there twice, the lowest row
  // of the tab (the newest) wins.
  ANSWERS: {
    SHEET: 'Answers',                     // NEW tab, created on the first answer. Never part of Tracker.
    // client key -> header text. Order here = column order when the tab is created.
    FIELDS: { jobId: 'JobID', qid: 'QID', question: 'Question', answer: 'Answer', answeredOn: 'Answered On' },
    TEXT_FIELDS: ['question', 'answer'],  // plain-text cells, so "=1+1" is stored as typed and never runs as a formula
    MAX_CHARS: 4000
  },

  CACHE: {
    KEY: 'tracker:jobs:v2',
    TTL_SEC: 60,          // short on purpose: edits made directly in the Sheet appear within a minute
    CHUNK_CHARS: 30000    // CacheService allows ~100 KB per value; Arabic text is 2-3 bytes per char
  },

  LOCK_WAIT_MS: 10000,
  TRIGGER_LOCK_WAIT_MS: 30000             // nobody is waiting on the screen for the edit trigger
};

// Messages shown in the UI (English).
var MSG = {
  NO_SS: 'Could not open the Google Sheet. Make sure the script is bound to the sheet (from inside the sheet: Extensions > Apps Script).',
  NO_TRACKER: 'The "Tracker" tab was not found in the sheet.',
  EMPTY_TAB: function (tab) { return 'The "' + tab + '" tab is empty and has no header row.'; },
  MISSING_HEADER: function (h, tab) { return 'The column "' + h + '" is missing from the first row of the "' + tab + '" tab.'; },
  BAD_ID: 'The job ID is not valid.',
  BAD_DECISION: 'Invalid Decision value. Allowed: Go, Skip or empty.',
  BAD_STATUS: 'Invalid Status value. Allowed: ' + CONFIG.STATUSES.join(', ') + '.',
  STALE_STATUS: function (s) { return 'The Status was changed in the sheet in the meantime (now: ' + (s || 'empty') + '). Your change was not saved.'; },
  NOT_FOUND: function (id) { return 'Job "' + id + '" was not found. It may have been deleted or its ID changed. Press Refresh and try again.'; },
  DUPLICATE: function (id) { return 'The ID "' + id + '" appears more than once in the Tracker tab. Writing was stopped to protect your data; fix the duplicate in the sheet first.'; },
  ID_CHANGED: 'The row order changed during the operation, so nothing was modified. Press Refresh and try again.',
  BUSY: 'The sheet is busy with another operation. Wait a moment and try again.',
  UNEXPECTED: 'An unexpected error occurred. Try again; if it keeps happening, check the Executions log in Apps Script.',

  // V2 (Files)
  NO_FOLDER: 'Could not open the files folder in Drive. Check the folder ID and that your account can access it.',
  BAD_TYPE: 'Invalid file type. Allowed: CV or Cover Letter.',
  BAD_FILE_REF: 'The file was not recognized. Pick a file from the list, or paste the full Drive link or the file ID.',
  NO_FILE: 'Could not access this file in Drive. It may have been deleted, or you may not have permission.',
  FILE_TRASHED: 'This file is in the trash.',
  SHORTCUT: 'This is a shortcut, not the file itself. Move the original file into the folder, press Refresh and try again.',
  NOT_IN_FOLDER: 'This file is not inside the configured files folder. Move it into the folder, press Refresh and try again.',
  DUP_LINK: 'This file is already linked to this job with the same type.',

  // Job links (Inbox)
  BAD_URL: 'This is not a valid job link. Paste the full link, starting with https://.',
  DUP_URL: 'This job link is already in the Inbox or in the Tracker.',

  // Questions and answers
  BAD_QID: 'The question number is not valid.',
  BAD_ANSWER: 'The answer is not valid. Write plain text, at most ' + CONFIG.ANSWERS.MAX_CHARS + ' characters.',
  QUESTION_GONE: function (q) { return 'Question ' + q + ' is no longer in the Notes of this job, so the answer was not saved.'; }
};

/* =============================================================================
 * 2. WEB APP ENTRY POINT
 * ========================================================================== */

function doGet() {
  // V2 / V3: if Index.html grows, split CSS/JS into separate .html files and switch to
  // HtmlService.createTemplateFromFile('Index') with an include_() helper.
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* =============================================================================
 * 3. PUBLIC API (called from the browser through google.script.run)
 *    Every function returns { ok: true, ... } or { ok: false, code, error }.
 *    "error" is an English message that is safe to show to the user.
 * ========================================================================== */

/**
 * Returns every job in Tracker.
 * @param {boolean} forceRefresh true = skip the cache and re-read the Sheet (Refresh button)
 * @return {{ok:boolean, jobs?:Object[], answersError?:string, fetchedAt?:number, cached?:boolean, error?:string}}
 *   answersError = why the "Answers" tab could not be read ('' = no problem); the jobs are still returned
 */
function getJobs(forceRefresh) {
  return run_(function () {
    var r = cachedRead_(CONFIG.CACHE.KEY, forceRefresh === true, function () {
      var jobs = readAllJobs_();
      return { answersError: attachQuestions_(jobs), jobs: jobs };
    });
    return ok_({ jobs: r.data.jobs, answersError: r.data.answersError, fetchedAt: r.data.fetchedAt, cached: r.cached });
  });
}

/**
 * Writes the Decision cell of ONE job, found by ID, and its Status cell when the Skip rule asks for it
 * (Skip -> Skipped, Skip undone -> New; see statusAfterDecision_). Any other Status is left alone.
 * @param {string} jobId    e.g. "J007"
 * @param {string} decision "Go", "Skip" or "" (clear). Anything else is rejected.
 * @return {{ok:boolean, job?:Object, error?:string}} the updated job, re-read from the Sheet
 */
function setDecision(jobId, decision) {
  return run_(function () {
    var id = normalizeId_(jobId);
    var value = normalizeDecision_(decision);

    return withJobRow_(id, function (sheet, ctx, row, live) {
      var status = statusAfterDecision_(value, live('status'));

      var cell = sheet.getRange(row, ctx.col.decision + 1);
      if (value === '') {
        cell.clearContent();
      } else {
        cell.setValue(value);
      }
      if (status !== null) sheet.getRange(row, ctx.col.status + 1).setValue(status);
      SpreadsheetApp.flush();

      return ok_({ job: freshJob_(sheet, ctx, row) });
    });
  });
}

/**
 * Writes the Status cell of ONE job, found by ID, unless somebody changed it since the page read it.
 * @param {string} jobId           e.g. "J007"
 * @param {string} newStatus       one of CONFIG.STATUSES. Anything else is rejected.
 * @param {string} expectedCurrent the Status the page is showing ("" = empty)
 * @return {{ok:boolean, job?:Object, reason?:string, current?:string, error?:string}} the updated job, or
 *   { ok:false, reason:'stale', current, job } when the cell no longer holds expectedCurrent (nothing is written)
 */
function setStatus(jobId, newStatus, expectedCurrent) {
  return run_(function () {
    var id = normalizeId_(jobId);
    var value = normalizeStatus_(newStatus);

    return withJobRow_(id, function (sheet, ctx, row, live) {
      var current = live('status');
      if (typeof expectedCurrent !== 'string' || expectedCurrent.trim() !== current) {
        return {
          ok: false, code: 'STALE', reason: 'stale', current: current, error: MSG.STALE_STATUS(current),
          job: freshJob_(sheet, ctx, row)
        };
      }

      sheet.getRange(row, ctx.col.status + 1).setValue(value);
      SpreadsheetApp.flush();
      return ok_({ job: freshJob_(sheet, ctx, row) });
    });
  });
}

/**
 * Saves the owner's answer to one question of a job in the "Answers" tab: updates the row of (jobId, qid), or appends one.
 * Notes and Status are never written.
 * @param {string} jobId e.g. "J007"
 * @param {string} qid   e.g. "Q2"; the question must still be in the Notes of the job
 * @param {string} text  the answer, at most CONFIG.ANSWERS.MAX_CHARS characters. Empty clears the answer and keeps the row.
 * @return {{ok:boolean, questions?:Object[], reason?:string, job?:Object, error?:string}} the job's fresh questions, or
 *   { ok:false, reason:'gone', job } when the question is no longer in Notes (nothing is written)
 */
function saveAnswer(jobId, qid, text) {
  return run_(function () {
    var id = normalizeId_(jobId);
    var q = normalizeQid_(qid);
    var answer = normalizeAnswer_(text);

    return withJobRow_(id, function (sheet, ctx, row, live) {
      var question = parseNotes_(live('notes')).questions.filter(function (x) { return x.qid === q; })[0];
      if (!question) {
        return { ok: false, code: 'GONE', reason: 'gone', error: MSG.QUESTION_GONE(q), job: freshJob_(sheet, ctx, row) };
      }
      writeAnswer_(id, question, answer);
      return ok_({ questions: freshJob_(sheet, ctx, row).questions });
    });
  });
}

/**
 * V2. Returns the file links stored in the "Files" tab, and the files currently inside the Drive folder
 * (used for names, links and the picker). If the "Files" tab does not exist yet, links is [].
 * @param {boolean} forceRefresh true = skip the cache (Refresh button)
 * @return {{ok:boolean, links?:Object[], folder?:{url:string, files:Object[]}, fetchedAt?:number, cached?:boolean, error?:string}}
 */
function getFiles(forceRefresh) {
  return run_(function () {
    var r = cachedRead_(CONFIG.FILES.CACHE_KEY, forceRefresh === true, readFilesSnapshot_);
    return ok_({ links: r.data.links, folder: r.data.folder, fetchedAt: r.data.fetchedAt, cached: r.cached });
  });
}

/**
 * V2. Links a Drive file to a job by appending ONE row to the "Files" tab.
 * Nothing in Tracker or Drive is modified.
 * @param {string} jobId   e.g. "J007" (must exist in Tracker)
 * @param {string} type    "CV" or "Cover Letter"
 * @param {string} fileRef a Drive file ID, or a Drive / Docs link containing it
 * @return {{ok:boolean, link?:Object, error?:string}}
 */
function linkFile(jobId, type, fileRef) {
  return run_(function () {
    var id = normalizeId_(jobId);
    var fileType = normalizeFileType_(type);
    var fileId = extractDriveId_(fileRef);

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) throw appError_('BUSY', MSG.BUSY);

    try {
      // 1. The job must exist in Tracker (read-only look-up by ID).
      var tracker = getTrackerSheet_();
      findRowById_(tracker, getContext_(tracker, CONFIG.TRACKER.FIELDS), id);

      // 2. The file must exist, not be trashed or a shortcut, and sit directly inside the configured folder.
      var folder = getFilesFolder_();
      var file = openLinkableFile_(fileId, folder);

      // 3. Only now touch the sheet: create the "Files" tab on first use, refuse exact duplicates, append.
      var sheet = getOrCreateTab_(CONFIG.FILES.SHEET, filesHeaders_());
      var ctx = getContext_(sheet, CONFIG.FILES.FIELDS);
      if (isAlreadyLinked_(sheet, ctx, id, fileType, fileId)) throw appError_('DUP_LINK', MSG.DUP_LINK);

      var now = new Date();
      var row = [];
      for (var i = 0; i < ctx.lastCol; i++) row.push('');
      row[ctx.col.jobId] = id;
      row[ctx.col.type] = fileType;
      row[ctx.col.fileId] = fileId;
      row[ctx.col.date] = now;

      var r = sheet.getLastRow() + 1;
      sheet.getRange(r, 1, 1, ctx.lastCol).setValues([row]);
      sheet.getRange(r, ctx.col.date + 1).setNumberFormat('yyyy-mm-dd');
      SpreadsheetApp.flush();

      return ok_({
        link: {
          jobId: id, type: fileType, fileId: fileId,
          date: Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
          name: file.getName(), url: file.getUrl(), inFolder: true
        }
      });
    } finally {
      cacheClear_(CONFIG.FILES.CACHE_KEY);   // invalidate on every attempt, even a failed one
      lock.releaseLock();
    }
  });
}

/**
 * Adds a job link to the "Inbox" tab by appending ONE row (Date | URL). Tracker is never written:
 * the Tracker rows (and their IDs) are created by whoever processes the Inbox.
 * @param {string} rawUrl the job posting link; must be https://
 * @return {{ok:boolean, link?:{date:string, url:string}, code?:string, error?:string}}
 */
function addJobLink(rawUrl) {
  return run_(function () {
    var url = normalizeJobUrl_(rawUrl);
    var key = urlKey_(url);

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) throw appError_('BUSY', MSG.BUSY);

    try {
      // 1. Refuse a link that Tracker already has (read-only look at its Job URL / Apply URL cells).
      var known = readAllJobs_().some(function (j) {
        return urlKey_(j.jobUrl) === key || urlKey_(j.applyUrl) === key;
      });
      if (known) throw appError_('DUP_URL', MSG.DUP_URL);

      // 2. Only now touch the Sheet: create "Inbox" on first use, refuse a link that is already queued, append.
      var sheet = getOrCreateTab_(CONFIG.INBOX.SHEET, inboxHeaders_());
      var ctx = getContext_(sheet, CONFIG.INBOX.FIELDS);
      if (isUrlQueued_(sheet, ctx, key)) throw appError_('DUP_URL', MSG.DUP_URL);

      var now = new Date();
      var row = [];
      for (var i = 0; i < ctx.lastCol; i++) row.push('');
      row[ctx.col.date] = now;
      row[ctx.col.url] = url;

      var r = sheet.getLastRow() + 1;
      sheet.getRange(r, ctx.col.url + 1).setNumberFormat('@');      // plain text, so the Sheet never reinterprets it
      sheet.getRange(r, 1, 1, ctx.lastCol).setValues([row]);
      sheet.getRange(r, ctx.col.date + 1).setNumberFormat('yyyy-mm-dd');
      SpreadsheetApp.flush();

      return ok_({ link: { date: Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd'), url: url } });
    } finally {
      lock.releaseLock();
    }
  });
}

/* =============================================================================
 * 3b. EDIT TRIGGER AND FUNCTIONS THE OWNER RUNS FROM THE EDITOR
 *     Their names have no "_" because the editor's Run menu hides private functions. The page never calls them.
 *     Errors are thrown, not returned, so they show up in the editor and in the Executions log.
 * ========================================================================== */

/**
 * Run ONCE from the editor: installs the edit trigger. Running it again changes nothing.
 * It needs the script.scriptapp permission, which Google asks for on the first run.
 * @return {{installed:boolean}} false = the trigger was already there
 */
function installTriggers() {
  var exists = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === CONFIG.EDIT_HANDLER; });
  if (!exists) ScriptApp.newTrigger(CONFIG.EDIT_HANDLER).forSpreadsheet(getSpreadsheet_()).onEdit().create();
  console.log(exists ? 'The edit trigger was already installed. Nothing changed.' : 'The edit trigger is installed.');
  return { installed: !exists };
}

/**
 * Installable edit trigger: applies the Skip rule to Decision cells edited by hand in Tracker (typing, paste,
 * fill-down, Delete). Script writes do not fire it, so setDecision applies the same rule itself.
 * Only the edited rows are looked at: a Status changed on purpose after a Skip is never overwritten.
 */
function onTrackerEdit(e) {
  var range = e && e.range;
  if (!range || typeof range.getSheet !== 'function') return;         // started by hand, not by an edit
  var sheet = range.getSheet();
  if (sheet.getName() !== CONFIG.TRACKER.SHEET) return;

  var ctx = getContext_(sheet, CONFIG.TRACKER.FIELDS);
  var decisionCol = ctx.col.decision + 1;
  if (decisionCol < range.getColumn() || decisionCol >= range.getColumn() + range.getNumColumns()) return;

  // An edit event identifies rows only by position, so the values are read live under the lock (never e.value).
  var first = Math.max(range.getRow(), 2);                            // row 1 is the header
  var last = range.getRow() + range.getNumRows() - 1;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.TRIGGER_LOCK_WAIT_MS)) throw appError_('BUSY', MSG.BUSY);
  try {
    applySkipRule_(sheet, ctx, first, Math.min(last, sheet.getLastRow()) - first + 1, false);
  } finally {
    cacheClear_(CONFIG.CACHE.KEY);
    lock.releaseLock();
  }
}

/**
 * Manual one-off backfill, run from the editor: sets Status = Skipped on every job whose Decision is Skip.
 * Never called automatically, because a Status may have been changed on purpose after the Skip.
 * @return {{count:number, ids:string[]}} the jobs that were changed
 */
function reconcileSkipped() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) throw appError_('BUSY', MSG.BUSY);
  try {
    var sheet = getTrackerSheet_();
    var ids = applySkipRule_(sheet, getContext_(sheet, CONFIG.TRACKER.FIELDS), 2, sheet.getLastRow() - 1, true);
    console.log('reconcileSkipped: ' + ids.length + ' job(s) changed' + (ids.length ? ': ' + ids.join(', ') : '.'));
    return { count: ids.length, ids: ids };
  } finally {
    cacheClear_(CONFIG.CACHE.KEY);
    lock.releaseLock();
  }
}

/* =============================================================================
 * 4. TRACKER DOMAIN LOGIC
 * ========================================================================== */

function getTrackerSheet_() {
  var sheet = getSpreadsheet_().getSheetByName(CONFIG.TRACKER.SHEET);
  if (!sheet) throw appError_('NO_TRACKER', MSG.NO_TRACKER);
  return sheet;
}

/**
 * The write flow shared by every change to one job: lock -> find the row by ID -> read that row again and re-check
 * its ID (the Sheet may have been sorted since) -> fn(sheet, ctx, row, live). live(key) is the cell text just read.
 * The job cache is cleared on every attempt, even a failed one, and the lock is always released.
 */
function withJobRow_(id, fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) throw appError_('BUSY', MSG.BUSY);

  try {
    var sheet = getTrackerSheet_();
    var ctx = getContext_(sheet, CONFIG.TRACKER.FIELDS);
    var row = findRowById_(sheet, ctx, id);      // reads the ID column only

    var cells = sheet.getRange(row, 1, 1, ctx.lastCol).getDisplayValues()[0];
    var live = function (key) { return String(cells[ctx.col[key]]).trim(); };
    if (live('id') !== id) throw appError_('ID_CHANGED', MSG.ID_CHANGED);

    return fn(sheet, ctx, row, live);
  } finally {
    cacheClear_(CONFIG.CACHE.KEY);
    lock.releaseLock();
  }
}

/** The Skip rule: the Status a job gets after its Decision changed, or null when Status stays as it is. */
function statusAfterDecision_(decision, status) {
  decision = String(decision || '').trim();
  status = String(status || '').trim();
  if (decision === 'Skip' && status !== 'Skipped') return 'Skipped';
  if (decision !== 'Skip' && status === 'Skipped') return 'New';      // Skip undone: the pipeline ignores Skipped rows
  return null;
}

/**
 * Applies the Skip rule to a block of rows, reading their live values and writing only the Status cells that change.
 * skippedOnly = true leaves rows alone whose Decision is not Skip. Rows without an ID are not jobs. Call under the lock.
 * @return {string[]} the IDs that were changed
 */
function applySkipRule_(sheet, ctx, firstRow, numRows, skippedOnly) {
  var changed = [];
  if (numRows < 1) return changed;

  sheet.getRange(firstRow, 1, numRows, ctx.lastCol).getDisplayValues().forEach(function (cells, i) {
    var id = String(cells[ctx.col.id]).trim();
    var status = statusAfterDecision_(cells[ctx.col.decision], cells[ctx.col.status]);
    if (!id || status === null || (skippedOnly && status !== 'Skipped')) return;

    var row = firstRow + i;
    if (String(sheet.getRange(row, ctx.col.id + 1).getDisplayValue()).trim() !== id) {
      console.warn('Skip rule: the rows moved, ' + id + ' was left unchanged.');
      return;
    }
    sheet.getRange(row, ctx.col.status + 1).setValue(status);
    changed.push(id);
  });
  if (changed.length) SpreadsheetApp.flush();
  return changed;
}

function readAllJobs_() {
  var sheet = getTrackerSheet_();
  var ctx = getContext_(sheet, CONFIG.TRACKER.FIELDS);
  return readJobs_(sheet, ctx, 2, sheet.getLastRow() - 1);
}

/** Reads `numRows` rows starting at `firstRow` and returns job objects (rows without an ID are skipped). */
function readJobs_(sheet, ctx, firstRow, numRows) {
  if (numRows < 1) return [];
  // Display values: no Date objects ever reach the client.
  var values = sheet.getRange(firstRow, 1, numRows, ctx.lastCol).getDisplayValues();
  var links = readLinkFallbacks_(sheet, ctx, firstRow, numRows);
  var jobs = [];
  for (var i = 0; i < values.length; i++) {
    var job = rowToJob_(values[i], ctx, links, i);
    if (job.id) jobs.push(job);
  }
  return jobs;
}

/** One job re-read from the Sheet after a write, complete with its questions. */
function freshJob_(sheet, ctx, row) {
  var jobs = readJobs_(sheet, ctx, row, 1);
  attachQuestions_(jobs);
  return jobs[0];
}

function rowToJob_(row, ctx, links, i) {
  var job = {};
  Object.keys(CONFIG.TRACKER.FIELDS).forEach(function (key) {
    var v = row[ctx.col[key]];
    job[key] = (v === null || v === undefined) ? '' : String(v).trim();
  });

  // If a URL cell shows a label instead of the URL but carries a hyperlink, use the hyperlink.
  CONFIG.TRACKER.URL_FIELDS.forEach(function (key) {
    var fallback = links[key] && links[key][i];
    if (!isHttps_(job[key]) && isHttps_(fallback)) job[key] = fallback;
  });

  job.match = parseMatch_(job.match);                 // number or null
  job.hardStopKind = hardStopKind_(job.hardStop);     // '' | 'stop' | 'confirm'
  return job;
}

/** Hyperlinks behind URL cells (rich text). Failure here must never break loading. */
function readLinkFallbacks_(sheet, ctx, firstRow, numRows) {
  var out = {};
  CONFIG.TRACKER.URL_FIELDS.forEach(function (key) {
    out[key] = null;
    try {
      var rich = sheet.getRange(firstRow, ctx.col[key] + 1, numRows, 1).getRichTextValues();
      out[key] = rich.map(function (r) {
        var u = r[0] && r[0].getLinkUrl();
        return u ? String(u) : '';
      });
    } catch (err) {
      console.warn('Link fallback unavailable for ' + key + ': ' + err);
    }
  });
  return out;
}

/** "85", "85%", "85,5" -> number; anything else -> null. Works on display strings. */
function parseMatch_(s) {
  if (s === '' || s === null || s === undefined) return null;
  var n = parseFloat(String(s).replace('%', '').replace(',', '.').trim());
  return isFinite(n) ? n : null;
}

/** '' = no hard stop, 'confirm' = "To confirm: ..." (a question, not an exclusion), 'stop' = possible exclusion. */
function hardStopKind_(s) {
  if (!s) return '';
  return /^to confirm:/i.test(s) ? 'confirm' : 'stop';
}

function isHttps_(s) {
  return typeof s === 'string' && /^https:\/\//i.test(s.trim());
}

function normalizeId_(jobId) {
  var id = (typeof jobId === 'string') ? jobId.trim() : '';
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(id)) throw appError_('BAD_ID', MSG.BAD_ID);
  return id;
}

/** Whitelist: "Go", "Skip" or empty. Everything else is rejected, not "fixed". */
function normalizeDecision_(decision) {
  if (decision === null || decision === undefined || decision === '') return '';
  if (typeof decision === 'string' && CONFIG.DECISIONS.indexOf(decision) !== -1) return decision;
  throw appError_('BAD_DECISION', MSG.BAD_DECISION);
}

/** Whitelist: one of the six Status values. Everything else (also empty) is rejected, not "fixed". */
function normalizeStatus_(status) {
  if (typeof status === 'string' && CONFIG.STATUSES.indexOf(status) !== -1) return status;
  throw appError_('BAD_STATUS', MSG.BAD_STATUS);
}

/** 1-based row number of the job with this ID. Reads only the ID column. */
function findRowById_(sheet, ctx, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) throw appError_('NOT_FOUND', MSG.NOT_FOUND(id));
  var ids = sheet.getRange(2, ctx.col.id + 1, lastRow - 1, 1).getDisplayValues();
  var found = -1;
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === id) {
      if (found !== -1) throw appError_('DUPLICATE', MSG.DUPLICATE(id));
      found = i;
    }
  }
  if (found === -1) throw appError_('NOT_FOUND', MSG.NOT_FOUND(id));
  return found + 2;
}

/* =============================================================================
 * 5. FILES DOMAIN LOGIC (V2)
 * ========================================================================== */

function filesHeaders_() {
  return Object.keys(CONFIG.FILES.FIELDS).map(function (k) { return CONFIG.FILES.FIELDS[k]; });
}

/** Everything the UI needs in one read: the link rows from "Files" plus the files inside the Drive folder. */
function readFilesSnapshot_() {
  var folder = getFilesFolder_();
  var folderFiles = listFolderFiles_(folder);
  var byId = Object.create(null);
  folderFiles.forEach(function (f) { byId[f.id] = f; });

  var links = readFileLinks_().map(function (l) {
    var f = byId[l.fileId];
    l.name = f ? f.name : '';          // names come from the single folder listing, not one Drive call per link
    l.url = f ? f.url : '';
    l.inFolder = !!f;
    return l;
  });
  return { links: links, folder: { url: folder.getUrl(), files: folderFiles } };
}

function getFilesFolder_() {
  var id = PropertiesService.getScriptProperties().getProperty(CONFIG.FILES.FOLDER_PROP) || CONFIG.FILES.FOLDER_ID;
  try {
    return DriveApp.getFolderById(String(id).trim());
  } catch (err) {
    console.error('Files folder unavailable: ' + err);
    throw appError_('NO_FOLDER', MSG.NO_FOLDER);
  }
}

/**
 * Direct children of the folder that can be linked (not trashed, not shortcuts), newest first, capped.
 * The first MAX_FOLDER_FILES files Drive returns are kept, then sorted; older files can still be pasted as a link.
 */
function listFolderFiles_(folder) {
  var out = [];
  var it = folder.getFiles();
  while (it.hasNext() && out.length < CONFIG.FILES.MAX_FOLDER_FILES) {
    var f = it.next();
    if (f.isTrashed()) continue;
    var mime = f.getMimeType();
    if (mime === CONFIG.FILES.SHORTCUT_MIME) continue;
    out.push({
      id: f.getId(),
      name: f.getName(),
      url: f.getUrl(),
      mime: mime,
      updated: f.getLastUpdated().getTime()
    });
  }
  out.sort(function (a, b) { return b.updated - a.updated; });
  return out;
}

/** Rows of the "Files" tab. A missing tab means no links yet; reading never creates it. */
function readFileLinks_() {
  var sheet = getSpreadsheet_().getSheetByName(CONFIG.FILES.SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var ctx = getContext_(sheet, CONFIG.FILES.FIELDS);
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, ctx.lastCol).getDisplayValues();
  var links = [];
  values.forEach(function (row) {
    var l = {};
    Object.keys(CONFIG.FILES.FIELDS).forEach(function (k) {
      var v = row[ctx.col[k]];
      l[k] = (v === null || v === undefined) ? '' : String(v).trim();
    });
    if (l.jobId && l.fileId) links.push(l);
  });
  return links;
}

function isAlreadyLinked_(sheet, ctx, jobId, type, fileId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var values = sheet.getRange(2, 1, lastRow - 1, ctx.lastCol).getDisplayValues();
  return values.some(function (row) {
    return String(row[ctx.col.jobId]).trim() === jobId &&
           String(row[ctx.col.type]).trim() === type &&
           String(row[ctx.col.fileId]).trim() === fileId;
  });
}

/** Whitelist: "CV" or "Cover Letter". Everything else is rejected, not "fixed". */
function normalizeFileType_(type) {
  if (typeof type === 'string' && CONFIG.FILES.TYPES.indexOf(type) !== -1) return type;
  throw appError_('BAD_TYPE', MSG.BAD_TYPE);
}

/** Accepts a bare Drive ID or a Drive / Docs link that contains one. Anything else is rejected. */
function extractDriveId_(ref) {
  var s = (typeof ref === 'string') ? ref.trim() : '';
  if (s && s.length <= 2000) {
    if (/^[A-Za-z0-9_-]{10,100}$/.test(s)) return s;
    var m = /^https:\/\/(?:drive|docs)\.google\.com\/(?:[^?#]*\/)?d\/([A-Za-z0-9_-]{10,100})(?:[\/?#]|$)/.exec(s) ||
            /^https:\/\/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,100})(?:[&#]|$)/.exec(s);
    if (m) return m[1];
  }
  throw appError_('BAD_FILE_REF', MSG.BAD_FILE_REF);
}

/** The file must exist, not be trashed, not be a shortcut, and have the configured folder as a direct parent. */
function openLinkableFile_(fileId, folder) {
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (err) {
    throw appError_('NO_FILE', MSG.NO_FILE);
  }
  if (file.isTrashed()) throw appError_('FILE_TRASHED', MSG.FILE_TRASHED);
  if (file.getMimeType() === CONFIG.FILES.SHORTCUT_MIME) throw appError_('SHORTCUT', MSG.SHORTCUT);

  var folderId = folder.getId();
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) return file;
  }
  throw appError_('NOT_IN_FOLDER', MSG.NOT_IN_FOLDER);
}

/* =============================================================================
 * 5b. INBOX DOMAIN LOGIC (job links pasted in the UI)
 * ========================================================================== */

function inboxHeaders_() {
  return Object.keys(CONFIG.INBOX.FIELDS).map(function (k) { return CONFIG.INBOX.FIELDS[k]; });
}

/**
 * Whitelist: ONE https:// link with a real host name (no IP address, no user@, no spaces or control characters),
 * at most MAX_URL_CHARS long. Anything else is rejected, not "fixed". Returns the trimmed link.
 */
function normalizeJobUrl_(raw) {
  var s = (typeof raw === 'string') ? raw.trim() : '';
  if (s && s.length <= CONFIG.INBOX.MAX_URL_CHARS &&
      /^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?(?:[\/?#][^\s\u0000-\u001f\u007f]*)?$/i.test(s)) {
    return s;
  }
  throw appError_('BAD_URL', MSG.BAD_URL);
}

/** Key for comparing two links: host in lower case, no #fragment, no trailing slash. '' when it is not an https link. */
function urlKey_(s) {
  var m = /^https:\/\/([^\/?#\s]+)([^?#\s]*)(\?[^#\s]*)?/i.exec(String(s || '').trim());
  if (!m) return '';
  return 'https://' + m[1].toLowerCase() + m[2].replace(/\/+$/, '') + (m[3] || '');
}

function isUrlQueued_(sheet, ctx, key) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var urls = sheet.getRange(2, ctx.col.url + 1, lastRow - 1, 1).getDisplayValues();
  return urls.some(function (r) { return urlKey_(r[0]) === key; });
}

/* =============================================================================
 * 5c. QUESTIONS AND ANSWERS (questions in Notes, the owner's answers in the "Answers" tab)
 * ========================================================================== */

function answersHeaders_() {
  return Object.keys(CONFIG.ANSWERS.FIELDS).map(function (k) { return CONFIG.ANSWERS.FIELDS[k]; });
}

/**
 * Splits Notes into questions (one per line: "Q1: ...") and everything else.
 * The pattern is ^\s*Q(\d+)\s*[:：.)]\s*(.+?)\s*$, applied to the trimmed line.
 * A number that appears twice is a question once; the repeated line stays visible in otherNotes.
 * @return {{questions: {qid:string, text:string}[], otherNotes: string}}
 */
function parseNotes_(notes) {
  var seen = Object.create(null);
  var questions = [];
  var other = [];
  String(notes || '').split(/\r\n|\r|\n/).forEach(function (line) {
    var m = /^Q(\d+)\s*[:：.)]\s*(.+)$/.exec(line.trim());
    if (m && !seen[m[1]]) {
      seen[m[1]] = true;
      questions.push({ qid: 'Q' + m[1], text: m[2] });
    } else {
      other.push(line);
    }
  });
  return { questions: questions, otherNotes: other.join('\n').trim() };
}

/**
 * Adds `questions` and `otherNotes` to each job. A question is
 *   open     - in Notes, no answer yet
 *   answered - in Notes, with an answer that has not been used yet (it can still be edited)
 *   resolved - no longer in Notes, only its row in "Answers" is left (history)
 * A problem with the "Answers" tab must never break loading or a finished write, so it is returned as a message.
 * @return {string} '' or why the answers could not be read
 */
function attachQuestions_(jobs) {
  var answers = Object.create(null);
  var error = '';
  try {
    answers = readAnswers_();
  } catch (err) {
    if (!(err && err.isAppError)) console.error(err && err.stack ? err.stack : String(err));
    error = err && err.isAppError ? err.message : MSG.UNEXPECTED;
  }

  jobs.forEach(function (job) {
    var parsed = parseNotes_(job.notes);
    var saved = answers[job.id] || Object.create(null);
    var asked = Object.create(null);

    job.otherNotes = parsed.otherNotes;
    job.questions = parsed.questions.map(function (q) {
      var a = saved[q.qid];
      asked[q.qid] = true;
      return a && a.answer !== ''
        ? { qid: q.qid, text: q.text, answer: a.answer, answeredOn: a.answeredOn, state: 'answered' }
        : { qid: q.qid, text: q.text, answer: '', answeredOn: '', state: 'open' };
    });
    Object.keys(saved).forEach(function (qid) {
      if (asked[qid]) return;
      var a = saved[qid];
      job.questions.push({ qid: qid, text: a.question, answer: a.answer, answeredOn: a.answeredOn, state: 'resolved' });
    });
  });
  return error;
}

/** Rows of the "Answers" tab as answers[jobId][qid]. A missing tab means no answers yet; reading never creates it. */
function readAnswers_() {
  var out = Object.create(null);
  var sheet = getSpreadsheet_().getSheetByName(CONFIG.ANSWERS.SHEET);
  if (!sheet || sheet.getLastRow() < 2) return out;

  var ctx = getContext_(sheet, CONFIG.ANSWERS.FIELDS);
  sheet.getRange(2, 1, sheet.getLastRow() - 1, ctx.lastCol).getDisplayValues().forEach(function (row) {
    var a = {};
    Object.keys(CONFIG.ANSWERS.FIELDS).forEach(function (k) { a[k] = String(row[ctx.col[k]]).trim(); });
    if (!a.jobId || !a.qid) return;
    if (!out[a.jobId]) out[a.jobId] = Object.create(null);
    out[a.jobId][a.qid] = a;                                  // a later row replaces an earlier one: the lowest row wins
  });
  return out;
}

/** Updates the Answer and Answered On cells of (jobId, question.qid), or appends the row. Call under the lock. */
function writeAnswer_(jobId, question, answer) {
  var tab = CONFIG.ANSWERS.SHEET;
  if (answer === '' && !getSpreadsheet_().getSheetByName(tab)) return;       // nothing to clear

  var sheet = getOrCreateTab_(tab, answersHeaders_());
  var ctx = getContext_(sheet, CONFIG.ANSWERS.FIELDS);
  var row = findAnswerRow_(sheet, ctx, jobId, question.qid);

  if (row !== -1) {
    var answerCell = sheet.getRange(row, ctx.col.answer + 1);
    var dateCell = sheet.getRange(row, ctx.col.answeredOn + 1);
    if (answer === '') {
      answerCell.clearContent();
      dateCell.clearContent();
    } else {
      answerCell.setNumberFormat('@').setValue(answer);
      dateCell.setValue(new Date()).setNumberFormat('yyyy-mm-dd');
    }
  } else if (answer !== '') {
    appendAnswer_(sheet, ctx, jobId, question, answer);
  }
  SpreadsheetApp.flush();
}

function appendAnswer_(sheet, ctx, jobId, question, answer) {
  var r = sheet.getLastRow() + 1;
  if (r > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());

  // Plain text before the value is written. The first answer formats the whole column, for rows edited by hand later.
  CONFIG.ANSWERS.TEXT_FIELDS.forEach(function (k) {
    sheet.getRange(r, ctx.col[k] + 1, r === 2 ? sheet.getMaxRows() - 1 : 1, 1).setNumberFormat('@');
  });

  var row = [];
  for (var i = 0; i < ctx.lastCol; i++) row.push('');
  row[ctx.col.jobId] = jobId;
  row[ctx.col.qid] = question.qid;
  row[ctx.col.question] = question.text;
  row[ctx.col.answer] = answer;
  row[ctx.col.answeredOn] = new Date();
  sheet.getRange(r, 1, 1, ctx.lastCol).setValues([row]);
  sheet.getRange(r, ctx.col.answeredOn + 1).setNumberFormat('yyyy-mm-dd');
}

/** 1-based row of this job and question in "Answers", or -1. The lowest row wins, as in readAnswers_. */
function findAnswerRow_(sheet, ctx, jobId, qid) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var values = sheet.getRange(2, 1, lastRow - 1, ctx.lastCol).getDisplayValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][ctx.col.jobId]).trim() === jobId && String(values[i][ctx.col.qid]).trim() === qid) return i + 2;
  }
  return -1;
}

function normalizeQid_(qid) {
  if (typeof qid === 'string' && /^Q\d{1,9}$/.test(qid)) return qid;
  throw appError_('BAD_QID', MSG.BAD_QID);
}

/** Any text up to MAX_CHARS after trimming ('' = clear). Too long or not a string is rejected, not cut. */
function normalizeAnswer_(text) {
  var s = (typeof text === 'string') ? text.replace(/\r\n?/g, '\n').trim() : null;
  if (s !== null && s.length <= CONFIG.ANSWERS.MAX_CHARS) return s;
  throw appError_('BAD_ANSWER', MSG.BAD_ANSWER);
}

/* =============================================================================
 * 6. GENERIC SHEET HELPERS (also reusable for the "Chat" tab in V3)
 * ========================================================================== */

function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw appError_('NO_SS', MSG.NO_SS);
  return ss;
}

/**
 * Maps header names (row 1) to zero-based column indexes.
 * @param {Sheet} sheet
 * @param {Object} fields  clientKey -> header text; every header listed here must exist
 * @return {{lastCol:number, col:Object}} col[clientKey] = zero-based index
 */
function getContext_(sheet, fields) {
  var lastCol = sheet.getLastColumn();
  if (sheet.getLastRow() < 1 || lastCol < 1) throw appError_('EMPTY_TAB', MSG.EMPTY_TAB(sheet.getName()));

  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var index = Object.create(null);
  headers.forEach(function (h, i) {
    h = String(h).trim();
    if (h && !(h in index)) index[h] = i;
  });

  var col = {};
  Object.keys(fields).forEach(function (key) {
    var header = fields[key];
    if (!(header in index)) throw appError_('MISSING_HEADER', MSG.MISSING_HEADER(header, sheet.getName()));
    col[key] = index[header];
  });
  return { lastCol: lastCol, col: col };
}

/**
 * Returns the tab with this name, creating it (after all existing tabs, so Tracker stays first)
 * with a bold, frozen header row if it does not exist or is completely empty.
 */
function getOrCreateTab_(name, headers) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name, ss.getNumSheets());
  if (sheet.getLastRow() === 0 && sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/* =============================================================================
 * 7. CACHE (chunked, because one cache value is limited to ~100 KB)
 * ========================================================================== */

/**
 * Cached read used by the public read functions. `readFn` returns a plain object; fetchedAt is added to it.
 * Returns { data, cached }.
 */
function cachedRead_(key, force, readFn) {
  if (!force) {
    var hit = cacheGet_(key);
    if (hit) return { data: hit, cached: true };
  }

  // Read and fill the cache under the same lock a write uses. Otherwise a slow read could
  // put pre-write data into the cache just after a write invalidated it.
  var lock = LockService.getScriptLock();
  var locked = lock.tryLock(CONFIG.LOCK_WAIT_MS);
  try {
    if (locked && !force) {
      var again = cacheGet_(key);
      if (again) return { data: again, cached: true };
    }
    var data = readFn();
    data.fetchedAt = Date.now();
    if (locked) cachePut_(key, data);   // if the lock was not obtained, still answer but do not cache
    return { data: data, cached: false };
  } finally {
    if (locked) lock.releaseLock();
  }
}

function cacheGet_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var n = parseInt(cache.get(key + ':n'), 10);
    if (!n || n < 1) return null;

    var keys = [];
    for (var i = 0; i < n; i++) keys.push(key + ':' + i);
    var parts = cache.getAll(keys);

    var json = '';
    for (var j = 0; j < keys.length; j++) {
      var p = parts[keys[j]];
      if (p === null || p === undefined) return null;   // a chunk expired: treat as a miss
      json += p;
    }
    return JSON.parse(json);
  } catch (err) {
    console.warn('Cache read failed: ' + err);
    return null;
  }
}

function cachePut_(key, snapshot) {
  try {
    var json = JSON.stringify(snapshot);
    var items = {};
    var n = 0;
    var pos = 0;
    while (pos < json.length) {
      var end = Math.min(pos + CONFIG.CACHE.CHUNK_CHARS, json.length);
      var last = json.charCodeAt(end - 1);
      if (end < json.length && last >= 0xD800 && last <= 0xDBFF) end--;   // never split an emoji pair
      items[key + ':' + n] = json.substring(pos, end);
      n++;
      pos = end;
    }
    items[key + ':n'] = String(n);
    CacheService.getScriptCache().putAll(items, CONFIG.CACHE.TTL_SEC);
  } catch (err) {
    console.warn('Cache write failed: ' + err);   // caching is an optimisation, never a requirement
  }
}

function cacheClear_(key) {
  try {
    var cache = CacheService.getScriptCache();
    var n = parseInt(cache.get(key + ':n'), 10) || 0;
    var keys = [key + ':n'];
    for (var i = 0; i < n; i++) keys.push(key + ':' + i);
    cache.removeAll(keys);
  } catch (err) {
    console.warn('Cache clear failed: ' + err);
  }
}

/* =============================================================================
 * 8. RESPONSE AND ERROR HELPERS
 * ========================================================================== */

function ok_(payload) {
  payload.ok = true;
  return payload;
}

function appError_(code, message) {
  var e = new Error(message);
  e.code = code;
  e.isAppError = true;
  return e;
}

/** Wraps a public function: known errors -> their message, unknown errors -> logged + generic message. */
function run_(fn) {
  try {
    return fn();
  } catch (err) {
    if (err && err.isAppError) return { ok: false, code: err.code, error: err.message };
    console.error(err && err.stack ? err.stack : String(err));
    return { ok: false, code: 'UNEXPECTED', error: MSG.UNEXPECTED };
  }
}

/* =============================================================================
 * 9. EXTENSION POINTS — NOT IMPLEMENTED YET
 * =============================================================================
 *
 * V3 — chat with Claude
 *   - API key: PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'). Never sent to the client.
 *   - CONFIG.CHAT = { SHEET: 'Chat', FIELDS: { ts: 'Timestamp', jobId: 'JobID', role: 'Role', text: 'Text' } }
 *     The tab is created on first use with getOrCreateTab_(); read it with getContext_() like "Files".
 *   - Public functions, same { ok, error } envelope and the same run_() / LockService pattern:
 *     chatHistory(jobId), chatSend(jobId, text). The server builds the prompt, calls
 *     UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', ...) and appends both turns to the "Chat" tab.
 *     Do not hold the script lock during the API call; lock only around appending to "Chat".
 *   - appsscript.json: add https://www.googleapis.com/auth/script.external_request.
 *   - Treat Sheet content in prompts as untrusted data, exactly like the UI does.
 *   - If V3 should save generated CVs / letters into the Drive folder, that needs the full "drive" scope
 *     instead of drive.readonly; keep the "only inside this folder" rule from openLinkableFile_().
 *   - Client: Index.html has Hooks.detailSections (a chat panel) and Hooks.onLoad (load history).
 */
