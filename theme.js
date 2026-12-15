/* 封王決鬥 — 對戰場景主題（12 套）與卡套（11 套）獨立大縮圖外觀視窗 */
(function () {
'use strict';
const KEY = 'fwduel-theme';
const SKEY = 'fwduel-sleeve';
const OKEY = 'fwduel-show-opp-look';
const THEMES = [
  ['classic', '經典遺跡'],
  ['xmas', '聖誕雪夜'],
  ['grave', '幽靜墓園'],
  ['glacier', '冰雪荒原'],
  ['volcano', '火山熔爐'],
  ['forest', '毒花森林'],
  ['lab', '異形實驗室'],
  ['library', '魔法書廊'],
  ['gears', '齒輪城鎮'],
  ['ruins', '古代遺跡'],
  ['demon', '暗黑魔殿'],
  ['island', '秘境海島']
];
const SLEEVES = [
  ['default', '原版', 'c00.webp'],
  ['sleeve_01', '幽魂墓碑', 'sleeve_01.webp'],
  ['sleeve_02', '冰晶雪原', 'sleeve_02.webp'],
  ['sleeve_03', '熔岩火山', 'sleeve_03.webp'],
  ['sleeve_04', '毒花藤蔓', 'sleeve_04.webp'],
  ['sleeve_05', '異形科技', 'sleeve_05.webp'],
  ['sleeve_06', '魔法符文', 'sleeve_06.webp'],
  ['sleeve_07', '古銅齒輪', 'sleeve_07.webp'],
  ['sleeve_08', '遺跡符石', 'sleeve_08.webp'],
  ['sleeve_09', '暗黑魔紋', 'sleeve_09.webp'],
  ['sleeve_10', '秘境獸牙', 'sleeve_10.webp']
];
const PARTS = ['bg', 'board', 'pad_m', 'pad_s', 'pad_p', 'medal', 'banner'];
const RM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

let cur = 'classic';
try { const v = localStorage.getItem(KEY); if (THEMES.some(t => t[0] === v)) cur = v; } catch (e) { }
let curSleeve = 'default';
try { const v = localStorage.getItem(SKEY); if (SLEEVES.some(s => s[0] === v)) curSleeve = v; } catch (e) { }
let showOppLook = true;
try { showOppLook = localStorage.getItem(OKEY) !== '0'; } catch (e) { }

const validTheme = t => THEMES.some(x => x[0] === t) ? t : 'classic';
const validSleeve = s => SLEEVES.some(x => x[0] === s) ? s : 'default';
const name = t => (THEMES.find(x => x[0] === t) || THEMES[0])[1];
const themeAsset = (t, part) => (t === 'classic' ? 'ui_' : t + '_') + part + '.webp';
const sleeveObj = s => SLEEVES.find(x => x[0] === s) || SLEEVES[0];
const sleeveFile = s => sleeveObj(s)[2];
const sleeveName = s => sleeveObj(s)[1];

const loaded = {};
function preload(t) {
  t = validTheme(t);
  if (t === 'classic') return Promise.resolve();
  if (loaded[t]) return loaded[t];
  loaded[t] = Promise.all(PARTS.map(n => new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = t + '_' + n + '.webp'; })));
  return loaded[t];
}
const sleeveLoaded = {};
function preloadSleeve(s) {
  const f = sleeveFile(s);
  if (sleeveLoaded[f]) return sleeveLoaded[f];
  sleeveLoaded[f] = new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = f; });
  return sleeveLoaded[f];
}

/* 環境粒子：各主題專屬輕量 CSS 粒子（背景一層＋前景少量），尊重減少動態效果 */
const AMBIENT = {
  xmas:    { kind: 'snow',    n: [72, 12], dur: [11, 9],  sz: [1.5, 3.2, 4, 5],   dx: 18 },
  grave: { kind: 'star',   n: [50, 8],  dur: [14, 11], sz: [1.5, 3, 3.5, 3],   dx: 8  },
  glacier: { kind: 'frost',   n: [52, 10], dur: [11, 8.5], sz: [2, 3.5, 5, 4.5],  dx: 16 },
  volcano: { kind: 'ember',   n: [46, 10], dur: [7, 5.5], sz: [2, 3.5, 4, 4],     dx: 16 },
  forest: { kind: 'sky',     n: [36, 7],  dur: [12, 9.5], sz: [2.5, 4, 5, 4],    dx: 16 },
  lab: { kind: 'bubble',  n: [38, 8],  dur: [11, 9],  sz: [3.5, 6, 7, 6],     dx: 12 },
  library: { kind: 'star',   n: [50, 8],  dur: [14, 11], sz: [1.5, 3, 3.5, 3],   dx: 8  },
  gears: { kind: 'steam',   n: [32, 6],  dur: [10, 8],  sz: [5, 8, 10, 8],      dx: 14 },
  ruins: { kind: 'frost',   n: [52, 10], dur: [11, 8.5], sz: [2, 3.5, 5, 4.5],  dx: 16 },
  demon: { kind: 'ember',   n: [46, 10], dur: [7, 5.5], sz: [2, 3.5, 4, 4],     dx: 16 },
  island: { kind: 'sky',     n: [36, 7],  dur: [12, 9.5], sz: [2.5, 4, 5, 4],    dx: 16 }
};
let curAmbient = '';
function fillParticles(box, cfg, n, big) {
  const [sMin, sSpan, bMin, bSpan] = cfg.sz;
  const baseDur = big ? cfg.dur[1] : cfg.dur[0];
  for (let k = 0; k < n; k++) {
    const f = document.createElement('i'); f.className = 'flk';
    const s = (big ? bMin + Math.random() * bSpan : sMin + Math.random() * sSpan);
    const o = big ? (.48 + Math.random() * .32) : (.38 + Math.random() * .44);
    f.style.cssText = '--x:' + (Math.random() * 100).toFixed(1) + 'vw;--s:' + s.toFixed(1) + 'px;--d:' + (baseDur + Math.random() * (baseDur * .85)).toFixed(1) + 's;--dl:-' + (Math.random() * 20).toFixed(1) + 's;--dx:' + ((Math.random() - .5) * cfg.dx).toFixed(1) + 'vw;--o:' + o.toFixed(2) + ';--r:' + Math.round(Math.random() * 360) + 'deg';
    box.appendChild(f);
  }
}
function snow(themeId) {
  const cfg = typeof themeId === 'string' ? AMBIENT[themeId] : (themeId ? AMBIENT.xmas : null);
  let back = document.getElementById('snowBack'), front = document.getElementById('snowFront');
  if (!cfg || RM.matches) {
    if (back) back.remove(); if (front) front.remove();
    curAmbient = ''; return;
  }
  if (curAmbient === cfg.kind && back && front) return;
  if (back) back.remove(); if (front) front.remove();
  curAmbient = cfg.kind;
  const lite = innerWidth < 700;
  back = document.createElement('div'); back.id = 'snowBack'; back.dataset.pt = cfg.kind;
  fillParticles(back, cfg, lite ? Math.round(cfg.n[0] * .5) : cfg.n[0], false);
  const bg = document.getElementById('bg'); (bg || document.body).appendChild(back);
  front = document.createElement('div'); front.id = 'snowFront'; front.dataset.pt = cfg.kind;
  fillParticles(front, cfg, lite ? Math.round(cfg.n[1] * .55) : cfg.n[1], true);
  document.body.appendChild(front);
}

/* ---------- 獨立外觀挑選視窗（場地主題＋卡套大縮圖） ---------- */
let lookModal = null, lookTab = 'theme', lookBuilt = false;

function ensureModal() {
  if (lookModal) return lookModal;
  const ov = document.createElement('div');
  ov.id = 'lookModal';
  ov.className = 'ov';
  ov.hidden = true;
  ov.innerHTML =
    '<div class="modalin lookin">' +
      '<div class="ribbon">場地與卡套外觀</div>' +
      '<div class="dktabs looktabs" id="lookTabs">' +
        '<button type="button" data-tab="theme" class="on">3D 場地</button>' +
        '<button type="button" data-tab="sleeve">卡套外觀（' + SLEEVES.length + '）</button>' +
      '</div>' +
      '<div class="lookbody" id="lookBody">' +
        '<div class="lookgrid themes" id="lookThemes"></div>' +
        '<div class="lookgrid sleeves" id="lookSleeves" hidden></div>' +
      '</div>' +
      '<div class="lookopt">' +
        '<div class="lookopt-txt"><b>顯示對手外觀</b><small>關閉時對手半場改用自己的主題與卡套</small></div>' +
        '<button type="button" class="looktog" id="bShowOpp" role="switch" aria-checked="true"></button>' +
      '</div>' +
      '<div class="mbtns lookfoot">' +
        '<span class="lookcur" id="lookCur"></span>' +
        '<button type="button" class="btn" id="lookClose">完成</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  lookModal = ov;

  ov.addEventListener('pointerdown', e => e.stopPropagation());
  ov.addEventListener('click', e => { if (e.target === ov) closeLook(); });
  ov.querySelector('#lookClose').onclick = closeLook;
  ov.querySelector('#bShowOpp').onclick = () => setShowOpp(!showOppLook);
  ov.querySelector('#lookTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (b) setLookTab(b.dataset.tab);
  });
  ov.querySelector('#lookThemes').addEventListener('click', e => {
    const card = e.target.closest('[data-t3]');
    if (!card) return;
    const t = card.dataset.t3, B = window.B3D;
    if (B && B.theme && B.theme() === t) return;
    try { localStorage.setItem('fwduel3d-theme', t); } catch (er) { }
    look3dLabels();
    if (B && B.setTheme) B.setTheme(t); else location.reload();   // 換 3D 場地要重新載入模型
  });
  ov.querySelector('#lookSleeves').addEventListener('click', e => {
    const card = e.target.closest('[data-s]');
    if (card) applySleeve(card.dataset.s, true);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && lookModal && !lookModal.hidden) closeLook();
  });
  return ov;
}

function populateGallery() {
  if (lookBuilt) return;
  lookBuilt = true;
  const tBox = document.getElementById('lookThemes');
  const sBox = document.getElementById('lookSleeves');
  if (tBox) {
    // 3D 版：只列 3D 場地（2D 版的平面場地在 3D 盤面不會用到）
    const T3 = (window.B3D && window.B3D.themes) || { gears: '齒輪城鎮', volcano: '熔岩黑曜' };
    tBox.innerHTML = Object.keys(T3).map(k =>
      '<button type="button" class="lkcard tcard t3card" data-t3="' + k + '">' +
        '<div class="lkthumb"><img class="lk3d" src="pg_thumb_' + k + '.webp" alt="" decoding="async" onerror="this.src=\'' + (k === 'gears' ? 'lob_bg.webp' : 'volcano_bg.webp') + '\'"><em class="lkbadge">使用中</em></div>' +
        '<span class="lkname">' + T3[k] + '</span>' +
      '</button>').join('') + '<p class="lk3dnote">換場地後會重新載入一次，讓新的 3D 模型生效。</p>';
  }
  if (false) {
    tBox.innerHTML = THEMES.map(([k, label]) =>
      '<button type="button" class="lkcard tcard" data-t="' + k + '">' +
        '<div class="lkthumb">' +
          '<img class="lkbg" src="' + themeAsset(k, 'bg') + '" alt="" decoding="async">' +
          '<img class="lkboard" src="' + themeAsset(k, 'board') + '" alt="" decoding="async">' +
          '<img class="lkmedal" src="' + themeAsset(k, 'medal') + '" alt="" decoding="async">' +
          '<em class="lkbadge">使用中</em>' +
        '</div>' +
        '<span class="lkname">' + label + '</span>' +
      '</button>'
    ).join('');
  }
  if (sBox) {
    sBox.innerHTML = SLEEVES.map(([k, label, file]) =>
      '<button type="button" class="lkcard scard" data-s="' + k + '">' +
        '<div class="lksthumb">' +
          '<img src="' + file + '" alt="" decoding="async">' +
          '<em class="lkbadge">使用中</em>' +
        '</div>' +
        '<span class="lkname">' + label + '</span>' +
      '</button>'
    ).join('');
  }
}

function setLookTab(tab) {
  lookTab = tab === 'sleeve' ? 'sleeve' : 'theme';
  if (!lookModal) return;
  lookModal.querySelectorAll('#lookTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === lookTab));
  const tBox = document.getElementById('lookThemes');
  const sBox = document.getElementById('lookSleeves');
  if (tBox) tBox.hidden = lookTab !== 'theme';
  if (sBox) sBox.hidden = lookTab !== 'sleeve';
  const body = document.getElementById('lookBody');
  if (body) body.scrollTop = 0;
}

function openLook(tab) {
  const ov = ensureModal();
  populateGallery();
  setLookTab(tab || lookTab);
  labels();
  sleeveLabels();
  syncOppToggle();
  const lset = document.getElementById('lobbySet');
  if (lset && !lset.hidden) {
    lset.hidden = true;
    const bLSet = document.getElementById('bLSet');
    if (bLSet) { bLSet.setAttribute('aria-expanded', 'false'); bLSet.classList.remove('on'); }
  }
  const gm = document.getElementById('gearMenu');
  if (gm) gm.hidden = true;
  ov.hidden = false;
}

function closeLook() {
  if (lookModal) lookModal.hidden = true;
}

function syncFootSummary() {
  const f = document.getElementById('lookCur');
  const T3 = (window.B3D && window.B3D.themes) || { gears: '齒輪城鎮', volcano: '熔岩黑曜' };
  if (f) f.textContent = '目前：' + (T3[cur3d()] || '齒輪城鎮') + '・' + sleeveName(curSleeve);
  const s = document.getElementById('lsetLookTxt');
  if (s) s.textContent = (T3[cur3d()] || '齒輪城鎮') + '／' + sleeveName(curSleeve);
  const tb = document.getElementById('lsetLookBg');
  if (tb) tb.style.backgroundImage = 'url(pg_thumb_' + cur3d() + '.webp),url(' + (cur3d() === 'gears' ? 'lob_bg.webp' : 'volcano_bg.webp') + ')';
  const ts = document.getElementById('lsetLookSlv');
  if (ts) ts.style.backgroundImage = 'url(' + sleeveFile(curSleeve) + ')';
}

function cur3d() { try { return (window.B3D && window.B3D.theme && window.B3D.theme()) || localStorage.getItem('fwduel3d-theme') || 'gears'; } catch (e) { return 'gears'; } }
function look3dLabels() { const c = cur3d(); document.querySelectorAll('#lookThemes [data-t3]').forEach(b => b.classList.toggle('on', b.dataset.t3 === c)); }
function labels() {
  look3dLabels();
  const g = document.getElementById('bTheme'); if (g) g.textContent = '場景：' + name(cur);
  syncFootSummary();
}
function sleeveLabels() {
  document.querySelectorAll('#lookSleeves [data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === curSleeve));
  const g = document.getElementById('bSleeve'); if (g) g.textContent = '卡套：' + sleeveName(curSleeve);
  syncFootSummary();
}

function apply(t, save) {
  cur = THEMES.some(x => x[0] === t) ? t : 'classic';
  const go = () => {
    THEMES.forEach(([k]) => document.body.classList.toggle('theme-' + k, k === cur));
    snow(cur);
    labels();
    document.dispatchEvent(new CustomEvent('fwtheme', { detail: cur }));
  };
  if (save) try { localStorage.setItem(KEY, cur); } catch (e) { }
  // 先把新主題的圖載好再切換，避免畫面閃一下空白
  preload(cur).then(go);
}

function applySleeve(s, save) {
  curSleeve = SLEEVES.some(x => x[0] === s) ? s : 'default';
  const u = 'url(' + sleeveFile(curSleeve) + ')';
  const go = () => {
    document.documentElement.style.setProperty('--back', u);
    sleeveLabels();
    document.dispatchEvent(new CustomEvent('fwsleeve', { detail: curSleeve }));
  };
  if (save) try { localStorage.setItem(SKEY, curSleeve); } catch (e) { }
  preloadSleeve(curSleeve).then(go);
}

function ui() {
  // 1. 大廳右上角獨立「外觀」按鈕（若 HTML 沒有就動態補上）
  const ltools = document.querySelector('#lobby > .ltools');
  let bLook = document.getElementById('bLook');
  if (ltools && !bLook) {
    bLook = document.createElement('button');
    bLook.type = 'button';
    bLook.id = 'bLook';
    bLook.className = 'btn dark sm';
    bLook.textContent = '外觀';
    const bLSet = document.getElementById('bLSet');
    ltools.insertBefore(bLook, bLSet || null);
  }
  if (bLook) bLook.onclick = () => openLook('theme');

  // 2. 大廳「設定」選單內保留一個精簡外觀捷徑列（點一下就開啟大縮圖視窗）
  const main = document.getElementById('lobbySet') || document.getElementById('menuMain');
  if (main && !main.querySelector('.lookrow')) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lookrow';
    row.innerHTML =
      '<span class="lkmini"><i class="lkm-bg" id="lsetLookBg"></i><i class="lkm-slv" id="lsetLookSlv"></i></span>' +
      '<span class="lkmeta"><small>場地與卡套外觀</small><b id="lsetLookTxt"></b></span>' +
      '<em class="lkgo">更換 ›</em>';
    row.onclick = () => openLook('theme');
    main.insertBefore(row, main.firstChild);
  }

  // 3. 對戰齒輪選單內的「場景」「卡套」直接開啟對應分頁的大縮圖視窗
  const g = document.getElementById('bTheme');
  if (g) g.onclick = () => openLook('theme');
  const gs = document.getElementById('bSleeve');
  if (gs) gs.onclick = () => openLook('sleeve');
}

function syncOppToggle() {
  const b = document.getElementById('bShowOpp');
  if (!b) return;
  b.classList.toggle('on', showOppLook);
  b.setAttribute('aria-checked', showOppLook ? 'true' : 'false');
  b.textContent = showOppLook ? '已開啟' : '已關閉';
}
function setShowOpp(v) {
  showOppLook = !!v;
  try { localStorage.setItem(OKEY, showOppLook ? '1' : '0'); } catch (e) { }
  syncOppToggle();
  document.dispatchEvent(new CustomEvent('fwopplook', { detail: showOppLook }));
}

// 立即設定 --back 變數避免首幀閃爍
document.documentElement.style.setProperty('--back', 'url(' + sleeveFile(curSleeve) + ')');
window.FWTHEME = {
  apply: t => apply(t, true),
  get: () => cur,
  valid: validTheme,
  preload,
  showOpp: () => showOppLook,
  setShowOpp,
  list: THEMES,
  open: tab => openLook(tab || 'theme')
};
window.FWSLEEVE = {
  apply: s => applySleeve(s, true),
  get: () => curSleeve,
  valid: validSleeve,
  preload: preloadSleeve,
  url: s => 'url(' + sleeveFile(s == null ? curSleeve : s) + ')',
  file: s => sleeveFile(s == null ? curSleeve : s),
  list: SLEEVES,
  open: () => openLook('sleeve')
};
ui();
apply(cur, false);
applySleeve(curSleeve, false);
})();
