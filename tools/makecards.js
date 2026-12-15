#!/usr/bin/env node
/* 封王決鬥 — 出卡工具
   把「中間圖案」合成完整卡片，寫出網站用的 c<編號>.webp 與收藏用的 PNG，並更新網站版本號。
   用法與說明見同資料夾的「說明.md」。

   卡框、屬性圖示與字型取自開源專案 linziyou0601/yugioh-card-maker（MIT 授權），
   第一次執行時自動下載到 tools/.cache，不放進本專案；排版邏輯依該專案的繪製流程改寫。 */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..'), CACHE = path.join(__dirname, '.cache'), MAKER = path.join(CACHE, 'yugioh-card-maker');
const MAKER_URL = 'https://github.com/linziyou0601/yugioh-card-maker.git';

function args() {
  const a = process.argv.slice(2), o = { art: null, ids: null, out: path.join(__dirname, 'out'), deploy: false, site: true, msg: null };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--art') o.art = a[++i]; else if (k === '--ids') o.ids = a[++i].split(',').map(s => parseInt(s, 10)).filter(n => n > 0);
    else if (k === '--out') o.out = a[++i]; else if (k === '--deploy') o.deploy = true; else if (k === '--no-site') o.site = false;
    else if (k === '--msg') o.msg = a[++i]; else if (k === '-h' || k === '--help') o.help = true; else die('不認得的參數：' + k);
  }
  return o;
}
function die(m) { console.error('✗ ' + m); process.exit(1); }
function sh(cmd, argv, opt) { const r = cp.spawnSync(cmd, argv, Object.assign({ stdio: 'pipe', encoding: 'utf8' }, opt || {})); if (r.status !== 0) die(cmd + ' ' + argv.join(' ') + '\n' + (r.stderr || r.stdout || '')); return (r.stdout || '').trim(); }

/* 只抓需要的資料夾（整個專案有 1GB 以上的卡圖，用不到） */
function ensureAssets() {
  if (fs.existsSync(path.join(MAKER, 'static/fonts/zh.ttf')) && fs.existsSync(path.join(MAKER, 'static/images/card/jp/Effect.png'))) return;
  console.log('第一次執行：下載卡框與字型…');
  fs.mkdirSync(CACHE, { recursive: true }); fs.rmSync(MAKER, { recursive: true, force: true });
  sh('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', MAKER_URL, MAKER]);
  sh('git', ['-C', MAKER, 'sparse-checkout', 'set', 'static/fonts', 'static/images/card/jp', 'static/images/attr/jp', 'static/images/pic']);
}

const TITLE_COLOR = '#000000', CARD_KEY = '12729841';
const FONT = ['zh', 'zh', 'zh', 'cn', 'jp', 'en'];           // 正體中文卡的字型順序
const EFFECT = { none: '', normal: '', toon: '／卡通', spirit: '／靈魂', union: '／聯合', gemini: '／二重', flip: '／反轉', tuner: '／協調' };
const SUBTYPE = { Fusion: '／融合', Ritual: '／儀式', Synchro: '／同步', Xyz: '／超量', Link: '／連結', Token: '／衍生物' };

async function main() {
  const o = args();
  if (o.help || !o.art) { console.log(fs.readFileSync(path.join(__dirname, '說明.md'), 'utf8')); process.exit(o.help ? 0 : 1); }
  let canvasLib, sharp;
  try { canvasLib = require('canvas'); sharp = require('sharp'); } catch (e) { die('還沒安裝套件，請先在 tools 資料夾執行：npm install'); }
  const { createCanvas, loadImage, registerFont } = canvasLib;
  const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'cards.json'), 'utf8'));
  if (!fs.existsSync(o.art)) die('找不到圖片資料夾：' + o.art);

  /* 圖片檔名開頭是卡片編號，例如 93_禁忌的一滴咖啡.png */
  const found = {};
  for (const f of fs.readdirSync(o.art)) { const m = /^(\d{1,3})[_\-. ].*\.(png|jpe?g|webp)$/i.exec(f) || /^(\d{1,3})\.(png|jpe?g|webp)$/i.exec(f); if (m) found[+m[1]] = path.join(o.art, f); }
  const ids = (o.ids || Object.keys(found).map(Number)).sort((a, b) => a - b);
  if (!ids.length) die('資料夾裡沒有「編號_卡名.png」這種檔名的圖片');
  for (const n of ids) { if (!found[n]) die(n + ' 號找不到中間圖案'); if (!DATA[n]) die(n + ' 號還沒有卡片資料，請先在 tools/cards.json 加上這張卡的卡名、種類與效果文字'); }

  ensureAssets();
  const S = p => path.join(MAKER, 'static', p);
  [['MatrixBoldSmallCaps', 'MatrixBoldSmallCaps.ttf', 'bold'], ['cardkey', 'cardkey.ttf'], ['zh', 'zh.ttf'], ['cn', 'cn.ttf'], ['jp', 'jp.ttf'], ['en', 'en.ttf']]
    .forEach(f => registerFont(S('fonts/' + f[1]), { family: f[0], weight: f[2] || 'normal' }));
  const imgCache = {};
  const img = async p => imgCache[p] || (imgCache[p] = await loadImage(await sharp(p).png().toBuffer()));   // webp 先轉成 png 再讀

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    let lineWidth = 0 - ctx.measureText(text[0]).width, h = y, last = 0;
    for (let i = 0; i < text.length; i++) {
      lineWidth += ctx.measureText(text[i]).width;
      if (lineWidth > maxWidth || text.substring(i, i + 1) === '\n') { if (text.substring(i, i + 1) === '\n') i++; ctx.fillText(text.substring(last, i), x, h); h += lineHeight; lineWidth = 0; last = i; }
      if (i === text.length - 1) ctx.fillText(text.substring(last, i + 1), x, h);
    }
  }
  async function compose(n) {
    const d = DATA[n], mon = d.type === 'Monster';
    const cv = createCanvas(1000, 1450), ctx = cv.getContext('2d');
    const photo = await loadImage(await sharp(found[n]).png().toBuffer());
    const cX = 123, cY = 268, cW = 754, cH = 754, iW = photo.width / photo.height * cH, iH = photo.height / photo.width * cW;
    if (photo.width <= photo.height) ctx.drawImage(photo, cX, cY - ((iH - cH) / 2), cW, iH); else ctx.drawImage(photo, cX - ((iW - cW) / 2), cY, iW, cH);
    ctx.drawImage(await img(S('images/card/jp/' + (mon ? d.sub : d.type) + '.png')), 0, 0, 1000, 1450);
    ctx.drawImage(await img(S('images/attr/jp/' + (mon ? d.attr : d.type) + '.webp')), 840, 68, 90, 90);
    /* 卡名 */
    ctx.font = `57pt ${FONT[0]}, ${FONT[3]}, ${FONT[4]}, ${FONT[5]}`; ctx.fillStyle = TITLE_COLOR; ctx.fillText(d.title, 77, 140, 750);
    /* 種類列 */
    ctx.font = `${mon ? 25 : 40}pt ${FONT[1]}`; ctx.fillStyle = '#000';
    if (mon) {
      const eff1 = d.eff || 'normal';
      const typeText = d.race + (['Normal', 'Effect'].includes(d.sub) ? '' : SUBTYPE[d.sub] || '') + EFFECT[eff1] + (d.sub === 'Effect' ? '／效果' : '');
      ctx.fillText('【' + typeText + '】', 63, 1120, 750);
      ctx.font = `33pt 'MatrixBoldSmallCaps', ${FONT[2]}`; ctx.textAlign = 'right';
      ctx.fillText(String(d.atk), 719, 1353, 95); ctx.fillText(String(d.def), 920, 1353, 95);
      ctx.textAlign = 'left'; const lv = await img(S('images/pic/Level.webp'));
      for (let i = 1; i <= d.lv; i++) ctx.drawImage(lv, 820 - (i - 1) * 63, 181, 58, 58);
    } else {
      ctx.textAlign = 'right'; ctx.fillText('【' + (d.type === 'Spell' ? '魔法卡' : '陷阱卡') + (d.sub === 'Normal' ? '' : '　') + '】', 920, 222);
      if (d.sub !== 'Normal') ctx.drawImage(await img(S('images/pic/' + d.sub + '.webp')), 820, 178, 58, 58);
    }
    /* 卡片密碼 */
    ctx.fillStyle = '#000'; ctx.font = `22pt 'cardkey', 'MatrixBoldSmallCaps', ${FONT[2]}`; ctx.textAlign = 'left'; ctx.fillText(CARD_KEY.padStart(8, '0'), 54, 1405);
    /* 效果文字 */
    const size = Number(d.fs) || 20; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = `${size}pt ${FONT[2]}, ${FONT[3]}, ${FONT[4]}, ${FONT[5]}`;
    wrapText(ctx, d.info, 75, 1095 + (mon ? 30 : 0), 825, size + 7);
    /* 蓋掉卡框右下角原本的版權字樣（用旁邊的底色補） */
    ctx.putImageData(ctx.getImageData(172, 1380, 360, 28), 516, 1380); ctx.putImageData(ctx.getImageData(172, 1380, 44, 28), 872, 1380);
    return cv.toBuffer('image/png');
  }

  fs.mkdirSync(o.out, { recursive: true });
  for (const n of ids) {
    const big = await compose(n), d = DATA[n];
    const small = sharp(big).resize(560, 812, { kernel: 'lanczos3' });
    const pngName = n + '-' + d.title.replace(/[．・\/\\:*?"<>|]/g, '-') + '.png';
    await small.clone().png({ compressionLevel: 9 }).toFile(path.join(o.out, pngName));
    if (o.site) await small.clone().webp({ quality: 86 }).toFile(path.join(ROOT, n === 105 ? 'tok5.webp' : 'c' + String(n).padStart(2, '0') + '.webp'));
    console.log('✓ ' + n + ' ' + d.title);
  }
  if (!o.site) { console.log('完成（只輸出 PNG，網站檔案沒動）：' + o.out); return; }

  /* 換版本號，讓玩家的瀏覽器重新抓新圖 */
  const t = new Date(), ver = String(t.getMonth() + 1).padStart(2, '0') + String(t.getDate()).padStart(2, '0') + 'c' + Math.floor(t.getTime() / 1000).toString(36).slice(-4);
  for (const f of ['index.html', 'app.js', 'orbit.js']) { const p = path.join(ROOT, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/\?v=[0-9A-Za-z]+/g, '?v=' + ver)); }
  console.log('版本號已更新為 ' + ver + '；收藏用 PNG 在 ' + o.out);
  if (!o.deploy) { console.log('還沒上線。確認卡圖沒問題後，加上 --deploy 再跑一次，或自行 git commit / push。'); return; }
  const files = ids.map(n => n === 105 ? 'tok5.webp' : 'c' + String(n).padStart(2, '0') + '.webp').concat(['index.html', 'app.js', 'orbit.js']);
  sh('git', ['-C', ROOT, 'add', '--'].concat(files));
  sh('git', ['-C', ROOT, 'commit', '-q', '-m', o.msg || ('更新卡圖：' + ids.map(n => DATA[n].title).join('、'))]);
  sh('git', ['-C', ROOT, '-c', 'push.negotiate=true', 'push', '-q', 'origin', 'HEAD']);
  console.log('已上線，約 1 分鐘後生效。');
}
main().catch(e => die(e && e.stack || String(e)));
