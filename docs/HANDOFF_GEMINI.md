# 封王決鬥 3D 版：專案交接說明（給 Gemini／Antigravity）

整理日期：2026-12-15。這份文件說明 3D 版目前做到哪裡、程式怎麼分工、素材從哪裡來、有哪些規則不能改，以及還沒完成的事。接手時請先讀完這份文件，再讀同資料夾的 `THEME3D_STANDARD.md`（3D 場地與素材製作標準）。

---

## 1. 專案概要

| 項目 | 內容 |
|---|---|
| 遊戲 | 《封王決鬥》網頁卡牌對戰遊戲（規則類似遊戲王），卡片角色是使用者的同事 |
| 3D 版 GitHub | `jacky8206-taro/fengwang-duel-3d`（main 分支） |
| 3D 版網址 | https://jacky8206-taro.github.io/fengwang-duel-3d/ |
| 2D 正式版 | `jacky8206-taro/fengwang-duel`（另一個 repo，正在營運；沒有使用者明確同意，不要推送到 2D 版） |
| 技術 | 純前端 HTML／CSS／JS，3D 用 Three.js r169（放在 `lib/three/`，由 `index.html` 的 importmap 載入）；帳號雲端用 Supabase（Google 登入） |
| 3D 版版本名 | 「老機台全面啟動・齒輪街決戰」（首頁副標 `lob_ver.webp`） |
| 第一套 3D 場地 | 齒輪城鎮（代號 `gears`），另有熔岩黑曜（`volcano`） |

### 跟 2D 版的關係

- 帳號、牌組、設定與 2D 版共用（同網域、同 Supabase）。
- 房間對戰分開：3D 只跟 3D 對戰。PeerJS 前綴 `fwduel3d-`，公開房間 `theme` 欄位前綴 `3d:`，觀戰頻道 `fw3dspec:`，Service Worker 快取名稱 `fw3d-*`。
- 3D 版從 2D 正式版 29f08aa 複製出來，規則引擎（`engine.js`、`ai.js`、`cards.js`）與 2D 版相同；之後若 2D 版改規則或加卡，要手動同步過來。

---

## 2. 使用者已確定的需求（不能違反）

1. **只支援橫向**，不可直向遊玩。拿直時任何畫面都會蓋上「請把手機轉成橫向」。2D 盤面開關與直向排版都已移除。
2. **手機用瀏覽器開啟（還沒加入主畫面）時，只顯示加入主畫面的說明**，不能進遊戲（`pwa.js` 的 `gate()`）。網址加 `?web=1` 可略過，僅供測試。電腦版不受影響。
3. 版面照 **Master Duel**：鏡頭固定，玩家不能轉動視角，只有演出時由程式移動；雙方手牌照 Master Duel 位置（對手手牌在上方中間、我方在下方）。
4. **沒有額外牌組玩法**，也不會再加回來。額外牌組、額外同仁區、場地格都已移除，空間用來放大雙方場地。
5. **對手（電腦）每個動作之間至少隔 2.5 秒**，跟 2D 版一樣，讓真人看得清楚。秒數是設定裡的「對手出招速度」（變數 `OPPSEC`），由 `app.js` 的 `oppPace()` 控制。
6. 多數玩家用新款 iPhone，四角圓弧與動態島不能擋到介面（安全區處理見第 6 節）。
7. 保留「上下半場各自顯示不同主題」的功能（每位玩家用自己的場地主題）。
8. **「封王決鬥」LOGO（`ui_logo.webp`）不能重畫或修改**，只能直接使用。
9. 所有遊戲內素材都要圍繞齒輪城鎮主題，用 **Blender 建模** 製作（由 Codex 執行，見第 8 節）。場景整體偏暗。
10. 攻擊時要有日本漫畫感的 **衝擊幀**（已用 3D 後製重做）。
11. 卡片名稱、文字一律仿金色，不要綠色、粉紅色字。

---

## 3. 檔案結構與分工

| 檔案 | 行數 | 職責 |
|---|---:|---|
| `index.html` | 229 | 所有畫面的 DOM（首頁、牌組編輯、對戰、各種視窗）；CSS／JS 以 `?v=` 版本號載入 |
| `engine.js` | 2371 | 規則引擎（`M(...)` 定義同仁卡，含屬性 光／闇／地／水） |
| `ai.js` | 1424 | 電腦對手 |
| `cards.js` | 146 | 卡片資料補充 |
| `app.js` | 2563 | 介面、事件播放（`play(e, nextView)`）、房間連線、設定；`window.__FW` 匯出 `IMG`、`sfx`、`V`、`PROMPT`、`answer` 等給其他模組 |
| `board3d.js` | 1676 | **3D 盤面**（ES module）：場景、鏡頭、卡片、牌堆、所有 3D 動畫與特效、場地主題載入；匯出全域 `window.B3D` |
| `duelfx.js` / `duelfx.css` | 601 / 360 | 2D 特效（3D 模式下部分仍會用，例如傷害數字、階段、破壞）；`FX.damage` 在 3D 時改呼叫 `B3D.crack` / `B3D.collapse` |
| `b3d.css` | 145 | 3D 對戰畫面的 HUD 覆寫（名牌、按鈕、卡片資訊、橫幅、連鎖確認等齒輪風格） |
| `lobby3d.css` / `lobby3d.js` | 157 / 35 | **3D 首頁**版面與「電腦練習／連線對戰」小窗、功能頁右上關閉鈕 |
| `pages3d.css` | 99 | **功能頁**（外觀、圖鑑、排行榜、回放、規則）橫向全螢幕版面 |
| `theme.js` / `theme.css` | 371 / 393 | 外觀視窗（3D 版已改成列出 3D 場地）、卡套 |
| `gallery.js` / `replay.js` / `cloud.js` / `deck.js` / `tutor.js` | — | 圖鑑、回放、帳號與排行榜、牌組編輯、新手教學 |
| `audio.js` | 141 | 音效與配樂（`FWSND.sfx(name)`），28 個 `sfx_*.mp3` |
| `pwa.js` / `manifest.webmanifest` / `sw.js` | — | 加入主畫面、橫向（`"orientation": "landscape"`）、離線快取 |
| `tools/build_sw.py` | — | 重算 `sw.js` 的檔案雜湊清單 |
| `style.css` | 1509 | 共用基礎樣式（從 2D 版來，含很多 2D 用規則） |
| `orbit.js` | 29 | 舊首頁立繪環繞（3D 版已不載入，可刪） |

### 推送前必做

**每次推上 GitHub 前都要執行 `python3 tools/build_sw.py`**，否則玩家手機會一直用舊的圖片和程式。改了 CSS／JS 也要把 `index.html` 裡對應的 `?v=` 版本號改掉。

目前版本號：`board3d.js?v=3d21`、`app.js?v=3d20`、`b3d.css?v=3d19`、`lobby3d.css?v=lb4`、`pages3d.css?v=pg2`、`lobby3d.js?v=lb2`、`theme.js?v=3dlook1`、`pwa.js?v=gate1`。

---

## 4. 3D 盤面（board3d.js）重點

### 架構

- 規則與點擊流程仍走 `app.js` 的 DOM 盤面；DOM 盤面畫出來但隱藏，3D 用射線點擊轉給隱藏的 DOM 元素。DOM 元素的 `getBoundingClientRect` 被改寫成回傳 3D 投影後的位置。
- 我方手牌放在 HUD 場景（`handRoot`），跟著鏡頭。
- `app.js` 的 `render()`／`play()` 在 `D3()` 為真時呼叫 `B3D`。

### 格位座標（Three.js x, z；我方 +Z、對手 −Z）

| 區域 | 我方 | 對手 |
|---|---|---|
| 同仁區 | x = −2…2，z = 0.62 | z = −0.62 |
| 魔陷區 | x = −2…2，z = 1.67 | z = −1.67 |
| 牌組 | (3.30, 2.30) | (−3.30, −2.30) |
| 休假區 | (3.30, 1.25) | (−3.30, −1.25) |
| 辭退區 | (4.35, 1.25) | (−4.35, −1.25) |
| 手牌帶 | z = 2.72 | z = −2.72 |

常數在 `board3d.js` 開頭：`CW=.62, CH=.9, BW=10, BD=6.9, ROWZ, SIDE, HAND_Z=2.72, HAND_X=2.4`。

### 鏡頭

`fit()` 固定角度（`CAM_POLAR=.5`, `CAM_FOV=34`），找出能讓所有格位都在畫面內、且不被 HUD（名牌、按鈕、階段錶盤）擋住的距離。`controls.enabled = false`。`B3D.proj(x, z)` 可取得盤面座標在畫面上的位置（給 HUD 排版用）。

### 場地主題

- `THEMES3D = { gears: '齒輪城鎮', volcano: '熔岩黑曜' }`，用 localStorage `fwduel3d-theme` 記錄，`B3D.setTheme(t)` 會重新載入頁面。
- 齒輪城鎮素材：`g3d_gears_arena.glb`、`g3d_gears_pieces.glb`（v3 格位）、`g3d_gears_pit.glb`、`g3d_gears_sky.jpg`、`g3d_gears_top_dmg.jpg`、`g3d_gears_crack_01..06.webp`、`g3d_gears_trays.glb`；介面 `gg_*.webp`。
- 受傷會在盤面加裂痕（`crack`），敗方半場崩落（`collapse`）。

### 攻擊演出（2026-12-15 試做，可再改）

`clash(a, b, opt)` 內依**攻擊方卡片屬性**（`attrOf(i)`）播放：

| 屬性 | 出手 `elemPre` | 命中 `elemHit` |
|---|---|---|
| 地 | 流動火焰弧形斬擊（`fx3_slash.webp` 彩帶） | 爆炸序列圖（`fx3_explo.webp` 8×8）＋黑煙（`fx3_smoke.webp` 6×6）＋餘燼 |
| 光 | 目標上方聚電 | 程式生成分岔閃電＋地面電弧＋十字星芒 |
| 水 | 地面冰霜貼花（`fx3_frost.webp`） | 冰晶依序竄出後碎裂（`fx3_ice.glb` 的 `ice_1..5`） |
| 闇 | 紫黑能量波 | 漩渦（`fx3_vortex.webp`）吸入粒子 |

**漫畫衝擊幀**：`mangaPass()`（後製 ShaderPass，黑白反相＋集中線）＋`mangaHit()`（頓幀 `freezeT`、鏡頭前衝）＋`starBurst()`（黑邊白底星爆）。重擊（直接攻擊或攻擊力 ≥ 2200）是兩段反相閃幀；一般攻擊只有短集中線；被守備擋下不播。

測試用：瀏覽器主控台 `B3D._slow(0.05)`（放慢）後 `B3D._fx('地')`（在對手場地中間播一次），結束後 `B3D._slow(1)`。

### 音效

3D 動畫內用 `S(name, opt)` 依時間點播（經過 `__FW.sfx`，略過／快轉時不播）：宣告攻擊 `declare`、衝刺 `dash`、命中 `impact`、擋下 `block`、破壞 `destroy`、蓋放落地 `place`、連鎖 `chain`／`chain_break`、牌組落下、送去辭退 `absorb`。之前攻擊誤用了 `battle`（戰鬥階段音效），已修正。

### 解析度

`prFor()`：高品質時依手機實際像素密度，最多約 300 萬像素（iPhone 約 2.7 倍）；後製用 4 倍 MSAA（`EffectComposer` 自帶 render target `samples: 4`）。

---

## 5. 首頁與功能頁

### 首頁（`#lobby.lob3`）

- 以 iPhone 橫向 874 × 402 pt 一頁不捲動為準，單位變數 `--U`（`min(100dvh/402, 100vw/874)`）。
- 左側：LOGO（`ui_logo.webp`）＋版本副標（`lob_ver.webp`）＋四顆按鈕（`lob_btn_solo/online/deck/tutor.webp`，文字由 HTML 疊上）＋使用牌組列（`lob_deckbar.webp`）。
- 右側：五人 Q 版公仔（`lob_chibi.webp`＋`lob_chibi_shadow.webp`），背景 `lob_bg.webp`。
- 右上：六個圖示按鈕（`lob_ic_*.webp`；按鈕本身由 `replay.js`、`gallery.js`、`theme.js` 動態插入 `.ltools`）。
- 右下：暱稱（`#nick`）＋ Google 登入（`#acct`，由 `cloud.js` 填入）。
- 「電腦練習」打開 `#soloSheet`（難度、電腦牌組、開始對戰 `#bAI`）；「連線對戰」打開 `#onlineSheet`（建立房間、公開大廳、輸入房號）。
- 新手教學的紅點已移除。

### 功能頁（`pages3d.css`）

外觀、圖鑑、排行榜、回放、規則都改成橫向全螢幕：上方標題牌 `pg_title.webp`、右上關閉 `pg_close.webp`（`lobby3d.js` 動態加上）、左側直排分頁 `pg_tab(_on).webp`、右側內容、清單列 `pg_row.webp`、前三名 `pg_medal_1..3.webp`、圖鑑卡框 `pg_cardslot.webp`、搜尋框 `pg_search.webp`、篩選 `pg_chip(_on).webp`、空狀態 `pg_empty.webp`、3D 場地縮圖 `pg_thumb_gears/volcano.webp`。

外觀頁的第一個分頁已改成「3D 場地」（齒輪城鎮／熔岩黑曜），選了會重新載入；2D 版的平面場地主題不再列出。

---

## 6. iPhone 相關處理

- `viewport-fit=cover`；HUD 四角元素依 `env(safe-area-inset-*)` 往內縮，右側階段錶盤避開動態島。
- 測試時網址加 `?sa=59` 可模擬 iPhone 左右安全區（`app.js` 的 `saDebug`）。
- `?vp=1` 顯示畫面尺寸診斷資訊。
- 手機必須從主畫面開啟（見第 2 節第 2 點）。

---

## 7. 素材來源與 Codex 工作流程

所有 3D 與介面素材由 **Codex（ChatGPT 桌面版，GPT-6.3 Astra）用 Blender 5.3 建模算圖**，交付到使用者電腦：

`C:\Users\USER\Documents\Codex\2026-12-14\blender-5-3-3d-3d-2d\outputs\theme3d_volcano\theme3d_gears\`

| 批次 | 資料夾 | 內容 |
|---|---|---|
| 第 1 批 | 根目錄 | 齒輪城鎮場景、盤面、裂痕、崩落、機械坑、天空 |
| 第 2 批 | `ui_kit\` | 介面素材 `g_*`、特效貼圖 `fx_g_*`、牌堆底座 GLB |
| 第 3 批 | `batch3\` | 行動按鈕、六角頭像框、圓鈕、標題緞帶、帶字回合橫幅 |
| 第 4 批 | `batch4\` | 盤面格位 v3（移除場地格、辭退區移到休假區外側） |
| 第 5 批 | `batch5\` | 首頁背景、Q 版公仔、按鈕、圖示、名牌、牌組列 |
| 第 6 批 | `batch6\` | 攻擊特效素材（爆炸、煙霧、火焰帶、冰晶、冰霜、火花、漩渦），已修正一輪 |
| 第 7 批 | `batch7\` | 功能頁素材 |

每批都有 `BRIEF_*.md`（需求）、`ACCEPTANCE.md`（驗收）、`src\`（可重建的腳本與 .blend）。製作規格統一寫在 `THEME3D_STANDARD.md`（第 12 節首頁、第 13 節功能頁）。

整合時的轉檔習慣：PNG 轉 WebP（透明保留 Alpha，品質 86–90）；背景 JPG 轉 WebP 品質 82；GLB 直接複製；放進 repo 根目錄。部分特效貼圖由 Claude 另外處理過邊緣淡出（`fx3_slash`、`fx3_vortex`），`fx3_spark.webp` 是程式產生的十字星芒。

---

## 8. 還沒完成或可以繼續的事

1. **攻擊特效**仍是試做版：
   - 光屬性閃電可再加粗、加殘光。
   - 地屬性火焰斬擊的彩帶在實機上偏細，可加寬或加第二層光刃。
   - 可考慮讓特效依卡片個別設定（使用者之前想做「每張同仁卡專屬特效」）。
2. **上下半場不同主題**：渲染端已支援（`sideThemes()`、`?t3dopp=` 測試參數），但線上對戰還沒把對手選的 3D 場地傳過來。
3. 粒子圖集 `gg_fx_particles` 和連鎖環模型 `g3d_gears_chain.glb` 做好了但還沒用上。
4. 3D 版選擇階段面板裡的 DP、SP 等小圓點仍是舊的藍色樣式。
5. 2D 版之後若改規則、加卡，要手動同步 `engine.js`、`ai.js`、`cards.js` 與卡圖到 3D 版。
6. `style.css` 裡仍有大量 2D 直向（`body.port`）規則，3D 版用不到，可以慢慢清掉；`orbit.js` 已不載入，可刪。
7. 需要實機確認：iPhone 上的清晰度與發熱、四角安全區、加入主畫面後是否固定橫向。iOS 不一定遵守 manifest 的 orientation，所以拿直時改用轉向提示。

---

## 9. 其他背景（同一個專案的相關記錄）

- 2D 正式版的修改以 12/11 版本為基準（使用者曾回退到 12/11 版）。2D 版有 Antigravity 本機副本：`Desktop\封王決鬥-網站檔案-V2.7.2`；卡圖素材在 `C:\Users\USER\Downloads\遊戲王版本卡牌`。
- 12 月新增 15 張卡（id 123–137，老機台系列），牌組編輯器分頁為「12月新增牌組」。
- 2D 版還有規劃中的線上觀戰（選擇 Supabase Realtime broadcast）。
- 使用者與 Claude、Gemini、Codex 的分工：Codex 負責生圖與 Blender 建模；程式修改由 Claude 或 Gemini（Antigravity）執行。
- 回覆使用者一律用台灣繁體中文。
