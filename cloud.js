/* 封王決鬥 — Google 登入與雲端存檔（Supabase）
   沒登入照常用本機存檔；登入後把所有 fwduel- 開頭的設定（暱稱、牌組、主題、音效、速度…）同步到雲端，
   換電腦或手機登入同一個 Google 帳號就能拿回來。以最後修改的一方為準。 */
(function () {
'use strict';
const SB_URL = 'https://sfwohbbeczkvqqczohes.supabase.co';
const SB_KEY = 'sb_publishable_iVM23D9PRGE7Esso6_X4aQ_3SaUk-9j';
const PRE = 'fwduel-';
const META_TS = 'fwcloud-ts', META_UID = 'fwcloud-uid';   // 本機最後修改時間、上次同步的帳號（不同步）
const LS = window.localStorage;
let sb = null, user = null, pushT = 0, applying = false, googleOn = null;
const VER = (() => { try { const m = /[?&]v=([\w.-]+)/.exec(document.currentScript.src); return m ? m[1] : ''; } catch (e) { return ''; } })();

/* ---------- 線上錯誤回報：玩家遇到程式錯誤時，自動記一筆到雲端（每次開啟最多 5 筆、同樣的錯誤只記一次） ---------- */
const errSeen = new Set(); let errN = 0, errQ = [];
function errCtx() { const c = { path: location.pathname.slice(-40) }; try { const f = window.__FW; if (f) { c.mode = f.mode; const v = f.V; if (v) { c.turn = v.turn; c.phase = v.phase; c.tp = v.tp; c.me = v.me; } const pr = f.PROMPT; if (pr && pr.req) c.ask = pr.req.kind; } } catch (e) { } return c; }
function reportError(err, extra) {
  try {
    let msg = String(err && err.message || err || '').slice(0, 500); const stack = String(err && err.stack || '').slice(0, 4000);
    if (!msg || /^Script error\.?$/.test(msg) || /ResizeObserver loop|runtime\.sendMessage|Extension context/.test(msg) || /-extension:\/\//.test(stack)) return;
    const key = msg + '|' + stack.slice(0, 200); if (errSeen.has(key) || errN >= 5) return; errSeen.add(key); errN++;
    const row = { msg, stack: stack || null, ctx: Object.assign(errCtx(), extra || {}), ua: navigator.userAgent.slice(0, 300), ver: VER || null };
    if (user) row.uid = user.id;
    errQ.push(row); flushErr();
  } catch (e) { }
}
function flushErr() { if (!sb || !errQ.length) return; const rows = errQ; errQ = []; sb.from('fw_errors').insert(rows).then(r => { if (r.error) console.warn('[cloud] err report', r.error.message); }, () => { }); }
window.addEventListener('error', e => { if (e && (e.error || e.message)) reportError(e.error || e.message, e.filename ? { src: String(e.filename).split('/').pop().slice(0, 40) + ':' + e.lineno } : null); });
window.addEventListener('unhandledrejection', e => { const r = e && e.reason; if (r && r.name === 'AbortError') return; reportError(r || 'unhandledrejection', { src: 'promise' }); });

function snapshot() {
  const o = {};
  try { for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && k.indexOf(PRE) === 0) o[k] = LS.getItem(k); } } catch (e) { }
  return o;
}
function localTs() { try { return Number(LS.getItem(META_TS)) || 0; } catch (e) { return 0; } }
function setMeta(k, v) { try { Storage.prototype.setItem.call(LS, k, String(v)); } catch (e) { } }

/* 攔截本機存檔：有改動就記時間，登入中就排程上傳 */
const rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
Storage.prototype.setItem = function (k, v) {
  rawSet.call(this, k, v);
  if (this === LS && !applying && typeof k === 'string' && k.indexOf(PRE) === 0) { setMeta(META_TS, Date.now()); schedulePush(); }
};
Storage.prototype.removeItem = function (k) {
  rawDel.call(this, k);
  if (this === LS && !applying && typeof k === 'string' && k.indexOf(PRE) === 0) { setMeta(META_TS, Date.now()); schedulePush(); }
};
function schedulePush() { if (!user) return; clearTimeout(pushT); pushT = setTimeout(push, 1500); setState('儲存中…'); }
async function push() {
  if (!user || !sb) return;
  const data = snapshot(); const ts = localTs() || Date.now();
  const { error } = await sb.from('fw_players').upsert({ id: user.id, nick: (data['fwduel-nick'] || '').slice(0, 20) || null, data, updated_at: new Date(ts).toISOString() });
  setState(error ? '雲端存檔失敗，稍後再試' : '已同步到雲端');
  if (error) { console.warn('[cloud] push', error); clearTimeout(pushT); pushT = setTimeout(push, 15000); }
}
/* 登入後：比對雲端與本機，較新的一方為準 */
async function syncDown() {
  const { data: row, error } = await sb.from('fw_players').select('data,updated_at').eq('id', user.id).maybeSingle();
  if (error) { console.warn('[cloud] pull', error); setState('讀取雲端存檔失敗'); return; }
  const sameUser = (() => { try { return LS.getItem(META_UID) === user.id; } catch (e) { return false; } })();
  if (!row) { setMeta(META_UID, user.id); if (!localTs()) setMeta(META_TS, Date.now()); await push(); return; }
  const cloudTs = Date.parse(row.updated_at) || 0;
  if (!sameUser || cloudTs > localTs()) {
    const cur = snapshot(), next = row.data || {};
    const changed = JSON.stringify(Object.keys(cur).sort().map(k => [k, cur[k]])) !== JSON.stringify(Object.keys(next).sort().map(k => [k, next[k]]));
    setMeta(META_UID, user.id); setMeta(META_TS, cloudTs);
    if (changed) {
      applying = true;
      try { Object.keys(cur).forEach(k => { if (!(k in next)) rawDel.call(LS, k); }); Object.keys(next).forEach(k => { if (k.indexOf(PRE) === 0) rawSet.call(LS, k, next[k]); }); } catch (e) { }
      applying = false;
      setState('已載入雲端存檔'); location.reload(); return;
    }
    setState('已同步到雲端'); return;
  }
  setMeta(META_UID, user.id);
  if (localTs() > cloudTs) await push(); else setState('已同步到雲端');
}

/* ---------- 大廳的登入列 ---------- */
let stateTxt = '';
function setState(t) { stateTxt = t; const s = document.getElementById('acctState'); if (s) s.textContent = t; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function render() {
  const box = document.getElementById('acct'); if (!box) return;
  if (!sb) { box.innerHTML = '<span class="acct-note">雲端存檔暫時無法使用</span>'; return; }
  if (!user && googleOn === false) { box.innerHTML = '<span class="acct-note">Google 登入設定中，暫時只存在這台裝置</span>'; return; }
  if (!user) {
    box.innerHTML = '<button class="btn blue sm" id="bLogin"><i class="g-ico"></i>用 Google 登入</button><span class="acct-note">登入後牌組與設定會存到雲端</span>';
    document.getElementById('bLogin').onclick = login; return;
  }
  const m = user.user_metadata || {}; const nm = m.full_name || m.name || user.email || 'Google 帳號';
  const pic = m.avatar_url || m.picture || '';
  box.innerHTML = (pic ? '<img class="acct-pic" alt="" referrerpolicy="no-referrer" src="' + esc(pic) + '">' : '') +
    '<div class="acct-who"><b>' + esc(nm) + '</b><small id="acctState">' + esc(stateTxt || '已登入') + '</small></div>' +
    '<button class="btn dark xs" id="bLogout">登出</button>';
  document.getElementById('bLogout').onclick = logout;
}
async function login() {
  const btn = document.getElementById('bLogin'); if (btn) btn.disabled = true;
  const redirectTo = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { prompt: 'select_account' } } });
  if (error) { if (btn) btn.disabled = false; alertMsg('Google 登入失敗：' + (error.message || error)); }
}
async function logout() {
  clearTimeout(pushT); if (user) await push();
  await sb.auth.signOut(); user = null; setState(''); render();
}
function alertMsg(t) { const n = document.querySelector('.acct-note'); if (n) n.textContent = t; else console.warn(t); }

/* ---------- 對戰紀錄與排行榜（含個人分析、抄牌與隱私開關） ---------- */
const SHARE_KEY = 'fwduel-share-deck';
const MATCH_DECKS_KEY = 'fwduel-match-decks';
let hasOppDeckCol = null;
let lastLocalMatchAt = 0;
function shareDeckOn() { try { return LS.getItem(SHARE_KEY) !== '0'; } catch (e) { return true; } }
function setShareDeck(on) { try { LS.setItem(SHARE_KEY, on ? '1' : '0'); } catch (e) { } }
function isMissingOppDeckCol(err) {
  const m = String(err && (err.message || err.code) || '');
  return /opp_deck_code|PGRST204|42703|schema cache/i.test(m);
}
function loadLocalMatchDecks() {
  try {
    const a = JSON.parse(LS.getItem(MATCH_DECKS_KEY) || '[]');
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}
function saveLocalMatchDecks(list) {
  try { LS.setItem(MATCH_DECKS_KEY, JSON.stringify(list.slice(0, 120))); } catch (e) { }
}
function rememberLocalMatchDeck(e) {
  const list = loadLocalMatchDecks();
  lastLocalMatchAt = e.at;
  list.unshift(e);
  saveLocalMatchDecks(list);
}
function patchLastOppDeck(oppCode) {
  if (!oppCode || !lastLocalMatchAt) return;
  const code = String(oppCode).slice(0, 120);
  const list = loadLocalMatchDecks();
  const hit = list.find(x => x && x.at === lastLocalMatchAt);
  if (hit && !hit.oppCode) { hit.oppCode = code; saveLocalMatchDecks(list); }
}
function findLocalMatchDeck(r, localList) {
  const ts = Date.parse(r.created_at) || 0;
  let best = null, bestDiff = 180000;
  for (const e of localList) {
    if (!e || e.mode !== r.mode || e.result !== r.result || (e.turns | 0) !== (r.turns | 0)) continue;
    if ((e.oppNick || '') !== (r.opp_nick || '')) continue;
    const diff = Math.abs(ts - (e.at || 0));
    if (diff < bestDiff) { best = e; bestDiff = diff; }
  }
  return best;
}
function findReplayOppDeck(r, replays) {
  if (!replays.length || !window.FWDECK || !FWDECK.codeOf) return '';
  const ts = Date.parse(r.created_at) || 0;
  let best = null, bestDiff = 1800000; // 回放時間為開局時間，允許對局最長 30 分鐘內匹配
  for (const rec of replays) {
    if (!rec || rec.mode !== r.mode || (rec.turns | 0) !== (r.turns | 0) || !Array.isArray(rec.decks) || rec.decks.length < 2) continue;
    const me = rec.viewMe ? 1 : 0;
    const oppN = (rec.names && rec.names[1 - me]) || '';
    if (oppN !== (r.opp_nick || '')) continue;
    const diff = Math.abs(ts - (rec.at || 0));
    if (diff < bestDiff) { best = rec; bestDiff = diff; }
  }
  if (!best) return '';
  const me = best.viewMe ? 1 : 0;
  return FWDECK.codeOf(best.decks[1 - me]) || '';
}

async function recordMatch(m) {
  if (!m || m.mode === 'spectate' || m.mode === 'replay') return { ok: false, why: 'spectate' };
  const cut = (t, n) => t == null ? null : String(t).slice(0, n) || null;
  const rawMyCode = cut(m.deckCode, 120);
  const oppDeckCode = cut(m.oppDeckCode, 120);
  const mode = m.mode === 'pvp' ? 'pvp' : 'ai';
  const turns = Math.max(0, Math.min(999, m.turns | 0));
  const oppNick = cut(m.oppNick, 20);
  rememberLocalMatchDeck({ at: Date.now(), mode, result: m.result, turns, oppNick, myCode: rawMyCode, oppCode: oppDeckCode });
  if (!sb || !user) return { ok: false, why: 'login' };
  const deckCode = shareDeckOn() ? rawMyCode : null;
  const row = { uid: user.id, nick: cut(m.nick, 20) || '決鬥者', mode, result: m.result, turns, reason: cut(m.reason, 80), opp_nick: oppNick, opp_uid: /^[0-9a-f-]{36}$/i.test(m.oppUid || '') ? m.oppUid : null, deck_name: cut(m.deckName, 20), deck_code: deckCode, ver: VER || null };
  if (hasOppDeckCol !== false && oppDeckCode) row.opp_deck_code = oppDeckCode;
  let { error } = await sb.from('fw_matches').insert(row);
  if (error && row.opp_deck_code && isMissingOppDeckCol(error)) {
    hasOppDeckCol = false;
    delete row.opp_deck_code;
    ({ error } = await sb.from('fw_matches').insert(row));
  } else if (!error && row.opp_deck_code) {
    hasOppDeckCol = true;
  }
  if (error) { console.warn('[cloud] match', error.message); reportError(new Error('戰績寫入失敗：' + error.message), { where: 'match', mode: row.mode, result: row.result }); return { ok: false, why: 'error' }; }
  return { ok: true };
}
const RES = { win: '勝', lose: '敗', draw: '平' };
let rankTab = 'pvp';
function fmtDay(t) { const d = new Date(t); const p = n => String(n).padStart(2, '0'); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
async function copyStr(txt, msg) {
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) { }
  if (!ok) {
    try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e) { }
  }
  if (window.FWUI) FWUI.toast(ok ? (msg || '已複製代碼') : '複製失敗，請重試');
}
function renderShareToggle() {
  const on = shareDeckOn();
  return '<div class="rshare"><span>公開我的牌組代碼（供排行榜抄牌）</span><button type="button" class="looktog' + (on ? ' on' : '') + '" id="bShareDeck">' + (on ? '已公開' : '僅自己看') + '</button></div>';
}
async function drawRank() {
  const body = document.getElementById('rankBody'); if (!body) return;
  document.querySelectorAll('#rankTabs button').forEach(b => b.classList.toggle('on', b.dataset.k === rankTab));
  if (!sb) { body.innerHTML = '<p class="rnote">排行榜暫時無法使用，請稍後再試。</p>'; return; }
  if (!user) { body.innerHTML = '<p class="rnote">用 Google 登入後，就能看到排行榜、個人戰績分析與公開牌組。</p>'; return; }
  body.innerHTML = '<p class="rnote">讀取中…</p>'; const tab = rankTab;
  if (tab === 'me') {
    const baseCols = 'created_at,mode,result,turns,opp_nick,deck_name,deck_code,reason';
    const fullCols = baseCols + ',opp_deck_code';
    let { data, error } = await sb.from('fw_matches').select(hasOppDeckCol === false ? baseCols : fullCols).eq('uid', user.id).order('created_at', { ascending: false }).limit(80);
    if (error && hasOppDeckCol !== false && isMissingOppDeckCol(error)) {
      hasOppDeckCol = false;
      ({ data, error } = await sb.from('fw_matches').select(baseCols).eq('uid', user.id).order('created_at', { ascending: false }).limit(80));
    } else if (!error && hasOppDeckCol !== false) {
      hasOppDeckCol = true;
    }
    if (tab !== rankTab) return;
    if (error) { body.innerHTML = '<p class="rnote">讀取失敗，請稍後再試。</p>'; return; }
    if (!data.length) { body.innerHTML = renderShareToggle() + '<p class="rnote">還沒有紀錄。打完一場「電腦練習」或連線對戰，就會出現在這裡。</p>'; wireRankBody(); return; }
    const localDecks = loadLocalMatchDecks();
    const replays = (window.FWREPLAY && FWREPLAY.loadAll) ? FWREPLAY.loadAll() : [];
    const enriched = data.map(r => {
      const loc = findLocalMatchDeck(r, localDecks);
      const myCode = r.deck_code || (loc && loc.myCode) || '';
      const oppCode = r.opp_deck_code || (loc && loc.oppCode) || findReplayOppDeck(r, replays) || '';
      return Object.assign({}, r, { _myCode: myCode, _oppCode: oppCode });
    });
    const w = enriched.filter(r => r.result === 'win').length;
    const l = enriched.filter(r => r.result === 'lose').length;
    const rate = Math.round(w / enriched.length * 100);
    const pvpRows = enriched.filter(r => r.mode === 'pvp');
    const pvpW = pvpRows.filter(r => r.result === 'win').length;
    // 依牌組彙整勝率
    const byDeck = new Map();
    enriched.forEach(r => {
      const k = r.deck_name || '未命名牌組';
      const g = byDeck.get(k) || { name: k, w: 0, l: 0, n: 0, code: '' };
      g.n++; if (r.result === 'win') g.w++; else if (r.result === 'lose') g.l++;
      if (!g.code && r._myCode) g.code = r._myCode;
      byDeck.set(k, g);
    });
    const deckStats = [...byDeck.values()].sort((a, b) => b.n - a.n).slice(0, 6);
    // 依對手彙整交手紀錄
    const byOpp = new Map();
    enriched.forEach(r => {
      const k = r.opp_nick || '對手';
      const g = byOpp.get(k) || { name: k, w: 0, l: 0, n: 0 };
      g.n++; if (r.result === 'win') g.w++; else if (r.result === 'lose') g.l++;
      byOpp.set(k, g);
    });
    const oppStats = [...byOpp.values()].sort((a, b) => b.n - a.n).slice(0, 6);
    body.innerHTML = renderShareToggle() +
      '<p class="rsum">最近 ' + enriched.length + ' 場：' + w + ' 勝 ' + l + ' 敗（勝率 ' + rate + '%）' +
        (pvpRows.length ? '｜玩家對戰 ' + pvpW + ' 勝 ' + (pvpRows.length - pvpW) + ' 負' : '') + '</p>' +
      '<div class="ranal">' +
        '<div class="rcard"><h4>牌組勝率統計</h4>' + deckStats.map(d =>
          '<div class="rstatrow"><b>' + esc(d.name) + '</b><span>' + d.w + '勝' + d.l + '敗（' + Math.round(d.w / d.n * 100) + '%）</span>' +
          (d.code ? '<button type="button" class="btn dark xs" data-pv-code="' + esc(d.code) + '" data-pv-title="我方牌組預覽" data-pv-sub="' + esc(d.name + '・' + d.w + '勝' + d.l + '敗') + '" data-pv-name="' + esc(d.name) + '" data-pv-msg="已複製我方牌組代碼">檢視</button>' : '') + '</div>'
        ).join('') + '</div>' +
        '<div class="rcard"><h4>常交手對手</h4>' + oppStats.map(o =>
          '<div class="rstatrow"><b>對 ' + esc(o.name) + '</b><span>' + o.w + '勝' + o.l + '敗（' + Math.round(o.w / o.n * 100) + '%）</span></div>'
        ).join('') + '</div>' +
      '</div>' +
      '<div class="rlist">' + enriched.slice(0, 30).map(r => {
        const oppLbl = r.mode === 'ai' ? '電腦牌組' : '對手牌組';
        const oppNick = r.opp_nick || (r.mode === 'ai' ? '電腦' : '對手');
        const modeTxt = r.mode === 'pvp' ? '玩家對戰' : '電腦練習';
        const mySub = (r.deck_name || '我方牌組') + '・對 ' + oppNick + '（' + modeTxt + '・' + r.turns + ' 回合）';
        const oppSub = oppNick + ' 使用的牌組（' + modeTxt + '・' + r.turns + ' 回合）';
        const oppDefName = (oppNick + '牌組').slice(0, 12);
        const myDefName = (r.deck_name || '我的歷史牌組').slice(0, 12);
        const acts = (r._myCode || r._oppCode)
          ? '<div class="rmatchacts">' +
              (r._myCode ? '<button type="button" class="btn dark xs" data-pv-code="' + esc(r._myCode) + '" data-pv-title="我方牌組預覽" data-pv-sub="' + esc(mySub) + '" data-pv-name="' + esc(myDefName) + '" data-pv-msg="已複製我方牌組代碼" title="檢視、匯入或複製我方當初使用的牌組">我方牌組</button>' : '') +
              (r._oppCode ? '<button type="button" class="btn blue xs" data-pv-code="' + esc(r._oppCode) + '" data-pv-title="' + oppLbl + '預覽" data-pv-sub="' + esc(oppSub) + '" data-pv-name="' + esc(oppDefName) + '" data-pv-msg="已複製' + oppLbl + '代碼" title="檢視、匯入或複製' + oppLbl + '">' + oppLbl + '</button>' : '') +
            '</div>'
          : '';
        return '<div class="rrow rmatchrow me-' + r.result + '"><b class="rres">' + RES[r.result] + '</b><div class="rmain"><span>對 ' + esc(r.opp_nick || '對手') + '<em>' + modeTxt + '</em></span><small>' + esc(r.deck_name || '') + '・' + r.turns + ' 回合・' + esc(r.reason || '') + '</small></div>' +
          acts +
          '<time>' + fmtDay(r.created_at) + '</time></div>';
      }).join('') + '</div>';
    wireRankBody();
    return;
  }
  if (tab === 'decks') {
    const { data, error } = await sb.from('fw_matches').select('nick,mode,result,deck_name,deck_code,created_at').eq('result', 'win').not('deck_code', 'is', null).order('created_at', { ascending: false }).limit(80);
    if (tab !== rankTab) return;
    if (error) { body.innerHTML = renderShareToggle() + '<p class="rnote">目前無法讀取公開牌組，請稍後再試。</p>'; wireRankBody(); return; }
    const uniq = new Map();
    (data || []).forEach(r => {
      if (!r.deck_code || (window.FWDECK && FWDECK.parseCode && !FWDECK.parseCode(r.deck_code))) return;
      const g = uniq.get(r.deck_code) || { code: r.deck_code, name: r.deck_name || '決鬥者牌組', nick: r.nick || '決鬥者', wins: 0, mode: r.mode, at: r.created_at };
      g.wins++;
      uniq.set(r.deck_code, g);
    });
    const list = [...uniq.values()].sort((a, b) => b.wins - a.wins).slice(0, 20);
    if (!list.length) {
      body.innerHTML = renderShareToggle() + '<p class="rnote">目前還沒有可抄牌的公開勝場牌組。贏一場對戰並開啟「公開我的牌組代碼」就會出現在這裡！</p>';
      wireRankBody(); return;
    }
    body.innerHTML = renderShareToggle() + '<div class="rlist">' + list.map(d =>
      '<div class="rrow rdeckrow"><b class="rno">' + d.wins + '勝</b><div class="rmain"><span>' + esc(d.name) + '<em>' + (d.mode === 'pvp' ? 'PVP' : '電腦') + '</em></span><small>決鬥者：' + esc(d.nick) + '・' + fmtDay(d.at) + '</small></div>' +
      '<div class="rdeckacts"><button type="button" class="btn blue xs" data-pv-code="' + esc(d.code) + '" data-pv-title="公開牌組預覽" data-pv-sub="' + esc(d.name + '・決鬥者：' + d.nick + '（' + d.wins + '勝）') + '" data-pv-name="' + esc(d.name) + '">檢視牌組</button><button type="button" class="btn teal xs" data-imp-code="' + esc(d.code) + '" data-imp-name="' + esc(d.name) + '">抄牌匯入</button></div></div>'
    ).join('') + '</div>';
    wireRankBody();
    return;
  }
  const { data, error } = await sb.from('fw_leaderboard').select('uid,nick,wins,losses,draws,games,last_at').eq('mode', tab);
  if (tab !== rankTab) return;
  if (error) { body.innerHTML = '<p class="rnote">讀取失敗，請稍後再試。</p>'; return; }
  if (!data.length) { body.innerHTML = '<p class="rnote">' + (tab === 'pvp' ? '還沒有人打過連線對戰。開房間找朋友打一場，搶下第一名！' : '還沒有紀錄。打一場「電腦練習」就會上榜。') + '</p>'; return; }
  data.sort((a, b) => b.wins - a.wins || (b.wins / b.games) - (a.wins / a.games) || a.games - b.games);
  body.innerHTML = '<div class="rlist"><div class="rrow rhead"><b class="rno">名次</b><div class="rmain">決鬥者</div><span class="rnum">勝</span><span class="rnum">敗</span><span class="rnum rw">勝率</span></div>' + data.map((r, i) =>
    '<div class="rrow' + (r.uid === user.id ? ' mine' : '') + (i < 3 ? ' top' + (i + 1) : '') + '"><b class="rno">' + (i + 1) + '</b><div class="rmain"><span>' + esc(r.nick) + (r.uid === user.id ? '<em>你</em>' : '') + '</span></div><span class="rnum">' + r.wins + '</span><span class="rnum">' + r.losses + '</span><span class="rnum rw">' + Math.round(r.wins / r.games * 100) + '%</span></div>').join('') + '</div><p class="rfoot">依勝場排序，勝場相同比勝率。玩家對戰中途離開算輸、留下的一方算贏。</p>';
}
function wireRankBody() {
  const body = document.getElementById('rankBody'); if (!body) return;
  const sh = body.querySelector('#bShareDeck');
  if (sh) sh.onclick = () => { setShareDeck(!shareDeckOn()); drawRank(); };
  body.querySelectorAll('[data-copy-code]').forEach(b => { b.onclick = () => copyStr(b.dataset.copyCode, b.dataset.copyMsg || '已複製牌組代碼'); });
  body.querySelectorAll('[data-pv-code]').forEach(b => {
    b.onclick = () => {
      if (window.FWDECK && FWDECK.previewCode) {
        FWDECK.previewCode(b.dataset.pvCode, {
          title: b.dataset.pvTitle || '牌組內容預覽',
          subtitle: b.dataset.pvSub || '',
          defaultName: b.dataset.pvName || '匯入的牌組',
          copyMsg: b.dataset.pvMsg || '已複製牌組代碼',
          onImported: () => { const r = document.getElementById('rank'); if (r) r.hidden = true; }
        });
      } else {
        copyStr(b.dataset.pvCode, b.dataset.pvMsg || '已複製牌組代碼');
      }
    };
  });
  body.querySelectorAll('[data-imp-code]').forEach(b => {
    b.onclick = async () => {
      if (!window.FWDECK || !FWDECK.importFromCode) return copyStr(b.dataset.impCode, '已複製牌組代碼');
      const ok = await FWDECK.importFromCode(b.dataset.impCode, b.dataset.impName);
      if (ok !== false) { const r = document.getElementById('rank'); if (r) r.hidden = true; }
    };
  });
}
function openRank(tab) { const o = document.getElementById('rank'); if (!o) return; if (tab) rankTab = tab; o.hidden = false; drawRank(); }
function wireRank() {
  const b = document.getElementById('bRank'); if (b) b.onclick = () => openRank();
  const c = document.getElementById('rankClose'); if (c) c.onclick = () => { document.getElementById('rank').hidden = true; };
  document.querySelectorAll('#rankTabs button').forEach(t => { t.onclick = () => { rankTab = t.dataset.k; drawRank(); }; });
}

/* ---------- 公開房間大廳／快速配對／觀戰頻道（Supabase fw_rooms + Realtime Broadcast） ---------- */
const SPEC_MAX = 8;
const SPEC_BATCH = 200;
const SPEC_REQ_COOLDOWN = 5000;
const SPEC_MAX_RETRIES = 3;
let pubCode = '', pubBeat = 0, pubModal = null, hasSpecCols = null;
let pubState = { spectate: false, playing: false, viewers: 0 };

function isMissingSpecCol(err) {
  const m = String(err && (err.message || err.code) || '');
  return /\b(spectate|playing|viewers)\b|PGRST204|42703|column .* does not exist/i.test(m);
}
function isMissingTable(err) {
  const m = String(err && (err.message || err.code) || '');
  if (isMissingSpecCol(err)) return false;
  return /fw_rooms|42P01|PGRST205|schema cache/i.test(m);
}
async function publishRoom(code, hostNick, theme, opt) {
  if (!sb || !code) return { ok: false, missing: false };
  pubCode = code;
  pubState = {
    spectate: !!(opt && opt.spectate),
    playing: !!(opt && opt.playing),
    viewers: Math.max(0, (opt && opt.viewers) | 0)
  };
  const baseRow = { code, host_nick: String(hostNick || '決鬥者').slice(0, 20), host_uid: user ? user.id : null, theme: ('3d:' + String(theme || 'classic')).slice(0, 20), updated_at: new Date().toISOString() };
  const row = hasSpecCols === false ? baseRow : Object.assign({}, baseRow, pubState);
  let { error } = await sb.from('fw_rooms').upsert(row, { onConflict: 'code' });
  if (error && hasSpecCols !== false && isMissingSpecCol(error)) {
    hasSpecCols = false;
    ({ error } = await sb.from('fw_rooms').upsert(baseRow, { onConflict: 'code' }));
  } else if (!error && hasSpecCols !== false) {
    hasSpecCols = true;
  }
  if (error) {
    pubCode = '';
    return { ok: false, missing: isMissingTable(error), msg: error.message };
  }
  clearInterval(pubBeat);
  pubBeat = setInterval(() => {
    if (!pubCode || !sb) return;
    const upd = hasSpecCols === false ? { updated_at: new Date().toISOString() } : Object.assign({ updated_at: new Date().toISOString() }, pubState);
    sb.from('fw_rooms').update(upd).eq('code', pubCode).then(() => { }, () => { });
  }, 20000);
  return { ok: true, specSupported: hasSpecCols !== false };
}
async function updateRoomState(code, patch) {
  if (!code || code !== pubCode) return { ok: false };
  if (patch && patch.spectate != null) pubState.spectate = !!patch.spectate;
  if (patch && patch.playing != null) pubState.playing = !!patch.playing;
  if (patch && patch.viewers != null) pubState.viewers = Math.max(0, patch.viewers | 0);
  if (!sb || hasSpecCols === false) return { ok: false, degraded: true };
  const upd = Object.assign({ updated_at: new Date().toISOString() }, pubState);
  const { error } = await sb.from('fw_rooms').update(upd).eq('code', code);
  if (error && isMissingSpecCol(error)) { hasSpecCols = false; return { ok: false, degraded: true }; }
  if (!error) hasSpecCols = true;
  return { ok: !error };
}
async function unpublishRoom(code) {
  const c = code || pubCode;
  clearInterval(pubBeat); pubBeat = 0;
  if (c === pubCode) { pubCode = ''; pubState = { spectate: false, playing: false, viewers: 0 }; }
  if (!sb || !c) return;
  try { await sb.from('fw_rooms').delete().eq('code', c); } catch (e) { }
}
async function listPublicRooms() {
  if (!sb) return { ok: false, rows: [], missing: false, specSupported: false };
  const since = new Date(Date.now() - 90000).toISOString();
  const baseCols = 'code,host_nick,theme,updated_at';
  const fullCols = baseCols + ',spectate,playing,viewers';
  let { data, error } = await sb.from('fw_rooms').select(hasSpecCols === false ? baseCols : fullCols).gte('updated_at', since).order('updated_at', { ascending: false }).limit(24);
  if (error && hasSpecCols !== false && isMissingSpecCol(error)) {
    hasSpecCols = false;
    ({ data, error } = await sb.from('fw_rooms').select(baseCols).gte('updated_at', since).order('updated_at', { ascending: false }).limit(24));
  } else if (!error && hasSpecCols !== false) {
    hasSpecCols = true;
  }
  if (error) return { ok: false, rows: [], missing: isMissingTable(error), msg: error.message, specSupported: hasSpecCols !== false };
  // 3D 版只列出 3D 版的房間（theme 欄位以「3d:」開頭）
  const rows = (data || []).filter(rm => typeof rm.theme === 'string' && rm.theme.indexOf('3d:') === 0 && !(rm.playing && !rm.spectate)).map(rm => Object.assign({}, rm, { theme: rm.theme.slice(3) }));
  return { ok: true, rows, specSupported: hasSpecCols !== false };
}

/* ---------- 觀戰廣播頻道（Supabase Realtime Broadcast + Presence） ---------- */
function countSpecPresence(state) {
  const specs = [];
  if (!state || typeof state !== 'object') return specs;
  for (const key in state) {
    const metas = Array.isArray(state[key]) ? state[key] : [];
    const hit = metas.find(m => m && m.role === 'spec');
    if (hit) specs.push({ key, joinedAt: Number(hit.joinedAt) || 0 });
  }
  specs.sort((a, b) => a.joinedAt - b.joinedAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return specs;
}

function createSpectateHost(code, handlers) {
  if (!sb || !code) return null;
  handlers = handlers || {};
  const chName = 'fw3dspec:' + String(code).toUpperCase();
  const ch = sb.channel(chName, {
    config: { broadcast: { self: false, ack: false }, presence: { key: 'host-' + code } }
  });
  let closed = false;
  let viewers = 0;
  let specList = [];
  const lastReqAt = new Map();

  function bcast(event, payload) {
    if (closed) return;
    try { ch.send({ type: 'broadcast', event, payload }); } catch (e) { }
  }
  ch.on('presence', { event: 'sync' }, () => {
    if (closed) return;
    specList = countSpecPresence(ch.presenceState());
    viewers = Math.min(SPEC_MAX, specList.length);
    if (handlers.onViewers) { try { handlers.onViewers(viewers); } catch (e) { } }
    if (pubCode === code) updateRoomState(code, { viewers });
  });
  // 房主端只處理 sync_req（且對同一觀戰者 5 秒節流），絕不接收任何會改變對局的訊息
  ch.on('broadcast', { event: 'sync_req' }, ({ payload }) => {
    if (closed || !payload || typeof payload.sid !== 'string') return;
    const sid = payload.sid.slice(0, 40);
    const now = Date.now();
    const prev = lastReqAt.get(sid) || 0;
    if (now - prev < SPEC_REQ_COOLDOWN) return;
    lastReqAt.set(sid, now);
    if (lastReqAt.size > 64) {
      for (const [k, t] of lastReqAt) if (now - t > 60000) lastReqAt.delete(k);
    }
    const allowed = specList.slice(0, SPEC_MAX).some(x => x.key === sid) || specList.length < SPEC_MAX;
    if (!allowed) {
      bcast('sync', { to: sid, full: true, max: SPEC_MAX });
      return;
    }
    const snap = handlers.getSnapshot ? handlers.getSnapshot() : null;
    if (!snap || !snap.header) return;
    const from = Math.max(0, payload.from | 0);
    const allItems = Array.isArray(snap.items) ? snap.items.filter(x => x && x.i >= from) : [];
    const totalBatches = Math.max(1, Math.ceil(allItems.length / SPEC_BATCH));
    const hostNow = Date.now();
    for (let b = 0; b < totalBatches; b++) {
      const slice = allItems.slice(b * SPEC_BATCH, (b + 1) * SPEC_BATCH);
      bcast('sync', {
        to: sid,
        batchIdx: b,
        batchCnt: totalBatches,
        total: snap.total || 0,
        hostNow,
        header: b === 0 ? snap.header : null,
        items: slice,
        ended: b === totalBatches - 1 ? (snap.ended || null) : null
      });
    }
  });
  ch.subscribe(status => {
    if (status === 'SUBSCRIBED' && !closed) {
      try { ch.track({ role: 'host', at: Date.now() }); } catch (e) { }
    }
  });
  return {
    sendStart(header) { bcast('start', { header, hostNow: Date.now() }); },
    sendAns(i, p, a) { bcast('ans', { i, p, a }); },
    sendEnd(info) { bcast('end', { winner: info.winner, turns: info.turns || 0, reason: String(info.reason || '').slice(0, 80) }); },
    get viewers() { return viewers; },
    close() {
      if (closed) return;
      closed = true;
      try { sb.removeChannel(ch); } catch (e) { }
    }
  };
}

function joinSpectate(code, handlers) {
  if (!sb || !code) return null;
  handlers = handlers || {};
  const room = String(code).toUpperCase();
  const sid = 's' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const joinedAt = Date.now();
  let ch = null;
  let closed = false;
  let retries = 0;
  let retryT = 0;
  let lastSyncReqAt = 0;
  let subscribed = false;

  function sendSyncReq(fromIdx) {
    if (closed || !ch || !subscribed) return;
    const now = Date.now();
    if (now - lastSyncReqAt < 4500) return;
    lastSyncReqAt = now;
    try { ch.send({ type: 'broadcast', event: 'sync_req', payload: { sid, from: Math.max(0, fromIdx | 0) } }); } catch (e) { }
  }
  function scheduleRetry() {
    if (closed) return;
    if (ch) { try { sb.removeChannel(ch); } catch (e) { } ch = null; }
    subscribed = false;
    if (retries >= SPEC_MAX_RETRIES) {
      closed = true;
      if (handlers.onDisconnected) { try { handlers.onDisconnected(); } catch (e) { } }
      return;
    }
    retries++;
    if (handlers.onReconnecting) { try { handlers.onReconnecting(retries, SPEC_MAX_RETRIES); } catch (e) { } }
    clearTimeout(retryT);
    retryT = setTimeout(() => { if (!closed) connect(); }, retries * 1500);
  }
  function connect() {
    if (closed) return;
    ch = sb.channel('fw3dspec:' + room, {
      config: { broadcast: { self: false, ack: false }, presence: { key: sid } }
    });
    ch.on('presence', { event: 'sync' }, () => {
      if (closed || !ch) return;
      const specs = countSpecPresence(ch.presenceState());
      const myPos = specs.findIndex(x => x.key === sid);
      if (myPos >= SPEC_MAX) {
        closed = true;
        try { sb.removeChannel(ch); } catch (e) { }
        ch = null;
        if (handlers.onFull) { try { handlers.onFull(SPEC_MAX); } catch (e) { } }
        return;
      }
      if (handlers.onViewers) { try { handlers.onViewers(Math.min(SPEC_MAX, specs.length)); } catch (e) { } }
    });
    ch.on('broadcast', { event: 'start' }, ({ payload }) => {
      if (!closed && payload && handlers.onStart) handlers.onStart(payload);
    });
    ch.on('broadcast', { event: 'ans' }, ({ payload }) => {
      if (!closed && payload && handlers.onAns) handlers.onAns(payload);
    });
    ch.on('broadcast', { event: 'end' }, ({ payload }) => {
      if (!closed && payload && handlers.onEnd) handlers.onEnd(payload);
    });
    ch.on('broadcast', { event: 'sync' }, ({ payload }) => {
      if (closed || !payload) return;
      if (payload.to && payload.to !== sid) return;
      if (payload.full) {
        closed = true;
        try { sb.removeChannel(ch); } catch (e) { }
        ch = null;
        if (handlers.onFull) { try { handlers.onFull(payload.max || SPEC_MAX); } catch (e) { } }
        return;
      }
      if (handlers.onSync) handlers.onSync(payload);
    });
    ch.subscribe(status => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        subscribed = true;
        retries = 0;
        lastSyncReqAt = 0;
        try { ch.track({ role: 'spec', joinedAt }); } catch (e) { }
        if (handlers.onConnected) { try { handlers.onConnected(); } catch (e) { } }
        const from = handlers.getNextIdx ? handlers.getNextIdx() : 0;
        setTimeout(() => sendSyncReq(from), 180);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        scheduleRetry();
      }
    });
  }
  connect();
  return {
    requestSync(fromIdx) { sendSyncReq(fromIdx); },
    close() {
      if (closed) return;
      closed = true;
      subscribed = false;
      clearTimeout(retryT);
      if (ch) { try { sb.removeChannel(ch); } catch (e) { } ch = null; }
    }
  };
}

function ensurePubModal() {
  if (pubModal) return pubModal;
  const ov = document.createElement('div');
  ov.id = 'pubModal'; ov.className = 'ov'; ov.hidden = true;
  ov.innerHTML =
    '<div class="modalin pubin">' +
      '<div class="ribbon">公開對戰大廳</div>' +
      '<div class="pubtop">' +
        '<button type="button" class="btn sm" id="pubQuick">⚡ 快速配對</button>' +
        '<button type="button" class="btn blue sm" id="pubRefresh">重新整理</button>' +
      '</div>' +
      '<div class="publist" id="pubList"><p class="rnote">讀取公開房間中…</p></div>' +
      '<div class="mbtns"><button type="button" class="btn dark" id="pubClose">關閉</button></div>' +
    '</div>';
  document.body.appendChild(ov);
  pubModal = ov;
  ov.addEventListener('pointerdown', e => e.stopPropagation());
  ov.addEventListener('click', e => { if (e.target === ov) ov.hidden = true; });
  ov.querySelector('#pubClose').onclick = () => { ov.hidden = true; };
  ov.querySelector('#pubRefresh').onclick = refreshPubList;
  ov.querySelector('#pubQuick').onclick = async () => {
    const r = await listPublicRooms();
    const waiting = r.ok ? r.rows.filter(rm => !rm.playing) : [];
    if (waiting.length) {
      ov.hidden = true;
      if (window.FWUI && FWUI.joinRoom) FWUI.joinRoom(waiting[0].code);
      return;
    }
    ov.hidden = true;
    if (window.FWUI && FWUI.hostRoom) FWUI.hostRoom({ autoPublic: true });
  };
  ov.querySelector('#pubList').onclick = e => {
    const sbBtn = e.target.closest('[data-spec-room]');
    if (sbBtn) {
      ov.hidden = true;
      if (window.FWUI && FWUI.spectateRoom) FWUI.spectateRoom(sbBtn.dataset.specRoom);
      return;
    }
    const b = e.target.closest('[data-join-room]'); if (!b) return;
    ov.hidden = true;
    if (window.FWUI && FWUI.joinRoom) FWUI.joinRoom(b.dataset.joinRoom);
  };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pubModal && !pubModal.hidden) pubModal.hidden = true; });
  return ov;
}
async function refreshPubList() {
  const ov = ensurePubModal();
  const box = ov.querySelector('#pubList');
  box.innerHTML = '<p class="rnote">讀取公開房間中…</p>';
  const r = await listPublicRooms();
  if (!r.ok) {
    box.innerHTML = '<p class="rnote">' + (r.missing
      ? '公開大廳資料表（fw_rooms）尚未於 Supabase 啟用。目前仍可直接使用「建立房間」＋「複製邀請連結」與朋友對戰。'
      : '無法連線到公開大廳，請稍後再試。') + '</p>';
    return;
  }
  if (!r.rows.length) {
    box.innerHTML = '<p class="rnote">目前沒有等待中或可觀戰的公開房間。點上方「⚡ 快速配對」可直接建立公開房間等待對手！</p>';
    return;
  }
  const themeName = t => {
    const f = window.FWTHEME && FWTHEME.list && FWTHEME.list.find(x => x[0] === t);
    return f ? f[1] : '經典遺跡';
  };
  box.innerHTML = r.rows.map(rm => {
    const sec = Math.max(1, Math.round((Date.now() - Date.parse(rm.updated_at)) / 1000));
    if (rm.playing && rm.spectate) {
      const vn = Math.max(0, rm.viewers | 0);
      const full = vn >= SPEC_MAX;
      return '<div class="rrow pubrow pubspec">' +
        '<b class="pubcode">' + esc(rm.code) + '</b>' +
        '<div class="rmain"><span>' + esc(rm.host_nick) + '<em>對戰中</em></span><small>' + esc(themeName(rm.theme)) + '・👁 ' + vn + '/' + SPEC_MAX + ' 人觀戰</small></div>' +
        '<button type="button" class="btn pur xs" data-spec-room="' + esc(rm.code) + '"' + (full ? ' title="觀戰人數已滿"' : '') + '>👁 ' + (full ? '已滿' : '觀戰') + '</button>' +
      '</div>';
    }
    const specBadge = rm.spectate ? '<em class="pub-spec-tag">可觀戰</em>' : '';
    return '<div class="rrow pubrow">' +
      '<b class="pubcode">' + esc(rm.code) + '</b>' +
      '<div class="rmain"><span>' + esc(rm.host_nick) + '<em>' + esc(themeName(rm.theme)) + '</em>' + specBadge + '</span><small>' + sec + ' 秒前活躍</small></div>' +
      '<button type="button" class="btn xs" data-join-room="' + esc(rm.code) + '">加入對戰</button>' +
    '</div>';
  }).join('');
}
function openPublicLobby() {
  const ov = ensurePubModal();
  ov.hidden = false;
  refreshPubList();
}

function start() {
  wireRank();
  if (!window.supabase || !window.supabase.createClient) { render(); return; }
  sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'fwcloud-auth' } });
  flushErr();
  fetch(SB_URL + '/auth/v1/settings', { headers: { apikey: SB_KEY } }).then(r => r.json()).then(j => { googleOn = !!(j && j.external && j.external.google); render(); }, () => { googleOn = null; });
  let first = true;
  sb.auth.onAuthStateChange((ev, session) => {
    const u = session ? session.user : null; const was = user && user.id;
    user = u; render();
    if (u && (first || u.id !== was)) { setState('同步中…'); setTimeout(() => { syncDown().then(render, e => { console.warn(e); setState('讀取雲端存檔失敗'); }); }, 0); }
    first = false;
    if (ev === 'SIGNED_IN' && /[?&]code=/.test(location.search)) history.replaceState(null, '', location.pathname);
  });
  window.addEventListener('pagehide', () => { if (user && pushT) { clearTimeout(pushT); push(); } if (pubCode) unpublishRoom(pubCode); });
}
window.FWCloud = {
  get user() { return user; },
  get specSupported() { return hasSpecCols !== false; },
  SPEC_MAX,
  push: () => push(), recordMatch, patchLastOppDeck, reportError, openRank,
  publishRoom, updateRoomState, unpublishRoom, listPublicRooms, openPublicLobby,
  createSpectateHost, joinSpectate,
  ver: VER
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
