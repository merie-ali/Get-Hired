// Drives Index.html in headless Chrome with a stubbed google.script.run.
// Usage: node tests/ui.test.js [src/Index.html] [tests/screens]
// Browser: your installed Google Chrome (channel 'chrome'); override with CHROME_PATH=/path/to/chrome. NO_SANDBOX=1 only inside containers.
'use strict';
const { chromium } = require('playwright-core');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const HTML = process.argv[2] || 'src/Index.html';
const OUT = process.argv[3] || 'tests/screens';
fs.mkdirSync(OUT, { recursive: true });
// In production the viewport meta is added by Code.gs (addMetaTag). Locally we add it to a temp copy so mobile emulation is faithful.
const PAGE = path.resolve(OUT, '_page.html');
fs.writeFileSync(PAGE, fs.readFileSync(HTML, 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'));

const STATUSES = ['New', 'Needs Input', 'Ready', 'Applied', 'Closed', 'Skipped'];
function job(i) {
  const id = 'J' + String(i).padStart(3, '0');
  const hs = i === 3 ? 'Requires onsite 5 days a week' : (i === 4 ? 'To confirm: relocation to Cluj required?' : '');
  return {
    id, title: 'Senior Engineer ' + i + (i % 5 === 0 ? ' (Remote)' : ''), category: i % 2 ? 'Backend' : 'Data',
    company: i % 7 === 0 ? 'شركة الأمل ' + i : 'Company ' + i, location: 'City', workMode: i % 3 ? 'Remote' : 'Hybrid',
    salary: i % 4 ? '€' + (2000 + i * 10) : '', source: 'LinkedIn', jobUrl: 'https://example.com/jobs/' + i,
    applyUrl: i % 4 === 0 ? 'SAME (Apply button on the Job URL page)' : 'https://example.com/apply/' + i,
    dateFound: '2026-11-' + String(1 + (i % 25)).padStart(2, '0'), match: i === 9 ? null : 40 + i * 2,
    hardStop: hs, hardStopKind: i === 3 ? 'stop' : (i === 4 ? 'confirm' : ''),
    decision: i === 6 ? 'Go' : (i === 8 ? 'Skip' : ''), status: STATUSES[i % 6], pkg: 'CV+CL',
    notes: 'T50 M26 D5. ملاحظات عربية للوظيفة رقم ' + i + '\nسطر ثانٍ من الملاحظات مع English words.'
  };
}
const JOBS = []; for (let i = 1; i <= 27; i++) JOBS.push(job(i));
JOBS.push({ ...job(28), title: '<img src=x onerror="window.__xss=1">', company: '<b>Evil</b> & Co', category: '<u>Cat</u>', status: '<i>x</i>',
  notes: '<script>window.__xss=2</script>\n<svg onload="window.__xss=4">', jobUrl: 'javascript:window.__xss=3', applyUrl: 'data:text/html,<script>window.__xss=5</script>', match: 99 });
JOBS.push({ ...job(29), title: 'Insecure link job', jobUrl: 'http://insecure.example/x', applyUrl: 'https://ok.example/apply?a=1&b=2', match: 98 });
JOBS.push({ ...job(30), title: 'No links job', jobUrl: '', applyUrl: '', match: 97 });

// V2 fixtures: Drive folder contents and existing rows of the "Files" tab.
const F1 = '1AbCdEfGhIjKlMnOpQrStUv', F2 = '2BcDeFgHiJkLmNoPqRsTuVw', F3 = '3CdEfGhIjKlMnOpQrStUvWx', F4 = '4DeFgHiJkLmNoPqRsTuVwXy';
const drive = (id) => 'https://drive.google.com/file/d/' + id + '/view';
const FOLDER_URL = 'https://drive.google.com/drive/folders/FAKE_FOLDER_ID_0001';
const FILES = {
  folderFiles: [
    { id: F1, name: 'CV - Jane Doe.pdf', url: drive(F1), mime: 'application/pdf', updated: '2026-11-20' },
    { id: F2, name: 'Cover Letter - Company 1.docx', url: drive(F2), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', updated: '2026-11-21' },
    { id: F3, name: 'السيرة الذاتية - نسخة عربية.pdf', url: drive(F3), mime: 'application/pdf', updated: '2026-11-22' },
    { id: F4, name: '<img src=x onerror="window.__xss=7">.pdf', url: drive(F4), mime: 'application/pdf', updated: '2026-11-23' }
  ],
  links: [
    { jobId: 'J001', type: 'CV', fileId: F1, date: '2026-11-20', name: 'CV - Jane Doe.pdf', url: drive(F1), inFolder: true },
    { jobId: 'J001', type: 'Cover Letter', fileId: F2, date: '2026-11-21', name: 'Cover Letter - Company 1.docx', url: drive(F2), inFolder: true },
    { jobId: 'J001', type: 'CV', fileId: F3, date: '2026-11-22', name: 'السيرة الذاتية - نسخة عربية.pdf', url: drive(F3), inFolder: true },
    { jobId: 'J002', type: 'CV', fileId: F1, date: '2026-11-20', name: 'CV - Jane Doe.pdf', url: drive(F1), inFolder: true },
    { jobId: 'J003', type: 'Cover Letter', fileId: F4, date: '2026-11-23', name: '<img src=x onerror="window.__xss=7">.pdf', url: 'javascript:window.__xss=8', inFolder: true },
    { jobId: 'J005', type: 'CV', fileId: 'GoneFileId0123456789', date: '2026-10-01', name: '', url: '', inFolder: false }
  ]
};

const STUB = (jobs, files) => `
(function(){
  window.__calls = [];
  window.__srv = { jobs: ${JSON.stringify(jobs)}, files: ${JSON.stringify(files)}, folderUrl: ${JSON.stringify(FOLDER_URL)}, delay: 120, failNext: false, failIds: {}, failFilesNext: false, failLink: false, failAdd: false, inbox: [], answers: [], answersError: '', failStatus: false, failAnswer: false };
  function fileIdOf(ref) {
    ref = String(ref || '').trim();
    var m = ref.match(/\\/d\\/([A-Za-z0-9_-]{10,})/) || ref.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{10,}$/.test(ref) ? ref : '';
  }
  // What the server returns for a job: Notes split into questions and other notes, joined with the Answers rows.
  function view(j) {
    var asked = {}, other = [], qs = [], rows = window.__srv.answers.filter(function (a) { return a.jobId === j.id; });
    j = JSON.parse(JSON.stringify(j));
    j.notes.split('\\n').forEach(function (line) {
      var m = /^\\s*Q(\\d+)\\s*[:：.)]\\s*(.+?)\\s*$/.exec(line);
      if (!m) { other.push(line); return; }
      var a = rows.find(function (r) { return r.qid === 'Q' + m[1]; });
      asked['Q' + m[1]] = true;
      qs.push({ qid: 'Q' + m[1], text: m[2], answer: a ? a.answer : '', answeredOn: a && a.answer ? a.on : '', state: a && a.answer ? 'answered' : 'open' });
    });
    rows.forEach(function (r) { if (!asked[r.qid]) qs.push({ qid: r.qid, text: r.question, answer: r.answer, answeredOn: r.on, state: 'resolved' }); });
    j.questions = qs; j.otherNotes = other.join('\\n').trim();
    return j;
  }
  function handle(name, args) {
    var s = window.__srv;
    if (name === 'setStatus') {
      if (s.failStatus) return { ok: false, code: 'BUSY', error: 'The sheet is busy (test).' };
      var sj = s.jobs.find(function (x) { return x.id === args[0]; });
      if (sj.status !== args[2]) return { ok: false, code: 'STALE', reason: 'stale', current: sj.status, error: 'The Status was changed in the sheet (test).', job: view(sj) };
      sj.status = args[1];
      return { ok: true, job: view(sj) };
    }
    if (name === 'saveAnswer') {
      if (s.failAnswer) return { ok: false, code: 'BUSY', error: 'The sheet is busy (test).' };
      var aj = s.jobs.find(function (x) { return x.id === args[0]; });
      var q = view(aj).questions.find(function (x) { return x.qid === args[1] && x.state !== 'resolved'; });
      if (!q) return { ok: false, code: 'GONE', reason: 'gone', error: 'This question is no longer in the Notes (test).', job: view(aj) };
      var row = s.answers.find(function (a) { return a.jobId === args[0] && a.qid === args[1]; });
      if (!row) { row = { jobId: args[0], qid: args[1], question: q.text }; s.answers.push(row); }
      row.answer = String(args[2]).trim(); row.on = '2026-11-25';
      return { ok: true, questions: view(aj).questions };
    }
    if (name === 'getFiles') {
      if (s.failFilesNext) { s.failFilesNext = false; return { ok: false, code: 'X', error: 'Could not read the files folder (test).' }; }
      return { ok: true, links: JSON.parse(JSON.stringify(s.files.links)), folder: { url: s.folderUrl, files: JSON.parse(JSON.stringify(s.files.folderFiles)) }, fetchedAt: Date.now(), cached: args[0] !== true };
    }
    if (name === 'linkFile') {
      var jobId = args[0], type = args[1], id = fileIdOf(args[2]);
      if (s.failLink) return { ok: false, code: 'BUSY', error: 'The sheet is busy (test).' };
      if (type !== 'CV' && type !== 'Cover Letter') return { ok: false, error: 'Invalid type' };
      if (!s.jobs.some(function (x) { return x.id === jobId; })) return { ok: false, error: 'Job not found' };
      var f = s.files.folderFiles.find(function (x) { return x.id === id; });
      if (!f) return { ok: false, code: 'NOT_IN_FOLDER', error: 'This file is not inside the configured folder (test).' };
      if (s.files.links.some(function (l) { return l.jobId === jobId && l.type === type && l.fileId === id; })) return { ok: false, error: 'This file is already linked to this job.' };
      var link = { jobId: jobId, type: type, fileId: id, date: '2026-11-25', name: f.name, url: f.url, inFolder: true };
      s.files.links.push(link);
      return { ok: true, link: JSON.parse(JSON.stringify(link)) };
    }
    if (name === 'addJobLink') {
      var u = String(args[0] || '').trim();
      if (s.failAdd) return { ok: false, code: 'BUSY', error: 'The sheet is busy (test).' };
      if (!/^https:\\/\\//i.test(u)) return { ok: false, code: 'BAD_URL', error: 'This is not a valid job link (test).' };
      if (s.inbox.indexOf(u) !== -1) return { ok: false, code: 'DUP_URL', error: 'This job link is already in the Inbox or in the Tracker (test).' };
      s.inbox.push(u);
      return { ok: true, link: { date: '2026-11-25', url: u } };
    }
    if (name === 'getJobs') {
      if (s.failNext) { s.failNext = false; return { ok: false, code: 'X', error: 'Could not read the sheet (test).' }; }
      return { ok: true, jobs: s.jobs.map(view), answersError: s.answersError, fetchedAt: Date.now(), cached: args[0] !== true };
    }
    if (name === 'setDecision') {
      if (s.failIds[args[0]]) return { ok: false, code: 'BUSY', error: 'The sheet is busy (test).' };
      var j = s.jobs.find(function (x) { return x.id === args[0]; });
      if (!j) return { ok: false, error: 'not found' };
      j.decision = args[1] || '';
      if (j.decision === 'Skip') j.status = 'Skipped'; else if (j.status === 'Skipped') j.status = 'New';
      return { ok: true, job: view(j) };
    }
    return { ok: false, error: 'unknown' };
  }
  function runner(ok, fail) {
    return new Proxy({}, { get: function (_, name) {
      if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
      if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        window.__calls.push([name].concat(args));
        setTimeout(function () { try { ok(handle(name, args)); } catch (e) { fail(e); } }, window.__srv.delay);
      };
    }});
  }
  window.google = { script: { run: runner(function () {}, function () {}) } };
})();`;

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 5).join('\n       ')); }
}

(async () => {
  const launchOpts = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
  if (process.env.NO_SANDBOX) launchOpts.args = ['--no-sandbox'];
  const browser = await chromium.launch(launchOpts);

  async function open(opts) {
    opts = opts || {};
    const ctx = await browser.newContext({
      viewport: opts.viewport || { width: 390, height: 844 }, colorScheme: opts.dark ? 'dark' : 'light',
      deviceScaleFactor: 2, isMobile: !!opts.mobile, hasTouch: !!opts.mobile
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(STUB(opts.jobs || JOBS, opts.files || FILES));
    if (opts.preScript) await page.addInitScript(opts.preScript);
    await page.goto(require('url').pathToFileURL(PAGE).href);   // works with relative paths and on Windows
    if (!opts.noWait) await page.waitForSelector('.card', { timeout: 5000 });
    return { page, ctx, errors };
  }
  const openOtherNotes = (page) => page.click('dialog .notes summary');
  const cardIds = (page) => page.$$eval('.card', (els) => els.map((e) => e.getAttribute('data-job-id')));
  const countText = (page) => page.$eval('#count', (e) => e.textContent);

  console.log('Index.html');

  await test('loading state shows first, then cards; controls appear', async () => {
    const { page, ctx, errors } = await open({ noWait: true, preScript: 'window.__slow = true;' });
    await page.evaluate(() => { window.__srv.delay = 600; });
    await page.reload(); // the stub re-runs; delay set again below
    await page.waitForSelector('.state .spinner', { timeout: 3000 });
    assert((await page.textContent('#state')).includes('Loading jobs'));
    assert.strictEqual(await page.isHidden('#controls'), true);
    await page.waitForSelector('.card', { timeout: 5000 });
    assert.strictEqual(await page.isVisible('#controls'), true);
    assert.strictEqual(await page.isHidden('#state'), true);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('home: counters by Status, sorted by Match % desc by default, null match last', async () => {
    const { page, ctx, errors } = await open();
    const counters = await page.$$eval('.counter', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    assert(counters[0].startsWith('30'), counters[0]);
    const byLabel = Object.fromEntries(counters.map((c) => { const [n, ...l] = c.split(' '); return [l.join(' '), Number(n)]; }));
    ['New', 'Needs Input', 'Ready', 'Applied', 'Closed', 'Skipped'].forEach((s) => assert(s in byLabel, 'missing counter ' + s));
    assert.strictEqual(Object.keys(byLabel)[1], 'Needs my answer');                                       // not a Status: left out of the sum
    assert.strictEqual(Object.values(byLabel).slice(2).reduce((a, b) => a + b, 0), 30);
    const ids = await cardIds(page);
    assert.strictEqual(ids.length, 30);
    assert.deepStrictEqual(ids.slice(0, 3), ['J028', 'J029', 'J030']);   // 99, 98, 97
    assert.strictEqual(ids[ids.length - 1], 'J009');                       // null match last
    assert.strictEqual(await countText(page), 'Showing 30 of 30 jobs');
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('untrusted content never executes or becomes markup', async () => {
    const { page, ctx, errors } = await open();
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    assert.strictEqual(await page.$('img[src="x"]'), null);
    assert.strictEqual(await page.$('.card b'), null);
    assert.strictEqual(await page.$('.card u'), null);
    const title = await page.$eval('[data-job-id="J028"] .title-btn', (e) => e.textContent);
    assert.strictEqual(title, '<img src=x onerror="window.__xss=1">');
    await page.click('[data-job-id="J028"] .title-btn');
    await page.waitForSelector('dialog[open]');
    assert.strictEqual(await page.$('dialog script'), null);
    assert.strictEqual(await page.$('dialog svg'), null);
    const notes = await page.$eval('.notes-text', (e) => e.textContent);
    assert(notes.includes('<script>window.__xss=2</script>') && notes.includes('<svg onload'));
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('links: only https opens; javascript:/data:/http: and plain text are never links', async () => {
    const { page, ctx } = await open();
    const bad = await page.$$eval('a', (as) => as.filter((a) => !/^https:\/\//.test(a.getAttribute('href') || '') || a.rel !== 'noopener noreferrer' || a.target !== '_blank').length);
    assert.strictEqual(bad, 0);
    const hrefs28 = await page.$$eval('[data-job-id="J028"] a', (as) => as.map((a) => a.href));
    assert.deepStrictEqual(hrefs28, []);                                   // javascript: + data: => no links at all
    assert.strictEqual(await page.$$eval('[data-job-id="J028"] .btn.disabled', (e) => e.length), 1);
    assert.deepStrictEqual(await page.$$eval('[data-job-id="J029"] a', (as) => as.map((a) => a.href)), ['https://ok.example/apply?a=1&b=2']);
    // "SAME (...)" apply text on J004 -> no Apply button on the card
    const j4 = await page.$$eval('[data-job-id="J004"] a', (as) => as.map((a) => a.textContent));
    assert.deepStrictEqual(j4, ['Open job']);
    await ctx.close();
  });

  await test('card shows required info and the right badges', async () => {
    const { page, ctx } = await open();
    const c3 = await page.$eval('[data-job-id="J003"]', (e) => e.innerText);
    ['Senior Engineer 3', 'Company 3', 'City', 'Hybrid', '€2030', '46%', 'Hard Stop'].forEach((t) => assert(c3.includes(t), 'J003 missing ' + t));
    assert.strictEqual(await page.$eval('[data-job-id="J003"] .badge.red', (e) => e.textContent), 'Hard Stop');
    assert.strictEqual(await page.$('[data-job-id="J004"] .badge.red'), null);                 // "To confirm:" is not red
    assert.strictEqual(await page.$eval('[data-job-id="J004"] .badge.blue', (e) => e.textContent), 'To confirm');
    assert.strictEqual(await page.$eval('[data-job-id="J001"] .badge.yellow', (e) => e.textContent), 'Needs Input');   // 1 % 6 = 1 -> Needs Input
    assert.strictEqual(await page.$('[data-job-id="J002"] .badge.yellow'), null);
    assert.strictEqual(await page.$eval('[data-job-id="J009"] .match-num', (e) => e.textContent), '—');
    await ctx.close();
  });

  await test('filters: Status, Category, Work Mode, min Match %, Decision, Hard Stop, search, combined, reset', async () => {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 } });
    assert.strictEqual(await page.isVisible('#filterPanel'), true);                                // open by default on desktop
    const expect = (pred) => JOBS.filter(pred).length;
    const n = async () => (await cardIds(page)).length;

    await page.selectOption('#fStatus', 'Needs Input');
    assert.strictEqual(await n(), expect((j) => j.status === 'Needs Input'));
    await page.selectOption('#fStatus', '__all__');

    await page.selectOption('#fCategory', 'Data');
    assert.strictEqual(await n(), expect((j) => j.category === 'Data'));
    await page.selectOption('#fCategory', '__all__');

    await page.selectOption('#fWorkMode', 'Hybrid');
    assert.strictEqual(await n(), expect((j) => j.workMode === 'Hybrid'));
    await page.selectOption('#fWorkMode', '__all__');

    await page.fill('#fMin', '80');
    assert.strictEqual(await n(), expect((j) => j.match !== null && j.match >= 80));
    await page.fill('#fMin', '');

    await page.selectOption('#fDecision', '__none__'); assert.strictEqual(await n(), expect((j) => j.decision === ''));
    await page.selectOption('#fDecision', 'Go');       assert.deepStrictEqual(await cardIds(page), ['J006']);
    await page.selectOption('#fDecision', 'Skip');     assert.deepStrictEqual(await cardIds(page), ['J008']);
    await page.selectOption('#fDecision', '__all__');

    await page.selectOption('#fHardStop', 'yes'); assert.deepStrictEqual((await cardIds(page)).sort(), ['J003', 'J004']);
    await page.selectOption('#fHardStop', 'no');  assert.strictEqual(await n(), 28);
    await page.selectOption('#fHardStop', '__all__');

    await page.fill('#q', 'Company 12'); await page.waitForTimeout(300);
    assert.deepStrictEqual(await cardIds(page), ['J012']);
    await page.fill('#q', 'الأمل'); await page.waitForTimeout(300);
    assert.deepStrictEqual((await cardIds(page)).sort(), ['J007', 'J014', 'J021']);
    await page.fill('#q', 'رقم 5'); await page.waitForTimeout(300);                                   // search inside Notes, multi-token
    assert.strictEqual((await cardIds(page)).includes('J005'), true);
    await page.fill('#q', 'senior 15 remote'); await page.waitForTimeout(300);                          // Title tokens AND
    assert.deepStrictEqual(await cardIds(page), ['J015']);

    await page.fill('#q', ''); await page.waitForTimeout(300);
    await page.selectOption('#fStatus', 'Needs Input'); await page.selectOption('#fCategory', 'Backend'); await page.fill('#fMin', '60');
    assert.strictEqual(await n(), expect((j) => j.status === 'Needs Input' && j.category === 'Backend' && j.match !== null && j.match >= 60));
    assert.strictEqual(await page.textContent('#filterBadge'), '3');

    await page.click('#resetFilters');
    assert.strictEqual(await n(), 30); assert.strictEqual(await page.isHidden('#filterBadge'), true);
    await ctx.close();
  });

  await test('clicking a counter filters by Status and syncs the select; clicking again clears', async () => {
    const { page, ctx } = await open();
    await page.click('.counter:has-text("Ready")');
    assert.strictEqual(await page.$eval('#fStatus', (e) => e.value), 'Ready');
    const ids = await page.$$eval('.card', (els) => els.map((e) => e.getAttribute('data-job-id')));
    assert(ids.length > 0 && ids.every((id) => JOBS.find((j) => j.id === id).status === 'Ready'));
    await page.click('.counter[aria-pressed="true"]');
    assert.strictEqual((await cardIds(page)).length, 30);
    await ctx.close();
  });

  await test('sort: Match % asc/desc and Date Found asc/desc (empty values last)', async () => {
    const { page, ctx } = await open();
    await page.selectOption('#sort', 'match-asc');
    let ids = await cardIds(page); assert.strictEqual(ids[0], 'J001'); assert.strictEqual(ids[ids.length - 1], 'J009');
    await page.selectOption('#sort', 'date-desc');
    let dates = await page.$$eval('.card', (els) => els.map((e) => e.getAttribute('data-job-id')));
    const d = (id) => JOBS.find((j) => j.id === id).dateFound;
    for (let i = 1; i < dates.length; i++) assert(d(dates[i - 1]) >= d(dates[i]), 'date-desc broken at ' + i);
    await page.selectOption('#sort', 'date-asc');
    dates = await cardIds(page);
    for (let i = 1; i < dates.length; i++) assert(d(dates[i - 1]) <= d(dates[i]), 'date-asc broken at ' + i);
    await ctx.close();
  });

  await test('empty-filter state appears with a working reset button', async () => {
    const { page, ctx } = await open();
    await page.fill('#q', 'zzzz-nothing'); await page.waitForTimeout(300);
    assert.strictEqual(await page.$$eval('.card', (e) => e.length), 0);
    assert((await page.textContent('#state')).includes('No matching jobs'));
    await page.click('#state button'); assert.strictEqual((await cardIds(page)).length, 30);
    assert.strictEqual(await page.isHidden('#state'), true);
    await ctx.close();
  });

  await test('empty Tracker shows the empty-list state', async () => {
    const { page, ctx } = await open({ jobs: [], noWait: true });
    await page.waitForFunction(() => document.getElementById('state').textContent.includes('No jobs yet'));
    assert.strictEqual(await page.$$eval('.card', (e) => e.length), 0); await ctx.close();
  });

  await test('Go / Skip / Clear call setDecision(id, value) only; UI updates from the returned job', async () => {
    const { page, ctx, errors } = await open();
    await page.click('[data-job-id="J010"] .seg-btn.go');
    await page.waitForSelector('[data-job-id="J010"][data-decision="Go"]');
    assert.strictEqual(await page.$eval('[data-job-id="J010"] .seg-btn.go', (e) => e.getAttribute('aria-pressed')), 'true');
    assert((await page.textContent('#toast')).includes('Go'));
    await page.click('[data-job-id="J010"] .seg-btn.skip');
    await page.waitForSelector('[data-job-id="J010"][data-decision="Skip"]');
    await page.click('[data-job-id="J010"] .seg-btn.clear');
    await page.waitForSelector('[data-job-id="J010"][data-decision=""]');
    assert.strictEqual(await page.$eval('[data-job-id="J010"] .seg-btn.clear', (e) => e.disabled), true);   // nothing to clear
    const calls = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setDecision'));
    assert.deepStrictEqual(calls, [['setDecision', 'J010', 'Go'], ['setDecision', 'J010', 'Skip'], ['setDecision', 'J010', '']]);
    assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setStatus').length), 0);   // the Skip rule is the server's job
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('while saving the card is locked; a failed save shows an error and changes nothing', async () => {
    const { page, ctx } = await open();
    await page.evaluate(() => { window.__srv.failIds['J011'] = true; window.__srv.delay = 500; });
    await page.click('[data-job-id="J011"] .seg-btn.go');
    assert.strictEqual(await page.$eval('[data-job-id="J011"]', (e) => e.classList.contains('busy')), true);
    await page.waitForFunction(() => document.getElementById('toast').classList.contains('error'));
    assert((await page.textContent('#toast')).includes('is busy'));
    assert.strictEqual(await page.$eval('[data-job-id="J011"]', (e) => e.getAttribute('data-decision')), '');
    assert.strictEqual(await page.$eval('[data-job-id="J011"]', (e) => e.classList.contains('busy')), false);
    await ctx.close();
  });

  await test('detail view: all 16 fields, full multi-line Notes, score chips, hard-stop callout, close with Esc / backdrop / button', async () => {
    const { page, ctx } = await open({ viewport: { width: 390, height: 844 }, mobile: true });
    await page.click('[data-job-id="J003"] .title-btn');
    await page.waitForSelector('dialog[open]');
    const labels = await page.$$eval('dialog dt', (e) => e.map((x) => x.textContent));
    assert.deepStrictEqual(labels, ['ID', 'Title', 'Category', 'Company', 'Location', 'Work Mode', 'Salary', 'Source', 'Job URL', 'Apply URL', 'Date Found', 'Match %', 'Hard Stop', 'Decision', 'Status', 'Package']);
    assert.strictEqual((await page.$eval('dialog', (e) => e.innerText)).includes('سطر ثانٍ'), false);   // Notes without questions are collapsed ...
    await openOtherNotes(page);                                                                        // ... and open with one tap
    const txt = await page.$eval('dialog', (e) => e.innerText);
    assert(txt.includes('سطر ثانٍ من الملاحظات مع English words.'));
    assert(txt.includes('Tasks 50') && txt.includes('Minimum 26') && txt.includes('Differentiators 5'));
    assert(txt.includes('Requires onsite 5 days a week') && txt.includes('Possible exclusion'));
    assert.strictEqual(await page.$$eval('dialog .notes-text', (e) => e[0].textContent.includes('\n')), true);
    await page.screenshot({ path: path.join(OUT, 'mobile-detail.png') });

    await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await page.click('[data-job-id="J004"] .title-btn'); await page.waitForSelector('dialog[open]');
    assert((await page.$eval('dialog', (e) => e.innerText)).includes('Question awaiting your confirmation'));
    await page.click('#detailClose'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('modal-open')), false);
    await ctx.close();
  });

  await test('desktop: clicking the backdrop closes the detail dialog', async () => {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 } });
    await page.click('[data-job-id="J005"] .title-btn'); await page.waitForSelector('dialog[open]');
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('modal-open')), true);
    await page.mouse.click(5, 5);
    await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    assert.strictEqual(await page.evaluate(() => document.body.classList.contains('modal-open')), false);
    await ctx.close();
  });

  await test('decision buttons inside the detail view write and refresh both the dialog and the card', async () => {
    const { page, ctx } = await open();
    await page.click('[data-job-id="J012"] .title-btn'); await page.waitForSelector('dialog[open]');
    await page.click('dialog .seg-btn.go');
    await page.waitForSelector('dialog .seg-btn.go.on');
    assert.strictEqual(await page.$eval('[data-job-id="J012"].card', (e) => e.getAttribute('data-decision')), 'Go');
    assert.strictEqual(await page.$eval('dialog dd:nth-of-type(1)', () => true), true);
    const dec = await page.$$eval('dialog .field', (rows) => rows.find((r) => r.querySelector('dt').textContent === 'Decision').querySelector('dd').textContent);
    assert.strictEqual(dec, 'Go');
    await ctx.close();
  });

  await test('Refresh button re-reads with force=true, shows progress, and reports the time', async () => {
    const { page, ctx } = await open();
    await page.evaluate(() => { window.__srv.delay = 400; window.__srv.jobs[0].title = 'Changed in the Sheet'; });
    await page.click('#refresh');
    assert.strictEqual(await page.$eval('#refresh', (e) => e.disabled && e.classList.contains('spin')), true);
    await page.waitForFunction(() => !document.getElementById('refresh').disabled);
    assert.deepStrictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'getJobs')), [['getJobs', false], ['getJobs', true]]);
    assert((await page.textContent('body')).includes('Changed in the Sheet'));
    assert((await page.textContent('#updated')).startsWith('Last read from the sheet'));
    await ctx.close();
  });

  await test('load error shows an error message with Retry; refresh error keeps the old list', async () => {
    const { page, ctx } = await open({ noWait: true, preScript: 'window.__srv.failNext = true;' });
    await page.waitForSelector('#state[data-kind="error"]');
    assert((await page.textContent('#state')).includes('Could not read the sheet'));
    await page.click('#state button'); await page.waitForSelector('.card');
    await page.evaluate(() => { window.__srv.failNext = true; });
    await page.click('#refresh'); await page.waitForFunction(() => document.getElementById('toast').classList.contains('error'));
    assert.strictEqual((await cardIds(page)).length, 30);
    await ctx.close();
  });

  await test('layout: no horizontal overflow on mobile; English LTR; 44px touch targets', async () => {
    const { page, ctx } = await open({ mobile: true });
    assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.strictEqual(await page.evaluate(() => document.documentElement.dir), 'ltr');
    assert.strictEqual(await page.evaluate(() => document.documentElement.lang), 'en');
    // LTR order: the title is on the left and the Refresh button on the right
    assert.strictEqual(await page.evaluate(() => document.querySelector('.topbar h1').getBoundingClientRect().left < document.getElementById('refresh').getBoundingClientRect().left), true);
    const small = await page.$$eval('.seg-btn, .btn, .counter', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43).length);
    assert.strictEqual(small, 0);
    await ctx.close();
  });

  await test('Notes follow their own text direction (dir=auto): Arabic notes RTL, English notes LTR', async () => {
    const { page, ctx } = await open();
    const dirOf = async (id) => {
      await page.click('[data-job-id="' + id + '"] .title-btn'); await page.waitForSelector('dialog[open]');
      const d = await page.$eval('dialog .notes-text', (e) => getComputedStyle(e).direction);
      await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
      return d;
    };
    assert.strictEqual(await dirOf('J003'), 'rtl');   // Arabic fixture notes
    assert.strictEqual(await dirOf('J028'), 'ltr');   // Latin fixture notes
    await ctx.close();
  });

  await test('filter panel is collapsed on mobile and toggles', async () => {
    const { page, ctx } = await open({ mobile: true });
    assert.strictEqual(await page.isHidden('#filterPanel'), true);
    await page.click('#filterToggle'); assert.strictEqual(await page.isVisible('#filterPanel'), true);
    assert.strictEqual(await page.getAttribute('#filterToggle', 'aria-expanded'), 'true');
    await ctx.close();
  });

  // ---------------------------------------------------------------- V2: files
  console.log('V2 files');
  const linkCalls = (page) => page.evaluate(() => window.__calls.filter((c) => c[0] === 'linkFile'));
  const openDetailOf = async (page, id) => { await page.click('[data-job-id="' + id + '"] .title-btn'); await page.waitForSelector('dialog[open] .files'); };

  await test('V2: files load once with the jobs (getFiles(false)); cards show CV / Cover Letter buttons only when linked', async () => {
    const { page, ctx, errors } = await open();
    await page.waitForFunction(() => document.querySelector('[data-job-id="J001"] a.btn[title]'));
    assert.deepStrictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'getFiles')), [['getFiles', false]]);
    const labels = (id) => page.$$eval('[data-job-id="' + id + '"] .links a', (as) => as.map((a) => a.textContent));
    assert.deepStrictEqual(await labels('J001'), ['Open job', 'Apply', 'CV', 'Cover Letter']);
    assert.deepStrictEqual((await labels('J002')).slice(-1), ['CV']);
    assert.strictEqual((await labels('J002')).includes('Cover Letter'), false);
    assert.strictEqual((await labels('J004')).includes('CV'), false);                      // no files linked
    await ctx.close();
    assert.deepStrictEqual(errors, []);
  });

  await test('V2: card buttons open the NEWEST file of each type, as safe https links', async () => {
    const { page, ctx } = await open();
    await page.waitForSelector('[data-job-id="J001"] a.btn[title]');
    const hrefs = await page.$$eval('[data-job-id="J001"] a.btn[title]', (as) => as.map((a) => [a.textContent, a.href, a.title, a.rel, a.target]));
    assert.deepStrictEqual(hrefs, [
      ['CV', drive(F3), 'السيرة الذاتية - نسخة عربية.pdf', 'noopener noreferrer', '_blank'],      // J001 has two CVs: F1 then F3 (newer)
      ['Cover Letter', drive(F2), 'Cover Letter - Company 1.docx', 'noopener noreferrer', '_blank']
    ]);
    await ctx.close();
  });

  await test('V2: detail shows linked files newest first, type chip, date, "outside folder" mark, and the attach form', async () => {
    const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 900 } });
    await openDetailOf(page, 'J001');
    const rows = await page.$$eval('dialog .file-row', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    assert.strictEqual(rows.length, 3);
    assert(rows[0].startsWith('CV') && rows[0].includes('السيرة الذاتية') && rows[0].includes('2026-11-22'), rows[0]);
    assert(rows[2].includes('CV - Jane Doe.pdf'), rows[2]);
    assert.deepStrictEqual(await page.$$eval('dialog .attach select:first-of-type option', (o) => o.map((x) => x.value)), ['CV', 'Cover Letter']);
    const opts = await page.$$eval('dialog .attach select:nth-of-type(2) option', (o) => o.map((x) => x.value));
    assert.deepStrictEqual(opts, ['', F1, F2, F3, F4]);
    assert.strictEqual(await page.$eval('dialog .attach input', (e) => e.dir), 'ltr');
    assert.strictEqual(await page.$eval('dialog .attach a.btn', (e) => e.href), FOLDER_URL);

    await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await page.click('[data-job-id="J004"] .title-btn'); await page.waitForSelector('dialog[open] .files');
    assert((await page.textContent('dialog .files')).includes('No files are linked'));
    await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await openDetailOf(page, 'J005');
    assert((await page.textContent('dialog .files .file-row')).includes('Outside folder'));
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('V2: linking from the folder list calls linkFile(jobId, type, fileId) only; dialog and card update; Tracker calls untouched', async () => {
    const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 900 } });
    await openDetailOf(page, 'J010');
    await page.selectOption('dialog .attach select:first-of-type', 'Cover Letter');
    await page.selectOption('dialog .attach select:nth-of-type(2)', F2);
    await page.click('dialog .attach button.primary');
    await page.waitForSelector('dialog .file-row');
    assert.deepStrictEqual(await linkCalls(page), [['linkFile', 'J010', 'Cover Letter', F2]]);
    assert((await page.textContent('dialog .file-row')).includes('Cover Letter - Company 1.docx'));
    assert((await page.textContent('#toast')).includes('J010'));
    assert.strictEqual(await page.$eval('[data-job-id="J010"] a.btn[title]', (a) => a.textContent), 'Cover Letter');
    assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setDecision').length), 0);
    assert.strictEqual(await page.$eval('[data-job-id="J010"]', (e) => e.getAttribute('data-decision')), '');
    // the form is reset after success
    assert.strictEqual(await page.$eval('dialog .attach select:nth-of-type(2)', (e) => e.value), '');
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('V2: a pasted link wins over the dropdown and is sent as typed; empty input is rejected without a server call', async () => {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 } });
    await openDetailOf(page, 'J011');
    await page.click('dialog .attach button.primary');
    assert.strictEqual(await page.$eval('#toast', (e) => e.classList.contains('error')), true);
    assert.deepStrictEqual(await linkCalls(page), []);
    await page.selectOption('dialog .attach select:nth-of-type(2)', F1);
    await page.fill('dialog .attach input', 'https://docs.google.com/document/d/' + F3 + '/edit?usp=sharing');
    await page.click('dialog .attach button.primary');
    await page.waitForSelector('dialog .file-row');
    assert.deepStrictEqual(await linkCalls(page), [['linkFile', 'J011', 'CV', 'https://docs.google.com/document/d/' + F3 + '/edit?usp=sharing']]);
    assert((await page.textContent('dialog .file-row')).includes('السيرة الذاتية'));    // F3, not the dropdown's F1
    await ctx.close();
  });

  await test('V2: server refusals (not in folder, duplicate, busy) show the server message and add nothing', async () => {
    const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 900 } });
    await openDetailOf(page, 'J012');
    await page.fill('dialog .attach input', 'ZZZZZZZZZZZZZZZZZZZZ');
    await page.click('dialog .attach button.primary');
    await page.waitForFunction(() => document.getElementById('toast').classList.contains('error') && document.getElementById('toast').textContent.includes('not inside the configured folder'));
    assert.strictEqual(await page.$$eval('dialog .file-row', (r) => r.length), 0);
    assert.strictEqual(await page.$eval('dialog .attach button.primary', (b) => b.disabled), false);       // can retry

    await page.evaluate(() => { window.__srv.failLink = true; });
    await page.fill('dialog .attach input', F1);
    await page.click('dialog .attach button.primary');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('is busy'));
    assert.strictEqual(await page.$$eval('dialog .file-row', (r) => r.length), 0);

    await page.evaluate(() => { window.__srv.failLink = false; });
    await page.click('dialog .attach button.primary'); await page.waitForSelector('dialog .file-row');
    await page.fill('dialog .attach input', F1);                                                            // same job + type + file again
    await page.click('dialog .attach button.primary');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('already linked to this job'));
    assert.strictEqual(await page.$$eval('dialog .file-row', (r) => r.length), 1);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('V2: double-clicking "link" sends one request (button locked while saving)', async () => {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 } });
    await openDetailOf(page, 'J013');
    await page.evaluate(() => { window.__srv.delay = 500; });
    await page.fill('dialog .attach input', F1);
    await page.dblclick('dialog .attach button.primary');
    await page.waitForSelector('dialog .file-row');
    assert.strictEqual((await linkCalls(page)).length, 1);
    await ctx.close();
  });

  await test('V2: file names / URLs from Drive or the Sheet never become markup or script; bad URLs fall back to a safe Drive link', async () => {
    const { page, ctx } = await open();
    await page.waitForSelector('[data-job-id="J003"] a.btn[title]');
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    assert.strictEqual(await page.$('img[src="x"]'), null);
    // J003: javascript: url from the server is ignored; the safe URL is rebuilt from the validated file ID
    assert.strictEqual(await page.$eval('[data-job-id="J003"] a.btn[title]', (a) => a.href), 'https://drive.google.com/open?id=' + F4);
    await openDetailOf(page, 'J003');
    assert.strictEqual(await page.$eval('dialog .file-row .file-link', (a) => a.textContent), '<img src=x onerror="window.__xss=7">.pdf');
    assert.strictEqual(await page.$('dialog .files img'), null);
    const opt = await page.$$eval('dialog .attach select:nth-of-type(2) option', (o) => o.map((x) => x.textContent));
    assert(opt.includes('<img src=x onerror="window.__xss=7">.pdf'));
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    // J005: file no longer in the folder and without a name -> shows the ID, still a safe link
    await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await openDetailOf(page, 'J005');
    assert.strictEqual(await page.$eval('dialog .file-row a.file-link', (a) => a.textContent), 'GoneFileId0123456789');
    const bad = await page.$$eval('a', (as) => as.filter((a) => !/^https:\/\//.test(a.getAttribute('href') || '') || a.rel !== 'noopener noreferrer').length);
    assert.strictEqual(bad, 0);
    await ctx.close();
  });

  await test('V2: the "open folder" link is shown only for an https link on a google.com host', async () => {
    const hostile = ['javascript:window.__xss=9', 'http://drive.google.com/drive/folders/FAKE_FOLDER_ID_0001',
      'https://drive.google.com.evil.example/drive/folders/FAKE_FOLDER_ID_0001', 'https://evil.example/drive/folders/FAKE_FOLDER_ID_0001'];
    for (const url of hostile) {
      const { page, ctx, errors } = await open({ viewport: { width: 1280, height: 900 }, preScript: 'window.__srv.folderUrl = ' + JSON.stringify(url) + ';' });
      await openDetailOf(page, 'J001');
      assert.strictEqual(await page.$('dialog .attach a'), null, 'folder link rendered for ' + url);
      assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
      assert.deepStrictEqual(errors, []); await ctx.close();
    }
    const good = 'https://drive.google.com/drive/u/0/folders/FAKE_FOLDER_ID_0002';
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 }, preScript: 'window.__srv.folderUrl = ' + JSON.stringify(good) + ';' });
    await openDetailOf(page, 'J001');
    assert.strictEqual(await page.$eval('dialog .attach a.btn', (a) => a.href), good);
    assert.strictEqual(await page.$eval('dialog .attach a.btn', (a) => a.rel), 'noopener noreferrer');
    await ctx.close();
  });

  await test('V2: Files tab/folder failure does not break the jobs; detail shows an error with Retry that recovers', async () => {
    const { page, ctx, errors } = await open({ preScript: 'window.__srv.failFilesNext = true;' });
    assert.strictEqual((await cardIds(page)).length, 30);
    assert.strictEqual(await page.$('[data-job-id="J001"] a.btn[title]'), null);
    await page.click('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open] .files');
    assert((await page.textContent('dialog .files')).includes('Could not read the files folder'));
    assert.strictEqual(await page.$('dialog .attach'), null);                                             // no form without data
    await page.click('dialog .files button');
    await page.waitForSelector('dialog .file-row');
    assert.strictEqual(await page.$$eval('dialog .file-row', (r) => r.length), 3);
    assert.strictEqual(await page.$$eval('[data-job-id="J001"] a.btn[title]', (a) => a.length), 2);
    // decisions still work while Files had failed
    assert.deepStrictEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []); await ctx.close();
  });

  await test('V2: Refresh also re-reads files (getFiles(true)); a failed refresh keeps the files already shown', async () => {
    const { page, ctx } = await open();
    await page.waitForSelector('[data-job-id="J001"] a.btn[title]');
    await page.evaluate(() => { window.__srv.files.links.push({ jobId: 'J020', type: 'CV', fileId: 'ReFreshedFile0123456', date: '2026-11-25', name: 'Added in Drive.pdf', url: 'https://drive.google.com/file/d/ReFreshedFile0123456/view', inFolder: true }); });
    await page.click('#refresh');
    await page.waitForSelector('[data-job-id="J020"] a.btn[title]');
    assert.deepStrictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'getFiles')), [['getFiles', false], ['getFiles', true]]);
    await page.evaluate(() => { window.__srv.failFilesNext = true; });
    await page.click('#refresh');
    await page.waitForFunction(() => document.getElementById('toast').classList.contains('error'));
    assert.strictEqual(await page.$$eval('[data-job-id="J001"] a.btn[title]', (a) => a.length), 2);
    assert.strictEqual(await page.$$eval('[data-job-id="J020"] a.btn[title]', (a) => a.length), 1);
    await ctx.close();
  });

  await test('V2: mobile layout - no horizontal overflow with files on cards and in the dialog; 44px targets', async () => {
    const { page, ctx } = await open({ mobile: true });
    await page.waitForSelector('[data-job-id="J001"] a.btn[title]');
    assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.tap('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open] .files');
    assert.strictEqual(await page.evaluate(() => { const d = document.getElementById('detailBody'); return d.scrollWidth <= d.clientWidth + 1; }), true);
    const small = await page.$$eval('dialog .files .btn, dialog .files select, dialog .files input, dialog .files button', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43).length);
    assert.strictEqual(small, 0);
    await ctx.close();
  });

  // ---------------------------------------------------------------- Job links (Inbox)
  console.log('Job links (Inbox)');
  const LINK = 'https://jobs.example.com/view/12345?ref=abc';
  const addCalls = (page) => page.evaluate(() => window.__calls.filter((c) => c[0] === 'addJobLink'));
  const toastShown = (page) => page.waitForFunction(() => !document.getElementById('toast').hidden);
  const hideToast = (page) => page.evaluate(() => { document.getElementById('toast').hidden = true; });
  const toastText = (page) => page.textContent('#toast');

  await test('Job links: the form is on the page even when the jobs fail to load', async () => {
    const { page, ctx } = await open({ noWait: true, preScript: 'window.__srv.failNext = true;' });
    await page.waitForSelector('#state[data-kind="error"]');
    assert.strictEqual(await page.isVisible('#addJob'), true);
    assert.strictEqual(await page.getAttribute('#addJobUrl', 'placeholder'), 'Paste the job link (https://…)');
    assert((await page.textContent('#addJob')).includes('Inbox tab'));
    await ctx.close();
  });

  await test('Job links: a valid link is sent once, as typed (trimmed); the box is cleared, a toast confirms, Enter works, nothing else is called', async () => {
    const { page, ctx } = await open();
    await page.fill('#addJobUrl', '  ' + LINK + ' '); await page.click('#addJobBtn');
    await toastShown(page);
    assert((await toastText(page)).includes('Link added'));
    assert.strictEqual(await page.inputValue('#addJobUrl'), '');
    await hideToast(page);
    await page.fill('#addJobUrl', 'https://boards.example.org/acme/jobs/42'); await page.press('#addJobUrl', 'Enter');
    await toastShown(page);
    assert.deepStrictEqual((await addCalls(page)).map((c) => c[1]), [LINK, 'https://boards.example.org/acme/jobs/42']);
    assert.deepStrictEqual(await page.evaluate(() => window.__srv.inbox), [LINK, 'https://boards.example.org/acme/jobs/42']);
    const others = await page.evaluate(() => window.__calls.filter((c) => c[0] !== 'addJobLink' && c[0] !== 'getJobs' && c[0] !== 'getFiles').length);
    assert.strictEqual(others, 0);                                                    // no Decision, no file link
    assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'getJobs').length), 1);   // the list is not reloaded
    await ctx.close();
  });

  await test('Job links: text that is not an https link shows an error and never reaches the server; the text stays', async () => {
    const { page, ctx } = await open();
    for (const bad of ['http://example.com/x', 'javascript:alert(1)', 'jobs.example.com/1', 'hello world', 'https://', '', '   ']) {
      await hideToast(page);
      await page.fill('#addJobUrl', bad); await page.click('#addJobBtn');
      await toastShown(page);
      assert.strictEqual(await page.evaluate(() => document.getElementById('toast').classList.contains('error')), true, JSON.stringify(bad));
      assert((await toastText(page)).includes('Paste the full job link'));
      assert.strictEqual(await page.inputValue('#addJobUrl'), bad);
    }
    assert.strictEqual((await addCalls(page)).length, 0);
    await ctx.close();
  });

  await test('Job links: a server refusal (busy, duplicate) shows its message, keeps the text and unlocks the button', async () => {
    const { page, ctx } = await open();
    await page.evaluate(() => { window.__srv.failAdd = true; });
    await page.fill('#addJobUrl', LINK); await page.click('#addJobBtn'); await toastShown(page);
    assert((await toastText(page)).includes('is busy'));
    assert.strictEqual(await page.evaluate(() => document.getElementById('toast').classList.contains('error')), true);
    assert.strictEqual(await page.inputValue('#addJobUrl'), LINK);
    assert.strictEqual(await page.isDisabled('#addJobBtn'), false);
    await hideToast(page);
    await page.evaluate(() => { window.__srv.failAdd = false; });
    await page.click('#addJobBtn'); await toastShown(page);
    assert((await toastText(page)).includes('Link added'));
    await hideToast(page);
    await page.fill('#addJobUrl', LINK); await page.click('#addJobBtn'); await toastShown(page);              // the same link again
    assert((await toastText(page)).includes('already in the Inbox'));
    assert.strictEqual(await page.inputValue('#addJobUrl'), LINK);
    await ctx.close();
  });

  await test('Job links: double-clicking sends one request (the button is locked while saving)', async () => {
    const { page, ctx } = await open();
    await page.fill('#addJobUrl', LINK); await page.dblclick('#addJobBtn');
    await toastShown(page); await page.waitForTimeout(400);
    assert.strictEqual((await addCalls(page)).length, 1);
    assert.strictEqual(await page.isDisabled('#addJobBtn'), false);
    await ctx.close();
  });

  await test('Job links: the pasted text never becomes markup or script', async () => {
    const { page, ctx, errors } = await open();
    const evil = 'https://example.com/<svg/onload=window.__xss=9>';
    await page.fill('#addJobUrl', evil); await page.click('#addJobBtn'); await toastShown(page);
    assert.strictEqual((await addCalls(page))[0][1], evil);
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    assert.strictEqual(await page.$$eval('#toast svg, #addJob svg', (e) => e.length), 0);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await test('Job links: mobile layout - on top, no horizontal overflow, input and button on one row, 44px targets', async () => {
    const { page, ctx } = await open({ mobile: true });
    assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.strictEqual(await page.evaluate(() => document.querySelector('main').firstElementChild.id), 'addJob');
    const r = await page.evaluate(() => {
      const i = document.getElementById('addJobUrl').getBoundingClientRect(), b = document.getElementById('addJobBtn').getBoundingClientRect();
      return { ih: i.height, bh: b.height, sameRow: Math.abs(i.top - b.top) < 4, btnRight: b.left > i.left };   // LTR: the button is right of the box
    });
    assert(r.ih >= 43 && r.bh >= 43, JSON.stringify(r)); assert.strictEqual(r.sameRow, true); assert.strictEqual(r.btnRight, true);
    await ctx.close();
  });

  // ---------------------------------------------------------------- Status
  console.log('Status');
  const DESKTOP = { viewport: { width: 1280, height: 900 } };
  const callsOf = (page, name) => page.evaluate((n) => window.__calls.filter((c) => c[0] === n).map((c) => c.slice(1)), name);
  const statusSel = (id) => '.card[data-job-id="' + id + '"] .statusrow select';
  const settled = (page, id) => page.waitForFunction((i) => !document.querySelector('.card.busy') && document.querySelector('.card[data-job-id="' + i + '"]'), id);

  await test('Status: every card has a dropdown with the six values, the same list as in Code.gs', async () => {
    const { page, ctx } = await open();
    assert.deepStrictEqual(await page.$$eval(statusSel('J001') + ' option', (o) => o.map((x) => x.value)), STATUSES);
    assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value), 'Needs Input');
    const code = fs.readFileSync(path.resolve(path.dirname(HTML), 'Code.gs'), 'utf8');
    assert.deepStrictEqual(JSON.parse(/STATUSES: (\[[^\]]+\])/.exec(code)[1].replace(/'/g, '"')), STATUSES);
    const odd = await page.$$eval(statusSel('J028') + ' option', (o) => o.map((x) => [x.textContent, x.disabled, x.selected]));   // unknown value: shown as text, cannot be chosen
    assert.deepStrictEqual(odd[0], ['<i>x</i>', true, true]); assert.strictEqual(odd.length, 7);
    await ctx.close();
  });

  await test('Status: a change is shown at once, sends setStatus(id, new, old) and nothing else; Applied / Closed show the hint', async () => {
    const { page, ctx, errors } = await open();
    await page.evaluate(() => { window.__srv.delay = 400; });
    await page.selectOption(statusSel('J001'), 'Applied');
    assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value + ':' + e.disabled), 'Applied:true');   // before the server answered
    const hint = () => page.$eval('.card[data-job-id="J001"] .status', (e) => e.innerText.includes('stays in Tracker until the assistant moves it to Archive'));
    assert.strictEqual(await hint(), true);
    await settled(page, 'J001');
    assert((await toastText(page)).includes('Saved Status = Applied'));
    await page.selectOption(statusSel('J001'), 'Closed'); await settled(page, 'J001'); assert.strictEqual(await hint(), true);
    await page.selectOption(statusSel('J001'), 'Ready'); await settled(page, 'J001'); assert.strictEqual(await hint(), false);
    assert.deepStrictEqual(await callsOf(page, 'setStatus'), [['J001', 'Applied', 'Needs Input'], ['J001', 'Closed', 'Applied'], ['J001', 'Ready', 'Closed']]);
    assert.deepStrictEqual(await callsOf(page, 'setDecision'), []);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('Status: a failed save rolls back with an error; a stale value shows what the sheet holds now', async () => {
    const { page, ctx } = await open();
    await page.evaluate(() => { window.__srv.failStatus = true; });
    await page.selectOption(statusSel('J001'), 'Applied'); await settled(page, 'J001');
    assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value), 'Needs Input'); assert((await toastText(page)).includes('is busy'));
    await page.evaluate(() => { window.__srv.failStatus = false; window.__srv.jobs[0].status = 'Closed'; window.__srv.jobs[0].salary = '€1'; });   // the assistant changed the row
    await page.selectOption(statusSel('J001'), 'Applied'); await settled(page, 'J001');
    assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value), 'Closed'); assert((await toastText(page)).includes('changed in the sheet'));
    assert((await page.$eval('[data-job-id="J001"]', (e) => e.innerText)).includes('€1'));
    assert.strictEqual(await page.evaluate(() => window.__srv.jobs[0].status), 'Closed');
    await ctx.close();
  });

  await test('Status: it works in the detail view, updates the counters, and Skip / Clear bring the Status the server returned', async () => {
    const { page, ctx } = await open(DESKTOP);
    const counter = (l) => page.$$eval('.counter', (els, x) => Number(els.find((e) => e.querySelector('.l').textContent === x).querySelector('.n').textContent), l);
    const before = await counter('Ready');
    await page.click('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open]');
    await page.selectOption('dialog .statusrow select', 'Ready'); await settled(page, 'J001');
    assert.strictEqual(await counter('Ready'), before + 1); assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value), 'Ready');
    await page.click('dialog .seg-btn.skip'); await page.waitForSelector('dialog .seg-btn.skip.on');
    assert.strictEqual(await page.$eval('dialog .statusrow select', (e) => e.value), 'Skipped'); assert((await toastText(page)).includes('Status = Skipped'));
    await page.click('dialog .seg-btn.clear'); await page.waitForSelector('dialog .seg-btn.clear:disabled'); await settled(page, 'J001');
    assert.strictEqual(await page.$eval('dialog .statusrow select', (e) => e.value), 'New');
    assert.strictEqual((await callsOf(page, 'setStatus')).length, 1);
    await ctx.close();
  });

  // ---------------------------------------------------------------- Questions and answers
  console.log('Questions and answers');
  const Q1 = 'هل تقبل العمل من المكتب ثلاثة أيام في الأسبوع؟', Q2 = 'What is your notice period?';
  const QJOBS = JOBS.map((j) => (j.id === 'J001' ? { ...j, notes: 'Q1: ' + Q1 + '\nQ2: ' + Q2 } : (j.id === 'J002' ? { ...j, notes: 'T50 M26 D5. ملاحظة\nQ4: <img src=x onerror=alert(1)>' } : (j.id === 'J003' ? { ...j, notes: '' } : j))));
  const PAST = "window.__srv.answers = [{ jobId: 'J001', qid: 'Q9', question: 'سؤال قديم؟', answer: 'نعم', on: '2026-11-01' }];";
  const qOpen = async (o) => {
    const r = await open({ jobs: QJOBS, ...o });
    await r.page.click('[data-job-id="' + ((o && o.id) || 'J001') + '"] .title-btn'); await r.page.waitForSelector('dialog[open]'); return r;
  };
  const area = (q) => 'dialog .question[data-qid="' + q + '"] textarea';
  const save = (q) => 'dialog .question[data-qid="' + q + '"] .btn';
  const foot = (page, q) => page.$eval('dialog .question[data-qid="' + q + '"] .q-foot .muted', (e) => e.textContent);
  const badge = (page, id) => page.$eval('.card[data-job-id="' + id + '"]', (c) => { const b = c.querySelector('[data-questions]'); return b && b.textContent; });

  await test('Questions: badge with the open count on the card; the "Needs my answer" filter, its counter and reset', async () => {
    const { page, ctx, errors } = await open({ jobs: QJOBS });
    assert.deepStrictEqual([await badge(page, 'J001'), await badge(page, 'J002'), await badge(page, 'J003')], ['2 questions', '1 question', null]);
    const chip = '.counter:has-text("Needs my answer")';
    assert((await page.innerText(chip)).startsWith('2'));
    await page.click(chip); assert.deepStrictEqual((await cardIds(page)).sort(), ['J001', 'J002']);
    assert.strictEqual(await page.getAttribute(chip, 'aria-pressed'), 'true'); assert.strictEqual(await page.textContent('#filterBadge'), '1');
    await page.click('.counter:has-text("Needs Input")'); assert.deepStrictEqual(await cardIds(page), ['J001']);    // combines with a Status
    await page.click('#filterToggle'); await page.click('#resetFilters'); assert.strictEqual((await cardIds(page)).length, 30);
    await page.click(chip); await page.click(chip); assert.strictEqual((await cardIds(page)).length, 30);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('Questions: one textarea per question with dir=auto (Arabic RTL, English LTR); no empty "Other notes" block', async () => {
    const { page, ctx } = await qOpen();
    assert.deepStrictEqual(await page.$$eval('dialog .q-text', (e) => e.map((x) => [x.textContent, getComputedStyle(x).direction])), [[Q1, 'rtl'], [Q2, 'ltr']]);
    assert.strictEqual(await page.$eval(area('Q1'), (e) => e.getAttribute('dir')), 'auto');
    await page.fill(area('Q1'), 'نعم، هذا مناسب'); assert.strictEqual(await page.$eval(area('Q1'), (e) => getComputedStyle(e).direction), 'rtl');
    assert.strictEqual(await page.$('dialog .notes'), null);
    assert.strictEqual(await page.isDisabled(save('Q2')), true);                                                    // nothing typed, nothing to save
    await ctx.close();
  });

  await test('Questions: saving sends saveAnswer(id, qid, text) only; "Saved, waiting for Claude"; the badge drops; editing and clearing work', async () => {
    const { page, ctx, errors } = await qOpen();
    await page.fill(area('Q1'), 'نعم'); assert.strictEqual(await foot(page, 'Q1'), 'Not saved yet');
    await page.click(save('Q1')); await settled(page, 'J001');
    assert.strictEqual(await foot(page, 'Q1'), 'Saved, waiting for Claude'); assert.strictEqual(await page.inputValue(area('Q1')), 'نعم'); assert.strictEqual(await page.isDisabled(save('Q1')), true);
    assert.strictEqual(await badge(page, 'J001'), '1 question'); assert((await toastText(page)).includes('Saved, waiting for Claude'));
    await page.fill(area('Q1'), '=1+1'); await page.click(save('Q1')); await settled(page, 'J001'); assert.strictEqual(await page.inputValue(area('Q1')), '=1+1');
    assert.strictEqual(await page.evaluate(() => window.__srv.answers.length), 1);
    await page.fill(area('Q1'), ''); await page.click(save('Q1')); await settled(page, 'J001');
    assert.strictEqual(await badge(page, 'J001'), '2 questions'); assert((await toastText(page)).includes('Answer cleared'));
    assert.deepStrictEqual(await callsOf(page, 'saveAnswer'), [['J001', 'Q1', 'نعم'], ['J001', 'Q1', '=1+1'], ['J001', 'Q1', '']]);
    assert.deepStrictEqual([await callsOf(page, 'setStatus'), await callsOf(page, 'setDecision')], [[], []]);
    assert.strictEqual(await page.$eval(statusSel('J001'), (e) => e.value), 'Needs Input');
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('Questions: typed text, focus and caret survive a re-render (files arriving), a failed save and closing the dialog', async () => {
    const { page, ctx } = await open({ jobs: QJOBS, preScript: 'window.__srv.delay = 120;' });
    await page.evaluate(() => { window.__srv.delay = 900; }); await page.click('#refresh');                          // jobs and files come back while typing
    await page.click('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open]');
    await page.click(area('Q2')); await page.keyboard.type('30 days'); await page.keyboard.press('ArrowLeft');
    await page.evaluate(() => { document.querySelector('dialog .question').__old = true; });
    await page.waitForFunction(() => !document.querySelector('dialog .question').__old);                             // rendered again
    await page.keyboard.type('X'); assert.strictEqual(await page.inputValue(area('Q2')), '30 dayXs');
    await page.waitForFunction(() => !document.getElementById('refresh').disabled);
    await page.evaluate(() => { window.__srv.delay = 50; window.__srv.failAnswer = true; });
    await page.click(save('Q2')); await page.waitForFunction(() => document.getElementById('toast').textContent.includes('is busy'));
    assert.strictEqual(await page.inputValue(area('Q2')), '30 dayXs'); assert.strictEqual(await page.isDisabled(save('Q2')), false);
    await page.keyboard.press('Escape'); await page.waitForSelector('dialog:not([open])', { state: 'attached' });
    await page.click('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open]');
    assert.strictEqual(await page.inputValue(area('Q2')), '30 dayXs'); assert.strictEqual(await foot(page, 'Q2'), 'Not saved yet');
    await ctx.close();
  });

  await test('Questions: typing in the next answer while a save fails keeps the focus and both texts', async () => {
    const { page, ctx } = await qOpen();
    await page.evaluate(() => { window.__srv.failAnswer = true; window.__srv.delay = 500; });
    await page.fill(area('Q1'), 'نعم'); await page.click(save('Q1'));
    await page.click(area('Q2')); await page.keyboard.type('30 ');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('is busy'));
    await page.keyboard.type('days');
    assert.deepStrictEqual([await page.inputValue(area('Q1')), await page.inputValue(area('Q2'))], ['نعم', '30 days']);
    await ctx.close();
  });

  await test('Questions: a question that left Notes is refused, disappears, and the typed text is not lost', async () => {
    const { page, ctx } = await qOpen();
    await page.evaluate(() => { const j = window.__srv.jobs[0]; j.notes = j.notes.split('\n')[0]; });                // Q2 removed in the sheet
    await page.fill(area('Q2'), 'my long answer'); await page.click(save('Q2')); await settled(page, 'J001');
    assert((await toastText(page)).includes('no longer in the Notes')); assert.strictEqual(await page.$(area('Q2')), null); assert.strictEqual(await badge(page, 'J001'), '1 question');
    const lost = await page.innerText('dialog .lost'); assert(lost.includes('my long answer') && lost.includes('Q2'));
    await page.click('dialog .lost .btn'); assert.strictEqual(await page.$('dialog .lost'), null);
    assert.strictEqual(await page.evaluate(() => window.__srv.answers.length), 0);
    await ctx.close();
  });

  await test('Questions: "Answered earlier" is collapsed, read-only history and stays open across a re-render', async () => {
    const { page, ctx } = await qOpen({ preScript: PAST });
    assert.strictEqual(await page.$eval('dialog .questions details', (d) => d.open), false);
    assert.strictEqual(await badge(page, 'J001'), '2 questions');                                                    // history does not count
    await page.click('dialog .questions summary');
    const t = await page.innerText('dialog .questions details'); assert(t.includes('Answered earlier (1)') && t.includes('سؤال قديم؟') && t.includes('نعم') && t.includes('2026-11-01'));
    assert.strictEqual(await page.$('dialog .questions details textarea'), null);
    await page.fill(area('Q2'), 'x'); await page.click(save('Q2')); await settled(page, 'J001');
    assert.strictEqual(await page.$eval('dialog .questions details', (d) => d.open), true);
    await ctx.close();
  });

  await test('Questions: markup in Notes and in answers stays plain text; empty Notes show no section', async () => {
    const { page, ctx, errors } = await qOpen({ id: 'J002', preScript: "window.__srv.answers = [{ jobId: 'J002', qid: 'Q4', question: 'x', answer: '<svg onload=window.__xss=1>', on: '<b>1</b>' }, { jobId: 'J002', qid: 'Q1', question: '<b>q</b>', answer: '<img src=x onerror=window.__xss=2>', on: '<i>d</i>' }];" });
    assert.strictEqual(await page.textContent('dialog .q-text'), '<img src=x onerror=alert(1)>'); assert.strictEqual(await page.inputValue(area('Q4')), '<svg onload=window.__xss=1>');
    assert.strictEqual(await page.$('dialog .questions img, dialog .questions svg, dialog .questions b, dialog .questions i'), null);
    assert.strictEqual(await page.evaluate(() => window.__xss), undefined);
    await openOtherNotes(page); assert.strictEqual(await page.textContent('dialog .notes .notes-text'), 'T50 M26 D5. ملاحظة');   // only the rest of Notes
    await page.keyboard.press('Escape'); await page.click('[data-job-id="J003"] .title-btn'); await page.waitForSelector('dialog[open]');
    assert.strictEqual(await page.$('dialog .questions, dialog .notes'), null);
    assert.deepStrictEqual(errors, []); await ctx.close();
  });

  await test('Questions: an unreadable Answers tab is reported; the jobs and the questions still show', async () => {
    const { page, ctx } = await qOpen({ preScript: "window.__srv.answersError = 'The column \"Answer\" is missing (test).';" });
    assert((await page.innerText('dialog .questions .callout.red')).includes('"Answer" is missing')); assert.strictEqual(await page.$$eval('dialog textarea', (e) => e.length), 2);
    await page.keyboard.press('Escape'); await page.click('#refresh');
    await page.waitForFunction(() => document.getElementById('toast').textContent.includes('is missing'));           // not hidden by "List refreshed"
    await ctx.close();
  });

  await test('Questions and Status: mobile layout - no horizontal overflow, 44px targets', async () => {
    const { page, ctx } = await qOpen({ mobile: true, preScript: PAST });
    assert.strictEqual(await page.evaluate(() => { const d = document.getElementById('detailBody'); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth; }), true);
    const small = await page.$$eval('dialog .questions .btn, dialog textarea, dialog summary, .statusrow select', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43).map((e) => e.outerHTML.slice(0, 80)));
    assert.deepStrictEqual(small, []);
    await ctx.close();
  });

  await test('source has no HTML-string injection APIs', async () => {
    const src = fs.readFileSync(HTML, 'utf8');
    ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function'].forEach((s) => assert(!src.includes(s), 'found ' + s));
  });

  // Screenshots for visual review
  const shots = [
    ['mobile-light', { mobile: true }], ['mobile-dark', { mobile: true, dark: true }],
    ['desktop-light', { viewport: { width: 1280, height: 900 } }], ['desktop-dark', { viewport: { width: 1280, height: 900 }, dark: true }]
  ];
  for (const [name, o] of shots) {
    const { page, ctx } = await open(o);
    if (o.mobile) { await page.click('#filterToggle'); await page.selectOption('#fHardStop', 'no'); await page.selectOption('#fHardStop', '__all__'); }
    await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false });
    await ctx.close();
  }
  { // detail on desktop dark
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 }, dark: true });
    await page.click('[data-job-id="J004"] .title-btn'); await page.waitForSelector('dialog[open]');
    await page.screenshot({ path: path.join(OUT, 'desktop-detail-dark.png') }); await ctx.close();
  }

  { // V2: card with CV / Cover Letter buttons (mobile light) and the Files section (mobile light, desktop dark)
    const { page, ctx } = await open({ mobile: true });
    await page.waitForSelector('[data-job-id="J001"] a.btn[title]');
    await page.$eval('[data-job-id="J001"]', (e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'v2-mobile-card.png') });
    await page.tap('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open] .files');
    await page.evaluate(() => { const b = document.getElementById('detailBody'); b.scrollTop = b.scrollHeight; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, 'v2-mobile-files.png') }); await ctx.close();
  }
  {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 }, dark: true });
    await page.click('[data-job-id="J003"] .title-btn'); await page.waitForSelector('dialog[open] .files');
    await page.evaluate(() => { const b = document.getElementById('detailBody'); b.scrollTop = b.scrollHeight; });
    await page.screenshot({ path: path.join(OUT, 'v2-desktop-dark-files.png') }); await ctx.close();
  }

  { // add-a-job form: with a link typed (mobile light) and after an error (desktop dark)
    const { page, ctx } = await open({ mobile: true });
    await page.fill('#addJobUrl', LINK); await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(OUT, 'addjob-mobile-light.png') }); await ctx.close();
  }
  {
    const { page, ctx } = await open({ viewport: { width: 1280, height: 900 }, dark: true });
    await page.fill('#addJobUrl', 'http://insecure.example/x'); await page.click('#addJobBtn'); await toastShown(page);
    await page.screenshot({ path: path.join(OUT, 'addjob-desktop-dark-error.png') }); await ctx.close();
  }

  // questions: the list with the filter on, and the dialog with one saved and one unsaved answer (mobile light, desktop dark)
  for (const [name, o] of [['mobile-light', { mobile: true }], ['desktop-dark', { ...DESKTOP, dark: true }]]) {
    const { page, ctx } = await open({ jobs: QJOBS, preScript: PAST, ...o });
    await page.click('.counter:has-text("Needs my answer")'); await page.screenshot({ path: path.join(OUT, 'questions-list-' + name + '.png') });
    await page.click('[data-job-id="J001"] .title-btn'); await page.waitForSelector('dialog[open]');
    await page.fill(area('Q1'), 'نعم، ثلاثة أيام مناسبة لي (Remote أفضل).'); await page.click(save('Q1')); await settled(page, 'J001');
    await page.fill(area('Q2'), '30 days'); await hideToast(page); await page.click('dialog .questions summary');
    await page.$eval('dialog .questions', (e) => e.scrollIntoView()); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'questions-detail-' + name + '.png') }); await ctx.close();
  }
  { // the Status dropdown and the Applied hint on a card
    const { page, ctx } = await open({ mobile: true });
    await page.selectOption(statusSel('J001'), 'Applied'); await settled(page, 'J001'); await hideToast(page);
    await page.$eval('[data-job-id="J001"]', (e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'status-mobile-card.png') }); await ctx.close();
  }

  { // mobile detail scrolled to Notes
    const { page, ctx } = await open({ mobile: true });
    await page.click('[data-job-id="J007"] .title-btn'); await page.waitForSelector('dialog[open]'); await openOtherNotes(page);
    await page.evaluate(() => { const b = document.getElementById('detailBody'); b.scrollTop = b.scrollHeight; });
    await page.screenshot({ path: path.join(OUT, 'mobile-detail-notes.png') }); await ctx.close();
  }

  await browser.close();
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
