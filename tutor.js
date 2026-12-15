/* 封王決鬥 — 新手教學
   教學場是一場真的對戰（對手「教練」只有 4000 生命值、玩家先攻、雙方用初版 40 張），
   教練提示依照玩家當下遇到的情況一則一則出現，每種情況只講一次，不會擋住操作。 */
(function () {
'use strict';
const KEY = 'fwduel-tutor';
const TIPS = {
  hello: ['歡迎來到封王決鬥', '目標是把對手的生命值（LP）打到 0。這場的對手「教練」只有 4000 LP，放心練習。畫面下方是你的手牌，點任何一張卡都能看它的完整效果。'],
  summon: ['派同仁上場', '現在是你的主要階段。發光的卡片代表可以行動：點一張同仁卡，選「出勤（攻擊表示）」把他派上場。每回合只能這樣出勤 1 位，四星以下不需要祭品。'],
  spell: ['魔法與陷阱', '魔法卡點了可以直接「發動」。陷阱卡要先「蓋放」到場上，從下個回合起，才能在對手行動時翻開發動。'],
  first: ['先攻不能攻擊', '先攻的第 1 回合不能進入戰鬥。都準備好之後，點右側的圓形按鈕，選「結束回合」把回合交給對手。'],
  opp: ['對手的回合', '現在輪到對手，畫面上會顯示他做了什麼。這時你不用操作，除非跳出「連鎖確認」。想了解場上的卡，隨時點它就能看效果。'],
  tribute: ['高星同仁要祭品', '五星、六星的同仁比較強，但要先解放場上 1 位自己的同仁當祭品，才能「祭品出勤」。'],
  battle: ['可以進攻了', '你的同仁已經就位。點右側的圓形按鈕，選「進入戰鬥階段」。'],
  attack: ['戰鬥階段', '點發光的同仁選「攻擊」，再選要打誰。攻擊表示互打時，攻擊力低的一方被破壞，並承受差額傷害；對手場上沒有同仁時，可以直接打他的 LP。打完記得按圓形按鈕結束回合。'],
  chain: ['連鎖確認', '對手有動作時，你蓋好的陷阱或速攻魔法可以搶先發動，這叫「連鎖」。想用就選卡再按「連鎖發動」，不想用就按「不發動」。'],
  pick: ['選擇對象', '需要選對象時，直接點戰場上發光的卡片；如果跳出卡片清單，就點想要的那張再按「確定」。'],
  yesno: ['效果確認', '有些卡的效果可以選擇要不要用。按下去之前，可以先看畫面上那張卡的說明。'],
  win: ['教學完成，你贏了！', '接下來用「電腦練習」多打幾場，或到「編輯牌組」按「推薦牌組」換一副現成的牌。用 Google 登入後，戰績會計入右上角的「排行榜」。'],
  lose: ['教學結束', '這場沒贏沒關係，重點是熟悉流程。可以再打一次「新手教學」，或直接用「電腦練習」多練幾場。完整規則在右上角的「規則說明」。']
};
let on = false, seen = {}, queue = [], cur = null, total = 0, shown = 0;
const $ = s => document.querySelector(s);
function isDone() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
function setDone() { try { localStorage.setItem(KEY, '1'); } catch (e) { } badge(); }
function badge() { const b = $('#bTutor'); if (b) b.classList.toggle('fresh', !isDone()); }
function tip(k, urgent) {
  if (!on || seen[k] || !TIPS[k]) return; seen[k] = 1; total++;
  if (urgent) queue.unshift(k); else queue.push(k);
  if (!cur) next(); else label();
}
function label() { $('#coN').textContent = queue.length ? '還有 ' + queue.length + ' 則' : ''; $('#coOk').textContent = queue.length ? '下一則' : '知道了'; }
function next() {
  const box = $('#coach'); if (!box) return;
  if (seen.attack) queue = queue.filter(k => k !== 'battle');   // 已經進過戰鬥階段，就不用再教怎麼進
  cur = queue.shift() || null;
  if (!cur || !on) { box.hidden = true; cur = null; return; }
  shown++; $('#coTitle').textContent = TIPS[cur][0]; $('#coText').textContent = TIPS[cur][1];
  label();
  box.hidden = false; box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
}
function has(req, ks) { return (req.opts || []).some(o => ks.indexOf(o.k) >= 0); }
const API = {
  start() { on = true; seen = {}; queue = []; cur = null; total = 0; shown = 0; tip('hello'); },
  stop() { on = false; queue = []; cur = null; const b = $('#coach'); if (b) b.hidden = true; },
  /* 輪到玩家要做決定時 */
  ask(req, V) {
    if (!on || !req) return;
    if (req.kind === 'idle') {
      if (req.battle) { tip('attack', true); return; }
      if (has(req, ['ns'])) tip('summon');
      if (has(req, ['ts'])) tip('tribute');
      if (has(req, ['sset', 'act'])) tip('spell');
      if (V && V.turn <= 1) tip('first'); else if (has(req, ['bp']) && V && V.pl[V.me].mz.some(c => c && c.fu !== false)) tip('battle');
    } else if (req.kind === 'response') tip('chain', true);
    else if (req.kind === 'pick') tip('pick', true);
    else if (req.kind === 'yesno' || req.kind === 'choice') tip('yesno', true);
  },
  /* 畫面更新時 */
  view(V) { if (on && V && !V.over && V.turn >= 1 && V.tp !== V.me) tip('opp'); },
  done(result) { if (!on) return; queue = []; cur = null; setDone(); tip(result === 'win' ? 'win' : 'lose', true); },
  get on() { return on; }
};
function wire() {
  const ok = $('#coOk'), off = $('#coOff');
  if (ok) ok.onclick = () => next();
  if (off) off.onclick = () => { API.stop(); };
  badge();
}
window.FWTUTOR = API;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
