/* 封王決鬥 — 大廳兩側：人物立繪＋卡片環繞 */
(function () {
'use strict';
const lobby = document.getElementById('lobby'); if (!lobby) return;
const img = i => 'c' + String(i).padStart(2, '0') + '.webp?v=1206ux2';
// 左：國王，身邊環繞同仁卡；右：女王，身邊環繞魔法・陷阱卡
const L = [1, 2, 3, 5, 8, 18], R = [22, 24, 27, 32, 35, 40];
const box = document.createElement('div'); box.id = 'orbit'; box.setAttribute('aria-hidden', 'true');
const side = (ids, s, hero) => {
  const n = ids.length;
  return '<div class="oside ' + s + '"><div class="oglow"></div><div class="tilt">' +
    '<img class="hero" src="ch_' + hero + '.webp" alt="">' +
    '<div class="ring">' + ids.map((id, k) => '<div class="oc" style="--a:' + (360 / n * k) + 'deg"><i style="background-image:url(' + img(id) + ')"></i></div>').join('') + '</div>' +
    '</div><div class="obase"></div></div>';
};
// 後排人物（較小、較暗，營造景深）
const back = [['middle', 'l', -0.42, 0], ['mask', 'l', 0.42, 1], ['hat', 'r', -0.46, 0], ['north', 'r', 0.44, 1], ['glasses', 'r', 0.66, 2]];
const crowd = '<div class="crowd">' + back.map(([n, s, dx, k]) => '<img class="bk ' + s + ' k' + k + '" src="ch_' + n + '.webp" alt="" style="--dx:' + dx + '">').join('') + '</div>';
// 中央後方緩緩飄落的卡片
let rain = '<div class="orain">';
const pool = L.concat(R, [9, 11, 12, 15, 17, 19, 21, 23, 25, 26, 28, 29, 30, 33, 36, 39]);
for (let k = 0; k < 12; k++) {
  const id = pool[(k * 7) % pool.length];
  rain += '<i style="--x:' + (4 + (k * 37) % 92) + '%;--d:' + (16 + (k * 5) % 11) + 's;--w:' + (-(k * 3.1) % 20) + 's;--r:' + ((k % 2 ? 1 : -1) * (20 + k * 9 % 40)) + 'deg;--s:' + (.55 + (k % 4) * .12) + ';background-image:url(' + img(id) + ')"></i>';
}
rain += '</div>';
box.innerHTML = rain + crowd + side(L, 'l', 'king') + side(R, 'r', 'queen');
lobby.prepend(box);
})();
