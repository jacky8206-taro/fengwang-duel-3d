/* 封王決鬥 — 進階演出
   卡片放大浮出、鎖鏈連鎖、召喚門、素材漩渦、攻擊宣言與衝擊、傷害與致命一擊、階段橫幅、
   數值變化、送墓吸入、蓋放與表示形式徽記、無效封印。
   所有畫面都畫在 #fx 圖層（螢幕座標），不影響遊戲邏輯。 */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
let H = { T: () => 1, big: () => true, BG: i => (window.FWSLEEVE ? FWSLEEVE.url() : 'url(c00.webp)') };
const FX = {
  init(h) { H = Object.assign(H, h); }
};
const lite = () => (H.fxq ? H.fxq() === 'std' : false) || RM.matches;
const layer = () => $('#fx');
function mk(cls, parent, html) { const n = document.createElement('div'); n.className = cls; if (html != null) n.innerHTML = html; (parent || layer()).appendChild(n); return n; }
/* 場上層級的小特效放在 #fx 最底下，不會蓋住放大的卡片或橫幅 */
function low(n) { const f = layer(); if (n.parentNode === f && f.firstChild !== n) f.insertBefore(n, f.firstChild); return n; }
function clampPt(p, mx, my) { return { x: Math.max(mx, Math.min(innerWidth - mx, p.x)), y: Math.max(my, Math.min(innerHeight - my, p.y)) }; }
function at(n, x, y) { n.style.left = x + 'px'; n.style.top = y + 'px'; return n; }
function size(n, w, h) { n.style.width = w + 'px'; n.style.height = (h == null ? w : h) + 'px'; return n; }
/* 有立繪的同仁：動作只讓立繪本身做，卡片留在原位 */
function figOf(el) { const u = el && el.dataset && el.dataset.u; if (!u) return null; const d = document.querySelector('#stands .sd[data-u="' + u + '"]:not(.gone)'); return d ? d.querySelector('.pose') : null; }
function rect(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top, b: r.bottom }; }
function anim(n, kf, o) { try { const a = n.animate(kf, o); if (H.track) H.track(a); return a.finished.catch(() => { }); } catch (e) { return Promise.resolve(); } }
/* 會被「點擊略過」提前結束的等待 */
const wait = ms => H.wait ? H.wait(ms) : sleep(ms);
/* 延遲出現的小特效：若玩家已點擊略過就不再出現 */
/* 音效：略過中就不播 */
const snd = (n, o) => { if (H.sfx && !(H.skipping && H.skipping())) H.sfx(n, o); };
const soon = (fn, ms) => setTimeout(() => { if (!(H.skipping && H.skipping())) fn(); }, ms);
function later(n, ms) { setTimeout(() => n.remove(), ms); return n; }
const rnd = (a, b) => a + Math.random() * (b - a);
FX.rect = rect;
FX.dbg = () => ({ big: H.big(), T: H.T(), lite: lite() });

/* ---------- 共用小特效 ---------- */
function shake(lv) {
  if (RM.matches) return; const st = $('#stage'); if (!st) return;
  st.classList.remove('shake', 'shake2', 'shake3'); void st.offsetWidth; st.classList.add(lv >= 3 ? 'shake3' : lv === 2 ? 'shake2' : 'shake');
  if (lv >= 2) { const g = $('#game'); g.classList.remove('jolt'); void g.offsetWidth; g.classList.add('jolt'); }
}
FX.shake = shake;
function punchStage() {
  if (RM.matches) return; const st = $('#stage'); if (!st) return;
  st.classList.remove('punch'); void st.offsetWidth; st.classList.add('punch');
  setTimeout(() => st.classList.remove('punch'), 110);
}
function flash(kind, ms) { const f = later(mk('scrflash ' + (kind || '')), ms || 260); f.style.animationDuration = (ms || 260) + 'ms'; }
FX.flash = flash;
function sparks(x, y, n, cls, dist) {
  if (lite()) n = Math.ceil(n / 2);
  for (let k = 0; k < n; k++) {
    const s = at(mk('spark ' + (cls || '')), x, y); const a = rnd(0, Math.PI * 2), d = (dist || 120) * rnd(.45, 1.1);
    const sz = rnd(3, 7); size(s, sz, sz);
    anim(s, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px),calc(-50% + ' + Math.sin(a) * d + 'px)) scale(.2)', opacity: 0 }], { duration: rnd(420, 760), easing: 'cubic-bezier(.15,.7,.3,1)' }).then(() => s.remove());
  }
}
FX.sparks = sparks;
function streaks(x, y, n, cls, dist) {
  if (RM.matches) return;
  if (lite()) n = Math.max(4, Math.ceil(n / 2));
  const D = dist || Math.min(innerWidth, innerHeight) * .3;
  for (let k = 0; k < n; k++) {
    const s = at(mk('streak ' + (cls || 'gold')), x, y);
    const a = rnd(0, Math.PI * 2);
    const len = rnd(32, 92), th = rnd(2, 4.4);
    const d0 = rnd(6, 22), d1 = D * rnd(.55, 1.35);
    size(s, len, th);
    const x0 = Math.cos(a) * d0, y0 = Math.sin(a) * d0;
    const x1 = Math.cos(a) * d1, y1 = Math.sin(a) * d1;
    anim(s, [
      { transform: 'translate(calc(-50% + ' + x0.toFixed(1) + 'px),calc(-50% + ' + y0.toFixed(1) + 'px)) rotate(' + a.toFixed(3) + 'rad) scaleX(.45)', opacity: 1 },
      { transform: 'translate(calc(-50% + ' + ((x0 + x1) * .45).toFixed(1) + 'px),calc(-50% + ' + ((y0 + y1) * .45).toFixed(1) + 'px)) rotate(' + a.toFixed(3) + 'rad) scaleX(1.75)', opacity: 1, offset: .26 },
      { transform: 'translate(calc(-50% + ' + x1.toFixed(1) + 'px),calc(-50% + ' + y1.toFixed(1) + 'px)) rotate(' + a.toFixed(3) + 'rad) scaleX(.18)', opacity: 0 }
    ], { duration: rnd(300, 520), easing: 'cubic-bezier(.12,.88,.22,1)', fill: 'forwards' }).then(() => s.remove());
  }
}
FX.streaks = streaks;
function proceduralSpikes(x, y, opt) {
  const W = innerWidth || 800, H2 = innerHeight || 600;
  const maxR = Math.hypot(Math.max(x, W - x), Math.max(y, H2 - y)) * 1.18;
  const minDim = Math.min(W, H2);
  const full = !!opt.fullFlash;
  const count = lite() ? (full ? 16 : 12) : (opt.lethal ? 36 : full ? 28 : 18);
  let outerD = '', coreD = '';
  // 極座標隨機角度雜訊放射尖刺（重擊延伸至畫面外無斷尾；輕擊收斂為銳利菱形光針）
  for (let k = 0; k < count; k++) {
    const baseA = (k / count) * Math.PI * 2 + rnd(-0.14, 0.14);
    if (full) {
      const dw = rnd(0.01, 0.048);
      const r0 = minDim * rnd(0.07, 0.18);
      const r1 = maxR * rnd(1.05, 1.32);
      const x0 = x + Math.cos(baseA) * r0, y0 = y + Math.sin(baseA) * r0;
      const x1 = x + Math.cos(baseA - dw) * r1, y1 = y + Math.sin(baseA - dw) * r1;
      const x2 = x + Math.cos(baseA + dw) * r1, y2 = y + Math.sin(baseA + dw) * r1;
      outerD += 'M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + 'L' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + 'Z';
    } else {
      const dw = rnd(0.008, 0.022);
      const r0 = minDim * rnd(0.04, 0.09);
      const rM = minDim * rnd(0.16, 0.28);
      const r1 = minDim * rnd(0.34, 0.62);
      const x0 = x + Math.cos(baseA) * r0, y0 = y + Math.sin(baseA) * r0;
      const xm1 = x + Math.cos(baseA - dw) * rM, ym1 = y + Math.sin(baseA - dw) * rM;
      const x1 = x + Math.cos(baseA) * r1, y1 = y + Math.sin(baseA) * r1;
      const xm2 = x + Math.cos(baseA + dw) * rM, ym2 = y + Math.sin(baseA + dw) * rM;
      outerD += 'M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + 'L' + xm1.toFixed(1) + ' ' + ym1.toFixed(1) + 'L' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'L' + xm2.toFixed(1) + ' ' + ym2.toFixed(1) + 'Z';
    }
  }
  // 中心不規則漫畫星爆剪影
  const pts = opt.lethal ? 14 : 10;
  const coreR = Math.max(opt.S || 70, minDim * 0.14) * (opt.lethal ? 1.55 : full ? 1.25 : 0.9);
  for (let k = 0; k < pts * 2; k++) {
    const a = (k / (pts * 2)) * Math.PI * 2 + rnd(-0.08, 0.08);
    const r = (k % 2 === 0 ? coreR * rnd(0.75, 1.35) : coreR * rnd(0.22, 0.42));
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    coreD += (k === 0 ? 'M' : 'L') + px.toFixed(1) + ' ' + py.toFixed(1);
  }
  coreD += 'Z';
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'imp-spikes ' + (full ? (opt.lethal ? 'full lethal' : 'full') : 'light' + (opt.mine ? '' : ' opp')));
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H2);
  svg.style.transformOrigin = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
  const pOut = document.createElementNS(ns, 'path');
  pOut.setAttribute('d', outerD); pOut.setAttribute('class', 'imp-out');
  const pCore = document.createElementNS(ns, 'path');
  pCore.setAttribute('d', coreD); pCore.setAttribute('class', 'imp-core');
  svg.appendChild(pOut); svg.appendChild(pCore);
  layer().appendChild(svg);
  const dur = full ? (opt.lethal ? 260 : 220) : 190;
  svg.style.setProperty('--id', dur + 'ms');
  setTimeout(() => svg.remove(), dur + 40);
  return svg;
}
async function impactFrame(x, y, opt) {
  opt = opt || {};
  const fullFlash = !!(opt.heavy || opt.direct || opt.lethal) && H.big() && !lite() && !RM.matches;
  const holdMs = fullFlash ? (opt.lethal ? 124 : 92) : (opt.hitStop || 72);
  if (!RM.matches) proceduralSpikes(x, y, Object.assign({}, opt, { fullFlash }));
  let post = null;
  if (fullFlash) {
    post = mk('imp-post' + (opt.lethal ? ' lethal' : ''));
    post.style.setProperty('--ipd', holdMs + 'ms');
    const sl = at(mk('imp-x' + (opt.direct || opt.lethal ? ' hot' : '')), x, y);
    const sz = Math.min(innerWidth, innerHeight) * (opt.lethal ? .86 : .64);
    size(sl, sz, sz);
    sl.style.setProperty('--ia', ((opt.ang || -0.6) * 180 / Math.PI).toFixed(1) + 'deg');
    later(sl, 240);
  }
  try {
    await wait(holdMs);
  } finally {
    if (post) post.remove();
  }
  // 回彩瞬間：高速方向性拖尾粒子往外噴發
  const dist = Math.min(innerWidth, innerHeight) * (opt.lethal ? .48 : opt.direct ? .4 : opt.heavy ? .34 : .25);
  const mainCls = (opt.direct || opt.lethal) ? 'fire' : opt.mine ? 'gold' : 'pink';
  streaks(x, y, opt.lethal ? 34 : opt.direct ? 26 : opt.heavy ? 22 : 14, mainCls, dist);
  if (fullFlash) streaks(x, y, opt.lethal ? 12 : 8, 'cyan', dist * 1.12);
}
FX.impactFrame = impactFrame;
function ring(x, y, w, cls, ms) { const r = later(size(at(mk('shock ' + (cls || '')), x, y), w), ms || 600); r.style.animationDuration = (ms || 600) + 'ms'; return r; }
FX.ring = ring;

/* ---------- 徽記（攻擊表示交叉雙劍／守備表示盾牌） ---------- */
const SWORD = '<g><path d="M50 4 L56 14 L56 62 L44 62 L44 14 Z"/><rect x="32" y="61" width="36" height="7" rx="2"/><rect x="46.5" y="68" width="7" height="16" rx="2"/><circle cx="50" cy="89" r="5.5"/></g>';
const EMB = {
  atk: '<svg viewBox="0 0 100 100" class="emb-svg"><g transform="rotate(42 50 50)">' + SWORD + '</g><g transform="rotate(-42 50 50)">' + SWORD + '</g></svg>',
  def: '<svg viewBox="0 0 100 100" class="emb-svg"><path d="M50 5 L88 19 V47 C88 71 71 87 50 96 C29 87 12 71 12 47 V19 Z"/><path class="in" d="M50 17 L78 27 V47 C78 64 66 77 50 84 C34 77 22 64 22 47 V27 Z"/><path d="M50 30 L58 46 L50 70 L42 46 Z"/></svg>'
};
FX.emblem = function (cardEl, kind) {
  if (!cardEl) return; const r = rect(cardEl); const w = Math.max(44, Math.min(110, r.w * 1.05));
  const e = low(later(size(at(mk('emblem ' + kind, null, EMB[kind] || EMB.atk), r.x, r.y), w), 1150));
  low(kind === 'atk' ? ring(r.x, r.y, w * 1.6, 'gold', 650) : ring(r.x, r.y, w * 1.5, 'cyan', 650));
  return e;
};

/* ---------- 卡片放大浮出（出勤／發動／反轉） ---------- */
FX.enhanceShow = function (w, e, src) {
  w.classList.add('fx2', e.k === 'act' ? 'k-act' : e.k === 'flip' ? 'k-flip' : 'k-sum');
  const sc = w.querySelector('.sc'); if (!sc) return;
  sc.insertAdjacentHTML('afterbegin', '<i class="se"></i>'); sc.insertAdjacentHTML('beforeend', '<i class="ss"></i>');
  const r = rect(w);
  if (src) {
    const s = rect(src); w.style.setProperty('--dx', (s.x - r.x).toFixed(0) + 'px'); w.style.setProperty('--dy', (s.y - r.y).toFixed(0) + 'px'); w.style.setProperty('--s0', Math.max(.12, Math.min(.9, s.w / r.w)).toFixed(3));
  } else { w.style.setProperty('--dx', '0px'); w.style.setProperty('--dy', (innerHeight * .4).toFixed(0) + 'px'); w.style.setProperty('--s0', '.3'); }
  // 卡片落定瞬間的火花、衝擊環與該卡專屬 00GameDevs 程序化特效
  const T = H.T();
  const isMon = typeof FW !== 'undefined' && FW.D && FW.D[e.i] && FW.D[e.i].kind === 'm';
  soon(() => {
    if (!w.isConnected) return;
    const q = rect(w);
    sparks(q.x, q.y, 18, e.p === H.me() ? 'gold' : 'pink', q.w * .9);
    ring(q.x, q.y, q.w * 1.9, e.p === H.me() ? 'gold' : 'pink', 600);
  }, 190 * T);
};

/* ---------- 召喚門（特殊出勤、上級出勤 — 結合 #41 星紋之門） ---------- */
FX.gate = async function (opp, cardId) {
  if (!H.big()) return; const T = H.T();
  const c = H.center(!opp); const S = Math.min(innerWidth, innerHeight) * (lite() ? .62 : .54); snd('summon_big');
  let h = '<i class="g-ring"></i><i class="g-ring g-ring2"></i><i class="g-frame"></i><i class="g-core"></i>';
  for (let k = 0; k < 4; k++) h += '<i class="g-ar" style="--r:' + (k * 90) + 'deg"></i>';
  const nb = lite() ? 4 : 7; for (let k = 0; k < nb; k++) h += '<i class="g-bm" style="--r:' + (k * (360 / nb) + rnd(-12, 12)).toFixed(0) + 'deg;--d:' + (rnd(0, .25)).toFixed(2) + 's"></i>';
  const dim = mk('gdim'); dim.style.setProperty('--gx', c.x + 'px'); dim.style.setProperty('--gy', c.y + 'px'); dim.style.setProperty('--gt', (1050 * T) + 'ms'); later(dim, 1050 * T + 100);
  const g = size(at(mk('gate' + (opp ? ' opp' : ''), null, h), c.x, c.y), S);
  g.style.setProperty('--gt', (1050 * T) + 'ms');
  soon(() => { flash('white', 220); shake(1); }, 560 * T);
  await wait(760 * T); later(g, 500 * T + 100);
};

/* ---------- 素材展示與漩渦 ---------- */
FX.materials = async function (e, els) {
  const T = H.T(); if (!H.big()) { els.forEach(x => x && sparks(rect(x).x, rect(x).y, 10, 'pink', 60)); await wait(150 * T); return; }
  const n = e.us.length, c = { x: innerWidth / 2, y: innerHeight * .46 };
  const W = Math.min(innerWidth * (n > 1 ? .3 : .38), lite() ? 150 : 200), gap = W * .18;
  const box = mk('mats' + (e.k === 'banish' ? ' v-ban' : ''));
  box.innerHTML = '<i class="m-dim"></i><div class="m-vortex"><i></i><i></i><i></i></div><div class="m-title">' + (e.k === 'tribute' ? '解放' : '辭退素材') + '</div>';
  box.style.setProperty('--mt', (1500 * T) + 'ms');
  const cards = [];
  for (let k = 0; k < n; k++) {
    const back = window.FWSLEEVE ? FWSLEEVE.url() : 'url(c00.webp)';
    const img = els[k] && els[k].style.backgroundImage && !/c00|sleeve_/.test(els[k].style.backgroundImage) ? els[k].style.backgroundImage : (e.is[k] ? H.BG(e.is[k]) : back);
    const cd = mk('m-card', box); cd.style.backgroundImage = img; size(cd, W, W * 812 / 560);
    const tx = c.x + (k - (n - 1) / 2) * (W + gap); at(cd, tx, c.y); cards.push({ cd, tx });
    if (els[k]) { const s = rect(els[k]); cd.style.setProperty('--fx', (s.x - tx) + 'px'); cd.style.setProperty('--fy', (s.y - c.y) + 'px'); cd.style.setProperty('--fs', (s.w / W).toFixed(3)); els[k].style.visibility = 'hidden'; }
    else { cd.style.setProperty('--fx', '0px'); cd.style.setProperty('--fy', (innerHeight * .35) + 'px'); cd.style.setProperty('--fs', '.3'); }
  }
  await wait(700 * T);
  box.classList.add('suck'); snd('absorb', { vol: 1.6 }); const vt = box.querySelector('.m-vortex'); size(at(vt, c.x, c.y), Math.min(innerWidth, innerHeight) * .9);
  await Promise.all(cards.map(({ cd, tx }, k) => anim(cd, [
    { transform: 'translate(-50%,-50%)', opacity: 1, filter: 'brightness(1)' },
    { transform: 'translate(calc(-50% + ' + (c.x - tx) * .5 + 'px),-50%) rotate(' + (k % 2 ? 200 : -200) + 'deg) scale(.6)', opacity: 1, filter: 'brightness(1.8)', offset: .55 },
    { transform: 'translate(calc(-50% + ' + (c.x - tx) + 'px),-50%) rotate(' + (k % 2 ? 540 : -540) + 'deg) scale(.05)', opacity: 0, filter: 'brightness(3)' }
  ], { duration: 650 * T + 100, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' })));
  flash('white', 240); sparks(c.x, c.y, 26, 'gold', 220); ring(c.x, c.y, 360, 'gold', 700);
  await wait(180 * T); later(box, 420);
  els.forEach(x => { if (x) x.style.visibility = ''; });
};

/* ---------- 鎖鏈 ---------- */
function chainBetween(parent, a, b, cls, stagger) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
  const L = Math.max(16, Math.min(28, innerWidth * .02 + 2)), n = Math.max(3, Math.floor(len / (L * .78)));
  const wrap = mk('chainline ' + (cls || ''), parent); at(wrap, a.x, a.y); wrap.style.width = len + 'px'; wrap.style.transform = 'rotate(' + ang + 'deg)'; wrap.style.setProperty('--L', L + 'px');
  for (let k = 0; k < n; k++) { const lk = mk('lk' + (k % 2 ? ' side' : ''), wrap); lk.style.left = (k * L * .78) + 'px'; lk.style.animationDelay = (stagger ? k * stagger : 0) + 'ms'; }
  return wrap;
}
function breakChain(wrap) {
  if (!wrap) return; const lks = [...wrap.querySelectorAll('.lk')];
  lks.forEach(lk => { const r = rect(lk); const f = mk('lkf'); at(f, r.x, r.y); size(f, r.w, r.h); const a = rnd(-Math.PI, 0), d = rnd(60, 160);
    anim(f, [{ transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px),calc(-50% + ' + (Math.sin(a) * d + 140) + 'px)) rotate(' + rnd(-540, 540) + 'deg)', opacity: 0 }], { duration: rnd(500, 800), easing: 'cubic-bezier(.3,.1,.6,1)' }).then(() => f.remove()); });
  wrap.remove();
}
/* 連鎖卡片排列：最新的在前，舊的往後退、縮小，中間留空隙讓鎖鏈露出來 */
function chainLayout(n) {
  const port = document.body.classList.contains('port') || innerWidth < 640;
  const W = port ? Math.min(innerWidth * .36, 150) : Math.min(innerWidth * .19, 210), R = 812 / 560;
  const pos = {}; const first = Math.max(1, n - 2);
  let x = port ? innerWidth * .62 : innerWidth * .6, y = port ? innerHeight * .6 : innerHeight * .56;
  for (let k = n; k >= first; k--) {
    const d = n - k, s = Math.pow(.8, d), w = W * s;
    if (k < n) { const nw = pos[k + 1].w; if (port) { x -= W * .3; y -= (nw * R + w * R) / 2 + W * .2; } else { x -= (nw + w) / 2 + W * .26; y -= W * .16; } }
    pos[k] = { x, y, s, w, z: 10 - d };
  }
  return { W, pos, port, first };
}
/* 鎖鏈的兩端：舊卡的右緣（直式畫面為下緣）接到新卡的左緣（上緣） */
function chainEnds(L, k) {
  const a = L.pos[k], b = L.pos[k + 1], R = 812 / 560;
  return L.port ? [{ x: a.x + a.w * .1, y: a.y + a.w * R * .4 }, { x: b.x - b.w * .1, y: b.y - b.w * R * .4 }]
               : [{ x: a.x + a.w * .38, y: a.y + a.w * .12 }, { x: b.x - b.w * .38, y: b.y - b.w * .12 }];
}
function chainCard(box, img, p, P, H2) {
  const cd = mk('ch-card' + (p === H.me() ? '' : ' o'), box); cd.style.backgroundImage = img; size(cd, P.w, P.w * 812 / 560); at(cd, P.x, P.y); cd.style.zIndex = P.z; return cd;
}
let CHV = null;
FX.chainLink = async function (n, list) {
  const T = H.T(); if (n < 2 || !H.big()) return false;
  if (CHV) CHV.remove();
  const box = CHV = mk('chv'); box.innerHTML = '<i class="c-dim"></i><div class="c-word"><b>CHAIN</b></div><i class="c-lines"></i>';
  const L = chainLayout(n), prev = chainLayout(n - 1);
  const els = {};
  for (let k = L.first; k <= n; k++) {
    const it = list[k]; if (!it) continue; const P = L.pos[k];
    const cd = els[k] = chainCard(box, H.BG(it.i), it.p, P);
    if (k < n) cd.insertAdjacentHTML('beforeend', '<i class="ch-n">' + k + '</i>');
    if (k < n) { const Q = prev.pos[k] || P; anim(cd, [{ transform: 'translate(calc(-50% + ' + (Q.x - P.x) + 'px),calc(-50% + ' + (Q.y - P.y) + 'px)) scale(' + (Q.w / P.w).toFixed(3) + ')' }, { transform: 'translate(-50%,-50%)' }], { duration: 320 * T + 60, easing: 'cubic-bezier(.3,.8,.3,1)' }); }
    else anim(cd, [{ transform: 'translate(calc(-50% + ' + innerWidth * .5 + 'px),-50%) rotateY(-70deg) scale(1.5)', opacity: 0 }, { transform: 'translate(-50%,-50%) rotateY(-14deg) rotateZ(-4deg) scale(1.08)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-50%) rotateY(-12deg) rotateZ(-4deg)' }], { duration: 420 * T + 80, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' });
  }
  // 鎖鏈：前一張接到新的一張，逐節甩出
  await wait(300 * T + 60);
  for (let k = L.first; k < n; k++) {
    if (!els[k] || !els[k + 1]) continue;
    const [a, b] = chainEnds(L, k);
    const w = chainBetween(box, a, b, k === n - 1 ? 'new' : '', k === n - 1 ? 26 * T : 0); w.style.zIndex = 20;
  }
  snd('chain', { rate: 1 + Math.min(4, n - 2) * .05 });
  soon(() => {
    const ends = chainEnds(L, n - 1), e = ends[1];
    sparks(e.x, e.y, 16, 'cyan', 90); ring(e.x, e.y, 120, 'cyan', 450); shake(1);
  }, 240 * T);
  // 大數字
  const P = L.pos[n]; const num = at(mk('ch-big' + (list[n].p === H.me() ? '' : ' o'), box, String(n)), P.x - P.w * .42, P.y + P.w * .6);
  num.style.fontSize = Math.max(64, P.w * .78) + 'px';
  await wait(950 * T);
  box.classList.add('out'); await wait(220); box.remove(); if (CHV === box) CHV = null;
  return true;
};
FX.chainResolve = async function (n, list, total) {
  const T = H.T(); if (total < 2 || !H.big()) return;
  if (CHV) CHV.remove();
  const box = CHV = mk('chv res'); box.innerHTML = '<i class="c-dim"></i>';
  const L = chainLayout(n), els = {}, links = {};
  for (let k = L.first; k <= n; k++) { const it = list[k]; if (!it) continue; els[k] = chainCard(box, H.BG(it.i), it.p, L.pos[k]); els[k].insertAdjacentHTML('beforeend', '<i class="ch-n">' + k + '</i>'); }
  for (let k = L.first; k < n; k++) { if (!els[k] || !els[k + 1]) continue; const [a, b] = chainEnds(L, k); links[k] = chainBetween(box, a, b, '', 0); links[k].style.zIndex = 20; }
  const top = els[n]; top.classList.add('resolving');
  await wait(380 * T);
  if (links[n - 1]) { const e = chainEnds(L, n - 1)[1]; snd('chain_break'); breakChain(links[n - 1]); sparks(e.x, e.y, 16, 'cyan', 110); flash('soft', 160); }
  const P = L.pos[n]; ring(P.x, P.y, P.w * 2.2, 'cyan', 500);
  await anim(top, [{ transform: 'translate(-50%,-50%)', opacity: 1, filter: 'brightness(2)' }, { transform: 'translate(-50%,-50%) scale(1.25)', opacity: 0, filter: 'brightness(3) blur(4px)' }], { duration: 300 * T + 60, easing: 'ease-in', fill: 'forwards' });
  box.classList.add('out'); await wait(160); box.remove(); if (CHV === box) CHV = null;
};
FX.clearChain = () => { if (CHV) { CHV.remove(); CHV = null; } };
/* 側邊的小連鎖堆疊：鎖鏈斷開 */
FX.miniBreak = function (x) {
  if (!x) return; const r = rect(x);
  for (let k = 0; k < 6; k++) { const f = at(mk('lkf small'), r.x + rnd(-6, 6), r.b + 4); size(f, 8, 12); const a = rnd(-Math.PI, 0);
    anim(f, [{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * 50 + 'px),calc(-50% + ' + (Math.sin(a) * 40 + 70) + 'px)) rotate(' + rnd(-360, 360) + 'deg)', opacity: 0 }], { duration: 600 }).then(() => f.remove()); }
};

/* ---------- 階段橫幅（全 6 階段：斜體英文大字＋11px 中文副標） ---------- */
const PH_META = {
  draw:    ['DRAW PHASE',    '抽牌階段'],
  standby: ['STANDBY PHASE', '準備階段'],
  main1:   ['MAIN PHASE 1',  '主要階段 1'],
  battle:  ['BATTLE PHASE',  '戰鬥階段'],
  main2:   ['MAIN PHASE 2',  '主要階段 2'],
  end:     ['END PHASE',     '結束階段']
};
FX.phase = async function (ph, mine) {
  const meta = PH_META[ph]; if (!meta) return;
  const T = H.T(), big = ph === 'battle', fastSpd = T < .6;
  snd(big ? 'battle' : 'phase');
  const b = mk('phb' + (big ? ' big' : '') + (mine ? '' : ' o'), null, '<div class="ph-band"><i class="ph-lines"></i><b>' + meta[0] + '</b><small>' + meta[1] + '</small></div>');
  const ms = fastSpd ? 350 : Math.round((big ? 1250 : 650) * T);
  b.style.setProperty('--pd', ms + 'ms');
  if (big && !fastSpd) soon(() => shake(1), Math.round(240 * T));
  await wait(Math.round(ms * (big ? .9 : .78)));
  later(b, Math.round(ms * .3) + 60);
};

/* ---------- 攻擊宣言 ---------- */
function startAnim(n, kf, o) {
  try { const a = n.animate(kf, o); if (H.track) H.track(a); return a; } catch (e) { return null; }
}
function clearFigAnims(fig) {
  if (!fig) return;
  const sd = fig.closest && fig.closest('.sd');
  if (sd) sd.classList.remove('rise');
  try { fig.getAnimations().forEach(a => a.cancel()); } catch (e) { }
}
FX.declare = async function (aEl, target, atkVal, mine) {
  snd('declare');
  const T = H.T(); const ra = rect(aEl), rb = target;
  const ang = Math.atan2(rb.y - ra.y, rb.x - ra.x), len = Math.hypot(rb.x - ra.x, rb.y - ra.y);
  // 攻擊者浮起並轉向目標
  const fig = figOf(aEl);
  if (fig) clearFigAnims(fig);
  const f = fig || at(size(mk('fly atkfly' + (mine ? '' : ' o')), ra.w, ra.h), ra.l, ra.t); if (!fig) { f.style.backgroundImage = aEl.style.backgroundImage; aEl.style.visibility = 'hidden'; }
  const deg = ang * 180 / Math.PI;
  const tilt = Math.max(-18, Math.min(18, (mine ? deg + 90 : deg - 90) * .25));
  const upA = startAnim(f, [{ transform: 'none' }, { transform: 'translateY(-' + (ra.h * .22) + 'px) scale(1.22) rotate(' + tilt + 'deg)', offset: .35 }, { transform: 'translateY(-' + (ra.h * .22) + 'px) scale(1.22) rotate(' + tilt + 'deg)', offset: .8 }, { transform: 'none' }], { duration: 980 * T + 120, easing: 'cubic-bezier(.3,.9,.3,1)' });
  // 瞄準線與鎖定準星
  const aim = at(mk('aim' + (mine ? '' : ' o')), ra.x, ra.y); aim.style.width = len + 'px'; aim.style.transform = 'translateY(-50%) rotate(' + ang + 'rad)'; aim.style.setProperty('--ad', (900 * T + 100) + 'ms');
  const lk = size(at(mk('lockon' + (mine ? '' : ' o'), null, '<i></i><i></i>'), rb.x, rb.y), Math.max(70, Math.min(170, rb.w * 1.4))); lk.style.setProperty('--ad', (900 * T + 100) + 'ms');
  // 攻擊力數字
  if (atkVal != null) { const nn = at(mk('atkn' + (mine ? '' : ' o'), null, String(atkVal)), ra.x, ra.t - ra.h * .2); nn.style.setProperty('--ad', (1000 * T + 100) + 'ms'); later(nn, 1000 * T + 120); }
  soon(() => sparks(ra.x, ra.y - ra.h * .2, 12, mine ? 'gold' : 'pink', ra.w), 260 * T);
  try {
    if (upA) await upA.finished.catch(() => { });
  } finally {
    if (upA) try { upA.cancel(); } catch (e) { }
    if (!fig) { f.remove(); aEl.style.visibility = ''; }
    aim.remove(); lk.remove();
  }
};

/* ---------- 戰鬥衝擊 ---------- */
let LAST_HIT = null;
FX.strike = async function (aEl, tgtEl, tgtRect, info) {
  const T = H.T(); const ra = rect(aEl), rb = tgtEl ? rect(tgtEl) : tgtRect;
  const dx = rb.x - ra.x, dy = rb.y - ra.y, ang = Math.atan2(dy, dx);
  const fig = figOf(aEl), tfig = figOf(tgtEl);
  if (fig) clearFigAnims(fig);
  const f = fig || at(size(mk('fly atkfly hitting' + (info.mine ? '' : ' o')), ra.w, ra.h), ra.l, ra.t); if (!fig) { f.style.backgroundImage = aEl.style.backgroundImage; aEl.style.visibility = 'hidden'; }
  let a1 = null, a2 = null, a3 = null;
  try {
    // 蓄力後衝刺，留下殘影
    const back = 'translate(' + (-dx * .08) + 'px,' + (-dy * .08) + 'px) scale(1.15)';
    const lunge = 'translate(' + dx * .86 + 'px,' + dy * .86 + 'px) scale(1.3)';
    soon(() => snd('dash'), 120 * T);
    a1 = startAnim(f, [{ transform: 'none' }, { transform: back }], { duration: 160 * T + 40, easing: 'ease-out', fill: 'forwards' });
    if (a1) await a1.finished.catch(() => { });
    const comet = at(mk('comet' + (info.mine ? '' : ' o')), ra.x, ra.y); comet.style.width = Math.hypot(dx, dy) + 'px'; comet.style.transform = 'translateY(-50%) rotate(' + ang + 'rad)'; later(comet, 520);
    if (!lite() && !fig) for (let k = 1; k <= 3; k++) soon(() => { const g = at(size(mk('fx-ghost'), ra.w, ra.h), ra.l + dx * k * .22, ra.t + dy * k * .22); g.style.backgroundImage = aEl.style.backgroundImage; later(g, 380); }, k * 34 * T);
    a2 = startAnim(f, [{ transform: back }, { transform: lunge }], { duration: 170 * T + 40, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' });
    if (a1) { try { a1.cancel(); } catch (e) { } a1 = null; }
    if (a2) await a2.finished.catch(() => { });
    // 命中
    LAST_HIT = { x: rb.x, y: rb.y, t: performance.now() };
    snd('impact'); if (H.haptic) H.haptic(20);
    if (info.def && info.av <= info.dv) snd('block', { delay: .02 }); else if (info.def) snd('chain_break', { vol: .7, rate: .8 });
    const S = Math.max(rb.w, ra.w);
    const blocked = info.def && info.av <= info.dv, broke = info.def && info.av > info.dv;
    const heavy = !blocked && (info.direct || (info.av != null && info.av >= 2200));
    if (tgtEl && !blocked) { const sk = tfig || tgtEl; sk.classList.remove('struck'); void sk.offsetWidth; sk.classList.add('struck'); setTimeout(() => sk.classList.remove('struck'), 500); }
    if (blocked || broke) {
      H.vfx('shield', rb.x, rb.y, S * 2.2, S * 2.2, 'v-shield', 900 * T + 100);
    }
    if (broke) soon(() => shieldShatter(rb.x, rb.y, S * 1.1), 160 * T);
    if (!blocked) {
      // 命中瞬間同步程序化衝擊幀（重擊／直擊：雙段黑白反相閃幀＋命中頓幀；輕擊：命中點放射星爆）
      H.vfx('slash', rb.x, rb.y, S * 3.4, S * 1.7, 'v-slash', 560 * T + 100, ang - Math.PI / 6);
      await impactFrame(rb.x, rb.y, { heavy, direct: !!info.direct, mine: !!info.mine, ang, S, hitStop: 80 });
      // 回彩爆發：衝擊波、粒子、短震與鏡頭衝擊
      H.vfx('burst', rb.x, rb.y, S * 2.6, S * 2.6, 'v-burst', 640 * T + 100);
      ring(rb.x, rb.y, S * 3.2, 'white', 520); if (!lite()) ring(rb.x, rb.y, S * 4.6, 'gold thin', 760);
      const waveR = Math.min(innerWidth, innerHeight) * (info.direct ? .65 : .55);
      ring(rb.x, rb.y, waveR, 'hitwave' + (info.direct ? ' direct' : ''), 420);
      const sp = later(mk('spdl-scr' + (info.direct ? ' direct' : '')), 300);
      sp.style.setProperty('--ox', (rb.x / Math.max(1, innerWidth) * 100).toFixed(1) + '%');
      sp.style.setProperty('--oy', (rb.y / Math.max(1, innerHeight) * 100).toFixed(1) + '%');
      at(size(later(mk('spdl'), 460), S * 5.5), rb.x, rb.y);
      sparks(rb.x, rb.y, 22, info.mine ? 'gold' : 'pink', S * 1.6);
      flash(info.direct ? 'direct' : 'white', info.direct ? 200 : 120);
      punchStage();
      shake(info.direct ? 3 : 2);
    } else {
      H.vfx('burst', rb.x, rb.y, S * 2.2, S * 2.2, 'v-burst', 540 * T + 100);
      ring(rb.x, rb.y, S * 2.8, 'cyan', 480);
      sparks(rb.x, rb.y, 16, 'cyan', S * 1.4);
      flash('soft', 110);
      punchStage();
      shake(1);
      await wait(90);
    }
    // 收回（先啟動收回動畫、立即取消 a2 的 forwards 殘留，避免收回結束瞬間閃回目標點）
    a3 = startAnim(f, [{ transform: lunge }, { transform: blocked ? 'translate(' + (-dx * .12) + 'px,' + (-dy * .12) + 'px) rotate(' + (rnd(-1, 1) > 0 ? 12 : -12) + 'deg)' : 'translate(' + dx * .4 + 'px,' + dy * .4 + 'px) scale(1.1)', offset: .45 }, { transform: 'none' }], { duration: (blocked ? 520 : 380) * T + 60, easing: 'cubic-bezier(.2,.8,.3,1)' });
    if (a2) { try { a2.cancel(); } catch (e) { } a2 = null; }
    if (a3) await a3.finished.catch(() => { });
  } finally {
    [a1, a2, a3].forEach(a => { if (a) try { a.cancel(); } catch (e) { } });
    if (fig) clearFigAnims(fig); else { f.remove(); aEl.style.visibility = ''; }
  }
};
function shieldShatter(x, y, R) {
  for (let k = 0; k < (lite() ? 8 : 14); k++) { const s = at(mk('hexf'), x + rnd(-R * .4, R * .4), y + rnd(-R * .4, R * .4)); const z = rnd(10, 22); size(s, z, z * 1.1); const a = rnd(0, Math.PI * 2), d = rnd(R * .5, R * 1.4);
    anim(s, [{ transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px),calc(-50% + ' + Math.sin(a) * d + 'px)) rotate(' + rnd(-300, 300) + 'deg) scale(.4)', opacity: 0 }], { duration: rnd(500, 850), easing: 'cubic-bezier(.2,.7,.3,1)' }).then(() => s.remove()); }
}
FX.lastHit = () => LAST_HIT && performance.now() - LAST_HIT.t < 2500 ? LAST_HIT : null;

/* ---------- 破壞 ---------- */
FX.destroy = function (r, gyEl) {
  snd('destroy');
  const T = H.T();
  H.vfx('pillar', r.x, r.y + r.h * .55, r.w * 1.6, r.h * 2.6, 'v-pillar v-purple', 900 * T + 100);
  ring(r.x, r.y, r.w * 2.4, 'purple', 650);
  if (lite()) return;
  const g = gyEl ? rect(gyEl) : null;
  for (let k = 0; k < 10; k++) {
    const s = at(mk('smoke'), r.x + rnd(-r.w * .4, r.w * .4), r.y + rnd(-r.h * .3, r.h * .3)); const z = rnd(14, 30); size(s, z, z);
    const tx = g ? (g.x - r.x) * rnd(.5, 1) : rnd(-40, 40), ty = g ? (g.y - r.y) * rnd(.5, 1) : rnd(-80, -30);
    anim(s, [{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { opacity: .9, offset: .2 }, { transform: 'translate(calc(-50% + ' + tx + 'px),calc(-50% + ' + ty + 'px)) scale(1.6)', opacity: 0 }], { duration: rnd(700, 1100) * T + 100, delay: k * 25, easing: 'ease-out' }).then(() => s.remove());
  }
};

/* ---------- 送墓／辭退：牌堆吸入 ---------- */
FX.absorb = function (pileEl, kind) {
  snd('absorb');
  if (!pileEl) return; const r = rect(pileEl);
  const v = low(later(size(at(mk('absorb ' + kind), r.x, r.y), r.w * 2.4), 900)); v.innerHTML = '<i></i>';
  if (kind === 'rm') {
    H.vfx('pillar', r.x, r.y + r.h * .5, r.w * 1.4, r.h * 2.4, 'v-pillar v-purple', 900);
  }
  sparks(r.x, r.y, 10, kind === 'rm' ? 'pink' : 'cyan', r.w);
};

/* ---------- 數值變化 ---------- */
FX.statDelta = function (zone, delta) {
  if (zone && delta) snd(delta > 0 ? 'stat_up' : 'stat_dn');
  if (!zone || !delta) return; const st = zone.querySelector('.stat') || zone; const r = rect(st);
  const t = low(at(mk('sdelta ' + (delta > 0 ? 'up' : 'dn'), null, (delta > 0 ? '▲ +' : '▼ ') + delta), r.x, r.t - 6)); later(t, 1300);
  st.classList.remove('chg'); void st.offsetWidth; st.classList.add('chg');
  const card = zone.querySelector('.card');
  if (card) {
    const c = rect(card);
    H.vfx(delta > 0 ? 'heal' : 'burst', c.x, c.y, c.w * 1.8, c.w * 1.8, delta > 0 ? 'v-heal' : 'v-burst', 900);
  }
};

/* ---------- 傷害 ---------- */
const CRK_N = 6, CRK_Q = (() => { const sc = document.querySelector('script[src*="duelfx.js"]'); const m = sc && sc.src.match(/\?v=[^&]*/); return m ? m[0] : ''; })();
const crackUrl = k => 'ui_crack_0' + k + '.webp' + CRK_Q;
const pickCrack = (() => { let last = 0; return () => { let k; do { k = 1 + Math.floor(Math.random() * CRK_N); } while (k === last); last = k; return k; }; })();
try { for (let k = 1; k <= CRK_N; k++) { const im = new Image(); im.src = crackUrl(k); } } catch (e) { }
function crackAt(x, y, R) {
  const sz = R * 2.6;
  const im = document.createElement('img'); im.className = 'crack'; im.alt = ''; im.draggable = false; im.src = crackUrl(pickCrack());
  im.style.cssText = 'left:' + (x - sz / 2).toFixed(0) + 'px;top:' + (y - sz / 2).toFixed(0) + 'px;width:' + sz.toFixed(0) + 'px;height:' + sz.toFixed(0) + 'px;--rot:' + Math.floor(rnd(0, 360)) + 'deg;--fl:' + (Math.random() < .5 ? -1 : 1);
  layer().appendChild(im); setTimeout(() => im.remove(), 2600);
  for (let k = 0; k < (lite() ? 8 : 18); k++) { const s = at(mk('debris'), x, y); const z = rnd(5, 14); size(s, z, z * rnd(.6, 1.2)); const a = rnd(0, Math.PI * 2), dd = rnd(R * .4, R * 1.2);
    anim(s, [{ transform: 'translate(-50%,-50%) rotate(0)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * dd + 'px),calc(-50% + ' + (Math.sin(a) * dd * .7 - 60) + 'px)) rotate(' + rnd(-400, 400) + 'deg)', opacity: 1, offset: .55 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * dd * 1.2 + 'px),calc(-50% + ' + (Math.sin(a) * dd * .7 + 80) + 'px)) rotate(' + rnd(-600, 600) + 'deg)', opacity: 0 }], { duration: rnd(800, 1300), easing: 'cubic-bezier(.2,.6,.5,1)' }).then(() => s.remove()); }
}
function addPersistentCrack(side, screenPt) {
  const pl = $('#plane'), cr = $('#cracks');
  if (!pl || !cr) return;
  const pw = pl.offsetWidth, ph = pl.offsetHeight;
  if (!pw || !ph) return;
  const pr = pl.getBoundingClientRect();
  let lx = pw * (.5 + rnd(-.22, .22));
  let ly = ph * (side === 1 ? .25 : .75);
  if (screenPt && pr.width > 10 && pr.height > 10) {
    lx = (screenPt.x - pr.left) / pr.width * pw + rnd(-16, 16);
    ly = (screenPt.y - pr.top) / pr.height * ph + rnd(-12, 12);
  }
  lx = Math.max(pw * .12, Math.min(pw * .88, lx));
  ly = side === 1
    ? Math.max(ph * .08, Math.min(ph * .44, ly))
    : Math.max(ph * .56, Math.min(ph * .92, ly));
  const sz = Math.max(60, pw * rnd(.30, .42));
  const im = document.createElement('img');
  im.className = 'pcrack'; im.alt = ''; im.draggable = false; im.src = crackUrl(pickCrack());
  im.style.cssText = 'left:' + (lx - sz / 2).toFixed(1) + 'px;top:' + (ly - sz / 2).toFixed(1) + 'px;width:' + sz.toFixed(1) + 'px;height:' + sz.toFixed(1) + 'px;--rot:' + Math.floor(rnd(0, 360)) + 'deg;--fl:' + (Math.random() < .5 ? -1 : 1);
  cr.appendChild(im);
  while (cr.children.length > 12) cr.removeChild(cr.firstChild);
}
FX.clearCracks = function () {
  const cr = $('#cracks');
  if (cr) { cr.innerHTML = ''; cr.classList.remove('final'); }
};
FX.finalBlow = async function (pt, side) {
  snd('final'); if (H.haptic) H.haptic([30, 40, 60]);
  if (H.duck) H.duck(.25, 4);
  const cr = $('#cracks'); if (cr && cr.children.length) cr.classList.add('final');
  const T = H.T(); const big = H.big();
  if (big) {
    const txt = '<span>' + 'FINAL BLOW ! '.repeat(12) + '</span>';
    later(mk('fbm l', null, txt), 2300 * T + 300); later(mk('fbm r', null, txt), 2300 * T + 300);
    flash('gold', 420);
    await wait(420 * T);
  }
  const p = clampPt(pt || { x: innerWidth / 2, y: innerHeight * .3 }, innerWidth * .2, innerHeight * .2);
  await impactFrame(p.x, p.y, { heavy: true, direct: true, lethal: true, mine: true, ang: -0.78, S: Math.min(innerWidth, innerHeight) * .26 });
  flash('white', 300); punchStage(); shake(3);
  ring(p.x, p.y, Math.min(innerWidth, innerHeight) * 1.1, 'white big', 900); ring(p.x, p.y, Math.min(innerWidth, innerHeight) * .7, 'gold', 700);
  at(size(later(mk('spdl big'), 800), Math.max(innerWidth, innerHeight) * 1.3), p.x, p.y);
  const d3 = !!(window.B3D && B3D.ready && B3D.on && document.body.classList.contains('b3d'));
  if (big && !d3) { const c = side == null ? p : H.center(side === 0); crackAt(c.x, c.y, Math.min(innerWidth, innerHeight) * .42); }
  sparks(p.x, p.y, 40, 'gold', 320);
};
FX.damage = async function (side, n, lpEl, plateEl, heal) {
  const T = H.T(); const pr = rect(plateEl);
  const hit = !heal && FX.lastHit();
  const cur = +lpEl.textContent || 0, to = Math.max(0, cur + (heal ? n : -n));
  const lethal = !heal && to <= 0 && cur > 0;
  // 3D 盤面：裂痕直接刻在 3D 決鬥盤上；最後一擊時輸家半場的盤面塌下去
  const d3 = !!(window.B3D && B3D.ready && B3D.on && document.body.classList.contains('b3d'));
  if (!heal && n > 0) { if (d3) B3D.crack(side, n); else addPersistentCrack(side, hit); }
  if (lethal && d3) B3D.collapse(side);
  if (lethal) await FX.finalBlow(hit || (d3 && B3D.sidePt(side)) || pr, side);
  if (!lethal) snd(heal ? 'heal' : 'damage');
  const p = clampPt(hit || (d3 && B3D.sidePt(side)) || H.center(side === 0), Math.min(220, innerWidth * .26), Math.min(150, innerHeight * .2));
  const big = at(mk('dmgx' + (heal ? ' heal' : '') + (lethal ? ' lethal' : ''), null, '<i class="dx-ring"></i><b>' + (heal ? '+' : '') + n + '</b>'), p.x, p.y);
  big.style.setProperty('--dd', (1250 * T + 300) + 'ms'); later(big, 1250 * T + 320);
  if (!heal) { H.vfx('burst', pr.x, pr.y, 240, 240, 'v-burst', 700 * T + 100); const vg = later(mk('vign ' + (side === 0 ? 'me' : 'opp')), 900); vg.addEventListener('animationend', () => vg.remove(), { once: true }); if (!hit) shake(1); }
  else { H.vfx('heal', pr.x, pr.y - 20, 260, 260, 'v-heal', 1200 * T + 100); }
  plateEl.classList.remove('hit', 'healed'); void plateEl.offsetWidth; plateEl.classList.add(heal ? 'healed' : 'hit');
  // 生命值條：主條立刻縮，白色殘影延遲跟上
  const bar = plateEl.querySelector('.lpbar span'), lb = plateEl.querySelector('.lpbar');
  if (bar && lb) { let gh = lb.querySelector('.lpghost'); if (!gh) { gh = document.createElement('i'); gh.className = 'lpghost'; lb.insertBefore(gh, bar); }
    gh.style.transition = 'none'; gh.style.width = Math.max(0, Math.min(100, cur / 80)) + '%'; void gh.offsetWidth; gh.style.transition = ''; bar.style.width = Math.max(0, Math.min(100, to / 80)) + '%'; setTimeout(() => { gh.style.width = Math.max(0, Math.min(100, to / 80)) + '%'; }, 40); }
  lpEl.classList.remove('drain', 'gain', 'flash-red'); void lpEl.offsetWidth;
  lpEl.classList.add(heal ? 'gain' : 'drain');
  if (!heal) { lpEl.classList.add('flash-red'); setTimeout(() => lpEl.classList.remove('flash-red'), 220); }
  await H.countLP(lpEl, cur, to, (lethal ? 1300 : 700) * T);
  setTimeout(() => lpEl.classList.remove('drain', 'gain'), 500);
  if (lethal) { plateEl.classList.add('ko'); }
  await wait(220 * T);
};

/* ---------- 無效封印（結合 #53 闇鏈崩陣） ---------- */
FX.stamp = async function (txt) {
  snd('negate');
  const T = H.T(); const s = at(mk('seal', null, '<i></i><b>' + txt + '</b>'), innerWidth / 2, innerHeight * .44); later(s, 1100 * T + 200);
  soon(() => shake(1), 160 * T); await wait(650 * T);
};

window.FWFX = FX;
})();
