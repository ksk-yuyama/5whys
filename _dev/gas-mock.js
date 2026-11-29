/* ローカル確認用：GASのサービスを最小限まねる（デプロイしない。自己分析ゲームの _dev/gas-mock.js をもとに5 Whys用に変えたもの）
 * シートは localStorage に保存する。window.__mockData で中身を見られる。
 * ?ai=ok|ng|review|bad|error（Geminiの返事を変える）／?fail=関数名／?reset=1（シートを初期化）／?nokey=1／?rpm=0（順番待ち）／?event=closed1
 */
(function () {
  const params = new URLSearchParams(location.search);
  const AS = params.has('as') ? params.get('as') : 'yuyama@aoaoi.jp';
  const DELAY = Number(params.get('delay') || 250);
  const FAIL = params.get('fail');
  const AI = params.get('ai') || 'ok';
  const KEY = 'mock_5whys_sheets';
  if (params.get('reset')) localStorage.removeItem(KEY);

  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!data) {
    data = {
      'イベント': [['event_id', 'name', 'date', 'is_open', 'presets_keyword', 'presets_strength', 'memo'],
        ['test', 'テスト用（本番前の確認）', '', true, '古いものに新しい命を吹き込みたい\n言葉にならない気持ちをデザインで届けたい\n古いものに新しい命を吹き込みたい', '', ''],
        ['closed1', '受付停止中のイベント', '2026-12-04', false, '', '', '']],
      '記録': [['submitted_at', 'event_id', 'client_id', 'run_id', 'consent', 'origin_source', 'origin_text', 'reached_layer', 'stuck_layer', 'why_1', 'why_2', 'why_3', 'why_4', 'why_5', 'stuck_draft', 'timer_sec', 'duration_sec', 'ai_status', 'needs_review', 'review_reason', 'keywords', 'hypothesis', 'ai_at', 'ai_raw', 'seed_final', 'seed_saved_at']]
    };
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(data));
  window.__mockData = data;

  function makeSheet(name) {
    const rows = () => data[name];
    const width = () => Math.max(0, ...rows().map(r => r.length));
    const range = (r, c, n, m) => ({
      getValues: () => rows().slice(r - 1, r - 1 + (n || 1)).map(row => { const out = []; for (let i = 0; i < (m || 1); i++) out.push(row[c - 1 + i] === undefined ? '' : row[c - 1 + i]); return out; }),
      setValues: v => { v.forEach((row, i) => { const t = rows()[r - 1 + i] || (rows()[r - 1 + i] = []); row.forEach((x, j) => { t[c - 1 + j] = x; }); }); save(); return range(r, c, n, m); },
      setValue: x => { const t = rows()[r - 1] || (rows()[r - 1] = []); t[c - 1] = x; save(); },
      setFontWeight() { return this; }, insertCheckboxes() { return this; }
    });
    return {
      getName: () => name,
      getDataRange: () => range(1, 1, rows().length, width()),
      getLastRow: () => rows().length,
      getLastColumn: () => width(),
      getRange: (r, c, n, m) => range(r, c, n, m),
      appendRow: row => { rows().push(row.map(x => (x instanceof Date ? x.toISOString() : x))); save(); },
      deleteRow: i => { rows().splice(i - 1, 1); save(); },
      clear: () => { data[name] = []; save(); },
      setFrozenRows() {}, getSheetId: () => 12345
    };
  }
  const ss = {
    getSheetByName: n => (data[n] ? makeSheet(n) : null),
    insertSheet: n => { data[n] = []; save(); return makeSheet(n); },
    getUrl: () => 'https://docs.google.com/spreadsheets/d/MOCK/edit'
  };
  window.SpreadsheetApp = { openById: () => ss };
  window.Session = { getActiveUser: () => ({ getEmail: () => AS }) };
  const props = { SPREADSHEET_ID: 'MOCK', GEMINI_API_KEY: params.get('nokey') ? null : 'MOCK_KEY' };
  window.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) };
  const cache = {};
  window.CacheService = { getScriptCache: () => ({ get: k => (params.get('rpm') === '0' && k.indexOf('rpm_') === 0 ? '999' : cache[k] && cache[k].exp > Date.now() ? cache[k].v : null), put: (k, v, s) => { cache[k] = { v, exp: Date.now() + (params.get('nocache') ? 0 : s * 1000) }; } }) };
  window.LockService = { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) };
  window.Utilities = {
    formatDate: d => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`,
    sleep() {}
  };
  // Gemini の代わり：最後の答えからキーワードを作る
  window.UrlFetchApp = {
    fetch: (url, opt) => {
      const body = JSON.parse(opt.payload);
      const user = body.contents[0].parts[0].text;
      const answers = (user.match(/への答え：(.*)/g) || []).map(t => t.replace(/.*への答え：/, ''));
      const last = answers[answers.length - 1] || '';
      if (AI === 'error') return { getResponseCode: () => 429, getContentText: () => '{"error":{"message":"quota"}}' };
      let text;
      if (AI === 'bad') text = 'すみません、JSONではありません';
      else {
        const o = {
          needs_review: AI === 'review',
          review_note: AI === 'review' ? '深刻な悩みの可能性' : '',
          keywords: [last.slice(0, 10) || '言葉の種', 'つながり'],
          hypothesis_comment: AI === 'ng'
            ? 'あなたは教育学部に向いています。'
            : `いちばん深い層の「${last.slice(0, 20)}」に、大切にしている思いの手がかりがあるのかもしれません。表層の「好き」の奥に、人とのつながりを大事にする視点が見えてきます。`
        };
        text = JSON.stringify(o);
      }
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) };
    }
  };

  // google.script.run：本物と同じく、Date を含む戻り値は失敗させる
  const hasDate = v => v instanceof Date || (v && typeof v === 'object' && Object.values(v).some(hasDate));
  function runner(succ, fail) {
    return new Proxy({}, { get(_, prop) {
      if (prop === 'withSuccessHandler') return fn => runner(fn, fail);
      if (prop === 'withFailureHandler') return fn => runner(succ, fn);
      return (...args) => setTimeout(() => {
        try {
          if (FAIL === prop) throw new Error('Exception: ' + (params.get('failmsg') || 'MOCK_FAIL'));
          if (String(prop).endsWith('_')) throw new Error('private function');
          const raw = window[prop](...JSON.parse(JSON.stringify(args)));
          if (hasDate(raw)) throw new Error('戻り値に Date が含まれる（本番では受け渡せない）');
          succ && succ(raw === undefined ? undefined : JSON.parse(JSON.stringify(raw)));
        } catch (e) { fail && fail(e); }
      }, DELAY);
    } });
  }
  window.google = { script: { run: runner(null, null) } };
})();
