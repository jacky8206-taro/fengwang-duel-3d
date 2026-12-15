/* 行動裝置：提示玩家把遊戲加入主畫面（素材存在手機裡、全螢幕、資料不會被 Safari 清掉） */
(function () {
  'use strict';
  const ua = navigator.userAgent || '';
  const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const line = /\bLine\//i.test(ua), fb = /FBAN|FBAV|FB_IAB/i.test(ua), ig = /Instagram/i.test(ua), wx = /MicroMessenger/i.test(ua);
  const inApp = line || fb || ig || wx;
  const KEY = 'fwduel-a2hs-later', LATER = 3 * 864e5;
  let deferred = null;

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; document.querySelectorAll('#a2hs .a2go,#a2gate .a2go').forEach(b => { b.hidden = false; }); });
  window.addEventListener('appinstalled', () => close(true));

  function snoozed() { try { return Date.now() - (+localStorage.getItem(KEY) || 0) < LATER; } catch (e) { return false; } }
  function close(forever) { const el = document.getElementById('a2hs'); if (el) { el.classList.remove('on'); setTimeout(() => el.remove(), 400); } if (forever !== false) try { localStorage.setItem(KEY, String(Date.now())); } catch (e) { } }

  const SHARE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const PLUS = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8.5v7M8.5 12h7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const MENU = '<b class="kbd">⋮</b>';

  function steps() {
    if (inApp) {
      const how = line ? '點下方按鈕，用手機的瀏覽器開啟' : '點右上角「⋯」，選「在瀏覽器中開啟」';
      return '<p class="a2why">目前是在' + (line ? ' LINE ' : ' App ') + '裡開啟，沒辦法加入主畫面，素材也比較容易被清掉。</p>'
        + '<ol><li>' + how + '</li><li>在瀏覽器裡再照提示加入主畫面</li></ol>'
        + (line ? '<button class="btn a2ext" type="button">用瀏覽器開啟</button>' : '');
    }
    if (iOS) return '<ol>'
      + '<li>點瀏覽器的分享按鈕 ' + SHARE + '<small>Safari 在畫面下方，Chrome 在網址列右邊</small></li>'
      + '<li>往下滑，選「加入主畫面」' + PLUS + '</li>'
      + '<li>之後從主畫面的「封王決鬥」圖示開啟</li></ol>';
    return '<ol>'
      + '<li>點右上角的選單 ' + MENU + '</li>'
      + '<li>選「加到主畫面」或「安裝應用程式」</li>'
      + '<li>之後從主畫面的「封王決鬥」圖示開啟</li></ol>'
      + '<button class="btn a2go" type="button"' + (deferred ? '' : ' hidden') + '>直接安裝到主畫面</button>';
  }

  function show() {
    if (document.getElementById('a2hs') || document.body.classList.contains('embedded')) return;
    const lobby = document.getElementById('lobby'); if (!lobby || !lobby.classList.contains('on')) return;
    const el = document.createElement('div'); el.id = 'a2hs'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '加入主畫面');
    el.innerHTML = '<button class="a2x" type="button" aria-label="關閉">×</button>'
      + '<div class="a2hd"><img src="icon-192.png" alt=""><div><b>把封王決鬥加入主畫面</b><span>開遊戲不用再等下載・全螢幕遊玩・離線也能開啟</span></div></div>'
      + steps()
      + '<button class="a2later" type="button">稍後再說</button>';
    document.body.appendChild(el);
    el.querySelector('.a2x').onclick = () => close();
    el.querySelector('.a2later').onclick = () => close();
    const go = el.querySelector('.a2go');
    if (go) go.onclick = async () => { if (!deferred) return; deferred.prompt(); try { const r = await deferred.userChoice; if (r && r.outcome === 'accepted') close(); } catch (e) { } deferred = null; go.hidden = true; };
    const ext = el.querySelector('.a2ext');
    if (ext) ext.onclick = () => { const u = new URL(location.href); u.searchParams.set('openExternalBrowser', '1'); location.href = u.href; };
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  }

  // 3D 版：手機用瀏覽器開啟（還沒加入主畫面）時，只顯示加入主畫面的說明，不進遊戲。
  // 從主畫面開啟才是全螢幕、固定橫向。網址加 ?web=1 可以略過（測試用）
  function gate() {
    document.documentElement.classList.add('a2gate-on');
    const el = document.createElement('div'); el.id = 'a2gate'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '加入主畫面');
    el.innerHTML = '<div class="a2g-in"><img class="a2g-logo" src="ui_logo.webp" alt="封王決鬥">'
      + '<b class="a2g-t">請先把封王決鬥加入主畫面</b>'
      + '<span class="a2g-s">從主畫面開啟後會全螢幕、固定橫向遊玩，素材也會存在手機裡，下次開啟不用再下載。</span>'
      + steps() + '</div>';
    document.body.appendChild(el);
    const go = el.querySelector('.a2go');
    if (go) go.onclick = async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { } deferred = null; go.hidden = true; };
    const ext = el.querySelector('.a2ext');
    if (ext) ext.onclick = () => { const u = new URL(location.href); u.searchParams.set('openExternalBrowser', '1'); location.href = u.href; };
  }
  const bypass = /[?&]web=1\b/.test(location.search);
  if (!standalone && (iOS || android) && !bypass && !document.documentElement.classList.contains('embedded')) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', gate); else gate();
    window.FWA2HS = { show() { }, standalone, gated: true };
    return;
  }
  function maybe() {
    if (standalone || !(iOS || android) || snoozed()) return;
    const wait = () => { const l = document.getElementById('loading'); if (l && !l.classList.contains('done')) return setTimeout(wait, 600); setTimeout(show, 1500); };
    wait();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', maybe); else maybe();
  window.FWA2HS = { show, standalone };
})();
