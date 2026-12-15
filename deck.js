/* 封王決鬥 — 牌組編輯 */
(function () {
'use strict';
const D = FW.D, TXT = FWTXT.TXT, ICON = FWTXT.ICON;
const { BG, toast, typeLine, show, zoom, whenReady } = FWUI;
const KEY = 'fwduel-decks';
const MIN = 40, MAX = 60;
const lim = i => FW.maxCopies(i);          // 依禁止・限制卡表的上限（沒列出的卡 3 張）
const LIMTAG = { 0: '禁止', 1: '限制 1', 2: '限制 2' };
const DEF_IDS = () => FW.DEFAULT_DECK.slice();
const POOL = [];            // 每個卡名一張代表卡
const REP = {};             // 卡名 → 代表卡 id
FW.CARD_IDS.forEach(i => { const n = D[i].name; if (REP[n] == null) { REP[n] = i; POOL.push(i); } });
const repOf = i => REP[D[i].name];
const KIND = { m: '同仁', s: '魔法', t: '陷阱' };
const KORD = { m: 0, s: 1, t: 2 };

/* ---------- 存取 ---------- */
function load() {
  let st = null; try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { }
  if (!st || !Array.isArray(st.list) || !st.list.length) st = { active: 0, list: [{ name: '封王預設牌組', cards: DEF_IDS() }] };
  st.list.forEach(d => { d.cards = (d.cards || []).filter(i => FW.isCardId(i)); });
  if (!(st.active >= 0 && st.active < st.list.length)) st.active = 0;
  return st;
}
function save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } }
function countBy(cards) { const c = {}; cards.forEach(i => { const r = repOf(i); c[r] = (c[r] || 0) + 1; }); return c; }
function problem(cards) {
  if (cards.length < MIN) return '牌組至少要 ' + MIN + ' 張（還差 ' + (MIN - cards.length) + ' 張）';
  if (cards.length > MAX) return '牌組最多 ' + MAX + ' 張';
  const c = countBy(cards); for (const r in c) { const n = lim(+r); if (c[r] > n) return n === 0 ? '「' + D[r].name + '」是禁止卡，不能放進牌組' : '「' + D[r].name + '」' + (n < 3 ? '是限制卡，' : '') + '最多放 ' + n + ' 張'; }
  return '';
}
/* ---------- 牌組代碼 ----------
   第 1 版（只含 1–40 號）：每個編號各記 0–3 張（2 bit），共 80 bit，Crockford Base32 寫成 16 碼，再加 1 碼檢查碼。
     格式：FW-XXXX-XXXX-XXXX-XXXX-C
   第 2 版（含 45–104 號擴充卡）：依編號順序記 100 張卡、共 200 bit，寫成 40 碼，再加 1 碼檢查碼。
     格式：FW2-XXXXX-…-XXXXX-C
   第 3 版（含 106–122 號老機台）：依編號順序記 117 張卡、共 234 bit（補 1 bit），寫成 47 碼，再加 1 碼檢查碼。
     格式：FW3-XXXXX-…-XX-C
   第 4 版（含 123–136 號 12 月新卡）：依編號順序記 131 張卡、共 262 bit（補 3 bit），寫成 53 碼，再加 1 碼檢查碼。
     格式：FW4-XXXXX-…-XXX-C
   不分大小寫，O 當 0、I/L 當 1，空白與 - 會忽略。匯出一律產生 FW4-；舊版 FW／FW2／FW3 皆可正常匯入。 */
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function enc(ids, cards) {
  const n = {}; cards.forEach(i => { n[i] = Math.min(3, (n[i] || 0) + 1); });
  let bits = ''; ids.forEach(i => { bits += (n[i] || 0).toString(2).padStart(2, '0'); }); while (bits.length % 5) bits += '0';
  let out = '', sum = 0;
  for (let k = 0; k < bits.length; k += 5) { const v = parseInt(bits.slice(k, k + 5), 2); out += B32[v]; sum = (sum + v * (k / 5 + 1)) % 32; }
  return { out, chk: B32[sum] };
}
function dec(ids, t) {
  const len = Math.ceil(ids.length * 2 / 5); if (t.length !== len + 1) return null;
  let bits = '', sum = 0;
  for (let k = 0; k < len; k++) { const v = B32.indexOf(t[k]); if (v < 0) return null; bits += v.toString(2).padStart(5, '0'); sum = (sum + v * (k + 1)) % 32; }
  if (B32[sum] !== t[len]) return null;
  const cards = []; ids.forEach((i, x) => { const c = parseInt(bits.slice(x * 2, x * 2 + 2), 2); for (let j = 0; j < c; j++) cards.push(i); });
  return cards;
}
const V1 = Array.from({ length: 40 }, (_, i) => i + 1);
const V2 = FW.CARD_IDS.filter(i => i <= 104);
const V3 = FW.CARD_IDS.filter(i => i <= 122);
const V4 = FW.CARD_IDS;
const DEC12 = new Set([123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136]);
function deckCode(cards) {
  const e = enc(V4, cards); return 'FW4-' + e.out.match(/.{1,5}/g).join('-') + '-' + e.chk;
}
function parseCode(txt) {
  let t = String(txt || '').toUpperCase().replace(/[\s\-_.，。]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (t.startsWith('FW')) t = t.slice(2);
  if (t.length === 17) return dec(V1, t);
  if (t.length === 18 && t[0] === '1') return dec(V1, t.slice(1));
  if (t.length === 42 && t[0] === '2') return dec(V2, t.slice(1));
  if (t.length === 49 && t[0] === '3') return dec(V3, t.slice(1));
  if (t.length === 55 && t[0] === '4') return dec(V4, t.slice(1));
  return null;
}
/* 對戰使用中的牌組：不合規就退回預設 */
window.FWDECK = {
  active() { const st = load(); const d = st.list[st.active]; return d && !problem(d.cards) ? d.cards.slice() : DEF_IDS(); },
  activeName() { const st = load(); const d = st.list[st.active]; return d && !problem(d.cards) ? d.name : '封王預設牌組'; },
  code() { const st = load(); const d = st.list[st.active]; return deckCode(d && !problem(d.cards) ? d.cards : DEF_IDS()); },
  codeOf(cards) { return Array.isArray(cards) && cards.length && cards.every(i => FW.isCardId(i)) ? deckCode(cards) : ''; },
  list() { return load().list.map((d, i) => ({ idx: i, name: d.name, cards: d.cards.slice(), ok: !problem(d.cards) })); },
  parseCode,
  importFromCode,
  previewCode,
  valid(cards) { return Array.isArray(cards) && cards.every(i => FW.isCardId(i)) && !problem(cards); }
};

/* ---------- 編輯畫面 ---------- */
let ST = null, cur = -1, work = [], dirty = false, sel = 0, kind = 'all', ty = '', q = '', sortK = 'kind', backT = 0;
const $d = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function sorter(a, b) {
  const x = D[a], y = D[b];
  if (sortK === 'atk') return (y.kind === 'm' ? y.atk : -1) - (x.kind === 'm' ? x.atk : -1) || a - b;
  if (sortK === 'lvl') return (y.kind === 'm' ? y.lvl : -1) - (x.kind === 'm' ? x.lvl : -1) || a - b;
  if (sortK === 'name') return x.name.localeCompare(y.name, 'zh-Hant') || a - b;
  return KORD[x.kind] - KORD[y.kind] || (x.kind === 'm' ? y.lvl - x.lvl : 0) || a - b;
}
const SORTS = [['kind', '種類順'], ['lvl', '等級高→低'], ['atk', '攻擊力高→低'], ['name', '卡名順']];

function open() {
  ST = load(); pickDeck(ST.active);
  $d('#dkSort').textContent = SORTS.find(s => s[0] === sortK)[1];
  show('deck'); draw();
}
function pickDeck(i) { cur = i; work = ST.list[i].cards.slice(); dirty = false; sel = work[0] || POOL[0]; }
function drawDeckSel() {
  const s = $d('#dkSel'); s.innerHTML = ST.list.map((d, i) => '<option value="' + i + '">' + esc(d.name) + (i === ST.active ? '（使用中）' : '') + '</option>').join('');
  s.value = String(cur);
}
function draw() { drawDeckSel(); drawDeck(); drawLib(); drawInfo(); }
function cardEl(i, n, extra) {
  return '<div class="dkc' + (i === sel ? ' sel' : '') + (extra || '') + '" data-i="' + i + '"><div class="dki" style="background-image:' + BG(i) + '"></div>' + (n != null ? '<b class="dkn">' + n + '</b>' : '') + '</div>';
}
function drawDeck() {
  const sorted = work.slice().sort(sorter);
  $d('#dkGrid').innerHTML = sorted.map(i => cardEl(i)).join('') || '<p class="dkempty">牌組是空的。從右側卡片庫點選卡片，再按「＋1」放進牌組。</p>';
  const m = work.filter(i => D[i].kind === 'm').length, s = work.filter(i => D[i].kind === 's').length, t = work.filter(i => D[i].kind === 't').length;
  $d('#dkCount').innerHTML = '<b class="' + (work.length < MIN || work.length > MAX ? 'bad' : '') + '">' + work.length + '</b><span>／' + MIN + '–' + MAX + ' 張</span>';
  $d('#dkMix').innerHTML = '<i class="km">同仁 ' + m + '</i><i class="ks">魔法 ' + s + '</i><i class="kt">陷阱 ' + t + '</i>';
  const pr = problem(work); $d('#dkWarn').textContent = pr; $d('#dkWarn').hidden = !pr;
  $d('#dkSave').disabled = !dirty || !!pr; $d('#dkSave').classList.toggle('dirty', dirty && !pr);
  $d('#dkUse').hidden = cur === ST.active;
}
function drawLib() {
  const c = countBy(work); const qq = q.trim();
  const list = POOL.filter(i => (kind === 'all' || (kind === 'dec12' ? DEC12.has(i) : D[i].kind === kind)) && (!ty || (D[i].kind === 'm' && D[i].type === ty)) && (!qq || D[i].name.includes(qq) || (TXT[i] || '').includes(qq))).sort(sorter);
  $d('#dkLib').innerHTML = list.map(i => { const n = lim(i); return cardEl(i, null, ((c[i] || 0) >= n ? ' full' : '') + (n === 0 ? ' ban' : '')).replace('</div>', '</div>' + (n < 3 ? '<em class="dklim l' + n + '">' + LIMTAG[n] + '</em>' : '') + '<em class="dko">' + (c[i] || 0) + '/' + n + '</em><button class="dkadd" type="button" aria-label="加入 1 張">＋</button>'); }).join('') || '<p class="dkempty">找不到符合條件的卡片</p>';
  $d('#dkLibN').textContent = list.length + ' 種';
  document.querySelectorAll('#dkTabs button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
}
function drawInfo() {
  const i = sel; if (!i) return; const d = D[i]; const c = countBy(work)[repOf(i)] || 0;
  $d('#dkName').textContent = d.name; $d('#dkAttr').textContent = d.kind === 'm' ? d.attr : d.kind === 's' ? '魔' : '罠';
  $d('#dkAttr').className = 'dkattr ' + d.kind; $d('.dkinfo2').dataset.k = d.kind;
  $d('#dkImg').style.backgroundImage = BG(i);
  $d('#dkStats').innerHTML = d.kind === 'm'
    ? '<div><span>等級</span><b>★' + d.lvl + '</b></div><div><span>攻擊</span><b>' + d.atk + '</b></div><div><span>守備</span><b>' + d.def + '</b></div>'
    : '<div><span>種類</span><b>' + (d.kind === 's' ? '魔法' : '陷阱') + (ICON[i] ? '・' + ICON[i] : '') + '</b></div>';
  $d('#dkType').textContent = typeLine(i); $d('#dkText').textContent = TXT[i] || '';
  const n = lim(i); $d('#dkHave').textContent = n === 0 ? '禁止卡：不能放進牌組' : '牌組中 ' + c + '／' + n + ' 張' + (n < 3 ? '（限制卡）' : '');
  $d('#dkPlus').disabled = c >= n || work.length >= MAX; $d('#dkMinus').disabled = c <= 0;
}
function add(i) {
  const r = repOf(i), c = countBy(work)[r] || 0;
  const n = lim(r); if (c >= n) return toast(n === 0 ? '「' + D[r].name + '」是禁止卡，不能放進牌組' : '「' + D[r].name + '」' + (n < 3 ? '是限制卡，' : '') + '最多放 ' + n + ' 張');
  if (work.length >= MAX) return toast('牌組最多 ' + MAX + ' 張');
  work.push(r); dirty = true; sel = r; drawDeck(); drawLib(); drawInfo(); bump(r);
}
function remove(i) {
  const r = repOf(i); let k = work.lastIndexOf(i); if (k < 0) k = work.findIndex(x => repOf(x) === r); if (k < 0) return;
  work.splice(k, 1); dirty = true; drawDeck(); drawLib(); drawInfo();
}
function bump(i) { const e = document.querySelector('#dkGrid .dkc[data-i="' + i + '"]'); if (e) { e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); e.scrollIntoView({ block: 'nearest' }); } }
function select(i) { sel = i; document.querySelectorAll('.dkc.sel').forEach(e => e.classList.remove('sel')); document.querySelectorAll('.dkc[data-i="' + i + '"]').forEach(e => e.classList.add('sel')); drawInfo(); if (innerWidth < 900) $d('#deck').classList.add('info'); }
function doSave() { const pr = problem(work); if (pr) return toast(pr); ST.list[cur].cards = work.slice(); save(ST); dirty = false; drawDeck(); toast('已儲存「' + ST.list[cur].name + '」'); }
function guard(fn) { if (!dirty) return fn(); const n = Date.now(); if (n - backT < 3000) { dirty = false; return fn(); } backT = n; toast('還沒儲存，再按一次就放棄這次的修改'); }

/* 遊戲內對話框（不用瀏覽器原生的 prompt / confirm） */
function dlg(o) {
  return new Promise(res => {
    const w = $d('#dkDlg'); $d('#dkDlgT').textContent = o.title; $d('#dkDlgM').textContent = o.msg || '';
    const inp = $d('#dkDlgI'); inp.hidden = o.value == null; inp.maxLength = o.max || 12; inp.placeholder = o.ph || ''; inp.readOnly = !!o.ro; inp.classList.toggle('code', !!o.max); if (o.value != null) { inp.value = o.value; setTimeout(() => { inp.focus(); inp.select(); }, 50); }
    let alt = $d('#dkDlgAlt'); if (!alt) { alt = document.createElement('button'); alt.id = 'dkDlgAlt'; alt.className = 'btn blue'; $d('#dkDlgOk').after(alt); } alt.hidden = !o.alt; alt.textContent = o.alt || ''; alt.onclick = () => done('alt');
    $d('#dkDlgNo').textContent = o.no || '取消';
    $d('#dkDlgOk').textContent = o.ok || '確定'; $d('#dkDlgOk').className = 'btn ' + (o.danger ? 'red' : '');
    const done = v => { w.hidden = true; inp.onkeydown = null; res(v); };
    $d('#dkDlgOk').onclick = () => { if (o.onOk && o.onOk(inp) === false) return; done(o.value != null ? inp.value.trim().slice(0, o.max || 12) : true); };
    $d('#dkDlgNo').onclick = () => done(null);
    inp.onkeydown = e => { if (e.key === 'Enter') $d('#dkDlgOk').click(); if (e.key === 'Escape') done(null); };
    w.hidden = false;
  });
}
async function copyText(t, inp) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
  try { inp.readOnly = false; inp.focus(); inp.select(); inp.setSelectionRange(0, 999); const ok = document.execCommand('copy'); inp.readOnly = true; return ok; } catch (e) { return false; }
}
function showCode(cards, name) {
  const code = deckCode(cards);
  return dlg({ title: '牌組代碼', msg: '「' + name + '」的代碼。把它存起來（例如傳到 LINE 的 Keep 或記事本），換手機、換瀏覽器或清除資料後，按「輸入代碼」貼上就能還原。', value: code, max: 96, ro: true, ok: '複製代碼',
    onOk: inp => { copyText(code, inp).then(ok => { if (ok) { toast('已複製牌組代碼'); $d('#dkDlgNo').click(); } else { toast('請長按上面的代碼手動複製'); inp.readOnly = false; inp.focus(); inp.select(); } }); return false; } });
}
/* 匯入指定代碼（供排行榜抄牌與對話框共用） */
async function importFromCode(txt, suggestedName) {
  const cards = parseCode(txt);
  if (!cards) { toast('代碼不正確，請確認有完整貼上'); return false; }
  const pr = problem(cards); if (pr) { toast('這組代碼的牌組不合規：' + pr); return false; }
  const st = load(); const sig = c => c.slice().sort((a, b) => a - b).join(',');
  let k = st.list.findIndex(d => sig(d.cards) === sig(cards));
  if (k < 0) {
    if (st.list.length >= 8) { toast('最多 8 副牌組，請先刪除一副再匯入'); return false; }
    const name = await dlg({ title: '幫匯入的牌組取名', value: (suggestedName || '匯入的牌組').slice(0, 12), ok: '完成' }); if (name == null) return false;
    st.list.push({ name: name || '匯入的牌組', cards }); k = st.list.length - 1;
  }
  st.active = k; save(st); lobbyDeck(); if (window.FWUI && FWUI.refreshAiDeckSel) FWUI.refreshAiDeckSel();
  toast('已匯入「' + st.list[k].name + '」，對戰時會使用這副牌組');
  return k;
}
/* 匯入代碼：加成新牌組（或找到相同的），並設為對戰牌組 */
async function importCode() {
  const txt = await dlg({ title: '輸入牌組代碼', msg: '貼上牌組代碼（支援 FW-／FW2-／FW3-／FW4-），匯入後會直接設為對戰牌組。', value: '', max: 96, ph: 'FW-…、FW2-…、FW3-… 或 FW4-…', ok: '匯入' });
  if (txt == null) return false;
  return importFromCode(txt);
}
/* 預覽視窗專用的直接匯入（可自訂名稱，若同內容且同名則直接切換） */
function importCardsDirect(cards, rawName) {
  const pr = problem(cards);
  if (pr) { toast('這副牌組不合規：' + pr); return false; }
  const st = load();
  const sig = c => c.slice().sort((a, b) => a - b).join(',');
  const wantSig = sig(cards);
  const name = String(rawName || '').trim().slice(0, 12) || '匯入的牌組';
  const sameNameIdx = st.list.findIndex(d => sig(d.cards) === wantSig && d.name === name);
  if (sameNameIdx >= 0) {
    st.active = sameNameIdx; save(st); lobbyDeck();
    toast('「' + st.list[sameNameIdx].name + '」已在你的牌組中，已設為使用中');
    return sameNameIdx;
  }
  if (st.list.length >= 8) {
    const sameCardIdx = st.list.findIndex(d => sig(d.cards) === wantSig);
    if (sameCardIdx >= 0) {
      st.active = sameCardIdx; save(st); lobbyDeck();
      toast('牌組已達 8 副上限，已切換至相同內容的「' + st.list[sameCardIdx].name + '」');
      return sameCardIdx;
    }
    toast('最多 8 副牌組，請先到編輯牌組刪除一副再匯入');
    return false;
  }
  st.list.push({ name, cards: cards.slice() });
  const k = st.list.length - 1;
  st.active = k; save(st); lobbyDeck();
  toast('已匯入「' + name + '」並設為對戰牌組');
  return k;
}
/* ---------- 牌組內容預覽視窗（點卡放大、自訂名稱匯入、複製代碼） ---------- */
let pvModal = null;
function ensurePreviewModal() {
  if (pvModal) return pvModal;
  const ov = document.createElement('div');
  ov.id = 'dkPreview'; ov.className = 'ov'; ov.hidden = true;
  ov.innerHTML =
    '<div class="modalin dkpvin">' +
      '<div class="ribbon" id="dkPvTitle">牌組內容預覽</div>' +
      '<div class="dkpv-meta">' +
        '<p class="dkpv-sub" id="dkPvSub"></p>' +
        '<div class="dkmix dkpv-mix" id="dkPvMix"></div>' +
      '</div>' +
      '<div class="dkpv-grid" id="dkPvGrid"></div>' +
      '<p class="dkpv-hint">點選任一張卡片可放大查看詳細效果</p>' +
      '<div class="dkpv-imp">' +
        '<label for="dkPvName">匯入名稱</label>' +
        '<input type="text" id="dkPvName" class="dlginput dkpv-in" maxlength="12" placeholder="輸入牌組名稱…">' +
        '<button type="button" class="btn teal sm" id="dkPvImp">直接匯入</button>' +
      '</div>' +
      '<div class="mbtns dkpv-btns">' +
        '<button type="button" class="btn blue" id="dkPvCopy">複製牌組代碼</button>' +
        '<button type="button" class="btn dark" id="dkPvClose">關閉</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(ov);
  ov.onclick = e => {
    if (e.target === ov) { ov.hidden = true; return; }
    const card = e.target.closest('.dkpv-card');
    if (card) zoom(+card.dataset.i);
  };
  ov.querySelector('#dkPvClose').onclick = () => { ov.hidden = true; };
  pvModal = ov;
  return ov;
}
async function copyStrRaw(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch (e) { }
  try {
    const ta = document.createElement('textarea');
    ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
function previewCode(code, opt) {
  opt = opt || {};
  const cards = parseCode(code);
  if (!cards || !cards.length) { toast('無法讀取這組牌組代碼'); return false; }
  const ov = ensurePreviewModal();
  const title = opt.title || '牌組內容預覽';
  const sub = opt.subtitle || '';
  const defName = String(opt.defaultName || '匯入的牌組').trim().slice(0, 12) || '匯入的牌組';
  ov.querySelector('#dkPvTitle').textContent = title;
  const subEl = ov.querySelector('#dkPvSub');
  subEl.textContent = sub;
  subEl.hidden = !sub;
  const mCnt = cards.filter(i => D[i].kind === 'm').length;
  const sCnt = cards.filter(i => D[i].kind === 's').length;
  const tCnt = cards.filter(i => D[i].kind === 't').length;
  ov.querySelector('#dkPvMix').innerHTML =
    '<i class="ktot">共 ' + cards.length + ' 張</i>' +
    '<i class="km">同仁 ' + mCnt + '</i>' +
    '<i class="ks">魔法 ' + sCnt + '</i>' +
    '<i class="kt">陷阱 ' + tCnt + '</i>';
  const cnt = countBy(cards);
  const uniq = Object.keys(cnt).map(Number).sort((a, b) => {
    const x = D[a], y = D[b];
    return KORD[x.kind] - KORD[y.kind] || (x.kind === 'm' ? (y.lvl - x.lvl || y.atk - x.atk) : 0) || a - b;
  });
  ov.querySelector('#dkPvGrid').innerHTML = uniq.map(i =>
    '<button type="button" class="dkpv-card" data-i="' + i + '" title="' + esc(D[i].name) + '">' +
      '<div class="dki" style="background-image:' + BG(i) + '"></div>' +
      '<b class="dkpv-cnt">×' + cnt[i] + '</b>' +
      '<span class="dkpv-nm">' + esc(D[i].name) + '</span>' +
    '</button>'
  ).join('');
  const nameInp = ov.querySelector('#dkPvName');
  nameInp.value = defName;
  const doImport = () => {
    const res = importCardsDirect(cards, nameInp.value);
    if (res !== false) {
      ov.hidden = true;
      if (typeof opt.onImported === 'function') opt.onImported(res);
    }
  };
  ov.querySelector('#dkPvImp').onclick = doImport;
  nameInp.onkeydown = e => {
    if (e.key === 'Enter') doImport();
    else if (e.key === 'Escape') ov.hidden = true;
  };
  ov.querySelector('#dkPvCopy').onclick = () => {
    copyStrRaw(code).then(ok => toast(ok ? (opt.copyMsg || '已複製牌組代碼') : '複製失敗，請重試'));
  };
  ov.hidden = false;
  return true;
}
/* ---------- 牌組統計與模擬起手試抽 ---------- */
const HANDFX_SET = new Set(FW.HANDFX || ['ash', 'maxx', 'veiler', 'droll', 'crow', 'fuwalos', 'purulia', 'belle']);
let testPool = [], testHand = [];
function shuffleCopy(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function renderDeckStats(cards) {
  const box = $d('#dkStatBox'); if (!box) return;
  const total = cards.length || 1;
  const m = cards.filter(i => D[i].kind === 'm');
  const s = cards.filter(i => D[i].kind === 's');
  const t = cards.filter(i => D[i].kind === 't');
  const lvLow = m.filter(i => D[i].lvl <= 4).length;
  const lvMid = m.filter(i => D[i].lvl === 5 || D[i].lvl === 6).length;
  const lvHi = m.filter(i => D[i].lvl >= 7).length;
  const maxLv = Math.max(1, lvLow, lvMid, lvHi);
  const handTraps = cards.filter(i => D[i].fx && HANDFX_SET.has(D[i].fx)).length;
  const quickCnt = cards.filter(i => D[i].sub === 'quick').length;
  const counterCnt = cards.filter(i => D[i].sub === 'counter').length;
  const pct = n => Math.round(n / total * 100) + '%';
  box.innerHTML =
    '<div class="dkbar3">' +
      '<span class="bm" style="flex:' + m.length + '" title="同仁 ' + m.length + '"></span>' +
      '<span class="bs" style="flex:' + s.length + '" title="魔法 ' + s.length + '"></span>' +
      '<span class="bt" style="flex:' + t.length + '" title="陷阱 ' + t.length + '"></span>' +
    '</div>' +
    '<div class="dklegend">' +
      '<i class="km">同仁 ' + m.length + '（' + pct(m.length) + '）</i>' +
      '<i class="ks">魔法 ' + s.length + '（' + pct(s.length) + '）</i>' +
      '<i class="kt">陷阱 ' + t.length + '（' + pct(t.length) + '）</i>' +
    '</div>' +
    '<div class="dklvls">' +
      '<div><span>★1–4 免祭品</span><p><i style="width:' + Math.round(lvLow / maxLv * 100) + '%"></i></p><b>' + lvLow + '</b></div>' +
      '<div><span>★5–6 一祭品</span><p><i style="width:' + Math.round(lvMid / maxLv * 100) + '%"></i></p><b>' + lvMid + '</b></div>' +
      '<div><span>★7+ 高星王牌</span><p><i style="width:' + Math.round(lvHi / maxLv * 100) + '%"></i></p><b>' + lvHi + '</b></div>' +
    '</div>' +
    '<div class="dkchips">' +
      '<span>總張數 <b>' + cards.length + '</b></span>' +
      '<span>手坑 <b>' + handTraps + '</b></span>' +
      '<span>速攻魔法 <b>' + quickCnt + '</b></span>' +
      '<span>反擊陷阱 <b>' + counterCnt + '</b></span>' +
    '</div>';
}
function renderTestHand() {
  const box = $d('#dkTestHand'); if (!box) return;
  box.innerHTML = testHand.map(i =>
    '<button type="button" class="dkth" data-i="' + i + '" title="' + esc(D[i].name) + '">' +
      '<div class="dki" style="background-image:' + BG(i) + '"></div>' +
      '<span>' + esc(D[i].name) + '</span>' +
    '</button>'
  ).join('') || '<p class="dkempty">牌組目前沒有卡片</p>';
  const rem = $d('#dkRem'); if (rem) rem.textContent = '牌組剩餘 ' + testPool.length + ' 張';
  const d1 = $d('#dkDraw1'); if (d1) d1.disabled = testPool.length === 0 || testHand.length >= 10;
}
function openDeckTest() {
  if (!work.length) return toast('牌組還是空的，先放幾張卡再試抽');
  renderDeckStats(work);
  testPool = shuffleCopy(work);
  testHand = testPool.splice(0, Math.min(5, testPool.length));
  renderTestHand();
  $d('#dkTestModal').hidden = false;
}
function wire() {
  $d('#bDeckCode').onclick = () => whenReady(async () => {
    const st = load(); const d = st.list[st.active]; const ok = d && !problem(d.cards);
    const a = await dlg({ title: '牌組代碼', msg: '目前使用「' + (ok ? d.name : '封王預設牌組') + '」。可以複製它的代碼保存起來，或輸入代碼直接帶入牌組。', ok: '複製代碼', alt: '輸入代碼' });
    if (a === 'alt') importCode(); else if (a) showCode(ok ? d.cards : DEF_IDS(), ok ? d.name : '封王預設牌組');
  });
  $d('#dkTest').onclick = openDeckTest;
  $d('#dkTestClose').onclick = () => { $d('#dkTestModal').hidden = true; };
  $d('#dkTestModal').onclick = e => { if (e.target.id === 'dkTestModal') $d('#dkTestModal').hidden = true; };
  $d('#dkRedraw').onclick = () => { testPool = shuffleCopy(work); testHand = testPool.splice(0, Math.min(5, testPool.length)); renderTestHand(); };
  $d('#dkDraw1').onclick = () => { if (testPool.length && testHand.length < 10) { testHand.push(testPool.shift()); renderTestHand(); } };
  $d('#dkTestHand').onclick = e => { const c = e.target.closest('[data-i]'); if (c) zoom(+c.dataset.i); };
  $d('#dkCodeOut').onclick = () => { const pr = problem(work); if (pr) return toast('牌組還不合規，無法產生代碼：' + pr); showCode(work, ST.list[cur].name + (dirty ? '（未儲存的版本）' : '')); };
  $d('#dkCodeIn').onclick = () => guard(async () => { const k = await importCode(); if (k === false) return; ST = load(); pickDeck(k); draw(); });
  $d('#bDeck').onclick = () => whenReady(open);
  $d('#dkBack').onclick = () => guard(() => { show('lobby'); lobbyDeck(); });
  $d('#dkSave').onclick = doSave;
  $d('#dkUse').onclick = () => { if (dirty) doSave(); if (dirty) return; if (problem(ST.list[cur].cards)) return toast(problem(ST.list[cur].cards)); ST.active = cur; save(ST); draw(); lobbyDeck(); toast('對戰時會使用「' + ST.list[cur].name + '」'); };
  $d('#dkSel').onchange = e => { const v = +e.target.value; guard(() => { pickDeck(v); draw(); }); if (cur !== v) e.target.value = String(cur); };
  $d('#dkNew').onclick = () => guard(async () => {
    if (ST.list.length >= 8) return toast('最多 8 副牌組');
    const name = await dlg({ title: '新增牌組', msg: '新牌組會先複製目前牌組的內容。', value: '我的牌組 ' + (ST.list.length + 1), ok: '建立' }); if (!name) return;
    ST.list.push({ name, cards: work.slice() }); save(ST); pickDeck(ST.list.length - 1); draw(); toast('已建立「' + name + '」');
  });
  $d('#dkRen').onclick = async () => { const name = await dlg({ title: '牌組名稱', value: ST.list[cur].name, ok: '改名' }); if (!name) return; ST.list[cur].name = name; save(ST); drawDeckSel(); lobbyDeck(); };
  $d('#dkDel').onclick = async () => {
    if (ST.list.length <= 1) return toast('至少要保留 1 副牌組');
    if (!await dlg({ title: '刪除牌組', msg: '確定要刪除「' + ST.list[cur].name + '」嗎？刪除後無法復原。', ok: '刪除', danger: true })) return;
    ST.list.splice(cur, 1); if (ST.active >= ST.list.length || ST.active === cur) ST.active = 0; else if (ST.active > cur) ST.active--;
    save(ST); pickDeck(ST.active); draw(); lobbyDeck();
  };
  /* 推薦牌組：現成的 5 副，一鍵帶入 */
  const PRESETS = [['封王預設牌組', '初版 40 張，什麼都有一點，最適合剛開始玩'], ['蒸汽智謀牌組', '用陷阱與反制拖住對手，再讓蒸汽派收尾'], ['帝王技術牌組', '高星同仁與祭品出勤為主，打點高'], ['老機台牌組', '融合 12 月新卡的「老機台」核心，展開與爆發更猛'], ['12月新增牌組', '收錄 12 月全部新卡，體驗班表展開、手坑抽牌與 3 連擊暗黑巨型機台']];
  $d('#dkPreBtn').onclick = () => {
    const box = $d('#dkPreList'); box.innerHTML = '';
    PRESETS.forEach((p, k) => { const cards = FW.AI_DECKS[k]; if (!cards || problem(cards)) return; const b = document.createElement('button'); b.className = 'btn ghost two'; b.innerHTML = '<b>' + p[0] + '</b><small>' + p[1] + '</small>'; b.onclick = () => { work = cards.slice(); dirty = true; sel = work[0]; draw(); $d('#dkPre').hidden = true; toast('已帶入「' + p[0] + '」，記得儲存'); }; box.appendChild(b); });
    $d('#dkPre').hidden = false;
  };
  $d('#dkPreNo').onclick = () => { $d('#dkPre').hidden = true; };
  $d('#dkReset').onclick = () => { work = DEF_IDS(); dirty = true; sel = work[0]; draw(); toast('已換成預設的 40 張，記得儲存'); };
  $d('#dkClear').onclick = async () => { if (!work.length) return; if (!await dlg({ title: '清空牌組', msg: '把目前牌組的卡片全部移除？（按儲存前都還能放棄）', ok: '清空', danger: true })) return; work = []; dirty = true; draw(); };
  $d('#dkPlus').onclick = () => add(sel);
  $d('#dkMinus').onclick = () => remove(sel);
  $d('#dkInfoX').onclick = () => $d('#deck').classList.remove('info');
  $d('#dkImg').onclick = () => zoom(sel);
  $d('#dkGrid').onclick = e => { const c = e.target.closest('.dkc'); if (c) select(+c.dataset.i); };
  $d('#dkGrid').ondblclick = e => { const c = e.target.closest('.dkc'); if (c) remove(+c.dataset.i); };
  $d('#dkLib').onclick = e => { const c = e.target.closest('.dkc'); if (!c) return; if (e.target.closest('.dkadd')) add(+c.dataset.i); else select(+c.dataset.i); };
  $d('#dkLib').ondblclick = e => { const c = e.target.closest('.dkc'); if (c && !e.target.closest('.dkadd')) add(+c.dataset.i); };
  $d('#dkTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.k; if (kind !== 'm' && kind !== 'all' && kind !== 'dec12') ty = ''; $d('#dkType2').value = ty; drawLib(); };
  $d('#dkQ').oninput = e => { q = e.target.value; drawLib(); };
  $d('#dkType2').innerHTML = '<option value="">全部派系</option>' + FW.TYPES.filter(t => POOL.some(i => D[i].type === t)).map(t => '<option>' + t + '</option>').join('');
  $d('#dkType2').onchange = e => { ty = e.target.value; if (ty) kind = 'm'; drawLib(); };
  $d('#dkSort').onclick = () => { const k = SORTS.findIndex(s => s[0] === sortK); sortK = SORTS[(k + 1) % SORTS.length][0]; $d('#dkSort').textContent = SORTS[(k + 1) % SORTS.length][1]; drawDeck(); drawLib(); };
  addEventListener('beforeunload', e => { if (dirty && $d('#deck').classList.contains('on')) { e.preventDefault(); e.returnValue = ''; } });
  lobbyDeck();
}
function lobbyDeck() { const st = load(); const d = st.list[st.active]; const ok = d && !problem(d.cards); $d('#deckName').textContent = ok ? d.name : '封王預設牌組'; $d('#deckN').textContent = ok ? d.cards.length + ' 張' : (d ? '不合規，暫用預設 40 張' : '40 張'); if (window.FWUI && FWUI.refreshAiDeckSel) FWUI.refreshAiDeckSel(); }
wire();
})();
