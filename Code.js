/**
 * AOI 5 Whys ラリー（高校生がスマホで使う。イベント・面談で配るURLから開く）
 *
 * 正本：aoi-marketing/apps-script/5whys/（README参照）
 * デプロイ：次のユーザーとして実行＝自分（yuyama@aoaoi.jp）／アクセス＝全員（ログイン不要）
 * 参加者のURL：…/exec?event=イベントID（シート「イベント」で is_open にチェックが入っているものだけ使える）
 *
 * ⚠ 誰でも呼べる関数なので、ここに置くのは「受付中イベントへの記録の追記」「自分のAIの結果」「自分の種の保存」だけ。
 *   自分の記録は、その端末だけが持つ client_id と run_id（どちらも推測できない乱数）で探す。他人の記録・集計は返さない。
 *   名前・メールアドレスは集めない（2026-11-30 湯山さん決定）。
 *
 * 初回：エディタで setupSheets() を実行（シートを湯山さんのマイドライブに作り、IDをスクリプト プロパティに保存）
 * スクリプト プロパティ：GEMINI_API_KEY（必須）、GEMINI_MODEL（任意。既定 gemini-flash-lite-latest）、
 *   GEMINI_RPM（任意。1分あたりの呼び出し回数。既定8＝無料枠に合わせる）、GEMINI_THINKING（任意。既定 low）
 */

const SPREADSHEET_NAME = '2026_MK_5Whysラリー';
const PROP_SPREADSHEET_ID = 'SPREADSHEET_ID';
const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
const RE_EVENT_ID = /^[A-Za-z0-9_-]{1,32}$/;
const RE_RANDOM_ID = /^[A-Za-z0-9]{16,40}$/;
const ORIGIN_SOURCES = ['custom', 'keyword', 'strength'];
const TIMER_OPTIONS = [0, 45, 60];
const LIMITS = { origin: 80, answer: 200, seed: 400, runsPerClient: 10, presets: 8 };
const BLANK_MARK = '＿＿＿'; // 種の枠の空欄。埋めないと保存しない

const SHEETS = { event: 'イベント', run: '記録' };
const HEADERS = {
  event: ['event_id', 'name', 'date', 'is_open', 'presets_keyword', 'presets_strength', 'memo'],
  run: ['submitted_at', 'event_id', 'client_id', 'run_id', 'consent',
    'origin_source', 'origin_text', 'reached_layer', 'stuck_layer',
    'why_1', 'why_2', 'why_3', 'why_4', 'why_5', 'stuck_draft', 'timer_sec', 'duration_sec',
    'ai_status', 'needs_review', 'review_reason', 'keywords', 'hypothesis', 'ai_at', 'ai_raw',
    'seed_final', 'seed_saved_at']
};

/* ==========================================================================
   Webアプリの入口
   ========================================================================== */
function doGet(e) {
  const raw = String((e && e.parameter && e.parameter.event) || '').trim();
  const t = HtmlService.createTemplateFromFile('index');
  t.eventId = RE_EVENT_ID.test(raw) ? raw : '';
  return t.evaluate()
    .setTitle('5 Whys ラリー｜AOI')
    .addMetaTag('viewport', VIEWPORT);
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ==========================================================================
   フロントから呼ぶ関数（google.script.run）
   ========================================================================== */

/** 開いたとき：イベントが受付中か。イベント名と、出発点の例（講師が用意したもの）だけ返す */
function getEventInfo(eventId) {
  const ev = findEvent_(String(eventId || ''));
  if (!ev) return { ok: false, reason: 'NOT_FOUND' };
  if (!ev.isOpen) return { ok: false, reason: 'CLOSED', name: ev.name };
  return { ok: true, name: ev.name, presets: { keyword: ev.presetsKeyword, strength: ev.presetsStrength } };
}

/** 結果画面に入ったとき：探検の記録を1行追記（同じ run_id は1件として扱う） */
function submitRun(p) {
  p = p || {};
  const eventId = String(p.eventId || '');
  const clientId = String(p.clientId || '');
  const runId = String(p.runId || '');
  if (!RE_EVENT_ID.test(eventId) || !RE_RANDOM_ID.test(clientId) || !RE_RANDOM_ID.test(runId)) throw new Error('BAD_REQUEST');

  const ev = findEvent_(eventId);
  if (!ev) throw new Error('EVENT_NOT_FOUND');
  if (!ev.isOpen) throw new Error('EVENT_CLOSED');
  if (p.consent !== true) throw new Error('NO_CONSENT');

  const source = String(p.originSource || '');
  if (ORIGIN_SOURCES.indexOf(source) === -1) throw new Error('BAD_REQUEST');
  const origin = String(p.originText || '').trim();
  if (!origin || origin.length > LIMITS.origin) throw new Error('BAD_REQUEST');

  const answers = (Array.isArray(p.answers) ? p.answers : []).map(a => String(a || '').trim());
  if (answers.length > 5 || answers.some(a => !a || a.length > LIMITS.answer)) throw new Error('BAD_REQUEST');

  let stuck = p.stuckLayer;
  if (stuck === null || stuck === undefined || stuck === '') {
    if (answers.length !== 5) throw new Error('BAD_REQUEST');
    stuck = '';
  } else {
    stuck = Number(stuck);
    if (stuck !== answers.length + 1 || stuck < 1 || stuck > 5) throw new Error('BAD_REQUEST');
  }
  const draft = String(p.stuckDraft || '').trim().slice(0, LIMITS.answer);
  const timer = Number(p.timerSec);
  const timerSec = TIMER_OPTIONS.indexOf(timer) === -1 ? '' : timer;
  const dur = Math.round(Number(p.durationSec));
  const durationSec = isFinite(dur) && dur >= 0 && dur <= 4 * 3600 ? dur : '';

  return withLock_(() => {
    const sh = sheet_(SHEETS.run);
    const h = headers_(sh);
    const cEvent = h.indexOf('event_id'), cClient = h.indexOf('client_id'), cRun = h.indexOf('run_id');
    if (cEvent === -1 || cClient === -1 || cRun === -1) throw new Error('SHEET_BROKEN');
    if (sh.getLastRow() >= 2) {
      const rows = sh.getRange(2, 1, sh.getLastRow() - 1, h.length).getValues();
      if (rows.some(r => String(r[cRun]) === runId)) return { status: 'duplicate' };
      const mine = rows.filter(r => String(r[cEvent]) === eventId && String(r[cClient]) === clientId).length;
      if (mine >= LIMITS.runsPerClient) throw new Error('TOO_MANY');
    }
    const row = {
      submitted_at: new Date(), event_id: eventId, client_id: clientId, run_id: runId, consent: true,
      origin_source: source, origin_text: cleanCell_(origin),
      reached_layer: answers.length, stuck_layer: stuck,
      stuck_draft: cleanCell_(draft), timer_sec: timerSec, duration_sec: durationSec,
      ai_status: AI_STATUS.pending, needs_review: false
    };
    answers.forEach((a, i) => { row['why_' + (i + 1)] = cleanCell_(a); });
    sh.appendRow(h.map(k => (k in row ? row[k] : '')));
    return { status: 'ok' };
  });
}

/**
 * 記録のあと：自分の記録のAIの結果を返す（なければ、その場で作る）
 * 返す state：done＝結果あり／wait＝順番待ち（少し待ってもう一度）／later＝出せない（要確認・エラー・キーなし）／none＝記録が見つからない
 */
function getMyResult(eventId, clientId, runId) {
  eventId = String(eventId || '');
  clientId = String(clientId || '');
  runId = String(runId || '');
  if (!RE_EVENT_ID.test(eventId) || !RE_RANDOM_ID.test(clientId) || !RE_RANDOM_ID.test(runId)) throw new Error('BAD_REQUEST');

  const sh = sheet_(SHEETS.run);
  const found = findMyRow_(sh, eventId, clientId, runId);
  if (!found) return { state: 'none' };
  const st = String(found.obj.ai_status || AI_STATUS.pending);
  if (st === AI_STATUS.done) return { state: 'done', result: publicResult_(found.obj) };
  if (st === AI_STATUS.review || st === AI_STATUS.error) return { state: 'later' };
  if (st === AI_STATUS.working && !isStale_(found.obj.ai_at)) return { state: 'wait' };

  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_API_KEY');
  if (!key) return { state: 'later' };

  // 自分の行を「処理中」にする（何度押しても1回しか呼ばない）＋回数の枠を取る
  const claimed = withLock_(() => {
    const again = findMyRow_(sh, eventId, clientId, runId);
    const now = String(again.obj.ai_status || AI_STATUS.pending);
    const free = now === AI_STATUS.pending || (now === AI_STATUS.working && isStale_(again.obj.ai_at));
    if (!free || !takeSlot_(props)) return false;
    sh.getRange(again.row, again.h.indexOf('ai_status') + 1).setValue(AI_STATUS.working);
    sh.getRange(again.row, again.h.indexOf('ai_at') + 1).setValue(new Date());
    return true;
  });
  if (!claimed) return { state: 'wait' };

  const out = generateOne_(key, props.getProperty('GEMINI_MODEL') || DEFAULT_MODEL, recordFromRow_(found.obj));
  withLock_(() => writeAiResult_(sh, found.row, found.h, out));
  if (out.status !== AI_STATUS.done) return { state: 'later' };
  return { state: 'done', result: { keywords: out.keywords, comment: out.comment } };
}

/** 「持ち帰る」を押したとき：本人が空欄を埋めた種を保存する（AIは書かない） */
function saveSeed(eventId, clientId, runId, text) {
  eventId = String(eventId || '');
  clientId = String(clientId || '');
  runId = String(runId || '');
  if (!RE_EVENT_ID.test(eventId) || !RE_RANDOM_ID.test(clientId) || !RE_RANDOM_ID.test(runId)) throw new Error('BAD_REQUEST');
  text = String(text || '').trim();
  if (!text || text.length > LIMITS.seed) throw new Error('BAD_REQUEST');
  if (text.indexOf(BLANK_MARK) !== -1) throw new Error('BLANK_LEFT');

  return withLock_(() => {
    const sh = sheet_(SHEETS.run);
    const found = findMyRow_(sh, eventId, clientId, runId);
    if (!found) return { status: 'none' };
    sh.getRange(found.row, found.h.indexOf('seed_final') + 1).setValue(cleanCell_(text));
    sh.getRange(found.row, found.h.indexOf('seed_saved_at') + 1).setValue(new Date());
    return { status: 'ok' };
  });
}

/* ==========================================================================
   エディタで実行する関数（湯山さん）
   ========================================================================== */

/** 初回に1回：シートを作る（湯山さんのマイドライブ。共有しない）。2回目以降は足りないシート・見出しを足すだけ */
function setupSheets() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  const id = props.getProperty(PROP_SPREADSHEET_ID);
  if (id) ss = SpreadsheetApp.openById(id);
  else {
    ss = SpreadsheetApp.create(SPREADSHEET_NAME);
    props.setProperty(PROP_SPREADSHEET_ID, ss.getId());
  }
  Object.keys(SHEETS).forEach(k => {
    let sh = ss.getSheetByName(SHEETS[k]);
    if (!sh) sh = ss.insertSheet(SHEETS[k]);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[k].length).setValues([HEADERS[k]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  const ev = ss.getSheetByName(SHEETS.event);
  if (ev.getLastRow() < 2) {
    ev.appendRow(['test', 'テスト用（本番前の確認）', '', true,
      '古いものに新しい命を吹き込みたい\n言葉にならない気持ちをデザインで届けたい\n子どもが安心して挑戦できる場をつくりたい',
      '人の小さな変化に気づく力\nバラバラな意見をまとめる力\nまず自分で試してみる行動力',
      '本番前の動作確認用。使い終わったら is_open を外す']);
  }
  // チェックボックスは「入力規則」だけ付ける（insertCheckboxes は空の行に FALSE を入れ、追記が1001行目以降になるため）
  const checkbox = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  ev.getRange(2, HEADERS.event.indexOf('is_open') + 1, ev.getMaxRows() - 1, 1).setDataValidation(checkbox);
  const run = ss.getSheetByName(SHEETS.run);
  ['consent', 'needs_review'].forEach(c => {
    run.getRange(2, HEADERS.run.indexOf(c) + 1, run.getMaxRows() - 1, 1).setDataValidation(checkbox);
  });
  const first = ss.getSheetByName('シート1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  Logger.log('シート：' + ss.getUrl());
}

/** キーとモデルの確認：架空の記録で1回呼ぶ */
function testGemini() {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('スクリプト プロパティに GEMINI_API_KEY を入れてください');
  const model = props.getProperty('GEMINI_MODEL') || DEFAULT_MODEL;
  const t0 = Date.now();
  const out = generateOne_(key, model, {
    origin: '文化祭の企画でみんなが動く瞬間が好き',
    answers: ['自分のアイデアで人が笑ってくれるとうれしいから', '中学のとき、クラスがばらばらで寂しかった',
      'みんなで同じものを目指すと、ひとりでは見られない景色が見られる', '誰も取り残されない場ができる',
      '人と人がつながるきっかけをつくりたい'],
    stuck: null, draft: ''
  });
  Logger.log('モデル：' + model + '／' + Math.round((Date.now() - t0) / 1000) + '秒');
  Logger.log(JSON.stringify(out, null, 2));
}

/** 使えるモデルの一覧（モデルが提供終了・遅いときに探す） */
function listModels() {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
    headers: { 'x-goog-api-key': key }, muteHttpExceptions: true
  });
  const list = (JSON.parse(res.getContentText()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') !== -1)
    .map(m => m.name.replace('models/', ''));
  Logger.log(list.join('\n'));
}

/* ==========================================================================
   内部
   ========================================================================== */
function findMyRow_(sh, eventId, clientId, runId) {
  if (sh.getLastRow() < 2) return null;
  const h = headers_(sh);
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, h.length).getValues();
  const cE = h.indexOf('event_id'), cC = h.indexOf('client_id'), cR = h.indexOf('run_id');
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][cR]) === runId && String(rows[i][cE]) === eventId && String(rows[i][cC]) === clientId) {
      const obj = {};
      h.forEach((k, j) => { obj[k] = rows[i][j]; });
      return { row: i + 2, h: h, obj: obj };
    }
  }
  return null;
}

/** シートの1行を、AIに渡す形にする（シートの「'」はAIに渡さない） */
function recordFromRow_(o) {
  const t = v => String(v == null ? '' : v).replace(/^'/, '');
  const answers = [1, 2, 3, 4, 5].map(n => t(o['why_' + n])).filter(Boolean);
  const stuck = o.stuck_layer === '' || o.stuck_layer == null ? null : Number(o.stuck_layer);
  return { origin: t(o.origin_text), answers: answers, stuck: stuck, draft: t(o.stuck_draft) };
}

/** 画面に返す項目だけ */
function publicResult_(o) {
  const t = v => String(v == null ? '' : v).replace(/^'/, '');
  return { keywords: t(o.keywords).split('／').filter(Boolean), comment: t(o.hypothesis) };
}

/** 1分あたりの呼び出し回数の枠を1つ取る（ロックの中で呼ぶ） */
function takeSlot_(props) {
  const limit = Math.max(1, Number(props.getProperty('GEMINI_RPM')) || 8);
  const cache = CacheService.getScriptCache();
  const key = 'rpm_' + Math.floor(Date.now() / 60000);
  const used = Number(cache.get(key) || 0);
  if (used >= limit) return false;
  cache.put(key, String(used + 1), 120);
  return true;
}

function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty(PROP_SPREADSHEET_ID);
  if (!id) throw new Error('NOT_CONFIGURED');
  return SpreadsheetApp.openById(id);
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('SHEET_MISSING:' + name);
  return sh;
}

function headers_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
}

/** イベントシートから1件探す（CacheService で30秒だけ覚えて、同時アクセスの読み込みを減らす） */
function findEvent_(eventId) {
  if (!RE_EVENT_ID.test(eventId)) return null;
  const cache = CacheService.getScriptCache();
  const key = 'ev_' + eventId;
  const hit = cache.get(key);
  if (hit) return hit === 'null' ? null : JSON.parse(hit);

  const values = sheet_(SHEETS.event).getDataRange().getValues();
  const h = values[0].map(x => String(x).trim());
  const c = name => h.indexOf(name);
  const list = v => {
    const seen = [];
    String(v || '').split(/\r?\n|／/).map(s => s.trim()).filter(Boolean).forEach(s => {
      if (seen.indexOf(s) === -1 && s.length <= LIMITS.origin) seen.push(s);
    });
    return seen.slice(0, LIMITS.presets);
  };
  let ev = null;
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (String(r[c('event_id')]).trim() === eventId) {
      ev = {
        name: String(r[c('name')] || ''), isOpen: bool_(r[c('is_open')]),
        presetsKeyword: c('presets_keyword') === -1 ? [] : list(r[c('presets_keyword')]),
        presetsStrength: c('presets_strength') === -1 ? [] : list(r[c('presets_strength')])
      };
      break;
    }
  }
  cache.put(key, ev ? JSON.stringify(ev) : 'null', 30);
  return ev;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}

function bool_(v) {
  if (v === true) return true;
  return ['TRUE', '1', 'YES', 'はい', '○', '◯'].indexOf(String(v).trim().toUpperCase()) !== -1;
}

/** 数式として解釈されないように（=,+,-,@ で始まる文字列の先頭に ' を付ける） */
function cleanCell_(v) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
