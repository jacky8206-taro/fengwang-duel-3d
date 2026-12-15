/* 封王決鬥 — 介面、特效、電腦練習、房間連線 */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const D = FW.D, TXT = FWTXT.TXT, ICON = FWTXT.ICON;
const IS_TOK = i => (i >= 41 && i <= 44) || i === 105;
const CV = '?v=1211dec1';
const IMG = i => i === 105 ? 'tok5.webp' : IS_TOK(i) ? 'tok' + (i - 40) + '.webp' : 'c' + String(i).padStart(2, '0') + '.webp' + CV;
const BG = i => 'url(' + IMG(i) + ')';
/* 3D 盤面（board3d.js）：開著的時候，場上與手牌改由 Three.js 畫，DOM 版只留著做點擊與位置對照 */
const D3 = () => !!(window.B3D && B3D.ready && B3D.on && document.body.classList.contains('b3d'));
let oppLook = null, oppRoomLook = null, oppLookSeq = 0;
function myLook() {
  return {
    theme: window.FWTHEME ? FWTHEME.get() : 'classic',
    sleeve: window.FWSLEEVE ? FWSLEEVE.get() : 'default'
  };
}
function sanitizeLook(raw) {
  const t = raw && typeof raw.theme === 'string' && window.FWTHEME ? FWTHEME.valid(raw.theme) : 'classic';
  const s = raw && typeof raw.sleeve === 'string' && window.FWSLEEVE ? FWSLEEVE.valid(raw.sleeve) : 'default';
  return { theme: t, sleeve: s };
}
function showOppLookOn() { return !window.FWTHEME || FWTHEME.showOpp(); }
function activeOppLook() { return (oppLook && showOppLookOn()) ? oppLook : null; }
function BACK(side) {
  if (side === 1) {
    if (!showOppLookOn()) return (window.FWSLEEVE && FWSLEEVE.url()) || 'url(c00.webp)';
    const slv = oppLook && oppLook.sleeve;
    if (!slv) return 'url(c00.webp)';
    return (window.FWSLEEVE && FWSLEEVE.url(slv)) || 'url(c00.webp)';
  }
  return (window.FWSLEEVE && FWSLEEVE.url()) || 'url(c00.webp)';
}
function clearOppVisuals() {
  const opp = document.querySelector('.half.opp');
  if (opp) [...opp.classList].forEach(c => { if (c.startsWith('otheme-')) opp.classList.remove(c); });
  const pl = $('#plane');
  if (pl) pl.removeAttribute('data-otheme');
  const p1 = $('#p1');
  if (p1) p1.style.removeProperty('--back');
}
function clearOppLook() {
  oppLook = null;
  oppLookSeq++;
  clearOppVisuals();
}
function syncOppThemeDOM(t) {
  const opp = document.querySelector('.half.opp');
  const pl = $('#plane');
  const myT = window.FWTHEME ? FWTHEME.get() : 'classic';
  if (opp) {
    [...opp.classList].forEach(c => { if (c.startsWith('otheme-')) opp.classList.remove(c); });
    opp.classList.add('otheme-' + t);
  }
  if (pl) {
    if (t !== myT) pl.setAttribute('data-otheme', t);
    else pl.removeAttribute('data-otheme');
  }
}
function syncInspectBack() {
  const ins = $('#inspect');
  if (!ins || +ins.dataset.i) return;
  const side = (V && ins.dataset.own !== '' && ins.dataset.own != null) ? (+ins.dataset.own === V.me ? 0 : 1) : 0;
  $('#inImg').style.backgroundImage = BACK(side);
}
function applyOppLook(rerender) {
  const seq = ++oppLookSeq;
  const ol = activeOppLook();
  if (!ol) {
    clearOppVisuals();
    if (rerender && V) render();
    syncInspectBack();
    return;
  }
  const t = ol.theme, s = ol.sleeve;
  const pt = (window.FWTHEME && FWTHEME.preload) ? FWTHEME.preload(t) : Promise.resolve();
  const ps = (window.FWSLEEVE && FWSLEEVE.preload) ? FWSLEEVE.preload(s) : Promise.resolve();
  Promise.all([pt, ps]).then(() => {
    if (seq !== oppLookSeq) return;
    if (!activeOppLook()) { clearOppVisuals(); if (rerender && V) render(); syncInspectBack(); return; }
    syncOppThemeDOM(t);
    const p1 = $('#p1');
    if (p1) p1.style.setProperty('--back', BACK(1));
    if (V) render();
    syncInspectBack();
  });
}
const PH = { draw: '抽牌', standby: '準備', main1: '主要 1', battle: '戰鬥', main2: '主要 2', end: '結束' };
const PH_ENG = { draw: 'DRAW', standby: 'STANDBY', main1: 'MAIN 1', battle: 'BATTLE', main2: 'MAIN 2', end: 'END' };
const SUB = { normal: '', quick: '速攻', equip: '裝備', cont: '永續', counter: '反擊' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PRE = { on: false, dropped: [false, false], dealt: [0, 0] };
let V = null, FINAL_V = null, FINAL_REC = null, RES_NOTE = '', PROMPT = null, PICK = null, ZPICK = null, SESSION = 0, MODE = '', Q = [], busy = false, FAST = false, SPD = 1, prevField = null, chainEls = {};
let peer = null, conn = null, pending = {}, askId = 0, again = { me: false, them: false }, oppName = '對手', oppDeck = null, duel = null, oppUid = null, TUTOR = false, RECORDED = -1;
let curMyDeck = null, curMyDeckName = '', curOppDeck = null;
try { const v = localStorage.getItem('fwduel-speed'); SPD = v === 'slow' ? 1.5 : v === 'fast' ? .45 : 1; } catch (e) { }
const SPEEDS = [['slow', 1.5, '慢速'], ['normal', 1, '一般'], ['fast', .45, '快速']];
const TT = () => FAST ? .3 : SPD;
let BIGFX = true; try { BIGFX = localStorage.getItem('fwduel-bigfx') !== 'off'; } catch (e) { }
const RMQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const BIGON = () => !FAST && BIGFX && !RMQ.matches;
function defaultFxQ() {
  if (RMQ.matches) return 'std';
  if ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 3)) return 'std';
  return 'high';
}
let FXQ = defaultFxQ();
try { const v = localStorage.getItem('fwduel-fxq'); if (v === 'high' || v === 'std') FXQ = v; } catch (e) { }
let MANUAL_ZONE = false;
try { MANUAL_ZONE = localStorage.getItem('fwduel-manual-zone') === 'on'; } catch (e) { }
let fpsDowngraded = false, fpsWatchId = 0;
function haptic(pat) {
  if (FAST || RMQ.matches || !navigator || typeof navigator.vibrate !== 'function') return;
  if (navigator.userActivation && !navigator.userActivation.hasActive) return;
  try { navigator.vibrate(pat); } catch (e) { }
}
let LAST_HAND_SRC = null, SKIP_ENTER_U = 0;
let CHAIN_LIST = {}, CHAIN_TOP = 0, PREV_ATK = null, PREV_PILE = null, PREV_PHASE = '';
/* 對手操作展示秒數（玩家可在選單調整） */
let OPPSEC = 2.5; try { const v = parseFloat(localStorage.getItem('fwduel-oppsec')); if (v >= .5 && v <= 10) OPPSEC = v; } catch (e) { }
/* ---------- 點擊略過：演出播放中點一下畫面，立刻結束目前這段演出 ---------- */
let SKIP = false, PLAYING = false, hintT = 0; const WAITS = new Set(), ANIMS = new Set();
function wait(ms) { if (SKIP) return Promise.resolve(); return new Promise(r => { let t = 0; const done = () => { clearTimeout(t); WAITS.delete(done); r(); }; t = setTimeout(done, ms); WAITS.add(done); }); }
function track(a) { if (!a) return a; if (SKIP) { try { a.finish(); } catch (e) { } return a; } ANIMS.add(a); const rm = () => ANIMS.delete(a); a.finished.then(rm, rm); return a; }
function skipNow() {
  if (SKIP || !PLAYING) return; SKIP = true;
  ANIMS.forEach(a => { try { a.finish(); } catch (e) { } }); ANIMS.clear();
  [...WAITS].forEach(f => f());
  try { FWFX.clearChain(); } catch (e) { }
  const fx = document.getElementById('fx'); if (fx) fx.innerHTML = '';
  const b = document.getElementById('banner'); if (b) { b.className = ''; b.innerHTML = ''; }
  skipHint(false);
}
/* 音效：略過中或快速模式不播 */
function sfx(n, o) { if (!SKIP && !FAST && window.FWSND) FWSND.sfx(n, o); }
const duelTrack = () => (window.FWTHEME && FWTHEME.get() === 'xmas') ? 'xmas' : 'duel';
function skipHint(on) { const h = document.getElementById('skipHint'); if (h) h.classList.toggle('on', !!on); }
document.addEventListener('pointerdown', e => {
  const tgt = e.target && typeof e.target.closest === 'function' ? e.target : null;
  const t = document.getElementById('toast'); if (t && t.classList.contains('on') && !(tgt && tgt.closest('#gearMenu'))) t.classList.remove('on');
  const ep = document.getElementById('emoPanel'); if (ep && !ep.hidden && !(tgt && tgt.closest('#bEmote,#emoPanel'))) closeEmoPanel();
  if (tgt && tgt.closest('#gear,#gearMenu,#rbtns,#logDrawer,#phaseBtn,#phaseMenu,#bubble,#modal,#modalPill,#msheet,#pickBar,#chainSheet,#cardTip,#replayBar,#specBar,#specHostBadge,#list,#help,#result,#bEmote,#emoPanel,#rpsModal')) return;
  const os = document.getElementById('oppSay'); if (os && !os.hidden && !PLAYING) { os.hidden = true; clearTimeout(sayT); }
  if (PLAYING && !PROMPT) { if (os) { os.hidden = true; clearTimeout(sayT); } skipNow(); }
}, true);

/* ---------- 基本 ---------- */
function toast(t, ms) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms || 2600); }
let needLayout = true;
function show(id) { if (window.FWSND) FWSND.music(id === 'game' ? duelTrack() : 'lobby'); document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); if (id === 'lobby') refreshAiDeckSel(); if (id === 'game') { skeleton(); needLayout = true; layout(); requestAnimationFrame(layout); } }
function skeleton() { if (V) return; const z = t => '<div class="zone ' + t + '"><i class="glyph"></i></div>'; for (let s = 0; s < 2; s++) { $('#m' + s).innerHTML = z('mz').repeat(5); $('#s' + s).innerHTML = z('sz').repeat(5); $('#p' + s).innerHTML = '<div class="pile deck"></div><div class="pile gy empty"></div><div class="pile rm empty"></div>'; } }
function nick() { const n = ($('#nick').value || '').trim() || '決鬥者'; try { localStorage.setItem('fwduel-nick', n); } catch (e) { } return n; }
try { $('#nick').value = localStorage.getItem('fwduel-nick') || ''; } catch (e) { }
const narrow = () => document.body.classList.contains('narrow');
function setVar(k, v) { document.documentElement.style.setProperty(k, v); }

/* ---------- 版面 ---------- */
function layout() {
  const W = innerWidth, H = innerHeight;
  if (W < 160 || H < 160) return; // 切到背景時的暫時尺寸，不要拿來排版
  const nar = !(W >= 1000 && H >= 600), land = nar && W > H;
  document.body.classList.toggle('narrow', nar); document.body.classList.toggle('land', land); document.body.classList.toggle('port', nar && !land);
  let aL, aR, aT, aB, hh, tilt;
  if (land) { hh = Math.round(Math.max(66, Math.min(130, H * .25))); aL = 150; aR = 104; aT = Math.round(hh * .36 + 4); aB = Math.round(hh * .62 + 6); tilt = 26; }
  else if (nar) { hh = Math.round(Math.max(92, Math.min(150, H * .16, W / 4.2))); aL = 4; aR = 4; aT = 98; aB = Math.round(hh * .66 + 66); tilt = 18; }
  else { hh = Math.round(Math.max(118, Math.min(215, H * .22))); aL = Math.round(Math.max(250, Math.min(320, W * .21))); aR = 150; aT = Math.round(hh * .44 + 8); aB = Math.round(hh * .66 + 30); tilt = 32; }
  setVar('--ohh', Math.round(land ? hh * .62 : nar ? hh * .58 : hh * .56) + 'px');
  setVar('--aL', aL + 'px'); setVar('--aR', aR + 'px'); setVar('--aT', aT + 'px'); setVar('--aB', aB + 'px'); setVar('--hh', hh + 'px'); setVar('--tilt', tilt + 'deg');
  const ar = $('#arena'), pl = $('#plane'); if (!ar || !$('#game').classList.contains('on')) return;
  let cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 70;
  const st = $('#stage');
  const fit = () => {
    for (let k = 0; k < 3; k++) {
      setVar('--cw', cw.toFixed(2) + 'px');
      const r = pl.getBoundingClientRect(), aw = ar.clientWidth, ah = ar.clientHeight;
      if (!r.width || !r.height) break;
      cw = Math.max(26, Math.min(132, cw * Math.min(aw / r.width, ah / r.height) * .985));
    }
    setVar('--cw', cw.toFixed(2) + 'px');
  };
  fit();
  /* 手機直式：戰場往上靠，多出來的高度讓給手牌（手牌放大，我方名牌跟著貼近戰場底部） */
  const TOPGAP = 24;
  if (nar && !land) {
    st.style.transform = '';
    const r = pl.getBoundingClientRect(), free = ar.clientHeight - r.height - TOPGAP;
    if (free > 6) {
      const hh2 = Math.round(Math.min(Math.max(hh, (aB + free - 66) / .66), W / 2.15, H * .3));
      // 手牌放大到上限後，剩下的高度改成讓手牌多露出一些
      const hv = Math.min(1, Math.max(.66, (aB + free - 66) / hh2));
      HIDE = Math.round((1 - hv) * 100); setVar('--hv', hv.toFixed(3));
      if (hh2 > hh || hv > .66) { hh = hh2; aB = Math.round(hh * hv + 66); setVar('--hh', hh + 'px'); setVar('--aB', aB + 'px'); fit(); }
    } else { HIDE = 34; setVar('--hv', '.66'); }
  } else { HIDE = 34; setVar('--hv', '.66'); }
  st.style.transform = '';
  const r = pl.getBoundingClientRect(), ra = ar.getBoundingClientRect();
  const ty = (nar && !land) ? (ra.top + Math.min(TOPGAP, Math.max(0, ra.height - r.height))) - r.top : (ra.top + ra.height / 2) - (r.top + r.height / 2);
  st.style.transform = 'translate(' + ((ra.left + ra.width / 2) - (r.left + r.width / 2)).toFixed(1) + 'px,' + ty.toFixed(1) + 'px)';
  fitHand(); placeBubble(); placeEmoPanel(); placeEmote(0); placeEmote(1);
}
/* 重新量畫面：平板／手機切到背景再回來時，瀏覽器可能用暫時的小尺寸排版、回來後卻不再通知，所以多種時機都重新量一次 */
let relT1 = 0, relT2 = 0, relRaf = 0;
function relayout() { relRaf = 0; if (document.hidden || innerWidth < 160 || innerHeight < 160) return; layout(); syncStands(); }
function relayoutSoon() { relayout(); requestAnimationFrame(relayout); clearTimeout(relT1); clearTimeout(relT2); relT1 = setTimeout(relayout, 350); relT2 = setTimeout(relayout, 1000); }
window.addEventListener('resize', relayoutSoon);
window.addEventListener('orientationchange', relayoutSoon);
window.addEventListener('pageshow', relayoutSoon);
window.addEventListener('focus', relayoutSoon);
document.addEventListener('visibilitychange', () => { if (!document.hidden) relayoutSoon(); });
if (window.visualViewport) visualViewport.addEventListener('resize', relayoutSoon);
if (window.ResizeObserver) new ResizeObserver(() => { if (!relRaf) relRaf = requestAnimationFrame(relayout); }).observe(document.documentElement);
let HIDE = 34; // 手牌往下藏的比例（%）
function fitHand() {
  const h = $('#h0'); if (!h) return; const cs = [...h.children]; const n = cs.length; if (!n) return;
  const hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hh')) || 160;
  /* 手牌不要排到左下角的生命值名牌或右下角按鈕底下：量出它們實際蓋到手牌的範圍，把那段讓出來 */
  h.style.paddingLeft = h.style.paddingRight = '0px';
  const hr = h.getBoundingClientRect(), top = hr.bottom - hh * .62; let padL = 0, padR = 0;
  for (const sel of ['#plate0', '#gear', '#bInfo', '#bLog', '#phaseBtn']) {
    const el = document.querySelector(sel); if (!el || el.offsetParent === null) continue; const r = el.getBoundingClientRect();
    if (r.bottom <= top || r.top >= hr.bottom || r.right <= hr.left || r.left >= hr.right) continue;
    if (r.left + r.width / 2 < hr.left + hr.width / 2) padL = Math.max(padL, r.right - hr.left + 6); else padR = Math.max(padR, hr.right - r.left + 6);
  }
  const room = hr.width - padL - padR; if (room < hr.width * .55) { padL = padR = 0; }
  h.style.paddingLeft = padL + 'px'; h.style.paddingRight = padR + 'px';
  /* 卡片重疊時，最左、最右兩張的整張卡面（含扇形旋轉往外偏的量）都要留在可用範圍內 */
  const w = hh * .69, rmax = Math.min(14, (n - 1) / 2 * 3) * Math.PI / 180, rotPad = hh * .7 * Math.sin(rmax);
  const avail = hr.width - padL - padR - 8 - 2 * rotPad; let m = 4;
  if (n > 1 && (n - 1) * (w + 2 * m) + w > avail) m = ((avail - w) / (n - 1) - w) / 2;
  h.style.setProperty('--hm', m.toFixed(1) + 'px');
  cs.forEach((c, i) => { const o = i - (n - 1) / 2; c.style.setProperty('--hr', Math.max(-14, Math.min(14, o * 3)).toFixed(1) + 'deg'); c.style.setProperty('--hy', (HIDE + Math.min(14, Math.abs(o) * Math.abs(o) * .9)).toFixed(1) + '%'); });
  fitOppHand();
}
function fitOppHand() {
  const cs = [...$('#h1').children]; const n = cs.length; if (!n) return;
  const step = Math.min(7, 44 / Math.max(1, n - 1));
  cs.forEach((c, i) => { const o = i - (n - 1) / 2; c.style.transform = 'translateX(-50%) rotate(' + (-o * step).toFixed(2) + 'deg)'; c.style.zIndex = i; });
}
/* 石材紋理 */
(function texture() {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    const gr = g.createRadialGradient(256, 256, 30, 256, 256, 380); gr.addColorStop(0, '#3a1f78'); gr.addColorStop(1, '#170a33'); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    const id = g.getImageData(0, 0, 512, 512), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * 22; d[i] += n; d[i + 1] += n * .8; d[i + 2] += n * 1.1; }
    g.putImageData(id, 0, 0);
    g.globalAlpha = .16; g.strokeStyle = '#d9c2ff'; g.lineWidth = 1;
    for (let k = 0; k < 16; k++) { g.beginPath(); let x = Math.random() * 512, y = Math.random() * 512; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (Math.random() - .5) * 140; y += (Math.random() - .5) * 140; g.quadraticCurveTo(x + (Math.random() - .5) * 60, y + (Math.random() - .5) * 60, x, y); } g.stroke(); }
    g.globalAlpha = .07; g.strokeStyle = '#e9c877'; g.lineWidth = 2; for (let k = 64; k < 512; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
    /* 改用 ui_board.webp */
  } catch (e) { }
})();

/* ---------- 繪製 ---------- */
function cardEl(c, zt) {
  const isSpec = MODE === 'spectate';
  const fd = !c.fu;
  const known = c.i > 0 && !(isSpec && fd);
  let cls = 'card', st;
  if (zt === 'mz' && c.pos === 'def') cls += ' def';
  if (IS_TOK(c.i) && !fd) cls += ' tok';
  if (fd) {
    const ownerSide = (V && c.own != null) ? (c.own === V.me ? 0 : 1) : 0;
    cls += ' fd'; st = 'background-image:' + BACK(ownerSide);
    if (known) { cls += ' own-fd'; st += ';--peek:' + BG(c.i); }
  }
  else st = 'background-image:' + BG(c.i);
  let inner = '';
  if (zt === 'mz' && c.fu && known) {
    const b = D[c.i]; const ac = c.atk > b.atk ? 'up' : c.atk < b.atk ? 'dn' : '';
    const lv = c.lvl != null ? c.lvl : b.lvl;
    inner += '<div class="stat"><span class="lv' + (lv !== b.lvl ? ' chg' : '') + '">★' + lv + '</span>' + (c.pos === 'def' ? '<span class="o">' + c.atk + ' / </span><b class="d">' + c.def + '</b>' : '<b class="a ' + ac + '">' + c.atk + '</b><span class="o"> / ' + c.def + '</span>') + '</div>';
    if (c.cnt) inner += '<span class="chip">◆' + c.cnt + '</span>';
  }
  if (c.sw != null) inner += '<span class="chip">剩' + c.sw + '</span>';
  if (c.eq) inner += '<span class="chip l">連</span>';
  return '<div class="' + cls + '" data-u="' + c.u + '" data-i="' + (known ? c.i : 0) + '" style="' + st + '"></div>' + inner;
}
/* 同仁立繪：表側在怪獸區時，立繪站在卡片上、頭部略微超出卡片（參考 Master Duel） */
const STAND = {}; [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 45, 46, 47, 48, 49, 50, 51, 52, 65, 66, 67, 69, 71, 73, 75, 76, 78, 79, 80, 81, 85, 86, 87, 88, 89, 90, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115].forEach(i => { STAND[i] = 'sm' + String(i).padStart(2, '0'); }); STAND[13] = STAND[14] = 'sm12';
let STAND_SEEN = new Set(), STAND_NOW = new Set(), STAND_BAD = new Set();
/* 立繪畫在棋盤上方的 2D 圖層，位置跟著場上格子（避開 .card.enter 3D 飛入與 #stage 震動造成的偏移） */
function stageOffset() {
  const st = $('#stage'); if (!st) return { busy: false, dx: 0, dy: 0, anims: [] };
  const anims = st.getAnimations ? st.getAnimations().filter(a => a.playState === 'running') : [];
  if (!anims.length) return { busy: false, dx: 0, dy: 0, anims: [] };
  let dx = 0, dy = 0;
  try {
    const tr = getComputedStyle(st).translate;
    if (tr && tr !== 'none') {
      const parts = tr.split(/\s+/);
      dx = parseFloat(parts[0]) || 0;
      dy = parseFloat(parts[1]) || 0;
    }
  } catch (e) { }
  return { busy: true, dx, dy, anims };
}
let standResyncP = null;
function syncStands() {
  const box = $('#stands'); if (!box) return;
  const br = box.getBoundingClientRect();
  const so = stageOffset();
  const want = new Map();
  if (V && $('#game').classList.contains('on')) document.querySelectorAll('#plane .zone.mz .card[data-u]').forEach(el => { const i = +el.dataset.i; if (STAND[i] && !STAND_BAD.has(i) && !el.classList.contains('fd') && !el.classList.contains('own-fd') && !/c00|sleeve_/.test(el.style.backgroundImage)) want.set(el.dataset.u, { el, i }); });
  box.querySelectorAll('.sd:not(.gone)').forEach(d => { if (!want.has(d.dataset.u)) { d.classList.add('gone'); setTimeout(() => d.remove(), 650); } });
  document.querySelectorAll('#plane .zone.mz.hasfig').forEach(z => { const c = z.querySelector('.card[data-u]'); if (!c || !want.has(c.dataset.u)) z.classList.remove('hasfig'); });
  want.forEach(({ el, i }, u) => {
    let d = box.querySelector('.sd[data-u="' + u + '"]:not(.gone)');
    const isNew = !d || d.dataset.i !== String(i);
    if (isNew) {
      if (d) d.remove();
      const rising = !STAND_SEEN.has(u);
      d = document.createElement('div'); d.className = 'sd' + (rising ? ' rise' : ''); d.dataset.u = u; d.dataset.i = i; d.style.setProperty('--ph', '-' + (Date.now() % 4200) + 'ms');
      d.innerHTML = '<i class="aura"></i><i class="rays"></i><div class="pose"><img src="' + STAND[i] + '.webp' + CV + '" alt=""></div><i class="flash"></i><i class="spk s1"></i><i class="spk s2"></i><i class="spk s3"></i><b class="fst"></b>';
      box.appendChild(d);
      if (rising) { const elD = d; setTimeout(() => { if (elD.isConnected) elD.classList.remove('rise'); }, 1100); }
      const im = d.querySelector('img'); im.onerror = () => { STAND_BAD.add(i); d.remove(); };
    }
    const z = el.closest('.zone');
    const def = el.classList.contains('def');
    // 若舞台正在震動／衝擊且立繪已有正確座標，不以震動中的座標覆寫，待震動結束後自動補對齊
    if (!so.busy || !d.dataset.pos) {
      const zr = z ? z.getBoundingClientRect() : el.getBoundingClientRect();
      const cx = zr.left + zr.width / 2 - br.left - so.dx;
      const cy = zr.top + zr.height / 2 - br.top - so.dy;
      const baseW = z ? zr.width / 1.14 : zr.width;
      const baseH = z ? zr.height / 1.04 : zr.height;
      const rw = def ? baseH * .8 : baseW;
      const rh = def ? baseW * .8 : baseH;
      const L = def ? rw : rh;
      const half = rh / 2;
      // 腳底在卡片中段偏下，立繪高度約等於卡片長邊，頭部超出卡片上緣約兩成
      d.style.left = cx.toFixed(1) + 'px'; d.style.top = (cy + half * (def ? .85 : .8)).toFixed(1) + 'px';
      d.style.setProperty('--sh', (L * (def ? .72 : 1)).toFixed(1) + 'px'); d.style.setProperty('--sw', (L * (def ? 1 : .86)).toFixed(1) + 'px');
      d.style.setProperty('--cwp', (def ? rw * .69 : rw).toFixed(1) + 'px'); d.style.setProperty('--sb', (half * (def ? .15 : .2)).toFixed(1) + 'px');
      d.dataset.pos = '1';
    }
    d.classList.toggle('def', def); d.classList.toggle('opp', !!el.closest('.side-opp'));
    if (z) {
      z.classList.add('hasfig');
      const st = z.querySelector('.stat'), f = d.querySelector('.fst'); f.innerHTML = st ? st.innerHTML : ''; f.hidden = !st;
    }
  });
  STAND_SEEN = new Set(want.keys());
  standThin();
  if (so.busy && !standResyncP) {
    standResyncP = Promise.all(so.anims.map(a => a.finished.catch(() => { }))).then(() => { standResyncP = null; requestAnimationFrame(syncStands); });
  }
}
/* 選擇場上對象、或指到某張卡時，擋在上面的別張立繪變半透明 */
let STAND_HOV = null;
function standThin() {
  const box = $('#stands'); if (!box) return;
  box.classList.toggle('thin', !!(PROMPT && fieldPick(PROMPT.req)));
  const hr = STAND_HOV && STAND_HOV.isConnected ? STAND_HOV.getBoundingClientRect() : null, hu = STAND_HOV && STAND_HOV.dataset.u;
  box.querySelectorAll('.sd').forEach(d => {
    let cover = false;
    if (hr && d.dataset.u !== hu) { const p = d.querySelector('.pose img'); const q = p && p.getBoundingClientRect(); cover = !!(q && q.width && q.left < hr.right && q.right > hr.left && q.top < hr.bottom && q.bottom > hr.top); }
    d.classList.toggle('hov', cover);
  });
}
addEventListener('pointerover', ev => { const c = ev.target.closest && ev.target.closest('#plane .zone .card[data-u]'); if (c === STAND_HOV) return; STAND_HOV = c; standThin(); });
function standOf(u) { return document.querySelector('#stands .sd[data-u="' + u + '"]:not(.gone)'); }
/* 被破壞：立繪碎裂淡出 */
function standBreak(u) { const d = standOf(u); if (!d) return; d.classList.add('gone', 'broke'); setTimeout(() => d.remove(), 700); }
function idleOptsFor(u) { return PROMPT && PROMPT.req.kind === 'idle' ? PROMPT.req.opts.filter(o => o.u === u) : []; }
function render() {
  if (!V) return; const me = V.me; STAND_NOW = new Set();
  const field = new Set();
  for (let s = 0; s < 2; s++) {
    const p = s === 0 ? me : 1 - me, pl = V.pl[p];
    $('#n' + s).innerHTML = '<span class="pnm">' + escHtml(V.names[p] || '') + '</span><span class="phc">手牌 ' + pl.hand.length + '</span>'; $('#av' + s).textContent = (V.names[p] || '?').slice(0, 1);
    $('#lp' + s).textContent = pl.lp; fitPlates(); $('#lb' + s).style.width = Math.max(0, Math.min(100, pl.lp / 80)) + '%';
    $('#plate' + s).classList.toggle('turn', V.tp === p && !V.over);
    for (const zt of ['mz', 'sz']) {
      let h = ''; const idx = s === 0 ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0];
      for (const i of idx) { const c = pl[zt][i]; if (c) field.add(c.u); h += '<div class="zone ' + zt + '" data-zt="' + zt + '" data-zi="' + i + '" data-s="' + s + '">' + (c ? cardEl(c, zt) : '<i class="glyph"></i>') + '</div>'; }
      $('#' + (zt === 'mz' ? 'm' : 's') + s).innerHTML = h;
    }
    const pile = (k, lbl, arr) => { const top = arr.length ? 'background-image:' + BG(arr[arr.length - 1]) : ''; return '<div class="pile ' + k + (arr.length ? '' : ' empty') + '" data-pile="' + k + p + '" style="' + top + '"><i>' + lbl + '</i><b>' + arr.length + '</b></div>'; };
    const pre = PRE.on, dn = pre ? pl.deck + pl.hand.length - (PRE.dealt[s] || 0) : pl.deck;
    const deck = '<div class="pile deck' + (dn ? '' : ' empty') + (pre && !PRE.dropped[s] ? ' dk-hide' : '') + '"><i>牌組</i><b>' + dn + '</b></div>';
    $('#p' + s).innerHTML = s === 0 ? pile('rm', '辭退', pl.rm) + pile('gy', '休假', pl.gy) + deck : deck + pile('gy', '休假', pl.gy) + pile('rm', '辭退', pl.rm);
    const hand = pre ? pl.hand.slice(0, PRE.dealt[s] || 0) : pl.hand;
    if (s === 0) $('#h0').innerHTML = MODE === 'spectate'
      ? hand.map(() => '<div class="card" style="background-image:' + BACK(0) + '"></div>').join('')
      : hand.map(c => '<div class="card' + (idleOptsFor(c.u).length ? ' can' : '') + '" data-u="' + c.u + '" data-i="' + c.i + '" data-hand="1" style="background-image:' + BG(c.i) + '"></div>').join('');
    else $('#h1').innerHTML = hand.map(() => '<div class="card" style="background-image:' + BACK(1) + '"></div>').join('');
    if (s === 1) fitOppHand();
  }
  const emoTrig = $('#bEmote'); if (emoTrig) emoTrig.hidden = (MODE === 'spectate' || MODE === 'replay');
  if (MODE === 'spectate') updateSpecBar();
  document.querySelector('.half.opp').classList.add('side-opp');
  const plEl = $('#plane');
  if (plEl) {
    plEl.classList.toggle('t-me', !V.over && V.tp === me);
    plEl.classList.toggle('t-opp', !V.over && V.tp !== me);
  }
  // 新登場的卡片
  // 3D 模式由 board3d.js 做落地演出，這兩段 DOM 特效會出現在隱藏盤面的位置，所以略過
  if (prevField && !D3()) { const T = TT(); document.querySelectorAll('#plane [data-u]').forEach(e => { const u = +e.dataset.u; if (!prevField.has(u)) { if (u === SKIP_ENTER_U) return; e.classList.add('enter'); if (!FAST && e.closest('.zone')) landFx(e, 'land'); const c = findCard(u); if (c && c.fu && e.closest('.zone.mz')) { const r = e.getBoundingClientRect(); vfx('pillar', r.left + r.width / 2, r.bottom, r.width * 1.8, r.height * 2.4, 'v-pillar v-up', 900 * T + 100); } } }); }
  if (prevField && !FAST && !D3()) { const T = TT(); document.querySelectorAll('#plane .zone.mz [data-u]').forEach(e => { const u = +e.dataset.u; if (prevField.has(u)) return; const c = findCard(u); const k = c && c.fu && c.pos !== 'def' ? 'atk' : 'def'; setTimeout(() => { if (e.isConnected) FWFX.emblem(e, k); }, (u === SKIP_ENTER_U ? 120 : 420) * T); }); }
  SKIP_ENTER_U = 0;
  if (D3()) B3D.patch();
  fxDiff(me);
  prevField = field; requestAnimationFrame(syncStands); clearTimeout(syncStands.t); syncStands.t = setTimeout(syncStands, 700);
  // 回合按鈕
  const pb = $('#phaseBtn'); pb.classList.toggle('opp', V.tp !== me);
  $('#turnNo').textContent = '第 ' + Math.max(1, V.turn) + ' 回合'; $('#phaseName').textContent = PH[V.phase] || '準備'; $('#phaseWho').textContent = V.over ? '決鬥結束' : MODE === 'spectate' ? (V.names[V.tp] + ' 的回合') : V.tp === me ? '你的回合' : '對手回合';
  const pe = $('#phaseEng'); if (pe) pe.textContent = PH_ENG[V.phase] || 'STANDBY';
  const ready = MODE !== 'spectate' && !!(PROMPT && PROMPT.req.kind === 'idle' && PROMPT.req.opts.some(o => !o.u));
  pb.classList.toggle('ready', ready); if (!ready) $('#phaseMenu').hidden = true;
  // 高亮
  let status = V.over ? '' : MODE === 'spectate' ? ('觀戰中・延遲 ' + Math.round(SPEC_DELAY_MS / 1000) + ' 秒') : (V.tp === me ? '處理中…' : '對手行動中…'), mine = false;
  const p1El = $('#plate1'); if (p1El && !directAtkOpt) p1El.classList.remove('direct-tgt');
  if (PROMPT) {
    const r = PROMPT.req;
    if (r.kind === 'idle') {
      mine = true; const n = r.opts.filter(o => o.u).length;
      const gyOpts = r.opts.filter(o => o.k === 'gyign');
      status = (r.battle ? '戰鬥階段：點選發光的同仁攻擊' : '你的' + r.title + (n ? '：點選發光的卡片行動' : '')) + (gyOpts.length ? '・休假區有可發動效果' : '') + '・右側圓鈕切換階段';
      const us = new Set(r.opts.filter(o => o.u).map(o => o.u));
      const atkUs = new Set(r.battle ? r.opts.filter(o => o.k === 'atk' && o.u).map(o => o.u) : []);
      document.querySelectorAll('#plane [data-u]').forEach(e => {
        const eu = +e.dataset.u;
        if (us.has(eu)) e.parentElement.classList.add('can');
        if (atkUs.has(eu)) e.parentElement.classList.add('can-atk');
      });
      const myGy = document.querySelector('#p0 .pile.gy');
      if (myGy) myGy.classList.toggle('can', gyOpts.length > 0);
    } else if (PICK) {
      status = '';
      const isAtk = PICK.req.tag === 'atktarget';
      document.querySelectorAll('#plane [data-u]').forEach(e => { const u = +e.dataset.u; if (PICK.ids.has(u)) { const z = e.parentElement; z.classList.add('pick'); if (isAtk) z.classList.add('atk-pick'); z.classList.toggle('picked', PICK.sel.has(u)); z.insertAdjacentHTML('beforeend', '<i class="reticle"></i>'); } });
    } else if (ZPICK) {
      status = '';
      const row = $('#' + (ZPICK.loc === 'mz' ? 'm0' : 's0'));
      if (row) row.querySelectorAll('.zone').forEach(z => { if (ZPICK.slots.has(+z.dataset.zi)) z.classList.add('zpick'); });
    } else {
      status = '';
      const us = new Set(); if (r.atkU) us.add(r.atkU); if (r.tgtU) us.add(r.tgtU); (r.sumU || []).forEach(u => us.add(u));
      document.querySelectorAll('#plane [data-u]').forEach(e => { if (us.has(+e.dataset.u)) e.parentElement.classList.add('tgt'); });
    }
  }
  const st = $('#status'); st.textContent = status; st.classList.toggle('mine', mine);
  const nb = $('#nsBadge');
  if (nb) {
    const showNs = !!(MODE !== 'spectate' && MODE !== 'replay' && V && !V.over && V.tp === me && V.turn >= 1);
    nb.hidden = !showNs;
    if (showNs) {
      nb.classList.toggle('used', !!V.nsUsed);
      nb.textContent = V.nsUsed ? '通常出勤：本回合已用' : '通常出勤：可用';
    }
  }
  if (needLayout) { needLayout = false; layout(); }
  fitHand();
  if (D3()) { B3D.sync(V, { pre: PRE }); B3D.patch(); B3D.highlight(); }
}
/* 場面變化的附加演出：攻擊力增減、送進休假區／辭退區、階段切換 */
function fxDiff(me) {
  const atk = new Map(), pile = {};
  for (let s = 0; s < 2; s++) { const pl = V.pl[s === 0 ? me : 1 - me]; pl.mz.forEach(c => { if (c && c.fu) atk.set(c.u, c.atk); }); pile['gy' + s] = pl.gy.length; pile['rm' + s] = pl.rm.length; }
  if (PREV_ATK && !FAST) atk.forEach((v, u) => { const o = PREV_ATK.get(u); if (o != null && o !== v) { const el = elOf(u); if (el) FWFX.statDelta(el.parentElement, v - o); } });
  if (PREV_PILE && !FAST && !PRE.on) for (const k in pile) if (pile[k] > (PREV_PILE[k] || 0)) { const s = +k[2], el = document.querySelector('#p' + s + ' .pile.' + k.slice(0, 2)); if (el) FWFX.absorb(el, k.slice(0, 2)); }
  PREV_ATK = atk; PREV_PILE = pile;
  if (PREV_PHASE && V.phase !== PREV_PHASE) {
    const pb = $('#phaseBtn'); pb.classList.remove('flip'); void pb.offsetWidth; pb.classList.add('flip');
    if (V.phase === 'main1' && !V.over && !FAST && !PRE.on) FWFX.phase('main1', V.tp === me);
  }
  PREV_PHASE = V.phase;
}
const NAME_TO_ID = {};
Object.keys(D).forEach(k => { const i = +k; if (D[i] && D[i].name && !NAME_TO_ID[D[i].name]) NAME_TO_ID[D[i].name] = i; });
function escHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function addLog(m) {
  const l = $('#log'); const d = document.createElement('div');
  if (m.indexOf('──') === 0 || m.indexOf('決鬥') === 0) d.className = 't';
  d.innerHTML = escHtml(m).replace(/「([^」]+)」/g, (full, nm) => {
    const id = NAME_TO_ID[nm];
    return id ? '<button type="button" class="logcard" data-i="' + id + '">「' + nm + '」</button>' : full;
  });
  l.appendChild(d);
  while (l.children.length > 500) l.removeChild(l.firstChild); l.scrollTop = l.scrollHeight;
}
$('#log').addEventListener('click', e => {
  const b = e.target.closest('.logcard[data-i]'); if (!b) return;
  const i = +b.dataset.i; if (!i || !D[i]) return;
  if (narrow()) openSheet({ i }, []);
  else { inspect({ i }); zoom(i); }
});
function maskSpecCard(c) {
  if (!c) return null;
  if (MODE === 'spectate' && c.fu === false) return { u: c.u, i: 0, fu: false, own: c.own };
  return c;
}
function findCard(u) { if (!V || !u) return null; for (const pl of V.pl) { for (const zt of ['mz', 'sz']) for (const c of pl[zt]) if (c && c.u === u) return maskSpecCard(c); for (const c of pl.hand) if (c.u === u) return MODE === 'spectate' ? null : c; } return null; }

/* ---------- 卡片詳情 ---------- */
function typeLine(i) {
  const d = D[i]; if (!d) return '';
  if (d.kind === 'm') return '【' + d.type + '／' + (d.token ? '衍生物' : (d.flip ? '反轉／' : '') + '效果') + '】';
  return '【' + (d.kind === 's' ? '魔法卡' : '陷阱卡') + (ICON[i] ? '・' + ICON[i] : '') + '】';
}
function statsHTML(c, compact) {
  const d = D[c.i]; if (!d || d.kind !== 'm') return '';
  const atk = c.atk != null ? c.atk : d.atk; const cls = atk > d.atk ? 'up' : atk < d.atk ? 'dn' : '';
  const lv = c.lvl != null ? c.lvl : d.lvl;
  if (compact) return d.attr + '屬性・★' + lv + '<br>ATK <b class="' + cls + '">' + atk + '</b>　DEF ' + d.def + (c.cnt ? '　計數器 ' + c.cnt : '');
  return '<div><span>等級</span><b>★' + lv + '</b></div><div><span>攻擊</span><b class="' + cls + '">' + atk + '</b></div><div><span>守備</span><b>' + d.def + '</b></div>' + (c.cnt ? '<div><span>計數</span><b>◆' + c.cnt + '</b></div>' : '');
}
function inspect(c) {
  const box = $('#inspect'); if (!c) return;
  if (!c.i) {
    const side = (V && c.own != null) ? (c.own === V.me ? 0 : 1) : 0;
    box.className = 'n'; $('#inName').textContent = '蓋放的卡片'; $('#inAttr').textContent = ''; $('#inImg').style.backgroundImage = BACK(side); $('#inStats').innerHTML = ''; $('#inType').textContent = ''; $('#inText').textContent = '對手蓋放的卡片，翻開前無法得知內容。'; box.dataset.i = 0; box.dataset.own = c.own != null ? String(c.own) : ''; return;
  }
  const d = D[c.i]; box.className = d.kind === 'm' ? '' : d.kind; box.dataset.i = c.i; box.dataset.own = '';
  $('#inName').textContent = d.name; $('#inAttr').textContent = d.kind === 'm' ? d.attr : d.kind === 's' ? '魔' : '罠';
  $('#inImg').style.backgroundImage = BG(c.i); $('#inStats').innerHTML = statsHTML(c);
  if (d.kind !== 'm') $('#inStats').innerHTML = '<div><span>種類</span><b style="font-size:14px">' + (d.kind === 's' ? '魔法' : '陷阱') + (ICON[c.i] ? '・' + ICON[c.i] : '') + '</b></div>' + (c.sw != null ? '<div><span>剩餘</span><b>' + c.sw + ' 回合</b></div>' : '');
  $('#inType').textContent = typeLine(c.i); $('#inText').textContent = TXT[c.i] || '';
}
function zoom(i) { if (!i) return; const z = $('#zImg'); z.className = 'bigcard' + (IS_TOK(i) ? ' tok' : ''); z.style.backgroundImage = BG(i); $('#zoom').hidden = false; }
$('#zoom').onclick = () => { $('#zoom').hidden = true; };
$('#inImg').onclick = () => zoom(+$('#inspect').dataset.i);
function openSheet(c, opts) {
  if (!c.i) { inspect(c); return; }
  const d = D[c.i];
  const im = $('#msImg'); im.className = 'msimg' + (IS_TOK(c.i) ? ' tok' : ''); im.style.backgroundImage = BG(c.i); im.onclick = () => zoom(c.i);
  $('#msName').textContent = d.name; $('#msType').textContent = typeLine(c.i); $('#msStats').innerHTML = statsHTML(c, true);
  $('#msText').textContent = TXT[c.i] || '';
  const bx = $('#msBtns'); bx.innerHTML = '';
  (opts || []).forEach(o => { const b = document.createElement('button'); b.className = 'btn' + (o.k === 'atk' ? ' red' : o.k === 'act' || o.k === 'ign' || o.k === 'hign' || o.k === 'stign' || o.k === 'gyign' ? ' pur' : ''); b.textContent = o.label; b.onclick = () => answer(o.id); bx.appendChild(b); });
  $('#msheet').hidden = false;
}
$('#msClose').onclick = () => { $('#msheet').hidden = true; };
$('#msheet').addEventListener('click', e => { if (e.target.id === 'msheet') $('#msheet').hidden = true; });

/* ---------- 行動選單與頂部提示板（P0 1-1 / 1-2 / 1-3） ---------- */
let tipHideT = 0;
function showTip(c) {
  if (!c) return;
  inspect(c);
  if (!narrow()) return;
  const tip = $('#cardTip'); if (!tip) return;
  clearTimeout(tipHideT);
  const wasOpen = !tip.hidden && !tip.classList.contains('out');
  if (!c.i) {
    const side = (V && c.own != null) ? (c.own === V.me ? 0 : 1) : 0;
    tip.className = 'n';
    tip.innerHTML =
      '<div class="ct-hd"><span class="ct-name">蓋放的卡片</span></div>' +
      '<div class="ct-body"><div class="ct-img" style="background-image:' + BACK(side) + '"></div>' +
      '<div class="ct-main"><div class="ct-txt">對手蓋放的卡片，翻開前無法得知內容。</div></div></div>';
  } else {
    const d = D[c.i];
    tip.className = d.kind === 'm' ? '' : d.kind;
    let meta = '';
    let stats = '';
    if (d.kind === 'm') {
      const atk = c.atk != null ? c.atk : d.atk;
      const cls = atk > d.atk ? 'up' : atk < d.atk ? 'dn' : '';
      const lv = c.lvl != null ? c.lvl : d.lvl;
      meta = '<span>★' + lv + '</span><em class="ct-attr">' + escHtml(d.attr) + '</em>';
      stats = '<div class="ct-stats"><span class="st-atk"><i></i>攻擊 <b class="' + cls + '">' + atk + '</b></span><span class="st-def"><i></i>守備 <b>' + d.def + '</b></span>' + (c.cnt ? '<span>◆ ' + c.cnt + '</span>' : '') + '</div>';
    } else {
      meta = '<em class="ct-attr">' + (d.kind === 's' ? '魔' : '罠') + '</em>';
      if (c.sw != null) stats = '<div class="ct-stats"><span>剩餘 ' + c.sw + ' 回合</span></div>';
    }
    tip.innerHTML =
      '<div class="ct-hd"><span class="ct-name">' + escHtml(d.name) + '</span><span class="ct-meta">' + meta + '</span></div>' +
      '<div class="ct-body"><div class="ct-img' + (IS_TOK(c.i) ? ' tok' : '') + '" style="background-image:' + BG(c.i) + '" title="點一下放大"></div>' +
      '<div class="ct-main">' + stats + '<div class="ct-type">' + escHtml(typeLine(c.i)) + '</div><div class="ct-txt">' + escHtml(TXT[c.i] || '') + '</div></div></div>';
    const im = tip.querySelector('.ct-img');
    if (im) im.onclick = ev => { ev.stopPropagation(); zoom(c.i); };
  }
  tip.hidden = false;
  tip.classList.remove('out', 'on', 'swap');
  void tip.offsetWidth;
  tip.classList.add('on');
  if (wasOpen) tip.classList.add('swap');
}
function hideTip(instant) {
  const tip = $('#cardTip'); if (!tip || tip.hidden) return;
  clearTimeout(tipHideT);
  if (instant) { tip.hidden = true; tip.classList.remove('on', 'swap', 'out'); return; }
  tip.classList.remove('on', 'swap');
  tip.classList.add('out');
  tipHideT = setTimeout(() => { tip.hidden = true; tip.classList.remove('out'); }, 105);
}

const ACT_SVG = {
  sum:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l1.9 4 4.4.6-3.2 3.1.8 4.3L12 12.4 8.1 14.5l.8-4.3L5.7 7.1l4.4-.6z"/><path d="M12 15.5v6M9 18.5l3-3 3 3"/></svg>',
  set:  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="12" r="4"/><path d="M12 8c2 1 2 3 0 4s-2 3 0 4"/></svg>',
  eff:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22M4.9 4.9l3.2 3.2M15.9 15.9l3.2 3.2M19.1 4.9l-3.2 3.2M8.1 15.9l-3.2 3.2"/><circle cx="12" cy="12" r="3.2"/></svg>',
  atk:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 4.5l-10 10M14.5 4.5h5v5M7.5 12.5l4 4M4.5 19.5l4-4M6 15l3 3"/></svg>',
  flip: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="6" width="10" height="12" rx="1.5"/><path d="M4 11.5A8 8 0 0 1 17 5.5M20 12.5A8 8 0 0 1 7 18.5M15 3.5l2 2-2 2M9 20.5l-2-2 2-2"/></svg>',
  pos:  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10.5" width="14" height="8.5" rx="1.5"/><path d="M18 7.5a6.2 6.2 0 0 0-10-1M16 4.5l2 3-3 1"/></svg>'
};
function actMeta(k) {
  if (k === 'atk') return { cls: 'act-atk', svg: ACT_SVG.atk };
  if (k === 'mset' || k === 'tset' || k === 'sset') return { cls: 'act-set', svg: ACT_SVG.set };
  if (k === 'act' || k === 'ign' || k === 'hign' || k === 'stign' || k === 'gyign') return { cls: 'act-eff', svg: ACT_SVG.eff };
  if (k === 'flip') return { cls: 'act-flip', svg: ACT_SVG.flip };
  if (k === 'pos') return { cls: 'act-pos', svg: ACT_SVG.pos };
  return { cls: 'act-sum', svg: ACT_SVG.sum };
}
function shortActLabel(lbl) {
  const s = String(lbl || '').trim();
  return s.length > 10 ? s.slice(0, 9) + '…' : s;
}
let bubbleFor = null, bubbleOpts = [], selectedU = 0, directAtkOpt = null;
function clearSel() {
  selectedU = 0; directAtkOpt = null;
  document.querySelectorAll('.hand .card.sel, .zone .card.sel').forEach(e => e.classList.remove('sel'));
  const p1 = $('#plate1'); if (p1) p1.classList.remove('direct-tgt');
}
function setSelCard(u, el, opts) {
  clearSel();
  selectedU = u;
  if (el) el.classList.add('sel');
  if (V && PROMPT && PROMPT.req.kind === 'idle' && PROMPT.req.battle) {
    const atkO = (opts || []).find(o => o.k === 'atk');
    if (atkO && !V.pl[1 - V.me].mz.some(Boolean)) {
      directAtkOpt = atkO;
      const p1 = $('#plate1'); if (p1) p1.classList.add('direct-tgt');
    }
  }
}
function openBubble(el, opts) {
  const b = $('#bubble'); b.innerHTML = '';
  bubbleFor = el; bubbleOpts = opts || [];
  bubbleOpts.forEach((o, idx) => {
    const m = actMeta(o.k);
    const full = String(o.label || '');
    const txt = shortActLabel(full);
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'actbtn ' + m.cls;
    x.style.setProperty('--ai', String(idx));
    x.title = full;
    x.setAttribute('aria-label', full);
    x.innerHTML = '<span class="actico">' + m.svg + '</span><span class="actlbl' + (txt.length > 4 ? ' sm' : '') + '">' + escHtml(txt) + '</span>';
    x.onclick = ev => {
      ev.stopPropagation();
      haptic(8);
      if (el && el.dataset.hand) LAST_HAND_SRC = { u: +el.dataset.u, rect: rectOf(el), t: performance.now() };
      closeBubble(); hideTip(true);
      answer(o.id);
    };
    b.appendChild(x);
  });
  b.hidden = false;
  placeBubble();
}
function placeBubble() {
  const b = $('#bubble'); if (b.hidden || !bubbleFor) return;
  if (!document.body.contains(bubbleFor)) { closeBubble(); return; }
  b.classList.remove('side-r', 'side-l', 'below');
  const r = bubbleFor.getBoundingClientRect();
  const bw = b.offsetWidth || 84, bh = b.offsetHeight || 86;
  const battleSingleAtk = !!(PROMPT && PROMPT.req.kind === 'idle' && PROMPT.req.battle && bubbleOpts.length === 1 && bubbleOpts[0].k === 'atk' && !bubbleFor.dataset.hand);
  if (battleSingleAtk) {
    let cy = Math.max(bh / 2 + 8, Math.min(innerHeight - bh / 2 - 8, r.top + r.height / 2));
    if (r.right + 10 + bw <= innerWidth - 8) {
      b.classList.add('side-r');
      b.style.left = (r.right + 10) + 'px';
      b.style.top = cy + 'px';
    } else {
      b.classList.add('side-l');
      b.style.left = Math.max(bw + 8, r.left - 10) + 'px';
      b.style.top = cy + 'px';
    }
    return;
  }
  const cx = Math.max(bw / 2 + 8, Math.min(innerWidth - bw / 2 - 8, r.left + r.width / 2));
  const tipEl = $('#cardTip');
  if (D3() && r.top - 8 - bh >= 4) {
    // 3D：出勤、蓋放等按鈕一律在卡片上方，不蓋住卡片；卡片資訊框太長就縮短（內文可捲動）
    b.style.left = cx + 'px'; b.style.top = (r.top - 8) + 'px';
    if (tipEl && !tipEl.hidden) { tipEl.style.maxHeight = ''; const tr = tipEl.getBoundingClientRect(), lim = r.top - 8 - bh - 8; if (tr.bottom > lim) tipEl.style.maxHeight = Math.max(110, Math.round(lim - tr.top)) + 'px'; }
    return;
  }
  const tipBot = (narrow() && tipEl && !tipEl.hidden) ? tipEl.getBoundingClientRect().bottom + 6 : 8;
  b.style.left = cx + 'px';
  if (r.top - 8 - bh >= tipBot) {
    b.style.top = (r.top - 8) + 'px';
  } else {
    b.classList.add('below');
    b.style.top = Math.min(innerHeight - bh - 8, r.bottom + 8) + 'px';
  }
}
function closeBubble() {
  $('#bubble').hidden = true; { const t = $('#cardTip'); if (t) t.style.maxHeight = ''; }
  bubbleFor = null; bubbleOpts = [];
  clearSel();
}

/* ---------- 對戰表情 ---------- */
const EMOTES = [
  { id: '01', who: '不愁吃穿哥', text: '就這？' },
  { id: '02', who: '很熟哥',     text: '早就安排好了' },
  { id: '03', who: '旅遊哥',     text: '先走一步～' },
  { id: '04', who: '無腦哥',     text: '氣死我了！' },
  { id: '05', who: '行銷哥',     text: '讚啦！' },
  { id: '06', who: 'EMO哥',      text: '好累喔…' },
  { id: '07', who: '健身哥',     text: '還差得遠！' },
  { id: '08', who: '吉他哥',     text: '下一首 BGM！' },
  { id: '09', who: '善後哥',     text: '看我秀你一把' },
  { id: '10', who: '處理一下哥', text: '處理一下，結案' },
  { id: '11', who: '嘴炮哥',     text: '哈哈哈哈！' },
  { id: '12', who: '炮灰哥',     text: '又他媽是我輸' },
];
const EMOTE_MAP = Object.fromEntries(EMOTES.map(e => [e.id, e]));
const EMO_MUTE_KEY = 'fwduel-emote-mute';
let emoMute = false;
try { emoMute = localStorage.getItem(EMO_MUTE_KEY) === '1'; } catch (e) { }
let emoCoolUntil = 0, emoCoolT = 0, lastOppEmoteAt = 0;
const emoTimers = [{ a: 0, b: 0, c: 0 }, { a: 0, b: 0, c: 0 }];
let aiEmo = { total: 0, lastTurn: -1, pLow: false, aLow: false, stAt: 0 };

function updateEmoMuteBtn() {
  const b = $('#bEmoMute'); if (!b) return;
  b.classList.toggle('on', emoMute);
  b.textContent = emoMute ? '已關閉對方表情（點此開啟）' : '關閉對方表情';
}
function closeEmoPanel() {
  const p = $('#emoPanel'), b = $('#bEmote');
  if (p) p.hidden = true;
  if (b) { b.setAttribute('aria-expanded', 'false'); b.classList.remove('on'); }
}
function placeEmoPanel() {
  const p = $('#emoPanel'), b = $('#bEmote');
  if (!p || p.hidden || !b) return;
  const r = b.getBoundingClientRect();
  if (!r.width) return;
  const pw = p.offsetWidth || Math.min(372, innerWidth - 12);
  const ph = p.offsetHeight || 280;
  const left = Math.max(6, Math.min(innerWidth - pw - 6, r.left + r.width / 2 - pw / 2));
  const top = Math.max(8, Math.min(innerHeight - ph - 8, r.top - ph - 10));
  p.style.left = left + 'px'; p.style.top = top + 'px';
}
function placeEmote(side) {
  const bub = side === 0 ? $('#emoMe') : $('#emoOpp');
  const pl = side === 0 ? $('#plate0') : $('#plate1');
  if (!bub || !pl || !bub.classList.contains('show')) return;
  const r = pl.getBoundingClientRect();
  if (!r.width) return;
  const bw = bub.offsetWidth || 120, bh = bub.offsetHeight || 120;
  const left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2));
  const top = side === 0
    ? Math.max(8, r.top - bh - 8)
    : Math.min(innerHeight - bh - 8, r.bottom + 8);
  bub.style.left = left + 'px'; bub.style.top = top + 'px';
}
function clearEmoteBubble(side) {
  const t = emoTimers[side]; clearTimeout(t.a); clearTimeout(t.b); clearTimeout(t.c);
  const bub = side === 0 ? $('#emoMe') : $('#emoOpp');
  if (bub) { bub.classList.remove('show', 'in', 'hold', 'out'); bub.innerHTML = ''; }
}
function showEmote(side, id) {
  const em = EMOTE_MAP[id]; if (!em) return;
  if (side === 1 && emoMute) return;
  const bub = side === 0 ? $('#emoMe') : $('#emoOpp'); if (!bub) return;
  clearEmoteBubble(side);
  bub.innerHTML = '<img src="emo_' + em.id + '.webp' + CV + '" alt="' + em.who + '"><b>' + em.text + '</b>';
  bub.classList.add('show');
  placeEmote(side);
  void bub.offsetWidth;
  bub.classList.add('in');
  if (window.FWSND) FWSND.sfx('click', { rate: 1.15 });
  const t = emoTimers[side];
  t.a = setTimeout(() => { bub.classList.remove('in'); bub.classList.add('hold'); }, 250);
  t.b = setTimeout(() => { bub.classList.remove('hold'); bub.classList.add('out'); }, 2250);
  t.c = setTimeout(() => { clearEmoteBubble(side); }, 2560);
}
function startEmoCooldown() {
  const b = $('#bEmote'); if (!b) return;
  emoCoolUntil = Date.now() + 3000;
  b.classList.remove('cool');
  void b.offsetWidth;
  b.classList.add('cool');
  clearTimeout(emoCoolT);
  emoCoolT = setTimeout(() => { emoCoolUntil = 0; b.classList.remove('cool'); }, 3000);
}
function sendEmote(id) {
  if (!EMOTE_MAP[id] || Date.now() < emoCoolUntil) return;
  closeEmoPanel();
  showEmote(0, id);
  startEmoCooldown();
  if (MODE === 'host' || MODE === 'guest') send({ t: 'emote', id });
}
function aiMaybeEmote(prob, ids) {
  if (MODE !== 'ai' || !V || V.over) return;
  const turn = V.turn || 0;
  if (aiEmo.total >= 6 || aiEmo.lastTurn === turn) return;
  if (Math.random() >= prob) return;
  aiEmo.total++; aiEmo.lastTurn = turn;
  const id = ids[Math.floor(Math.random() * ids.length)];
  const s = SESSION;
  setTimeout(() => {
    if (s === SESSION && MODE === 'ai' && V && !V.over && $('#game').classList.contains('on')) showEmote(1, id);
  }, 600 + Math.random() * 600);
}
function emoReset() {
  closeEmoPanel();
  clearEmoteBubble(0); clearEmoteBubble(1);
  clearTimeout(emoCoolT); emoCoolUntil = 0; lastOppEmoteAt = 0;
  const b = $('#bEmote'); if (b) b.classList.remove('cool', 'on');
  aiEmo = { total: 0, lastTurn: -1, pLow: false, aLow: false, stAt: 0 };
}
(function initEmotes() {
  const p = $('#emoPanel'), b = $('#bEmote');
  if (p) {
    p.innerHTML = '<div class="emogrid">' + EMOTES.map(e =>
      '<button type="button" class="emoitem" data-emo="' + e.id + '" title="' + e.who + '：' + e.text + '">' +
        '<img src="emo_' + e.id + '.webp' + CV + '" alt="" loading="lazy" decoding="async">' +
        '<span>' + e.text + '</span>' +
      '</button>'
    ).join('') + '</div><button type="button" class="emomute" id="bEmoMute"></button>';
    p.addEventListener('click', ev => {
      ev.stopPropagation();
      const it = ev.target.closest('[data-emo]');
      if (it) { sendEmote(it.dataset.emo); return; }
      if (ev.target.closest('#bEmoMute')) {
        emoMute = !emoMute;
        try { localStorage.setItem(EMO_MUTE_KEY, emoMute ? '1' : '0'); } catch (e) { }
        if (emoMute) clearEmoteBubble(1);
        updateEmoMuteBtn();
      }
    });
    updateEmoMuteBtn();
  }
  if (b) {
    b.addEventListener('click', ev => {
      ev.stopPropagation();
      if (Date.now() < emoCoolUntil) return;
      if (!p) return;
      const open = p.hidden;
      p.hidden = !open;
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
      b.classList.toggle('on', open);
      if (open) placeEmoPanel();
    });
  }
})();

/* ---------- 特效 ---------- */
/* 卡片落到戰場：衝擊波、光環與塵土（畫在卡片所在的格子裡，跟著棋盤透視） */
function landFx(card, kind) {
  const z = card.closest('.zone') || card.closest('.pile'); if (!z) return;
  const f = document.createElement('div'); f.className = 'landfx ' + kind; f.innerHTML = '<div class="lr"></div><div class="lr lr2"></div><div class="lf"></div>';
  for (let k = 0; k < 10; k++) { const d = document.createElement('div'); d.className = 'ld'; d.style.setProperty('--a', (k * 36 + Math.random() * 20) + 'deg'); d.style.setProperty('--r', (0.9 + Math.random() * 0.7).toFixed(2)); f.appendChild(d); }
  z.appendChild(f); setTimeout(() => f.remove(), 1100);
}
/* 起手 5 張：雙方輪流從牌組發到手上 */
async function dealOpening(T) {
  if (D3()) { for (let k = 0; k < 5; k++) for (const s of [0, 1]) { PRE.dealt[s]++; render(); sfx('draw'); await wait(110 * T + 20); } await wait(420 * T); return; }
  for (let k = 0; k < 5; k++) for (const s of [0, 1]) {
    const dk = document.querySelector('#p' + s + ' .deck'); if (!dk) continue;
    const a = rectOf(dk), tg = s === 0 ? { x: innerWidth / 2, y: innerHeight - 60 } : rectOf($('#h1'));
    const f = node('fly', a.l, a.t); f.style.width = a.w + 'px'; f.style.height = a.h + 'px'; f.style.backgroundImage = BACK(s);
    const an = track(f.animate([{ transform: 'none' }, { transform: 'translate(' + (tg.x - a.x) + 'px,' + (tg.y - a.y) + 'px) scale(1.3) rotate(' + (s === 0 ? 8 : -8) + 'deg)', opacity: .25 }], { duration: 260 * T + 60, easing: 'ease-in' }));
    an.finished.then(() => { f.remove(); PRE.dealt[s]++; render(); }).catch(() => f.remove());
    await wait(90 * T + 20);
  }
  await wait(320 * T);
}
/* 決鬥開始：牌組從空中落到牌組區 */
async function deckDrop(side, T) {
  if (D3()) { await B3D.deckDrop(side); PRE.dropped[side] = true; render(); haptic(10); await wait(200 * T); return; }
  const pile = document.querySelector('#p' + side + ' .deck'); if (!pile) return;
  const a = rectOf(pile);
  const f = node('deckfly' + (side ? ' opp' : ''), a.l, a.t); f.style.width = a.w + 'px'; f.style.height = a.h + 'px';
  if (side === 1) f.style.setProperty('--back', BACK(1));
  f.innerHTML = '<div></div><div></div><div></div><div></div><div></div><div></div>';
  const up = side ? 1 : -1, dist = Math.min(innerHeight * .5, 420);
  await track(f.animate([
    { transform: 'translate(' + (side ? -60 : 60) + 'px,' + (up * -dist) + 'px) scale(2.6) rotate(' + (side ? 160 : -200) + 'deg)', opacity: 0, filter: 'brightness(2.5)' },
    { opacity: 1, offset: .35 },
    { transform: 'translate(0,-6px) scale(1.08) rotate(' + (side ? 180 : 0) + 'deg)', filter: 'brightness(1.6)', offset: .86 },
    { transform: 'rotate(' + (side ? 180 : 0) + 'deg)', filter: 'none' }
  ], { duration: 620 * T + 120, easing: 'cubic-bezier(.55,0,.75,.55)' })).finished.catch(() => { });
  PRE.dropped[side] = true; render(); const np = document.querySelector('#p' + side + ' .deck'); if (np) landFx(np, 'deck');
  const st = $('#stage'); if (st) { st.classList.remove('shake'); void st.offsetWidth; st.classList.add('shake'); }
  const ring = node('deckring', a.x, a.y); ring.style.setProperty('--w', a.w * 4 + 'px'); setTimeout(() => ring.remove(), 900);
  setTimeout(() => f.remove(), 60);
  await wait(380 * T);
}
function rectOf(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top }; }
function elOf(u) { return u ? document.querySelector('#plane [data-u="' + u + '"]') : null; }
function node(cls, x, y, html) { const n = document.createElement('div'); n.className = cls; if (x != null) { n.style.left = x + 'px'; n.style.top = y + 'px'; } if (html != null) n.innerHTML = html; $('#fx').appendChild(n); return n; }
function sideCenter(mine) { const r = $('#plane').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * (mine ? .72 : .3) }; }
function vfx(name, x, y, w, h, cls, ms, rot, before) {
  const n = document.createElement('div'); n.className = 'vfx ' + cls; n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.width = w + 'px'; n.style.height = h + 'px';
  n.style.backgroundImage = 'url(vfx_' + name + '.webp)'; if (rot != null) n.style.rotate = rot + 'rad';
  const f = $('#fx'); if (before && before.parentNode === f) f.insertBefore(n, before); else f.appendChild(n);
  n.style.animationDuration = Math.max(120, ms - 100) + 'ms';
  setTimeout(() => n.remove(), ms); return n;
}
function shatter(el) {
  const r = el.getBoundingClientRect(); const bg = el.style.backgroundImage; if (!bg || r.width < 4) return;
  const cols = 3, rows = 4, w = r.width / cols, h = r.height / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const s = node('shard'); s.style.cssText += 'left:' + (r.left + i * w) + 'px;top:' + (r.top + j * h) + 'px;width:' + w + 'px;height:' + h + 'px;background-image:' + bg + ';background-size:' + r.width + 'px ' + r.height + 'px;background-position:' + (-i * w) + 'px ' + (-j * h) + 'px';
    const dx = (i - 1) * (40 + Math.random() * 60), dy = (j - 1.5) * (30 + Math.random() * 50) + 30, rot = (Math.random() - .5) * 220;
    s.animate([{ transform: 'none', opacity: 1, filter: 'brightness(2.2)' }, { transform: 'translate(' + dx + 'px,' + dy + 'px) rotate(' + rot + 'deg) scale(.6)', opacity: 0, filter: 'brightness(1)' }], { duration: 650, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }).onfinish = () => s.remove();
  }
  el.style.visibility = 'hidden';
}
function countLP(el, from, to, ms) {
  return new Promise(res => { const t0 = performance.now(); const f = t => { const k = SKIP ? 1 : Math.min(1, (t - t0) / ms); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
}
/* 卡片放大時從哪裡飛出：場上、手牌，或對手手牌 */
function showSource(e) {
  const me = V ? V.me : 0;
  let el = e.u ? (elOf(e.u) || document.querySelector('#h0 [data-u="' + e.u + '"]')) : null;
  if (!el && e.p !== me) { const hs = $('#h1').children; el = hs.length ? hs[Math.floor(hs.length / 2)] : null; }
  if (!el && e.p === me) el = $('#h0');
  return el;
}
FWFX.init({ T: TT, big: BIGON, fxq: () => FXQ, haptic, BG, me: () => V ? V.me : 0, center: sideCenter, vfx, countLP, wait, track, skipping: () => SKIP, sfx: (n, o) => { if (!FAST && window.FWSND) FWSND.sfx(n, o); }, duck: (l, s) => window.FWSND && FWSND.duck(l, s) });
function banner(cls, big, small, ms) { const b = $('#banner'); b.className = cls; b.dataset.t = big; b.innerHTML = '<span><b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</span>'; void b.offsetWidth; b.classList.add('on'); return wait(ms); }
/* 落位動效（移植自 Codex 版 Shift Duel 的 landing）：卡片從手牌浮起、邊飛邊翻面、前傾放大後收回落進格子；
   格子下方符文環旋轉、淡光柱，落地瞬間火花與衝擊環。翻面用 2D 壓扁換面，iPhone Safari 也穩定。 */
function zoneNode(p, zt, i) {
  const me = V ? V.me : 0, s = p === me ? 0 : 1;
  return document.querySelector('#' + (zt === 'mz' ? 'm' : 's') + s + ' .zone[data-zi="' + i + '"]');
}
function findZone(view, u) {
  if (!view || !view.pl || !u) return null;
  for (let p = 0; p < view.pl.length; p++) for (const zt of ['mz', 'sz']) {
    const i = (view.pl[p][zt] || []).findIndex(c => c && c.u === u);
    if (i >= 0) return { p, zt, i, c: view.pl[p][zt][i] };
  }
  return null;
}
async function codexLand(o) {
  const T = o.T || 1, tr = o.tr, mine = !o.opp;
  const dur = Math.max(260, Math.round((o.dur || 575) * Math.min(1.6, T)));
  const cw = tr.w * .94, ch = tr.h * .96;
  const sr = o.src || { x: tr.x, y: mine ? tr.y + ch * 3 : tr.y - ch * 3, w: cw };
  const col = o.special ? 'gold' : mine ? 'cyan' : 'pink';
  const w = node('land28' + (mine ? '' : ' opp'), tr.x, tr.y, '<div class="li"><div class="lf"></div><div class="lb"></div></div>');
  w.style.width = cw + 'px'; w.style.height = ch + 'px';
  const li = w.firstChild, lf = li.children[0], lb = li.children[1];
  lb.style.backgroundImage = o.back || BACK(mine ? 0 : 1);
  lf.style.backgroundImage = o.face || lb.style.backgroundImage;
  const N = 16, kf = [], kfIn = [], kfB = [], dx0 = sr.x - tr.x, dy0 = sr.y - tr.y;
  const s0 = o.srcIsCard ? Math.max(.6, Math.min(1.6, (sr.w || cw) / cw)) : 1.15;
  const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let k = 0; k <= N; k++) {
    const t = k / N, l = sm(t / .74), h = Math.sin(Math.PI * t);
    const x = dx0 * (1 - l), y = dy0 * (1 - l) - ch * .55 * h;
    const sc = (s0 + (1 - s0) * l) * (1 + .43 * h + .32 * (1 - l));
    const rx = (mine ? 1 : -1) * h * 30, rz = (o.def ? 90 * l : 0) + (1 - l) * (mine ? -10 : 10);
    kf.push({ offset: t, transform: 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) perspective(600px) rotateX(' + rx.toFixed(1) + 'deg) rotate(' + rz.toFixed(1) + 'deg) scale(' + sc.toFixed(3) + ')' });
    const flip = Math.cos(Math.PI * (1 - l));
    kfIn.push({ offset: t, transform: 'scaleX(' + Math.max(.04, Math.abs(flip)).toFixed(3) + ')' });
    kfB.push({ offset: t, opacity: flip < 0 ? 1 : 0, easing: 'step-end' });
  }
  const rune = vfx('magic', tr.x, tr.y, cw * 2.5, cw * 2.5, 'v-runering ' + col, dur + 120, null, w);
  rune.style.setProperty('--rd', dur + 'ms');
  const beam = vfx('pillar', tr.x, tr.y + ch * .45, cw * 1.6, ch * 1.9, 'v-pillar v-soft ' + col, dur + 120, null, w);
  beam.style.setProperty('--d', dur + 'ms');
  let fired = false;
  const tm = setTimeout(() => {
    fired = true; if (SKIP) return;
    FWFX.sparks(tr.x, tr.y, 14, col, Math.max(tr.w, tr.h) * 1.2);
    FWFX.ring(tr.x, tr.y, Math.max(tr.w, tr.h) * 2.1, col, 420);
    if (o.onImpact) o.onImpact();
  }, dur * .56);
  try {
    await Promise.all([
      track(w.animate(kf, { duration: dur, easing: 'linear', fill: 'forwards' })).finished.catch(() => { }),
      track(li.animate(kfIn, { duration: dur, easing: 'linear', fill: 'forwards' })).finished.catch(() => { }),
      track(lb.animate(kfB, { duration: dur, fill: 'forwards' })).finished.catch(() => { })
    ]);
  } finally {
    if (!fired) { clearTimeout(tm); if (o.onImpact) o.onImpact(); }
    w.remove();
  }
}
async function fastSummonFly(e, nextView, T) {
  const me = V ? V.me : 0;
  let zIdx = -1;
  if (nextView && nextView.pl && nextView.pl[me]) {
    zIdx = nextView.pl[me].mz.findIndex(c => c && c.u === e.u);
  }
  const m0 = $('#m0');
  const tzEl = (m0 && zIdx >= 0 && m0.children[zIdx]) ? m0.children[zIdx] : null;
  if (!tzEl) return false;
  const srcEl = document.querySelector('#h0 [data-u="' + e.u + '"]');
  const sr = srcEl ? rectOf(srcEl) : (LAST_HAND_SRC && LAST_HAND_SRC.u === e.u && performance.now() - LAST_HAND_SRC.t < 4000 ? LAST_HAND_SRC.rect : null);
  const tr = rectOf(tzEl);
  if (!tr.w) return false;
  const from = sr || { x: innerWidth / 2, y: innerHeight - 60, w: tr.w * 1.15, h: tr.h * 1.15, l: innerWidth / 2 - tr.w / 2, t: innerHeight - 100 };
  if (srcEl) srcEl.style.visibility = 'hidden';
  const def = !!(nextView.pl[me].mz[zIdx] && nextView.pl[me].mz[zIdx].pos === 'def');
  await codexLand({ tr, src: from, srcIsCard: !!sr, face: BG(e.i), def, T, onImpact: () => { sfx('summon'); haptic(8); } });
  SKIP_ENTER_U = e.u;
  await wait(Math.round(60 * Math.min(1.1, T)));
  return true;
}
/* 3D 模式：對手發動時，卡名與效果顯示在對手名牌下方（不擋戰場中央），左側卡片資訊欄同步顯示這張卡；點一下或時間到就繼續 */
async function b3dCaption(i, dur) {
  const d = D[i] || {}; if (!d.name) { await wait(700); return; }
  const el = document.createElement('div'); el.id = 'b3dCap';
  el.innerHTML = '<b></b><span></span><i>點一下畫面繼續</i>';
  el.querySelector('b').textContent = d.name; el.querySelector('span').textContent = TXT[i] || '';
  const pr = $('#plate1').getBoundingClientRect();
    try { if (!narrow()) inspect({ i }); } catch (e) { }
  document.body.appendChild(el);
  let done; const tap = new Promise(r => { done = r; }); const h = () => done();
  setTimeout(() => addEventListener('pointerdown', h, { once: true }), 400);
  await Promise.race([wait(dur), tap]); removeEventListener('pointerdown', h);
  el.classList.add('out'); setTimeout(() => el.remove(), 220);
}
// 3D：對手每個動作（出勤、發動、蓋放、宣告攻擊）之間至少隔「對手出招速度」設定的秒數（預設 2.5 秒），跟 2D 版一樣讓玩家看得清楚
let oppLastAct = 0;
async function oppPace() {
  if (FAST || SKIP) { oppLastAct = 0; return; }
  const w = oppLastAct + OPPSEC * 1000 - Date.now();
  if (w > 0) await wait(Math.min(w, OPPSEC * 1000));
  oppLastAct = Date.now();
}
async function play(e, nextView) {
  const me = V ? V.me : 0; const T = TT();
  if (D3() && MODE !== 'spectate' && (e.t === 'show' || e.t === 'set' || e.t === 'atk')) {
    const own = e.t === 'set' ? ((findZone(nextView, e.u) || {}).p) : e.p;
    if (own != null && own !== me) await oppPace();
  }
  if (e.t === 'turn') oppLastAct = 0;
  switch (e.t) {
    case 'log': {
      const msg = (MODE === 'spectate' && /^你抽到\s/.test(e.m)) ? ((V ? V.names[0] : '玩家一') + ' 抽了 1 張卡') : e.m;
      addLog(msg); if (/無效/.test(msg) && !FAST) await FWFX.stamp('無效'); if (V && sayable(msg)) await say(msg, T); break;
    }
    case 'start': sfx('start'); if (PRE.on && D3()) await B3D.intro(); if (PRE.on) { await deckDrop(1, T); PRE.dropped[1] = true; await deckDrop(0, T); PRE.dropped[0] = true; await wait(200 * T); await dealOpening(T); PRE.on = false; render(); } await banner('start', '決鬥開始', '', 1100 * T); aiMaybeEmote(.5, ['05']); break;
    case 'turn': sfx(e.p === me ? 'turn' : 'turn_opp'); await banner(e.p === me ? '' : 'opp', MODE === 'spectate' ? ((V ? V.names[e.p] : (e.p === 0 ? '玩家一' : '玩家二')) + ' 的回合') : (e.p === me ? '你的回合' : '對手的回合'), '', 950 * T); if (!FAST) await FWFX.phase('draw', e.p === me); break;
    case 'show': {
      const opp = MODE === 'spectate' ? false : (e.p !== me), dd = D[e.i] || {};
      if (opp && e.k === 'act' && (dd.kind === 's' || dd.kind === 't')) aiEmo.stAt = Date.now();
      if (D3()) {
        // 3D：出勤／反轉是卡片飛進格子；發動是卡片在場上浮起、法陣與光柱（不再用中央大卡與魔法陣）
        if (e.k === 'sum' || e.k === 'flip') {
          // 出勤音效的最強音約在 0.6 秒，剛好對上卡片落地；反轉的翻面聲由 3D 動畫自己播
          if (e.k === 'sum') sfx(e.big && BIGON() ? 'summon_big' : 'summon');
          if (!FAST) await B3D.place(e.u, nextView, { big: e.k === 'sum' && e.big && BIGON() });
          break;
        }
        sfx(dd.kind === 't' ? 'trap' : dd.kind === 's' ? 'spell' : 'declare', dd.kind === 'm' ? { vol: .8 } : null);
        if (FAST) break;
        // 對手發動：說明框照常顯示，但卡片不等說明框，浮起後馬上落回定點；說明框留著讓玩家看完
        const cap = opp ? b3dCaption(e.i, OPPSEC * 1000) : null;
        await B3D.actStart(e, nextView);
        await wait(560 * T);
        await B3D.actEnd();
        if (cap) await cap;
        break;
      }
      if (!D3() && !opp && e.k === 'sum' && !e.big && !e.sp && !FAST) {
        const flew = await fastSummonFly(e, nextView, T);
        if (flew) break;
      }
      if (!D3() && e.k === 'sum' && e.big && !FAST) await FWFX.gate(opp, e.i);
      sfx(e.k === 'act' ? (dd.kind === 't' ? 'trap' : dd.kind === 's' ? 'spell' : 'spell') : e.k === 'flip' ? 'place' : (e.big ? 'place' : 'summon'), e.k === 'flip' ? { rate: .85 } : null);
      if (e.k === 'flip') sfx('summon', { delay: .12 });
      // the opponent's card stays up longer, with its effect text, so it can be read; tap anywhere to continue early
      const dur = opp ? (FAST ? 900 : OPPSEC * 1000) : 820 * T;
      const cap = opp && !FAST && dd.name ? '<div class="st"><b>' + dd.name + '</b>' + (TXT[e.i] ? '<span>' + TXT[e.i].replace(/\n/g, '<br>') + '</span>' : '') + '<i>點一下畫面繼續</i></div>' : '';
      const w = node('showwrap' + (opp ? ' opp long' : '') + (IS_TOK(e.i) ? ' tok' : ''), null, null, '<div class="sr"></div><div class="sc"></div><div class="sl">' + (e.k === 'sum' ? '出勤' : e.k === 'flip' ? '反轉' : '發動') + '</div>' + cap);
      w.style.setProperty('--sd', dur + 'ms');
      w.querySelector('.sc').style.backgroundImage = BG(e.i);
      if (!FAST) FWFX.enhanceShow(w, e, showSource(e));
      { const r = w.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, d = D[e.i] || {};
        if (e.k === 'act') vfx(d.kind === 't' ? 'trap' : 'magic', cx, cy, r.width * 3.3, r.width * 3.3, 'v-spin', 1300 * T + 200, null, w);
        else vfx('pillar', cx, r.bottom + r.height * .1, r.width * 1.5, r.height * 2.1, 'v-pillar', 1000 * T + 200, null, w); }
      if (opp) { let done; const tap = new Promise(r => { done = r; }); const h = () => done(); setTimeout(() => addEventListener('pointerdown', h, { once: true }), 500);
        await Promise.race([wait(dur), tap]); removeEventListener('pointerdown', h);
        w.classList.add('out'); await wait(220); } else await wait(dur);
      w.remove();
      if (e.k === 'act' && !FAST && !D3()) { const fe = elOf(e.u); if (fe && fe.closest('.zone.sz')) { fe.classList.remove('lift'); void fe.offsetWidth; fe.style.setProperty('--lt', (1100 * T) + 'ms'); fe.classList.add('lift'); landFx(fe, 'act'); setTimeout(() => fe.classList.remove('lift'), 1150 * T); await wait(650 * T); } }
      break;
    }
    case 'draw': {
      if (FAST) break;
      if (D3()) { sfx('draw'); break; } sfx('draw'); const dk = document.querySelector((e.p === me ? '#p0' : '#p1') + ' .deck'); if (!dk) break;
      const a = rectOf(dk), tg = e.p === me ? { x: innerWidth / 2 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--aL')) - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--aR'))) / 2, y: innerHeight - 60 } : rectOf($('#h1'));
      const f = node('fly', a.l, a.t); f.style.width = a.w + 'px'; f.style.height = a.h + 'px'; f.style.backgroundImage = BACK(e.p === me ? 0 : 1);
      await track(f.animate([{ transform: 'none' }, { transform: 'translate(' + (tg.x - a.x) + 'px,' + (tg.y - a.y) + 'px) scale(1.3) rotate(' + (e.p === me ? 8 : -8) + 'deg)', opacity: .2 }], { duration: 320, easing: 'ease-in' })).finished.catch(() => { });
      f.remove(); break;
    }
    case 'mats': { const els = (e.us || []).map(u => elOf(u)); if (!FAST) await FWFX.materials(e, els); break; }
    case 'phase': if (!FAST) await FWFX.phase(e.ph, e.p === me); break;
    case 'set': {
      if (!D3()) sfx('place');   // 3D：蓋放聲在卡片落地時才播
      if (FAST || SKIP) break;
      if (D3()) { await B3D.place(e.u, nextView); break; }
      const zf = findZone(nextView, e.u); if (!zf) break;
      if (findZone(V, e.u)) {
        // 場上的卡翻成裏側：原地壓扁翻面
        const fe = elOf(e.u); if (fe) await track(fe.animate([{ scale: '1 1' }, { scale: '.05 1.05', offset: .5 }, { scale: '1 1' }], { duration: Math.round(220 * T), easing: 'ease-in-out' })).finished.catch(() => { });
        break;
      }
      const tz = zoneNode(zf.p, zf.zt, zf.i); if (!tz) break;
      const tr = rectOf(tz); if (!tr.w) break;
      const mine = zf.p === me;
      const hc = mine ? document.querySelector('#h0 [data-u="' + e.u + '"]') : null;
      const src = hc ? rectOf(hc) : (mine ? (LAST_HAND_SRC && LAST_HAND_SRC.u === e.u ? LAST_HAND_SRC.rect : null) : null) || rectOf($(mine ? '#h0' : '#h1'));
      if (hc) hc.style.visibility = 'hidden';
      await codexLand({ tr, src, srcIsCard: !!hc, opp: !mine, def: zf.zt === 'mz', T });
      SKIP_ENTER_U = e.u;
      break;
    }
    case 'atk': {
      if (D3()) { if (!FAST) await B3D.declare(e.a, e.b); break; }
      const a = elOf(e.a); if (!a) break; const b = elOf(e.b);
      const rb = b ? rectOf(b) : rectOf($(e.p === me ? '#plate1 .hex' : '#plate0 .hex'));
      if (FAST) break;
      const ac = findCard(e.a); await FWFX.declare(a, rb, ac ? ac.atk : null, e.p === me); break;
    }
    case 'clash': {
      // 3D：衝刺、命中、擋下的聲音跟著動畫播（原本錯用了「進入戰鬥階段」的音效）
      if (D3()) { const bc3 = e.b ? findCard(e.b) : null, def3 = !!(bc3 && bc3.pos === 'def'); await B3D.clash(e.a, e.b, { def: def3, block: def3 && e.av != null && e.dv != null && e.av <= e.dv }); break; }
      const a = elOf(e.a), b = elOf(e.b);
      if (!a) { if (b) { const r = rectOf(b); const n = node('burst', r.x, r.y); await wait(300 * T); n.remove(); } break; }
      const mine = !a.closest('.side-opp'), bc = findCard(e.b);
      const tr = b ? null : rectOf($(mine ? '#plate1 .hex' : '#plate0 .hex'));
      if (FAST) { const r = b ? rectOf(b) : tr; const n = node('burst', r.x, r.y); await wait(200); n.remove(); break; }
      await FWFX.strike(a, b, tr, { mine, direct: !e.b, def: !!(e.b && bc && bc.pos === 'def'), av: e.av, dv: e.dv });
      break;
    }
    case 'boom': {
      standBreak(e.u); const b = elOf(e.u); const bc = findCard(e.u);
      if (b) {
        const isOpp = !!b.closest('.side-opp');
        if (isOpp) { const atk = bc && bc.atk != null ? bc.atk : (bc && D[bc.i] && D[bc.i].kind === 'm' ? D[bc.i].atk : 0); if (atk >= 2000) aiMaybeEmote(.4, ['04', '12']); }
        else if (Date.now() - aiEmo.stAt < 12000) aiMaybeEmote(.3, ['02', '10']);
        if (D3()) { await B3D.boom(e.u); break; }
        const r = rectOf(b); const sz = Math.max(r.w, r.h) * 2.4; vfx('burst', r.x, r.y, sz, sz, 'v-burst', 700 * T + 100); const n = node('burst', r.x, r.y); if (!FAST) FWFX.destroy(r, document.querySelector((isOpp ? '#p1' : '#p0') + ' .pile.gy')); shatter(b); await wait(380 * T); n.remove();
      }
      break;
    }
    case 'dmg': case 'heal': {
      const s = e.p === me ? 0 : 1; const el = $('#lp' + s); const pl = $('#plate' + s);
      const curLP = +el.textContent || 0;
      if (e.t === 'dmg') {
        const nextLP = Math.max(0, curLP - e.n);
        if (s === 0 && e.n >= 2000) aiMaybeEmote(.5, ['11', '01']);
        if (s === 0 && !aiEmo.pLow && nextLP < 2000 && nextLP > 0) { aiEmo.pLow = true; aiMaybeEmote(.4, ['03']); }
        if (s === 1 && !aiEmo.aLow && nextLP < 2000 && nextLP > 0) { aiEmo.aLow = true; aiMaybeEmote(.4, ['06']); }
      }
      if (FAST) { await countLP(el, curLP, Math.max(0, curLP + (e.t === 'dmg' ? -e.n : e.n)), 250); break; }
      await FWFX.damage(s, e.n, el, pl, e.t === 'heal'); break;
    }
    case 'link': {
      const st = $('#chainStack'); const x = document.createElement('div'); x.className = 'cl' + (e.p === me ? '' : ' o'); x.style.backgroundImage = BG(e.i); x.innerHTML = '<b>' + e.n + '</b>'; st.appendChild(x); chainEls[e.n] = x;
      CHAIN_LIST[e.n] = { i: e.i, p: e.p }; CHAIN_TOP = Math.max(CHAIN_TOP, e.n);
      if (D3()) { if (!FAST) { B3D.chainLink(e.n, e.i, e.p); if (e.n >= 2) await wait(420 * T); } break; }
      if (e.n >= 2 && !FAST) { const done = await FWFX.chainLink(e.n, CHAIN_LIST); if (!done) { sfx('chain'); const c = sideCenter(e.p === me); vfx('chain', c.x, c.y + 10, Math.min(innerWidth * .8, 620), Math.min(innerWidth * .8, 620) / 4, 'v-chain', 800 * T + 100); const n = node('cnum', c.x, c.y, e.n); await wait(700 * T); n.remove(); } }
      break;
    }
    case 'res': {
      if (!CHAIN_LIST[e.n] && e.i) CHAIN_LIST[e.n] = { i: e.i, p: e.p };
      if (D3()) { if (!FAST) await B3D.chainRes(e.n); const x3 = chainEls[e.n]; if (x3) x3.remove(); delete chainEls[e.n]; delete CHAIN_LIST[e.n]; break; }
      if (!FAST) await FWFX.chainResolve(e.n, CHAIN_LIST, CHAIN_TOP);
      if (CHAIN_TOP >= 2 && !BIGON()) sfx('chain_break', { vol: .6 });
      const x = chainEls[e.n]; if (x) { if (!FAST) FWFX.miniBreak(x); x.classList.add('res'); await wait(300 * T); x.remove(); delete chainEls[e.n]; }
      delete CHAIN_LIST[e.n]; break;
    }
    case 'chainEnd': if (window.B3D && B3D.chainEnd) B3D.chainEnd(); $('#chainStack').innerHTML = ''; chainEls = {}; CHAIN_LIST = {}; CHAIN_TOP = 0; FWFX.clearChain(); break;
  }
}
function sayable(m) {
  if (MODE === '' || !V) return false;
  if (/^──|^決鬥|^你抽到|抽了 1 張卡|^進入戰鬥階段/.test(m)) return false;
  const on = V.names[1 - V.me];
  return V.tp !== V.me || m.indexOf(on) >= 0;
}
let sayT = 0;
/* 手機直式：對手動作提示縮小，放在我方辭退區左邊的空白處，不擋場上 */
function dockSay(b) {
  b.classList.remove('dock'); b.style.left = b.style.top = b.style.width = '';
  if (!document.body.classList.contains('port')) return;
  const rm = document.querySelector('#p0 .pile'), bd = document.querySelector('#plane') || document.querySelector('#arena'), par = b.offsetParent;
  if (!rm || !bd || !par) return;
  const r = rm.getBoundingClientRect(), B = bd.getBoundingClientRect(), P = par.getBoundingClientRect();
  const L = Math.max(B.left, 0) + 10, W = r.left - 10 - L;
  if (W < 140 || !r.height) return;
  b.classList.add('dock');
  b.style.left = (L - P.left) + 'px'; b.style.width = W + 'px';
  b.style.top = (r.top + r.height / 2 - b.offsetHeight / 2 - P.top) + 'px';
}
async function say(m, T) {
  const on = V.names[1 - V.me]; const b = $('#oppSay');
  let t = m; if (t.indexOf(on + ' ') === 0) t = t.slice(on.length + 1);
  $('#osName').textContent = on; $('#osText').textContent = t; $('#osAv').textContent = on.slice(0, 1);
  b.hidden = false; dockSay(b); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  clearTimeout(sayT); sayT = setTimeout(() => { b.hidden = true; }, FAST ? 1500 : OPPSEC * 1400 + 600);
  // 3D 版：發話框只是提示，不擋後面的出牌動畫（框會自己停留一段時間再消失）
  await wait(FAST ? 300 : Math.max(300, OPPSEC * 440));
}
/* ---------- 佇列 ---------- */
function isDuelOver() { return !!((V && V.over) || (FINAL_V && FINAL_V.over) || (duel && duel.over)); }
function onDuelDecided(fv) {
  if (!fv || !fv.over || FINAL_V) return;
  FINAL_V = fv;
  if (MODE === 'replay' || MODE === 'spectate') return;
  if (MODE === 'host' && curMyDeck) send({ t: 'oppDeck', deck: curMyDeck });
  if (MODE === 'host' && specHost) {
    specEnded = { winner: fv.winner, turns: fv.turn, reason: fv.reason };
    specHost.sendEnd(specEnded);
  }
  if (!TUTOR && window.FWREPLAY && (MODE === 'ai' || MODE === 'host')) {
    FINAL_REC = FWREPLAY.finishRec({ winner: fv.winner, turns: fv.turn, reason: fv.reason });
    if (MODE === 'host' && FINAL_REC) send({ t: 'replay', rec: Object.assign({}, FINAL_REC, { viewMe: 1 }) });
  }
  if (!TUTOR && (MODE === 'ai' || MODE === 'host' || MODE === 'guest')) {
    const w = fv.winner, me = fv.me;
    saveResult(w < 0 ? 'draw' : w === me ? 'win' : 'lose', fv.reason, fv);
  }
}
function uiNotify(m) {
  if (m && m.view && m.view.over) onDuelDecided(m.view);
  Q.push({ t: 'sync', m, s: SESSION });
  pump();
}
function uiAsk(req) { return new Promise(res => { Q.push({ t: 'ask', req, res, s: SESSION }); pump(); }); }
/* 演出保險：單一段演出超過時間還沒結束，就直接略過並回報，避免畫面停住、看起來像電腦不動 */
let STUCK = 0;
function playSafe(e, nextView) {
  const lim = (FAST ? 4000 : Math.max(8000, OPPSEC * 1000 + 6000)) * (SPD > 1 ? SPD : 1); let t = 0;
  const guard = new Promise(r => { t = setTimeout(() => r('stuck'), lim); });
  return Promise.race([play(e, nextView).then(() => 'ok'), guard]).then(r => { clearTimeout(t); if (r === 'stuck') { STUCK++; const was = PLAYING; PLAYING = true; skipNow(); PLAYING = was; if (window.FWCloud && STUCK <= 3) FWCloud.reportError(new Error('演出卡住已自動略過：' + (e && e.t)), { where: 'stuck', ev: e && e.t, k: e && e.k, hidden: document.hidden }); } });
}
async function pump() {
  if (busy) return; busy = true; const my = SESSION;
  while (Q.length && my === SESSION) {
    const it = Q.shift(); if (it.s !== SESSION) continue;
    if (it.t === 'sync') {
      if (!V) { V = it.m.view; if (!FAST && it.m.ev.some(e => e.t === 'start')) PRE = { on: true, dropped: [false, false], dealt: [0, 0] }; render(); }
      for (const e of it.m.ev) { if (it.s !== SESSION) break; SKIP = false; PLAYING = true; clearTimeout(hintT); if (!FAST && e.t !== 'log') hintT = setTimeout(() => { if (!document.querySelector('#fx .showwrap.long')) skipHint(true); }, 650); try { await playSafe(e, it.m.view); } catch (err) { console.error(err); if (window.FWCloud) FWCloud.reportError(err, { where: 'play', ev: e && e.t }); } clearTimeout(hintT); skipHint(false); }
      PLAYING = false; SKIP = false;
      if (it.s !== SESSION) continue;
      V = it.m.view; render();
      if (TUTOR && window.FWTUTOR) FWTUTOR.view(V);
      if (V.over) showResult();
    } else {
      const a = await prompt(it.req);
      if (it.s === SESSION) it.res(a);
    }
  }
  if (my === SESSION) busy = false;
}
/* ---------- 提示 ---------- */
let modalMin = false, modalPillMeta = { title: '', prog: '' }, modalBgDown = false;
function updateModalPill() {
  const mp = $('#modalPill'); if (!mp) return;
  const lbl = '返回「' + (modalPillMeta.title || '選擇') + '」' + (modalPillMeta.prog || '');
  mp.innerHTML = '<i class="mp-spark">✦</i><span class="mp-txt">' + escHtml(lbl) + '</span><i class="mp-arr">▲</i>';
  mp.title = lbl;
  mp.setAttribute('aria-label', lbl);
}
function setModalMin(min) {
  if (!PROMPT || PROMPT.req.kind === 'idle' || PICK || ZPICK) return;
  const cs = $('#chainSheet');
  if (cs && !cs.hidden) return;
  modalMin = !!min;
  $('#modal').hidden = modalMin;
  const mp = $('#modalPill');
  if (mp) {
    if (modalMin) { updateModalPill(); mp.classList.remove('nudge'); mp.hidden = false; }
    else { mp.hidden = true; mp.classList.remove('nudge'); }
  }
  if (!modalMin) { closeBubble(); hideTip(true); }
}
function nudgePromptPill() {
  const mp = $('#modalPill');
  const csBox = $('#chainSheet.col .cs-box');
  const el = (mp && !mp.hidden) ? mp : csBox;
  if (!el) return;
  el.classList.remove('nudge');
  void el.offsetWidth;
  el.classList.add('nudge');
  clearTimeout(nudgePromptPill.t);
  nudgePromptPill.t = setTimeout(() => el.classList.remove('nudge'), 520);
}
if ($('#mMin')) $('#mMin').onclick = ev => { ev.stopPropagation(); haptic(8); setModalMin(true); };
if ($('#modal')) {
  $('#modal').addEventListener('pointerdown', ev => { modalBgDown = ev.target === $('#modal'); });
  $('#modal').addEventListener('click', ev => {
    if (modalBgDown && ev.target === $('#modal')) { modalBgDown = false; haptic(8); setModalMin(true); }
    else modalBgDown = false;
  });
}
if ($('#modalPill')) $('#modalPill').onclick = ev => { ev.stopPropagation(); haptic(8); setModalMin(false); };
function hideAll() { modalMin = false; modalBgDown = false; $('#modal').hidden = true; const mp = $('#modalPill'); if (mp) { mp.hidden = true; mp.classList.remove('nudge'); } $('#pickBar').hidden = true; $('#msheet').hidden = true; $('#phaseMenu').hidden = true; const cs = $('#chainSheet'); if (cs) { cs.hidden = true; cs.classList.remove('col'); cs.innerHTML = ''; } closeBubble(); hideTip(true); }
function answer(a) { if (!PROMPT) return; const p = PROMPT; PROMPT = null; PICK = null; ZPICK = null; hideAll(); render(); p.resolve(a); }
function fieldPick(req) { return req.kind === 'pick' && req.opts.length && req.opts.every(o => o.u && (o.loc === 'mz' || o.loc === 'sz') && elOf(o.u)); }
function zonePick(req) {
  ZPICK = { req, loc: req.loc === 'sz' ? 'sz' : 'mz', slots: new Set(req.opts.map(o => o.id)) };
  $('#pkTitle').textContent = req.title || '選擇放置的位置。';
  const b = $('#pkBtns'); b.innerHTML = '';
  if (req.cancel) {
    const c = document.createElement('button'); c.className = 'btn ghost'; c.textContent = '取消';
    c.onclick = () => { haptic(8); answer(null); };
    b.appendChild(c);
  }
  render();
  $('#pickBar').hidden = false;
}
function openChainSheet(req, cards) {
  const cs = $('#chainSheet'); if (!cs) return false;
  cs.classList.remove('col');
  const showI = req.kind === 'response' ? ((cards && cards[0] && cards[0].i) || req.show || req.card || 0) : (req.show || req.card || 0);
  const shortLbl = req.ribbon || RIB[req.kind] || '連鎖確認';
  cs.innerHTML =
    '<div class="cs-box">' +
      '<div class="cs-top"><div class="cs-ttl">' + escHtml(req.title || '連鎖確認') + '</div><div class="cs-col-lbl"><i>✦</i><span>返回「' + escHtml(shortLbl) + '」</span></div><button type="button" class="cs-tog" aria-label="收合查看戰場" title="收合查看戰場">▼</button></div>' +
      '<div class="cs-mid">' +
        (showI ? '<div class="cs-img' + (IS_TOK(showI) ? ' tok' : '') + '" style="background-image:' + BG(showI) + '" title="放大"></div>' : '') +
        '<div class="cs-btns"></div>' +
      '</div>' +
      '<div class="cs-hint">點空白處可收合查看戰場</div>' +
    '</div>';
  const box = cs.querySelector('.cs-box');
  const tog = cs.querySelector('.cs-tog');
  let csBgDown = false;
  const setCol = col => {
    cs.classList.toggle('col', !!col);
    tog.textContent = col ? '▲' : '▼';
    tog.setAttribute('aria-label', col ? '展開選擇' : '收合查看戰場');
    tog.title = col ? '展開選擇' : '收合查看戰場';
    if (box) box.classList.remove('nudge');
    if (!col) { closeBubble(); hideTip(true); }
  };
  tog.onclick = ev => {
    ev.stopPropagation();
    haptic(8);
    setCol(!cs.classList.contains('col'));
  };
  if (box) box.onclick = ev => {
    if (cs.classList.contains('col')) { ev.stopPropagation(); haptic(8); setCol(false); }
  };
  cs.onpointerdown = ev => { csBgDown = ev.target === cs && !cs.classList.contains('col'); };
  cs.onclick = ev => {
    if (csBgDown && ev.target === cs && !cs.classList.contains('col')) { csBgDown = false; haptic(8); setCol(true); }
    else csBgDown = false;
  };
  const im = cs.querySelector('.cs-img');
  if (im && showI) im.onclick = ev => { ev.stopPropagation(); zoom(showI); };
  const bx = cs.querySelector('.cs-btns');
  const mk = (label, cls, fn) => {
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'btn ' + (cls || ''); b.textContent = label;
    b.onclick = ev => { ev.stopPropagation(); haptic(8); fn(); };
    bx.appendChild(b);
  };
  if (req.kind === 'yesno') {
    const noO = req.opts.find(o => o.id === 'n');
    const yesO = req.opts.find(o => o.id === 'y');
    if (noO) mk(noO.label || '不發動', 'ghost', () => answer(noO.id));
    if (yesO) mk(yesO.label || '發動', 'pur', () => answer(yesO.id));
    req.opts.forEach(o => { if (o !== noO && o !== yesO) mk(o.label, '', () => answer(o.id)); });
    if (req.cancel) mk('取消', 'ghost', () => answer(null));
  } else {
    mk('取消（不發動）', 'ghost', () => answer('pass'));
    const c0 = cards[0];
    const nm = c0 && c0.i && D[c0.i] ? D[c0.i].name : '';
    mk(nm ? '發動「' + (nm.length > 6 ? nm.slice(0, 6) + '…' : nm) + '」' : '發動效果', 'pur', () => answer(c0.id));
  }
  cs.hidden = false;
  return true;
}
const RIB = { pick: '選擇卡片', response: '連鎖確認', yesno: '效果確認', choice: '選擇效果' };
function prompt(req) {
  return new Promise(resolve => {
    PROMPT = { req, resolve }; PICK = null; ZPICK = null; closeBubble();
    if (TUTOR && window.FWTUTOR) FWTUTOR.ask(req, V);
    if (req.kind === 'idle') { render(); return; }
    if (req.kind === 'zone') {
      if (!MANUAL_ZONE || TUTOR || !req.opts || req.opts.length <= 1) {
        const zord = [2, 1, 3, 0, 4];
        const pick = zord.find(z => req.opts.some(o => o.id === z));
        answer(pick != null ? pick : req.opts[0].id);
        return;
      }
      zonePick(req); return;
    }
    if (fieldPick(req)) {
      const multi = !!req.multi;
      PICK = { req, ids: new Set(req.opts.map(o => o.id)), sel: new Set(), min: multi ? req.min : 1, max: multi ? req.max : 1, multi };
      $('#pkTitle').textContent = req.title; render(); pickButtons(); $('#pickBar').hidden = false; return;
    }
    render();
    if (narrow()) {
      if (req.kind === 'yesno') { if (openChainSheet(req, [])) return; }
      if (req.kind === 'response') {
        const cards = req.opts.filter(o => o.id !== 'pass');
        if (cards.length === 1) { if (openChainSheet(req, cards)) return; }
      }
    }
    const body = $('#mBody'), btns = $('#mBtns'); body.innerHTML = ''; btns.innerHTML = '';
    modalMin = false; modalBgDown = false;
    const mp = $('#modalPill'); if (mp) { mp.hidden = true; mp.classList.remove('nudge'); }
    const mTtl = req.ribbon || RIB[req.kind] || '選擇';
    modalPillMeta = { title: mTtl, prog: '' };
    $('#mTitle').textContent = mTtl; $('#mDesc').textContent = req.title;
    const showI = req.show || req.card || 0; const ms = $('#mShow'); ms.style.display = showI ? '' : 'none'; if (showI) { ms.style.backgroundImage = BG(showI); ms.onclick = () => zoom(showI); }
    const mkBtn = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.textContent = label; b.onclick = fn; btns.appendChild(b); return b; };
    if (req.kind === 'yesno' || req.kind === 'choice') {
      body.style.display = 'none';
      req.opts.forEach(o => { const b = mkBtn(o.label, o.id === 'n' || (req.kind === 'choice' && o.n === 0) ? 'ghost' : (o.id === 'y' ? 'pur' : ''), () => answer(o.id));
        if (o.sub != null) { b.classList.add('two'); b.innerHTML = '<b>' + o.label + '</b><small>' + (o.mine ? '<em class="me">我方 ' + o.mine + '</em>' : '') + (o.theirs ? '<em class="op">對方 ' + o.theirs + '</em>' : '') + (!o.mine && !o.theirs ? '<em>場上沒有</em>' : '') + '</small>'; b.title = o.sub; } });
      if (req.tag === 'tivtype') btns.classList.add('grid2'); else btns.classList.remove('grid2');
      if (req.cancel) mkBtn('取消', 'ghost', () => answer(null));
      updateModalPill();
    } else {
      body.style.display = '';
      const cards = req.opts.filter(o => o.id !== 'pass'); const sel = new Set(); const multi = !!req.multi;
      const min = multi ? req.min : 1, max = multi ? req.max : 1;
      let ok;
      const upd = () => { body.querySelectorAll('.th').forEach(t => t.classList.toggle('sel', sel.has(t.dataset.id))); ok.disabled = !(sel.size >= min && sel.size <= max); ok.textContent = req.kind === 'response' ? '連鎖發動' : (min === 0 && sel.size === 0 ? '不選' : multi && max > 1 ? '確定（' + sel.size + '/' + max + '）' : '確定'); modalPillMeta.prog = multi && max > 1 ? '（已選 ' + sel.size + '/' + max + '）' : ''; updateModalPill(); };
      cards.forEach(o => {
        const t = document.createElement('div'); t.className = 'th'; t.dataset.id = String(o.id);
        t.innerHTML = '<div class="card' + (IS_TOK(o.i) ? ' tok' : '') + '" style="background-image:' + BG(o.i || 0) + '"></div>' + '<div class="thl"><span>' + (o.label || '') + (o.atk != null && o.loc === 'mz' ? '・攻 ' + o.atk : '') + '</span>' + (o.i ? '<button class="zm" type="button">放大</button>' : '') + '</div>';
        t.onclick = ev => { if (ev.target.classList.contains('zm')) { zoom(o.i); return; } const k = String(o.id); if (sel.has(k)) sel.delete(k); else { if (max === 1) sel.clear(); if (sel.size < max) sel.add(k); } upd(); if (o.i && !narrow()) inspect({ i: o.i }); };
        t.ondblclick = () => { if (max === 1) { sel.clear(); sel.add(String(o.id)); upd(); if (!ok.disabled) ok.click(); } };
        body.appendChild(t);
      });
      ok = mkBtn('確定', req.kind === 'response' ? 'pur' : '', () => { const ids = cards.filter(o => sel.has(String(o.id))).map(o => o.id); answer(multi ? ids : ids[0]); });
      if (req.kind === 'response') mkBtn('不發動', 'ghost', () => answer('pass'));
      if (req.cancel) mkBtn('取消', 'ghost', () => answer(null));
      if (cards.length === 1 && max === 1 && min === 1) sel.add(String(cards[0].id));
      upd();
    }
    $('#modal').hidden = false;
  });
}
function pickButtons() {
  const b = $('#pkBtns'); b.innerHTML = ''; const P = PICK; if (!P) return;
  const ok = document.createElement('button'); ok.className = 'btn'; const n = P.sel.size;
  ok.textContent = P.min === 0 && !n ? '不選' : P.max > 1 ? '確定（' + n + '/' + P.max + '）' : '確定';
  ok.disabled = !(n >= P.min && n <= P.max); ok.onclick = confirmPick; b.appendChild(ok);
  if (P.req.cancel) { const c = document.createElement('button'); c.className = 'btn ghost'; c.textContent = '取消'; c.onclick = () => answer(null); b.appendChild(c); }
}
function togglePick(u) {
  const P = PICK; if (!P) return;
  if (P.sel.has(u)) { if (P.max === 1 && P.min === 1) return confirmPick(); P.sel.delete(u); }
  else { if (P.max === 1) P.sel.clear(); if (P.sel.size < P.max) P.sel.add(u); }
  render(); pickButtons();
}
function confirmPick() { const P = PICK; if (!P || P.sel.size < P.min || P.sel.size > P.max) return; const ids = [...P.sel]; answer(P.multi ? ids : ids[0]); }

/* ---------- 互動 ---------- */
$('#game').addEventListener('click', e => {
  if (e.target.closest('#phaseBtn,#phaseMenu,#gear,#gearMenu,#rbtns,#bubble,#pickBar,#chainSheet,#modalPill,#inspect,#logDrawer,#bEmote,#emoPanel')) return;
  $('#gearMenu').hidden = true; $('#phaseMenu').hidden = true; closeEmoPanel();
  if (e.target.closest('#plate1') && $('#plate1').classList.contains('direct-tgt') && directAtkOpt) {
    haptic(8);
    const id = directAtkOpt.id;
    closeBubble(); hideTip(true);
    answer(id);
    return;
  }
  if (ZPICK) {
    const z = e.target.closest('.zone.zpick');
    if (z && z.dataset.zi != null) { haptic(8); answer(+z.dataset.zi); return; }
  }
  const p = e.target.closest('[data-pile]');
  if (p) {
    closeBubble(); hideTip();
    const k = p.dataset.pile, owner = +k[2], kind = k.slice(0, 2), pl = V.pl[owner], arr = pl[kind];
    $('#lTitle').textContent = (owner === V.me ? '我方' : '對方') + (kind === 'gy' ? '休假區' : '辭退區') + '（' + arr.length + '）';
    const gyActs = (kind === 'gy' && owner === V.me && PROMPT && PROMPT.req.kind === 'idle') ? PROMPT.req.opts.filter(o => o.k === 'gyign') : [];
    const actHtml = gyActs.length
      ? '<div class="gyactbar">' + gyActs.map(o => '<button type="button" class="btn pur sm gyact-btn" data-gyopt="' + o.id + '">發動「' + escHtml(D[o.i] ? D[o.i].name : '') + '」' + escHtml(o.label.replace(/^休假區效果：/, '：')) + '</button>').join('') + '</div>'
      : '';
    $('#lBody').innerHTML = actHtml + (arr.length ? arr.slice().reverse().map(i => '<div class="th" data-i="' + i + '"><div class="card" style="background-image:' + BG(i) + '"></div></div>').join('') : '<p class="hint">沒有卡片</p>');
    $('#list').hidden = false; return;
  }
  let el = e.target.closest('[data-u]'); if (!el) { const z = e.target.closest('.zone'); if (z) el = z.querySelector('[data-u]'); }
  if (!el || !+el.dataset.u) { closeBubble(); hideTip(); return; }
  const u = +el.dataset.u;
  if (PICK) { if (PICK.ids.has(u)) { haptic(8); togglePick(u); } else inspectOrSheet(u, el, []); return; }
  if (MODE === 'spectate') { inspectOrSheet(u, el, []); return; }
  inspectOrSheet(u, el, idleOptsFor(u));
});
function inspectOrSheet(u, el, opts) {
  if (u === selectedU) { closeBubble(); hideTip(); return; }
  haptic(8);
  const c = findCard(u) || { u, i: +el.dataset.i };
  if (narrow()) showTip(c);
  else inspect(c);
  setSelCard(u, el, opts);
  if (opts.length) openBubble(el, opts);
  else { $('#bubble').hidden = true; bubbleFor = null; bubbleOpts = []; }
}
document.addEventListener('mouseover', e => {
  if (narrow() || !$('#game').classList.contains('on')) return;
  const c = e.target.closest && e.target.closest('[data-u],.th[data-i],.th');
  if (!c) return;
  if (c.dataset.u) { const f = findCard(+c.dataset.u); inspect(f || { i: +c.dataset.i || 0 }); }
  else if (c.dataset.i) inspect({ i: +c.dataset.i });
});
$('#lBody').addEventListener('click', e => {
  const b = e.target.closest('[data-gyopt]');
  if (b) { $('#list').hidden = true; answer(+b.dataset.gyopt); return; }
  const c = e.target.closest('[data-i]');
  if (c) { if (narrow()) openSheet({ i: +c.dataset.i }, []); else zoom(+c.dataset.i); }
});
const PH_TRACK = [['draw', 'DP', '抽牌', null], ['standby', 'SP', '準備', null], ['main1', 'M1', '主要1', null], ['battle', 'BP', '戰鬥', 'bp'], ['main2', 'M2', '主要2', 'm2'], ['end', 'EP', '結束', 'ep']];
$('#phaseBtn').onclick = () => {
  if (MODE === 'spectate' || MODE === 'replay') return;
  const m = $('#phaseMenu');
  if (!(PROMPT && PROMPT.req.kind === 'idle')) {
    const hasChoice = !!(PROMPT && PROMPT.req.kind !== 'idle');
    if (hasChoice) nudgePromptPill();
    toast(hasChoice ? '請先完成目前的選擇' : (V && V.tp !== V.me ? '現在是對手的回合' : '請先完成目前的選擇'));
    return;
  }
  if (!m.hidden) { m.hidden = true; return; }
  haptic(8);
  closeBubble(); hideTip();
  const optByK = {};
  PROMPT.req.opts.filter(o => !o.u).forEach(o => { optByK[o.k] = o; });
  m.innerHTML = '<div class="pht-hd">請選擇要轉移的階段</div><div class="pht-lg"><b class="lc">目前階段</b><b class="lg2">可前往</b><b class="ln">無法前往</b></div><div class="pht-rail"></div><button type="button" class="pht-cancel">取消</button>';
  const rail = m.querySelector('.pht-rail');
  PH_TRACK.forEach(([ph, abbr, lbl, gk]) => {
    const isCur = V && V.phase === ph;
    const targetO = gk && optByK[gk] ? optByK[gk] : null;
    const nd = document.createElement('button');
    nd.type = 'button';
    nd.className = 'pht-node' + (isCur ? ' cur' : targetO ? ' go' : '');
    nd.disabled = !targetO;
    nd.innerHTML = '<i>' + abbr + '</i><span>' + lbl + '</span>';
    if (targetO) nd.onclick = () => { haptic(8); answer(targetO.id); };
    rail.appendChild(nd);
  });
  m.querySelector('.pht-cancel').onclick = () => { m.hidden = true; };
  m.hidden = false;
};
$('#gear').onclick = () => { $('#gearMenu').hidden = !$('#gearMenu').hidden; };
$('#bSpeed').onclick = () => { const i = SPEEDS.findIndex(x => x[1] === SPD); const n = SPEEDS[(i + 1) % 3]; SPD = n[1]; try { localStorage.setItem('fwduel-speed', n[0]); } catch (e) { } speedLabel(); };
function fxqLabel() { const b = $('#bFxQ'); if (b) b.textContent = '特效品質：' + (FXQ === 'high' ? '高' : '標準'); }
if ($('#bFxQ')) { $('#bFxQ').onclick = () => { FXQ = FXQ === 'high' ? 'std' : 'high'; try { localStorage.setItem('fwduel-fxq', FXQ); } catch (e) { } fxqLabel(); if (window.B3D && B3D.ready) B3D.setQuality(FXQ); }; fxqLabel(); }
function manualZoneLabel() { const b = $('#bManualZone'); if (b) b.textContent = '手動選位置：' + (MANUAL_ZONE ? '開' : '關'); }
if ($('#bManualZone')) {
  $('#bManualZone').onclick = () => {
    MANUAL_ZONE = !MANUAL_ZONE;
    try { localStorage.setItem('fwduel-manual-zone', MANUAL_ZONE ? 'on' : 'off'); } catch (e) { }
    manualZoneLabel();
    if (duel && duel.manualZone) duel.manualZone[0] = !TUTOR && MANUAL_ZONE;
    if (MODE === 'guest') send({ t: 'mz', on: MANUAL_ZONE });
  };
  manualZoneLabel();
}
function startFpsWatch() {
  if (fpsDowngraded || FXQ !== 'high' || FAST || RMQ.matches) return;
  const watch = ++fpsWatchId;
  let frames = 0, t0 = performance.now();
  const step = now => {
    if (watch !== fpsWatchId || FXQ !== 'high' || !$('#game').classList.contains('on')) return;
    if (document.hidden) { frames = 0; t0 = now; requestAnimationFrame(step); return; }
    frames++;
    const dt = now - t0;
    if (dt >= 3000) {
      const fps = frames * 1000 / dt;
      if (fps < 40 && frames > 10) {
        fpsDowngraded = true;
        FXQ = 'std';
        fxqLabel();
        toast('已為了流暢度降低特效', 3200);
      }
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function oppLabel() { $('#oppSec').textContent = (OPPSEC % 1 ? OPPSEC.toFixed(1) : OPPSEC) + ' 秒'; $('#bOppM').disabled = OPPSEC <= .5; $('#bOppP').disabled = OPPSEC >= 10; }
function oppSet(d) { OPPSEC = Math.max(.5, Math.min(10, Math.round((OPPSEC + d) * 2) / 2)); try { localStorage.setItem('fwduel-oppsec', String(OPPSEC)); } catch (e) { } oppLabel(); }
$('#bOppM').onclick = () => oppSet(-.5); $('#bOppP').onclick = () => oppSet(.5);
oppLabel();
/* 3D 盤面：重設視角、開關（關掉就回到原本的 2D 盤面） */
if ($('#b3dView')) $('#b3dView').onclick = () => { $('#gearMenu').hidden = true; if (window.B3D && B3D.resetView) B3D.resetView(); };
function b3dLabel() { const b = $('#b3dMode'); if (b) b.textContent = '3D 盤面：' + (document.body.classList.contains('b3d') ? '開' : '關'); const v = $('#b3dView'); if (v) v.hidden = true; }
if ($('#b3dMode')) $('#b3dMode').onclick = () => {
  if (!window.B3D || !B3D.ready) { toast('這台裝置無法開啟 3D 盤面'); return; }
  const on = !document.body.classList.contains('b3d');
  document.body.classList.toggle('b3d', on); B3D.on = on;
  try { localStorage.setItem('fwduel3d-mode', on ? 'on' : 'off'); } catch (e) { }
  B3D.reset(); b3dLabel(); relayoutSoon(); render();
};
/* 3D 版只支援橫向：直拿手機時蓋上提示，可以改用 2D 盤面或全螢幕轉橫向 */
(function saDebug() { const v = new URLSearchParams(location.search).get('sa'); if (v) document.body.style.cssText += ';--sal:' + (+v) + 'px;--sar:' + (+v) + 'px;--sab:21px'; })();
(function b3dRotate() {
  const el = document.createElement('div'); el.id = 'b3dRot';
  el.innerHTML = '<svg viewBox="0 0 64 64" fill="none" stroke="#f3c969" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="20" y="6" width="24" height="44" rx="4"/><path d="M29 44h6"/><path d="M50 30a20 20 0 0 1-8 18M42 48l1-6M42 48l-6-1"/></svg><b>請把手機轉成橫向</b><p>3D 盤面跟 Master Duel 一樣以橫向遊玩，<br>牌卡會比較大、看得清楚。</p>';
  const fs = document.documentElement.requestFullscreen && screen.orientation && screen.orientation.lock;
  if (fs) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = '全螢幕並轉橫向'; b.onclick = async () => { try { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); } catch (e) { } }; el.appendChild(b); }
  const b2 = document.createElement('button'); b2.className = 'btn dark sm'; b2.textContent = '改用 2D 盤面（可直向遊玩）'; b2.onclick = () => { const m = $('#b3dMode'); if (m) m.click(); }; el.appendChild(b2);
  document.body.appendChild(el);
  const upd = () => {
    document.body.classList.toggle('b3dport', innerWidth < innerHeight);
    el.classList.toggle('ingame', $('#game').classList.contains('on'));
    // 「對手行動中…」等狀態文字：放在對手名牌左邊，不壓在戰場中央
    const st = $('#status'), pr = $('#plate1').getBoundingClientRect();
    if (document.body.classList.contains('b3d') && pr.width) Object.assign(st.style, { left: 'auto', bottom: 'auto', transform: 'none', right: Math.round(innerWidth - pr.left + 8) + 'px', top: Math.round(pr.top + pr.height / 2 - 12) + 'px', maxWidth: Math.round(Math.max(140, Math.min(280, pr.left - 16 - innerWidth * .4))) + 'px', whiteSpace: '', lineHeight: '', textAlign: '' });
    else Object.assign(st.style, { left: '', bottom: '', transform: '', right: '', top: '', maxWidth: '', whiteSpace: '', lineHeight: '', textAlign: '' });
    // 「通常出勤」提示：放在我方名牌上方，不壓在我方後排
    const nb = $('#nsBadge'), p0 = $('#plate0').getBoundingClientRect();
    if (nb) { if (document.body.classList.contains('b3d') && p0.width) Object.assign(nb.style, { left: Math.round(p0.left + 8) + 'px', right: 'auto', top: 'auto', transform: 'none', translate: 'none', bottom: Math.round(innerHeight - p0.top + 8) + 'px' }); else Object.assign(nb.style, { left: '', right: '', top: '', transform: '', translate: '', bottom: '' }); }
    // 對手的發話框、發動說明：放在對手名牌下方（右側），不蓋住戰場中央
    if (pr.width) { document.documentElement.style.setProperty('--b3dSayTop', Math.round(pr.bottom + 8) + 'px'); document.documentElement.style.setProperty('--b3dSayR', Math.max(6, Math.round(innerWidth - pr.right)) + 'px'); }
    // 3D：對手出招的說明框改放在我方左下角的空地（中線以下、我方同仁區左邊、「通常出勤」提示上方）
    const ds = document.documentElement.style;
    if (document.body.classList.contains('b3d') && window.B3D && B3D.proj && p0.width) {
      const a = B3D.proj(-4.9, .08), c = B3D.proj(-2.45, .08);
      if (a && c) {
        const sal = parseFloat(getComputedStyle(document.body).getPropertyValue('--sal')) || 0;
        const L = Math.round(Math.max(p0.left, sal + 4, 4)), Rr = Math.round(c.x);   // 左緣對齊我方名牌，右緣停在我方場地左邊
        const nr = nb && nb.offsetParent ? nb.getBoundingClientRect() : null;
        const anchor = Math.min(p0.top, nr && nr.height ? nr.top : p0.top) - 6;
        ds.setProperty('--b3dSayL', L + 'px'); ds.setProperty('--b3dSayW', Math.max(200, Rr - L - 6) + 'px');
        ds.setProperty('--b3dSayB', Math.round(innerHeight - anchor) + 'px'); ds.setProperty('--b3dSayH', Math.max(90, Math.round(anchor - Math.max(a.y, 40))) + 'px');
      }
    }
  };
  addEventListener('b3dfit', () => setTimeout(upd, 30));
  addEventListener('resize', upd); new MutationObserver(upd).observe($('#game'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(upd).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  upd();
})();
/* iPhone 橫向：畫面被往下推、上方出現一條空白時，把遊戲畫面對齊實際可見範圍；網址加 ?vp=1 會顯示畫面尺寸資訊，方便查原因 */
(function vpFix() {
  const fix = () => {
    try { if (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop) { window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.body.scrollTop = 0; } } catch (e) { }
    const vv = window.visualViewport, g = $('#game'); if (!vv || !g) return;
    const off = Math.round(vv.offsetTop), h = Math.round(vv.height);
    if (dbg) {
      const r = g.getBoundingClientRect(), c = document.querySelector('#b3d'), cr = c && c.getBoundingClientRect();
      const sa = k => getComputedStyle(document.documentElement).getPropertyValue(k);
      dbg.textContent = ['inner ' + innerWidth + '×' + innerHeight, 'vv ' + Math.round(vv.width) + '×' + h + ' off ' + off + ',' + Math.round(vv.offsetLeft), 'screen ' + screen.width + '×' + screen.height, 'client ' + document.documentElement.clientWidth + '×' + document.documentElement.clientHeight, 'scroll ' + scrollY, 'game ' + Math.round(r.top) + ' h' + Math.round(r.height), 'canvas ' + (cr ? Math.round(cr.top) + ' h' + Math.round(cr.height) : '-'), 'standalone ' + (navigator.standalone || matchMedia('(display-mode: standalone)').matches), 'safe ' + sa('--sat') + '/' + sa('--sab') + '/' + sa('--sal') + '/' + sa('--sar')].join('\n');
    }
  };
  let dbg = null;
  if (/[?&]vp=1/.test(location.search)) { dbg = document.createElement('pre'); dbg.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:999;margin:0;padding:10px 14px;background:rgba(0,0,0,.85);color:#9f9;font:12px/1.5 monospace;border:1px solid #9f9;pointer-events:none'; document.body.appendChild(dbg); document.documentElement.style.setProperty('--sat', 'env(safe-area-inset-top)'); const st = document.createElement('style'); st.textContent = ':root{--sat:env(safe-area-inset-top);--sab:env(safe-area-inset-bottom);--sal:env(safe-area-inset-left);--sar:env(safe-area-inset-right)}'; document.head.appendChild(st); }
  addEventListener('resize', fix); addEventListener('orientationchange', () => setTimeout(fix, 300)); addEventListener('scroll', fix, { passive: true });
  if (window.visualViewport) { visualViewport.addEventListener('resize', fix); visualViewport.addEventListener('scroll', fix); }
  setInterval(fix, 1500); fix();
})();
/* 3D 場地主題切換（換主題會重新載入頁面） */
(function b3dThemeBtn() {
  const after = $('#b3dMode'); if (!after) return;
  const b = document.createElement('button'); b.className = 'btn ghost'; b.id = 'b3dTheme'; after.insertAdjacentElement('afterend', b);
  const lab = () => { if (window.B3D && B3D.theme) b.textContent = '3D 場地：' + B3D.themes[B3D.theme()]; b.hidden = !document.body.classList.contains('b3d'); };
  b.onclick = () => { if (!window.B3D || !B3D.themes) return; const ks = Object.keys(B3D.themes), i = ks.indexOf(B3D.theme()); const nx = ks[(i + 1) % ks.length]; if (V && !V.over && !confirm('換 3D 場地會重新載入頁面，目前這局會中斷。確定要換成「' + B3D.themes[nx] + '」嗎？')) return; B3D.setTheme(nx); };
  addEventListener('b3dready', lab); new MutationObserver(lab).observe(document.body, { attributes: true, attributeFilter: ['class'] }); lab();
})();
addEventListener('b3dready', () => { try { if (localStorage.getItem('fwduel3d-mode') === 'off') { document.body.classList.remove('b3d'); B3D.on = false; } } catch (e) { } b3dLabel(); });
$('#bBigFx').onclick = () => { BIGFX = !BIGFX; try { localStorage.setItem('fwduel-bigfx', BIGFX ? 'on' : 'off'); } catch (e) { } bigLabel(); };
function bigLabel() { $('#bBigFx').textContent = '大型演出：' + (BIGFX ? '開' : '關'); }
bigLabel();
function speedLabel() { const x = SPEEDS.find(x => x[1] === SPD) || SPEEDS[1]; $('#bSpeed').textContent = '動畫速度：' + x[2]; }
speedLabel();
$('#bLog').onclick = () => $('#logDrawer').classList.toggle('open');
$('#logClose').onclick = () => $('#logDrawer').classList.remove('open');
$('#bInfo').onclick = () => { const i = +$('#inspect').dataset.i; if (i) openSheet({ i }, []); else toast('點選卡片即可查看效果'); };
$('#lClose').onclick = () => { $('#list').hidden = true; };
$('#bHelp').onclick = $('#bHelp2').onclick = () => { $('#gearMenu').hidden = true; lsetOpen(false); $('#help').hidden = false; };
/* 大廳右上角「設定」：場景主題、聲音 */
function lsetOpen(on) { const p = $('#lobbySet'), b = $('#bLSet'); if (!p || !b) return; p.hidden = !on; b.setAttribute('aria-expanded', on ? 'true' : 'false'); b.classList.toggle('on', on); }
$('#bLSet').onclick = e => { e.stopPropagation(); lsetOpen($('#lobbySet').hidden); };
document.addEventListener('pointerdown', e => { const p = $('#lobbySet'); if (p && !p.hidden && !e.target.closest('.ltools')) lsetOpen(false); });
$('#helpClose').onclick = () => { $('#help').hidden = true; };
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const hadTop = !$('#zoom').hidden || !$('#list').hidden || !$('#help').hidden || !$('#msheet').hidden || !$('#phaseMenu').hidden || !$('#gearMenu').hidden || $('#logDrawer').classList.contains('open') || !$('#bubble').hidden || ($('#cardTip') && !$('#cardTip').hidden);
  closeBubble(); hideTip(); closeEmoPanel();
  $('#phaseMenu').hidden = true; $('#gearMenu').hidden = true; $('#zoom').hidden = true; $('#list').hidden = true; $('#help').hidden = true; $('#msheet').hidden = true; $('#logDrawer').classList.remove('open');
  if (!hadTop && PROMPT && PROMPT.req.kind !== 'idle' && !PICK && !ZPICK) {
    const cs = $('#chainSheet');
    if (cs && !cs.hidden) {
      const tog = cs.querySelector('.cs-tog');
      if (tog) tog.click();
    } else {
      setModalMin(!modalMin);
    }
  }
});

/* ---------- 對局流程 ---------- */
let RPL = { rec: null, paused: false, spdIdx: 0, resume: null };
const RPL_SPDS = [[1, '1x', false, 520], [2, '2x', false, 220], [4, '極速', true, 70]];
function updateRplBar(step, total) {
  const b = $('#replayBar'); if (!b) return;
  $('#rplProg').textContent = '回放 ' + step + ' / ' + total;
  $('#rplPause').textContent = RPL.paused ? '繼續' : '暫停';
  $('#rplSpd').textContent = '速度 ' + RPL_SPDS[RPL.spdIdx][1];
}
function resetGame() { if (window.B3D && B3D.reset) B3D.reset(); stopSpecClient(); emoReset(); clearOppLook(); closeRps(); fpsWatchId++; const nb = $('#nsBadge'); if (nb) nb.hidden = true; const rb = $('#replayBar'); if (rb) rb.hidden = true; const sh = $('#specHostBadge'); if (sh) sh.hidden = true; if (RPL.resume) { RPL.resume(); RPL.resume = null; } RPL = { rec: null, paused: false, spdIdx: 0, resume: null }; if (window.FWREPLAY) FWREPLAY.abortRec(); TUTOR = false; if (window.FWTUTOR) FWTUTOR.stop(); SKIP = false; PLAYING = false; clearTimeout(hintT); skipHint(false); WAITS.clear(); ANIMS.clear(); CHAIN_LIST = {}; CHAIN_TOP = 0; PREV_ATK = null; PREV_PILE = null; PREV_PHASE = ''; LAST_HAND_SRC = null; SKIP_ENTER_U = 0; curMyDeck = null; curMyDeckName = ''; curOppDeck = null; try { FWFX.clearChain(); if (FWFX.clearCracks) FWFX.clearCracks(); } catch (e) { } const plEl = $('#plane'); if (plEl) plEl.classList.remove('t-me', 't-opp'); const cr = $('#cracks'); if (cr) { cr.innerHTML = ''; cr.classList.remove('final'); } const sb = $('#stands'); if (sb) sb.innerHTML = ''; PRE = { on: false, dropped: [false, false], dealt: [0, 0] }; SESSION++; Q = []; busy = false; V = null; FINAL_V = null; FINAL_REC = null; RES_NOTE = ''; PROMPT = null; PICK = null; ZPICK = null; prevField = null; pending = {}; chainEls = {}; $('#log').innerHTML = ''; $('#fx').innerHTML = ''; $('#chainStack').innerHTML = '';['modal', 'modalPill', 'list', 'result', 'msheet', 'pickBar', 'phaseMenu', 'gearMenu', 'zoom'].forEach(i => { const el = $('#' + i); if (el) el.hidden = true; }); modalMin = false; modalBgDown = false; const mp = $('#modalPill'); if (mp) mp.classList.remove('nudge'); const cs = $('#chainSheet'); if (cs) { cs.hidden = true; cs.classList.remove('col'); cs.innerHTML = ''; } closeBubble(); hideTip(true); again = { me: false, them: false }; inspect({ i: 0 }); $('#inName').textContent = '卡片資訊'; $('#inText').textContent = '指向或點選任何卡片，這裡會顯示卡片的完整效果。'; $('#inImg').style.backgroundImage = BACK(0); }
function showResult() {
  const fv = FINAL_V || V;
  if (!fv) return;
  const wasReplay = MODE === 'replay';
  const wasSpec = MODE === 'spectate';
  const rplRec = wasReplay ? RPL.rec : null;
  const rb = $('#replayBar'); if (rb) rb.hidden = true;
  if (!wasReplay && !wasSpec && !FINAL_REC && !TUTOR && window.FWREPLAY && (MODE === 'ai' || MODE === 'host')) {
    FINAL_REC = FWREPLAY.finishRec({ winner: fv.winner, turns: fv.turn, reason: fv.reason });
    if (MODE === 'host' && FINAL_REC) send({ t: 'replay', rec: Object.assign({}, FINAL_REC, { viewMe: 1 }) });
  }
  const savedRec = FINAL_REC;
  const w = fv.winner, me = fv.me; const box = $('#result .resin'); box.classList.toggle('lose', !wasSpec && w !== me && w >= 0);
  if (window.FWSND) { FWSND.music(null); setTimeout(() => FWSND.sfx(!wasSpec && w >= 0 && w !== me ? 'defeat' : 'victory'), 500); }
  const rt = $('#resT');
  if (w < 0) {
    rt.className = '';
    rt.textContent = '平手';
  } else if (wasSpec) {
    rt.className = '';
    rt.textContent = (fv.names && fv.names[w] ? fv.names[w] : '玩家') + ' 獲勝';
  } else if (w === me) {
    rt.className = 'res-img win';
    rt.innerHTML = '<img src="ui_res_win.webp' + CV + '" alt="勝利">';
  } else {
    rt.className = 'res-img lose';
    rt.innerHTML = '<img src="ui_res_lose.webp' + CV + '" alt="敗北">';
  }
  $('#resR').textContent = fv.reason;
  $('#bAgain').hidden = wasReplay || wasSpec;
  $('#bAgain').disabled = false; $('#bAgain').textContent = '再戰一次';
  const wr = $('#bWatchReplay');
  if (wr) {
    const canWatch = !wasSpec && !!(rplRec || savedRec || (window.FWREPLAY && FWREPLAY.last));
    wr.hidden = !canWatch;
    wr.textContent = wasReplay ? '再看一次' : '觀看回放';
    wr.onclick = () => {
      const target = rplRec || savedRec || (window.FWREPLAY && FWREPLAY.last);
      if (target) startReplay(target);
    };
  }
  setTimeout(() => { if (isDuelOver()) $('#result').hidden = false; }, 700);
  if (wasSpec) { $('#resNote').textContent = '觀戰結束'; return; }
  if (wasReplay) { $('#resNote').textContent = '回放結束'; return; }
  if (RECORDED === SESSION) { $('#resNote').textContent = RES_NOTE; return; }
  saveResult(w < 0 ? 'draw' : w === me ? 'win' : 'lose', fv.reason, fv);
}
/* 對戰結果記到雲端（登入才記；教學場／回放／觀戰絕不記；同一場只記一次） */
function setResNote(s, txt) { if (s === SESSION) { RES_NOTE = txt; const note = $('#resNote'); if (note) note.textContent = txt; } }
function saveResult(result, why, viewObj) {
  const fv = viewObj || FINAL_V || V;
  if (!fv || MODE === 'replay' || MODE === 'spectate') return;
  if (RECORDED === SESSION) return; RECORDED = SESSION;
  const s = SESSION;
  setResNote(s, '');
  if (TUTOR) { if (window.FWTUTOR) FWTUTOR.done(result); setResNote(s, '教學場不計入排行榜'); return; }
  const C = window.FWCloud; if (!C) return;
  if (!C.user) { setResNote(s, '用 Google 登入後，戰績會計入排行榜'); return; }
  setResNote(s, '記錄戰績中…');
  const myCode = (FWDECK.codeOf && curMyDeck) ? FWDECK.codeOf(curMyDeck) : FWDECK.code();
  const oppCode = (FWDECK.codeOf && curOppDeck) ? FWDECK.codeOf(curOppDeck) : null;
  C.recordMatch({ nick: fv.names[fv.me], mode: MODE === 'ai' ? 'ai' : 'pvp', result, turns: fv.turn, reason: why || fv.reason, oppNick: fv.names[1 - fv.me], oppUid: MODE === 'ai' ? null : oppUid, deckName: curMyDeckName || FWDECK.activeName(), deckCode: myCode, oppDeckCode: oppCode })
    .then(r => setResNote(s, r.ok ? '戰績已計入排行榜' : '戰績沒有記錄成功'), () => setResNote(s, '戰績沒有記錄成功'));
}
const AI_NAME = '封王之主';
/* 卡住偵測：電腦練習中超過 25 秒畫面與狀態都沒有前進、也不是在等玩家操作時，記一筆回報，方便找出原因 */
let AI_WAIT = null, lastSig = '', lastSigT = 0, stallSent = 0;
setInterval(() => {
  if (MODE !== 'ai' || !V || V.over || document.hidden) { lastSigT = Date.now(); return; }
  const sig = [V.turn, V.phase, V.tp, V.pl[0].lp, V.pl[1].lp, V.pl[0].hand.length, V.pl[1].hand.length, Q.length, busy, !!PROMPT].join('|');
  if (sig !== lastSig || PROMPT) { lastSig = sig; lastSigT = Date.now(); return; }
  if (Date.now() - lastSigT > 25000 && stallSent < 2 && window.FWCloud) { stallSent++; lastSigT = Date.now(); FWCloud.reportError(new Error('電腦對手停住'), { where: 'aistall', busy, q: Q.length, ai: AI_WAIT ? AI_WAIT.k + ':' + Math.round((Date.now() - AI_WAIT.t) / 1000) + 's' : null, playing: PLAYING }); }
}, 5000);
function duelErr(e) { console.error(e); toast('發生錯誤：' + e.message, 6000); if (window.FWCloud) FWCloud.reportError(e, { where: 'duel' }); }
const AI_DECK_KEY = 'fwduel-ai-deck';
const AI_DIFF_KEY = 'fwduel-ai-diff';
let aiDiff = 'normal';
try { const v = localStorage.getItem(AI_DIFF_KEY); if (v === 'easy' || v === 'normal' || v === 'hard') aiDiff = v; } catch (e) { }
function aiLevelObj() {
  const ls = (window.FWAI && FWAI.LEVELS) || [];
  return ls.find(x => x.id === aiDiff) || { id: 'normal', name: '標準', oppName: AI_NAME };
}
function aiOppName() { return aiLevelObj().oppName || AI_NAME; }
function syncAiDiffUI() {
  const row = $('#aiDiffRow'); if (!row) return;
  row.querySelectorAll('[data-diff]').forEach(b => b.classList.toggle('on', b.dataset.diff === aiDiff));
}
if ($('#aiDiffRow')) {
  $('#aiDiffRow').onclick = e => {
    const b = e.target.closest('[data-diff]'); if (!b) return;
    aiDiff = b.dataset.diff;
    try { localStorage.setItem(AI_DIFF_KEY, aiDiff); } catch (err) { }
    syncAiDiffUI();
  };
  syncAiDiffUI();
}
function refreshAiDeckSel() {
  const sel = $('#aiDeckSel'); if (!sel) return;
  let saved = 'rand';
  try { saved = localStorage.getItem(AI_DECK_KEY) || 'rand'; } catch (e) { }
  const names = FW.AI_DECK_NAMES || FW.AI_DECKS.map((_, i) => '官方牌組 ' + (i + 1));
  const opts = [['rand', '隨機（官方 ' + FW.AI_DECKS.length + ' 副）']]
    .concat(names.map((n, i) => ['ai:' + i, n]));
  if (window.FWDECK && FWDECK.list) {
    FWDECK.list().forEach(d => { if (d.ok) opts.push(['my:' + d.idx, '我的牌組：' + d.name]); });
  }
  sel.innerHTML = opts.map(([v, t]) => '<option value="' + escHtml(v) + '">' + escHtml(t) + '</option>').join('');
  sel.value = opts.some(([v]) => v === saved) ? saved : 'rand';
  sel.onchange = () => { try { localStorage.setItem(AI_DECK_KEY, sel.value); } catch (e) { } };
}
function pickAiDeck() {
  let v = 'rand';
  try { v = ($('#aiDeckSel') && $('#aiDeckSel').value) || localStorage.getItem(AI_DECK_KEY) || 'rand'; } catch (e) { }
  const useHard = !TUTOR && aiDiff === 'hard' && window.FWAI && Array.isArray(FWAI.HARD_DECKS) && FWAI.HARD_DECKS.length === FW.AI_DECKS.length;
  const pool = useHard ? FWAI.HARD_DECKS : FW.AI_DECKS;
  if (v.startsWith('ai:')) {
    const idx = +v.slice(3);
    if (pool[idx]) return { deck: pool[idx].slice(), label: (FW.AI_DECK_NAMES && FW.AI_DECK_NAMES[idx]) || AI_NAME };
  } else if (v.startsWith('my:') && window.FWDECK && FWDECK.list) {
    const idx = +v.slice(3);
    const found = FWDECK.list().find(d => d.idx === idx && d.ok);
    if (found) return { deck: found.cards.slice(), label: AI_NAME };
  }
  const idx = Math.floor(Math.random() * pool.length);
  return { deck: pool[idx].slice(), label: AI_NAME };
}

/* ---------- 猜拳決定先後攻 ---------- */
const RPS_EMOJI = ['✊', '✌️', '✋'];
const rpsBeat = (a, b) => (a === 0 && b === 1) || (a === 1 && b === 2) || (a === 2 && b === 0);
let RPS = null, oppCaps = {};
function closeRps() {
  if (RPS && RPS.t) clearTimeout(RPS.t);
  RPS = null;
  const m = $('#rpsModal'); if (m) m.hidden = true;
}
function setRpsBtnsEnabled(on) {
  document.querySelectorAll('#rpsPick .rpsbtn').forEach(b => { b.disabled = !on; });
}
function openRps(mode, oppLbl) {
  closeRps();
  RPS = { mode, myPick: null, oppPick: null, t: 0 };
  const m = $('#rpsModal'); if (!m) return;
  $('#rpsMsg').textContent = '請選擇「封」或「王」，由硬幣決定誰選擇先攻・後攻';
  $('#rpsStage').hidden = true;
  $('#rpsPick').hidden = false;
  $('#rpsOrder').hidden = true;
  $('#rpsRand').hidden = mode !== 'ai';
  setRpsBtnsEnabled(true);
  m.hidden = false;
}
function coinFace() {
  if (RPS.mode === 'ai') return RPS.face;
  const h = RPS.mode === 'host' ? RPS.myPick : RPS.oppPick, g = RPS.mode === 'host' ? RPS.oppPick : RPS.myPick;
  return (h ^ g) & 1;
}
function resolveRpsHands() {
  if (!RPS || RPS.myPick == null || RPS.oppPick == null || RPS.flipping) return;
  RPS.flipping = true;
  const face = coinFace();
  const iWin = RPS.mode === 'ai' ? face === RPS.myPick : (RPS.mode === 'host' ? face === 0 : face === 1);
  $('#rpsStage').hidden = false;
  $('#rpsPick').hidden = true;
  $('#rpsRand').hidden = true;
  $('#rpsMsg').textContent = '硬幣擲出中…';
  const c = $('#coin');
  c.style.transition = 'none'; c.style.transform = 'rotateX(0deg)'; void c.offsetWidth;
  c.style.transition = 'transform 1.6s cubic-bezier(.15,.7,.25,1)';
  c.style.transform = 'rotateX(' + (1800 + (face ? 180 : 0)) + 'deg)';
  c.parentNode.classList.remove('toss'); void c.offsetWidth; c.parentNode.classList.add('toss');
  RPS.t = setTimeout(() => {
    if (!RPS) return;
    const fn = face ? '「王」' : '「封」';
    if (iWin) {
      $('#rpsMsg').textContent = '硬幣落下：' + fn + '！你獲勝，請選擇先攻或後攻';
      $('#rpsOrder').hidden = false;
    } else if (RPS.mode === 'ai') {
      let aiFirst = Math.random() < 0.5 ? 1 : 0;
      if (aiDiff === 'hard') {
        aiFirst = 1; // 困難 AI（封王宗師）：實測 4 副宗師牌組皆為先攻勝率更高，擲硬幣獲勝一律搶先攻佈陣
      }
      $('#rpsMsg').textContent = '硬幣落下：' + fn + '！' + (aiFirst === 1 ? '對手獲勝，對手選擇先攻！' : '對手獲勝，對手選擇後攻（你先攻）！');
      RPS.t = setTimeout(() => { closeRps(); startLocal({ first: aiFirst }); }, 1100);
    } else {
      $('#rpsMsg').textContent = '硬幣落下：' + fn + '！對手獲勝，等待對手選擇先攻・後攻…';
    }
  }, 1800);
}
document.querySelectorAll('#rpsPick .rpsbtn').forEach(btn => {
  btn.onclick = () => {
    if (!RPS || RPS.myPick != null) return;
    const pick = +btn.dataset.rps;
    RPS.myPick = pick;
    setRpsBtnsEnabled(false);
    if (RPS.mode === 'ai') {
      RPS.oppPick = 0; RPS.face = Math.random() < 0.5 ? 0 : 1;
      resolveRpsHands();
    } else {
      $('#rpsMsg').textContent = '你選了' + (pick ? '「王」' : '「封」') + '，等待對手選擇…';
      send({ t: 'rpsPick', pick });
      if (RPS.oppPick != null) resolveRpsHands();
    }
  };
});
document.querySelectorAll('#rpsOrder [data-first]').forEach(btn => {
  btn.onclick = () => {
    if (!RPS) return;
    const wantFirst = btn.dataset.first === '1';
    const mode = RPS.mode;
    closeRps();
    if (mode === 'ai') {
      startLocal({ first: wantFirst ? 0 : 1 });
    } else if (mode === 'host') {
      const first = wantFirst ? 0 : 1;
      send({ t: 'start', name: nick(), uid: myUid(), look: myLook(), first });
      startHost(oppRoomLook, first);
    } else if (mode === 'guest') {
      send({ t: 'rpsOrder', wantFirst });
    }
  };
});
$('#rpsRand').onclick = () => { if (!RPS || RPS.mode !== 'ai') return; closeRps(); startLocal({ first: Math.random() < 0.5 ? 0 : 1 }); };
$('#rpsCancel').onclick = () => {
  if (!RPS) return;
  const mode = RPS.mode;
  closeRps();
  if (mode !== 'ai') { send({ t: 'bye' }); toLobby(); }
};

function startLocal(opt) {
  resetGame(); MODE = 'ai'; TUTOR = !!(opt && opt.tutor); show('game');
  {
    const ts = (window.FWTHEME && FWTHEME.list) ? FWTHEME.list : [['classic']];
    const ss = (window.FWSLEEVE && FWSLEEVE.list) ? FWSLEEVE.list : [['default']];
    oppLook = {
      theme: ts[Math.floor(Math.random() * ts.length)][0],
      sleeve: ss[Math.floor(Math.random() * ss.length)][0]
    };
    applyOppLook();
  }
  if (TUTOR && window.FWTUTOR) FWTUTOR.start();
  let av = null; const s = SESSION;
  const chosen = pickAiDeck();
  const myDeck = FWDECK.active();
  curMyDeck = TUTOR ? FW.DEFAULT_DECK.slice() : myDeck.slice();
  curMyDeckName = FWDECK.activeName();
  curOppDeck = TUTOR ? FW.DEFAULT_DECK.slice() : chosen.deck.slice();
  const oppLabel = TUTOR ? '教練' : aiOppName();
  const firstP = TUTOR ? 0 : (opt && (opt.first === 0 || opt.first === 1) ? opt.first : (Math.random() < 0.5 ? 0 : 1));
  const seed = (Math.random() * 0xffffffff) >>> 0;
  const ai = FWAI.makeAI(D, { level: TUTOR ? 'easy' : aiDiff, rng: window.FWREPLAY ? FWREPLAY.rng(seed ^ 0x9e3779b9) : Math.random });
  if (!TUTOR && window.FWREPLAY) {
    FWREPLAY.startRec({ mode: 'ai', names: [nick(), oppLabel], decks: [myDeck, chosen.deck], first: firstP, lp: [8000, 8000], seed, looks: [myLook(), oppLook], viewMe: 0 });
  }
  const io = {
    notify(v, m) { if (s !== SESSION) return; if (v === 0) uiNotify(m); else av = m.view; },
    ask(p, req) {
      if (s !== SESSION) return new Promise(() => { });
      if (p === 0) return uiAsk(req).then(ans => { if (s === SESSION && !TUTOR && window.FWREPLAY) FWREPLAY.pushAns(0, ans); return ans; });
      AI_WAIT = { k: req.kind, t: Date.now() };
      return sleep(FAST ? 120 : (req.kind === 'response' ? 900 : req.kind === 'idle' ? 1500 : 1200) * SPD).then(() => {
        if (s !== SESSION) return new Promise(() => { });
        try {
          const ans = ai(req, av);
          if (!TUTOR && window.FWREPLAY) FWREPLAY.pushAns(1, ans);
          return ans;
        } finally { AI_WAIT = null; }
      });
    }
  };
  const duelOpt = TUTOR
    ? { names: [nick(), '教練'], decks: [FW.DEFAULT_DECK, FW.DEFAULT_DECK], first: 0, lp: [8000, 4000], manualZone: [false, false] }
    : { names: [nick(), oppLabel], decks: [myDeck, chosen.deck], first: firstP, rng: window.FWREPLAY ? FWREPLAY.rng(seed) : Math.random, manualZone: [MANUAL_ZONE, false] };
  duel = new FW.Duel(io, duelOpt); startFpsWatch(); duel.run().catch(duelErr);
}
function startHost(nextOppLook, first) {
  resetGame(); MODE = 'host'; show('game'); const s = SESSION;
  oppLook = nextOppLook || oppRoomLook || sanitizeLook(null);
  applyOppLook();
  const myDeck = FWDECK.active();
  const guestDeck = oppDeck || FW.DEFAULT_DECK;
  curMyDeck = myDeck.slice();
  curMyDeckName = FWDECK.activeName();
  curOppDeck = guestDeck.slice();
  const firstP = (first === 0 || first === 1) ? first : (Math.random() < 0.5 ? 0 : 1);
  const seed = (Math.random() * 0xffffffff) >>> 0;
  if (window.FWREPLAY) {
    FWREPLAY.startRec({ mode: 'pvp', names: [nick(), oppName], decks: [myDeck, guestDeck], first: firstP, lp: [8000, 8000], seed, looks: [myLook(), oppLook], manualZone: [MANUAL_ZONE, !!(oppCaps && oppCaps.ver >= 2 && oppCaps.manualZone)], viewMe: 0 });
  }
  specEnded = null;
  if (hostSpectate && hostCode && window.FWCloud && FWCloud.createSpectateHost && window.FWREPLAY) {
    if (!specHost) {
      specHost = FWCloud.createSpectateHost(hostCode, {
        getSnapshot: () => {
          const snap = FWREPLAY.getCurSnapshot();
          if (snap) snap.ended = specEnded;
          return snap;
        },
        onViewers: n => updateHostSpecBadge(n)
      });
    }
    if (hostPublic && FWCloud.updateRoomState) FWCloud.updateRoomState(hostCode, { playing: true, spectate: true, viewers: specHost ? specHost.viewers : 0 });
    updateHostSpecBadge(specHost ? specHost.viewers : 0);
    FWREPLAY.setAnsHook((i, p, a) => { if (specHost && MODE === 'host') specHost.sendAns(i, p, a); });
    const hdr = FWREPLAY.getCurHeader();
    if (specHost && hdr) specHost.sendStart(hdr);
  } else if (window.FWREPLAY) {
    FWREPLAY.setAnsHook(null);
  }
  const io = {
    notify(v, m) { if (s !== SESSION) return; if (v === 0) uiNotify(m); else send({ t: 'sync', m }); },
    ask(p, req) {
      if (s !== SESSION) return new Promise(() => { });
      if (p === 0) return uiAsk(req).then(ans => { if (s === SESSION && window.FWREPLAY) FWREPLAY.pushAns(0, ans); return ans; });
      return new Promise(res => {
        const id = ++askId;
        pending[id] = ans => { if (s === SESSION && window.FWREPLAY) FWREPLAY.pushAns(1, ans); res(ans); };
        send({ t: 'ask', id, req });
      });
    }
  };
  const peerV2 = !!(oppCaps && oppCaps.ver >= 2);
  const duelOpt = { names: [nick(), oppName], decks: [myDeck, guestDeck], first: firstP, rng: window.FWREPLAY ? FWREPLAY.rng(seed) : Math.random, manualZone: [MANUAL_ZONE, peerV2 && !!oppCaps.manualZone] };
  duel = new FW.Duel(io, duelOpt); startFpsWatch(); duel.run().catch(duelErr);
}
function startReplay(rec) {
  if (!rec || !window.FWREPLAY) return;
  const prevFast = FAST;
  resetGame(); MODE = 'replay'; show('game'); const s = SESSION;
  const viewMe = rec.viewMe ? 1 : 0;
  RPL = { rec, paused: false, spdIdx: 0, resume: null };
  if (rec.looks && rec.looks[1 - viewMe]) {
    oppLook = sanitizeLook(rec.looks[1 - viewMe]);
    applyOppLook();
  }
  $('#replayBar').hidden = false;
  updateRplBar(0, rec.ans.length);
  let idx = 0;
  const waitIdle = async () => {
    while (s === SESSION && (busy || Q.length)) await sleep(60);
    if (s === SESSION && RPL.paused) await new Promise(r => { RPL.resume = r; });
  };
  const io = {
    notify(v, m) { if (s !== SESSION) return; if (v === viewMe) uiNotify(m); },
    async ask(p, req) {
      await waitIdle();
      if (s !== SESSION) return new Promise(() => { });
      const sp = RPL_SPDS[RPL.spdIdx];
      FAST = sp[2];
      await sleep(sp[3]);
      await waitIdle();
      if (s !== SESSION) return new Promise(() => { });
      const ans = idx < rec.ans.length ? rec.ans[idx++] : (req.cancel ? null : req.opts[req.opts.length - 1].id);
      updateRplBar(idx, rec.ans.length);
      return ans;
    }
  };
  duel = new FW.Duel(io, {
    names: rec.names,
    decks: rec.decks,
    first: rec.first,
    lp: rec.lp || [8000, 8000],
    rng: FWREPLAY.rng(rec.seed),
    manualZone: Array.isArray(rec.manualZone) ? rec.manualZone.slice(0, 2) : [false, false]
  });
  duel.run().catch(duelErr).finally(() => { if (s === SESSION) FAST = prevFast; });
}

/* ---------- 觀戰模式（Supabase Realtime Broadcast，預設延遲 10 秒，唯讀且隱藏雙方手牌） ---------- */
const SPEC_DELAY_MS = 10000;
let hostSpectate = false, specHost = null, specEnded = null;
let specClient = null, specStream = null, specRunner = null, specViewers = 1, specRoomCode = '', specPrevFast = false, specHeaderTimer = 0, specSyncRetryT = 0;

function updateHostSpecBadge(n) {
  const b = $('#specHostBadge'); if (!b) return;
  if (MODE === 'host' && hostSpectate && specHost) {
    b.textContent = '👁 觀戰 ' + Math.max(0, n | 0) + ' 人';
    b.hidden = false;
  } else {
    b.hidden = true;
  }
}
function stopSpecHost() {
  if (window.FWREPLAY && FWREPLAY.setAnsHook) FWREPLAY.setAnsHook(null);
  if (specHost) { try { specHost.close(); } catch (e) { } specHost = null; }
  specEnded = null;
  const b = $('#specHostBadge'); if (b) b.hidden = true;
}
function updateSpecBar(statusText) {
  const bar = $('#specBar'); if (!bar) return;
  if (MODE !== 'spectate') { bar.hidden = true; return; }
  bar.hidden = false;
  const tag = $('#specLiveTag');
  const catching = !!(specStream && V && specStream.readyAhead(specStream.nextRead) >= 2);
  if (tag) {
    tag.classList.toggle('sync', !V || catching);
    tag.innerHTML = '<i></i>' + (!V ? '連線中' : catching ? '快轉同步' : 'LIVE');
  }
  const sc = $('#specScore');
  if (sc) {
    if (statusText) sc.textContent = statusText;
    else if (V) sc.textContent = V.names[0] + ' ' + V.pl[0].lp + ' vs ' + V.pl[1].lp + ' ' + V.names[1] + '・第 ' + Math.max(1, V.turn) + ' 回合';
    else sc.textContent = '連線至房間 ' + specRoomCode + '…';
  }
  const vc = $('#specViewers');
  if (vc) vc.textContent = '👁 ' + Math.max(1, specViewers | 0) + ' 人';
}
function stopSpecClient() {
  clearTimeout(specHeaderTimer); specHeaderTimer = 0;
  clearTimeout(specSyncRetryT); specSyncRetryT = 0;
  if (specRunner) { try { specRunner.stop(); } catch (e) { } specRunner = null; }
  if (specStream) { try { specStream.destroy(); } catch (e) { } specStream = null; }
  if (specClient) { try { specClient.close(); } catch (e) { } specClient = null; }
  if (MODE === 'spectate') FAST = specPrevFast;
  specRoomCode = '';
  const bar = $('#specBar'); if (bar) bar.hidden = true;
}
function startSpectate(rawCode) {
  const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 4) return toast('房號格式不正確');
  if (!window.FWCloud || !FWCloud.joinSpectate || !window.FWREPLAY) return toast('觀戰功能暫時無法使用');
  specPrevFast = FAST;
  resetGame();
  MODE = 'spectate';
  specRoomCode = code;
  specViewers = 1;
  show('game');
  updateSpecBar('連線至房間 ' + code + '…');
  const s = SESSION;
  let runningKey = '';

  const launchSpecDuel = hdr => {
    if (s !== SESSION || MODE !== 'spectate') return;
    const key = hdr.seed + ':' + hdr.at;
    if (key === runningKey) return;
    runningKey = key;
    clearTimeout(specHeaderTimer); specHeaderTimer = 0;
    clearTimeout(specSyncRetryT); specSyncRetryT = 0;
    if (specRunner) { try { specRunner.stop(); } catch (e) { } specRunner = null; }
    if (hdr.looks && hdr.looks[1]) {
      oppLook = sanitizeLook(hdr.looks[1]);
      applyOppLook();
    }
    const waitUi = async () => {
      while (s === SESSION && MODE === 'spectate' && !FAST && (busy || Q.length)) await sleep(60);
    };
    specRunner = FWREPLAY.runStreamDuel(FW, hdr, specStream, {
      notify(v, m) {
        if (s !== SESSION || MODE !== 'spectate') return;
        if (v === 0) uiNotify(m);
      },
      async beforeAnswer(idx) {
        if (s !== SESSION || MODE !== 'spectate') return;
        const ahead = specStream ? specStream.readyAhead(idx + 1) : 0;
        FAST = ahead >= 2;
        if (!FAST) await waitUi();
        updateSpecBar();
      }
    });
    duel = specRunner.duel;
    specRunner.promise.catch(err => {
      if (s === SESSION && MODE === 'spectate') duelErr(err);
    }).finally(() => {
      if (s === SESSION && MODE === 'spectate') FAST = specPrevFast;
    });
  };

  specStream = FWREPLAY.createSyncStream({
    delayMs: SPEC_DELAY_MS,
    onNeedSync(fromIdx) {
      if (s === SESSION && MODE === 'spectate' && specClient) specClient.requestSync(fromIdx);
    },
    onHeader(hdr) { launchSpecDuel(hdr); },
    onEndReady(info) {
      if (s !== SESSION || MODE !== 'spectate') return;
      // 若對局是以投降／斷線提早結束（引擎本身尚未走到 over），顯示結果
      setTimeout(() => {
        if (s !== SESSION || MODE !== 'spectate' || isDuelOver() || !V) return;
        FINAL_V = Object.assign({}, V, { over: true, winner: info.winner, turn: info.turns || V.turn, reason: info.reason || '對戰已結束' });
        showResult();
      }, 1200);
    }
  });

  specClient = FWCloud.joinSpectate(code, {
    getNextIdx: () => (specStream ? specStream.nextRead : 0),
    onConnected() {
      if (s !== SESSION || MODE !== 'spectate') return;
      if (!specStream.header) updateSpecBar('等待房主同步對局（' + code + '）…');
    },
    onStart(payload) {
      if (s !== SESSION || MODE !== 'spectate' || !payload || !payload.header) return;
      // 房主開新局（再戰一次）時重新啟動觀戰
      if (specStream.header && (specStream.header.seed !== payload.header.seed || specStream.header.at !== payload.header.at)) {
        startSpectate(code);
        return;
      }
      specStream.setHeader(payload.header);
    },
    onAns(payload) {
      if (s !== SESSION || MODE !== 'spectate' || !payload) return;
      specStream.pushLive(payload.i, payload.p, payload.a);
    },
    onSync(payload) {
      if (s !== SESSION || MODE !== 'spectate' || !payload) return;
      specStream.pushSyncBatch(payload);
    },
    onEnd(payload) {
      if (s !== SESSION || MODE !== 'spectate' || !payload) return;
      specStream.setEnd(payload, false);
    },
    onViewers(n) {
      if (s !== SESSION || MODE !== 'spectate') return;
      specViewers = Math.max(1, n | 0);
      updateSpecBar();
    },
    onFull(max) {
      if (s !== SESSION || MODE !== 'spectate') return;
      toLobby('觀戰人數已滿（上限 ' + (max || 8) + ' 人）');
    },
    onReconnecting(n, max) {
      if (s !== SESSION || MODE !== 'spectate') return;
      updateSpecBar('連線中斷，重新連線中（' + n + '/' + max + '）…');
    },
    onDisconnected() {
      if (s !== SESSION || MODE !== 'spectate') return;
      toLobby('觀戰連線中斷');
    }
  });

  specSyncRetryT = setTimeout(() => {
    if (s === SESSION && MODE === 'spectate' && specStream && !specStream.header && specClient) specClient.requestSync(0);
  }, 4500);
  specHeaderTimer = setTimeout(() => {
    if (s === SESSION && MODE === 'spectate' && specStream && !specStream.header) {
      toLobby('無法取得觀戰資料，該房間可能已結束對戰或未開放觀戰');
    }
  }, 14000);
}
if ($('#specExit')) $('#specExit').onclick = () => { toLobby(); };
$('#rplPause').onclick = () => {
  if (MODE !== 'replay') return;
  RPL.paused = !RPL.paused;
  if (!RPL.paused && RPL.resume) { const fn = RPL.resume; RPL.resume = null; fn(); }
  updateRplBar(parseInt($('#rplProg').textContent.replace(/\D+/, ''), 10) || 0, RPL.rec ? RPL.rec.ans.length : 0);
};
$('#rplSpd').onclick = () => {
  if (MODE !== 'replay') return;
  RPL.spdIdx = (RPL.spdIdx + 1) % RPL_SPDS.length;
  FAST = RPL_SPDS[RPL.spdIdx][2];
  updateRplBar(parseInt($('#rplProg').textContent.replace(/\D+/, ''), 10) || 0, RPL.rec ? RPL.rec.ans.length : 0);
};
$('#rplExit').onclick = () => { FAST = false; toLobby(); };
/* ---------- 連線 ---------- */
const PEERPRE = 'fwduel3d-v1-';   // 3D 版房間與線上 2D 版分開
const POPT = (() => { const m = /[?&]ps=([\w.]+):(\d+)/.exec(location.search); return m ? { host: m[1], port: +m[2], path: '/', secure: false, debug: 0 } : { debug: 0 }; })();
let hostCode = '', hostPublic = false;
function myUid() { try { const u = window.FWCloud && FWCloud.user; return u ? u.id : null; } catch (e) { return null; } }
function send(m) { try { if (conn && conn.open) conn.send(m); } catch (e) { console.error(e); } }
/* 玩家對戰中途離開：離開的一方記敗、留下的一方記勝（雙方都要有登入才記得到；已分出勝負時絕不誤判） */
function pvpLive() { return (MODE === 'host' || MODE === 'guest') && V && !isDuelOver() && V.turn >= 1; }
function forfeit(result, why) { if (!pvpLive()) return; saveResult(result, why); }
function netReset() { stopSpecHost(); stopSpecClient(); if (hostPublic && hostCode && window.FWCloud) FWCloud.unpublishRoom(hostCode); try { if (conn) conn.close(); } catch (e) { } try { if (peer) peer.destroy(); } catch (e) { } conn = null; peer = null; oppRoomLook = null; oppCaps = {}; hostCode = ''; hostPublic = false; hostSpectate = false; const chk = $('#chkSpectate'); if (chk) chk.checked = false; const sw = $('#specOptWrap'); if (sw) sw.hidden = true; const cr = $('#bCopyRoom'); if (cr) cr.hidden = true; const pr = $('#bPubRoom'); if (pr) { pr.hidden = true; pr.textContent = '公開到大廳'; } }
function toLobby(msg) { netReset(); resetGame(); MODE = ''; oppUid = null; $('#menuRoom').hidden = true; $('#menuMain').hidden = false; show('lobby'); if (msg) toast(msg, 3500); }
function onData(m) {
  if (!m || !m.t) return;
  switch (m.t) {
    case 'hello': if (MODE === 'hosting') {
      if (hostPublic && hostCode && window.FWCloud) {
        if (hostSpectate && FWCloud.updateRoomState) {
          FWCloud.updateRoomState(hostCode, { playing: true, spectate: true, viewers: 0 });
        } else {
          FWCloud.unpublishRoom(hostCode); hostPublic = false;
        }
      }
      oppUid = typeof m.uid === 'string' ? m.uid.slice(0, 36) : null;
      oppName = String(m.name || '對手').slice(0, 8);
      oppDeck = FW.validDeck(m.deck) ? m.deck : null;
      oppRoomLook = sanitizeLook(m.look);
      oppCaps = m.caps && typeof m.caps === 'object' ? Object.assign({}, m.caps) : {};
      if (m.ver >= 2 && !oppCaps.ver) oppCaps.ver = m.ver;
      if (m.manualZone != null && oppCaps.manualZone == null) oppCaps.manualZone = !!m.manualZone;
      if (oppCaps.rps) {
        send({ t: 'rpsStart', name: nick() });
        openRps('host', oppName);
      } else {
        send({ t: 'start', name: nick(), uid: myUid(), look: myLook() });
        startHost(oppRoomLook);
      }
    } break;
    case 'oppDeck': if (MODE === 'guest' && FW.validDeck(m.deck)) {
      curOppDeck = m.deck.slice();
      if (RECORDED === SESSION && window.FWCloud && FWCloud.patchLastOppDeck && FWDECK.codeOf) {
        FWCloud.patchLastOppDeck(FWDECK.codeOf(curOppDeck));
      }
    } break;
    case 'replay': if (MODE === 'guest' && m.rec && window.FWREPLAY) {
      if (Array.isArray(m.rec.decks) && FW.validDeck(m.rec.decks[0])) {
        curOppDeck = m.rec.decks[0].slice();
        if (RECORDED === SESSION && window.FWCloud && FWCloud.patchLastOppDeck && FWDECK.codeOf) {
          FWCloud.patchLastOppDeck(FWDECK.codeOf(curOppDeck));
        }
      }
      FWREPLAY.saveRec(m.rec);
      const wr = $('#bWatchReplay'); if (wr) { wr.hidden = false; wr.textContent = '觀看回放'; wr.onclick = () => startReplay(m.rec); }
    } break;
    case 'rpsStart': if (MODE === 'joining' || MODE === 'guest') {
      oppName = String(m.name || oppName || '對手').slice(0, 8);
      $('#result').hidden = true;
      openRps('guest', oppName);
    } break;
    case 'rpsPick': if (RPS && (m.pick === 0 || m.pick === 1 || m.pick === 2)) {
      RPS.oppPick = m.pick & 1;
      if (RPS.myPick != null) resolveRpsHands();
    } break;
    case 'rpsOrder': if (MODE === 'hosting' || MODE === 'host') {
      closeRps();
      const first = m.wantFirst ? 1 : 0;
      send({ t: 'start', name: nick(), uid: myUid(), look: myLook(), first });
      startHost(oppRoomLook, first);
    } break;
    case 'start': if (MODE === 'joining' || MODE === 'guest') { if (typeof m.uid === 'string') oppUid = m.uid.slice(0, 36); resetGame(); MODE = 'guest'; curMyDeck = FWDECK.active(); curMyDeckName = FWDECK.activeName(); show('game'); oppLook = sanitizeLook(m.look); oppRoomLook = oppLook; applyOppLook(); startFpsWatch(); } break;
    case 'mz': if (MODE === 'host' && duel && duel.manualZone && oppCaps && oppCaps.ver >= 2) { oppCaps.manualZone = !!m.on; duel.manualZone[1] = !!m.on; } break;
    case 'sync': if (MODE === 'guest') uiNotify(m.m); break;
    case 'ask': if (MODE === 'guest') { const s = SESSION; uiAsk(m.req).then(a => { if (s === SESSION) send({ t: 'ans', id: m.id, a }); }); } break;
    case 'ans': if (MODE === 'host' && pending[m.id]) { const r = pending[m.id]; delete pending[m.id]; r(m.a); } break;
    case 'again': if (m.look) oppRoomLook = sanitizeLook(m.look); if (MODE === 'host' && FW.validDeck(m.deck)) oppDeck = m.deck.slice(); again.them = true; if (!again.me) toast('對手想再戰一次'); tryAgain(); break;
    case 'look': {
      if (MODE !== 'host' && MODE !== 'guest') break;
      const lk = sanitizeLook(m);
      oppRoomLook = lk;
      if (!V || !V.over) { oppLook = lk; applyOppLook(true); }
      break;
    }
    case 'emote': {
      if (typeof m.id !== 'string' || !EMOTE_MAP[m.id]) break;
      const now = Date.now();
      if (now - lastOppEmoteAt < 2000) break;
      lastOppEmoteAt = now;
      showEmote(1, m.id);
      break;
    }
    case 'bye': {
      if (MODE === 'guest' && FW.validDeck(m.deck)) curOppDeck = m.deck.slice();
      if (isDuelOver() || m.over) {
        if (FINAL_V) onDuelDecided(FINAL_V);
        netReset();
        $('#bAgain').disabled = true; $('#bAgain').textContent = '對手已離開';
        toast('對手已離開房間', 3000);
        break;
      }
      if (MODE === 'host' && specHost) specHost.sendEnd({ winner: 0, turns: V ? V.turn : 0, reason: '對手中途離開' });
      forfeit('win', '對手中途離開'); toLobby('對手離開了房間'); break;
    }
  }
}
function tryAgain() {
  if (again.me && again.them && MODE === 'host') {
    if (oppCaps.rps) {
      $('#result').hidden = true;
      send({ t: 'rpsStart', name: nick() });
      openRps('host', oppName);
    } else {
      send({ t: 'start', name: nick(), uid: myUid(), look: myLook() });
      startHost(oppRoomLook);
    }
  }
}
function wire(c) {
  conn = c; c.on('data', onData);
  c.on('close', () => {
    if (conn === c && (MODE === 'host' || MODE === 'guest')) {
      if (isDuelOver()) {
        netReset();
        $('#bAgain').disabled = true; $('#bAgain').textContent = '對手已離開';
        return;
      }
      if (MODE === 'host' && specHost) specHost.sendEnd({ winner: 0, turns: V ? V.turn : 0, reason: '對手連線中斷' });
      forfeit('win', '對手連線中斷'); toLobby('與對手的連線中斷');
    }
  });
  c.on('error', () => { if (conn === c && !isDuelOver()) toLobby('連線發生錯誤'); });
}
function code4() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }
function peerErr(e) {
  const t = e && e.type;
  if (t === 'peer-unavailable') toLobby('找不到這個房間，請確認房號');
  else if (t === 'unavailable-id' && MODE === 'hosting') { netReset(); host(); }
  else if (MODE === 'hosting' || MODE === 'joining') toLobby('連線服務暫時無法使用，請稍後再試');
}
async function togglePublishRoom(want) {
  if (!hostCode || !window.FWCloud) return;
  const pr = $('#bPubRoom');
  if (!want) {
    await FWCloud.unpublishRoom(hostCode);
    hostPublic = false;
    if (pr) pr.textContent = '公開到大廳';
    $('#roomMsg').textContent = '已取消公開。把房號或邀請連結傳給朋友即可加入…';
    return;
  }
  const r = await FWCloud.publishRoom(hostCode, nick(), window.FWTHEME ? FWTHEME.get() : 'classic', { spectate: hostSpectate, playing: false, viewers: 0 });
  if (r.ok) {
    hostPublic = true;
    if (r.specSupported === false) {
      hostSpectate = false;
      const chk = $('#chkSpectate'); if (chk) chk.checked = false;
      const sw = $('#specOptWrap'); if (sw) sw.hidden = true;
    }
    if (pr) pr.textContent = '已公開（取消）';
    $('#roomMsg').textContent = hostSpectate ? '已張貼至公開大廳（開放觀戰）！等待對手加入，或直接傳房號給朋友…' : '已張貼至公開大廳！等待對手加入，或直接傳房號給朋友…';
  } else {
    toast(r.missing ? '公開大廳資料表尚未啟用，請改傳邀請連結給朋友' : '公開房間失敗，請稍後再試', 3500);
  }
}
function host(opt) {
  if (typeof Peer === 'undefined') return toast('連線元件載入失敗');
  MODE = 'hosting'; const code = code4(); hostCode = ''; hostPublic = false; hostSpectate = false;
  const chk = $('#chkSpectate'); if (chk) chk.checked = false;
  const sw = $('#specOptWrap'); if (sw) sw.hidden = true;
  $('#menuMain').hidden = true; $('#menuRoom').hidden = false; $('#roomCode').textContent = '····'; $('#roomMsg').textContent = '正在建立房間…'; $('#bCopyRoom').hidden = true; const pr = $('#bPubRoom'); if (pr) { pr.hidden = true; pr.textContent = '公開到大廳'; }
  peer = new Peer(PEERPRE + code, POPT);
  peer.on('open', () => {
    hostCode = code; $('#roomCode').textContent = code; $('#roomMsg').textContent = '把房號或邀請連結傳給朋友，等待對手加入…';
    $('#bCopyRoom').hidden = false;
    if (pr) pr.hidden = false;
    if (sw && window.FWCloud && FWCloud.specSupported !== false) sw.hidden = false;
    if (opt && opt.autoPublic) togglePublishRoom(true);
  });
  peer.on('connection', c => { if (conn) { c.close(); return; } wire(c); });
  peer.on('error', peerErr);
}
if ($('#chkSpectate')) {
  $('#chkSpectate').onchange = e => {
    hostSpectate = !!e.target.checked;
    if (hostPublic && hostCode && window.FWCloud && FWCloud.updateRoomState) {
      FWCloud.updateRoomState(hostCode, { spectate: hostSpectate });
      $('#roomMsg').textContent = hostSpectate ? '已張貼至公開大廳（開放觀戰）！等待對手加入…' : '已張貼至公開大廳！等待對手加入，或直接傳房號給朋友…';
    } else if (hostSpectate && hostCode) {
      $('#roomMsg').textContent = '已勾選「開放觀戰」，按「公開到大廳」即可讓大廳玩家觀戰！';
    }
  };
}
function join(forceCode) {
  if (typeof Peer === 'undefined') return toast('連線元件載入失敗');
  if (typeof forceCode === 'string' && forceCode) $('#code').value = forceCode;
  const code = ($('#code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 4) return toast('請輸入 4 碼房號');
  MODE = 'joining'; $('#menuMain').hidden = true; $('#menuRoom').hidden = false; $('#roomCode').textContent = code; $('#roomMsg').textContent = '正在加入房間…'; $('#bCopyRoom').hidden = true;
  peer = new Peer(POPT);
  peer.on('open', () => { const c = peer.connect(PEERPRE + code, { reliable: true }); wire(c); c.on('open', () => { $('#roomMsg').textContent = '連線成功，準備開始…'; send({ t: 'hello', ver: 2, manualZone: MANUAL_ZONE, name: nick(), deck: FWDECK.active(), uid: myUid(), look: myLook(), caps: { rps: 1, ver: 2, manualZone: MANUAL_ZONE } }); }); });
  peer.on('error', peerErr);
  setTimeout(() => { if (MODE === 'joining') toLobby('加入逾時，請確認房號後再試'); }, 20000);
}
$('#bCopyRoom').onclick = async () => {
  if (!hostCode) return;
  const link = location.origin + location.pathname + '?room=' + hostCode;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch (e) { }
  if (!ok) {
    try { const ta = document.createElement('textarea'); ta.value = link; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e) { }
  }
  toast(ok ? '已複製邀請連結（房號 ' + hostCode + '）' : '邀請連結：' + link, 3500);
};
/* URL ?room=XXXX 自動帶入房號 */
(function checkRoomParam() {
  try {
    const rm = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (rm.length === 4) {
      $('#code').value = rm;
      if (history && history.replaceState) {
        const u = new URL(location.href); u.searchParams.delete('room');
        history.replaceState(null, '', u.pathname + u.search + u.hash);
      }
      setTimeout(() => toast('已帶入邀請房號 ' + rm + '，點「加入房間」即可開戰', 4500), 500);
    }
  } catch (e) { }
})();
$('#bAI').onclick = () => whenReady(() => openRps('ai', aiOppName()));
$('#bTutor').onclick = () => whenReady(() => startLocal({ tutor: true }));
$('#bHost').onclick = () => whenReady(() => host());
if ($('#bPublic')) $('#bPublic').onclick = () => whenReady(() => { if (window.FWCloud && FWCloud.openPublicLobby) FWCloud.openPublicLobby(); });
if ($('#bPubRoom')) $('#bPubRoom').onclick = () => togglePublishRoom(!hostPublic);
$('#bJoin').onclick = () => whenReady(() => join());
$('#code').addEventListener('keydown', e => { if (e.key === 'Enter') whenReady(() => join()); });
$('#bCancel').onclick = () => toLobby();
let quitT = 0;
$('#bQuit').onclick = () => {
  if (MODE === 'spectate' || MODE === 'replay') { toLobby(); return; }
  const over = isDuelOver();
  if (MODE !== 'ai' && !over) { const n = Date.now(); if (n - quitT > 3000) { quitT = n; toast(window.FWCloud && FWCloud.user ? '對戰中，再按一次「離開對戰」退出（會記一場敗）' : '對戰中，再按一次「離開對戰」即可退出房間'); return; } }
  if (!over) {
    if (MODE === 'host' && specHost) specHost.sendEnd({ winner: 1, turns: V ? V.turn : 0, reason: '房主中途離開' });
    forfeit('lose', '中途離開');
  }
  send({ t: 'bye', over, deck: MODE === 'host' && curMyDeck ? curMyDeck : null }); setTimeout(() => toLobby(), 60);
};
$('#bBack').onclick = () => {
  if (MODE === 'spectate' || MODE === 'replay') { toLobby(); return; }
  send({ t: 'bye', over: isDuelOver(), deck: MODE === 'host' && curMyDeck ? curMyDeck : null }); setTimeout(() => toLobby(), 60);
};
$('#bAgain').onclick = () => {
  if (MODE === 'ai') return openRps('ai', aiOppName());
  again.me = true; send({ t: 'again', look: myLook(), deck: FWDECK.active() }); $('#bAgain').disabled = true; $('#bAgain').textContent = '等待對手…'; tryAgain();
};
const ASSETS = []; for (let i = 0; i <= 40; i++) ASSETS.push('c' + String(i).padStart(2, '0') + '.webp' + CV);
['bg', 'board', 'pad_m', 'pad_s', 'pad_p', 'plate', 'hex', 'medal', 'btn', 'banner', 'panel', 'panel_frame'].forEach(n => ASSETS.push('ui_' + n + '.webp'));
const VFX = ['magic', 'trap', 'pillar', 'slash', 'burst', 'shield', 'heal', 'chain', 'rays']; VFX.forEach(n => ASSETS.push('vfx_' + n + '.webp'));
[1, 2, 3, 4].forEach(n => ASSETS.push('tok' + n + '.webp'));
[...new Set(Object.values(STAND))].forEach(f => ASSETS.push(f + '.webp' + CV));
['king', 'queen'].forEach(n => ASSETS.push('ch_' + n + '.webp'));
let loaded = 0; const KEEP = [];
const READY = (window.FWSW || Promise.resolve()).then(() => Promise.all(ASSETS.map(u => new Promise(res => { const im = new Image(); im.onload = im.onerror = () => { loaded++; const p = $('#loadBar'); if (p) { p.style.width = (loaded / ASSETS.length * 100) + '%'; $('#loadTxt').textContent = loaded >= ASSETS.length ? '素材載入完成' : '載入素材 ' + loaded + ' / ' + ASSETS.length; } res(); }; im.src = u; KEEP.push(im); if (im.decode) im.decode().catch(() => { }); }))));
READY.then(() => { setTimeout(() => { const l = $('#loading'); if (l) l.classList.add('done'); }, 400);
  /* 擴充卡（45–136 號、衍生物）在背景慢慢預載，不拖慢開場 */
  const more = FW.CARD_IDS.filter(i => i > 44).map(IMG).concat(['tok5.webp', 'c137.webp' + CV]).concat(EMOTES.map(e => 'emo_' + e.id + '.webp' + CV)); let k = 0;
  let warmed = false; const warm = () => { if (warmed) return; warmed = true; try { const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (c) c.postMessage({ t: 'warm' }); } catch (e) { } };
  const next = () => { if (k >= more.length) return warm(); const im = new Image(); im.onload = im.onerror = () => setTimeout(next, 30); im.src = more[k++]; KEEP.push(im); };
  for (let j = 0; j < 4; j++) next(); });
async function whenReady(fn) { if (loaded < ASSETS.length) { toast('素材載入中，請稍候…'); await READY; } fn(); }
if (window.FWSND) FWSND.music('lobby');
function onMyLookChange() {
  applyOppLook(true);
  if (MODE === 'host' || MODE === 'guest') {
    const lk = myLook();
    send({ t: 'look', theme: lk.theme, sleeve: lk.sleeve });
  }
}
document.addEventListener('fwtheme', () => {
  if (window.FWSND && $('#game').classList.contains('on')) FWSND.music(duelTrack());
  onMyLookChange();
});
document.addEventListener('fwsleeve', () => {
  if (V) render();
  syncInspectBack();
  onMyLookChange();
});
document.addEventListener('fwopplook', () => applyOppLook(true));
try { if (window.self !== window.top) document.body.classList.add('embedded'); } catch (e) { document.body.classList.add('embedded'); }
layout();
setTimeout(refreshAiDeckSel, 0);
window.FWUI = { BG, IMG, STAND, CV, toast, typeLine, show, zoom, whenReady, syncStands, showEmote, EMOTES, joinRoom: code => whenReady(() => join(code)), hostRoom: opt => whenReady(() => host(opt)), spectateRoom: code => whenReady(() => startSpectate(code)), startReplay, refreshAiDeckSel };
window.__FW = { IMG, sfx, get V() { return V; }, get PROMPT() { return PROMPT; }, answer, get duel() { return duel; }, set fast(x) { FAST = x; }, get ready() { return loaded >= ASSETS.length; }, get mode() { return MODE; }, get oppLook() { return oppLook; } };
})();
// UI26：名牌 LP 數字縮到框內（名稱用 CSS 省略號）
function fitPlates() {
  for (const s of [0, 1]) {
    const b = document.getElementById('lp' + s); if (!b) continue;
    b.style.fontSize = '';
    const row = b.parentElement, pb = row && row.parentElement; if (!pb || !pb.clientWidth) continue;
    const cs = getComputedStyle(pb);
    const inner = pb.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const i = row.querySelector('i');
    const avail = inner - (i ? i.offsetWidth : 0) - 8;
    const w = b.getBoundingClientRect().width;
    if (w > avail && avail > 10) b.style.fontSize = (parseFloat(getComputedStyle(b).fontSize) * avail / w * 0.96) + 'px';
  }
}
window.addEventListener('resize', () => { setTimeout(fitPlates, 60); });
try { const mo = new MutationObserver(() => fitPlates()); ['lp0', 'lp1'].forEach(id => { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true, characterData: true, subtree: true }); }); } catch (e) { }
try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitPlates(); }); } catch (e) { }
