#!/usr/bin/env node
'use strict';
/**
 * 封王決鬥 — 雲端錯誤紀錄（fw_errors）快速查詢與彙整腳本
 * 用法：
 *   node tools/query_errors.js [筆數上限，預設 100]
 * 若 RLS 限制匿名讀取，請設定環境變數 SUPABASE_SERVICE_KEY 後執行。
 */
const https = require('https');

const SB_URL = process.env.SUPABASE_URL || 'https://sfwohbbeczkvqqczohes.supabase.co';
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || 'sb_publishable_iVM23D9PRGE7Esso6_X4aQ_3SaUk-9j';
const LIMIT = Math.max(1, Math.min(500, parseInt(process.argv[2], 10) || 100));

const url = `${SB_URL}/rest/v1/fw_errors?select=created_at,msg,ver,ctx,ua&order=created_at.desc&limit=${LIMIT}`;

https.get(url, {
  headers: {
    apikey: SB_KEY,
    Authorization: 'Bearer ' + SB_KEY,
    Accept: 'application/json'
  }
}, res => {
  let body = '';
  res.on('data', d => body += d);
  res.on('end', () => {
    if (res.statusCode >= 400) {
      console.error(`查詢失敗（HTTP ${res.statusCode}）：`, body);
      console.error('提示：若 fw_errors 開啟了 RLS 僅限寫入，請改以 SUPABASE_SERVICE_KEY 環境變數執行。');
      process.exit(1);
    }
    let rows;
    try { rows = JSON.parse(body); } catch (e) { console.error('JSON 解析失敗:', body); process.exit(1); }
    if (!Array.isArray(rows) || !rows.length) {
      console.log('目前沒有查詢到錯誤紀錄（或 RLS 限制僅回傳空陣列）。');
      return;
    }
    const grouped = new Map();
    let aiStalls = 0;
    for (const r of rows) {
      const msg = (r.msg || '(無訊息)').slice(0, 120);
      const where = r.ctx && r.ctx.where ? r.ctx.where : '-';
      if (where === 'aistall') aiStalls++;
      const key = `[${where}] ${msg}`;
      const g = grouped.get(key) || { count: 0, latest: r.created_at, vers: new Set(), modes: new Set() };
      g.count++;
      if (r.ver) g.vers.add(r.ver);
      if (r.ctx && r.ctx.mode) g.modes.add(r.ctx.mode);
      grouped.set(key, g);
    }
    const sorted = [...grouped.entries()].sort((a, b) => b[1].count - a[1].count);
    console.log(`=== 最近 ${rows.length} 筆雲端錯誤彙整（其中 AI 卡住 aistall：${aiStalls} 筆）===`);
    for (const [k, g] of sorted) {
      console.log(`  x${String(g.count).padEnd(3)} ${k}`);
      console.log(`       版本: ${[...g.vers].join(', ') || '-'} | 模式: ${[...g.modes].join(', ') || '-'} | 最近: ${g.latest}`);
    }
  });
}).on('error', err => {
  console.error('連線失敗：', err.message);
  process.exit(1);
});
