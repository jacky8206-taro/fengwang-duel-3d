/* 封王決鬥 — 確定性對戰回放與觀戰即時重播串流 */
(function (root) {
'use strict';
const KEY = 'fwduel-replays';
const MAX = 5;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let curRec = null, curAnsTs = [], curAnsP = [], lastSaved = null, modal = null, ansHook = null;

function setAnsHook(fn) { ansHook = typeof fn === 'function' ? fn : null; }

function loadAll() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(a) ? a.filter(r => r && r.v === 1 && Array.isArray(r.decks) && Array.isArray(r.ans)) : [];
  } catch (e) { return []; }
}
function saveAll(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (e) { }
}
function startRec(meta) {
  curRec = {
    v: 1,
    at: Date.now(),
    mode: meta.mode || 'ai',
    names: (meta.names || ['玩家一', '玩家二']).slice(0, 2),
    decks: [meta.decks[0].slice(), meta.decks[1].slice()],
    first: meta.first ? 1 : 0,
    lp: meta.lp ? meta.lp.slice(0, 2) : [8000, 8000],
    seed: (meta.seed >>> 0) || 1,
    looks: meta.looks || null,
    manualZone: Array.isArray(meta.manualZone) ? [!!meta.manualZone[0], !!meta.manualZone[1]] : [false, false],
    viewMe: meta.viewMe ? 1 : 0,
    ans: [],
    winner: null,
    turns: 0,
    reason: ''
  };
  curAnsTs = [];
  curAnsP = [];
  lastSaved = null;
}
function getCurHeader() {
  if (!curRec) return null;
  return {
    v: curRec.v,
    at: curRec.at,
    mode: curRec.mode,
    names: curRec.names.slice(),
    decks: [curRec.decks[0].slice(), curRec.decks[1].slice()],
    first: curRec.first,
    lp: curRec.lp.slice(),
    seed: curRec.seed,
    looks: curRec.looks,
    manualZone: curRec.manualZone ? curRec.manualZone.slice() : [false, false]
  };
}
function getCurSnapshot() {
  if (!curRec) return null;
  return {
    header: getCurHeader(),
    items: curRec.ans.map((a, i) => ({ i, p: curAnsP[i] || 0, a, ts: curAnsTs[i] || curRec.at })),
    total: curRec.ans.length
  };
}
function pushAns(p, a) {
  if (!curRec) return -1;
  const val = Array.isArray(a) ? a.slice() : a;
  const i = curRec.ans.length;
  const ts = Date.now();
  curRec.ans.push(val);
  curAnsP.push(p ? 1 : 0);
  curAnsTs.push(ts);
  if (ansHook) { try { ansHook(i, p ? 1 : 0, val, ts); } catch (e) { } }
  return i;
}
function finishRec(info) {
  if (!curRec) return null;
  curRec.winner = info.winner;
  curRec.turns = info.turns || 0;
  curRec.reason = String(info.reason || '').slice(0, 60);
  const done = curRec;
  curRec = null;
  curAnsTs = [];
  curAnsP = [];
  saveRec(done);
  return done;
}
function saveRec(rec) {
  if (!rec || rec.v !== 1 || !Array.isArray(rec.decks) || !Array.isArray(rec.ans)) return;
  lastSaved = rec;
  const list = loadAll().filter(x => x.at !== rec.at);
  list.unshift(rec);
  saveAll(list);
}
function abortRec() { curRec = null; curAnsTs = []; curAnsP = []; }

/* ---------- 即時同步串流緩衝（觀戰端與單元測試共用：延遲、序號去重、缺漏補齊） ---------- */
function createSyncStream(opt) {
  opt = opt || {};
  const delayMs = Math.max(0, opt.delayMs != null ? +opt.delayMs : 10000);
  const gapWaitMs = Math.max(200, opt.gapWaitMs != null ? +opt.gapWaitMs : 1500);
  const nowFn = typeof opt.now === 'function' ? opt.now : () => Date.now();
  const onNeedSync = typeof opt.onNeedSync === 'function' ? opt.onNeedSync : null;
  const onHeader = typeof opt.onHeader === 'function' ? opt.onHeader : null;
  const onEndReady = typeof opt.onEndReady === 'function' ? opt.onEndReady : null;

  const entries = new Map(); // i -> { i, p, a, readyAt }
  let header = null;
  let maxSeen = -1;
  let nextRead = 0;
  let ended = null;
  let endTimer = 0;
  let gapTimer = 0;
  let lastSyncReqAt = 0;
  let closed = false;
  let waiter = null; // { idx, res, timer }

  function clearWaiterTimer() {
    if (waiter && waiter.timer) { clearTimeout(waiter.timer); waiter.timer = 0; }
  }
  function scheduleGapCheck() {
    if (closed || !onNeedSync || gapTimer) return;
    if (maxSeen < nextRead || entries.has(nextRead)) return;
    gapTimer = setTimeout(() => {
      gapTimer = 0;
      if (closed || entries.has(nextRead) || maxSeen < nextRead) return;
      const now = nowFn();
      if (now - lastSyncReqAt >= 4500) {
        lastSyncReqAt = now;
        try { onNeedSync(nextRead); } catch (e) { }
      }
      if (!entries.has(nextRead) && maxSeen >= nextRead) scheduleGapCheck();
    }, gapWaitMs);
  }
  function tryWake() {
    if (!waiter || closed) return;
    const e = entries.get(waiter.idx);
    if (!e) { scheduleGapCheck(); return; }
    const wait = e.readyAt - nowFn();
    if (wait <= 0) {
      const w = waiter; waiter = null; clearWaiterTimer();
      w.res(e.a);
    } else if (!waiter.timer) {
      waiter.timer = setTimeout(() => {
        if (waiter) waiter.timer = 0;
        tryWake();
      }, Math.min(wait, 60000));
    }
  }
  function setHeader(hdr) {
    if (!hdr || !Array.isArray(hdr.decks) || hdr.decks.length !== 2) return false;
    if (header && header.seed === hdr.seed && header.at === hdr.at) return false;
    header = hdr;
    if (onHeader) { try { onHeader(hdr); } catch (e) { } }
    return true;
  }
  function putItem(i, p, a, readyAt) {
    if (closed || typeof i !== 'number' || i < 0 || !Number.isInteger(i)) return false;
    if (entries.has(i)) return false; // 序號去重
    entries.set(i, { i, p: p ? 1 : 0, a: Array.isArray(a) ? a.slice() : a, readyAt });
    if (i > maxSeen) maxSeen = i;
    if (i === nextRead && gapTimer) { clearTimeout(gapTimer); gapTimer = 0; }
    tryWake();
    if (!entries.has(nextRead) && maxSeen > nextRead) scheduleGapCheck();
    return true;
  }
  function pushLive(i, p, a) {
    return putItem(i, p, a, nowFn() + delayMs);
  }
  function pushSyncBatch(payload) {
    if (closed || !payload) return 0;
    if (payload.header) setHeader(payload.header);
    const now = nowFn();
    const hostNow = typeof payload.hostNow === 'number' ? payload.hostNow : now;
    let added = 0;
    const items = Array.isArray(payload.items) ? payload.items : [];
    for (const it of items) {
      if (!it || typeof it.i !== 'number') continue;
      // 防場外指導：距離發送已超過延遲時間的歷史操作可立刻快轉；10 秒內的新操作仍補滿剩餘延遲
      const age = typeof it.ts === 'number' ? Math.max(0, hostNow - it.ts) : delayMs;
      const rem = Math.max(0, delayMs - age);
      if (putItem(it.i, it.p, it.a, now + rem)) added++;
    }
    if (payload.ended) setEnd(payload.ended, true);
    return added;
  }
  function setEnd(info, fromSync) {
    if (closed || !info || ended) return;
    ended = info;
    if (!onEndReady) return;
    const d = fromSync ? 0 : delayMs;
    if (d <= 0) { try { onEndReady(info); } catch (e) { } }
    else {
      clearTimeout(endTimer);
      endTimer = setTimeout(() => { endTimer = 0; if (!closed) { try { onEndReady(info); } catch (e) { } } }, d);
    }
  }
  function nextAnswer(idx) {
    nextRead = idx;
    if (closed) return new Promise(() => { });
    const e = entries.get(idx);
    if (e) {
      const wait = e.readyAt - nowFn();
      if (wait <= 0) return Promise.resolve(e.a);
    }
    return new Promise(res => {
      clearWaiterTimer();
      waiter = { idx, res, timer: 0 };
      tryWake();
    });
  }
  function readyAhead(idx) {
    const now = nowFn();
    let n = 0;
    for (let k = idx; ; k++) {
      const e = entries.get(k);
      if (!e || e.readyAt > now) break;
      n++;
    }
    return n;
  }
  function destroy() {
    closed = true;
    clearWaiterTimer();
    waiter = null;
    if (gapTimer) { clearTimeout(gapTimer); gapTimer = 0; }
    if (endTimer) { clearTimeout(endTimer); endTimer = 0; }
  }
  return {
    setHeader, pushLive, pushSyncBatch, setEnd, nextAnswer, readyAhead, destroy,
    get header() { return header; },
    get size() { return entries.size; },
    get maxSeen() { return maxSeen; },
    get nextRead() { return nextRead; },
    get ended() { return ended; },
    get delayMs() { return delayMs; },
    has(i) { return entries.has(i); },
    missingBefore(limit) {
      const miss = [];
      const hi = limit != null ? limit : maxSeen;
      for (let k = 0; k <= hi; k++) if (!entries.has(k)) miss.push(k);
      return miss;
    }
  };
}

/* 可重用的確定性引擎執行器（支援一次餵入與即時分批串流） */
function runStreamDuel(FWMod, header, stream, hooks) {
  hooks = hooks || {};
  let idx = 0;
  let stopped = false;
  const io = {
    notify(v, m) { if (!stopped && hooks.notify) hooks.notify(v, m); },
    async ask(p, req) {
      if (stopped) return new Promise(() => { });
      const ans = await stream.nextAnswer(idx++);
      if (stopped) return new Promise(() => { });
      if (hooks.beforeAnswer) await hooks.beforeAnswer(idx - 1, p, req, ans);
      return ans;
    }
  };
  const duel = new FWMod.Duel(io, {
    names: header.names,
    decks: header.decks,
    first: header.first ? 1 : 0,
    lp: header.lp || [8000, 8000],
    rng: rng(header.seed),
    manualZone: Array.isArray(header.manualZone) ? header.manualZone.slice(0, 2) : [false, false]
  });
  return {
    duel,
    stop() { stopped = true; },
    promise: duel.run()
  };
}

function encodeRec(rec) {
  const json = JSON.stringify(rec);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return 'FWR1-' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeRec(txt) {
  try {
    let t = String(txt || '').trim();
    if (!t.startsWith('FWR1-')) return null;
    t = t.slice(5).replace(/-/g, '+').replace(/_/g, '/');
    while (t.length % 4) t += '=';
    const bin = atob(t);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const rec = JSON.parse(new TextDecoder().decode(bytes));
    if (!rec || rec.v !== 1 || !Array.isArray(rec.decks) || rec.decks.length !== 2 || !Array.isArray(rec.ans)) return null;
    if (!FW.validDeck(rec.decks[0]) || !FW.validDeck(rec.decks[1])) return null;
    return rec;
  } catch (e) { return null; }
}

async function copyCode(rec) {
  const code = encodeRec(rec);
  let ok = false;
  try { await navigator.clipboard.writeText(code); ok = true; } catch (e) { }
  if (!ok) {
    try { const ta = document.createElement('textarea'); ta.value = code; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e) { }
  }
  FWUI.toast(ok ? '已複製對戰回放碼（可貼給朋友觀看）' : '複製失敗，請重試', 3200);
}

function fmtTime(ms) {
  const d = new Date(ms || Date.now());
  const p = n => String(n).padStart(2, '0');
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function ensureModal() {
  if (modal) return modal;
  const ov = document.createElement('div');
  ov.id = 'replayModal';
  ov.className = 'ov';
  ov.hidden = true;
  ov.innerHTML =
    '<div class="modalin rplin">' +
      '<div class="ribbon">對戰回放（最近 ' + MAX + ' 場）</div>' +
      '<div class="rpllist" id="rplList"></div>' +
      '<div class="rplimp">' +
        '<input id="rplCodeIn" placeholder="貼上朋友分享的 FWR1-… 回放碼" autocomplete="off">' +
        '<button type="button" class="btn blue sm" id="rplImport">匯入播放</button>' +
      '</div>' +
      '<div class="mbtns"><button type="button" class="btn" id="rplClose">關閉</button></div>' +
    '</div>';
  document.body.appendChild(ov);
  modal = ov;

  ov.addEventListener('pointerdown', e => e.stopPropagation());
  ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
  ov.querySelector('#rplClose').onclick = closeModal;
  ov.querySelector('#rplImport').onclick = () => {
    const inp = ov.querySelector('#rplCodeIn');
    const rec = decodeRec(inp.value);
    if (!rec) return FWUI.toast('回放碼格式不正確，請確認有完整貼上');
    inp.value = '';
    saveRec(rec);
    closeModal();
    FWUI.whenReady(() => FWUI.startReplay(rec));
  };
  ov.querySelector('#rplList').onclick = e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const idx = +b.dataset.idx;
    const list = loadAll();
    const rec = list[idx]; if (!rec) return;
    if (b.dataset.act === 'play') {
      closeModal();
      FWUI.whenReady(() => FWUI.startReplay(rec));
    } else if (b.dataset.act === 'copy') {
      copyCode(rec);
    } else if (b.dataset.act === 'del') {
      list.splice(idx, 1); saveAll(list); renderModal();
    }
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
  });
  return ov;
}

function renderModal() {
  const ov = ensureModal();
  const list = loadAll();
  const box = ov.querySelector('#rplList');
  if (!list.length) {
    box.innerHTML = '<p class="rnote">還沒有儲存的對戰回放。打完一場電腦練習或連線對戰後，會自動保存在這裡。</p>';
    return;
  }
  box.innerHTML = list.map((r, i) => {
    const me = r.viewMe ? 1 : 0;
    const res = r.winner < 0 ? '平' : r.winner === me ? '勝' : '敗';
    const cls = r.winner < 0 ? 'me-draw' : r.winner === me ? 'me-win' : 'me-lose';
    return '<div class="rplrow ' + cls + '">' +
      '<b class="rres">' + res + '</b>' +
      '<div class="rplinfo">' +
        '<span>' + esc(r.names[me]) + ' vs ' + esc(r.names[1 - me]) + '<em>' + (r.mode === 'pvp' ? '連線' : '電腦') + '</em></span>' +
        '<small>' + r.turns + ' 回合・' + esc(r.reason || '') + '・' + fmtTime(r.at) + '</small>' +
      '</div>' +
      '<div class="rplacts">' +
        '<button type="button" class="btn xs" data-act="play" data-idx="' + i + '">播放</button>' +
        '<button type="button" class="btn blue xs" data-act="copy" data-idx="' + i + '">分享</button>' +
        '<button type="button" class="btn dark xs" data-act="del" data-idx="' + i + '">刪</button>' +
      '</div>' +
    '</div>';
  }).join('');
}

function openModal() {
  const ov = ensureModal();
  renderModal();
  ov.hidden = false;
}
function closeModal() { if (modal) modal.hidden = true; }

function wire() {
  if (typeof document === 'undefined') return;
  const ltools = document.querySelector('#lobby > .ltools');
  let btn = document.getElementById('bReplay');
  if (ltools && !btn) {
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'bReplay'; btn.className = 'btn dark sm'; btn.textContent = '回放';
    const bRank = document.getElementById('bRank');
    ltools.insertBefore(btn, bRank ? bRank.nextSibling : ltools.firstChild);
  }
  if (btn) btn.onclick = openModal;
}
if (typeof document !== 'undefined') {
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
}
const api = {
  rng, startRec, pushAns, finishRec, saveRec, abortRec,
  setAnsHook, getCurHeader, getCurSnapshot, createSyncStream, runStreamDuel,
  encodeRec, decodeRec, loadAll, openModal,
  get last() { return lastSaved; }
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.FWREPLAY = api;
})(typeof window !== 'undefined' ? window : globalThis);
