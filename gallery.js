/* 封王決鬥 — 全卡圖鑑與同仁立繪鑑賞 */
(function () {
'use strict';
const D = FW.D, TXT = FWTXT.TXT, ICON = FWTXT.ICON;
const ALL_IDS = FW.CARD_IDS.concat(FW.TOKEN_IDS);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let modal = null, fKind = 'all', fSub = 'all', fType = '', fQ = '', filtered = ALL_IDS.slice(), curIdx = -1;

function hasStand(i) { return !!(window.FWUI && FWUI.STAND && FWUI.STAND[i]); }
function standSrc(i) { return FWUI.STAND[i] + '.webp' + (FWUI.CV || ''); }
function isTok(i) { return FW.TOKEN_IDS.includes(i); }

function ensureModal() {
  if (modal) return modal;
  const ov = document.createElement('div');
  ov.id = 'galleryModal';
  ov.className = 'ov';
  ov.hidden = true;
  ov.innerHTML =
    '<div class="modalin galin">' +
      '<div class="ribbon">全卡圖鑑・立繪鑑賞</div>' +
      '<div class="galtools">' +
        '<div class="dktabs galtabs" id="galTabs">' +
          '<button type="button" data-k="all" class="on">全部（' + ALL_IDS.length + '）</button>' +
          '<button type="button" data-k="m">同仁</button>' +
          '<button type="button" data-k="s">魔法</button>' +
          '<button type="button" data-k="t">陷阱</button>' +
          '<button type="button" data-k="tok">衍生物</button>' +
        '</div>' +
        '<div class="galbar">' +
          '<input id="galQ" placeholder="搜尋卡名、派系或效果" autocomplete="off">' +
          '<select id="galType" aria-label="派系"><option value="">全部派系</option>' +
            FW.TYPES.map(t => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('') +
          '</select>' +
          '<div class="galsub" id="galSub">' +
            '<button type="button" data-sub="all" class="on">全部</button>' +
            '<button type="button" data-sub="stand">有立繪</button>' +
            '<button type="button" data-sub="lim">限制卡</button>' +
          '</div>' +
          '<span class="galcnt" id="galCnt"></span>' +
        '</div>' +
      '</div>' +
      '<div class="galgrid" id="galGrid"></div>' +
      '<div class="galdetail" id="galDetail" hidden>' +
        '<div class="gald-top">' +
          '<button type="button" class="btn dark xs" id="galBack">← 返回圖鑑</button>' +
          '<div class="gald-nav"><button type="button" class="btn dark xs" id="galPrev">‹ 上一張</button><button type="button" class="btn dark xs" id="galNext">下一張 ›</button></div>' +
        '</div>' +
        '<div class="gald-body" id="galDetailBody"></div>' +
      '</div>' +
      '<div class="mbtns"><button type="button" class="btn" id="galClose">關閉</button></div>' +
    '</div>';
  document.body.appendChild(ov);
  modal = ov;

  ov.addEventListener('pointerdown', e => e.stopPropagation());
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#galClose').onclick = close;
  ov.querySelector('#galTabs').onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    fKind = b.dataset.k;
    ov.querySelectorAll('#galTabs button').forEach(x => x.classList.toggle('on', x === b));
    if (fKind !== 'all' && fKind !== 'm') { fType = ''; ov.querySelector('#galType').value = ''; }
    renderGrid();
  };
  ov.querySelector('#galSub').onclick = e => {
    const b = e.target.closest('[data-sub]'); if (!b) return;
    fSub = b.dataset.sub;
    ov.querySelectorAll('#galSub button').forEach(x => x.classList.toggle('on', x === b));
    renderGrid();
  };
  ov.querySelector('#galQ').oninput = e => { fQ = e.target.value.trim(); renderGrid(); };
  ov.querySelector('#galType').onchange = e => { fType = e.target.value; renderGrid(); };
  ov.querySelector('#galGrid').onclick = e => {
    const c = e.target.closest('[data-gi]'); if (!c) return;
    showDetail(+c.dataset.gi);
  };
  ov.querySelector('#galBack').onclick = hideDetail;
  ov.querySelector('#galPrev').onclick = () => { if (curIdx > 0) showDetail(curIdx - 1); };
  ov.querySelector('#galNext').onclick = () => { if (curIdx < filtered.length - 1) showDetail(curIdx + 1); };
  document.addEventListener('keydown', e => {
    if (!modal || modal.hidden) return;
    if (e.key === 'Escape') {
      if (!modal.querySelector('#galDetail').hidden) hideDetail();
      else close();
    } else if (!modal.querySelector('#galDetail').hidden) {
      if (e.key === 'ArrowLeft' && curIdx > 0) showDetail(curIdx - 1);
      if (e.key === 'ArrowRight' && curIdx < filtered.length - 1) showDetail(curIdx + 1);
    }
  });
  return ov;
}

function renderGrid() {
  const ov = ensureModal();
  filtered = ALL_IDS.filter(i => {
    const d = D[i]; if (!d) return false;
    if (fKind === 'tok') { if (!isTok(i)) return false; }
    else if (fKind !== 'all') { if (isTok(i) || d.kind !== fKind) return false; }
    if (fType && d.type !== fType) return false;
    if (fSub === 'stand' && !hasStand(i)) return false;
    if (fSub === 'lim' && (isTok(i) || FW.maxCopies(i) >= 3)) return false;
    if (fQ && !d.name.includes(fQ) && !(d.type || '').includes(fQ) && !(TXT[i] || '').includes(fQ)) return false;
    return true;
  });
  ov.querySelector('#galCnt').textContent = '共 ' + filtered.length + ' 張';
  const grid = ov.querySelector('#galGrid');
  grid.innerHTML = filtered.map((i, idx) => {
    const d = D[i];
    const lim = isTok(i) ? 3 : FW.maxCopies(i);
    const limTag = lim < 3 ? '<em class="galtag lim">' + (lim === 0 ? '禁止' : '限 ' + lim) + '</em>' : '';
    const stTag = hasStand(i) ? '<em class="galtag st">立繪</em>' : '';
    return '<button type="button" class="galcard" data-gi="' + idx + '">' +
      '<div class="galimg' + (isTok(i) ? ' tok' : '') + '" style="background-image:' + FWUI.BG(i) + '">' + limTag + stTag + '</div>' +
      '<span>' + esc(d.name) + '</span>' +
    '</button>';
  }).join('') || '<p class="dkempty">找不到符合條件的卡片</p>';
}

function showDetail(idx) {
  const ov = ensureModal();
  curIdx = idx;
  const i = filtered[idx]; if (!i) return;
  const d = D[i];
  const lim = isTok(i) ? null : FW.maxCopies(i);
  const limTxt = lim == null ? '衍生物（不可放入主牌組）' : lim === 0 ? '禁止卡' : lim < 3 ? '限制卡（最多 ' + lim + ' 張）' : '無限制（最多 3 張）';
  const statHtml = d.kind === 'm'
    ? '<div class="galstats"><span>' + esc(d.attr) + '屬性</span><span>★' + d.lvl + '</span><span>ATK <b>' + d.atk + '</b></span><span>DEF <b>' + d.def + '</b></span></div>'
    : '<div class="galstats"><span>' + (d.kind === 's' ? '魔法卡' : '陷阱卡') + (ICON[i] ? '・' + esc(ICON[i]) : '') + '</span></div>';
  const standHtml = hasStand(i)
    ? '<div class="galstand"><div class="galstand-stage"><img src="' + standSrc(i) + '" alt="' + esc(d.name) + '立繪"></div><small>專屬戰場立繪鑑賞</small></div>'
    : '';
  ov.querySelector('#galDetailBody').innerHTML =
    '<div class="gald-visuals' + (standHtml ? ' has-stand' : '') + '">' +
      '<button type="button" class="gald-card' + (isTok(i) ? ' tok' : '') + '" id="galZoomCard" style="background-image:' + FWUI.BG(i) + '" title="點擊放大"></button>' +
      standHtml +
    '</div>' +
    '<div class="gald-info">' +
      '<h3>' + esc(d.name) + '</h3>' +
      '<div class="gald-type">' + esc(FWUI.typeLine(i)) + '</div>' +
      statHtml +
      '<div class="gald-lim">' + limTxt + '</div>' +
      '<div class="gald-txt">' + esc(TXT[i] || '（無效果文字）') + '</div>' +
    '</div>';
  ov.querySelector('#galZoomCard').onclick = () => FWUI.zoom(i);
  ov.querySelector('#galPrev').disabled = idx <= 0;
  ov.querySelector('#galNext').disabled = idx >= filtered.length - 1;
  ov.querySelector('#galGrid').hidden = true;
  ov.querySelector('.galtools').hidden = true;
  ov.querySelector('#galDetail').hidden = false;
}

function hideDetail() {
  if (!modal) return;
  modal.querySelector('#galDetail').hidden = true;
  modal.querySelector('#galGrid').hidden = false;
  modal.querySelector('.galtools').hidden = false;
}

function open() {
  const ov = ensureModal();
  hideDetail();
  renderGrid();
  ov.hidden = false;
}
function close() { if (modal) modal.hidden = true; }

function wire() {
  const ltools = document.querySelector('#lobby > .ltools');
  let btn = document.getElementById('bGallery');
  if (ltools && !btn) {
    btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'bGallery'; btn.className = 'btn dark sm'; btn.textContent = '圖鑑';
    const bLook = document.getElementById('bLook');
    ltools.insertBefore(btn, bLook ? bLook.nextSibling : null);
  }
  if (btn) btn.onclick = () => FWUI.whenReady(open);
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
window.FWGALLERY = { open, close };
})();
