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
