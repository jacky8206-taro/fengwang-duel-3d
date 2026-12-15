/* 封王決鬥 3D 版首頁：電腦練習、連線對戰的設定小窗 */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const lobby = $('#lobby'); if (!lobby || !lobby.classList.contains('lob3')) return;
const sheets = ['#soloSheet', '#onlineSheet'].map(s => $(s)).filter(Boolean);
const closeAll = () => sheets.forEach(s => { s.hidden = true; });
const open = s => { closeAll(); s.hidden = false; const f = s.querySelector('.lsh-x'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { } };
const solo = $('#soloSheet'), online = $('#onlineSheet');
if ($('#bSolo') && solo) $('#bSolo').onclick = () => open(solo);
if ($('#bOnline') && online) $('#bOnline').onclick = () => open(online);
sheets.forEach(s => {
  s.addEventListener('click', e => { if (e.target === s || e.target.closest('.lsh-x')) closeAll(); });
});
// 按下開始對戰、建立房間、公開大廳後收起小窗（加入房間要等房號正確，交給原本流程）
['#bAI', '#bHost', '#bPublic'].forEach(id => { const b = $(id); if (b) b.addEventListener('click', () => setTimeout(closeAll, 0)); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
// 離開首頁再回來時，小窗一律收起
new MutationObserver(() => { if (!lobby.classList.contains('on')) closeAll(); }).observe(lobby, { attributes: true, attributeFilter: ['class'] });
})();
/* 功能頁（外觀、圖鑑、排行榜、回放、規則）：右上角加圓形關閉鈕，點了等同按原本的關閉／完成 */
(function pageClose() {
  'use strict';
  const MAP = [['#lookModal', '#lookClose'], ['#galleryModal', '#galClose'], ['#rank', '#rankClose'], ['#replayModal', '#rplClose'], ['#help', '#helpClose']];
  const deco = () => MAP.forEach(([ov, cl]) => {
    const o = document.querySelector(ov); if (!o) return;
    const inner = o.querySelector('.modalin'); if (!inner || inner.querySelector('.pgx')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pgx'; b.setAttribute('aria-label', '關閉'); b.textContent = '✕';
    b.onclick = () => { const c = document.querySelector(cl); if (c) c.click(); else o.hidden = true; };
    inner.appendChild(b);
  });
  // 這些視窗是點開時才建立的，所以每次有新節點就檢查一次
  new MutationObserver(deco).observe(document.body, { childList: true });
  deco();
})();
