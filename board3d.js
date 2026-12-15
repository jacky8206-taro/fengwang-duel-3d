/* 封王決鬥 3D — 用 Three.js 畫決鬥盤、卡片與特效。
   規則、AI、連線都還是原本的 engine.js／app.js；這裡只負責「把畫面狀態畫成 3D」：
   - B3D.sync(view)：依畫面狀態擺放卡片，有變化就自動補動畫（抽牌、出勤、送去休假區…）
   - B3D.place / boom / declare / clash / deckDrop：app.js 播放事件時呼叫的專屬演出
   - 點到 3D 卡片時，轉成點擊原本隱藏的 DOM 元素，沿用原本的行動選單與選擇流程
   - 原本 DOM 元素的 getBoundingClientRect 改成回傳 3D 投影位置，舊的 DOM 特效會出現在正確位置
   牌區配置參考 Master Duel：同仁列左邊場地區、右邊休假區；魔陷列左邊額外牌組、右邊牌組；
   辭退區在休假區上方（卡片橫放）；中央兩格額外同仁區。 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const B = window.B3D = { on: true, ready: false };
const $ = s => document.querySelector(s);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const R = (a, b) => a + Math.random() * (b - a);
const PI = Math.PI;
/* 3D 場地主題：gears＝齒輪城鎮（預設）、volcano＝熔岩黑曜 */
const THEMES3D = { gears: '齒輪城鎮', volcano: '熔岩黑曜' };
let THEME3D = (() => { try { const t = localStorage.getItem('fwduel3d-theme'); return THEMES3D[t] ? t : 'gears'; } catch (e) { return 'gears'; } })();
/* 介面也跟著主題換（b3d.css 裡 body.t3d-gears 的規則） */
document.body.classList.toggle('t3d-gears', THEME3D === 'gears');
const RMQ = matchMedia('(prefers-reduced-motion: reduce)');
const G = () => window.__FW || {};
/* app.js 是一般 script，它的全域 let/const 只能用這種方式讀 */
// app.js 包在函式裡，IMG、BACK 等不是全域變數：先找全域，再找 window.__FW 匯出的
const glob = name => { let f; try { f = new Function('return typeof ' + name + ' === "undefined" ? undefined : ' + name); } catch (e) { f = () => undefined; } return () => { const v = f(); if (v !== undefined) return v; const F = window.__FW; return F && name in F ? F[name] : undefined; }; };
const gTT = glob('TT'), gSKIP = glob('SKIP'), gFAST = glob('FAST'), gIMG = glob('IMG'), gBACK = glob('BACK');
const SPDT = () => { const f = gTT(); return f ? f() : 1; };
const skipping = () => !!gSKIP() || !!gFAST();
// 音效：跟著 3D 動畫的時間點播（略過、快轉時不播）
const S = (n, o) => { const F = window.__FW; if (skipping() || !F || !F.sfx) return; try { F.sfx(n, o); } catch (e) { } };
const DB = i => (window.FW && FW.D && i) ? FW.D[i] : null;

/* ---------- 尺寸與牌區 ---------- */
const CW = .62, CH = .9, CT = .014, BW = 10, BD = 6.9, Y0 = CT / 2 + .003;
const COLX = [-2, -1, 0, 1, 2];
const ROWZ = { mz: .62, sz: 1.67 };   // 已移除額外同仁區：雙方場地往中間靠攏
const SIDE = {
  // 照 Master Duel 原版：右側由上而下是辭退區、休假區、牌組，場地在左側最外面；對手全部點對稱。已移除額外牌組
  deck: [V3(3.3, 0, 2.3), V3(-3.3, 0, -2.3)],
  gy: [V3(3.3, 0, 1.25), V3(-3.3, 0, -1.25)],
  rm: [V3(4.35, 0, 1.25), V3(-4.35, 0, -1.25)]   // 辭退區移到休假區外側；場地格已取消（沒有額外牌組玩法）
};
const EMZ = [];
const zonePos = (s, zt, i) => s === 0 ? V3(COLX[i], Y0, ROWZ[zt]) : V3(COLX[4 - i], Y0, -ROWZ[zt]);
const qFlat = Q(-PI / 2, 0, 0), qDown = Q(PI / 2, 0, 0), qYaw = Q(0, PI, 0), qDef = Q(0, PI / 2, 0);
function qZone(s, fu, def, wide) {
  let q = (fu ? qFlat : qDown).clone();
  if (s === 1) q = qYaw.clone().multiply(q);
  if (def || wide) q = qDef.clone().multiply(q);
  return q;
}

/* ---------- 渲染器 ---------- */
let renderer, scene, camera, controls, composer, bloom, hud, handRoot, hemi, sun, warm, canvas, points;
let quality = 'high', pScale = 1;
const texCache = {};
let loader;
function texURL(url) {
  if (texCache[url]) return texCache[url];
  const t = loader.load(url); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texCache[url] = t;
}
const cardURL = i => { const f = gIMG(); return f ? f(i) : 'c' + String(i).padStart(2, '0') + '.webp'; };
const cssURL = css => { const m = /url\(["']?([^"')]+)["']?\)/.exec(css || ''); return m ? m[1] : 'c00.webp'; };
const backURL = s => {
  const f = gBACK(); const u = f ? cssURL(f(s)) : 'c00.webp';
  // 用預設卡背時，換成該半場主題的卡背
  if (/(^|\/)c00\.webp/.test(u) && (sideTheme[s] || THEME3D) === 'gears') return 'gg_sleeve.webp';
  return u;
};

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
let softTex, pillarTex, ringTex, zoneTex, runeTex, spellTex = null, trapTex = null, zoneFrameTex = null, chainTex = null;

function makeTextures() {
  softTex = canvasTex(64, 64, (c, w) => { const r = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.18, 'rgba(255,255,255,.7)'); r.addColorStop(.45, 'rgba(255,255,255,.18)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, w); });
  pillarTex = canvasTex(8, 128, (c, w, h) => { const r = c.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); });
  ringTex = canvasTex(256, 256, (c, w) => { const r = c.createRadialGradient(w / 2, w / 2, w * .3, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.7, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, w); });
  runeTex = canvasTex(512, 512, (c, w) => {
    const C = w / 2; c.translate(C, C); c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 8;
    const circ = (r, lw) => { c.lineWidth = lw; c.beginPath(); c.arc(0, 0, r, 0, PI * 2); c.stroke(); };
    circ(240, 6); circ(222, 2); circ(160, 4); circ(150, 1.5); circ(70, 3);
    for (let k = 0; k < 72; k++) { const a = k / 72 * PI * 2, r0 = 224, r1 = k % 3 ? 232 : 240; c.lineWidth = k % 3 ? 1.5 : 3; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); }
    for (const off of [0, PI / 6]) { c.lineWidth = 3; c.beginPath(); for (let k = 0; k <= 6; k += 2) { const a = off + k / 6 * PI * 2 - PI / 2; c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * 150, Math.sin(a) * 150); } c.closePath(); c.stroke(); }
    c.font = '700 26px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const G = '封王決鬥同仁出勤休假辭退魔陷連鎖發動效果';
    for (let k = 0; k < 18; k++) { const a = k / 18 * PI * 2; c.save(); c.rotate(a); c.translate(0, -190); c.fillText(G[k % G.length], 0, 0); c.restore(); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; c.beginPath(); c.arc(Math.cos(a) * 110, Math.sin(a) * 110, 12, 0, PI * 2); c.stroke(); }
  });
  const S = 1536 / BW;
  zoneTex = canvasTex(1536, Math.round(BD * S), c => {
    const rr = (x, z, col, fill, label, flip, wide) => {
      let w = CW * 1.12 * S, h = CH * 1.06 * S; if (wide) [w, h] = [CH * 1.06 * S, CW * 1.12 * S];
      const cx = (x + BW / 2) * S, cy = (z + BD / 2) * S;
      c.save(); c.shadowColor = col; c.shadowBlur = 18; c.strokeStyle = col; c.lineWidth = 3; c.fillStyle = fill;
      c.beginPath(); c.roundRect(cx - w / 2, cy - h / 2, w, h, 10); c.fill(); c.stroke(); c.restore();
      c.save(); c.strokeStyle = 'rgba(255,240,200,.35)'; c.lineWidth = 1; c.beginPath(); c.roundRect(cx - w / 2 + 6, cy - h / 2 + 6, w - 12, h - 12, 6); c.stroke(); c.restore();
      if (label) {
        c.save(); c.translate(cx, cy); if (flip) c.rotate(PI); c.fillStyle = 'rgba(255,236,200,.8)';
        c.font = '700 27px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        const ls = label.split('\n'); ls.forEach((t, k) => c.fillText(t, 0, (k - (ls.length - 1) / 2) * 33)); c.restore();
      }
    };
    const MON = ['rgba(255,190,90,.95)', 'rgba(40,8,6,.35)'], ST = ['rgba(110,240,200,.85)', 'rgba(4,30,26,.35)'], PILE = ['rgba(255,220,160,.7)', 'rgba(20,6,10,.45)'], EX = ['rgba(200,140,255,.9)', 'rgba(26,8,40,.4)'], RMC = ['rgba(150,170,255,.8)', 'rgba(10,12,40,.45)'];
    for (const x of COLX) for (const z of [ROWZ.mz, -ROWZ.mz]) rr(x, z, ...MON);
    for (const x of COLX) for (const z of [ROWZ.sz, -ROWZ.sz]) rr(x, z, ...ST);
    for (const p of EMZ) rr(p.x, p.z, ...EX, '額外\n同仁區');
    for (const s of [0, 1]) {
      const f = s === 1, P = k => SIDE[k][s];
      rr(P('deck').x, P('deck').z, ...PILE, '牌組', f); rr(P('gy').x, P('gy').z, ...PILE, '休假區', f);
      rr(P('rm').x, P('rm').z, ...RMC, '辭退區', f);
    }
  });
}

/* ---------- 補間動畫 ---------- */
const E = { lin: k => k, io: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, out: k => 1 - Math.pow(1 - k, 3), in: k => k * k * k };
let tweens = [], tickers = [], clock = 0;
const tween = (dur, fn, ease = E.io) => new Promise(r => { if (skipping() || dur <= 0) { fn(1); r(); return; } tweens.push({ t0: clock, dur: dur * 1000, fn, ease, r }); });
const wait = s => tween(s, () => { });
const every = (dur, fn) => { let res; const p = new Promise(r => { res = r; }); if (skipping()) { res(); return p; } let t = 0; tickers.push(dt => { if (p.cancel) { res(); return false; } t += dt; const k = Math.min(1, t / dur); fn(dt, k); if (k >= 1) { res(); return false; } return true; }); return p; };
function moveTo(o, { pos, quat, scale }, dur, ease = E.io, arc = 0) {
  const p0 = o.position.clone(), q0 = o.quaternion.clone(), s0 = o.scale.x;
  return tween(dur, k => { if (pos) { o.position.lerpVectors(p0, pos, k); if (arc) o.position.y += Math.sin(PI * k) * arc; } if (quat) o.quaternion.slerpQuaternions(q0, quat, k); if (scale != null) o.scale.setScalar(s0 + (scale - s0) * k); }, ease);
}
function runTweens(dt) {
  clock += dt * 1000;
  const sk = skipping();
  for (const tw of tweens.slice()) { const k = sk ? 1 : Math.min(1, (clock - tw.t0) / tw.dur); tw.fn(tw.ease(k)); if (k >= 1) { tweens.splice(tweens.indexOf(tw), 1); tw.r(); } }
  tickers = tickers.filter(f => sk ? (f(1), false) : f(dt));
}
/* 分頁切到背景時 requestAnimationFrame 會停，演出直接跑完，免得 app.js 等不到 */
setInterval(() => { if (document.hidden && (tweens.length || tickers.length)) { for (const tw of tweens) { tw.fn(1); tw.r(); } tweens = []; tickers = []; } }, 300);

/* ---------- 粒子 ---------- */
const PN = 2400;
const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 4), pSize = new Float32Array(PN), pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN), pBase = new Float32Array(PN), pGrav = new Float32Array(PN), pDrag = new Float32Array(PN);
let pGeo, pMat, pNext = 0;
const COL = { gold: [1, .78, .32], fire: [1, .42, .12], teal: [.3, 1, .78], blue: [.5, .78, 1], red: [1, .25, .18], white: [1, .96, .88], purple: [.8, .45, 1], cyan: [.4, .9, 1], pink: [1, .45, .75] };
function initParticles() {
  pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('col', new THREE.BufferAttribute(pCol, 4).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  pMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: softTex }, pr: { value: 1000 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 col;attribute float size;uniform float pr;varying vec4 vC;void main(){vC=col;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=min(size*1.5*pr/-mv.z,60.*pr/600.);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform sampler2D map;varying vec4 vC;void main(){float a=texture2D(map,gl_PointCoord).a;gl_FragColor=vec4(vC.rgb*2.2*a*vC.a,1.);}'
  });
  points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
}
function emit(p, v, col, size, life, grav = 0, drag = 1.2) {
  const i = pNext; pNext = (pNext + 1) % PN;
  pPos.set([p.x, p.y, p.z], i * 3); pVel.set([v.x, v.y, v.z], i * 3); pCol.set([col[0], col[1], col[2], 1], i * 4);
  pBase[i] = size; pSize[i] = size; pLife[i] = life; pMax[i] = life; pGrav[i] = grav; pDrag[i] = drag;
}
function burst(p, { n = 60, col = COL.gold, spd = 3, up = 1, life = .9, size = .1, grav = 2, spread = 1 } = {}) {
  if (skipping()) return;
  n = Math.round(n * pScale);
  for (let k = 0; k < n; k++) {
    const a = R(0, PI * 2), e = R(.05, 1), s = spd * R(.35, 1);
    emit(p.clone().add(V3(R(-.1, .1) * spread, R(0, .05), R(-.1, .1) * spread)), V3(Math.cos(a) * s * spread, e * s * up, Math.sin(a) * s * spread), Math.random() < .12 ? COL.white : col, size * R(.5, 1.2), life * R(.6, 1.2), grav);
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) continue; pLife[i] -= dt;
    if (pLife[i] <= 0) { pSize[i] = 0; continue; }
    const f = Math.exp(-pDrag[i] * dt), j = i * 3;
    pVel[j] *= f; pVel[j + 1] = pVel[j + 1] * f - pGrav[i] * dt; pVel[j + 2] *= f;
    pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
    const k = pLife[i] / pMax[i]; pSize[i] = pBase[i] * (.35 + .65 * k); pCol[i * 4 + 3] = Math.min(1, k * 1.8);
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.col.needsUpdate = pGeo.attributes.size.needsUpdate = true;
}

/* ---------- 特效元件 ---------- */
const add = o => { scene.add(o); return o; };
function fxMat(map, col, op = 1) { return new THREE.MeshBasicMaterial({ map, color: new THREE.Color(...col).multiplyScalar(1.6), transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); }
function kill(o) { scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
async function ring(p, col = COL.gold, size = 3, dur = .55) {
  if (skipping()) return;
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(ringTex, col)));
  m.rotation.x = -PI / 2; m.position.copy(p).setY(.03);
  await tween(dur, k => { m.scale.setScalar(.3 + size * k); m.material.opacity = 1 - k; }, E.out); kill(m);
}
async function pillar(p, col = COL.gold, h = 6, dur = 1.2, r = .55, peak = .3) {
  if (skipping()) return;
  const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, 1, 40, 1, true), fxMat(pillarTex, col, 0)));
  m.position.copy(p).setY(0);
  await tween(dur, k => { const u = k < .25 ? k / .25 : 1; m.scale.set(1 + k * .4, h * E.out(u), 1 + k * .4); m.position.y = m.scale.y / 2; m.material.opacity = peak * (k < .2 ? k * 5 : (1 - k) / .8); }, E.lin); kill(m);
}
async function glowUnder(p, col, size = 1.6, dur = .8) {
  if (skipping()) return;
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(softTex, col, 0)));
  m.rotation.x = -PI / 2; m.position.copy(p).setY(.02);
  await tween(dur, k => { m.scale.setScalar(size * (.6 + .6 * k)); m.material.opacity = Math.sin(PI * k); }, E.lin); kill(m);
}
let shakeT = 0, shakeD = 1, shakeA = 0;
function shake(a, d = .35) { if (RMQ.matches || skipping()) return; shakeA = a; shakeD = d; shakeT = d; }
let bloomBase = .32;
function bloomPulse(peak = 1, d = .6) { if (quality !== 'high' || skipping()) return; const b0 = bloomBase; tween(d, k => bloom.strength = b0 + (peak - b0) * Math.sin(PI * k), E.lin).then(() => bloom.strength = b0); }
function impact(p, col = COL.gold, pw = 1) { shake(.05 * pw, .3); ring(p, col, 3 * pw); ring(p, COL.white, 1.8 * pw, .4); burst(p, { n: 60 * pw, col, spd: 3 * pw, up: .8, size: .1 }); glowUnder(p, col, 2 * pw, .6); }

async function rune(p, col, size = 2.4, dur = 1.2, vertical = null) {
  if (skipping()) return;
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(runeTex, col, 0)));
  if (vertical) { m.position.copy(p); m.quaternion.copy(vertical); } else { m.rotation.x = -PI / 2; m.position.copy(p).setY(.025); }
  const spin = R(.8, 1.4) * (Math.random() < .5 ? -1 : 1);
  await tween(dur, k => { m.scale.setScalar(size * (.55 + .45 * E.out(Math.min(1, k * 2.5)))); m.material.opacity = .9 * (k < .15 ? k / .15 : k > .75 ? (1 - k) / .25 : 1); m.rotateZ(spin * .04); }, E.lin);
  kill(m);
}
/* 一直存在、直到收回的法陣（發動中、連鎖中） */
function runeHold(p, col, size = 2.2, vertical = null, tex = null) {
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(tex || runeTex, col, 0)));
  if (vertical) { m.position.copy(p); m.quaternion.copy(vertical); } else { m.rotation.x = -PI / 2; m.position.copy(p).setY(.025); }
  const st = { m, alive: true, k: 0 };
  const spin = Math.random() < .5 ? -1 : 1;
  tickers.push(dt => { if (!st.alive && st.k <= 0) { kill(m); return false; } st.k = Math.max(0, Math.min(1, st.k + (st.alive ? dt * 4 : -dt * 3))); m.material.opacity = .85 * st.k; m.scale.setScalar(size * (.6 + .4 * st.k)); m.rotateZ(spin * dt * 1.2); return true; });
  return () => { st.alive = false; };
}
const debris = [];
function shatter(mesh, col = COL.fire) {
  if (!mesh) return;
  mesh.updateMatrixWorld();
  const wq = new THREE.Quaternion(); mesh.getWorldQuaternion(wq);
  const center = new THREE.Vector3(); mesh.getWorldPosition(center);
  if (skipping()) { mesh.visible = false; return; }
  const up = V3(0, 0, 1).applyQuaternion(wq).y >= 0;
  const mat = new THREE.MeshBasicMaterial({ map: up ? mesh.material[4].map : mesh.material[5].map, transparent: true, side: THREE.DoubleSide });
  const nx = 5, ny = 7, w = CW / nx, h = CH / ny, list = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const gm = new THREE.PlaneGeometry(w, h), uv = gm.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k)) / nx, (j + uv.getY(k)) / ny);
    if (!up) gm.rotateY(PI);
    const lp = V3(-CW / 2 + w * (i + .5), -CH / 2 + h * (j + .5), up ? CT / 2 : -CT / 2);
    const p = add(new THREE.Mesh(gm, mat)); p.position.copy(lp.applyMatrix4(mesh.matrixWorld)); p.quaternion.copy(wq); p.scale.copy(mesh.scale);
    const dir = p.position.clone().sub(center).setY(0).normalize();
    list.push({ m: p, v: dir.multiplyScalar(R(1.2, 3)).add(V3(0, R(2, 4.2), 0)), r: V3(R(-9, 9), R(-9, 9), R(-9, 9)) });
  }
  debris.push({ list, mat, life: 1.1, max: 1.1 });
  mesh.visible = false;
  burst(center, { n: 70, col, spd: 3.5, size: .12 }); burst(center, { n: 24, col: COL.white, spd: 1.5, size: .16, life: .5 });
  ring(center, col, 2.6);
}
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.life -= dt;
    for (const p of d.list) { p.v.y -= 7 * dt; p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += p.r.x * dt; p.m.rotation.y += p.r.y * dt; p.m.rotation.z += p.r.z * dt; }
    d.mat.opacity = Math.max(0, d.life / d.max);
    if (d.life <= 0) { for (const p of d.list) { scene.remove(p.m); p.m.geometry.dispose(); } d.mat.dispose(); debris.splice(i, 1); }
  }
}

/* ---------- 卡片網格 ---------- */
let geoCard, edgeMat, holoMat, geoHolo, glowGeo, glowMat;
function makeCardMesh(i, s, faceUp) {
  const front = new THREE.MeshStandardMaterial({ map: texURL(i ? cardURL(i) : backURL(s)), roughness: .5, metalness: .04, envMapIntensity: .5, emissive: 0x000000 });
  const back = new THREE.MeshStandardMaterial({ map: texURL(backURL(s)), roughness: .45, metalness: .1, emissive: 0x000000 });
  const m = new THREE.Mesh(geoCard, [edgeMat, edgeMat, edgeMat, edgeMat, front, back]);
  m.castShadow = true;
  const gl = new THREE.Mesh(glowGeo, glowMat.clone()); gl.position.z = -CT * .6; gl.visible = false; gl.renderOrder = -1; m.add(gl);
  m.userData = { front, back, glow: gl, i };
  return m;
}
function setFace(m, i, s) {
  if (m.userData.i === i) return;
  m.userData.i = i; m.userData.front.map = texURL(i ? cardURL(i) : backURL(s)); m.userData.front.needsUpdate = true;
  const h = m.getObjectByName('holo'); if (h) m.remove(h);
  const d = DB(i);
  if (d && d.kind === 'm' && d.lvl >= 7) { const hm = new THREE.Mesh(geoHolo, holoMat); hm.name = 'holo'; hm.position.z = CT / 2 + .001; hm.renderOrder = 2; m.add(hm); }
}
function disposeMesh(m) { if (!m) return; m.parent && m.parent.remove(m); m.userData.front.dispose(); m.userData.back.dispose(); m.userData.glow.material.dispose(); }

/* ---------- 狀態 ---------- */
const cards = new Map();   // u → { u, i, m, s, zt:'mz'|'sz'|'hand', idx, fu, pos }
const ohand = [[], []];     // 看不到牌面的手牌（對手，或觀戰時的雙方）
const piles = [{}, {}];     // 每邊：deck / gy / rm 的 3D 物件與數量
let cur = null;             // 上次套用的數量：[{deck, gy:[], rm:[], hand}]
const labels = new Map();   // u → 攻守數值標籤

function sideOf(view, p) { return p === view.me ? 0 : 1; }
function readView(view, pre) {
  const T = new Map(), cnt = [];
  for (let s = 0; s < 2; s++) {
    const p = s === 0 ? view.me : 1 - view.me, pl = view.pl[p];
    pl.mz.forEach((c, i) => c && T.set(c.u, { s, zt: 'mz', idx: i, c, i: c.i, fu: !!c.fu, def: c.pos === 'def' }));
    pl.sz.forEach((c, i) => c && T.set(c.u, { s, zt: 'sz', idx: i, c, i: c.i, fu: !!c.fu, def: false }));
    let hand = pl.hand;
    if (pre && pre.on) hand = hand.slice(0, pre.dealt[s] || 0);
    const anon = hand.filter(h => !h.u).length;
    hand.forEach((h, k) => { if (h.u) T.set(h.u, { s, zt: 'hand', idx: k, c: h, i: h.i, fu: true, def: false }); });
    const deckN = pre && pre.on ? (pre.dropped[s] ? pl.deck + pl.hand.length - (pre.dealt[s] || 0) : 0) : pl.deck;
    cnt.push({ deck: deckN, gy: pl.gy.slice(), rm: pl.rm.slice(), anon, handN: hand.length });
  }
  return { T, cnt };
}

/* ---------- 牌堆 ---------- */
function pileMesh(s, kind) {
  const P = piles[s];
  if (!P[kind]) {
    const mats = kind === 'deck' ? [pageMat, pageMat, new THREE.MeshStandardMaterial({ map: texURL(backURL(s)), roughness: .4 }), pageMat, pageMat, pageMat]
      : [pageMat, pageMat, new THREE.MeshStandardMaterial({ map: texURL('c00.webp'), roughness: .45 }), pageMat, pageMat, pageMat];
    const m = new THREE.Mesh(new THREE.BoxGeometry(CW, 1, CH), mats); m.castShadow = true; m.receiveShadow = true;
    m.position.copy(SIDE[kind][s]);
    if (s === 1) m.rotation.y = PI;
    m.userData = { kind, s, top: 0 };
    scene.add(m); P[kind] = m;
    const lb = makeLabel(.62, .2); lb.position.copy(SIDE[kind][s]).add(V3(0, .03, s === 0 ? CH / 2 + .12 : -(CH / 2 + .12)));
    P[kind + 'L'] = lb;
  }
  return P[kind];
}
let pageMat;
function setPile(s, kind, n, topImg) {
  const m = pileMesh(s, kind), h = Math.max(.004, Math.min(.3, n * .006));
  m.visible = n > 0; m.scale.y = h; m.position.y = trayBase + h / 2;
  if (kind !== 'deck') {
    const mt = m.material[2], url = topImg ? cardURL(topImg) : backURL(s);
    if (m.userData.top !== topImg) { m.userData.top = topImg; mt.map = texURL(url); mt.needsUpdate = true; }
  } else {
    const mt = m.material[2], url = backURL(s);
    if (m.userData.back !== url) { m.userData.back = url; mt.map = texURL(url); mt.needsUpdate = true; }
  }
  setLabel(piles[s][kind + 'L'], n > 0 ? String(n) : '', s);
}

/* 數字標籤（攻守、牌堆張數） */
function makeLabel(w = 1.3, h = .335) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 132;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  m.rotation.x = -PI / 2; m.renderOrder = 6; m.userData = { c, t, txt: null }; scene.add(m); return m;
}
/* 原版風格的數字：粗體白字＋深色描邊，攻擊力大、守備力小；數值有變動時攻擊力變綠或紅 */
function setLabel(m, txt, s, kind) {
  if (!m) return;
  const key = txt + '|' + (kind || '');
  if (m.userData.txt === key) return; m.userData.txt = key;
  const c = m.userData.c, x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  m.visible = !!txt;
  if (txt) {
    const F = '"Cinzel","Times New Roman",Georgia,serif';
    const parts = String(txt).split(' / ');
    x.textBaseline = 'alphabetic'; x.lineJoin = 'round';
    const big = 96, small = 62;
    const segs = parts.length === 2 ? [[parts[0], big, kind === 'up' ? '#8dffbe' : kind === 'dn' ? '#ff8f9f' : '#ffffff'], ['/' + parts[1], small, '#e9e2d0']] : [[parts[0], 80, '#ffffff']];
    let total = 0; for (const sg of segs) { x.font = '700 ' + sg[1] + 'px ' + F; sg.push(x.measureText(sg[0]).width); total += sg[3]; }
    const scl = Math.min(1, (c.width - 16) / total);
    let px = (c.width - total * scl) / 2; const base = 108;
    x.save(); x.translate(0, 0); x.scale(scl, 1); px /= scl;
    for (const [tx, sz, col, w] of segs) {
      x.font = '700 ' + sz + 'px ' + F;
      x.lineWidth = sz * .16; x.strokeStyle = 'rgba(10,6,4,.92)'; x.strokeText(tx, px, base);
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 8; x.fillStyle = col; x.fillText(tx, px, base); x.shadowBlur = 0;
      px += w;
    }
    x.restore();
  }
  m.userData.t.needsUpdate = true;
}
function statLabel(o) {
  let lb = labels.get(o.u);
  const show = o.zt === 'mz' && o.c && o.c.atk != null && (o.fu || o.s === 0);
  if (!show) { if (lb) { lb.visible = false; } return; }
  if (!lb) { lb = makeLabel(); labels.set(o.u, lb); }
  const p = zonePos(o.s, 'mz', o.idx);
  lb.position.set(p.x, .03, p.z + (o.s === 0 ? CH / 2 + .1 : -(CH / 2 + .1)));
  const d = DB(o.i);
  const kind = d && d.atk != null ? (o.c.atk > d.atk ? 'up' : o.c.atk < d.atk ? 'dn' : '') : '';
  setLabel(lb, o.c.atk + ' / ' + (o.c.def != null ? o.c.def : '?'), o.s, kind);
}
function dropLabel(u) { const lb = labels.get(u); if (lb) { scene.remove(lb); lb.geometry.dispose(); lb.material.map.dispose(); lb.material.dispose(); labels.delete(u); } }

/* ---------- 手牌（螢幕下方的獨立圖層） ---------- */
const HD = 3.2;
let selU = 0;
function screenToLocal(px, py) {
  const W = innerWidth, H = innerHeight;
  const v = V3(px / W * 2 - 1, -(py / H * 2 - 1), .5).applyMatrix4(camera.projectionMatrixInverse);
  return v.multiplyScalar(-HD / v.z);
}
function handBand() {
  const cs = getComputedStyle(document.documentElement);
  const hh = parseFloat(cs.getPropertyValue('--hh')) || 150, hv = parseFloat(cs.getPropertyValue('--hv')) || .66;
  if (camera) {
    camera.updateMatrixWorld();
    const sx = x => (V3(x, 0, HAND_Z).project(camera).x + 1) / 2 * innerWidth;
    const l = sx(-HAND_X - CW / 2), r = sx(HAND_X + CW / 2);
    if (r - l > 60) return { hh, hv, cx: (l + r) / 2, w: r - l };
  }
  const ar = $('#arena').getBoundingClientRect();
  return { hh, hv, cx: ar.left + ar.width / 2, w: ar.width };
}
function layoutHand() {
  const list = [...cards.values()].filter(o => o.s === 0 && o.zt === 'hand').sort((a, b) => a.idx - b.idx);
  const anon = ohand[0];
  const all = list.length ? list.map(o => ({ o, m: o.m })) : anon.map(m => ({ m }));
  const n = all.length; if (!n) return;
  const b = handBand(), H = innerHeight;
  const ch = b.hh, cw = ch * .69;
  const sp = n > 1 ? Math.min(cw * 1.04, (b.w * .96 - cw) / (n - 1)) : 0;
  const a = screenToLocal(0, 0), c = screenToLocal(0, 100), pxPerUnit = 100 / a.distanceTo(c);
  const sc = ch / pxPerUnit / CH;
  all.forEach((x, k) => {
    const off = k - (n - 1) / 2, sel = x.o && x.o.u === selU;
    const py = H - ch * b.hv + ch / 2 - (sel ? ch * .3 : 0) + Math.abs(off) * 2;
    const p = screenToLocal(b.cx + off * sp, py); p.z += k * .01 + (sel ? .15 : 0);
    x.m.userData.home = { pos: p, quat: Q(0, 0, sel ? 0 : -off * .025), s: sc * (sel ? 1.08 : 1) };
  });
}
function updateHand(dt) {
  const k = 1 - Math.exp(-dt * 14);
  for (const m of handRoot.children) {
    const h = m.userData.home; if (!h || m.userData.anim) continue;
    m.position.lerp(h.pos, k); m.quaternion.slerp(h.quat, k); m.scale.setScalar(m.scale.x + (h.s - m.scale.x) * k);
  }
}
/* 手牌位置照 Master Duel：對手手牌在盤面最上方（對手牌組與額外牌組之間），我方手牌在盤面最下方（我方額外牌組與牌組之間） */
const HAND_Z = 2.72, HAND_X = 2.4;
function layoutOppHand() {
  const n = ohand[1].length; if (!n) return;
  const sp = Math.min(.5, (HAND_X * 2 - CW) / Math.max(1, n - 1));
  ohand[1].forEach((m, k) => {
    const off = k - (n - 1) / 2;
    m.userData.home = { pos: V3(-off * sp, .22 + Math.abs(off) * .004, -HAND_Z - Math.abs(off) * .03), quat: Q(0, -off * .04, 0).multiply(Q(PI / 2 + .5, 0, 0)), s: 1 };
  });
}
function oppHomeWorld(m) { const h = m.userData.home; return { pos: h.pos.clone(), quat: h.quat.clone(), scale: 1 }; }
function updateOppHand(dt, t) {
  const k = 1 - Math.exp(-dt * 10);
  ohand[1].forEach((m, i) => {
    const h = m.userData.home; if (!h || m.userData.anim || m.parent !== scene) return;
    const pos = h.pos.clone(); pos.y += Math.sin(t * 1.4 + i) * .012;
    m.position.lerp(pos, k); m.quaternion.slerp(h.quat, k); m.scale.setScalar(m.scale.x + (1 - m.scale.x) * k);
  });
}

/* ---------- 位置 ---------- */
function slotTransform(o) {
  if (o.zt === 'hand') return null;
  return { pos: zonePos(o.s, o.zt, o.idx), quat: qZone(o.s, o.fu, o.def), scale: 1 };
}
function toScene(m) { m.userData.tok = {}; if (m.parent !== scene) { m.parent && m.parent.updateMatrixWorld(); scene.attach(m); } }
function toHand(m) { handRoot.updateMatrixWorld(); m.parent && m.parent.updateMatrixWorld(); handRoot.attach(m); }

/* ---------- 演出：卡片移動 ---------- */
async function landAnim(m, o, opt = {}) {
  const t = slotTransform(o), T = SPDT();
  toScene(m); m.userData.anim = true;
  const mine = o.s === 0, col = opt.col || (o.fu ? (mine ? COL.cyan : COL.pink) : COL.white);
  glowUnder(t.pos, col, 1.6, .9 * T);
  const tilt = qZone(o.s, o.fu, false).clone().multiply(Q(.5, 0, 0));
  await moveTo(m, { pos: t.pos.clone().add(V3(0, 1.15, mine ? .25 : -.25)), quat: o.s === 0 ? Q(-1.05, 0, 0) : qYaw.clone().multiply(Q(-1.05, 0, 0)), scale: 1 }, .4 * T, E.out);
  if (o.fu) burst(m.position, { n: 20, col, spd: 1, size: .08, grav: -.5, life: .6 });
  await wait(.06 * T);
  await moveTo(m, { pos: t.pos, quat: t.quat }, .14 * T, E.in);
  if (o.fu) impact(t.pos, col, 1); else { ring(t.pos, COL.white, 1.6, .4); shake(.025, .2); S('place'); }
  m.userData.anim = false;
}
async function bigLand(m, o) {
  const t = slotTransform(o), P = t.pos, T = SPDT();
  pillar(P, COL.gold, 4.5, 1.1 * T, .5, .3); rune(P, COL.gold, 2.6, 1.4 * T);
  await landAnim(m, o, { col: COL.gold });
  ring(P, COL.fire, 4, .7); bloomPulse(.8, .6); S('impact', { vol: .7 });
}
async function aceAnim(m, o) {
  const t = slotTransform(o), P = t.pos, T = SPDT();
  toScene(m); m.userData.anim = true;
  if (skipping()) { m.position.copy(P); m.quaternion.copy(t.quat); m.userData.anim = false; return; }
  camLock = true; handRoot.visible = false;
  const keepT = controls.target.clone(), keepP = camera.position.clone();
  vignette(1);
  tween(.6, k => { hemi.intensity = 1.05 - .7 * k; sun.intensity = 1.7 - 1.2 * k; }, E.out);
  const face = o.s === 0 ? 0 : PI;
  const hover = P.clone().add(V3(0, 1.35, o.s === 0 ? .15 : -.15));
  pillar(P, COL.gold, 5, 1.6 * T, .5, .28); ring(P, COL.gold, 4, .9);
  warm.position.copy(hover).add(V3(0, .4, o.s === 0 ? .8 : -.8)); tween(.8, k => warm.intensity = 4 * k);
  every(1.6 * T, (dt, k) => {
    const n = Math.round(10 * pScale);
    for (let i = 0; i < n; i++) { const a = k * 14 + i * PI * 2 / n, r = .95 - .4 * k; emit(P.clone().add(V3(Math.cos(a) * r, R(.05, .4), Math.sin(a) * r)), V3(-Math.sin(a) * 1.4, R(2, 3.6), Math.cos(a) * 1.4), Math.random() < .1 ? COL.white : COL.gold, R(.05, .1), R(.6, 1), 0, .6); }
  });
  const camOff = o.s === 0 ? V3(.35, .75, 2.55) : V3(-.35, 1.2, 2.9);
  camTo(hover.clone(), hover.clone().add(camOff), 1.1 * T);
  { const p0 = m.position.clone(), q0 = m.quaternion.clone(), qT = Q(-.18, face, 0);
    await tween(1.1 * T, k => { m.position.lerpVectors(p0, hover, k); m.quaternion.slerpQuaternions(q0, qT, k).premultiply(Q(0, PI * 2 * k, 0)); m.scale.setScalar(1 + .05 * k); }, E.io); }
  flashDOM(.45); bloomPulse(.9, .9); shake(.05, .4); S('summon', { rate: .9 });
  ring(hover.clone().setY(0), COL.gold, 5, .7); burst(hover.clone().add(V3(0, 0, -.3)), { n: 70, col: COL.gold, spd: 3.5, up: .6, size: .09, grav: 1.2, life: 1.1 });
  holoMat.uniforms.o.value = .6;
  const d = DB(o.i);
  if (d) aceBanner(d.name, (d.atk != null ? 'ATK ' + d.atk + '　' : '') + '出勤');
  await every(1.1 * T, (dt, k) => { m.position.y = hover.y + Math.sin(k * PI * 2) * .04; });
  camTo(keepT, keepP, .75 * T);
  await moveTo(m, { pos: P.clone().add(V3(0, .6, 0)), quat: qZone(o.s, true, false).clone().multiply(Q(o.s === 0 ? .35 : -.35, 0, 0)), scale: 1 }, .45 * T, E.io);
  await moveTo(m, { pos: P, quat: t.quat }, .13 * T, E.in);
  impact(P, COL.gold, 1.5); ring(P, COL.fire, 5, .8); flashDOM(.25); S('impact');
  holoMat.uniforms.o.value = .4;
  vignette(0);
  tween(.8, k => { hemi.intensity = .35 + .7 * k; sun.intensity = .5 + 1.2 * k; warm.intensity = 4 * (1 - k); }, E.out);
  await wait(.35 * T);
  controls.target.copy(keepT); camLock = false; handRoot.visible = true; m.userData.anim = false;
}
async function drawAnim(m, s) {
  const T = SPDT();
  m.userData.anim = true;
  m.position.copy(SIDE.deck[s]).setY(.3); m.quaternion.copy(qZone(s, false, false)); scene.add(m);
  glowUnder(SIDE.deck[s], COL.gold, 1.2, .5 * T);
  if (s === 0) {
    const front = camera.localToWorld(V3(.3, -.55, -3.6));
    const tok = m.userData.tok = {};
    await moveTo(m, { pos: front, quat: camera.quaternion.clone() }, .45 * T, E.io, .6);
    // 飛行途中這張牌可能已經被拿去出牌（抽到馬上發動），就交給後面的演出，不要再收回手牌
    if (m.userData.tok !== tok) return;
    const inHand = [...cards.values()].some(o => o.m === m && o.zt === 'hand');
    if (inHand && m.parent === scene) toHand(m);
    if (inHand) m.userData.anim = false;
  } else {
    const tok = m.userData.tok = {};
    layoutOppHand(); const w = oppHomeWorld(m);
    await moveTo(m, w, .4 * T, E.io, .5);
    if (m.userData.tok !== tok) return;
    if (ohand[1].includes(m)) m.userData.anim = false;
  }
}
async function toPileAnim(m, s, kind) {
  const T = SPDT(); toScene(m); m.userData.anim = true;
  const P = SIDE[kind][s].clone().setY(.2);
  if (kind === 'rm') {
    every(.45 * T, () => { for (let i = 0; i < Math.round(3 * pScale); i++) emit(m.position.clone().add(V3(R(-.3, .3), R(-.1, .2), R(-.3, .3))), V3(R(-.3, .3), R(.6, 1.6), R(-.3, .3)), COL.purple, R(.06, .11), R(.4, .7), 0, 1); });
  }
  await moveTo(m, { pos: P, quat: qZone(s, true, false), scale: 1 }, .45 * T, E.io, .8);
  S(kind === 'rm' ? 'absorb' : 'place', kind === 'rm' ? { vol: .8 } : { vol: .55, rate: 1.15 });
  glowUnder(SIDE[kind][s], kind === 'rm' ? COL.purple : COL.gold, 1.1, .45 * T);
  disposeMesh(m);
}
async function toOppHandAnim(m) {
  const T = SPDT(); toScene(m); m.userData.anim = true;
  setFace(m, 0, 1);
  ohand[1].push(m); layoutOppHand();
  await moveTo(m, oppHomeWorld(m), .45 * T, E.io, .6);
  m.userData.anim = false;
}
async function slideAnim(m, o) {
  const t = slotTransform(o), T = SPDT(); toScene(m); m.userData.anim = true;
  await moveTo(m, t, .35 * T, E.io, .3);
  m.userData.anim = false;
}
async function flipAnim(m, o) {
  const t = slotTransform(o), T = SPDT(); m.userData.anim = true;
  await moveTo(m, { pos: t.pos.clone().add(V3(0, .35, 0)) }, .12 * T, E.out);
  await moveTo(m, { quat: t.quat }, .22 * T, E.io);
  await moveTo(m, { pos: t.pos }, .1 * T, E.in);
  S('place', { rate: .85 });
  if (o.fu) ring(t.pos, COL.gold, 1.8, .4);
  m.userData.anim = false;
}

/* ---------- 同步畫面狀態 ---------- */
let lastView = null, firstSync = true;
function sourceFor(s, before, after) {
  if (after.gy.length < before.gy.length) { before.gy.pop(); return 'gy'; }
  if (after.rm.length < before.rm.length) { before.rm.pop(); return 'rm'; }
  if (s === 1 && after.anon < before.anon) { before.anon--; return 'ohand'; }
  if (after.deck < before.deck) { before.deck--; return 'deck'; }
  return 'none';
}
function destFor(s, before, after) {
  if (after.gy.length > before.gy.length) { before.gy.push(after.gy[before.gy.length]); return 'gy'; }
  if (after.rm.length > before.rm.length) { before.rm.push(after.rm[before.rm.length]); return 'rm'; }
  if (after.anon > before.anon) { before.anon++; return 'ohand'; }
  if (after.deck > before.deck) { before.deck++; return 'deck'; }
  return 'gy';
}
function spawnAt(src, s, i) {
  let m;
  if (src === 'ohand' && ohand[s].length) { m = ohand[s].pop(); if (s === 1) layoutOppHand(); toScene(m); setFace(m, i, s); return m; }
  m = makeCardMesh(i, s);
  const base = src === 'gy' ? SIDE.gy[s] : src === 'rm' ? SIDE.rm[s] : src === 'deck' ? SIDE.deck[s] : null;
  if (base) { m.position.copy(base).setY(.25); m.quaternion.copy(qZone(s, src !== 'deck', false)); }
  else { m.position.set(0, 2.2, s === 0 ? 1 : -1); m.quaternion.copy(qZone(s, true, false)); m.scale.setScalar(.01); }
  scene.add(m); return m;
}
function sync(view, opt = {}) {
  if (!B.ready || !view) return Promise.resolve();
  if (firstSync) resize();
  const { T, cnt } = readView(view, opt.pre);
  const before = cur ? cur.map(c => ({ deck: c.deck, gy: c.gy.slice(), rm: c.rm.slice(), anon: c.anon })) : cnt.map(() => ({ deck: 0, gy: [], rm: [], anon: 0 }));
  if (firstSync) { for (let s = 0; s < 2; s++) { before[s].gy = cnt[s].gy.slice(); before[s].rm = cnt[s].rm.slice(); } }
  const anims = [];
  // 離開的卡
  for (const [u, o] of [...cards]) {
    if (T.has(u)) continue;
    cards.delete(u); dropLabel(u);
    const dest = destFor(o.s, before[o.s], cnt[o.s]);
    if (!o.m.visible) { disposeMesh(o.m); continue; }
    if (firstSync || opt.instant) { disposeMesh(o.m); continue; }
    if (dest === 'ohand') anims.push(toOppHandAnim(o.m));
    else if (dest === 'gy' || dest === 'rm' || dest === 'deck') anims.push(toPileAnim(o.m, o.s, dest));
  }
  // 看不到牌面的手牌數量
  for (let s = 0; s < 2; s++) {
    const want = cnt[s].anon;
    while (ohand[s].length > want + 0) {
      if (before[s].anon > want) { before[s].anon--; const m = ohand[s].pop(); disposeMesh(m); continue; }
      const m = ohand[s].pop(); disposeMesh(m);
    }
  }
  // 新出現或移動的卡
  let drawN = [0, 0];
  for (const [u, t] of T) {
    let o = cards.get(u);
    if (!o) {
      let src = firstSync || opt.instant ? 'none' : (t.zt === 'hand' ? (cnt[t.s].deck < before[t.s].deck ? (before[t.s].deck--, 'deck') : sourceFor(t.s, before[t.s], cnt[t.s])) : sourceFor(t.s, before[t.s], cnt[t.s]));
      const m = spawnAt(src === 'deck' && t.zt === 'hand' ? 'none' : src, t.s, t.i);
      o = { u, m, s: t.s, zt: t.zt, idx: t.idx, i: t.i, fu: t.fu, def: t.def, c: t.c };
      cards.set(u, o); m.userData.u = u;
      if (t.zt === 'hand') {
        if (src === 'deck') { const k = drawN[t.s]++; m.visible = false; anims.push(wait(k * .12 * SPDT()).then(() => { m.visible = true; return drawAnim(m, t.s); })); }
        else { toHand(m); m.scale.setScalar(.01); }
      } else if (firstSync || opt.instant) { const tr = slotTransform(o); m.position.copy(tr.pos); m.quaternion.copy(tr.quat); m.scale.setScalar(1); }
      else { anims.push(landAnim(m, o)); }
    } else {
      const moved = o.zt !== t.zt || o.idx !== t.idx || o.s !== t.s;
      const flipped = o.fu !== t.fu || o.def !== t.def;
      Object.assign(o, { s: t.s, zt: t.zt, idx: t.idx, i: t.i, fu: t.fu, def: t.def, c: t.c });
      if (t.i && o.m.userData.i !== t.i) setFace(o.m, t.i, t.s);
      if (moved) {
        if (t.zt === 'hand') { toHand(o.m); setFace(o.m, t.i, t.s); }
        else if (o.m.parent === handRoot) anims.push(landAnim(o.m, o));
        else anims.push(firstSync || opt.instant ? Promise.resolve(Object.assign(o.m.position, slotTransform(o).pos)) : slideAnim(o.m, o));
      } else if (flipped && t.zt !== 'hand' && !o.m.userData.anim) anims.push(flipAnim(o.m, o));
    }
    statLabel(o);
  }
  // 看不到牌面的手牌：補上新抽的
  for (let s = 0; s < 2; s++) {
    while (ohand[s].length < cnt[s].anon) {
      const m = makeCardMesh(0, s); m.userData.anon = true; ohand[s].push(m);
      if (s === 1) { layoutOppHand(); if (firstSync || opt.instant || !(before[s].deck > cnt[s].deck)) { m.position.copy(m.userData.home.pos); m.quaternion.copy(m.userData.home.quat); scene.add(m); } else { before[s].deck--; const k = drawN[s]++; m.visible = false; scene.add(m); anims.push(wait(k * .12 * SPDT()).then(() => { m.visible = true; return drawAnim(m, 1); })); } }
      else { toHand(m); }
    }
  }
  for (let s = 0; s < 2; s++) {
    setPile(s, 'deck', cnt[s].deck);
    setPile(s, 'gy', cnt[s].gy.length, cnt[s].gy[cnt[s].gy.length - 1]);
    setPile(s, 'rm', cnt[s].rm.length, cnt[s].rm[cnt[s].rm.length - 1]);
  }
  cur = cnt; lastView = view; firstSync = false;
  layoutOppHand(); layoutHand();
  return Promise.all(anims);
}

/* ---------- 事件演出（app.js 呼叫） ---------- */
function findIn(view, u) {
  for (let p = 0; p < 2; p++) for (const zt of ['mz', 'sz']) { const i = view.pl[p][zt].findIndex(c => c && c.u === u); if (i >= 0) return { s: sideOf(view, p), zt, idx: i, c: view.pl[p][zt][i] }; }
  return null;
}
/* 把單一張卡移到下一個畫面狀態的位置（出勤、蓋放、發動） */
async function place(u, next, opt = {}) {
  if (!B.ready || !next || !u) return;
  const f = findIn(next, u); if (!f) return;
  const t = { s: f.s, zt: f.zt, idx: f.idx, c: f.c, i: f.c.i, fu: !!f.c.fu, def: f.c.pos === 'def' };
  let o = cards.get(u), m;
  if (o && o.zt === t.zt && o.idx === t.idx && o.s === t.s) {
    if (opt.act && o.zt === 'sz') return actLift(o);
    if (o.fu !== t.fu || o.def !== t.def) { Object.assign(o, t); return flipAnim(o.m, o); }
    return;
  }
  if (o) m = o.m;
  else {
    const before = cur[t.s], after = readView(next).cnt[t.s];
    const b = { deck: before.deck, gy: before.gy.slice(), rm: before.rm.slice(), anon: before.anon };
    const src = sourceFor(t.s, b, after);
    m = spawnAt(src, t.s, t.i);
    if (src === 'ohand') { cur[t.s].anon = Math.max(0, cur[t.s].anon - 1); }
    else if (src === 'gy') { cur[t.s].gy.pop(); setPile(t.s, 'gy', cur[t.s].gy.length, cur[t.s].gy[cur[t.s].gy.length - 1]); }
    else if (src === 'rm') { cur[t.s].rm.pop(); setPile(t.s, 'rm', cur[t.s].rm.length, cur[t.s].rm[cur[t.s].rm.length - 1]); }
    else if (src === 'deck') { cur[t.s].deck--; setPile(t.s, 'deck', cur[t.s].deck); }
    o = { u }; cards.set(u, o); m.userData.u = u;
  }
  Object.assign(o, t, { m });
  if (t.i && m.userData.i !== t.i) setFace(m, t.i, t.s);
  layoutHand(); layoutOppHand();
  const d = DB(t.i);
  const lv = d && d.lvl || 0;
  if (opt.big && t.zt === 'mz' && t.fu && lv >= 7) await aceAnim(m, o);
  else if (opt.big && t.zt === 'mz' && t.fu) await bigLand(m, o);
  else await landAnim(m, o, { col: opt.act ? COL.teal : undefined });
  statLabel(o);
  if (opt.act && t.zt === 'sz') await actLift(o);
}
/* ---------- 發動（取代原本的中央大卡與魔法陣） ---------- */
let act = null;          // 進行中的發動
const chainMarks = new Map();
function colOf(i) { const d = DB(i); return d && d.kind === 't' ? COL.pink : d && d.kind === 's' ? COL.teal : COL.fire; }
async function actStart(e, next) {
  if (!B.ready || skipping()) return;
  await actEnd();
  const u = e.u, T = SPDT(), col = colOf(e.i), mineP = G().V ? e.p === G().V.me : true, s = mineP ? 0 : 1;
  const f = u ? findIn(next, u) : null;
  let o = u ? cards.get(u) : null;
  if (f) {
    // 卡片會留在場上：先落到格子（手牌發動魔法、蓋放的翻開），再在格子上浮起
    const t = { s: f.s, zt: f.zt, idx: f.idx, c: f.c, i: f.c.i, fu: !!f.c.fu, def: f.c.pos === 'def' };
    if (!o || o.zt !== t.zt || o.idx !== t.idx || o.s !== t.s) { await place(u, next); o = cards.get(u); }
    else if (o.fu !== t.fu || o.def !== t.def) { Object.assign(o, t); await flipAnim(o.m, o); }
    if (!o) return;
    const m = o.m, P = slotTransform(o).pos, lift = o.zt === 'mz' ? .55 : 1.05;
    m.userData.anim = true;
    const qUp = o.zt === 'mz' && o.def ? qZone(o.s, true, true).clone() : qZone(o.s, true, false).clone().multiply(Q((o.zt === 'mz' ? .35 : .8) * (o.s === 0 ? 1 : -1), 0, 0));
    const dk = DB(e.i), ktex = dk && dk.kind === 't' ? trapTex : dk && dk.kind === 's' ? spellTex : null;
    const stop = runeHold(P, col, 2.3, null, ktex);
    pillar(P, col, o.zt === 'mz' ? 3 : 4.5, 1.1 * T, .45);
    ring(P, col, 3, .7);
    await moveTo(m, { pos: P.clone().add(V3(0, lift, o.s === 0 ? .2 : -.2)), quat: qUp }, .35 * T, E.out);
    const f0 = m.userData.front; f0.emissive.setRGB(...col);
    const glow = every(99, (dt, k) => { f0.emissiveIntensity = .22 + .12 * Math.sin(T0 * 7); for (let i = 0; i < Math.round(2 * pScale); i++) emit(m.position.clone().add(V3(R(-.35, .35), R(-.4, .4), R(-.05, .05))), V3(R(-.2, .2), R(.9, 2), R(-.2, .2)), col, R(.05, .1), R(.5, .8), 0, .8); });
    act = { kind: 'field', o, P, stop, col, u, i: e.i, s: o.s, glowStop: () => { glow.cancel = true; } };
    act.ticker = tickers[tickers.length - 1];
    return;
  }
  // 卡片不會留在場上：手牌效果、休假區效果、發動後直接離場的卡 → 浮到決鬥盤中央展示
  let m = null, from = 'none';
  if (o && o.zt === 'hand') { m = o.m; toScene(m); from = 'hand'; }
  else if (o) { m = o.m; toScene(m); from = 'field'; }
  else if (s === 1 && ohand[1].length && !(cur && cur[1].gy.includes(e.i))) { m = ohand[1].pop(); cur[1].anon = Math.max(0, cur[1].anon - 1); layoutOppHand(); toScene(m); setFace(m, e.i, 1); from = 'ohand'; }
  else { m = makeCardMesh(e.i, s); m.position.copy(SIDE.gy[s]).setY(.3); m.quaternion.copy(qZone(s, true, false)); scene.add(m); from = 'gy'; }
  setFace(m, e.i, s);
  m.userData.anim = true;
  const C = V3(0, 1.7, s === 0 ? .5 : -.5);
  const face = new THREE.Quaternion(); camera.getWorldQuaternion(face);
  const behind = C.clone().add(V3(0, 0, -.25).applyQuaternion(face));
  const dk2 = DB(e.i), ktex2 = dk2 && dk2.kind === 't' ? trapTex : dk2 && dk2.kind === 's' ? spellTex : null;
  const stopB = runeHold(V3(0, 0, C.z), col, 3.2, null, ktex2);
  const stopV = runeHold(behind, col, 2.6, face, ktex2);
  pillar(V3(0, 0, C.z), col, 5, 1.2 * T, .6);
  await moveTo(m, { pos: C, quat: face, scale: 1.55 }, .45 * T, E.out, .4);
  ring(C.clone().setY(.03), col, 3.5, .7); burst(C, { n: 50, col, spd: 2.5, up: .6, size: .09, grav: .6 }); flashDOM(.18); S('absorb', { vol: .6, rate: 1.3 });
  const f0 = m.userData.front; f0.emissive.setRGB(...col);
  const glow = every(99, () => { f0.emissiveIntensity = .12 + .08 * Math.sin(T0 * 6); m.position.y = C.y + Math.sin(T0 * 2.2) * .04; });
  act = { kind: 'show', m, s, from, col, u, i: e.i, stop: () => { stopB(); stopV(); }, glowStop: () => { glow.cancel = true; } };
  act.ticker = tickers[tickers.length - 1];
}
async function actEnd() {
  const a = act; act = null; if (!a) return;
  if (a.ticker) tickers = tickers.filter(f => f !== a.ticker);
  const T = SPDT();
  a.stop();
  if (a.kind === 'field') {
    const o = a.o, m = o.m; m.userData.front.emissiveIntensity = 0;
    if (cards.get(o.u) === o) { const tr = slotTransform(o); await moveTo(m, { pos: tr.pos, quat: tr.quat }, .16 * T, E.in); ring(tr.pos, a.col, 2, .4); }
    m.userData.anim = false; return;
  }
  const m = a.m; m.userData.front.emissiveIntensity = 0;
  if (a.from === 'hand' || a.from === 'field') { const o = cards.get(a.u); if (o && o.m === m) { cards.delete(a.u); dropLabel(a.u); } }
  // 展示完：飛去休假區（之後同步畫面時牌堆會更新）
  const P = SIDE.gy[a.s].clone().setY(.2);
  burst(m.position, { n: 30, col: a.col, spd: 1.8, size: .08, grav: .5, life: .6 });
  await moveTo(m, { pos: P, quat: qZone(a.s, true, false), scale: 1 }, .4 * T, E.io, .6);
  S('place', { vol: .55, rate: 1.15 });
  glowUnder(SIDE.gy[a.s], a.col, 1.1, .4 * T);
  disposeMesh(m);
  if (cur && !cur[a.s].gy.includes(a.i)) { cur[a.s].gy.push(a.i); setPile(a.s, 'gy', cur[a.s].gy.length, a.i); }
}
/* 連鎖：卡片上方浮出編號與光環，處理時碎開 */
function numTex(n) { return canvasTex(128, 128, (c, w) => { c.font = '900 84px Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#fff'; c.shadowBlur = 16; c.fillStyle = '#fff'; c.fillText(String(n), w / 2, w / 2 + 4); }); }
function findMeshByImg(i, s) {
  if (act && act.i === i) return act.kind === 'field' ? act.o.m : act.m;
  for (const o of cards.values()) if (o.i === i && o.s === s && o.zt !== 'hand') return o.m;
  return null;
}
function chainLink(n, i, p) {
  if (!B.ready) return;
  const v = G().V, s = v ? (p === v.me ? 0 : 1) : 0, col = colOf(i);
  const m = findMeshByImg(i, s); const P = m ? m.getWorldPosition(V3()) : V3(0, 1.2, s === 0 ? .5 : -.5);
  const at = P.clone().add(V3(0, .75, 0));
  const g = new THREE.Group(); g.position.copy(at); scene.add(g);
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), chainTex ? new THREE.MeshBasicMaterial({ map: chainTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }) : fxMat(runeTex, col, .9)); disc.scale.setScalar(chainTex ? .62 : .75); disc.renderOrder = 8; g.add(disc);
  const num = new THREE.Mesh(new THREE.PlaneGeometry(.42, .42), new THREE.MeshBasicMaterial({ map: numTex(n), transparent: true, depthWrite: false, depthTest: false })); num.renderOrder = 9; g.add(num);
  const mark = { g, disc, num, col, anchor: m, k: 0 };
  chainMarks.set(n, mark);
  tickers.push(dt => { if (!chainMarks.has(n) && mark.dead) return false; mark.k = Math.min(1, mark.k + dt * 4); g.scale.setScalar(E.out(mark.k)); camera.getWorldQuaternion(g.quaternion); disc.rotateZ(dt * 1.6); if (mark.anchor && mark.anchor.parent) { mark.anchor.getWorldPosition(g.position); g.position.y += .75; } return !mark.dead; });
  ring(P.clone().setY(.03), col, 2.6, .6); burst(at, { n: 30, col, spd: 1.6, size: .08, grav: 0, life: .6 });
  S('chain', { rate: 1 + Math.min(4, Math.max(0, n - 1)) * .05, vol: n >= 2 ? 1 : .6 });
  if (!skipping()) { tween(.25, k => { g.scale.setScalar(1 + .4 * Math.sin(PI * k)); }, E.lin); }
}
async function chainRes(n) {
  const mk = chainMarks.get(n); if (!mk) return; chainMarks.delete(n);
  const p = mk.g.position.clone();
  S('chain_break', { vol: .6 });
  if (!skipping()) { burst(p, { n: 40, col: mk.col, spd: 2.2, size: .09, grav: 0, life: .5 }); ring(p.clone().setY(.03), mk.col, 2.2, .45); await tween(.22 * SPDT(), k => { mk.g.scale.setScalar(1 + k * .8); mk.disc.material.opacity = .9 * (1 - k); mk.num.material.opacity = 1 - k; }, E.out); }
  mk.dead = true; scene.remove(mk.g); mk.disc.geometry.dispose(); mk.disc.material.dispose(); mk.num.geometry.dispose(); mk.num.material.map.dispose(); mk.num.material.dispose();
}
function chainEnd() { for (const n of [...chainMarks.keys()]) { const mk = chainMarks.get(n); chainMarks.delete(n); mk.dead = true; scene.remove(mk.g); } }
async function actLift(o) {
  const m = o.m, t = slotTransform(o), T = SPDT(), P = t.pos;
  m.userData.anim = true;
  const d = DB(o.i), trap = d && d.kind === 't', col = trap ? COL.pink : COL.teal;
  S(trap ? 'trap' : 'spell');
  await moveTo(m, { pos: P.clone().add(V3(0, .9, o.s === 0 ? .25 : -.25)), quat: qZone(o.s, true, false).clone().multiply(Q(o.s === 0 ? .75 : -.75, 0, 0)) }, .35 * T, E.out);
  pillar(P, col, 4, 1 * T, .45); ring(P, col, 3, .7);
  every(.6 * T, () => { for (let i = 0; i < Math.round(4 * pScale); i++) emit(m.position.clone().add(V3(R(-.35, .35), R(-.45, .45), R(-.05, .05))), V3(R(-.2, .2), R(1, 2.2), R(-.2, .2)), col, R(.06, .11), R(.5, .8), 0, .8); });
  const f = m.userData.front; f.emissive.setRGB(...col);
  await tween(.6 * T, k => f.emissiveIntensity = .35 * Math.sin(PI * k), E.lin);
  f.emissiveIntensity = 0;
  await moveTo(m, { pos: P, quat: t.quat }, .16 * T, E.in);
  ring(P, col, 2, .4);
  m.userData.anim = false;
}
async function boom(u) {
  const o = cards.get(u); if (!o) return;
  cards.delete(u); dropLabel(u);
  const d = DB(o.i);
  shatter(o.m, COL.fire); shake(.05, .3); S('destroy');
  setTimeout(() => disposeMesh(o.m), 50);
  await wait(.35 * SPDT());
}
async function declare(a, b) {
  const o = cards.get(a); if (!o || skipping()) return;
  const m = o.m, T = SPDT();
  const tp = b && cards.get(b) ? cards.get(b).m.position.clone() : V3(0, .6, o.s === 0 ? -2.9 : 2.9);
  const A0 = slotTransform(o).pos, dir = tp.clone().sub(A0).setY(0).normalize(), yaw = Math.atan2(-dir.x, -dir.z);
  m.userData.anim = true; S('declare');
  await moveTo(m, { pos: A0.clone().add(V3(0, .75, 0)).addScaledVector(dir, -.35), quat: Q(0, yaw, 0).multiply(Q(-1.15, 0, 0)) }, .3 * T, E.out);
  if (b && cards.get(b)) { const tm = cards.get(b).m; tm.userData.front.emissive.setRGB(1, .2, .1); tween(.5 * T, k => { tm.userData.front.emissiveIntensity = .4 * Math.sin(PI * k); }, E.lin); }
  await wait(.15 * T);
}
/* ---------- 屬性攻擊特效（地＝火焰斬擊與爆炸、光＝雷擊、水＝冰晶、闇＝暗影漩渦）與 3D 漫畫衝擊幀 ---------- */
let freezeT = 0, manga = null, fx3 = null, starTex = null, tScale = 1, rtq = [];
// 不受頓幀影響的計時（衝擊幀的閃幀節奏用），跟著畫面迴圈走
function after(fn, ms) { rtq.push({ t: ms / 1000, fn }); }
const VS_UV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
function fx3Load() {
  if (fx3) return fx3;
  const rep = u => { const t = texURL(u); t.wrapS = THREE.RepeatWrapping; return t; };
  fx3 = { slash: rep('fx3_slash.webp'), vortex: texURL('fx3_vortex.webp'), frost: texURL('fx3_frost.webp'), explo: texURL('fx3_explo.webp'), smoke: texURL('fx3_smoke.webp'), spark: texURL('fx3_spark.webp'), ice: null };
  loadGLB('fx3_ice.glb').then(g => { const m = {}; g.traverse(o => { if (o.isMesh) m[o.name] = o.geometry; }); fx3.ice = m; }).catch(() => { });
  return fx3;
}
function attrOf(i) { const d = DB(i); return d && d.attr ? d.attr : '地'; }
// 面向鏡頭的彩帶（沿曲線），寬度中段最寬、兩端收尖
function ribbonGeo(curve, w, n = 48) {
  const pos = [], uv = [], idx = [], cam = camera.position;
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPoint(u), tg = curve.getTangent(u), view = cam.clone().sub(p).normalize();
    const s = tg.clone().cross(view).normalize().multiplyScalar(w * (.25 + .75 * Math.sin(PI * Math.min(1, u * 1.15))));
    pos.push(p.x + s.x, p.y + s.y, p.z + s.z, p.x - s.x, p.y - s.y, p.z - s.z); uv.push(u, 1, u, 0);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// 會流動的能量帶材質：head／tail 控制從起點長出、尾端收掉
function flowMat(map, col, mix = .45) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, col: { value: new THREE.Color(...col) }, t: { value: 0 }, head: { value: 0 }, tail: { value: 0 }, op: { value: 1 }, mixc: { value: mix } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: VS_UV,
    fragmentShader: 'uniform sampler2D map; uniform vec3 col; uniform float t, head, tail, op, mixc; varying vec2 vUv;' +
      'void main(){ float u = vUv.x; if (u > head || u < tail) discard; float e = smoothstep(tail, tail + .22, u) * smoothstep(head, head - .05, u);' +
      'vec4 c = texture2D(map, vec2(u * 2.2 - t, vUv.y)); vec3 rgb = mix(c.rgb, c.rgb * col * 1.7, mixc); float edge = smoothstep(0., .35, vUv.y) * smoothstep(1., .65, vUv.y);' +
      'gl_FragColor = vec4(rgb * 1.9, c.a * e * op * edge); }'
  });
}
// 閃電、電弧用的發光線材質：中心白熱、外圍染色
function glowLineMat(col) {
  return new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(...col) }, op: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: VS_UV,
    fragmentShader: 'uniform vec3 col; uniform float op; varying vec2 vUv; void main(){ float d = abs(vUv.y - .5) * 2.; float core = smoothstep(.32, 0., d); float glow = smoothstep(1., 0., d) * .55;' +
      'gl_FragColor = vec4(mix(col, vec3(1.), core) * (core * 2.4 + glow * 1.4), (core + glow) * op); }'
  });
}
// 序列圖（爆炸、煙霧）：面向鏡頭播放
function flipbook(tex, cols, frames, p, size, dur, { additive = false, col = [1, 1, 1], rise = 0, boost = 1 } = {}) {
  if (skipping()) return Promise.resolve();
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, f: { value: 0 }, cols: { value: cols }, col: { value: new THREE.Color(...col) }, boost: { value: boost } },
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: VS_UV,
    fragmentShader: 'uniform sampler2D map; uniform float f, cols, boost; uniform vec3 col; varying vec2 vUv; void main(){ float i = floor(f); vec2 cell = vec2(mod(i, cols), cols - 1. - floor(i / cols));' +
      'vec4 c = texture2D(map, (cell + vUv) / cols); gl_FragColor = vec4(c.rgb * col * boost, c.a); }'
  });
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)); m.position.copy(p); m.scale.setScalar(size); m.renderOrder = 7;
  const ro = R(0, PI * 2);
  return tween(dur, k => { mat.uniforms.f.value = Math.min(frames - 1, k * frames); camera.getWorldQuaternion(m.quaternion); m.rotateZ(ro); m.position.y = p.y + rise * k; }, E.lin).then(() => kill(m));
}
function groundDecal(tex, p, col, size, op = 1, add2 = true) {
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(...col), transparent: true, opacity: op, depthWrite: false, blending: add2 ? THREE.AdditiveBlending : THREE.NormalBlending })));
  m.rotation.x = -PI / 2; m.position.copy(p).setY(.04); m.scale.setScalar(size); m.renderOrder = 4; return m;
}
function boltPts(a, b, depth = 5, off = .28) {
  let pts = [a.clone(), b.clone()];
  for (let d = 0; d < depth; d++) {
    const np = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) { const len = pts[i].distanceTo(pts[i + 1]); const m = pts[i].clone().lerp(pts[i + 1], .5).add(V3(R(-1, 1), R(-.25, .25), R(-1, 1)).multiplyScalar(len * off)); np.push(m, pts[i + 1]); }
    pts = np;
  }
  return pts;
}
function bolt(a, b, col, w, dur, depth = 5) {
  if (skipping()) return Promise.resolve();
  const curve = new THREE.CatmullRomCurve3(boltPts(a, b, depth), false, 'catmullrom', 0);
  const m = add(new THREE.Mesh(ribbonGeo(curve, w, 64), glowLineMat(col))); m.renderOrder = 8;
  return tween(dur, k => { m.material.uniforms.op.value = (k < .15 ? 1 : (Math.random() < .3 ? .25 : 1)) * (1 - k * k); }, E.lin).then(() => kill(m));
}
// 漫畫星爆（衝擊點的放射尖刺剪影）
function starTexture() {
  if (starTex) return starTex;
  starTex = canvasTex(512, 512, (c, w) => {
    const pts = 22, cx = w / 2; c.beginPath();
    for (let k = 0; k < pts * 2; k++) { const a = k / (pts * 2) * PI * 2 + R(-.05, .05), r = k % 2 ? w * R(.1, .17) : w * R(.3, .49); c.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); }
    c.closePath(); c.lineJoin = 'miter'; c.lineWidth = 14; c.strokeStyle = '#120604'; c.stroke(); c.fillStyle = '#fffaf0'; c.fill();
    c.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * PI * 2 + .1, r = k % 2 ? w * .06 : w * .16; c.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); } c.closePath(); c.fillStyle = '#ffe9a0'; c.fill();
  });
  return starTex;
}
function starBurst(p, size, col) {
  if (skipping()) return;
  const m = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: starTexture(), color: new THREE.Color(...col), transparent: true, depthTest: false, depthWrite: false, toneMapped: false })));
  m.position.copy(p); m.renderOrder = 12; const ro = R(0, PI * 2);
  tween(.26, k => { camera.getWorldQuaternion(m.quaternion); m.rotateZ(ro + k * .3); m.scale.setScalar(size * (.35 + 1.1 * E.out(Math.min(1, k * 2.2)))); m.material.opacity = k < .55 ? 1 : (1 - k) / .45; }, E.lin).then(() => kill(m));
}
// 漫畫衝擊幀：命中瞬間頓幀＋黑白反相閃幀＋集中線（後製 Shader）
function mangaPass() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null }, amt: { value: 0 }, inv: { value: 0 }, ctr: { value: new THREE.Vector2(.5, .5) }, asp: { value: 1 }, seed: { value: 1 }, tint: { value: 0 } },
    vertexShader: VS_UV,
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float amt, inv, asp, seed, tint; uniform vec2 ctr; varying vec2 vUv;' +
      'float h(float x){ return fract(sin(x * 127.1 + seed * 31.7) * 43758.5453); }' +
      'void main(){ vec4 c = texture2D(tDiffuse, vUv); if (amt <= 0.) { gl_FragColor = c; return; }' +
      'vec2 d = vUv - ctr; d.x *= asp; float r = length(d), a = atan(d.y, d.x);' +
      'float l = dot(c.rgb, vec3(.299, .587, .114)); float ink = smoothstep(.085, .14, l);' +
      'float N = 260.; float id = floor((a + 3.14159) / 6.28318 * N); float w = h(id);' +
      'float inner = .12 + .2 * h(id + 7.); float line = step(.42, w) * smoothstep(inner, inner + .1, r);' +
      'float v = mix(ink, 1. - ink, inv); v = mix(v, inv > .5 ? 1. : 0., line);' +
      'vec3 paper = vec3(1., .96, .88) * 4.; vec3 o = mix(vec3(.015), paper, v); o = mix(o, o * vec3(1., .3, .22), tint * (1. - v));' +
      'gl_FragColor = vec4(mix(c.rgb, o, amt), c.a); }'
  });
}
function mangaHit(p, heavy, lethal) {
  if (skipping() || RMQ.matches || !manga) return;
  const v = p.clone().project(camera), U = manga.uniforms;
  U.ctr.value.set((v.x + 1) / 2, (v.y + 1) / 2); U.asp.value = innerWidth / innerHeight; U.seed.value = Math.random() * 100; U.tint.value = lethal ? 1 : 0;
  freezeT = heavy ? (lethal ? .14 : .1) : .055;
  if (heavy) {
    U.amt.value = 1; U.inv.value = 1;
    after(() => { U.inv.value = 0; }, lethal ? 80 : 62);
    after(() => { U.amt.value = 0; }, lethal ? 150 : 118);
    const f0 = camera.fov; camera.fov = f0 * .955; camera.updateProjectionMatrix();
    after(() => { tween(.18, k => { camera.fov = f0 * (.955 + .045 * k); camera.updateProjectionMatrix(); }, E.out); }, 90);
  } else {
    U.amt.value = .85; U.inv.value = 0; after(() => { U.amt.value = 0; }, 48);
  }
}
// 攻擊出手時的屬性演出（卡片衝出去的同時）
function elemPre(kind, from, to, T) {
  if (skipping()) return;
  const F = fx3Load();
  const up = V3(0, 1, 0), mid = from.clone().lerp(to, .5).add(V3(0, 1.1 + from.distanceTo(to) * .12, 0));
  if (kind === '地' || kind === '闇') {
    const col = kind === '地' ? [1, .55, .2] : [.62, .3, 1];
    const side = V3(to.z - from.z, 0, from.x - to.x).normalize().multiplyScalar(kind === '地' ? .55 : -.4);
    const curve = new THREE.QuadraticBezierCurve3(from.clone().add(V3(0, .55, 0)), mid.add(side), to.clone().add(V3(0, .3, 0)));
    const mat = flowMat(F.slash, col, kind === '地' ? .3 : .85);
    if (kind === '闇') mat.uniforms.col.value.setRGB(.55, .22, 1);
    const m = add(new THREE.Mesh(ribbonGeo(curve, kind === '地' ? .3 : .24), mat)); m.renderOrder = 8;
    const d = .32 * T + .05;
    tween(d + .32, k => { const t = k * (d + .32); mat.uniforms.t.value = t * 3.5; mat.uniforms.head.value = Math.min(1, t / d); mat.uniforms.tail.value = Math.max(0, (t - d * .55) / .5); }, E.lin).then(() => kill(m));
    every(d, (dt, k) => { const p = curve.getPoint(Math.min(1, k)); for (let i = 0; i < Math.round(4 * pScale); i++) emit(p.clone().add(V3(R(-.08, .08), R(-.08, .08), R(-.08, .08))), V3(R(-.6, .6), R(.1, 1.2), R(-.6, .6)), kind === '地' ? (Math.random() < .3 ? COL.gold : COL.fire) : COL.purple, R(.05, .1), R(.3, .6), kind === '地' ? -1 : 0, 2); });
  } else if (kind === '光') {
    // 目標上方聚電
    const top = to.clone().setY(3.2);
    every(.3 * T, () => { for (let i = 0; i < Math.round(5 * pScale); i++) { const a = R(0, PI * 2), r = R(.6, 1.2), p = top.clone().add(V3(Math.cos(a) * r, R(-.3, .3), Math.sin(a) * r)); emit(p, top.clone().sub(p).multiplyScalar(3), COL.cyan, R(.05, .1), R(.2, .35), 0, 0); } });
    bolt(top.clone().add(V3(R(-.4, .4), .2, R(-.4, .4))), top.clone().add(V3(R(-.4, .4), -.2, R(-.4, .4))), [.5, .85, 1], .05, .2 * T, 3);
  } else if (kind === '水') {
    const fr = groundDecal(F.frost, to, [.6, .9, 1], .2, .95);
    tween(.9, k => { fr.scale.setScalar(.2 + 2.3 * E.out(Math.min(1, k * 2.2))); fr.material.opacity = .95 * (k < .7 ? 1 : (1 - k) / .3); }, E.lin).then(() => kill(fr));
    every(.3 * T, () => { for (let i = 0; i < Math.round(3 * pScale); i++) { const a = R(0, PI * 2), r = R(.2, 1.1); emit(to.clone().add(V3(Math.cos(a) * r, .05, Math.sin(a) * r)), V3(0, R(.2, .6), 0), COL.white, R(.04, .08), R(.4, .8), -.2, 1.5); } });
  }
}
// 命中瞬間的屬性演出
function elemHit(kind, p, power = 1) {
  if (skipping()) return;
  const F = fx3Load(), hp = p.clone().setY(Math.max(.25, p.y));
  if (kind === '地') {
    flipbook(F.explo, 8, 64, hp.clone().add(V3(0, .4, 0)), 2.3 * power, 1.15, { boost: 1.5, rise: .35 });
    after(() => flipbook(F.smoke, 6, 36, hp.clone().add(V3(0, .6, 0)), 2.6 * power, 1.4, { col: [.42, .36, .32], rise: 1 }), 220);
    burst(hp, { n: 70, col: COL.fire, spd: 4, up: 1.2, size: .09, grav: 2.5, life: 1.2 });
    every(1.2, () => { if (Math.random() < .5) emit(p.clone().setY(.05).add(V3(R(-.7, .7), 0, R(-.7, .7))), V3(R(-.1, .1), R(.3, .9), R(-.1, .1)), COL.fire, R(.04, .08), R(.6, 1.1), -.3, 1); });
  } else if (kind === '光') {
    const top = p.clone().setY(3.4);
    bolt(top, hp, [.55, .85, 1], .2, .36, 6);
    bolt(top.clone().add(V3(R(-.8, .8), 0, R(-.8, .8))), hp.clone().add(V3(R(-.4, .4), 0, R(-.4, .4))), [.6, .8, 1], .06, .26, 5);
    after(() => bolt(top.clone().add(V3(R(-.6, .6), 0, R(-.6, .6))), hp, [.7, .9, 1], .09, .22, 6), 70);
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + R(-.3, .3), e = p.clone().setY(.04).add(V3(Math.cos(a) * R(.9, 1.6), 0, Math.sin(a) * R(.9, 1.6))); after(() => bolt(p.clone().setY(.05), e, [.4, .75, 1], .035, .28, 4), R(0, 160)); }
    const sp = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fxMat(F.spark, [.7, .9, 1], 1))); sp.position.copy(hp); sp.renderOrder = 9;
    tween(.35, k => { camera.getWorldQuaternion(sp.quaternion); sp.scale.setScalar(.5 + 2.6 * E.out(k)); sp.material.opacity = 1 - k; }, E.lin).then(() => kill(sp));
    burst(hp, { n: 60, col: COL.cyan, spd: 5, up: .8, size: .07, grav: 1, life: .6 });
  } else if (kind === '水') {
    const geos = F.ice ? Object.keys(F.ice).filter(k => /^ice_\d/.test(k)).map(k => F.ice[k]) : [];
    const mat = new THREE.MeshStandardMaterial({ color: 0x8fd2ff, emissive: 0x3a8ad0, emissiveIntensity: .9, roughness: .05, metalness: .15, transparent: true, opacity: .93, envMapIntensity: 2.2, flatShading: true });
    const ms = [];
    for (let i = 0; i < 7; i++) {
      const g = geos.length ? geos[i % geos.length] : new THREE.ConeGeometry(.12, 1, 6);
      const m = add(new THREE.Mesh(g, mat)); const a = i / 7 * PI * 2 + R(-.2, .2), r = i === 0 ? 0 : R(.38, .72);
      m.position.copy(p).setY(0).add(V3(Math.cos(a) * r, 0, Math.sin(a) * r)); m.rotation.set(Math.sin(a) * r * .9, R(0, PI * 2), -Math.cos(a) * r * .9);
      const s = (i === 0 ? 2.1 : R(1.1, 1.6)) * power; m.scale.set(s, 0.001, s); m.renderOrder = 6; ms.push([m, s, i * .045]);
    }
    tween(.95, k => { const t = k * .95; for (const [m, s, d] of ms) { const u = Math.min(1, Math.max(0, (t - d) / .16)); const out = t > .7 ? Math.max(0, 1 - (t - .7) / .12) : 1; m.scale.y = s * E.out(u) * out + .001; } }, E.lin).then(() => {
      for (const [m] of ms) { const tip = m.position.clone().add(V3(0, .5, 0)); burst(tip, { n: 16, col: COL.cyan, spd: 2.6, up: .8, size: .07, grav: 3, life: .7 }); scene.remove(m); }
      mat.dispose();
    });
    burst(hp, { n: 40, col: COL.white, spd: 3, up: 1, size: .07, grav: 2, life: .7 });
  } else if (kind === '闇') {
    const vx = groundDecal(F.vortex, p, [.75, .4, 1], .4, 1);
    tween(1.1, k => { vx.rotation.z -= .12; vx.scale.setScalar(.4 + 2.6 * E.out(Math.min(1, k * 2))); vx.material.opacity = k < .7 ? 1 : (1 - k) / .3; }, E.lin).then(() => kill(vx));
    every(.8, () => { for (let i = 0; i < Math.round(6 * pScale); i++) { const a = R(0, PI * 2), r = R(1.2, 1.9), q = p.clone().setY(R(.05, .7)).add(V3(Math.cos(a) * r, 0, Math.sin(a) * r)); const v = p.clone().setY(.3).sub(q).multiplyScalar(2.2); v.add(V3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(1.4)); emit(q, v, Math.random() < .3 ? COL.pink : COL.purple, R(.05, .1), R(.35, .55), 0, .6); } });
    burst(hp, { n: 50, col: COL.purple, spd: 3.5, up: .7, size: .09, grav: .5, life: .8 });
  }
}
async function clash(a, b, opt = {}) {
  const o = cards.get(a); if (!o) return;
  const m = o.m, T = SPDT();
  const tgt = b && cards.get(b);
  const tp = tgt ? tgt.m.position.clone() : V3(0, .6, o.s === 0 ? -2.9 : 2.9);
  const A0 = slotTransform(o), dir = tp.clone().sub(A0.pos).setY(0).normalize(), yaw = Math.atan2(-dir.x, -dir.z);
  m.userData.anim = true;
  if (!skipping()) {
    if (Math.abs(m.position.y - A0.pos.y) < .1) await moveTo(m, { pos: A0.pos.clone().add(V3(0, .75, 0)).addScaledVector(dir, -.35), quat: Q(0, yaw, 0).multiply(Q(-1.15, 0, 0)) }, .25 * T, E.out);
    S('dash');
    // 依攻擊方屬性的演出：火焰斬擊／暗影能量波先飛出去，卡片緊跟著撞上
    const kind = attrOf(o.i), hitP = tgt ? tp.clone() : tp.clone().setY(.3);
    elemPre(kind, A0.pos.clone(), hitP, T);
    if (kind === '地' || kind === '闇' || kind === '光') await wait(.14 * T);
    every(.18 * T, () => { for (let i = 0; i < Math.round(5 * pScale); i++) emit(m.position.clone(), V3(R(-.4, .4), R(-.2, .4), R(-.4, .4)).addScaledVector(dir, -2), COL.fire, R(.08, .13), R(.25, .45), 0, 2); });
    await moveTo(m, { pos: tgt ? tp.clone().add(V3(0, .28, 0)).addScaledVector(dir, -.2) : tp, quat: Q(0, yaw, 0).multiply(Q(-1.45, 0, 0)) }, .17 * T, E.in);
    impact(tgt ? tp : tp.clone().setY(0), COL.fire, 1.35); flashDOM(.22); bloomPulse(1, .5);
    { const heavy = !opt.block && (!tgt || (opt.av || 0) >= 2200), kind = attrOf(o.i);
      if (!opt.block) { starBurst(hitP.clone().add(V3(0, .35, 0)), heavy ? 2.4 : 1.5, kind === '光' ? [1, 1, .9] : [1, .97, .9]); mangaHit(hitP, heavy, !!opt.lethal); }
      elemHit(kind, hitP, opt.block ? .7 : heavy ? 1.2 : 1); }
    S('impact'); if (opt.block) S('block', { delay: .03 }); else if (opt.def) S('chain_break', { vol: .7, rate: .8 });
    if (!tgt) shake(.09, .45);
    await wait(.18 * T);
    await moveTo(m, { pos: A0.pos, quat: A0.quat }, .35 * T, E.io, .3);
  }
  m.position.copy(A0.pos); m.quaternion.copy(A0.quat);
  m.userData.anim = false;
}
async function deckDrop(s) {
  const T = SPDT();
  if (!cur) return;
  const m = pileMesh(s, 'deck'); m.visible = true; m.scale.y = .24;
  const P = SIDE.deck[s].clone().setY(.12);
  if (skipping()) { m.position.copy(P); return; }
  m.position.copy(P).add(V3(s ? -.6 : .6, 5, s ? -1 : 1)); m.rotation.z = s ? 1.4 : -1.4;
  await tween(.62 * T + .1, k => { m.position.lerpVectors(P.clone().add(V3(s ? -.6 : .6, 5, s ? -1 : 1)), P, k); m.rotation.z = (s ? 1.4 : -1.4) * (1 - k); }, E.in);
  m.rotation.z = 0; impact(SIDE.deck[s].clone().setY(.02), COL.gold, .9); S('impact', { vol: .55 });
}
async function intro() {
  if (skipping()) return;
  camLock = true; fit();
  const p0 = homeP.clone().add(V3(0, 6, 4)); camera.position.copy(p0); camera.lookAt(homeT);
  await camTo(homeT, homeP, 1.2 * SPDT());
  controls.target.copy(homeT); camLock = false;
}
function reset() {
  for (const o of cards.values()) disposeMesh(o.m);
  cards.clear(); for (const u of [...labels.keys()]) dropLabel(u);
  for (const s of [0, 1]) { for (const m of ohand[s]) disposeMesh(m); ohand[s] = []; }
  if (act) { try { act.stop(); } catch (e) { } act = null; } chainEnd();
  cur = null; lastView = null; firstSync = true; selU = 0;
  for (const s of [0, 1]) for (const k of ['deck', 'gy', 'rm']) if (piles[s][k]) piles[s][k].visible = false;
  restoreBoard();
}

/* ---------- DOM 介面 ---------- */
let vigEl, flashEl, bannerEl;
function vignette(o) { if (vigEl) vigEl.style.opacity = o; }
function flashDOM(o) { if (!flashEl || skipping()) return; flashEl.style.transition = 'none'; flashEl.style.opacity = o; void flashEl.offsetWidth; flashEl.style.transition = 'opacity .4s ease-out'; flashEl.style.opacity = 0; }
function aceBanner(a, b) {
  if (!bannerEl) return;
  bannerEl.querySelector('b').textContent = a; bannerEl.querySelector('span').textContent = b || '';
  bannerEl.classList.remove('show'); void bannerEl.offsetWidth; bannerEl.classList.add('show');
}

/* ---------- 相機 ---------- */
let homeT = V3(), homeP = V3(), camLock = false;
const CAM_POLAR = .5, CAM_FOV = 34;   // 固定視角：離垂直約 29 度、垂直視角 34 度
function arenaRect() { const r = $('#arena').getBoundingClientRect(); return r.width > 40 && r.height > 40 ? r : { left: 0, top: 0, width: innerWidth, height: innerHeight }; }
/* 取景：整個畫面都是決鬥區，避開名牌、階段徽章、按鈕、卡片資訊欄和手牌，
   學 Master Duel 把盤面往左右攤滿，盡量放大牌卡 */
function hudObstacles() {
  const out = [];
  const add = (sel, pad = 6) => { const el = document.querySelector(sel); if (!el || el.hidden) return; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || getComputedStyle(el).display === 'none') return; out.push({ l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad }); };
  ['#plate0', '#plate1', '#phaseBtn', '#gear', '#rbtns', '#bEmote'].forEach(k => add(k));
  return out;
}
let fitKey = '';
function fit() {
  const W = innerWidth, H = innerHeight;
  const key = W + 'x' + H + ':' + hudObstacles().map(o => Math.round(o.l) + ',' + Math.round(o.t) + ',' + Math.round(o.r) + ',' + Math.round(o.b)).join(';') + ':' + (document.querySelector('#inspect') ? getComputedStyle(document.querySelector('#inspect')).display : '');
  if (key === fitKey && B._fit) { camera.aspect = W / H; camera.fov = B._fit.fov; camera.updateProjectionMatrix(); return; }
  fitKey = key;
  camera.aspect = W / H; camera.clearViewOffset();
  const ins = document.querySelector('#inspect'), ir = ins && getComputedStyle(ins).display !== 'none' ? ins.getBoundingClientRect() : null;
  const L = ir && ir.width > 20 ? ir.right + 8 : 6, Rt = W - 6, T = 4;
  const cs = getComputedStyle(document.documentElement), hhh = (parseFloat(cs.getPropertyValue('--hh')) || 150) * (parseFloat(cs.getPropertyValue('--hv')) || .66);
  const Bt = H - hhh - 4;   // 場上格位要在我方手牌上緣之上；牌組、額外牌組可以到畫面底
  let obs = fit._obs || hudObstacles();
  const pts = [], hw = CW / 2 + .05, hh = CH / 2 + .05;
  const cells = [];
  for (const z of [ROWZ.mz, ROWZ.sz, -ROWZ.mz, -ROWZ.sz]) for (const x of COLX) cells.push([x, z]);
  for (const p of EMZ) cells.push([p.x, p.z]);
  for (const k of ['gy', 'rm']) for (const s of [0, 1]) cells.push([SIDE[k][s].x, SIDE[k][s].z + (s === 0 ? .3 : -.3)]);
  cells.push([SIDE.deck[1].x, SIDE.deck[1].z]);
  for (const [x, z] of cells) pts.push([x - hw, z - hh, 0], [x + hw, z - hh, 0], [x + hw, z + hh, 0], [x - hw, z + hh, 0]);
  // 我方牌組、額外牌組（畫面左右下角）：可以低過手牌上緣，但要在畫面內、不被名牌擋住
  for (const k of ['deck']) { const p = SIDE[k][0]; pts.push([p.x - hw, p.z - hh, 1], [p.x + hw, p.z - hh, 1], [p.x + hw, p.z + .1, 1], [p.x - hw, p.z + .1, 1]); }
  // 對手手牌那條：中心線不能超出畫面上緣太多（跟原版一樣可以被切掉一點）
  pts.push([-HAND_X, -HAND_Z, 2], [HAND_X, -HAND_Z, 2], [0, -HAND_Z, 2]);
  const pr = V3();
  const okAt = () => {
    for (const [x, z, kind] of pts) {
      pr.set(x, 0, z).project(camera);
      const px = (pr.x + 1) / 2 * W, py = (1 - pr.y) / 2 * H;
      if (kind === 2) { if (py < -6 || px < L || px > Rt) return false; continue; }
      if (px < L || px > Rt || py < T || py > (kind === 1 ? H - 2 : Bt)) return false;
      for (const o of obs) if (px > o.l && px < o.r && py > o.t && py < o.b) return false;
    }
    return true;
  };
  const place = (fov, polar, tx, tz, d) => { const t = V3(tx, 0, tz); camera.position.copy(t).add(V3(0, Math.cos(polar) * d, Math.sin(polar) * d)); camera.lookAt(t); camera.updateMatrixWorld(); };
  const cardPx = (x, z) => { const a = V3(x, 0, z - CH / 2).project(camera), b = V3(x, 0, z + CH / 2).project(camera); return Math.abs(a.y - b.y) / 2 * H; };
  let best = null;
  // 視角固定（俯角與視角不變，跟 Master Duel 一樣），只找距離與中心位置
  for (const fov of [CAM_FOV]) {
    camera.fov = fov; camera.updateProjectionMatrix();
    for (const polar of [CAM_POLAR]) {
      for (let tx = 0; tx <= 0; tx += 1) {   // 盤面中央的齒輪圓心固定在畫面正中間
        for (let tz = -.6; tz <= 1.01; tz += .2) {
          let lo = 2, hi = 60;
          place(fov, polar, tx, tz, hi); if (!okAt()) continue;
          for (let k = 0; k < 13; k++) { const m = (lo + hi) / 2; place(fov, polar, tx, tz, m); if (okAt()) hi = m; else lo = m; }
          place(fov, polar, tx, tz, hi);
          // 分數：對手後排的牌有多大（最難看清楚的位置）為主，加上我方前排；太平的俯角稍微扣分，保留立體感
          const far = cardPx(0, -ROWZ.sz), near = cardPx(0, ROWZ.mz);
          const score = far * 1.6 + near - Math.abs(tx) * 6;
          if (!best || score > best.score) best = { score, d: hi, tx, tz, polar, fov };
        }
      }
    }
  }
  if (!best && !fit._relax) {
    for (const lv of [1, 2]) {
      fit._relax = lv; fitKey = ''; const keep = obs;
      fit._obs = lv === 1 ? keep.filter((o, i) => i < 2) : [];
      const r = fit(); fit._relax = 0; fit._obs = null;
      if (B._fit && B._fit.ok) return r;
    }
  }
  if (!best) best = { d: 14, tx: 0, tz: .3, polar: CAM_POLAR, fov: CAM_FOV };
  best.ok = !!best.score || best.score === 0;
  camera.fov = best.fov; camera.updateProjectionMatrix();
  homeT = V3(best.tx, 0, best.tz); homeP = homeT.clone().add(V3(0, Math.cos(best.polar) * best.d, Math.sin(best.polar) * best.d));
  controls.minDistance = best.d * .5; controls.maxDistance = best.d * 1.3;
  B._fit = best;
}
async function camTo(t, p, d) { const t0 = controls.target.clone(), p0 = camera.position.clone(); await tween(d, k => { controls.target.lerpVectors(t0, t, k); camera.position.lerpVectors(p0, p, k); camera.lookAt(controls.target); }, E.io); }
function resetView() { fit(); camera.position.copy(homeP); controls.target.copy(homeT); camera.lookAt(homeT); controls.update(); }
B.resetView = async () => { camLock = true; fit(); await camTo(homeT, homeP, .5); controls.target.copy(homeT); camLock = false; };

/* ---------- DOM 對照：點擊轉送與位置 ---------- */
function screenRectOf(obj, w = CW, h = CH) {
  if (!obj || !obj.parent) return null;
  obj.updateMatrixWorld();
  const cs = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => V3(x, y, 0).applyMatrix4(obj.matrixWorld).project(camera));
  const xs = cs.map(v => (v.x + 1) / 2 * innerWidth), ys = cs.map(v => (1 - v.y) / 2 * innerHeight);
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t, x: l, y: t, toJSON() { return this; } };
}
const zoneProbe = new THREE.Object3D();
function zoneRect(s, zt, i) {
  const p = zonePos(s, zt, i); zoneProbe.position.copy(p); zoneProbe.quaternion.copy(qFlat); if (!zoneProbe.parent) scene.add(zoneProbe);
  return screenRectOf(zoneProbe, CW * 1.1, CH * 1.05);
}
function pileRect(s, kind) { zoneProbe.position.copy(SIDE[kind][s]).setY(.05); zoneProbe.quaternion.copy(qFlat); if (!zoneProbe.parent) scene.add(zoneProbe); return screenRectOf(zoneProbe, CW, CH); }
function patch(el, fn) { if (el) el.getBoundingClientRect = () => fn() || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }; }
function patchDOM() {
  if (!B.ready) return;
  for (let s = 0; s < 2; s++) {
    for (const zt of ['mz', 'sz']) {
      document.querySelectorAll('#' + (zt === 'mz' ? 'm' : 's') + s + ' .zone').forEach(z => {
        const i = +z.dataset.zi; patch(z, () => zoneRect(s, zt, i));
        const c = z.querySelector('[data-u]'); if (c) { const u = +c.dataset.u; patch(c, () => { const o = cards.get(u); return o ? screenRectOf(o.m) : zoneRect(s, zt, i); }); }
      });
    }
    document.querySelectorAll('#p' + s + ' .pile').forEach(pl => {
      const kind = pl.classList.contains('deck') ? 'deck' : pl.classList.contains('gy') ? 'gy' : 'rm';
      patch(pl, () => pileRect(s, kind));
    });
  }
  document.querySelectorAll('#h0 .card').forEach((c, k) => {
    const u = +c.dataset.u;
    patch(c, () => { const o = u ? cards.get(u) : null; const m = o ? o.m : ohand[0][k]; return m ? screenRectOf(m) : null; });
  });
  document.querySelectorAll('#h1 .card').forEach((c, k) => patch(c, () => ohand[1][k] ? screenRectOf(ohand[1][k]) : null));
}
function domFor(hit) {
  const u = hit.userData.u;
  if (u) return document.querySelector('#plane [data-u="' + u + '"]') || document.querySelector('#h0 [data-u="' + u + '"]');
  if (hit.userData.kind) {
    const v = G().V; if (!v) return null;
    const p = hit.userData.s === 0 ? v.me : 1 - v.me;
    return document.querySelector('[data-pile="' + hit.userData.kind + p + '"]');
  }
  return null;
}
/* 高亮：讀 app.js 畫好的 DOM class（可行動、可攻擊、可選擇…） */
const HL = [['picked', [.5, 1, .6], .55], ['pick', [.35, .9, 1], .45], ['can-atk', [1, .35, .15], .5], ['tgt', [1, .2, .2], .5], ['can', [1, .78, .3], .4], ['sel', [1, .95, .7], .35]];
let zoneGlows = [];
function highlight() {
  if (!B.ready) return;
  const hl = new Map();
  document.querySelectorAll('#plane .zone [data-u]').forEach(e => {
    const z = e.parentElement, u = +e.dataset.u;
    for (const [k, col, a] of HL) if (z.classList.contains(k) || e.classList.contains(k)) { hl.set(u, [col, a]); break; }
  });
  document.querySelectorAll('#h0 .card[data-u]').forEach(e => {
    const u = +e.dataset.u;
    if (e.classList.contains('sel')) hl.set(u, HL[5].slice(1)); else if (e.classList.contains('can')) hl.set(u, HL[4].slice(1));
  });
  const ns = document.querySelector('#h0 .card.sel'); const nu = ns ? +ns.dataset.u : 0;
  if (nu !== selU) { selU = nu; layoutHand(); }
  for (const [u, o] of cards) { const h = hl.get(u), gl = o.m.userData.glow; gl.visible = !!h; if (h) { gl.material.color.setRGB(...h[0]); gl.userData.a = h[1]; } }
  // 可放置的空格（手動選位置）
  for (const z of zoneGlows) scene.remove(z); zoneGlows = [];
  document.querySelectorAll('.zone.zpick').forEach(z => {
    const s = +z.dataset.s, zt = z.classList.contains('mz') ? 'mz' : 'sz', i = +z.dataset.zi;
    const m = new THREE.Mesh(glowGeo, glowMat.clone()); if (zoneFrameTex) { m.material.map = zoneFrameTex; m.scale.set(1.02, .95, 1); } m.material.color.setRGB(.4, 1, .7); m.userData.a = .6; m.position.copy(zonePos(s, zt, i)).setY(.01); m.quaternion.copy(qFlat); m.userData.zone = { s, zt, i }; scene.add(m); zoneGlows.push(m);
  });
  const gyCan = document.querySelector('#p0 .pile.gy.can'); const gp = piles[0].gy; if (gp) gp.userData.can = !!gyCan;
}
function pick(ev) {
  const r = new THREE.Raycaster(), p = new THREE.Vector2(ev.clientX / innerWidth * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  r.setFromCamera(p, camera);
  const objs = [...handRoot.children, ...[...cards.values()].map(o => o.m).filter(m => m.parent === scene && m.visible), ...ohand[1], ...zoneGlows];
  for (const s of [0, 1]) for (const k of ['deck', 'gy', 'rm']) if (piles[s][k] && piles[s][k].visible) objs.push(piles[s][k]);
  const hits = r.intersectObjects(objs, false);
  return hits.length ? hits[0].object : null;
}
function onTap(ev) {
  const hit = pick(ev);
  if (hit && hit.userData.zone) { const z = hit.userData.zone; const el = document.querySelector('#' + (z.zt === 'mz' ? 'm' : 's') + z.s + ' .zone[data-zi="' + z.i + '"]'); if (el) el.click(); return; }
  const el = hit ? domFor(hit) : null;
  if (el) el.click(); else { const st = $('#stage'); if (st) st.click(); }
}
let hoverEl = null;
function onHover(ev) {
  if (document.body.classList.contains('narrow')) return;
  const hit = pick(ev); const el = hit ? domFor(hit) : null;
  if (el && el !== hoverEl) el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  hoverEl = el; canvas.style.cursor = el ? 'pointer' : '';
}

/* ---------- 迴圈 ---------- */
let last = performance.now(), T0 = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(1, Math.max(0, (now - last) / 1000)), dt = Math.min(.05, real); last = now; T0 += dt;
  const on = document.body.classList.contains('b3d') && $('#game').classList.contains('on');
  if (!on || document.hidden) return;
  // 動畫用實際經過時間，裝置變慢時也跟 app.js 的節奏對得上
  // 命中頓幀：衝擊幀期間整個畫面停住一瞬間
  let fz = tScale; if (freezeT > 0) { freezeT -= real * tScale; fz = 0; }
  if (rtq.length) { const rr = real * tScale; for (const q of rtq.slice()) { q.t -= rr; if (q.t <= 0) { rtq.splice(rtq.indexOf(q), 1); try { q.fn(); } catch (e) { } } } }
  runTweens(real * fz); updateParticles(dt * fz); updateDebris(dt * fz); updateHand(dt); updateOppHand(dt, T0);
  holoMat.uniforms.t.value = T0; if (lavaMat) { lavaMat.uniforms.t.value = T0; embers(dt); } updateGears(dt);
  const pulse = .65 + .35 * Math.sin(T0 * 6);
  for (const o of cards.values()) { const gl = o.m.userData.glow; if (gl.visible) gl.material.opacity = (gl.userData.a || .4) * pulse; }
  for (const z of zoneGlows) z.material.opacity = (z.userData.a || .5) * pulse;
  if (piles[0].gy) piles[0].gy.material[2].emissiveIntensity = piles[0].gy.userData.can ? .3 * pulse : 0;
  if (!camLock) controls.update();
  handRoot.position.copy(camera.position); handRoot.quaternion.copy(camera.quaternion);
  let sx = 0, sy = 0; if (shakeT > 0) { shakeT -= dt; const a = shakeA * Math.max(0, shakeT / shakeD); sx = R(-a, a); sy = R(-a, a); }
  camera.position.x += sx; camera.position.y += sy;
  composer.render();
  camera.position.x -= sx; camera.position.y -= sy;
}

/* ---------- 場景：齒輪城鎮（Codex 以 Blender 建模，見 THEME3D_STANDARD.md） ---------- */
const gltf = new GLTFLoader();
const spinners = [], steamPts = [];
let trayBase = 0; const trayObjs = [[], []];
let pieces = [], pits = [], zoneMesh = null, crackMats = [], cracks = [], topDmgTex = null, collapsed = [false, false];
function loadGLB(url) { return new Promise((ok, ng) => gltf.load(url, g => ok(g.scene), undefined, ng)); }
/* 把不會動的網格依材質合併，1400 多個節點合成十來個，手機才跑得動 */
function mergeStatic(root, keep) {
  root.updateMatrixWorld(true);
  const groups = new Map(), drop = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    for (let p = o; p; p = p.parent) if (keep(p)) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const key = o.material.uuid + '|' + Object.keys(g.attributes).sort().join(',') + '|' + (g.index ? 1 : 0);
    if (!groups.has(key)) groups.set(key, { mat: o.material, list: [] });
    groups.get(key).list.push(g); drop.push(o);
  });
  for (const o of drop) o.parent && o.parent.remove(o);
  const out = new THREE.Group();
  for (const { mat, list } of groups.values()) {
    const g = mergeGeometries(list, false); if (!g) continue;
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; out.add(m);
  }
  return out;
}
function collectSpin(root) {
  root.traverse(o => { if (/^spin_/.test(o.name) && o.userData && o.userData.spin != null) spinners.push({ o, w: +o.userData.spin }); });
}
/* 齒輪城鎮的遊戲內素材：特效貼圖換成齒輪法陣，牌堆與場地放上黃銅底座 */
async function gearsKit(ids) {
  const T = u => { const t = texURL(u); return t; };
  if (ids[0] === 'gears') {
    runeTex = T('gg_fx_summon.webp'); spellTex = T('gg_fx_spell.webp'); trapTex = T('gg_fx_trap.webp');
    ringTex = T('gg_fx_ring.webp'); pillarTex = T('gg_fx_pillar.webp'); zoneFrameTex = T('gg_fx_zone.webp'); chainTex = T('gg_chain_badge.webp');
  }
  try {
    const [trays, field] = await Promise.all([loadGLB('g3d_gears_trays.glb'), loadGLB('g3d_gears_field.glb')]);
    const src = {}; trays.traverse(o => { if (/^tray_/.test(o.name)) src[o.name] = o; }); field.traverse(o => { if (/^tray_/.test(o.name)) src[o.name] = o; });
    const put = { deck: 'tray_deck', gy: 'tray_gy', rm: 'tray_rm' };
    for (const s of [0, 1]) {
      if ((sideTheme[s] || ids[s]) !== 'gears') continue;
      for (const k in put) {
        const o = src[put[k]]; if (!o) continue;
        const c = o.clone(true); c.position.copy(SIDE[k][s]).setY(.11); c.rotation.set(0, s === 1 ? PI : 0, 0);
        c.traverse(x => { if (x.isMesh) { x.receiveShadow = true; x.castShadow = false; } }); scene.add(c);
        c.userData.home = { p: c.position.clone(), q: c.quaternion.clone() }; trayObjs[s].push(c);
      }
    }
    trayBase = .05;
    for (const s of [0, 1]) for (const k of ['deck', 'gy', 'rm']) { const m = piles[s][k]; if (m) m.position.y = trayBase + m.scale.y / 2; }
  } catch (e) { console.warn('牌堆底座載入失敗', e); }
}
/* 3D 主題包：每套主題一組檔案（命名規則見 THEME3D_STANDARD.md）。
   上下半場可以各用不同主題：我方半場用自己的主題、對手半場用對手的主題（連線時由對方告知，現在先預設相同）。
   兩邊主題不同時，同一套場景模型只保留屬於自己那一半（依物件中心的 z 正負切開）。 */
const PACKS = {
  gears: { arena: 'g3d_gears_arena.glb', pieces: 'g3d_gears_pieces.glb', pit: 'g3d_gears_pit.glb', sky: 'g3d_gears_sky.jpg', dmg: 'g3d_gears_top_dmg.jpg', crack: k => 'g3d_gears_crack_0' + k + '.webp',
    light: { key: { direction: [.444, -.778, -.444], color: '#FFE1B8', intensity: 2.25 }, ambient: { color: '#DEC2AA', intensity: .72 }, fog: { color: '#744429', near: 18, far: 47 } } }
};
const sideTheme = [null, null];
const crackBy = [[], []], dmgBy = [null, null];
function sideThemes() {
  const own = THEME3D;
  let opp = own; try { const q = new URLSearchParams(location.search).get('t3dopp'); if (q && THEMES3D[q]) opp = q; } catch (e) { }
  if (B.oppTheme && THEMES3D[B.oppTheme]) opp = B.oppTheme;
  return [own, opp];
}
async function loadPack(id) {
  const P = PACKS[id];
  const [arena, board, under] = await Promise.all([loadGLB(P.arena), loadGLB(P.pieces), loadGLB(P.pit)]);
  return { id, P, arena, board, under };
}
/* 只留下某一半場的物件（z ≥ 0 是我方，z < 0 是對手） */
function keepHalf(root, side) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), c = V3(), drop = [];
  const mine = z => side === 0 ? z >= 0 : z < 0;
  root.traverse(o => {
    if (o === root) return;
    if (/^(spin_|lamp_|steam_)/.test(o.name)) { o.getWorldPosition(c); if (!mine(c.z)) drop.push(o); return; }
    if (o.isMesh) { box.setFromObject(o); box.getCenter(c); if (!mine(c.z)) drop.push(o); }
  });
  for (const o of drop) o.parent && o.parent.remove(o);
}
function addPackHalf(pk, side, split) {
  const { arena, board, under, P } = pk;
  if (split) { keepHalf(arena, side); keepHalf(under, side); }
  collectSpin(arena);
  arena.traverse(o => { if (/^lamp_/.test(o.name)) { const c = new THREE.Color((o.userData && o.userData.color) || '#FFB656'); const l = new THREE.PointLight(c, 1.2 * ((o.userData && o.userData.power) || .8), 6, 2); o.getWorldPosition(l.position); l.position.y += .15; scene.add(l); } if (/^steam_/.test(o.name)) steamPts.push(o.getWorldPosition(V3())); });
  const still = mergeStatic(arena, o => /^spin_/.test(o.name));
  scene.add(arena, still);
  arena.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  // 決鬥盤碎片：p0_ 是我方半場、p1_ 是對手半場
  board.traverse(o => {
    if (!(o.isMesh && /^p[01]_/.test(o.name))) return;
    const sd = o.name[1] === '0' ? 0 : 1;
    if (split && sd !== side) { o.visible = false; return; }
    o.receiveShadow = true; o.userData.home = { p: o.position.clone(), q: o.quaternion.clone() }; o.userData.side = sd; pieces.push(o);
    if (o.material && o.material.map) o.material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  });
  scene.add(board);
  collectSpin(under); under.visible = false; scene.add(under); pits.push(under);
  const cm = []; for (let k = 1; k <= 6; k++) cm.push(new THREE.MeshBasicMaterial({ map: texURL(P.crack(k)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
  const dmg = texURL(P.dmg); dmg.flipY = false;
  for (const sd of split ? [side] : [0, 1]) { crackBy[sd] = cm; dmgBy[sd] = dmg; sideTheme[sd] = pk.id; }
}
async function buildGears() {
  const ids = sideThemes();
  if (!PACKS[ids[1]]) ids[1] = ids[0];
  const split = ids[0] !== ids[1] || /[?&]t3dsplit=1/.test(location.search);
  // 燈光、霧、天空用我方主題
  const L = PACKS[ids[0]].light;
  sun.color.set(L.key.color); sun.intensity = L.key.intensity * .58; bloom.threshold = 1.05; bloom.strength = bloomBase = .26; sun.position.set(-L.key.direction[0] * 12, -L.key.direction[1] * 12, -L.key.direction[2] * 12);
  hemi.color.set(L.ambient.color); hemi.groundColor.set(0x1a0c06); hemi.intensity = L.ambient.intensity * .62; scene.environmentIntensity = .3;
  scene.fog = new THREE.Fog(L.fog.color, L.fog.near, L.fog.far);
  const sky = texURL(PACKS[ids[0]].sky); sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky; scene.backgroundRotation.set(0, PI / 2, 0);
  try {
    if (split) { const [a, b] = await Promise.all([loadPack(ids[0]), loadPack(ids[1])]); addPackHalf(a, 0, true); addPackHalf(b, 1, true); }
    else addPackHalf(await loadPack(ids[0]), 0, false);
  } catch (e) { console.warn('3D 主題模型載入失敗，改用熔岩黑曜', e); buildArena(); return; }
  crackMats = crackBy[0]; topDmgTex = dmgBy[0];
  if (ids.includes('gears')) gearsKit(ids);
  const zones = new THREE.Mesh(new THREE.PlaneGeometry(BW, BD), new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .32 }));
  zones.rotation.x = -PI / 2; zones.position.y = .004; scene.add(zones); zoneMesh = zones;
  renderer.toneMappingExposure = .8;
  // 自發光的燈絲、熔爐太亮會整片泛白，壓低一點
  const seen = new Set();
  scene.traverse(o => { if (o.isMesh && o.material && !seen.has(o.material) && o.material.emissiveIntensity > 1) { seen.add(o.material); o.material.emissiveIntensity *= .55; } });
  if (B.ready) resize();
}
function updateGears(dt) {
  for (const sp of spinners) if (sp.o.parent && (sp.o.parent.visible !== false)) sp.o.rotateY(sp.w * dt);
  if (steamPts.length && !RMQ.matches) {
    steamT += dt * (quality === 'high' ? 3 : 1.2);
    while (steamT > 1) { steamT -= 1; const p = steamPts[Math.floor(Math.random() * steamPts.length)]; emit(p.clone().add(V3(R(-.08, .08), 0, R(-.08, .08))), V3(R(-.12, .12), R(.6, 1.1), R(-.12, .12)), [.55, .5, .46], R(.16, .28), R(1.6, 2.6), -.04, .5); }
  }
}
let steamT = 0;
/* 被攻擊後的裂痕：疊在受傷那一方的半場，一局最多 12 道 */
function crack(side, n) {
  if (!B.ready) return;
  const mats = (crackBy[side] && crackBy[side].length) ? crackBy[side] : crackMats.length ? crackMats : null;
  const mat = mats ? mats[Math.floor(Math.random() * mats.length)] : new THREE.MeshBasicMaterial({ map: texURL('ui_crack_0' + (1 + Math.floor(Math.random() * 6)) + '.webp'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const sz = Math.min(3.2, 1.3 + n / 1500);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), mat);
  const sg = side === 0 ? 1 : -1;
  m.rotation.set(-PI / 2, 0, R(0, PI * 2)); m.scale.x = Math.random() < .5 ? -1 : 1;
  m.position.set(R(-3.4, 3.4), .006, sg * R(.5, 2.9)); m.renderOrder = 1; m.userData.side = side;
  scene.add(m); cracks.push(m);
  while (cracks.length > 12) { const o = cracks.shift(); scene.remove(o); o.geometry.dispose(); }
  if (skipping()) return;
  const p = m.position.clone();
  m.scale.multiplyScalar(.2); tween(.28, k => { const s2 = .2 + .8 * E.out(k); m.scale.set((m.scale.x < 0 ? -1 : 1) * s2, s2, 1); }, E.lin);
  burst(p.clone().setY(.1), { n: 40, col: COL.fire, spd: 2.6, up: 1, size: .07, grav: 2.5, life: .7 }); shake(.04 + Math.min(.06, n / 50000), .3);
}
/* 最後一擊：輸家那半邊的盤面碎塊塌下去，露出底下轉動的齒輪 */
async function collapse(side) {
  if (!B.ready || collapsed[side]) return;
  collapsed[side] = true;
  const mine = pieces.filter(m => m.userData.side === side);
  for (const p of pits) p.visible = true;
  const dt2 = dmgBy[side] || topDmgTex;
  if (dt2) for (const m of mine) { if (m.material && m.material.map && !m.userData.origMat) { const mm = m.material.clone(); mm.map = dt2; m.userData.origMat = m.material; m.material = mm; } }
  const sg = side === 0 ? 1 : -1;
  shake(.16, 1.1); flashDOM(.35);
  burst(V3(0, .3, sg * 1.6), { n: 140, col: COL.fire, spd: 4.5, up: 1.5, size: .1, grav: 3, life: 1.1 });
  for (const c of cards.values()) if (c.s === side && c.m.parent === scene) fallAway(c.m, R(.1, .5), true);
  for (const c of cracks) if (c.userData.side === side) fallAway(c, R(0, .3), true);
  for (const t of trayObjs[side]) fallAway(t, R(.05, .35), true);
  if (zoneMesh) zoneMesh.visible = false;
  for (const k of ['deck', 'gy', 'rm']) { if (piles[side][k]) fallAway(piles[side][k], R(.1, .4), true); if (piles[side][k + 'L']) piles[side][k + 'L'].visible = false; }
  const T = skipping() ? 0 : 1;
  const tasks = mine.map(m => {
    const d = Math.abs(m.userData.home.p.z) < 1.2 ? R(.25, .55) : R(0, .3);
    return fallAway(m, d * T, false);
  });
  await Promise.race([Promise.all(tasks), new Promise(r => setTimeout(r, 2600))]);
}
function fallAway(m, delay, isCard) {
  const p0 = m.position.clone(), q0 = m.quaternion.clone();
  const ax = V3(R(-1, 1), R(-.3, .3), R(-1, 1)).normalize(), spin = R(1.5, 4.5) * (isCard ? 1.5 : 1);
  const vy = R(.6, 1.6), vx = R(-.6, .6), vz = R(-.6, .6), dur = R(1.3, 1.9);
  if (isCard) m.userData.anim = true;
  if (skipping() || RMQ.matches) { m.visible = false; return Promise.resolve(); }
  return new Promise(res => {
    let t = -delay;
    tickers.push(dt => {
      t += dt; if (t < 0) { m.position.y = p0.y + Math.sin(-t * 60) * .006; return true; }
      const k = Math.min(1, t / dur);
      m.position.set(p0.x + vx * t, p0.y + vy * t - 4.6 * t * t, p0.z + vz * t);
      m.quaternion.copy(q0).premultiply(new THREE.Quaternion().setFromAxisAngle(ax, spin * t));
      if (k >= 1) { m.visible = false; res(); return false; }
      return true;
    });
  });
}
function restoreBoard() {
  for (const s of [0, 1]) for (const t of trayObjs[s]) { t.position.copy(t.userData.home.p); t.quaternion.copy(t.userData.home.q); t.visible = true; }
  for (const m of pieces) { const h = m.userData.home; m.position.copy(h.p); m.quaternion.copy(h.q); m.visible = true; if (m.userData.origMat) { m.material.dispose(); m.material = m.userData.origMat; delete m.userData.origMat; } }
  for (const p of pits) p.visible = false; collapsed = [false, false]; if (zoneMesh) zoneMesh.visible = true;
  for (const s of [0, 1]) for (const k of ['deck', 'gy', 'rm']) { const m = piles[s][k]; if (!m) continue; m.position.copy(SIDE[k][s]); m.rotation.set(0, s === 1 ? PI : 0, 0); m.userData.anim = false; if (piles[s][k + 'L']) piles[s][k + 'L'].visible = true; }
  for (const c of cracks) { scene.remove(c); c.geometry.dispose(); } cracks = [];
}
/* ---------- 場景：熔岩黑曜 ---------- */
let lavaMat;
function buildArena() {
  const boardTex = texURL('b3d_board.jpg');
  // 階梯基座：黑曜石盤面 → 古金邊 → 鍛鐵 → 玄武岩台座
  const steps = [[BW + .14, BD + .14, .22, 0x120c12, .55, .3, 0], [BW + .34, BD + .34, .08, 0xb0782c, .9, .28, .22], [BW + .6, BD + .6, .3, 0x1a1214, .7, .35, .3], [BW + 1.6, BD + 1.6, 1.6, 0x0d0a0d, .2, .85, .38]];
  for (const [w, d, h, col, met, rough, y] of steps) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: col, metalness: met, roughness: rough }));
    m.position.y = -y - h / 2; m.receiveShadow = true; m.castShadow = false; scene.add(m);
  }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(BW, BD), new THREE.MeshStandardMaterial({ map: boardTex, emissiveMap: boardTex, emissive: 0xffffff, emissiveIntensity: .35, roughness: .32, metalness: .35 }));
  board.rotation.x = -PI / 2; board.position.y = .001; board.receiveShadow = true; scene.add(board);
  const zones = new THREE.Mesh(new THREE.PlaneGeometry(BW, BD), new THREE.MeshBasicMaterial({ map: zoneTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .55 }));
  zones.rotation.x = -PI / 2; zones.position.y = .004; scene.add(zones);
  // 熔岩海：會流動的發光岩漿，遠處淡進天空的地平線顏色
  lavaMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, oct: { value: 5 } },
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform float t;uniform int oct;varying vec3 vW;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
      float fbm(vec2 p){float v=0.,a=.5;for(int k=0;k<6;k++){if(k>=oct)break;v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
      void main(){vec2 p=vW.xz*.32;float d=length(vW.xz);
        vec2 q=vec2(fbm(p+vec2(0.,t*.05)),fbm(p+vec2(5.2,1.3)-t*.04));
        float f=fbm(p+2.2*q+vec2(t*.03,-t*.02));
        float crust=smoothstep(.36,.56,f);
        vec3 hot=mix(vec3(2.2,.75,.12),vec3(1.1,.16,.02),smoothstep(.2,.45,f));
        vec3 c=mix(hot,vec3(.035,.02,.025),crust);
        c+=vec3(1.4,.35,.05)*pow(1.-abs(crust-.5)*2.,6.)*.5;
        float far=smoothstep(18.,90.,d);
        c=mix(c,vec3(.55,.12,.04),far*.85);
        gl_FragColor=vec4(c,1.);}`
  });
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), lavaMat);
  lava.rotation.x = -PI / 2; lava.position.y = -1.35; scene.add(lava);
  // 玄武岩柱群：圍在決鬥盤四周，對手那一側較密
  const geo = new THREE.CylinderGeometry(1, 1.08, 1, 6, 1); geo.translate(0, .5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1318, roughness: .78, metalness: .15, flatShading: true });
  const N = 240, inst = new THREE.InstancedMesh(geo, mat, N), M = new THREE.Matrix4(), rng = mulberry(9);
  let k = 0;
  while (k < N) {
    const a = rng() * PI * 2, d = 5.6 + Math.pow(rng(), 1.4) * 22, x = Math.cos(a) * d * 1.25, z = Math.sin(a) * d;
    if (Math.abs(x) < BW / 2 + 1.1 && Math.abs(z) < BD / 2 + 1.1) continue;
    if (z > 7 && Math.abs(x) < 6 && rng() < .7) continue;   // 我方鏡頭前少放，免得擋住
    const r = .16 + rng() * .34, top = -1.25 + rng() * rng() * (.9 + Math.min(1.6, (d - 6) * .1)) + (z < -2 ? .4 : 0);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - .5) * .12, rng() * PI, (rng() - .5) * .12));
    M.compose(V3(x, -1.6, z), q, V3(r, top + 1.6, r)); inst.setMatrixAt(k++, M);
  }
  inst.receiveShadow = true; scene.add(inst);
  // 遠景：Blender 算的 360 度全景
  const sky = texURL('b3d_sky.jpg'); sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky; scene.backgroundRotation.set(0, SKYROT, 0); scene.backgroundIntensity = 1;
  scene.fog = null;
  // 熔岩照上來的暖光
  const lavaLight = new THREE.HemisphereLight(0x553044, 0xff5a18, .55); scene.add(lavaLight);
}
const SKYROT = -PI / 2;
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let emberT = 0;
function embers(dt) {
  emberT += dt * (quality === 'high' ? 10 : 4);
  while (emberT > 1) {
    emberT -= 1;
    const a = Math.random() * PI * 2, d = 5 + Math.random() * 10;
    emit(V3(Math.cos(a) * d, -1.2, Math.sin(a) * d), V3(R(-.15, .15), R(.5, 1.3), R(-.15, .15)), Math.random() < .3 ? COL.gold : COL.fire, R(.04, .08), R(2.5, 4.5), -.05, .3);
  }
}
/* ---------- 初始化 ---------- */
function resize() {
  if (!renderer) return;
  const W = innerWidth, H = innerHeight;
  if (Math.abs(renderer.getPixelRatio() - prFor()) > .01) renderer.setPixelRatio(prFor());
  renderer.setSize(W, H); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H);
  fit();
  if (!camLock) { camera.position.copy(homeP); controls.target.copy(homeT); camera.lookAt(controls.target); }
  pMat.uniforms.pr.value = renderer.getPixelRatio() * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  layoutHand(); layoutOppHand();
  try { dispatchEvent(new Event('b3dfit')); } catch (e) { }
}
// 解析度：高品質照手機的實際像素密度算（iPhone 是 3 倍），但整張畫面最多約 300 萬像素，避免太燙太卡
function prFor() {
  const dpr = window.devicePixelRatio || 1;
  if (quality !== 'high') return Math.min(dpr, 1.5);
  return Math.min(dpr, Math.max(2, Math.sqrt(3.0e6 / Math.max(1, innerWidth * innerHeight))));
}
function setQuality(q) {
  quality = q === 'std' ? 'std' : 'high';
  const hi = quality === 'high';
  renderer.setPixelRatio(prFor());
  sun.castShadow = hi; bloom.enabled = hi; pScale = hi ? 1 : .55; if (lavaMat) lavaMat.uniforms.oct.value = hi ? 5 : 3;
  resize();
}
function init() {
  const game = $('#game'); if (!game) return;
  canvas = document.createElement('canvas'); canvas.id = 'b3d'; game.insertBefore(canvas, game.firstChild);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  loader = new THREE.TextureLoader();
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 320); scene.add(camera);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .45;
  hemi = new THREE.HemisphereLight(0xffe6c4, 0x2a0f1c, 1.05); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff0d8, 1.7); sun.position.set(3, 9, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 }); sun.shadow.bias = -.0006; scene.add(sun);
  warm = new THREE.PointLight(0xffa040, 0, 8, 1.6); scene.add(warm);
  hud = new THREE.Scene(); hud.environment = scene.environment; hud.environmentIntensity = .25;
  handRoot = new THREE.Group(); hud.add(new THREE.HemisphereLight(0xffe6c4, 0x2a0f1c, .75)); const hs = new THREE.DirectionalLight(0xfff0d8, .9); hs.position.set(2, 6, 8); hud.add(hs, handRoot);
  controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: false, enablePan: false, enableZoom: false, enableRotate: false });
  controls.enabled = false;   // 視角固定，玩家不能轉鏡頭；只有演出時由程式移動
  // 後製畫面用 4 倍多重取樣：透過 EffectComposer 渲染時，renderer 本身的 antialias 不會生效，卡片邊緣才會鋸齒、糊
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const hp = new RenderPass(hud, camera); hp.clear = false; hp.clearDepth = true; composer.addPass(hp);
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .32, .4, .93); composer.addPass(bloom);
  manga = mangaPass(); composer.addPass(manga);
  composer.addPass(new OutputPass());
  makeTextures(); initParticles(); try { fx3Load(); } catch (e) { }
  geoCard = new THREE.BoxGeometry(CW, CH, CT);
  edgeMat = new THREE.MeshStandardMaterial({ color: 0xd9b26a, metalness: .75, roughness: .32 });
  pageMat = new THREE.MeshStandardMaterial({ color: 0xe8d6b0, roughness: .9 });
  glowGeo = new THREE.PlaneGeometry(CW * 1.3, CH * 1.22);
  glowMat = new THREE.MeshBasicMaterial({ map: canvasTex(128, 160, (c, w, h) => { const r = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .62); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.55, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .5 });
  geoHolo = new THREE.PlaneGeometry(CW, CH);
  holoMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, o: { value: .4 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv;varying float vA;void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*vec3(0.,0.,1.));vA=dot(n,normalize(-mv.xyz));gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform float t,o;varying vec2 vUv;varying float vA;void main(){float b=vUv.x*1.3+vUv.y*.9+vA*2.2+t*.22;vec3 c=.5+.5*cos(6.2831*(b+vec3(0.,.33,.67)));float s=pow(.5+.5*sin((vUv.x+vUv.y)*8.-t*1.7),10.);float m=smoothstep(.08,.14,vUv.x)*smoothstep(.92,.86,vUv.x)*smoothstep(.27,.33,vUv.y)*smoothstep(.9,.85,vUv.y);gl_FragColor=vec4(c*(.08+.12*m+.7*s)*o,1.);}'
  });
  // 決鬥盤與場景：依 3D 場地主題建立（齒輪城鎮是 Codex 用 Blender 建的整套模型；熔岩黑曜是程式畫的）
  if (THEME3D === 'gears') buildGears(); else buildArena();
  // 疊在 3D 上的演出元素
  vigEl = document.createElement('div'); vigEl.id = 'b3dVig'; game.appendChild(vigEl);
  flashEl = document.createElement('div'); flashEl.id = 'b3dFlash'; game.appendChild(flashEl);
  bannerEl = document.createElement('div'); bannerEl.id = 'b3dBanner'; bannerEl.innerHTML = '<div><b></b><span></span></div>'; document.body.appendChild(bannerEl);
  // 點擊：拖曳是轉視角，輕點才算選卡
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', e => {
    if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y, dt = performance.now() - down.t; down = null;
    if (dx * dx + dy * dy > 64 || dt > 600) return;
    onTap(e);
  });
  canvas.addEventListener('click', e => e.stopPropagation());
  let hv = 0; canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || down) return; const t = performance.now(); if (t - hv < 60) return; hv = t; onHover(e); });
  let rzT = 0; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => requestAnimationFrame(resize), 120); });
  if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(resize)).observe($('#arena'));
  let fxq = 'high'; try { fxq = localStorage.getItem('fwduel-fxq') || 'high'; } catch (e) { }
  setQuality(fxq);
  resetView();
  B.ready = true;
  requestAnimationFrame(frame);
}

Object.assign(B, {
  sync, place, boom, declare, clash, deckDrop, intro, reset, setQuality, patch: patchDOM, highlight, actStart, actEnd, chainLink, chainRes, chainEnd,
  get busy() { return tweens.length > 0; },
  crack, collapse,
  theme: () => THEME3D, themes: THEMES3D,
  setTheme(t) { if (!THEMES3D[t] || t === THEME3D) return; try { localStorage.setItem('fwduel3d-theme', t); } catch (e) { } location.reload(); },
  /* 某一方半場中央在螢幕上的位置（給 DOM 的傷害數字用） */
  // 盤面座標 (x, z) 在固定鏡頭下的畫面位置（不受動畫中的鏡頭移動影響），給 HUD 排版用
  proj(x, z) { if (!camera) return null; const c = camera.clone(); c.position.copy(homeP); c.lookAt(homeT); c.updateMatrixWorld(); const v = V3(x, 0, z).project(c); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
  // 測試用：在對手場地中間播一次指定屬性的攻擊演出
  _slow(x) { tScale = x; },
  _scene() { return scene; },
  _fx(kind, heavy = true) { const to = V3(0, .05, -.62), from = V3(0, .05, .62); elemPre(kind, from, to, 1); after(() => { starBurst(to.clone().add(V3(0, .35, 0)), heavy ? 2.4 : 1.5, [1, .97, .9]); mangaHit(to, heavy, false); elemHit(kind, to, 1.2); }, 320); },
  sidePt(side) { if (!camera) return null; const v = V3(0, .3, side === 0 ? 1.6 : -1.6).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
  _cards() { return [...cards.values()].map(o => { const mp = o.m.userData.front.map, im = mp && mp.image; return { u: o.u, i: o.i, s: o.s, zt: o.zt, idx: o.idx, fu: o.fu, def: o.def, vis: o.m.visible, par: o.m.parent === scene ? 'scene' : o.m.parent ? 'hud' : 'none', img: im ? String(im.src || im.currentSrc || '').split('/').pop() + ':' + (im.naturalWidth || im.width || 0) : 'none' }; }); },
  _dbg() { return { hand: handRoot.children.map(m => ({ p: m.position.toArray().map(x => +x.toFixed(2)), s: +m.scale.x.toFixed(3), h: m.userData.home ? m.userData.home.pos.toArray().map(x => +x.toFixed(2)) : null, hs: m.userData.home ? +m.userData.home.s.toFixed(3) : null, a: !!m.userData.anim, v: m.visible })), band: handBand(), hv: handRoot.visible }; }
});
try { init(); document.body.classList.add('b3d'); dispatchEvent(new Event('b3dready')); } catch (e) { console.error('[3D] 初始化失敗，改用 2D 盤面', e); B.on = false; document.body.classList.remove('b3d'); }
