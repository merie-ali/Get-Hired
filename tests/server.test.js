// Runs Code.gs in a Node vm against mocked Apps Script services (Sheet, Drive, Cache, Lock, Properties).
// Usage: node tests/server.test.js [path/to/Code.gs]   (default: src/Code.gs)
'use strict';
const vm = require('vm');
const fs = require('fs');
const assert = require('assert');

const CODE = fs.readFileSync(process.argv[2] || 'src/Code.gs', 'utf8');
const HEADERS = ['ID', 'Title', 'Category', 'Company', 'Location', 'Work Mode', 'Salary', 'Source', 'Job URL',
  'Apply URL', 'Date Found', 'Match %', 'Hard Stop', 'Decision', 'Status', 'Package', 'Notes'];
const STATUSES = ['New', 'Needs Input', 'Ready', 'Applied', 'Closed', 'Skipped'];
const FOLDER = 'FAKE_FOLDER_ID_0001';       // fake id; the app reads the real one from Script Property FILES_FOLDER_ID
const FILES_HEADERS = ['JobID', 'Type', 'FileId', 'Date'];
const INBOX_HEADERS = ['Date', 'URL'];

function makeRows(n) {
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const id = 'J' + String(i).padStart(3, '0');
    rows.push([
      id, 'Job title ' + i, i % 2 ? 'Backend' : 'Data', 'Company ' + i, 'City', i % 3 ? 'Remote' : 'Hybrid',
      '€' + (2000 + i * 10), 'LinkedIn', 'https://example.com/jobs/' + i,
      i % 4 === 0 ? 'SAME (Apply button on the Job URL page)' : 'https://example.com/apply/' + i,
      '2026-11-' + String(1 + (i % 25)).padStart(2, '0'), String(40 + i * 2),
      i === 3 ? 'Needs onsite 5 days' : (i === 4 ? 'To confirm: relocation required?' : ''),
      '', STATUSES[i % 6], 'CV+CL', 'T50 M26 D5. ملاحظات عربية طويلة للوظيفة رقم ' + i
    ]);
  }
  return rows;
}

function defaultDriveFiles() {
  return [
    { id: 'FILE_CV_OLD_0001', name: 'CV 2025.pdf', updated: 1000, parents: [FOLDER] },
    { id: 'FILE_CV_NEW_0002', name: 'CV 2026 (Backend).pdf', updated: 3000, parents: [FOLDER] },
    { id: 'FILE_CL_00000003', name: 'Cover letter ـ شركة الأمل.docx', updated: 2000, parents: [FOLDER] },
    { id: 'FILE_TRASHED_004', name: 'old.pdf', updated: 500, parents: [FOLDER], trashed: true },
    { id: 'FILE_ELSEWHERE_05', name: 'elsewhere.pdf', updated: 4000, parents: ['SOME_OTHER_FOLDER'] }
  ];
}

const isDate = (v) => Object.prototype.toString.call(v) === '[object Date]';
const fmtDate = (d) => d.toISOString().slice(0, 10);

function setup(opts) {
  opts = opts || {};
  const log = { writes: [], filesOps: [], inserted: [], guideTouched: 0, archiveTouched: 0, displayReads: 0, flushes: 0, logged: [] };
  const links = opts.links || {};     // "row,col" (1-based) -> url, Tracker only

  function makeSheet(name, headersIn, rowsIn) {
    const st = { headers: headersIn.slice(), data: rowsIn.map((r) => r.slice()), maxRows: opts.maxRows || 1000, formats: {} };
    // Like the real Sheet: a string that starts with "=" becomes a formula unless the cell is plain text ("@").
    const stored = (r, c, v) => (typeof v === 'string' && v[0] === '=' && st.formats[r + ',' + c] !== '@' ? '#FORMULA' : v);
    const cell = (r, c) => (r === 1 ? st.headers[c - 1] : (st.data[r - 2] ? st.data[r - 2][c - 1] : ''));
    const isTracker = name === 'Tracker';
    const idCol = () => st.headers.indexOf('ID');
    const sheet = {
      getName: () => name,
      getLastRow: () => (st.headers.length ? st.data.length + 1 : 0),
      getLastColumn: () => st.headers.length,
      getMaxRows: () => st.maxRows,
      insertRowAfter: () => { st.maxRows++; },
      setFrozenRows: (n) => { log.filesOps.push({ op: 'setFrozenRows', sheet: name, n }); },
      getRange(r, c, nr, nc) {
        nr = nr || 1; nc = nc || 1;
        if (r < 1 || c < 1 || r + nr - 1 > st.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
        const range = {
          getSheet: () => sheet, getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
          getDisplayValues() {
            log.displayReads++;
            if (opts.throwOnRead && isTracker) throw new Error('boom');
            const out = [];
            for (let i = 0; i < nr; i++) {
              const row = [];
              for (let j = 0; j < nc; j++) {
                const v = cell(r + i, c + j);
                row.push(isDate(v) ? fmtDate(v) : String(v === undefined ? '' : v));
              }
              out.push(row);
            }
            if (isTracker && opts.afterIdColumnRead && r === 2 && nc === 1 && c === idCol() + 1) opts.afterIdColumnRead(sheetApi);
            return out;
          },
          getDisplayValue() { const v = cell(r, c); return isDate(v) ? fmtDate(v) : String(v); },
          getRichTextValues() {
            const out = [];
            for (let i = 0; i < nr; i++) out.push([{ getLinkUrl: () => links[(r + i) + ',' + c] || null }]);
            return out;
          },
          setValue(v) {
            if (r < 2) throw new Error('a header cell was written');
            if (isTracker) log.writes.push({ row: r, col: c, header: st.headers[c - 1], op: 'set', value: v, id: st.data[r - 2][idCol()] });
            else log.filesOps.push({ op: 'setValue', sheet: name, row: r, col: c, value: v });
            st.data[r - 2][c - 1] = stored(r, c, v);
            return range;
          },
          clearContent() {
            if (r < 2) throw new Error('a header cell was cleared');
            if (isTracker) log.writes.push({ row: r, col: c, header: st.headers[c - 1], op: 'clear', id: st.data[r - 2][idCol()] });
            else log.filesOps.push({ op: 'clearContent', sheet: name, row: r, col: c });
            st.data[r - 2][c - 1] = '';
            return range;
          },
          setValues(values) {
            if (isTracker) throw new Error('setValues on Tracker is forbidden');
            log.filesOps.push({ op: 'setValues', sheet: name, row: r, col: c, values: values.map((x) => x.slice()) });
            values.forEach((vals, i) => {
              if (r + i === 1) { st.headers = vals.slice(); }
              else { st.data[r + i - 2] = vals.map((v, j) => stored(r + i, c + j, v)); }
            });
            return range;
          },
          setNumberFormat(f) {
            log.filesOps.push({ op: 'setNumberFormat', sheet: name, row: r, col: c, numRows: nr, format: f });
            for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) st.formats[(r + i) + ',' + (c + j)] = f;
            return range;
          },
          setFontWeight(w) { log.filesOps.push({ op: 'setFontWeight', sheet: name, weight: w }); return range; }
        };
        return range;
      }
    };
    const sheetApi = {
      sortById(desc) { st.data.sort((a, b) => (desc ? -1 : 1) * a[idCol()].localeCompare(b[idCol()])); },
      data: () => st.data, headers: () => st.headers,
      set(id, header, v) { st.data.find((r) => r[idCol()] === id)[st.headers.indexOf(header)] = v; },     // an edit made outside the app
      get(id, header) { return st.data.find((r) => r[idCol()] === id)[st.headers.indexOf(header)]; }
    };
    return { sheet, sheetApi, st };
  }

  const tracker = makeSheet('Tracker', opts.headers || HEADERS, opts.rows || makeRows(27));
  const sheets = [{ name: 'Tracker', obj: tracker }, { name: 'Guide', obj: null }];
  if (opts.filesRows || opts.filesHeaders) {
    sheets.push({ name: 'Files', obj: makeSheet('Files', opts.filesHeaders || FILES_HEADERS, opts.filesRows || []) });
  }
  if (opts.inboxRows || opts.inboxHeaders) {
    sheets.push({ name: 'Inbox', obj: makeSheet('Inbox', opts.inboxHeaders || INBOX_HEADERS, opts.inboxRows || []) });
  }

  const guide = new Proxy({}, { get() { log.guideTouched++; throw new Error('Guide touched'); } });
  const archive = new Proxy({}, { get() { log.archiveTouched++; throw new Error('Archive touched'); } });
  const ss = {
    getSheetByName: (n) => { if (n === 'Archive') return archive; const s = sheets.find((x) => x.name === n); return s ? (s.obj ? s.obj.sheet : guide) : null; },
    getNumSheets: () => sheets.length,
    insertSheet: (n, idx) => { log.inserted.push({ name: n, idx }); const obj = makeSheet(n, [], []); sheets.push({ name: n, obj }); return obj.sheet; }
  };

  const store = new Map();
  const cacheLog = { putAll: 0, removeAll: 0 };
  const cache = {
    get: (k) => (store.has(k) ? store.get(k) : null),
    getAll: (ks) => { const o = {}; ks.forEach((k) => { if (store.has(k)) o[k] = store.get(k); }); return o; },
    putAll: (o) => { cacheLog.putAll++; Object.keys(o).forEach((k) => { if (Buffer.byteLength(o[k], 'utf8') > 100 * 1024) throw new Error('value too large'); store.set(k, o[k]); }); },
    removeAll: (ks) => { cacheLog.removeAll++; ks.forEach((k) => store.delete(k)); }
  };
  let held = false;
  const lock = { tryLock: () => { if (opts.lockBusy) return false; held = true; return true; }, releaseLock: () => { held = false; } };
  const html = { calls: [] };
  const chain = { setTitle(t) { html.calls.push(['title', t]); return chain; }, addMetaTag(a, b) { html.calls.push(['meta', a, b]); return chain; } };

  // ---- Drive mock
  const driveFiles = opts.driveFiles || defaultDriveFiles();
  const folders = Object.assign({ [FOLDER]: true, OTHER_FOLDER: true }, opts.folders || {});
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const mkFolder = (id) => ({
    getId: () => id, getUrl: () => 'https://drive.google.com/drive/folders/' + id,
    // Worst case on purpose: trashed children and shortcuts are returned too; Code.gs must filter them.
    getFiles: () => iter(driveFiles.filter((f) => f.parents.includes(id)).map(mkFile))
  });
  const mkFile = (f) => ({
    getId: () => f.id, getName: () => f.name, getUrl: () => 'https://drive.google.com/file/d/' + f.id + '/view?usp=drivesdk',
    getMimeType: () => f.mime || 'application/pdf', getLastUpdated: () => new Date(f.updated), isTrashed: () => !!f.trashed,
    getParents: () => iter(f.parents.map(mkFolder))
  });
  const DriveApp = {
    getFolderById: (id) => { if (opts.driveDown || !folders[id]) throw new Error('Folder not found'); return mkFolder(id); },
    getFileById: (id) => { if (opts.driveDown) throw new Error('down'); const f = driveFiles.find((x) => x.id === id); if (!f) throw new Error('File not found'); return mkFile(f); }
  };

  // ---- Triggers: the project's installed triggers; creating one adds to the list
  const triggers = (opts.triggers || []).map((h) => ({ getHandlerFunction: () => h }));
  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    newTrigger: (h) => ({ forSpreadsheet: (x) => { assert.strictEqual(x, ss); return { onEdit: () => ({ create: () => { triggers.push({ getHandlerFunction: () => h }); } }) }; } })
  };

  const props = Object.assign({ FILES_FOLDER_ID: FOLDER }, opts.props || {});   // Script Properties; set a key to null to unset it
  const ctx = vm.createContext({
    console: { warn() {}, error() {}, log(m) { log.logged.push(String(m)); } },
    SpreadsheetApp: { getActiveSpreadsheet: () => (opts.noSpreadsheet ? null : ss), flush: () => { log.flushes++; } },
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => lock },
    HtmlService: { createHtmlOutputFromFile: (n) => { html.calls.push(['file', n]); return chain; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
    Session: { getScriptTimeZone: () => 'UTC' },
    Utilities: { formatDate: (d, tz, f) => { assert.strictEqual(f, 'yyyy-MM-dd'); return fmtDate(d); } },
    DriveApp, ScriptApp
  });
  vm.runInContext(CODE, ctx);
  const call = (fn, ...args) => JSON.parse(JSON.stringify(ctx[fn](...args)));
  // Fires the installed edit trigger for a hand-made edit of `headers` (first..last) on rows firstRow..firstRow+numRows-1 of a tab.
  // e.value is wrong on purpose: the handler must read the live cells.
  const edit = (firstRow, numRows, firstHeader, lastHeader, sheet) => {
    const sh = sheet || tracker.sheet, hs = tracker.st.headers;
    const c = hs.indexOf(firstHeader) + 1, c2 = hs.indexOf(lastHeader || firstHeader) + 1;
    return ctx.onTrackerEdit({ range: sh.getRange(firstRow, c, numRows, c2 - c + 1), value: 'Skip', oldValue: 'x' });
  };
  const filesSheet = () => { const s = sheets.find((x) => x.name === 'Files'); return s ? s.obj : null; };
  const inboxSheet = () => { const s = sheets.find((x) => x.name === 'Inbox'); return s ? s.obj : null; };
  return { ctx, call, edit, makeSheet, triggers, log, sheetApi: tracker.sheetApi, store, cacheLog, html, isLockHeld: () => held, filesSheet, inboxSheet, trackerData: () => JSON.stringify(tracker.st.data) };
}

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); }
}
const english = (s) => typeof s === 'string' && /[A-Za-z]{3}/.test(s) && !/[؀-ۿ]/.test(s);   // UI messages are English

/* ======================================================================== V1 */
console.log('Code.gs — V1 (regression)');

test('doGet serves Index with title and viewport', () => {
  const t = setup(); t.ctx.doGet();
  assert.deepStrictEqual(t.html.calls[0], ['file', 'Index']);
  assert(t.html.calls.some((c) => c[0] === 'meta' && c[1] === 'viewport'));
  assert(t.html.calls.some((c) => c[0] === 'title'));
});

test('getJobs returns all 27 jobs with parsed fields', () => {
  const t = setup(); const r = t.call('getJobs');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.jobs.length, 27); assert.strictEqual(r.cached, false);
  const j1 = r.jobs[0];
  assert.strictEqual(j1.id, 'J001'); assert.strictEqual(j1.match, 42); assert.strictEqual(typeof j1.match, 'number');
  assert.strictEqual(j1.dateFound, '2026-11-02'); assert.strictEqual(j1.pkg, 'CV+CL');
  assert(j1.notes.startsWith('T50 M26 D5.'));
  assert.strictEqual(r.jobs[2].hardStopKind, 'stop'); assert.strictEqual(r.jobs[3].hardStopKind, 'confirm'); assert.strictEqual(r.jobs[0].hardStopKind, '');
  assert.strictEqual(r.jobs[3].applyUrl, 'SAME (Apply button on the Job URL page)');
  assert(!('row' in j1));
});

test('second getJobs is served from cache; forceRefresh bypasses it', () => {
  const t = setup(); t.call('getJobs'); const reads = t.log.displayReads;
  const r2 = t.call('getJobs'); assert.strictEqual(r2.cached, true); assert.strictEqual(t.log.displayReads, reads);
  const r3 = t.call('getJobs', true); assert.strictEqual(r3.cached, false); assert(t.log.displayReads > reads);
  assert.strictEqual(t.call('getJobs').cached, true);
});

test('setDecision Go writes exactly ONE cell: Decision of that ID (even after the Sheet is sorted)', () => {
  const t = setup(); t.call('getJobs');
  t.sheetApi.sortById(true);
  const r = t.call('setDecision', 'J007', 'Go');                                 // J007: Status "Needs Input"
  assert.strictEqual(r.ok, true); assert.strictEqual(r.job.id, 'J007'); assert.strictEqual(r.job.decision, 'Go');
  assert.strictEqual(t.log.writes.length, 1);
  const w = t.log.writes[0];
  assert.strictEqual(w.header, 'Decision'); assert.strictEqual(w.id, 'J007'); assert.strictEqual(w.value, 'Go');
  assert.strictEqual(t.log.guideTouched, 0);
  assert.strictEqual(t.log.filesOps.length, 0);
  const others = t.sheetApi.data().filter((row) => row[13] !== '');
  assert.strictEqual(others.length, 1); assert.strictEqual(others[0][0], 'J007');
});

test('write invalidates the cache; next getJobs shows the new Decision', () => {
  const t = setup(); t.call('getJobs'); assert.strictEqual(t.call('getJobs').cached, true);
  t.call('setDecision', 'J010', 'Skip');
  const r = t.call('getJobs'); assert.strictEqual(r.cached, false);
  assert.strictEqual(r.jobs.find((j) => j.id === 'J010').decision, 'Skip');
  assert(t.log.flushes >= 1);
});

test('Skip then Clear: Clear uses clearContent and returns empty decision', () => {
  const t = setup(); t.call('setDecision', 'J002', 'Skip');
  const r = t.call('setDecision', 'J002', '');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.job.decision, '');
  const own = t.log.writes.filter((w) => w.header === 'Decision');
  assert.deepStrictEqual(own.map((w) => w.op), ['set', 'clear']);
  assert(t.log.writes.every((w) => w.id === 'J002' && (w.header === 'Decision' || w.header === 'Status')));
  assert.strictEqual(t.call('setDecision', 'J002', null).ok, true);
});

test('invalid Decision values are rejected and nothing is written', () => {
  const t = setup();
  ['go', 'GO', 'Skipped', ' Go', 'Go ', 'Applied', 'Go;DROP', '=1+1', 123, true, {}, ['Go'], 'Status'].forEach((v) => {
    const r = t.call('setDecision', 'J001', v);
    assert.strictEqual(r.ok, false, 'accepted ' + JSON.stringify(v)); assert.strictEqual(r.code, 'BAD_DECISION'); assert(english(r.error));
  });
  assert.strictEqual(t.log.writes.length, 0);
});

test('invalid IDs are rejected', () => {
  const t = setup();
  ['', '  ', undefined, null, 5, {}, 'J001\nJ002', '../x', 'J001;', 'a'.repeat(50)].forEach((v) => {
    const r = t.call('setDecision', v, 'Go'); assert.strictEqual(r.ok, false, JSON.stringify(v)); assert.strictEqual(r.code, 'BAD_ID');
  });
  assert.strictEqual(t.log.writes.length, 0);
});

test('unknown ID -> English not-found error, nothing written', () => {
  const t = setup(); const r = t.call('setDecision', 'J999', 'Go');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'NOT_FOUND'); assert(r.error.includes('J999'));
  assert.strictEqual(t.log.writes.length, 0);
});

test('duplicate ID -> refuses to write', () => {
  const rows = makeRows(5); rows[3][0] = 'J002';
  const t = setup({ rows }); const r = t.call('setDecision', 'J002', 'Go');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'DUPLICATE'); assert.strictEqual(t.log.writes.length, 0);
});

test('ID re-check: rows move between find and write -> aborts, nothing written', () => {
  let fired = false;
  const t = setup({ afterIdColumnRead: (api) => { if (!fired) { fired = true; api.sortById(true); } } });
  const r = t.call('setDecision', 'J001', 'Go');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'ID_CHANGED'); assert.strictEqual(t.log.writes.length, 0);
});

test('columns are found by header name, not position (reordered columns work)', () => {
  const order = HEADERS.map((_, i) => i).reverse();
  const headers = order.map((i) => HEADERS[i]);
  const rows = makeRows(6).map((r) => order.map((i) => r[i]));
  const t = setup({ headers, rows });
  const r = t.call('getJobs'); assert.strictEqual(r.ok, true); assert.strictEqual(r.jobs[0].id, 'J001'); assert.strictEqual(r.jobs[0].company, 'Company 1');
  assert.strictEqual(t.call('setDecision', 'J003', 'Go').ok, true);
  assert.strictEqual(t.log.writes[0].header, 'Decision'); assert.strictEqual(t.log.writes[0].id, 'J003');
});

test('extra columns after Q are ignored', () => {
  const headers = HEADERS.concat(['My extra']); const rows = makeRows(3).map((r) => r.concat(['x']));
  const t = setup({ headers, rows }); assert.strictEqual(t.call('getJobs').jobs.length, 3);
});

test('missing header -> clear English error naming the column and the tab', () => {
  const headers = HEADERS.slice(); headers[headers.indexOf('Decision')] = 'Decison';
  const t = setup({ headers }); const r = t.call('getJobs');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'MISSING_HEADER'); assert(r.error.includes('Decision') && r.error.includes('Tracker'));
  const w = t.call('setDecision', 'J001', 'Go'); assert.strictEqual(w.ok, false); assert.strictEqual(t.log.writes.length, 0);
});

test('Match % parsing: "85%", "85,5", "", garbage', () => {
  const rows = makeRows(4); rows[0][11] = '85%'; rows[1][11] = '85,5'; rows[2][11] = ''; rows[3][11] = 'n/a';
  const t = setup({ rows }); assert.deepStrictEqual(t.call('getJobs').jobs.map((j) => j.match), [85, 85.5, null, null]);
});

test('rows without an ID are skipped', () => {
  const rows = makeRows(4); rows[1][0] = '';
  assert.strictEqual(setup({ rows }).call('getJobs').jobs.length, 3);
});

test('hyperlink behind a label is used for URL cells; plain text stays text', () => {
  const rows = makeRows(4); rows[0][8] = 'Open posting'; rows[3][9] = 'SAME (Apply button on the Job URL page)';
  const t = setup({ rows, links: { '2,9': 'https://real.example/job', '5,10': 'http://insecure.example' } });
  const j = t.call('getJobs').jobs;
  assert.strictEqual(j[0].jobUrl, 'https://real.example/job');
  assert.strictEqual(j[3].applyUrl, 'SAME (Apply button on the Job URL page)');
});

test('large data is cached in chunks under 100 KB and round-trips exactly (emoji at boundaries)', () => {
  const rows = makeRows(600).map((r, i) => { r[16] = ('T50 M26 D5. ' + '😀ملاحظة طويلة جداً '.repeat(60)) + i; return r; });
  const t = setup({ rows }); const a = t.call('getJobs'); assert.strictEqual(a.cached, false);
  const chunks = [...t.store.keys()].filter((k) => /:\d+$/.test(k)).length; assert(chunks > 3, 'expected several chunks, got ' + chunks);
  const b = t.call('getJobs'); assert.strictEqual(b.cached, true); assert.deepStrictEqual(b.jobs, a.jobs);
  for (const v of t.store.values()) assert(!/[\uD800-\uDBFF]$/.test(v), 'chunk ends with a lone high surrogate');
});

test('an expired chunk is treated as a cache miss, not an error', () => {
  const t = setup(); t.call('getJobs'); t.store.delete([...t.store.keys()].find((k) => /:0$/.test(k)));
  const r = t.call('getJobs'); assert.strictEqual(r.ok, true); assert.strictEqual(r.cached, false);
});

test('lock busy: setDecision reports BUSY (English), getJobs still answers without caching', () => {
  const t = setup({ lockBusy: true });
  const w = t.call('setDecision', 'J001', 'Go'); assert.strictEqual(w.ok, false); assert.strictEqual(w.code, 'BUSY'); assert.strictEqual(t.log.writes.length, 0);
  const r = t.call('getJobs'); assert.strictEqual(r.ok, true); assert.strictEqual(r.cached, false);
  assert.strictEqual(t.call('getJobs').cached, false);
});

test('lock is always released (success and failure)', () => {
  const t = setup(); t.call('setDecision', 'J001', 'Go'); assert.strictEqual(t.isLockHeld(), false);
  t.call('setDecision', 'J404', 'Go'); assert.strictEqual(t.isLockHeld(), false);
  t.call('getJobs', true); assert.strictEqual(t.isLockHeld(), false);
});

test('unexpected exception -> generic English message, no stack leaked', () => {
  const r = setup({ throwOnRead: true }).call('getJobs');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'UNEXPECTED'); assert(!/boom|at /.test(r.error));
});

test('script not bound to a spreadsheet -> clear English error', () => {
  const r = setup({ noSpreadsheet: true }).call('getJobs'); assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'NO_SS');
});

test('getJobs keeps working when Drive is down (V2 is independent of V1)', () => {
  const t = setup({ driveDown: true }); assert.strictEqual(t.call('getJobs').ok, true);
  assert.strictEqual(t.call('setDecision', 'J001', 'Go').ok, true);
});

test('the Guide and Archive tabs are never touched', () => {
  const t = setup(); t.call('getJobs'); t.call('setDecision', 'J001', 'Go'); t.call('setDecision', 'J001', '');
  t.call('getFiles'); t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002');
  t.call('setStatus', 'J001', 'Applied', 'Needs Input'); t.edit(2, 1, 'Decision'); t.ctx.reconcileSkipped();
  assert.strictEqual(t.log.guideTouched, 0); assert.strictEqual(t.log.archiveTouched, 0);
});

/* ======================================================================== V2 */
console.log('\nCode.gs — V2 (Files)');

test('only the API, the edit trigger and the two editor functions are public; helpers end with "_"', () => {
  const t = setup();
  const pub = Object.keys(t.ctx).filter((k) => typeof t.ctx[k] === 'function' && !k.endsWith('_')).sort();
  assert.deepStrictEqual(pub, ['addJobLink', 'doGet', 'getFiles', 'getJobs', 'installTriggers', 'linkFile', 'onTrackerEdit', 'reconcileSkipped', 'setDecision', 'setStatus']);
});

test('getFiles with no Files tab: no links, folder listing newest-first without trashed files, and NO tab is created', () => {
  const t = setup(); const r = t.call('getFiles');
  assert.strictEqual(r.ok, true); assert.deepStrictEqual(r.links, []);
  assert.deepStrictEqual(r.folder.files.map((f) => f.id), ['FILE_CV_NEW_0002', 'FILE_CL_00000003', 'FILE_CV_OLD_0001']);
  assert.strictEqual(r.folder.url, 'https://drive.google.com/drive/folders/' + FOLDER);
  assert(r.folder.files.every((f) => f.url.startsWith('https://drive.google.com/') && f.name));
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0);
});

test('linkFile: creates the Files tab (last, with bold frozen headers) and appends exactly one row; Tracker and Drive untouched', () => {
  const t = setup(); const before = t.trackerData();
  const r = t.call('linkFile', 'J005', 'CV', 'FILE_CV_NEW_0002');
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(t.log.inserted, [{ name: 'Files', idx: 2 }]);           // after Tracker and Guide
  const ops = t.log.filesOps;
  assert.strictEqual(JSON.stringify(ops[0].values), JSON.stringify([FILES_HEADERS]));
  assert(ops.some((o) => o.op === 'setFontWeight' && o.weight === 'bold') && ops.some((o) => o.op === 'setFrozenRows' && o.n === 1));
  const rowOp = ops.find((o) => o.op === 'setValues' && o.row === 2);
  assert.strictEqual(rowOp.values.length, 1);
  assert.strictEqual(JSON.stringify(rowOp.values[0].slice(0, 3)), JSON.stringify(['J005', 'CV', 'FILE_CV_NEW_0002']));
  assert(isDate(rowOp.values[0][3]));
  assert(ops.some((o) => o.op === 'setNumberFormat' && o.row === 2 && o.col === 4 && o.format === 'yyyy-mm-dd'));
  assert.deepStrictEqual(r.link, { jobId: 'J005', type: 'CV', fileId: 'FILE_CV_NEW_0002', date: r.link.date, name: 'CV 2026 (Backend).pdf', url: r.link.url, inFolder: true });
  assert(/^\d{4}-\d{2}-\d{2}$/.test(r.link.date));
  assert.strictEqual(t.log.writes.length, 0);                                      // no Tracker cell written
  assert.strictEqual(t.trackerData(), before);
});

test('after linking, getFiles returns the link with the file name; cache is invalidated by the write', () => {
  const t = setup(); t.call('getFiles'); assert.strictEqual(t.call('getFiles').cached, true);
  t.call('linkFile', 'J005', 'CV', 'FILE_CV_NEW_0002');
  const r = t.call('getFiles'); assert.strictEqual(r.cached, false);
  assert.strictEqual(r.links.length, 1);
  assert.deepStrictEqual({ ...r.links[0], url: '' }, { jobId: 'J005', type: 'CV', fileId: 'FILE_CV_NEW_0002', date: r.links[0].date, name: 'CV 2026 (Backend).pdf', url: '', inFolder: true });
  assert(/^\d{4}-\d{2}-\d{2}$/.test(r.links[0].date));
  assert.strictEqual(t.call('getFiles').cached, true);
});

test('a link to a file that later left the folder is still listed (no name, inFolder=false)', () => {
  const t = setup({ filesRows: [['J001', 'CV', 'FILE_GONE_000001', '2026-11-20']] });
  const r = t.call('getFiles'); assert.strictEqual(r.links[0].inFolder, false); assert.strictEqual(r.links[0].name, ''); assert.strictEqual(r.links[0].url, '');
});

test('linkFile accepts a bare ID and Drive / Docs link shapes', () => {
  const t = setup();
  const refs = [
    'FILE_CV_NEW_0002',
    ' https://drive.google.com/file/d/FILE_CV_NEW_0002/view?usp=sharing ',
    'https://docs.google.com/document/d/FILE_CV_NEW_0002/edit',
    'https://drive.google.com/open?id=FILE_CV_NEW_0002&usp=drive_fs',
    'https://drive.google.com/uc?export=download&id=FILE_CV_NEW_0002'
  ];
  refs.forEach((ref, i) => {
    const r = t.call('linkFile', 'J00' + (i + 1), 'CV', ref);
    assert.strictEqual(r.ok, true, ref + ' -> ' + JSON.stringify(r)); assert.strictEqual(r.link.fileId, 'FILE_CV_NEW_0002');
  });
});

test('bad file references are rejected: nothing written, no tab created', () => {
  const t = setup();
  ['javascript:alert(1)', 'http://drive.google.com/file/d/FILE_CV_NEW_0002/view', 'https://evil.example/file/d/FILE_CV_NEW_0002/view',
    'https://drive.google.com.evil.example/file/d/FILE_CV_NEW_0002/view', 'https://drive.google.com/drive/folders/FILE_CV_NEW_0002',
    '', '   ', 'short', 'x'.repeat(150), 'FILE_CV_NEW_0002; DROP', 123, null, undefined, {}].forEach((ref) => {
    const r = t.call('linkFile', 'J001', 'CV', ref);
    assert.strictEqual(r.ok, false, 'accepted ' + JSON.stringify(ref)); assert.strictEqual(r.code, 'BAD_FILE_REF'); assert(english(r.error));
  });
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0);
});

test('only "CV" and "Cover Letter" are accepted as Type', () => {
  const t = setup();
  ['cv', 'CV ', 'Resume', 'Cover letter', '', 5, null, {}].forEach((v) => {
    const r = t.call('linkFile', 'J001', v, 'FILE_CV_NEW_0002'); assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'BAD_TYPE');
  });
  assert.strictEqual(t.call('linkFile', 'J001', 'Cover Letter', 'FILE_CL_00000003').ok, true);
  assert.strictEqual(t.log.filesOps.filter((o) => o.op === 'setValues' && o.row === 2).length, 1);
});

test('bad job IDs: invalid -> BAD_ID, unknown -> NOT_FOUND; neither creates the tab', () => {
  const t = setup();
  assert.strictEqual(t.call('linkFile', '../x', 'CV', 'FILE_CV_NEW_0002').code, 'BAD_ID');
  const r = t.call('linkFile', 'J999', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(r.code, 'NOT_FOUND'); assert(r.error.includes('J999'));
  assert.strictEqual(t.log.inserted.length, 0);
});

test('file checks: unknown file, trashed, and outside the folder are rejected before anything is written', () => {
  const t = setup();
  const a = t.call('linkFile', 'J001', 'CV', 'FILE_DOES_NOT_EXIST'); assert.strictEqual(a.code, 'NO_FILE');
  const b = t.call('linkFile', 'J001', 'CV', 'FILE_TRASHED_004'); assert.strictEqual(b.code, 'FILE_TRASHED');
  const c = t.call('linkFile', 'J001', 'CV', 'FILE_ELSEWHERE_05'); assert.strictEqual(c.code, 'NOT_IN_FOLDER');
  [a, b, c].forEach((r) => assert(english(r.error)));
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0);
});

test('shortcuts: left out of the folder listing, and linking one is refused (SHORTCUT) before anything is written', () => {
  const shortcut = { id: 'FILE_SHORTCUT_006', name: 'Shortcut to CV.pdf', updated: 9000, parents: [FOLDER], mime: 'application/vnd.google-apps.shortcut' };
  const t = setup({ driveFiles: defaultDriveFiles().concat([shortcut]) });
  assert.deepStrictEqual(t.call('getFiles').folder.files.map((f) => f.id), ['FILE_CV_NEW_0002', 'FILE_CL_00000003', 'FILE_CV_OLD_0001']);
  const r = t.call('linkFile', 'J001', 'CV', 'FILE_SHORTCUT_006');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'SHORTCUT'); assert(english(r.error));
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0);
  assert.strictEqual(t.isLockHeld(), false);
});

test('trashed files and shortcuts do not use up the 300-file picker cap', () => {
  const junk = []; for (let i = 0; i < 50; i++) junk.push({ id: 'FILE_JUNK_' + String(i).padStart(6, '0'), name: 'j' + i, updated: 10000 + i, parents: [FOLDER], trashed: i % 2 === 0, mime: i % 2 ? 'application/vnd.google-apps.shortcut' : undefined });
  const many = []; for (let i = 0; i < 400; i++) many.push({ id: 'FILE_BULK_' + String(i).padStart(6, '0'), name: 'f' + i, updated: i, parents: [FOLDER] });
  const files = setup({ driveFiles: junk.concat(many) }).call('getFiles').folder.files;
  assert.strictEqual(files.length, 300);
  assert(files.every((f) => f.id.startsWith('FILE_BULK_')));
});

test('duplicates: same job+type+file refused; same file with another type or job is fine', () => {
  const t = setup();
  assert.strictEqual(t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002').ok, true);
  const dup = t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(dup.code, 'DUP_LINK');
  assert.strictEqual(t.call('linkFile', 'J001', 'Cover Letter', 'FILE_CV_NEW_0002').ok, true);
  assert.strictEqual(t.call('linkFile', 'J002', 'CV', 'FILE_CV_NEW_0002').ok, true);
  assert.strictEqual(t.call('linkFile', 'J001', 'CV', 'FILE_CV_OLD_0001').ok, true);          // several CV versions per job
  const r = t.call('getFiles', true); assert.strictEqual(r.links.length, 4);
  assert.deepStrictEqual(r.links.filter((l) => l.jobId === 'J001').map((l) => l.fileId), ['FILE_CV_NEW_0002', 'FILE_CV_NEW_0002', 'FILE_CV_OLD_0001']);
});

test('links are keyed by JobID, so sorting the Tracker never moves them', () => {
  const t = setup(); t.call('linkFile', 'J007', 'CV', 'FILE_CV_NEW_0002');
  t.sheetApi.sortById(true);
  assert.strictEqual(t.call('getFiles', true).links[0].jobId, 'J007');
  assert.strictEqual(t.call('linkFile', 'J008', 'CV', 'FILE_CV_OLD_0001').ok, true);
});

test('existing Files tab: extra columns and a different column order are respected', () => {
  const t = setup({ filesHeaders: ['Date', 'Note', 'FileId', 'JobID', 'Type'], filesRows: [['2026-11-01', 'mine', 'FILE_CL_00000003', 'J002', 'Cover Letter']] });
  const r0 = t.call('getFiles'); assert.deepStrictEqual(r0.links.map((l) => [l.jobId, l.type, l.fileId]), [['J002', 'Cover Letter', 'FILE_CL_00000003']]);
  const r = t.call('linkFile', 'J003', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(r.ok, true);
  const row = t.log.filesOps.find((o) => o.op === 'setValues' && o.row === 3).values[0];
  assert.strictEqual(row.length, 5);
  assert.strictEqual(JSON.stringify([row[1], row[2], row[3], row[4]]), JSON.stringify(['', 'FILE_CV_NEW_0002', 'J003', 'CV']));
  assert(isDate(row[0]));
  assert.strictEqual(t.log.inserted.length, 0);
});

test('Files tab with a missing header -> English error naming the column and the Files tab; nothing written', () => {
  const t = setup({ filesHeaders: ['JobID', 'Type', 'File', 'Date'], filesRows: [['J001', 'CV', 'x', '2026-11-01']] });
  const g = t.call('getFiles'); assert.strictEqual(g.ok, false); assert.strictEqual(g.code, 'MISSING_HEADER'); assert(g.error.includes('FileId') && g.error.includes('Files'));
  const l = t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(l.code, 'MISSING_HEADER');
  assert.strictEqual(t.log.filesOps.length, 0);
});

test('lock busy: linkFile -> BUSY, nothing written; the lock is released after every outcome', () => {
  const b = setup({ lockBusy: true }); const r = b.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002');
  assert.strictEqual(r.code, 'BUSY'); assert.strictEqual(b.log.inserted.length, 0);
  const t = setup(); t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(t.isLockHeld(), false);
  t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002'); assert.strictEqual(t.isLockHeld(), false);
  t.call('linkFile', 'J001', 'CV', 'FILE_DOES_NOT_EXIST'); assert.strictEqual(t.isLockHeld(), false);
});

test('folder: Script Property overrides the default; an unreachable folder -> English NO_FOLDER', () => {
  const t = setup({ props: { FILES_FOLDER_ID: 'OTHER_FOLDER' }, driveFiles: defaultDriveFiles().concat([{ id: 'FILE_IN_OTHER_001', name: 'x.pdf', updated: 1, parents: ['OTHER_FOLDER'] }]) });
  assert.deepStrictEqual(t.call('getFiles').folder.files.map((f) => f.id), ['FILE_IN_OTHER_001']);
  assert.strictEqual(t.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002').code, 'NOT_IN_FOLDER');   // default folder no longer applies
  const bad = setup({ props: { FILES_FOLDER_ID: 'NOPE' } });
  const g = bad.call('getFiles'); assert.strictEqual(g.code, 'NO_FOLDER'); assert(english(g.error));
  assert.strictEqual(bad.call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002').code, 'NO_FOLDER');
  assert.strictEqual(bad.log.inserted.length, 0);
  const unset = setup({ props: { FILES_FOLDER_ID: null } });              // property missing and the code default is empty
  assert.strictEqual(unset.call('getFiles').code, 'NO_FOLDER');
  assert.strictEqual(unset.call('getJobs').ok, true);                     // V1 features keep working
});

test('the folder picker is capped at 300 files', () => {
  const many = []; for (let i = 0; i < 400; i++) many.push({ id: 'FILE_BULK_' + String(i).padStart(6, '0'), name: 'f' + i, updated: i, parents: [FOLDER] });
  assert.strictEqual(setup({ driveFiles: many }).call('getFiles').folder.files.length, 300);
});

test('a Drive error is reported as a generic English message without leaking details', () => {
  const r = setup({ driveDown: true }).call('linkFile', 'J001', 'CV', 'FILE_CV_NEW_0002');
  assert.strictEqual(r.ok, false); assert(english(r.error));
});

// ---------------------------------------------------------------- Job links (Inbox)
console.log('Job links (Inbox)');
const GOOD_URL = 'https://jobs.example.com/view/12345?ref=abc';
const inboxData = (t) => t.inboxSheet().sheetApi.data();

test('addJobLink: the first link creates the Inbox tab (Date | URL, bold + frozen header) and appends one row', () => {
  const t = setup(); const before = t.trackerData();
  const r = t.call('addJobLink', GOOD_URL);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.link.url, GOOD_URL); assert(/^\d{4}-\d{2}-\d{2}$/.test(r.link.date));
  assert.deepStrictEqual(t.log.inserted, [{ name: 'Inbox', idx: 2 }]);                  // after Tracker and Guide
  const inbox = t.inboxSheet();
  assert.strictEqual(JSON.stringify(inbox.sheetApi.headers()), '["Date","URL"]');
  assert.strictEqual(inbox.sheetApi.data().length, 1);
  assert(isDate(inbox.sheetApi.data()[0][0])); assert.strictEqual(inbox.sheetApi.data()[0][1], GOOD_URL);
  const ops = t.log.filesOps;
  assert(ops.every((o) => o.sheet === 'Inbox'), 'only the Inbox tab is written');
  assert(ops.some((o) => o.op === 'setFrozenRows') && ops.some((o) => o.op === 'setFontWeight' && o.weight === 'bold'));
  assert(ops.some((o) => o.op === 'setNumberFormat' && o.col === 2 && o.format === '@'));          // the URL cell is plain text
  assert(ops.some((o) => o.op === 'setNumberFormat' && o.col === 1 && o.format === 'yyyy-mm-dd'));
  assert.strictEqual(t.log.writes.length, 0); assert.strictEqual(t.trackerData(), before);          // Tracker is never written
  assert.strictEqual(t.log.guideTouched, 0);
});

test('addJobLink: stores the link as pasted (trimmed); later links are appended and the header is not rewritten', () => {
  const t = setup();
  assert.strictEqual(t.call('addJobLink', '  ' + GOOD_URL + '\n').link.url, GOOD_URL);
  assert.strictEqual(t.call('addJobLink', 'https://boards.example.org/acme/jobs/42').ok, true);
  assert.strictEqual(t.log.inserted.length, 1);
  assert.deepStrictEqual(inboxData(t).map((r) => r[1]), [GOOD_URL, 'https://boards.example.org/acme/jobs/42']);
  assert.strictEqual(t.log.filesOps.filter((o) => o.op === 'setValues' && o.row === 1).length, 1);   // header written once
});

test('addJobLink accepts ordinary job links (query, fragment, port, upper case, punycode, encoded path, 2000 chars)', () => {
  const t = setup();
  ['https://www.linkedin.com/jobs/view/123456/', 'https://boards.example.org/acme/jobs/42?gh_src=x&utm_source=y', 'HTTPS://EXAMPLE.ORG/Jobs/7#apply',
    'https://example.org:8443/job/9', 'https://xn--mgbh0fb.example/job', 'https://example.org/jobs/%D8%B3', 'https://example.net/' + 'a'.repeat(1980)
  ].forEach((u) => { const r = t.call('addJobLink', u); assert.strictEqual(r.ok, true, u.slice(0, 60) + ' -> ' + JSON.stringify(r)); });
  assert.strictEqual(inboxData(t).length, 7);
});

test('addJobLink rejects anything but one https link with a real host name: BAD_URL, nothing written, no tab created', () => {
  const t = setup();
  ['http://jobs.example.com/1', 'javascript:alert(1)', 'data:text/html,<script>1</script>', 'ftp://example.com/x', '//example.com/x', 'jobs.example.com/1',
    'https://', 'https://localhost/x', 'https://10.0.0.1/x', 'https://example.com@evil.example/x', 'https://evil.example@example.com/',
    'https://exa mple.com/x', 'https://example.com/a b', 'https://example.com/\u0000', 'https://example.com/' + 'a'.repeat(2000),
    'https://example.com/x https://example.org/y', '=HYPERLINK("https://example.com")', '', '   ', 'not a link', 123, null, undefined, {}, ['https://example.com/x']
  ].forEach((u) => {
    const r = t.call('addJobLink', u);
    assert.strictEqual(r.ok, false, 'accepted ' + JSON.stringify(u)); assert.strictEqual(r.code, 'BAD_URL'); assert(english(r.error));
  });
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0); assert.strictEqual(t.log.writes.length, 0);
});

test('addJobLink: a link already in the Inbox is refused (DUP_URL), whatever the case, fragment or trailing slash; another query is a new link', () => {
  const t = setup({ inboxRows: [['2026-11-20', 'https://jobs.example.com/view/12345']] });
  ['https://jobs.example.com/view/12345', 'https://JOBS.example.com/view/12345/', 'https://jobs.example.com/view/12345#apply'].forEach((u) => {
    const r = t.call('addJobLink', u); assert.strictEqual(r.ok, false, u); assert.strictEqual(r.code, 'DUP_URL'); assert(english(r.error));
  });
  assert.strictEqual(inboxData(t).length, 1); assert.strictEqual(t.log.filesOps.length, 0);
  assert.strictEqual(t.call('addJobLink', 'https://jobs.example.com/view/12345?ref=2').ok, true);
  assert.strictEqual(inboxData(t).length, 2);
});

test('addJobLink: a link Tracker already has (Job URL, Apply URL, or the hyperlink behind a label) is refused and no Inbox tab is created', () => {
  const rows = makeRows(27); rows[0][8] = 'See posting';                       // J001: the cell shows a label, the hyperlink is hidden
  const t = setup({ rows, links: { '2,9': 'https://hidden.example/job/1' } });
  ['https://example.com/jobs/5', 'https://example.com/apply/5', 'https://EXAMPLE.com/jobs/5/', 'https://example.com/jobs/5#x', 'https://hidden.example/job/1'].forEach((u) => {
    const r = t.call('addJobLink', u); assert.strictEqual(r.ok, false, u); assert.strictEqual(r.code, 'DUP_URL');
  });
  assert.strictEqual(t.log.inserted.length, 0); assert.strictEqual(t.log.filesOps.length, 0); assert.strictEqual(t.log.writes.length, 0);
  assert.strictEqual(t.call('addJobLink', 'https://example.com/jobs/5000').ok, true);          // a different job is fine
});

test('addJobLink: lock busy -> BUSY and nothing written; the lock is released after every outcome', () => {
  const b = setup({ lockBusy: true }); const r = b.call('addJobLink', GOOD_URL);
  assert.strictEqual(r.code, 'BUSY'); assert.strictEqual(b.log.inserted.length, 0); assert.strictEqual(b.log.filesOps.length, 0);
  const t = setup();
  t.call('addJobLink', GOOD_URL); assert.strictEqual(t.isLockHeld(), false);
  t.call('addJobLink', GOOD_URL); assert.strictEqual(t.isLockHeld(), false);        // duplicate
  t.call('addJobLink', 'nope'); assert.strictEqual(t.isLockHeld(), false);          // invalid
  const u = setup({ throwOnRead: true }); const x = u.call('addJobLink', GOOD_URL);   // Tracker unreadable
  assert.strictEqual(x.code, 'UNEXPECTED'); assert.strictEqual(u.isLockHeld(), false); assert.strictEqual(u.log.inserted.length, 0);
});

test('addJobLink: an Inbox tab with extra columns and another column order is respected', () => {
  const t = setup({ inboxHeaders: ['Note', 'URL', 'Date', 'JobID'], inboxRows: [['x', 'https://old.example/1', '2026-11-01', 'J001']] });
  assert.strictEqual(t.call('addJobLink', GOOD_URL).ok, true);
  const row = inboxData(t)[1];
  assert.strictEqual(row[1], GOOD_URL); assert(isDate(row[2])); assert.strictEqual(row[0], ''); assert.strictEqual(row[3], '');
  assert.deepStrictEqual(t.inboxSheet().sheetApi.headers(), ['Note', 'URL', 'Date', 'JobID']); assert.strictEqual(t.log.inserted.length, 0);
});

test('addJobLink: an Inbox tab without a URL header -> English error naming the column and the tab; nothing written', () => {
  const t = setup({ inboxHeaders: ['Date', 'Link'], inboxRows: [] });
  const r = t.call('addJobLink', GOOD_URL);
  assert.strictEqual(r.ok, false); assert.strictEqual(r.code, 'MISSING_HEADER'); assert(r.error.includes('URL') && r.error.includes('Inbox') && english(r.error));
  assert.strictEqual(t.log.filesOps.length, 0); assert.strictEqual(inboxData(t).length, 0);
});

test('addJobLink does not need Drive, and getJobs / setDecision keep working after it', () => {
  const t = setup({ driveDown: true });
  assert.strictEqual(t.call('addJobLink', GOOD_URL).ok, true);
  assert.strictEqual(t.call('getJobs').ok, true); assert.strictEqual(t.call('setDecision', 'J001', 'Go').ok, true);
  assert.strictEqual(t.log.writes.length, 1);                                       // only the Decision cell, as before
});

// ---------------------------------------------------------------- Status and the Skip rule
console.log('Status and the Skip rule');
const cells = (t) => t.log.writes.map((w) => [w.id, w.header, w.op === 'clear' ? '' : w.value]);

test('setStatus writes exactly one cell (Status of that ID, even after sorting) and returns the fresh job', () => {
  const t = setup(); t.call('getJobs'); t.sheetApi.sortById(true);
  t.sheetApi.set('J007', 'Salary', '€9999');                                      // changed in the Sheet since the page loaded
  const r = t.call('setStatus', 'J007', 'Applied', 'Needs Input');
  assert.strictEqual(r.ok, true); assert.strictEqual(r.job.id, 'J007'); assert.strictEqual(r.job.status, 'Applied'); assert.strictEqual(r.job.salary, '€9999');
  assert.deepStrictEqual(cells(t), [['J007', 'Status', 'Applied']]);
  assert.strictEqual(t.log.filesOps.length, 0); assert(t.log.flushes >= 1); assert.strictEqual(t.isLockHeld(), false);
  const again = t.call('getJobs'); assert.strictEqual(again.cached, false);        // the write cleared the cache
  assert.strictEqual(again.jobs.find((j) => j.id === 'J007').status, 'Applied');
});

test('setStatus accepts the six values only; Skipped here does not touch Decision', () => {
  const t = setup(); let cur = 'Needs Input';
  STATUSES.forEach((v) => { const r = t.call('setStatus', 'J001', v, cur); assert.strictEqual(r.ok, true, v); assert.strictEqual(r.job.decision, ''); cur = v; });
  assert(t.log.writes.every((w) => w.header === 'Status'));
  const n = t.log.writes.length;
  ['', 'new', 'NEW', ' New', 'Interview', 'Rejected', 'Unavailable', 'Go', '=1+1', 5, null, undefined, {}, ['New']].forEach((v) => {
    const r = t.call('setStatus', 'J001', v, cur);
    assert.strictEqual(r.ok, false, 'accepted ' + JSON.stringify(v)); assert.strictEqual(r.code, 'BAD_STATUS'); assert(english(r.error));
  });
  assert.strictEqual(t.log.writes.length, n);
});

test('setStatus: the cell changed since the page read it -> reason "stale" with the current value; nothing is written', () => {
  const t = setup(); t.call('getJobs'); t.sheetApi.set('J001', 'Status', 'Ready');
  const r = t.call('setStatus', 'J001', 'Applied', 'Needs Input');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.reason, 'stale'); assert.strictEqual(r.current, 'Ready'); assert.strictEqual(r.job.status, 'Ready');
  assert(english(r.error) && r.error.includes('Ready'));
  [undefined, null, 5, '', 'ready'].forEach((exp) => assert.strictEqual(t.call('setStatus', 'J001', 'Applied', exp).reason, 'stale', String(exp)));
  assert.strictEqual(t.log.writes.length, 0); assert.strictEqual(t.isLockHeld(), false);
  assert.strictEqual(t.call('getJobs').jobs[0].status, 'Ready');                   // the cache was cleared too
  t.sheetApi.set('J001', 'Status', '');                                            // an empty Status is a valid starting point
  assert.strictEqual(t.call('setStatus', 'J001', 'New', '').ok, true);
});

test('setStatus refuses bad, unknown and duplicate IDs, a busy lock, moved rows and a missing header; nothing is written', () => {
  const t = setup();
  assert.strictEqual(t.call('setStatus', '../x', 'New', '').code, 'BAD_ID'); assert.strictEqual(t.call('setStatus', 'J999', 'New', '').code, 'NOT_FOUND');
  const rows = makeRows(5); rows[3][0] = 'J002'; const d = setup({ rows }); assert.strictEqual(d.call('setStatus', 'J002', 'New', 'Ready').code, 'DUPLICATE');
  const b = setup({ lockBusy: true }); assert.strictEqual(b.call('setStatus', 'J001', 'New', 'Needs Input').code, 'BUSY');
  let fired = false; const m = setup({ afterIdColumnRead: (api) => { if (!fired) { fired = true; api.sortById(true); } } });
  assert.strictEqual(m.call('setStatus', 'J001', 'New', 'Needs Input').code, 'ID_CHANGED');
  const headers = HEADERS.slice(); headers[headers.indexOf('Status')] = 'State'; const h = setup({ headers });
  const r = h.call('setStatus', 'J001', 'New', 'Needs Input'); assert.strictEqual(r.code, 'MISSING_HEADER'); assert(r.error.includes('Status'));
  assert.strictEqual(h.call('setDecision', 'J001', 'Skip').code, 'MISSING_HEADER');
  [t, d, b, m, h].forEach((x) => assert.strictEqual(x.log.writes.length, 0));
});

test('setDecision Skip also sets Status = Skipped; Go or empty afterwards sets it back to New; both values come back', () => {
  for (const undo of ['Go', '']) {
    const t = setup(); const r = t.call('setDecision', 'J001', 'Skip');
    assert.strictEqual(r.job.decision, 'Skip'); assert.strictEqual(r.job.status, 'Skipped');
    assert.deepStrictEqual(cells(t), [['J001', 'Decision', 'Skip'], ['J001', 'Status', 'Skipped']]);
    const u = t.call('setDecision', 'J001', undo);
    assert.strictEqual(u.job.decision, undo); assert.strictEqual(u.job.status, 'New');
    assert.deepStrictEqual(cells(t).slice(2), [['J001', 'Decision', undo], ['J001', 'Status', 'New']]);
  }
});

test('setDecision leaves every other Status alone, also when a Skip is undone after the Status was changed', () => {
  const t = setup();
  ['New', 'Needs Input', 'Ready', 'Applied', 'Closed', '', 'Something else'].forEach((st) => {
    t.sheetApi.set('J001', 'Status', st);
    ['Go', ''].forEach((d) => { t.sheetApi.set('J001', 'Decision', 'Skip'); assert.strictEqual(t.call('setDecision', 'J001', d).job.status, st); });
  });
  assert(t.log.writes.every((w) => w.header === 'Decision'));
});

test('edit trigger: Skip typed, pasted over three rows, then deleted; Status follows the live cells, not e.value', () => {
  const t = setup(); t.call('getJobs');
  t.sheetApi.set('J003', 'Decision', 'Skip'); t.edit(4, 1, 'Decision');            // J003 is on row 4
  assert.deepStrictEqual(cells(t), [['J003', 'Status', 'Skipped']]);
  assert.strictEqual(t.call('getJobs').cached, false); assert.strictEqual(t.isLockHeld(), false);

  ['J007', 'J008', 'J009'].forEach((id) => t.sheetApi.set(id, 'Decision', 'Skip')); t.edit(8, 3, 'Decision');
  assert.deepStrictEqual(cells(t).slice(1), [['J007', 'Status', 'Skipped'], ['J008', 'Status', 'Skipped'], ['J009', 'Status', 'Skipped']]);

  t.sheetApi.set('J008', 'Decision', ''); t.edit(9, 1, 'Decision');
  assert.deepStrictEqual(cells(t).slice(4), [['J008', 'Status', 'New']]);
  t.sheetApi.set('J001', 'Decision', 'Go'); t.edit(2, 1, 'Decision');              // Go on a job that is not Skipped: nothing to do
  assert.strictEqual(t.log.writes.length, 5);
});

test('edit trigger: the header row, other columns, other tabs and calls without an edit do nothing', () => {
  const t = setup(); t.sheetApi.set('J001', 'Decision', 'Skip');                   // would be written if the row were looked at
  t.edit(1, 1, 'Decision'); t.edit(2, 1, 'Status'); t.edit(2, 5, 'Notes'); t.edit(2, 1, 'ID', 'Hard Stop');
  const other = t.makeSheet('Archive', HEADERS, makeRows(3)); t.edit(2, 3, 'Decision', 'Decision', other.sheet);
  t.ctx.onTrackerEdit(); t.ctx.onTrackerEdit({}); t.ctx.onTrackerEdit({ range: 'x' });
  assert.strictEqual(t.log.writes.length, 0); assert.strictEqual(t.log.filesOps.length, 0);
});

test('edit trigger: a block or whole-column edit covers its rows only, without the header and the empty rows below', () => {
  const t = setup({ rows: makeRows(6) });
  ['J001', 'J002'].forEach((id) => t.sheetApi.set(id, 'Decision', 'Skip'));
  t.edit(1, 1000, 'Decision');
  assert.deepStrictEqual(cells(t), [['J001', 'Status', 'Skipped'], ['J002', 'Status', 'Skipped'], ['J005', 'Status', 'New']]);   // J005 was Skipped without a Skip
  const b = setup(); b.sheetApi.set('J002', 'Decision', 'Skip'); b.edit(3, 1, 'Company', 'Notes');   // a whole row pasted
  assert.deepStrictEqual(cells(b), [['J002', 'Status', 'Skipped']]);
  const e = setup({ rows: makeRows(3) }); e.edit(5, 3, 'Decision'); assert.strictEqual(e.log.writes.length, 0);                 // below the last row
});

test('edit trigger: a Status changed on purpose after the Skip is not overwritten by edits elsewhere', () => {
  const t = setup(); t.call('setDecision', 'J001', 'Skip');
  t.sheetApi.set('J001', 'Status', 'Closed'); t.edit(2, 1, 'Status');              // manual Status edit
  t.sheetApi.set('J002', 'Decision', 'Skip'); t.edit(3, 1, 'Decision');            // Skip on another row
  t.call('getJobs', true);
  assert.strictEqual(t.sheetApi.get('J001', 'Status'), 'Closed'); assert.strictEqual(t.sheetApi.get('J002', 'Status'), 'Skipped');
});

test('edit trigger: rows without an ID are ignored; a busy lock or a missing header fails visibly and writes nothing', () => {
  const rows = makeRows(3); rows[1][0] = ''; rows[1][13] = 'Skip'; const t = setup({ rows }); t.edit(3, 1, 'Decision'); assert.strictEqual(t.log.writes.length, 0);
  const b = setup({ lockBusy: true }); b.sheetApi.set('J001', 'Decision', 'Skip'); assert.throws(() => b.edit(2, 1, 'Decision'), /busy/); assert.strictEqual(b.log.writes.length, 0);
  const headers = HEADERS.slice(); headers[headers.indexOf('Status')] = 'State'; const h = setup({ headers });
  h.sheetApi.set('J001', 'Decision', 'Skip'); assert.throws(() => h.edit(2, 1, 'Decision'), /"Status" is missing/); assert.strictEqual(h.log.writes.length, 0);
});

test('edit trigger: columns are found by header text (reordered, extra column)', () => {
  const headers = ['Status', 'My Input'].concat(HEADERS.filter((h) => h !== 'Status'));
  const rows = makeRows(4).map((r) => [r[14], 'note'].concat(r.filter((_, i) => i !== 14)));
  const t = setup({ headers, rows }); t.sheetApi.set('J003', 'Decision', 'Skip'); t.edit(4, 1, 'Decision');
  assert.deepStrictEqual(cells(t), [['J003', 'Status', 'Skipped']]);
});

test('installTriggers is idempotent and leaves other triggers alone', () => {
  const t = setup({ triggers: ['somethingElse'] }); const names = () => t.triggers.map((x) => x.getHandlerFunction());
  assert.strictEqual(t.call('installTriggers').installed, true); assert.deepStrictEqual(names(), ['somethingElse', 'onTrackerEdit']);
  assert.strictEqual(t.call('installTriggers').installed, false); assert.deepStrictEqual(names(), ['somethingElse', 'onTrackerEdit']);
  assert.strictEqual(t.log.logged.length, 2);
});

test('reconcileSkipped: Skip rows get Skipped, nothing else changes, a second run reports 0; loading never runs it', () => {
  const t = setup(); ['J001', 'J002', 'J011'].forEach((id) => t.sheetApi.set(id, 'Decision', 'Skip'));   // J011 is Skipped already; J005 is Skipped without a Skip
  t.call('getJobs', true); assert.strictEqual(t.log.writes.length, 0);
  assert.deepStrictEqual(t.call('reconcileSkipped'), { count: 2, ids: ['J001', 'J002'] });
  assert.deepStrictEqual(cells(t), [['J001', 'Status', 'Skipped'], ['J002', 'Status', 'Skipped']]);
  assert.strictEqual(t.sheetApi.get('J005', 'Status'), 'Skipped');
  assert.strictEqual(t.call('reconcileSkipped').count, 0); assert.strictEqual(t.isLockHeld(), false);
  const go = makeRows(15).map((r) => { r[13] = 'Go'; r[14] = 'Ready'; return r; }); assert.strictEqual(setup({ rows: go }).call('reconcileSkipped').count, 0);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
