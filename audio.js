/* 封王決鬥 — 音效與配樂（原創合成音源，Web Audio 播放） */
(function () {
'use strict';
const SFX = ['click', 'draw', 'place', 'summon', 'summon_big', 'spell', 'trap', 'chain', 'chain_break', 'declare', 'dash', 'impact', 'block', 'destroy',
  'damage', 'heal', 'final', 'phase', 'battle', 'turn', 'turn_opp', 'start', 'negate', 'stat_up', 'stat_dn', 'absorb', 'victory', 'defeat'];
/* 各音效的相對音量 */
const VOL = { click: .35, draw: .5, place: .6, absorb: .35, stat_up: .5, stat_dn: .5, phase: .55, dash: .7, chain: .8, chain_break: .75, heal: .7, damage: .9, impact: 1, final: 1, start: .9, battle: .85, turn: .7, turn_opp: .7, victory: .85, defeat: .85 };
const LOOP = { duel: 58.1818, lobby: 45.7143, xmas: 58.1818 };
const V = '?v=1201snd';
let ctx = null, master, musicBus, sfxBus, comp;
let musicOn = true, sfxOn = true, musicVol = 1, sfxVol = 1;
try {
  musicOn = localStorage.getItem('fwduel-music') !== 'off';
  sfxOn = localStorage.getItem('fwduel-sfx') !== 'off';
  const mv = parseFloat(localStorage.getItem('fwduel-music-vol')); if (mv >= 0 && mv <= 1) musicVol = mv;
  const sv = parseFloat(localStorage.getItem('fwduel-sfx-vol')); if (sv >= 0 && sv <= 1) sfxVol = sv;
} catch (e) { }
const mGain = () => musicOn ? .42 * musicVol : 0;
const sGain = () => sfxOn ? .9 * sfxVol : 0;
const bufs = {}, loading = {};
let want = null, cur = null; // 想播的曲目、正在播的 {name, src, gain}
const last = {};

function setup() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .2;
  master = ctx.createGain(); master.gain.value = .9;
  musicBus = ctx.createGain(); musicBus.gain.value = mGain();
  sfxBus = ctx.createGain(); sfxBus.gain.value = sGain();
  musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
  SFX.forEach(n => load('sfx_' + n));
  return ctx;
}
function load(key) {
  if (bufs[key]) return Promise.resolve(bufs[key]);
  if (loading[key]) return loading[key];
  loading[key] = fetch(key + '.mp3' + V).then(r => r.arrayBuffer()).then(a => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no))).then(b => { bufs[key] = b; return b; }).catch(() => { delete loading[key]; return null; });
  return loading[key];
}
/* iOS／Chrome 必須在使用者操作時才能啟動聲音 */
function unlock() {
  if (!setup()) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => { });
  if (want && (!cur || cur.name !== want)) startMusic(want);
}
['pointerdown', 'keydown', 'touchend'].forEach(t => addEventListener(t, unlock, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => { }); else ctx.resume().catch(() => { }); });

function sfx(name, o) {
  if (!sfxOn || !ctx || ctx.state !== 'running') return;
  const b = bufs['sfx_' + name]; if (!b) return;
  const now = ctx.currentTime;
  if (last[name] && now - last[name] < .05) return; // 同一音效 50ms 內不重疊
  last[name] = now;
  const s = ctx.createBufferSource(); s.buffer = b;
  if (o && o.rate) s.playbackRate.value = o.rate;
  const g = ctx.createGain(); g.gain.value = (VOL[name] || .8) * (o && o.vol != null ? o.vol : 1);
  s.connect(g); g.connect(sfxBus); s.start(now + (o && o.delay || 0));
}
/* 解碼後的 MP3 開頭可能有編碼器補的靜音，找到真正的起點讓循環無縫 */
function loopStart(b) {
  const d = b.getChannelData(0), lim = Math.min(d.length, 4096);
  for (let i = 0; i < lim; i++) if (Math.abs(d[i]) > .002) return Math.max(0, i - 2) / b.sampleRate;
  return 0;
}
function startMusic(name) {
  if (!ctx || ctx.state === 'closed') return;
  const key = 'bgm_' + name;
  load(key).then(b => {
    if (!b || want !== name || (cur && cur.name === name)) return;
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
    const st = loopStart(b); s.loopStart = st; s.loopEnd = Math.min(b.duration, st + (LOOP[name] || b.duration - st));
    const g = ctx.createGain(); g.gain.value = 0; s.connect(g); g.connect(musicBus);
    const now = ctx.currentTime; s.start(now, st); g.gain.linearRampToValueAtTime(1, now + 1.4);
    if (cur) { const o = cur; o.gain.gain.cancelScheduledValues(now); o.gain.gain.setValueAtTime(o.gain.gain.value, now); o.gain.gain.linearRampToValueAtTime(0, now + 1.2); setTimeout(() => { try { o.src.stop(); } catch (e) { } }, 1400); }
    cur = { name, src: s, gain: g };
  });
}
function music(name) {
  want = name || null;
  if (!ctx) return;
  if (!want) { if (cur) { const o = cur, now = ctx.currentTime; o.gain.gain.cancelScheduledValues(now); o.gain.gain.setValueAtTime(o.gain.gain.value, now); o.gain.gain.linearRampToValueAtTime(0, now + 1.2); setTimeout(() => { try { o.src.stop(); } catch (e) { } }, 1400); cur = null; } return; }
  if (!cur || cur.name !== want) startMusic(want);
}
/* 致命一擊、結算時把配樂壓低 */
function duck(level, sec) {
  if (!ctx || !musicOn) return; const now = ctx.currentTime, g = musicBus.gain, base = mGain();
  g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(base * level, now + .15);
  if (sec) g.linearRampToValueAtTime(base, now + sec);
}
function setMusic(on) { musicOn = !!on; try { localStorage.setItem('fwduel-music', on ? 'on' : 'off'); } catch (e) { } if (ctx) { const now = ctx.currentTime; musicBus.gain.cancelScheduledValues(now); musicBus.gain.setTargetAtTime(mGain(), now, .15); } labels(); }
function setSfx(on) { sfxOn = !!on; try { localStorage.setItem('fwduel-sfx', on ? 'on' : 'off'); } catch (e) { } if (ctx) sfxBus.gain.setTargetAtTime(sGain(), ctx.currentTime, .05); labels(); }
function setMusicVol(v) { musicVol = Math.max(0, Math.min(1, +v || 0)); try { localStorage.setItem('fwduel-music-vol', musicVol.toFixed(2)); } catch (e) { } if (ctx) { const now = ctx.currentTime; musicBus.gain.cancelScheduledValues(now); musicBus.gain.setTargetAtTime(mGain(), now, .08); } labels(); }
function setSfxVol(v) { sfxVol = Math.max(0, Math.min(1, +v || 0)); try { localStorage.setItem('fwduel-sfx-vol', sfxVol.toFixed(2)); } catch (e) { } if (ctx) sfxBus.gain.setTargetAtTime(sGain(), ctx.currentTime, .05); labels(); }
function labels() {
  document.querySelectorAll('[data-snd="music"]').forEach(b => { b.classList.toggle('on', musicOn); b.textContent = (b.dataset.short ? '音樂 ' : '音樂：') + (musicOn ? '開' : '關'); });
  document.querySelectorAll('[data-snd="sfx"]').forEach(b => { b.classList.toggle('on', sfxOn); b.textContent = (b.dataset.short ? '音效 ' : '音效：') + (sfxOn ? '開' : '關'); });
  const mp = Math.round(musicVol * 100), sp = Math.round(sfxVol * 100);
  document.querySelectorAll('input[data-vol="music"]').forEach(r => { if (+r.value !== mp) r.value = String(mp); });
  document.querySelectorAll('input[data-vol="sfx"]').forEach(r => { if (+r.value !== sp) r.value = String(sp); });
  document.querySelectorAll('[data-vol-lbl="music"]').forEach(s => { s.textContent = mp + '%'; });
  document.querySelectorAll('[data-vol-lbl="sfx"]').forEach(s => { s.textContent = sp + '%'; });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-snd]');
  if (t) { if (t.dataset.snd === 'music') setMusic(!musicOn); else setSfx(!sfxOn); }
  if (e.target.closest('button,.btn')) sfx('click');
});
document.addEventListener('input', e => {
  const r = e.target.closest && e.target.closest('input[data-vol]');
  if (!r) return;
  const v = (+r.value || 0) / 100;
  if (r.dataset.vol === 'music') setMusicVol(v); else setSfxVol(v);
});
function makeVolBox() {
  const box = document.createElement('div'); box.className = 'volbox';
  box.innerHTML =
    '<label><span>音樂音量</span><input type="range" min="0" max="100" step="5" data-vol="music"><em data-vol-lbl="music"></em></label>' +
    '<label><span>音效音量</span><input type="range" min="0" max="100" step="5" data-vol="sfx"><em data-vol-lbl="sfx"></em></label>';
  return box;
}
function ui() {
  const main = document.getElementById('lobbySet') || document.getElementById('menuMain');
  if (main && !main.querySelector('.sndrow')) {
    const row = document.createElement('div'); row.className = 'sndrow';
    row.innerHTML = '<span>聲音</span><button type="button" data-snd="music" data-short="1"></button><button type="button" data-snd="sfx" data-short="1"></button>';
    const tr = main.querySelector('.themerow'); main.insertBefore(row, tr ? tr.nextSibling : null);
    row.after(makeVolBox());
  }
  const gm = document.getElementById('gearMenu');
  if (gm && !gm.querySelector('.volbox')) {
    const sfxBtn = gm.querySelector('[data-snd="sfx"]');
    if (sfxBtn) sfxBtn.after(makeVolBox()); else gm.appendChild(makeVolBox());
  }
  labels();
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ui) : ui();
window.FWSND = { dbg: () => ({ state: ctx && ctx.state, loaded: Object.keys(bufs).length, music: cur && cur.name, want }), sfx, music, duck, setMusic, setSfx, setMusicVol, setSfxVol, get musicOn() { return musicOn; }, get sfxOn() { return sfxOn; }, get musicVol() { return musicVol; }, get sfxVol() { return sfxVol; } };
})();
