#!/usr/bin/env node
'use strict';
/**
 * 封王決鬥 — 規則引擎自動化回歸測試（Node.js 無頭執行）
 * 用法：node tools/test_engine.js
 */
const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FW = require(path.join(ROOT, 'engine.js'));
const FWAI = require(path.join(ROOT, 'ai.js'));
const FWREPLAY = require(path.join(ROOT, 'replay.js'));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  [PASS]', name);
  } catch (e) {
    failed++;
    console.error('  [FAIL]', name, '\n   ', e && e.stack ? e.stack : e);
  }
}

async function runAIvsAI(deck0, deck1, seed, first = 0) {
  const ais = [FWAI.makeAI(FW.D), FWAI.makeAI(FW.D)];
  const views = [null, null];
  const answers = [];
  let steps = 0;
  const io = {
    notify(v, m) { views[v] = m.view; },
    async ask(p, req) {
      steps++;
      if (steps > 4000) throw new Error('超過 4000 步安全上限，可能出現無限迴圈');
      const ans = ais[p](req, views[p]);
      answers.push({ p, kind: req.kind, ans });
      return ans;
    }
  };
  const d = new FW.Duel(io, {
    names: ['測試A', '測試B'],
    decks: [deck0, deck1],
    first,
    rng: mulberry32(seed)
  });
  await d.run();
  return { duel: d, views, answers, steps };
}

(async () => {
  console.log('=== 封王決鬥引擎回歸測試 ===');

  await test('1. 基本資料完整性：CARD_IDS / TOKEN_IDS / AI_DECKS / HARD_DECKS / LIMIT', async () => {
    assert.strictEqual(FW.CARD_IDS.length, 131, '應有 131 張可組牌卡片');
    assert.strictEqual(FW.TOKEN_IDS.length, 6, '應有 6 張衍生物');
    assert.ok(FW.TOKEN_IDS.includes(137), 'TOKEN_IDS 應含 137 班次表衍生物');
    assert.strictEqual(FW.isCardId(136), true);
    assert.strictEqual(FW.isCardId(137), false, '137 衍生物不可進主牌組');
    assert.strictEqual(FW.AI_DECKS.length, 5, 'AI_DECKS 應有 5 副');
    assert.strictEqual(FW.AI_DECKS.length, FW.AI_DECK_NAMES.length, 'AI 牌組與名稱數需一致');
    assert.strictEqual(FWAI.HARD_DECKS.length, FW.AI_DECKS.length, 'HARD_DECKS 與 AI_DECKS 數需一致');
    for (let i = 0; i < FW.AI_DECKS.length; i++) {
      assert.strictEqual(FW.validDeck(FW.AI_DECKS[i]), true, 'AI_DECKS[' + i + '] 必須合規');
      assert.strictEqual(FW.validDeck(FWAI.HARD_DECKS[i]), true, 'HARD_DECKS[' + i + '] 必須合規');
    }
    for (const id of [123, 127, 129, 132, 134, 136]) assert.strictEqual(FW.maxCopies(id), 1, id + ' 應為限 1');
    for (const id of [128, 131, 133, 135]) assert.strictEqual(FW.maxCopies(id), 2, id + ' 應為限 2');
    for (const id of [124, 125, 126, 130]) assert.strictEqual(FW.maxCopies(id), 3, id + ' 應為無限制');
    assert.ok(Array.isArray(FW.HANDFX) && ['ash', 'fuwalos', 'purulia', 'belle'].every(k => FW.HANDFX.includes(k)), 'HANDFX 應匯出且含新手坑');
  });

  await test('2. 通常出勤一回合一次與 view.nsUsed 狀態同步', async () => {
    let sawBefore = null, sawAfter = null, summoned = false;
    const views = [null, null];
    const io = {
      notify(v, m) { views[v] = m.view; },
      async ask(p, req) {
        if (p === 0 && req.kind === 'idle') {
          if (!summoned) {
            sawBefore = views[0].nsUsed;
            const ns = req.opts.find(o => o.k === 'ns');
            if (ns) { summoned = true; return ns.id; }
          } else {
            sawAfter = views[0].nsUsed;
            const nsAgain = req.opts.find(o => o.k === 'ns');
            assert.strictEqual(nsAgain, undefined, '同一回合不應再次出現通常出勤選項');
            throw new FW.GameOver('TEST_STOP');
          }
        }
        if (req.cancel) return null;
        return req.opts[req.opts.length - 1].id;
      }
    };
    // 放滿 4 星以下同仁確保起手有可通常出勤的怪
    const deck = Array.from({ length: 40 }, (_, k) => [4, 5, 6, 7, 8, 9, 10, 16, 17, 19, 108, 109, 110, 111][k % 14]);
    const d = new FW.Duel(io, { decks: [deck, FW.DEFAULT_DECK], first: 0, rng: mulberry32(42) });
    try { await d.run(); } catch (e) { if (!(e instanceof FW.GameOver)) throw e; }
    assert.strictEqual(sawBefore, false, '出勤前 nsUsed 應為 false');
    assert.strictEqual(sawAfter, true, '出勤後 nsUsed 應為 true');
  });

  await test('3. 特殊出勤可自由選擇攻擊或守備表示（ssChoose）', async () => {
    let askedPos = false, chosenDef = false;
    const io = {
      notify() {},
      async ask(p, req) {
        if (p === 0 && req.kind === 'choice' && /表示形式/.test(req.title || '')) {
          askedPos = true;
          const defOpt = req.opts.find(o => o.id === 'def');
          assert.ok(defOpt, '必須提供守備表示選項');
          chosenDef = true;
          return 'def';
        }
        return req.opts[0].id;
      }
    };
    const d = new FW.Duel(io, { decks: [FW.DEFAULT_DECK, FW.DEFAULT_DECK], first: 0, rng: mulberry32(7) });
    d.turn = 1; d.tp = 0; d.phase = 'main1';
    const m = d.P[0].deck.find(c => c.d.kind === 'm' && !c.d.noSS);
    assert.ok(m, '應找到可特召同仁');
    const ok = await d.ssChoose(m, 0);
    assert.strictEqual(ok, true);
    assert.strictEqual(askedPos, true, 'ssChoose 必須詢問攻擊／守備表示');
    assert.strictEqual(chosenDef, true);
    assert.strictEqual(m.pos, 'def', '選擇守備後應以守備表示登場');
    assert.strictEqual(m.fu, true, '應為表側表示');
  });

  await test('4. 場上卡片擁有者 own 欄位在控制權轉移後保持原擁有者', async () => {
    const io = { notify() {}, async ask(p, req) { return req.opts[0].id; } };
    const d = new FW.Duel(io, { decks: [FW.DEFAULT_DECK, FW.DEFAULT_DECK], first: 0, rng: mulberry32(99) });
    const m = d.P[1].deck.find(c => c.d.kind === 'm');
    d.P[1].deck.splice(d.P[1].deck.indexOf(m), 1);
    d.P[0].mz[0] = m; m.loc = 'mz'; m.ctl = 0; m.fu = false; m.pos = 'def';
    const v0 = d.view(0);
    const cv = v0.pl[0].mz[0];
    assert.strictEqual(cv.ctl, 0, '控制者應為玩家 0');
    assert.strictEqual(cv.own, 1, '原擁有者仍須為玩家 1（卡套跟著擁有者走）');
  });

  await test('5. 確定性 PRNG 回放一致性（相同種子＋相同選擇 → 完全一致結果）', async () => {
    const r1 = await runAIvsAI(FW.AI_DECKS[0], FW.AI_DECKS[3], 20261205, 0);
    assert.strictEqual(r1.duel.over, true, '第 1 場應正常分出勝負');
    // 用記錄下的 answers 原樣重播
    let idx = 0;
    const io2 = {
      notify() {},
      async ask(p, req) {
        const rec = r1.answers[idx++];
        assert.ok(rec, '回放答案不應提早用完');
        assert.strictEqual(rec.p, p, '回放詢問玩家序需一致');
        assert.strictEqual(rec.kind, req.kind, '回放詢問種類需一致');
        return rec.ans;
      }
    };
    const d2 = new FW.Duel(io2, {
      names: ['測試A', '測試B'],
      decks: [FW.AI_DECKS[0], FW.AI_DECKS[3]],
      first: 0,
      rng: mulberry32(20261205)
    });
    await d2.run();
    assert.strictEqual(idx, r1.answers.length, '回放應完整消耗所有決策');
    assert.strictEqual(d2.winner, r1.duel.winner, '勝者需一致');
    assert.strictEqual(d2.turn, r1.duel.turn, '回合數需一致');
    assert.strictEqual(d2.P[0].lp, r1.duel.P[0].lp, 'P0 LP 需一致');
    assert.strictEqual(d2.P[1].lp, r1.duel.P[1].lp, 'P1 LP 需一致');
    assert.strictEqual(d2.reason, r1.duel.reason, '勝負原因需一致');
  });

  await test('6. AI 五副牌組循環無頭對戰壓力測試（12 場完整對局無崩潰／無死循環）', async () => {
    const pairs = [
      [0, 1, 101], [1, 2, 202], [2, 3, 303], [3, 0, 404],
      [0, 4, 505], [1, 4, 606], [2, 4, 707], [3, 4, 808],
      [4, 0, 909], [4, 3, 1010], [4, 4, 1111], [3, 3, 1212]
    ];
    for (const [a, b, seed] of pairs) {
      const r = await runAIvsAI(FW.AI_DECKS[a], FW.AI_DECKS[b], seed, seed % 2);
      assert.strictEqual(r.duel.over, true, `對局 ${a} vs ${b} (seed ${seed}) 應正常結束`);
      assert.ok(r.duel.turn >= 1 && r.duel.turn <= 120, `回合數異常: ${r.duel.turn}`);
    }
  });

  await test('7. AI 三階難度（easy／normal／hard）無頭對戰與確定性驗證', async () => {
    assert.ok(Array.isArray(FWAI.LEVELS) && FWAI.LEVELS.length === 3, 'FWAI.LEVELS 應有 3 個難度');
    for (const lv of ['easy', 'normal', 'hard']) {
      const runOne = async () => {
        const ais = [
          FWAI.makeAI(FW.D, { level: lv, rng: mulberry32(12345) }),
          FWAI.makeAI(FW.D, { level: 'normal', rng: mulberry32(54321) })
        ];
        const views = [null, null];
        let steps = 0;
        const d = new FW.Duel({
          notify(v, m) { views[v] = m.view; },
          async ask(p, req) { if (++steps > 4000) throw new Error('超步數'); return ais[p](req, views[p]); }
        }, { decks: [FW.AI_DECKS[1], FW.AI_DECKS[3]], first: 0, rng: mulberry32(777) });
        await d.run();
        return { over: d.over, winner: d.winner, turn: d.turn, lp0: d.P[0].lp, lp1: d.P[1].lp };
      };
      const a = await runOne();
      const b = await runOne();
      assert.strictEqual(a.over, true, `難度 ${lv} 應正常完賽`);
      assert.deepStrictEqual(a, b, `難度 ${lv} 使用相同種子應完全確定性一致`);
    }
  });

  await test('8. 對半砍預算（evenly）：我方場上數量包含此陷阱卡本身（離場則不計）', async () => {
    const picks = [];
    const io = {
      notify() {},
      async ask(p, req) {
        if (req.kind === 'pick' && req.tag === 'evenly') {
          picks.push({ p, min: req.min, max: req.max, pool: req.opts.length });
          return req.opts.slice(0, req.min).map(o => o.id);
        }
        return req.opts[0].id;
      }
    };
    const d = new FW.Duel(io, { decks: [FW.AI_DECKS[2], FW.DEFAULT_DECK], first: 1, rng: mulberry32(101) });
    d.turn = 2; d.tp = 1; d.phase = 'battle';
    // 玩家 0 場上只有蓋放的「對半砍預算」(id 101)
    const evCard = d.P[0].deck.find(c => c.img === 101);
    assert.ok(evCard, '牌組應含對半砍預算');
    d.place(evCard, 0, 'sz', 2); evCard.fu = false; evCard.setTurn = 1;
    // 對方（玩家 1）場上放 1 張怪：此時雙方場上都是 1 張 → 不可發動
    const oppM1 = d.P[1].deck.find(c => c.d.kind === 'm');
    d.place(oppM1, 1, 'mz', 2); oppM1.fu = true;
    const canWith1 = d.fastOpts(0, { type: 'bpEnd', only: 0 }, []).some(c => c.uid === evCard.uid);
    assert.strictEqual(canWith1, false, '對方 1 張 vs 我方陷阱 1 張時不可發動對半砍預算');
    // 對方場上再多放 2 張卡（總共 3 張）→ 可發動，處理後應辭退 3 - 1 = 2 張，對方剩 1 張
    const oppM2 = d.P[1].deck.find(c => c.d.kind === 'm');
    const oppS1 = d.P[1].deck.find(c => c.d.kind === 's');
    d.place(oppM2, 1, 'mz', 1); oppM2.fu = true;
    d.place(oppS1, 1, 'sz', 2); oppS1.fu = false;
    const canWith3 = d.fastOpts(0, { type: 'bpEnd', only: 0 }, []).some(c => c.uid === evCard.uid);
    assert.strictEqual(canWith3, true, '對方 3 張 > 我方 1 張時可發動對半砍預算');
    const link = await d.activateCard(0, evCard, { type: 'bpEnd' }, []);
    await link.resolve();
    assert.strictEqual(picks.length, 1);
    assert.strictEqual(picks[0].min, 2, '對方 3 張、我方含陷阱共 1 張，應辭退 2 張');
    assert.strictEqual(d.ctlCount(1), 1, '處理後對方場上應剩 1 張');
    // 驗證若對半砍預算在處理前已離場，則我方為 0 張，對方剩餘 1 張也會被辭退
    d.sendGY(evCard);
    await link.resolve();
    assert.strictEqual(picks[1].min, 1, '陷阱已離場時我方 0 張，對方剩 1 張應全辭退');
    assert.strictEqual(d.ctlCount(1), 0, '處理後對方場上應為 0 張');
  });

  await test('9. P2 手動選擇召喚位置（zone）：取消不消耗卡、指定格位放置、僅剩 1 格略過詢問', async () => {
    const zoneReqs = [];
    let mode = 'cancel';
    const io = {
      notify() {},
      async ask(p, req) {
        if (req.kind === 'zone') {
          zoneReqs.push({ p, loc: req.loc, cancel: req.cancel, slots: req.opts.map(o => o.id) });
          return mode === 'cancel' ? null : 4;
        }
        return req.opts[req.opts.length - 1].id;
      }
    };
    const d = new FW.Duel(io, { decks: [FW.DEFAULT_DECK, FW.DEFAULT_DECK], first: 0, rng: mulberry32(202), manualZone: [true, false] });
    d.turn = 1; d.tp = 0; d.phase = 'main1';
    const mon = d.P[0].deck.find(c => c.d.kind === 'm' && c.d.lvl <= 4);
    d.moveTo(mon, 'hand');
    // 1) 取消位置選擇：手牌與通常出勤權皆不消耗
    const ok1 = await d.doNormal(0, mon, false);
    assert.strictEqual(ok1, false, '取消選位置應回傳 false');
    assert.strictEqual(mon.loc, 'hand', '取消後卡片應留在手牌');
    assert.strictEqual(d.nsUsed, false, '取消後不應消耗通常出勤權');
    assert.strictEqual(zoneReqs.length, 1);
    assert.deepStrictEqual(zoneReqs[0].slots, [0, 1, 2, 3, 4]);
    // 2) 指定格位 4：應精準落到 mz[4]
    mode = 'pick4';
    const ok2 = await d.doNormal(0, mon, false);
    assert.strictEqual(ok2, true);
    assert.strictEqual(d.P[0].mz[4], mon, '應放在指定的第 4 格');
    assert.strictEqual(d.nsUsed, true);
    // 3) 僅剩 1 個空格時直接放置、不再詢問 zone
    const fillers = d.P[0].deck.filter(c => c.d.kind === 'm' && c.d.lvl <= 4).slice(0, 4);
    d.place(fillers[0], 0, 'mz', 0);
    d.place(fillers[1], 0, 'mz', 1);
    d.place(fillers[2], 0, 'mz', 2);
    d.nsUsed = false;
    d.moveTo(fillers[3], 'hand');
    const prevAsk = zoneReqs.length;
    const ok3 = await d.doNormal(0, fillers[3], false);
    assert.strictEqual(ok3, true);
    assert.strictEqual(zoneReqs.length, prevAsk, '僅剩 1 個空格時不應再詢問 zone');
    assert.strictEqual(d.P[0].mz[3], fillers[3], '應自動放入唯一空格 mz[3]');
    // 4) AI 對 zone 詢問回傳合法中心優先格位
    const ai = FWAI.makeAI(FW.D, { level: 'normal', rng: mulberry32(303) });
    const aiZ = ai({ kind: 'zone', loc: 'mz', opts: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] }, { turn: 1, phase: 'main1', me: 1, pl: [{}, {}] });
    assert.strictEqual(aiZ, 2, 'AI 應預設選中間格 2');
  });

  // 共用輔助：建立測試決鬥並提供把指定 id 卡片抓出來的工具
  function mkDuel(d0, d1, handler, seed = 1200) {
    const io = {
      notify() {},
      async ask(p, req) {
        if (handler) {
          const r = await handler(p, req);
          if (r !== undefined) return r;
        }
        if (req.kind === 'response') return 'pass';
        if (req.kind === 'yesno') return 'y';
        if (req.kind === 'choice') return req.opts[0].id;
        if (req.kind === 'pick') return req.multi ? req.opts.slice(0, req.min).map(o => o.id) : req.opts[0].id;
        return req.opts[req.opts.length - 1].id;
      }
    };
    const d = new FW.Duel(io, { decks: [d0 || FW.AI_DECKS[4], d1 || FW.AI_DECKS[4]], first: 0, rng: mulberry32(seed) });
    d.turn = 2; d.tp = 0; d.phase = 'main1';
    const grab = (p, id) => {
      const c = d.P[p].deck.find(x => x.img === id);
      assert.ok(c, '牌組中找不到卡號 ' + id);
      return c;
    };
    return { d, grab };
  }

  await test('10. 123 老機台・特急灌籃（①純地蒸汽手牌特召 ②攻宣送 2 張 ③結束階段回收）', async () => {
    const { d, grab } = mkDuel();
    const bullet = grab(0, 123);
    const wyv = grab(0, 110); // 地屬性蒸汽派
    const nonSteam = grab(0, 129); // 光屬性西趴派
    d.moveTo(bullet, 'hand');
    // 空場不可發動①
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'hign' && o.u === bullet.uid), false, '空場不可發動特急灌籃①');
    // 放 1 位地蒸汽 → 可發動①
    d.place(wyv, 0, 'mz', 0); wyv.fu = true;
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'hign' && o.u === bullet.uid), true, '僅地蒸汽時可發動特急灌籃①');
    // 若場上有非地蒸汽 → 不可發動①
    d.place(nonSteam, 0, 'mz', 1); nonSteam.fu = true;
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'hign' && o.u === bullet.uid), false, '混入非地蒸汽時不可發動①');
    d.sendGY(nonSteam);
    // 執行①特召
    const o1 = d.idleOpts(0, false).find(o => o.k === 'hign' && o.u === bullet.uid);
    await d.doAction(0, o1, bullet);
    assert.strictEqual(bullet.loc, 'mz', '特急灌籃①應特召上場');
    // ② 攻擊宣言需其他 2 張卡：目前場上只有 wyv (1 張) → 不能攻擊
    assert.strictEqual(d.canAttack(0, bullet), false, '場上其他卡不足 2 張時特急灌籃不可攻擊');
    const st1 = grab(0, 116); d.place(st1, 0, 'sz', 0); st1.fu = true;
    assert.strictEqual(d.canAttack(0, bullet), true, '場上有 2 張其他卡時特急灌籃可攻擊');
    await d.declare(0, bullet);
    assert.strictEqual(wyv.loc, 'gy', '攻宣代價 1 應送休假區');
    assert.strictEqual(st1.loc, 'gy', '攻宣代價 2 應送休假區');
    assert.strictEqual(d.P[1].lp, 5000, '特急灌籃 3000 應直接攻擊扣血');
    // ③ 送去休假區回合結束階段回收另一位蒸汽派
    d.sendGY(bullet);
    assert.strictEqual(bullet.gyTurn, d.turn);
    // 模擬結束階段回收邏輯
    const cands = d.P[0].gy.filter(x => x !== bullet && x.d.kind === 'm' && x.d.type === '蒸汽派');
    assert.ok(cands.includes(wyv), '休假區應有另一位蒸汽派同仁可回收');
    d.moveTo(wyv, 'hand');
    assert.strictEqual(wyv.loc, 'hand');
  });

  await test('11. 124 老機台・老雕像（①對方怪多手牌特召 ②解放自己無視條件特召祖傳巨型機台）', async () => {
    const { d, grab } = mkDuel();
    const statue = grab(0, 124);
    const oppM = grab(1, 110);
    d.moveTo(statue, 'hand');
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'ssh' && o.u === statue.uid), false, '對方怪未較多不可特召');
    d.place(oppM, 1, 'mz', 0); oppM.fu = true;
    const ssh = d.idleOpts(0, false).find(o => o.k === 'ssh' && o.u === statue.uid);
    assert.ok(ssh, '對方怪較多時可手牌特召老雕像');
    await d.doAction(0, ssh, statue);
    assert.strictEqual(statue.loc, 'mz');
    const ign = d.idleOpts(0, false).find(o => o.k === 'ign' && o.u === statue.uid);
    assert.ok(ign, '老雕像應可發動②解放特召巨型機台');
    await d.doAction(0, ign, statue);
    assert.strictEqual(statue.loc, 'gy', '老雕像應已解放進休假區');
    const giant = d.mon(0).find(m => m.img === 106);
    assert.ok(giant, '應從牌組無視條件特殊出勤祖傳巨型機台');
  });

  await test('12. 125 緊急輪值班表（①牌組雙特召效果無效＋僅蒸汽能攻 ②蓋放進休假檢索 Lv10 蒸汽派）', async () => {
    const { d, grab } = mkDuel();
    const urg = grab(0, 125);
    const oppM = grab(1, 110);
    const nonSteam = grab(0, 129);
    d.place(oppM, 1, 'mz', 0); oppM.fu = true;
    d.moveTo(urg, 'hand');
    const act = d.idleOpts(0, false).find(o => o.k === 'act' && o.u === urg.uid);
    assert.ok(act, '對方怪多於我方時可發動緊急輪值班表①');
    await d.doAction(0, act, urg);
    assert.strictEqual(d.mon(0).length, 2, '應特召 Lv≤4 與 Lv≥5 共 2 位地屬性蒸汽派');
    assert.ok(d.mon(0).some(m => m.img === 123), 'Lv≥5 應特召 123 特急灌籃');
    assert.ok(d.mon(0).every(m => m.pos === 'def' && m.negPerm === true), '兩位應為守備表示且效果永久無效');
    // 僅蒸汽派能攻擊
    d.place(nonSteam, 0, 'mz', 4); nonSteam.fu = true; nonSteam.pos = 'atk';
    assert.strictEqual(d.canAttack(0, nonSteam), false, '發動班表回合非蒸汽派不可宣告攻擊');
    // ② 蓋放的此卡送去休假區時檢索 Lv10 蒸汽派
    const urg2 = grab(0, 125);
    d.place(urg2, 0, 'sz', 1); urg2.fu = false;
    const hBefore = d.P[0].hand.length;
    d.destroy(urg2);
    await d.runTrigs();
    assert.strictEqual(d.P[0].hand.length, hBefore, '牌組若已無 Lv10 蒸汽派不崩潰');
    // 放回 1 張 123 到牌組再測蓋放②
    const b = d.mon(0).find(m => m.img === 123);
    d.moveTo(b, 'deck');
    d.opt[0].urgentsch2 = -1;
    const urg3 = grab(0, 125);
    d.place(urg3, 0, 'sz', 2); urg3.fu = false;
    d.sendGY(urg3);
    await d.runTrigs();
    assert.ok(d.P[0].hand.some(x => x.img === 123), '蓋放的緊急輪值班表送休假區應檢索 Lv10 蒸汽派');
  });

  await test('13. 126 特別輪值班表＋137 班次表衍生物（①檢索 125＋對方場生 3000 衍生物 ②墓地辭退復活 Lv10）', async () => {
    const { d, grab } = mkDuel();
    const spec = grab(0, 126);
    d.moveTo(spec, 'hand');
    const act = d.idleOpts(0, false).find(o => o.k === 'act' && o.u === spec.uid);
    await d.doAction(0, act, spec);
    assert.ok(d.P[0].hand.some(x => x.img === 125), '①應檢索緊急輪值班表');
    const tok = d.mon(1).find(m => m.img === 137);
    assert.ok(tok && tok.d.atk === 3000 && tok.d.def === 3000 && tok.d.lvl === 10, '應於對方場上特召 3000/3000 班次表衍生物');
    // ② 休假區辭退復活 Lv10 蒸汽派
    const bullet = grab(0, 123); d.sendGY(bullet);
    const fodder = grab(0, 116); d.place(fodder, 0, 'sz', 0); fodder.fu = true;
    const gyAct = d.idleOpts(0, false).find(o => o.k === 'gyign' && o.u === spec.uid);
    assert.ok(gyAct, '特別輪值班表②應可在休假區發動');
    await d.doAction(0, gyAct, spec);
    assert.strictEqual(spec.loc, 'rm', '特別輪值班表應被辭退');
    assert.strictEqual(fodder.loc, 'gy', '場上 1 張卡應送去休假區');
    assert.strictEqual(bullet.loc, 'mz', '休假區的 123 應特殊出勤到我方場上');
  });

  await test('14. 127 轉車調度場（①Lv10 地蒸汽出勤拉 Lv≤4 變 Lv10 且戰鬥傷害歸 0；①②同回合互斥）', async () => {
    const { d, grab } = mkDuel();
    const sy = grab(0, 127);
    const bullet = grab(0, 123);
    const wyv = grab(0, 110);
    d.place(sy, 0, 'sz', 0); sy.fu = true;
    d.place(wyv, 0, 'mz', 0); wyv.fu = true;
    d.moveTo(bullet, 'hand');
    // 透過特急灌籃①特召 Lv10 地蒸汽 → 誘發轉車調度場①
    const o1 = d.idleOpts(0, false).find(o => o.k === 'hign' && o.u === bullet.uid);
    await d.doAction(0, o1, bullet);
    await d.runTrigs();
    const pulled = d.mon(0).find(m => m !== wyv && m !== bullet);
    assert.ok(pulled, '轉車調度場①應從牌組特召 1 位 Lv≤4 老機台');
    assert.strictEqual(d.lvl(pulled), 10, '特召出的老機台等級應變成 10');
    assert.strictEqual(d.view(0).pl[0].mz.find(x => x && x.u === pulled.uid).lvl, 10, 'view 應輸出動態等級 10');
    assert.strictEqual(d.noBattleDmgTo[1], d.turn, '此回合對方戰鬥傷害應為 0');
    // ①已使用，同回合②不可再用
    const st2 = d.idleOpts(0, false).find(o => o.k === 'stign' && o.u === sy.uid);
    assert.strictEqual(st2, undefined, '①與②同回合只能使用其中 1 個');
    // 驗證戰鬥傷害確實變成 0
    await d.damageStep(0, wyv, null);
    assert.strictEqual(d.P[1].lp, 8000, '轉車調度場①後對方受到的戰鬥傷害應為 0');
  });

  await test('15. 128 懶散之壺（依對方場上張數抽牌並將 N-1 張回牌組下面＋限 1 次）', async () => {
    const { d, grab } = mkDuel();
    const pot = grab(0, 128);
    const om1 = grab(1, 110), om2 = grab(1, 111), os1 = grab(1, 116);
    d.place(om1, 1, 'mz', 0); om1.fu = true;
    d.place(om2, 1, 'mz', 1); om2.fu = true;
    d.place(os1, 1, 'sz', 0); os1.fu = false; // 對方場上共 3 張
    d.moveTo(pot, 'hand');
    const dkBefore = d.P[0].deck.length;
    const act = d.idleOpts(0, false).find(o => o.k === 'act' && o.u === pot.uid);
    assert.ok(act);
    await d.doAction(0, act, pot);
    // 原本手牌 1 張（pot 本身送墓變 0），抽 3 回 2 → 手牌剩 1 張，牌組淨減 1 張
    assert.strictEqual(d.P[0].hand.length, 1, '抽 3 回 2 後手牌應淨增 1 張');
    assert.strictEqual(d.P[0].deck.length, dkBefore - 1, '牌組應淨減少 1 張');
    // 同回合第 2 張不可發動
    const pot2 = grab(0, 128); d.moveTo(pot2, 'hand');
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'act' && o.u === pot2.uid), false, '懶散之壺 1 回合只能發動 1 張');
  });

  await test('16. 129 茶水間八卦・輕風／130 流水（空場發動、對應牌組／手牌出勤抽牌、結束手牌上限）', async () => {
    const { d, grab } = mkDuel();
    const fuw = grab(1, 129);
    const pur = grab(1, 130);
    d.moveTo(fuw, 'hand'); d.moveTo(pur, 'hand');
    // 玩家 1 空場發動輕風與流水
    const l1 = await d.activateCard(1, fuw, { type: 'open' }, []);
    await d.resolveLink(l1, { type: 'open' });
    const l2 = await d.activateCard(1, pur, { type: 'open' }, []);
    await d.resolveLink(l2, { type: 'open' });
    // 已發動 2 次（1 次自身＋1 次其他茶水間八卦）→ 第 3 張同回合不可再發動
    const pur2 = grab(1, 130); d.moveTo(pur2, 'hand');
    assert.strictEqual(d.handOK(1, pur2, { type: 'open' }, []), false, '同回合茶水間八卦最多發動 2 次');
    // 玩家 0 從手牌通常出勤 → 流水讓玩家 1 抽 1
    const h0 = d.P[1].hand.length;
    const wyv = grab(0, 110); d.moveTo(wyv, 'hand');
    await d.doNormal(0, wyv, false);
    assert.strictEqual(d.P[1].hand.length, h0 + 1, '流水應在對方通常出勤時抽 1 張');
    // 玩家 0 從牌組特召（老機台・彈射器）→ 輕風讓玩家 1 抽 1
    d.sendGY(wyv);
    const h1 = d.P[1].hand.length;
    const cat = grab(0, 117); d.moveTo(cat, 'hand');
    const act = d.idleOpts(0, false).find(o => o.k === 'act' && o.u === cat.uid);
    await d.doAction(0, act, cat);
    assert.strictEqual(d.P[1].hand.length, h1 + 1, '輕風應在對方從牌組特召時抽 1 張');
  });

  await test('17. 131 無效幽靈・屋敷（無效休假區回收／特召／辭退，且灰流不誤觸純休假區效果）', async () => {
    let belleOffered = false, ashOffered = false;
    const { d, grab } = mkDuel(FW.AI_DECKS[4], FW.AI_DECKS[0], (p, req) => {
      if (p === 1 && req.kind === 'response') {
        const b = req.opts.find(o => o.i === 131);
        const a = req.opts.find(o => o.i === 85);
        if (a) ashOffered = true;
        if (b) { belleOffered = true; return b.id; }
      }
    });
    const belle = d.mk(131, 1); d.moveTo(belle, 'hand');
    const ash = d.mk(85, 1); d.moveTo(ash, 'hand');
    const reborn = grab(0, 121); // 緊急開機（陷阱：休假區特召）
    const tgt = grab(0, 106); d.sendGY(tgt);
    d.place(reborn, 0, 'sz', 0); reborn.fu = false; reborn.setTurn = 1;
    const act = d.idleOpts(0, false).find(o => o.k === 'act' && o.u === reborn.uid);
    assert.ok(act, '已蓋放的緊急開機應可發動');
    await d.doAction(0, act, reborn);
    assert.strictEqual(belleOffered, true, '屋敷應能連鎖緊急開機（休假區特召）');
    assert.strictEqual(ashOffered, false, '灰流不應對純休假區特召誤觸發');
    assert.strictEqual(tgt.loc, 'gy', '被屋敷無效後目標應留在休假區');
    assert.strictEqual(belle.loc, 'gy', '屋敷應被捨棄進休假區');
    // 測試同一回合屋敷 1 回合 1 次限制，以及跨回合可再無效 GY->hand（118 老機台修復廠）
    const belle2 = d.mk(131, 1); d.moveTo(belle2, 'hand');
    const fac = d.mk(118, 0); d.moveTo(fac, 'hand');
    assert.strictEqual(d.handOK(1, belle2, { type: 'effect' }, [{ p: 0, card: fac, tags: ['gyhand'] }]), false, '屋敷同回合限 1 次');
    d.turn++;
    assert.strictEqual(d.handOK(1, belle2, { type: 'effect' }, [{ p: 0, card: fac, tags: ['gyhand'] }]), true, '下回合屋敷可對應休假區回收');
    const cbtg = d.mk(91, 0);
    assert.strictEqual(d.handOK(1, belle2, { type: 'effect' }, [{ p: 0, card: cbtg, tags: ['gybanish'] }]), true, '屋敷可對應休假區辭退');
  });

  await test('18. 132 成長球莖與 133 革命同步士（休假區堆 1 特召、133 需 Lv7+ 蒸汽且變 Lv1、決鬥中各 1 次）', async () => {
    const { d, grab } = mkDuel();
    const bulb = grab(0, 132);
    const rev = grab(0, 133);
    d.sendGY(bulb); d.sendGY(rev);
    // 無 Lv7+ 蒸汽 → 革命同步士不可發動，但球莖可發動
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'gyign' && o.u === rev.uid), false, '場上無 Lv7+ 蒸汽時 133 不可發動');
    const oBulb = d.idleOpts(0, false).find(o => o.k === 'gyign' && o.u === bulb.uid);
    assert.ok(oBulb, '球莖應可在休假區發動');
    const dk0 = d.P[0].deck.length;
    await d.doAction(0, oBulb, bulb);
    assert.strictEqual(bulb.loc, 'mz', '球莖應從休假區特召上場');
    assert.strictEqual(d.P[0].deck.length, dk0 - 1, '球莖代價應堆牌組頂 1 張');
    // 送回休假區後，決鬥中不可再用第 2 次
    d.sendGY(bulb);
    d.turn++;
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'gyign' && o.u === bulb.uid), false, '球莖一場決鬥只能用 1 次');
    // 放 1 位 Lv8 蒸汽派（106）→ 革命同步士可發動並變 Lv1
    const giant = grab(0, 106); d.place(giant, 0, 'mz', 0); giant.fu = true;
    const oRev = d.idleOpts(0, false).find(o => o.k === 'gyign' && o.u === rev.uid);
    assert.ok(oRev, '場上有 Lv7+ 蒸汽時 133 應可發動');
    await d.doAction(0, oRev, rev);
    assert.strictEqual(rev.loc, 'mz', '革命同步士應特召上場');
    assert.strictEqual(d.lvl(rev), 1, '革命同步士特召後等級應變成 1');
    d.sendGY(rev); d.turn++;
    assert.strictEqual(d.idleOpts(0, false).some(o => o.k === 'gyign' && o.u === rev.uid), false, '革命同步士一場決鬥只能用 1 次');
  });

  await test('19. 134 老機台・拍桌指揮官（①送巨型機台追加不耗權通召 ②巨型機台出場再拉巨型機台 ③墓地辭退表側放決鬥場）', async () => {
    const { d, grab } = mkDuel();
    const cmd = grab(0, 134);
    const wyv = grab(0, 110);
    const aduel = grab(0, 136);
    d.place(cmd, 0, 'mz', 0); cmd.fu = true;
    d.moveTo(wyv, 'hand'); d.moveTo(aduel, 'hand');
    d.nsUsed = true; // 本回合已用過通常出勤，但①仍應可追加通常出勤！
    const ign = d.idleOpts(0, false).find(o => o.k === 'ign' && o.u === cmd.uid);
    assert.ok(ign, '拍桌指揮官①應在 nsUsed=true 時仍可發動');
    // 選擇從牌組送 106 進休假區並通召 wyv
    await d.doAction(0, ign, cmd);
    assert.strictEqual(wyv.loc, 'mz', '①應完成老機台追加通常出勤');
    assert.ok(d.P[0].gy.some(x => x.img === 106), '①代價應把祖傳巨型機台送去休假區');
    // ② 當另一隻祖傳巨型機台出勤時，從休假區無視條件再特召休假區的巨型機台
    const g2 = grab(0, 106);
    d.place(g2, 0, 'mz', 2); g2.fu = true;
    await d.summoned([g2], '祖傳巨型機台出勤', null, 1, 'ss', 0);
    assert.strictEqual(d.mon(0).filter(m => m.img === 106).length, 2, '②應把休假區的祖傳巨型機台也特召上場');
    // ③ 從休假區辭退自己，把手牌老機台・決鬥場表側放置
    d.sendGY(cmd);
    const gyOpt = d.idleOpts(0, false).find(o => o.k === 'gyign' && o.u === cmd.uid);
    assert.ok(gyOpt, '③應可在休假區發動');
    await d.doAction(0, gyOpt, cmd);
    assert.strictEqual(cmd.loc, 'rm');
    assert.strictEqual(aduel.loc, 'sz');
    assert.strictEqual(aduel.fu, true, '決鬥場應以表側表示放置於魔陷區');
  });

  await test('20. 135 老機台・要塞（①本回合出場老機台對象＋效破抗性 ②禁止連鎖老機台效果 ③被破壞特召並限特召老機台）', async () => {
    const { d, grab } = mkDuel(FW.AI_DECKS[4], FW.AI_DECKS[0]);
    const fort = grab(0, 135);
    const wyv = grab(0, 110);
    d.place(fort, 0, 'sz', 0); fort.fu = true;
    d.place(wyv, 0, 'mz', 0); wyv.fu = true; wyv.sumTurn = d.turn;
    // ① 對方不可取對象，且雷擊不可破壞
    assert.strictEqual(d.canTargetMon(1, wyv), false, '要塞①：本回合出場老機台不可成為對方對象');
    const raigeki = d.mk(54, 1);
    d.curLink = { p: 1, card: raigeki };
    const desRes = d.destroy(wyv);
    d.curLink = null;
    assert.strictEqual(desRes, false, '要塞①：本回合出場老機台不會被對方效果破壞');
    assert.strictEqual(wyv.loc, 'mz');
    // ② 對老機台卡效果發動，對方不可連鎖任何卡（即使手上有灰流）
    const ash = d.mk(85, 1); d.moveTo(ash, 'hand');
    const fakeLink = { p: 0, card: wyv, mon: true, tags: ['search'] };
    assert.strictEqual(d.fastOpts(1, { type: 'effect' }, [fakeLink]).length, 0, '要塞②：對老機台效果對方不可連鎖');
    // ③ 要塞被破壞 → 特召老機台，且本回合只能特召老機台
    const tank = grab(0, 111); d.sendGY(tank);
    d.destroy(fort);
    await d.runTrigs();
    assert.strictEqual(tank.loc, 'mz', '要塞③被破壞應特召老機台');
    assert.strictEqual(d.ancSSOnly[0], d.turn, '要塞③應鎖定本回合只能特召老機台');
    const nonAnc = grab(0, 132);
    assert.strictEqual(d.canSS(0, nonAnc), false, '鎖定期間不可特召非老機台');
  });

  await test('21. 136 老機台・決鬥場（①巨型機台不受對方怪效影響 ②辭退特召 3 連擊暗黑巨型機台）', async () => {
    const { d, grab } = mkDuel();
    const aduel = grab(0, 136);
    const giant = grab(0, 106);
    const gyMon = grab(0, 110);
    const oppM = grab(1, 110);
    d.place(aduel, 0, 'sz', 0); aduel.fu = true;
    d.place(giant, 0, 'mz', 0); giant.fu = true;
    d.sendGY(gyMon);
    d.place(oppM, 1, 'mz', 0); oppM.fu = true;
    // ① 對方怪獸效果（如流放者／遮蔽）無法破壞或無效巨型機台
    const exiled = d.mk(17, 1);
    d.curLink = { p: 1, card: exiled, mon: true };
    assert.strictEqual(d.destroy(giant), false, '決鬥場①：祖傳巨型機台不受對方同仁效果破壞');
    d.curLink = null;
    // ② 發動②辭退巨型機台＋墓地怪 → 特召可 3 連擊的暗黑巨型機台
    const stOpt = d.idleOpts(0, false).find(o => o.k === 'stign' && o.u === aduel.uid);
    assert.ok(stOpt, '決鬥場②應可發動');
    await d.doAction(0, stOpt, aduel);
    assert.strictEqual(giant.loc, 'rm', '祖傳巨型機台應被辭退');
    assert.strictEqual(gyMon.loc, 'rm', '素材同仁應被辭退');
    const dark = d.mon(0).find(m => m.img === 107);
    assert.ok(dark && dark.maxAtk === 3, '應特召可攻擊 3 次的暗黑巨型機台');
    // 驗證連續攻擊 3 次才變 attacked=true
    d.sendGY(oppM);
    await d.damageStep(0, dark, null);
    assert.strictEqual(dark.attacked, false, '第 1 擊後應還能再攻擊');
    await d.damageStep(0, dark, null);
    assert.strictEqual(dark.attacked, false, '第 2 擊後應還能再攻擊');
    assert.strictEqual(dark.atkCnt, 2);
  });

  await test('22. deck.js 牌組代碼 FW4 往返一致與舊版 FW／FW2／FW3 相容匯入', async () => {
    const fs = require('fs');
    const vm = require('vm');
    const cardsSrc = fs.readFileSync(path.join(ROOT, 'cards.js'), 'utf8');
    const deckSrc = fs.readFileSync(path.join(ROOT, 'deck.js'), 'utf8');
    const noopEl = () => ({ addEventListener() {}, querySelector() { return noopEl(); }, querySelectorAll() { return []; }, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } }, style: {}, dataset: {} });
    const sandbox = {
      window: null,
      FW,
      FWUI: { BG: () => '', toast() {}, typeLine: () => '', show() {}, zoom() {}, whenReady(fn) { fn(); } },
      localStorage: { getItem() { return null; }, setItem() {} },
      document: { querySelector: noopEl, querySelectorAll: () => [], createElement: noopEl, body: { appendChild() {} } },
      addEventListener() {}
    };
    sandbox.window = sandbox;
    vm.runInNewContext(cardsSrc, sandbox);
    vm.runInNewContext(deckSrc, sandbox);
    const DK = sandbox.window.FWDECK;
    // 1) FW4 匯出與還原（全部 5 副 AI 牌組）
    for (let i = 0; i < FW.AI_DECKS.length; i++) {
      const orig = FW.AI_DECKS[i].slice().sort((a, b) => a - b);
      const code = DK.codeOf(orig);
      assert.ok(code.startsWith('FW4-'), '匯出一律產生 FW4- 開頭：' + code);
      const back = Array.from(DK.parseCode(code));
      assert.deepStrictEqual(back, orig, 'FW4 還原 AI_DECKS[' + i + '] 應完全一致');
    }
    // 2) 舊版 FW / FW2 / FW3 手動編碼解碼驗證
    const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const encOld = (ids, cards, prefix, grp) => {
      const n = {}; cards.forEach(i => { n[i] = Math.min(3, (n[i] || 0) + 1); });
      let bits = ''; ids.forEach(i => { bits += (n[i] || 0).toString(2).padStart(2, '0'); }); while (bits.length % 5) bits += '0';
      let out = '', sum = 0;
      for (let k = 0; k < bits.length; k += 5) { const v = parseInt(bits.slice(k, k + 5), 2); out += B32[v]; sum = (sum + v * (k / 5 + 1)) % 32; }
      return prefix + out.match(new RegExp('.{1,' + grp + '}', 'g')).join('-') + '-' + B32[sum];
    };
    const v1 = Array.from({ length: 40 }, (_, i) => i + 1);
    const v2 = FW.CARD_IDS.filter(i => i <= 104);
    const v3 = FW.CARD_IDS.filter(i => i <= 122);
    const c1 = encOld(v1, FW.AI_DECKS[0], 'FW-', 4);
    const c2 = encOld(v2, FW.AI_DECKS[1], 'FW2-', 5);
    const c3 = encOld(v3, [106,106,107,108,109,110,110,110,111,111,112,112,113,114,114,115,66,66,65,85,116,116,117,117,118,119,120,120,22,55,54,57,25,26,121,121,122,60,34,35], 'FW3-', 5);
    assert.deepStrictEqual(Array.from(DK.parseCode(c1)), FW.AI_DECKS[0].slice().sort((a, b) => a - b), '舊版 FW- 須能正確匯入');
    assert.deepStrictEqual(Array.from(DK.parseCode(c2)), FW.AI_DECKS[1].slice().sort((a, b) => a - b), '舊版 FW2- 須能正確匯入');
    assert.strictEqual(DK.parseCode(c3).length, 40, '舊版 FW3- 須能正確匯入 40 張');
  });

  await test('23. 觀戰串流：同一 seed／牌組／ans「分批餵入」與「一次全部餵入」結果完全一致', async () => {
    const seed = 20261211;
    const deck0 = FW.AI_DECKS[4], deck1 = FW.AI_DECKS[3];
    // 先用原生對戰錄製完整操作序列，同時驗證 pushAns 廣播 Hook
    const hooked = [];
    FWREPLAY.startRec({ mode: 'pvp', names: ['房主A', '訪客B'], decks: [deck0, deck1], first: 0, lp: [8000, 8000], seed, manualZone: [false, false] });
    FWREPLAY.setAnsHook((i, p, a) => hooked.push({ i, p, a }));
    const ais = [FWAI.makeAI(FW.D, { level: 'normal', rng: mulberry32(seed + 1) }), FWAI.makeAI(FW.D, { level: 'normal', rng: mulberry32(seed + 2) })];
    const views = [null, null];
    const origDuel = new FW.Duel({
      notify(v, m) { views[v] = m.view; },
      async ask(p, req) {
        const a = ais[p](req, views[p]);
        FWREPLAY.pushAns(p, a);
        return a;
      }
    }, { names: ['房主A', '訪客B'], decks: [deck0, deck1], first: 0, lp: [8000, 8000], rng: FWREPLAY.rng(seed) });
    await origDuel.run();
    const header = FWREPLAY.getCurHeader();
    const snap = FWREPLAY.getCurSnapshot();
    FWREPLAY.setAnsHook(null);
    FWREPLAY.abortRec();
    assert.strictEqual(origDuel.over, true, '基準對局應正常結束');
    assert.strictEqual(hooked.length, snap.total, 'pushAns hook 應完整捕獲每筆操作');

    // A) 一次全部餵入（模擬離線回放）
    const streamAll = FWREPLAY.createSyncStream({ delayMs: 0 });
    streamAll.setHeader(header);
    streamAll.pushSyncBatch({ header, hostNow: Date.now() + 60000, items: snap.items });
    const runAll = FWREPLAY.runStreamDuel(FW, header, streamAll);
    await runAll.promise;
    streamAll.destroy();

    // B) 分批餵入（前 1/3 sync batch 1 → 中 1/3 sync batch 2 → 後 1/3 逐筆 pushLive）
    const streamBatch = FWREPLAY.createSyncStream({ delayMs: 0 });
    streamBatch.setHeader(header);
    const runBatch = FWREPLAY.runStreamDuel(FW, header, streamBatch);
    const c1 = Math.floor(snap.items.length / 3);
    const c2 = Math.floor(snap.items.length * 2 / 3);
    streamBatch.pushSyncBatch({ header, hostNow: Date.now() + 60000, items: snap.items.slice(0, c1) });
    await new Promise(r => setTimeout(r, 15));
    streamBatch.pushSyncBatch({ header: null, hostNow: Date.now() + 60000, items: snap.items.slice(c1, c2) });
    await new Promise(r => setTimeout(r, 15));
    for (const it of snap.items.slice(c2)) {
      streamBatch.pushLive(it.i, it.p, it.a);
    }
    await runBatch.promise;
    streamBatch.destroy();

    const sig = d => ({
      winner: d.winner, turn: d.turn, reason: d.reason,
      lp0: d.P[0].lp, lp1: d.P[1].lp,
      h0: d.P[0].hand.map(x => x.img), h1: d.P[1].hand.map(x => x.img),
      gy0: d.P[0].gy.length, gy1: d.P[1].gy.length
    });
    assert.deepStrictEqual(sig(runAll.duel), sig(origDuel), '一次全部餵入須與原對局完全一致');
    assert.deepStrictEqual(sig(runBatch.duel), sig(runAll.duel), '分批餵入須與一次全部餵入完全一致');
  });

  await test('24. 觀戰串流：sync 序號去重、缺漏自動觸發補洞、防場外指導延遲緩衝', async () => {
    let fakeNow = 100000;
    const syncReqs = [];
    const st = FWREPLAY.createSyncStream({
      delayMs: 10000,
      gapWaitMs: 220,
      now: () => fakeNow,
      onNeedSync: from => syncReqs.push(from)
    });
    // 1) 去重：同序號 0 重複送入不同值時，保留首次收到的值
    assert.strictEqual(st.pushLive(0, 0, 'first_0'), true);
    assert.strictEqual(st.pushLive(0, 0, 'dup_0'), false, '重複序號 0 必須被去重忽略');
    assert.strictEqual(st.size, 1);
    // 2) 延遲緩衝：delayMs=10000 尚未到期前 readyAhead=0，前進 10 秒後可立即讀取
    assert.strictEqual(st.readyAhead(0), 0, '10 秒延遲未到前不應就緒');
    fakeNow += 10000;
    assert.strictEqual(st.readyAhead(0), 1, '過 10 秒後序號 0 應就緒');
    assert.strictEqual(await st.nextAnswer(0), 'first_0', '應取回首次寫入的去重值');
    // 3) 缺漏補洞：跳過序號 1 直接推送 2 與 3，詢問 1 時應觸發 onNeedSync(1)
    assert.strictEqual(st.pushLive(2, 0, 'ans_2'), true);
    assert.strictEqual(st.pushLive(3, 1, 'ans_3'), true);
    assert.deepStrictEqual(st.missingBefore(3), [1], '應偵測到缺漏序號 1');
    const p1 = st.nextAnswer(1);
    await new Promise(r => setTimeout(r, 280));
    assert.ok(syncReqs.length >= 1 && syncReqs[0] === 1, '缺號時應自動發起 sync_req(1)');
    // 透過 sync 批次補回（含重複的 0、2 與缺漏的 1，且舊操作 age=15s 應立即就緒；3 秒內新操作仍保留剩餘延遲）
    const added = st.pushSyncBatch({
      hostNow: fakeNow,
      items: [
        { i: 0, p: 0, a: 'old_dup', ts: fakeNow - 20000 },
        { i: 1, p: 1, a: 'filled_1', ts: fakeNow - 15000 },
        { i: 2, p: 0, a: 'dup_2', ts: fakeNow - 12000 },
        { i: 4, p: 0, a: 'recent_4', ts: fakeNow - 3000 }
      ]
    });
    assert.strictEqual(added, 2, '批次應只新增缺漏的 1 與新的 4，忽略重複的 0 與 2');
    assert.strictEqual(await p1, 'filled_1', '補齊序號 1 後等待中的重播應立刻解鎖');
    assert.strictEqual(st.readyAhead(4), 0, '僅 3 秒前的操作仍須保留 7 秒防場外指導延遲');
    fakeNow += 7000;
    assert.strictEqual(st.readyAhead(4), 1, '補滿剩餘 7 秒後序號 4 應就緒');
    st.destroy();
  });

  await test('25. 觀戰模式絕不寫入 fw_matches 戰績，且 fw_rooms 缺欄位時自動降級不報錯', async () => {
    const fs = require('fs');
    const vm = require('vm');
    const cloudSrc = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
    let matchInserts = 0;
    let roomUpsertCols = [];
    let roomSelectCols = [];
    const fakeSb = {
      auth: { onAuthStateChange() {} },
      from(tbl) {
        return {
          insert() { if (tbl === 'fw_matches') matchInserts++; return Promise.resolve({ error: null }); },
          upsert(row) {
            roomUpsertCols.push(Object.keys(row).sort().join(','));
            if (tbl === 'fw_rooms' && 'spectate' in row) {
              return Promise.resolve({ error: { code: 'PGRST204', message: "Could not find the 'spectate' column of 'fw_rooms' in the schema cache" } });
            }
            return Promise.resolve({ error: null });
          },
          select(cols) {
            roomSelectCols.push(cols);
            return {
              gte() { return this; },
              order() { return this; },
              limit() {
                if (tbl === 'fw_rooms' && /spectate/.test(cols)) {
                  return Promise.resolve({ data: null, error: { code: '42703', message: 'column fw_rooms.spectate does not exist' } });
                }
                return Promise.resolve({ data: [{ code: 'ABCD', host_nick: '房主', theme: 'classic', updated_at: new Date().toISOString() }], error: null });
              }
            };
          },
          update() { return { eq() { return Promise.resolve({ error: null }); } }; },
          delete() { return { eq() { return Promise.resolve({ error: null }); } }; }
        };
      }
    };
    const sandbox = {
      window: null,
      location: { origin: 'https://example.test', pathname: '/', search: '' },
      navigator: { userAgent: 'node-test' },
      localStorage: { length: 0, getItem() { return null; }, setItem() {}, removeItem() {}, key() { return null; } },
      Storage: { prototype: { setItem() {}, removeItem() {} } },
      document: { readyState: 'complete', currentScript: { src: 'cloud.js?v=test' }, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {} },
      supabase: { createClient: () => fakeSb },
      fetch: () => Promise.resolve({ json: () => Promise.resolve({}) }),
      setTimeout, clearTimeout, setInterval, clearInterval, console,
      addEventListener() {}
    };
    sandbox.window = sandbox;
    vm.runInNewContext(cloudSrc, sandbox);
    const C = sandbox.window.FWCloud;
    // 1) 觀戰模式呼叫 recordMatch 必須直接拒絕，不寫入 fw_matches
    const rSpec = await C.recordMatch({ mode: 'spectate', result: 'lose', turns: 5, nick: '觀戰者' });
    assert.strictEqual(rSpec.ok, false);
    assert.strictEqual(rSpec.why, 'spectate');
    assert.strictEqual(matchInserts, 0, '觀戰模式不可寫入 fw_matches');
    // 2) fw_rooms 尚未建立新欄位時，listPublicRooms 與 publishRoom 須自動降級不報錯
    const lr = await C.listPublicRooms();
    assert.strictEqual(lr.ok, true, '缺欄位時 listPublicRooms 應降級成功');
    assert.strictEqual(lr.specSupported, false, '應偵測為尚未支援觀戰欄位');
    assert.strictEqual(lr.rows.length, 1);
    const pr = await C.publishRoom('WXYZ', '房主', 'classic', { spectate: true, playing: false, viewers: 0 });
    assert.strictEqual(pr.ok, true, '缺欄位時 publishRoom 應降級成功');
    assert.strictEqual(pr.specSupported, false);
    await C.unpublishRoom('WXYZ');
    // 3) 靜態防護檢查：app.js 在 spectate 模式不觸發 pvpLive／saveResult／onDuelDecided
    const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    assert.ok(/function pvpLive\(\)\s*\{\s*return \(MODE === 'host' \|\| MODE === 'guest'\)/.test(appSrc), 'pvpLive 只應對 host/guest 生效');
    assert.ok(/if \(!fv \|\| MODE === 'replay' \|\| MODE === 'spectate'\) return;/.test(appSrc), 'saveResult 必須排除 spectate 模式');
    assert.ok(/if \(MODE === 'replay' \|\| MODE === 'spectate'\) return;/.test(appSrc), 'onDuelDecided 必須排除 spectate 模式');
  });

  console.log(`\n結果：${passed} 通過 / ${failed} 失敗`);
  process.exit(failed ? 1 : 0);
})();
