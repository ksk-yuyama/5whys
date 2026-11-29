/**
 * Gemini の呼び出しと、返事の点検
 * 呼び出し部分（callGemini_・parseJson_）は自己分析ゲーム（apps-script/self-analysis/facilitator/Ai.js）と同じ
 */
const DEFAULT_MODEL = 'gemini-flash-lite-latest'; // 2.5-flash は無料枠で404、3.8-flash は60秒でタイムアウト（2026-11-30）。固定したいときはスクリプト プロパティ GEMINI_MODEL
const AI_STATUS = { pending: '未処理', working: '処理中', done: '完了', review: '要確認', error: 'エラー' };
const AI_STALE_MS = 3 * 60 * 1000; // 「処理中」のまま3分たったら、途中で切れたとみなして作り直す

/** 1行分のAIの結果をシートに書く（h＝見出しの配列、row＝行番号） */
function writeAiResult_(sh, row, h, out) {
  const write = {
    ai_status: out.status, needs_review: out.needsReview, review_reason: out.reasons.join(' / '),
    keywords: out.keywords.join('／'), hypothesis: out.comment,
    ai_at: new Date(), ai_raw: String(out.raw || '').slice(0, 5000)
  };
  Object.keys(write).forEach(c => {
    const j = h.indexOf(c);
    if (j === -1) return;
    const v = write[c];
    sh.getRange(row, j + 1).setValue(typeof v === 'string' ? aiCell_(v) : v);
  });
}

function isStale_(at) {
  const t = at instanceof Date ? at.getTime() : Date.parse(String(at || ''));
  return !isFinite(t) || Date.now() - t > AI_STALE_MS;
}

/** 数式として解釈されないように */
function aiCell_(v) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ');
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/* ==========================================================================
   Gemini
   ========================================================================== */
/** rec: { origin, answers: [..最大5], stuck: null|1〜5, draft } */
function generateOne_(key, model, rec) {
  let lastRaw = '';
  let lastErr = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    let raw;
    try {
      raw = callGemini_(key, model, systemPrompt_(), userPrompt_(rec));
    } catch (e) {
      lastErr = String(e.message || e);
      if (/API_(400|401|403|404)/.test(lastErr)) break; // キー・モデルの誤りは再試行しない
      Utilities.sleep(1500);
      continue;
    }
    lastRaw = raw;
    const obj = parseJson_(raw);
    if (obj) return evaluate_(obj, raw);
    lastErr = 'JSONとして読めない';
  }
  return { status: AI_STATUS.error, needsReview: true, reasons: [lastErr || '不明なエラー'], keywords: [], comment: '', raw: lastRaw };
}

function callGemini_(key, model, system, user) {
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const level = PropertiesService.getScriptProperties().getProperty('GEMINI_THINKING') || 'low';
  const send = withThinking => {
    const generationConfig = {
      responseMimeType: 'application/json',
      temperature: 0.6,
      maxOutputTokens: 2048
    };
    // 考える量を抑えて返事を速くする（GASの通信は60秒で打ち切られる）。モデルが受け付けなければ外してやり直す
    if (withThinking && level !== 'none') generationConfig.thinkingConfig = { thinkingLevel: level };
    return UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': key },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: generationConfig
      })
    });
  };
  let res = send(true);
  if (res.getResponseCode() === 400 && /thinking/i.test(res.getContentText())) res = send(false);
  const code = res.getResponseCode();
  const body = res.getContentText();
  if (code !== 200) throw new Error('API_' + code + ': ' + body.slice(0, 300));
  const data = JSON.parse(body);
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  const text = parts.filter(p => !p.thought).map(p => p.text || '').join('');
  if (!text) throw new Error('EMPTY_RESPONSE: ' + String(((data.candidates || [])[0] || {}).finishReason || ''));
  return text;
}

function parseJson_(raw) {
  const s = String(raw || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  try {
    const o = JSON.parse(s);
    return o && typeof o === 'object' ? o : null;
  } catch (e) { return null; }
}

/** AIの返事を点検する。どれかに当たったら「要確認」にして、高校生の画面には出さない */
function evaluate_(o, raw) {
  const reasons = [];
  if (o.needs_review === true) reasons.push('AIが要確認と判断' + (o.review_note ? '（' + String(o.review_note).slice(0, 60) + '）' : ''));

  const keywords = (Array.isArray(o.keywords) ? o.keywords : [])
    .map(k => String(k || '').trim().replace(/^[#＃]/, '')).filter(Boolean).slice(0, 3);
  const comment = String(o.hypothesis_comment || '').trim();
  if (!keywords.length || !comment) reasons.push('項目が欠けている');
  if (keywords.some(k => k.length > 20)) reasons.push('キーワードが長すぎる');
  if (comment.length > 300) reasons.push('コメントが長すぎる');

  const all = keywords.join('\n') + '\n' + comment;
  if (NG_PATTERNS.some(re => re.test(all))) reasons.push('断定・保証・進路の言い回し');

  const needs = reasons.length > 0;
  return {
    status: needs ? AI_STATUS.review : AI_STATUS.done,
    needsReview: needs,
    reasons: reasons,
    keywords: keywords,
    comment: comment,
    raw: raw
  };
}
