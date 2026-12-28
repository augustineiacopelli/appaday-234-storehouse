// The household's own Apps Script worker: it keeps dated copies in Drive and sends the morning email.
// tools/make-worker.mjs joins this file with js/core to make worker/Code.gs, so the email and the app share one engine.
//
// It never touches Firebase. The app hands it the whole household, and it works from that copy.
// Script properties: PASSPHRASE (made by setup), ANTHROPIC_API_KEY, TASKS_URL and TASKS_PASS (all optional).
// None of them is ever returned by any action.
var APP_URL = 'https://augustineiacopelli.github.io/appaday-234-storehouse/';
var MODELS_URL = 'https://augustineiacopelli.github.io/appaday/config.json';
var FOLDER = 'Storehouse backups', LATEST = 'storehouse-latest.json';

// Run this once from the editor. It asks for permission, makes the passphrase and shows it in the log.
function setup() {
  var p = props();
  if (!p.getProperty('PASSPHRASE')) p.setProperty('PASSPHRASE', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 32));
  folder(); owner(); MailApp.getRemainingDailyQuota(); ScriptApp.getProjectTriggers(); UrlFetchApp.fetch(MODELS_URL, { muteHttpExceptions: true });
  Logger.log('Ready. Your passphrase is:\n\n' + p.getProperty('PASSPHRASE') + '\n\nNext: Deploy, New deployment, Web app. Execute as: Me. Who has access: Anyone.');
}

function doGet() { return reply({ ok: true, app: 'storehouse', schema: SCHEMA }); }
function doPost(e) {
  try {
    var q = JSON.parse(e.postData.contents), want = props().getProperty('PASSPHRASE');
    if (!want) throw new Error('Run setup in the script first.');
    if (typeof q.pass !== 'string' || q.pass !== want) { Utilities.sleep(1000); throw new Error('That passphrase does not match the script\'s.'); }
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, q.action)) throw new Error('This script does not know that action. Copy the newest script from Storehouse.');
    var out = ACTIONS[q.action](q); out.ok = true;
    return reply(out);
  } catch (err) { return reply({ ok: false, error: plainError(err) }); }
}

var ACTIONS = {
  ping: function () { return { schema: SCHEMA }; },
  save: function (q) { return locked(function () { return save(q.copy); }); },
  preview: function () { var r = make({ ai: false, charts: 'inline' }); return { html: r.mail.html }; },
  sendTest: function () { var r = make({ ai: true, charts: 'attached' }); send(r, [owner()], 'Test: '); return { to: owner() }; },
  recap: function (q) {
    if (!core.recap.isKey(q.key)) throw new Error('That is not a quarter or a year.');
    var c = load(); mailRecap(c.h, q.key, todayIn(c), [owner()], ''); return { to: owner() };
  },
  summary: function () { var c = load(), day = todayIn(c), a = summary(c.h, day, { open: [], done: [] }, c.at); if (a.problem) throw new Error(a.problem); return { summary: a.ai.summary, actions: a.ai.actions }; },
  restoreList: function () { return { list: names().filter(core.backups.backupDay).sort().reverse().map(function (n) { return { name: n }; }) }; },
  restore: function (q) {
    if (!core.backups.backupDay(String(q.name))) throw new Error('That is not one of the backups.');
    var f = find(q.name); if (!f) throw new Error('That backup is no longer in Drive.');
    return { copy: JSON.parse(f.getBlob().getDataAsString()) };
  }
};

// ---------- the copy, in Drive ----------
function save(copy) {
  if (!copy || copy.app !== 'storehouse' || !Array.isArray(copy.records) || !copy.records.some(function (r) { return r.t === 'set'; })) throw new Error('That is not a household copy.');
  if (copy.schema > SCHEMA) throw new Error('Storehouse is newer than this script. Copy the newest script from Storehouse, then deploy a new version.');
  var p = props(), have = p.getProperty('LATEST_AT') || '';
  // Two phones can both send. The one that has not caught up yet must not win.
  if (copy.at < have) throw new Error('The script already has a newer copy.');
  var text = JSON.stringify(copy), c = open(copy), day = todayIn(c);
  write(LATEST, text); p.setProperty('LATEST_AT', copy.at || '');
  write(core.backups.backupName(day), text);
  core.backups.backupsToRemove(names()).forEach(function (n) { find(n).setTrashed(true); });
  schedule(c.h.set);
  return { at: copy.at };
}
function open(copy) { return { at: copy.at || '', h: core.household.household(copy.records) }; }
function load() {
  var f = find(LATEST); if (!f) throw new Error('No household has been sent here yet. Open Storehouse and connect it.');
  return open(JSON.parse(f.getBlob().getDataAsString()));
}
function folder() {
  var id = props().getProperty('FOLDER_ID');
  if (id) try { var old = DriveApp.getFolderById(id); if (!old.isTrashed()) return old; } catch (e) { /* made again below */ }
  var f = DriveApp.createFolder(FOLDER); props().setProperty('FOLDER_ID', f.getId()); return f;
}
function find(name) { var it = folder().getFilesByName(name); return it.hasNext() ? it.next() : null; }
function names() { var it = folder().getFiles(), out = []; while (it.hasNext()) out.push(it.next().getName()); return out; }
function write(name, text) { var f = find(name); if (f) f.setContent(text); else folder().createFile(name, text, 'application/json'); }

// ---------- once a day ----------
function schedule(set) {
  var e = set.email, want = e.on ? e.hour + '|' + set.timezone : '', p = props(), mine = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'daily'; });
  if (want === (p.getProperty('SCHEDULE') || '') && mine.length === (want ? 1 : 0)) return;
  mine.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  if (want) ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(e.hour).inTimezone(set.timezone).create();
  p.setProperty('SCHEDULE', want);
}
function daily() {
  locked(function () {
    var c, day, to, trial, p = props();
    try {
      c = load(); day = todayIn(c);
      if (!c.h.set.email.on || p.getProperty('LAST_SENT') === day) return;
      trial = c.h.set.email.trial !== false; to = trial ? [owner()] : c.h.set.email.to || [];
      if (!to.length) throw new Error('No address is listed under Morning email.');
      var r = make({ ai: true, charts: 'attached', tasks: !trial });
      send(r, to, trial ? 'Trial: ' : ''); p.setProperty('LAST_SENT', day);
    } catch (err) { return trouble('this morning\'s report', err); }
    try { recaps(c.h, day, to, trial); } catch (err) { trouble('your quarter or year report', err); }
  });
}

// Only the reason goes out, and only to the owner.
function trouble(what, err) { MailApp.sendEmail({ to: owner(), subject: 'Storehouse could not send ' + what, body: plainError(err) + '\n\nYour household\'s data is not affected. Open Storehouse, then Settings, then Morning email to try a test.\n' + APP_URL }); }

// When a quarter or a year is over, its report goes out once. A trial copy to the owner does not use up everyone's.
function recaps(h, day, to, trial) {
  if (h.set.email.recaps === false) return;
  var p = props(), sent = JSON.parse(p.getProperty('RECAPS_SENT') || '[]');
  core.recap.due(h, day).forEach(function (key) {
    var mark = (trial ? 'trial ' : '') + key; if (sent.indexOf(mark) >= 0) return;
    mailRecap(h, key, day, to, trial ? 'Trial: ' : ''); sent.push(mark); p.setProperty('RECAPS_SENT', JSON.stringify(sent.slice(-12)));
  });
}
function mailRecap(h, key, day, to, before) { send({ mail: core.email.renderRecap(core.recap.buildRecap(h, key, day, { url: APP_URL })), pics: {} }, to, before); }

// Builds the report. how: { ai, charts: 'inline' for a page or 'attached' for mail, tasks }
function make(how) {
  var c = load(), day = todayIn(c), set = c.h.set, opts = { url: APP_URL }, sent = Utilities.formatDate(new Date(c.at || 0), set.timezone, 'yyyy-MM-dd');
  if (c.at && sent < core.dates.addDays(day, -3)) opts.problem = 'Storehouse last sent its figures on ' + core.dates.fullDate(sent) + '. Open the app to bring this up to date.';
  if (how.ai && set.email.ai !== false && !set.email.summaryOnly && props().getProperty('ANTHROPIC_API_KEY')) {
    var list = readTasks(), known = core.tasks.budgetTasks(list.data && list.data.tasks, day, core.dates.addDays), a = summary(c.h, day, known, c.at);
    if (a.ai) { opts.ai = a.ai; if (how.tasks && list.data) { var bad = addTasks(core.tasks.freshActions(a.ai.actions, known.open.concat(known.done)), day); if (bad) opts.problem = [opts.problem, bad].filter(Boolean).join(' '); } }
    else opts.aiProblem = a.problem;
    if (list.problem) opts.problem = [opts.problem, list.problem].filter(Boolean).join(' ');
  }
  var r = core.report.buildReport(c.h, day, opts), pics = {};
  if (!r.summaryOnly) r.charts = charts(core.report.chartData(c.h, day), how.charts, pics);
  return { mail: core.email.renderEmail(r), pics: pics, household: r.household };
}
function send(r, to, before) { MailApp.sendEmail({ to: to.join(','), subject: before + r.mail.subject, body: r.mail.text, htmlBody: r.mail.html, inlineImages: r.pics, name: 'Storehouse' }); }

function charts(list, how, pics) {
  var out = [];
  list.forEach(function (c, i) {
    try {
      var t = Charts.newDataTable().addColumn(Charts.ColumnType.STRING, 'Date').addColumn(Charts.ColumnType.NUMBER, c.title);
      c.points.forEach(function (p) { t.addRow([p.label, Math.round(p.v / 100)]); });
      var b = Charts.newAreaChart().setDataTable(t.build()).setDimensions(1120, 420).setColors(['#289664']).setLegendPosition(Charts.Position.NONE).setBackgroundColor('#ffffff').setOption('chartArea', { left: 110, right: 20, top: 20, bottom: 50 }).setOption('areaOpacity', 0.08).setOption('lineWidth', 4)
        .setOption('vAxis', { format: '$#,###', textStyle: { fontSize: 22, color: '#5a6a62' }, gridlines: { color: '#dfe6e1', count: 4 }, minorGridlines: { count: 0 } }).setOption('hAxis', { textStyle: { fontSize: 22, color: '#5a6a62' }, showTextEvery: Math.max(1, Math.ceil(c.points.length / 4)), maxAlternation: 1, slantedText: false }).build().getAs('image/png').setName('chart' + i + '.png');
      if (how === 'attached') pics['chart' + i] = b;
      out.push({ title: c.title, alt: c.alt, src: how === 'attached' ? 'cid:chart' + i : 'data:image/png;base64,' + Utilities.base64Encode(b.getBytes()) });
    } catch (e) { /* the figures are in the report either way, so a picture that fails is left out */ }
  });
  return out;
}

// ---------- the AI summary ----------
function model() {
  var cache = CacheService.getScriptCache(), m = cache.get('model');
  if (m) return m;
  var r = UrlFetchApp.fetch(MODELS_URL, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('The list of Claude models could not be read.');
  m = JSON.parse(r.getContentText()).models.sonnet; cache.put('model', m, 21600); return m;
}
// Returns { ai } or { problem }. The same figures on the same day are not paid for twice.
function summary(h, day, known, at) {
  var p = props(), key = p.getProperty('ANTHROPIC_API_KEY'), old = JSON.parse(p.getProperty('LAST_AI') || 'null');
  if (!key) return { problem: 'The script has no ANTHROPIC_API_KEY yet.' };
  if (old && old.day === day && old.at === at) return { ai: old.ai };
  try {
    var body = core.facts.summaryRequest(model(), core.facts.factsText(h, core.report.buildReport(h, day), day, known)), last = '';
    for (var i = 0; i < 2; i++) {
      var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body), muteHttpExceptions: true }), code = r.getResponseCode();
      if (code !== 200) {
        last = code === 401 ? 'Claude did not accept the key.' : code === 429 || code >= 500 ? 'Claude was busy.' : 'Claude answered with an error (' + code + ').';
        if (code !== 429 && code < 500) break;
        Utilities.sleep(5000); continue;
      }
      var next = core.facts.nextTry(JSON.parse(r.getContentText()), body);
      if (next.ok) { p.setProperty('LAST_AI', JSON.stringify({ day: day, at: at, ai: next.ok })); return { ai: next.ok }; }
      last = next.error; body = next.body;
    }
    return { problem: last };
  } catch (e) { return { problem: 'The summary could not be written: ' + plainError(e) }; }
}

// ---------- suggested actions to a Task Manager list (App 060) ----------
function readTasks() {
  var p = props(), url = p.getProperty('TASKS_URL'), pass = p.getProperty('TASKS_PASS');
  if (!url || !pass) return {};
  try {
    var r = UrlFetchApp.fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + 'pass=' + encodeURIComponent(pass) + '&_=' + Date.now(), { muteHttpExceptions: true }), j = JSON.parse(r.getContentText());
    if (r.getResponseCode() === 200 && j && Array.isArray(j.tasks) && isFinite(Number(j.nextId))) return { data: j };
  } catch (e) { /* said below, without the link or passphrase */ }
  return { problem: 'The Task Manager list could not be read, so nothing was added to it.' };
}
// The list is read again just before writing, so a task added on a phone in the meantime is not lost, and once more
// after, since only that proves the tasks arrived.
function addTasks(actions, day) {
  if (!actions.length) return '';
  var now = readTasks(); if (!now.data) return now.problem || '';
  var data = now.data, at = new Date().toISOString(), next = Number(data.nextId), uids = [];
  actions.forEach(function (a) { var uid = Utilities.getUuid(); uids.push(uid); data.tasks.push(core.tasks.newTask(a, next++, uid, day, at)); });
  data.nextId = next;
  try { UrlFetchApp.fetch(props().getProperty('TASKS_URL'), { method: 'post', contentType: 'application/json', payload: JSON.stringify({ pass: props().getProperty('TASKS_PASS'), data: data }), muteHttpExceptions: true }); } catch (e) { /* the check below decides */ }
  var check = readTasks(), there = check.data ? check.data.tasks.map(function (t) { return t && t.uid; }) : [];
  return uids.every(function (u) { return there.indexOf(u) >= 0; }) ? '' : 'The suggested actions may not have reached the Task Manager list.';
}

// ---------- small things ----------
function props() { return PropertiesService.getScriptProperties(); }
function owner() { return Session.getEffectiveUser().getEmail(); }
function todayIn(c) { return Utilities.formatDate(new Date(), c.h.set.timezone, 'yyyy-MM-dd'); }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function locked(f) { var l = LockService.getScriptLock(); l.waitLock(30000); try { return f(); } finally { l.releaseLock(); } }
// Error text can quote a link or a key, so both are taken out before anyone sees it.
function plainError(e) {
  var s = String(e && e.message || e), p = props();
  ['PASSPHRASE', 'ANTHROPIC_API_KEY', 'TASKS_URL', 'TASKS_PASS'].forEach(function (k) { var v = p.getProperty(k); if (v) s = s.split(v).join('(hidden)'); });
  return s.replace(/https:\/\/script\.google\.com\/\S+/g, '(link)').slice(0, 300);
}
