# 3D 版齒輪城鎮美術素材：套用到 2D 版的對照表（給 Gemini）

整理日期：2026-12-16

## 這份文件做什麼

- 列出 3D 版（`fengwang-duel-3d`）用 Blender 建模重做的美術素材裡，哪些可以直接拿去升級 2D 正式版（`fengwang-duel`）的美術風格。
- 說明每個素材要套在 2D 版的哪個區塊（CSS 選擇器），以及要取代 2D 版的哪個舊圖檔。

## 素材從哪裡拿

| 來源 | 位置 |
|---|---|
| 3D 版 repo 根目錄（第八批新增的素材不在 repo，只在壓縮檔裡） | `gg_*.webp`、`lob_*.webp`、`pg_*.webp`、`fx3_*.webp`（https://github.com/jacky8206-taro/fengwang-duel-3d） |
| 打包好的壓縮檔 | `gears_ui_for_2D.zip`（與本文件一起提供；資料夾分類與下面各節相同） |
| 3D 版的 CSS 寫法 | `b3d.css`、`lobby3d.css`、`pages3d.css`（九宮格切邊與顯示尺寸可直接照抄） |
| 製作規格 | `docs/THEME3D_STANDARD.md` 第 10～13 節（每張圖的尺寸、切邊、用途） |

所有素材都是透明背景 WebP，**圖上沒有文字**；文字一律由網頁疊上去。唯一的例外是三張回合橫幅，文字已經做在圖裡。

---

## 一、先決定套用方式（請先跟使用者確認）

2D 版有 12 套場地主題。目前每套主題各自有 `*_medal`（階段錶盤）、`*_banner`（回合橫幅）、`*_pad`（格位底座）、`*_board`、`*_bg`；其他介面（按鈕、名牌、面板、圖示）則全部主題共用一套 `ui_*`。

建議分成兩層：

| 層級 | 套用範圍 | 包含 |
|---|---|---|
| **A. 全域介面** | 所有主題共用，直接取代 `ui_*`、`btn_*`、`ic_*` | 面板框、名牌、六角頭像框、按鈕、圖示、卡片資訊框、說明框、狀態標籤、行動按鈕、功能頁元件 |
| **B. 齒輪主題專用** | 只在 `body.theme-gears` 時套用 | 階段錶盤、帶字回合橫幅、先後攻硬幣、卡背、出勤／魔法／陷阱特效圖 |

理由：A 層的元件是深色鐵板配黃銅邊，跟各主題都搭得上。B 層齒輪造型太明顯，放在冰原、森林等主題會不協調。

如果使用者想讓 2D 版整體統一成齒輪風格，B 層也可以改成全域套用。

---

## 二、對戰畫面

| 新素材（尺寸 px） | 取代 2D 舊檔 | 套用選擇器（2D `style.css`） | 套用方式與注意事項 | 層級 |
|---|---|---|---|---|
| `gg_plate.webp`（720×103） | `ui_plate.webp` | `.pbody`、`.plate.opp .pbody::before` | 名牌底板，整張等比。左端接六角頭像框 | A |
| `gg_hex.webp`（180×242） | `ui_hex.webp` | `.hex`、`.plate.opp .hex` | 六角頭像框，中間留給頭像或單字（「決」「封」） | A |
| `gg_panel_frame.webp`（640×331） | `ui_panel.webp`、`ui_panel_frame.webp` | `.modalin`、`#inspect`、`#inspect::after`、`.dkpanel`、`#gearMenu`、`#chainSheet .cs-box` | 九宮格 `border-image: url(gg_panel_frame.webp) 74 fill / 22px stretch`；邊寬依框的大小調整（18～30px） | A |
| `gg_btn_primary.webp`（600×120） | `btn_gold.webp` | `.btn` | `border-image: url(gg_btn_primary.webp) 30 60 fill / 10px 20px stretch`，並加 `box-sizing: border-box`，否則按鈕會變高、超出框外。文字顏色 `#fff3cf` 加深色陰影 | A |
| `gg_btn_secondary.webp`（600×120） | `btn_dark.webp`、`btn_blue.webp` | `.btn.dark`、`.btn.ghost`、`.btn.blue` | 同上切法。2D 版還有 `.btn.teal`、`.btn.pur`、`.btn.red`，對應的青綠、紅、藍三色按鈕在第八批補齊，見 6-1 | A |
| `gg_btn_menu.webp`（160×165） | `ic_menu.webp` | `#gear`、`.ic-menu` | 選單鈕，整張等比 | A |
| `gg_btn_info.webp`（160×164） | `ic_info.webp` | `#bInfo`、`.ic-info` | 卡片資訊鈕 | A |
| `gg_btn_log.webp`（160×164） | `ic_log.webp` | `#bLog`、`.ic-log` | 對戰紀錄鈕 | A |
| `gg_round.webp`（128×130） | `ui_btn.webp` | `.rbtn`、`#chainSheet .cs-tog` | 表情與收合用的空白圓鈕底座 | A |
| `gg_act_sum.webp`（256×256） | `ui_btn_sum.webp` | `.actbtn.act-sum .actico` | 出勤。要一併拿掉 `.actico` 原本的放射漸層與邊框 | A |
| `gg_act_set.webp` | `ui_btn_set.webp` | `.actbtn.act-set .actico` | 蓋放 | A |
| `gg_act_eff.webp` | `ui_btn_act.webp` | `.actbtn.act-eff .actico`、`.actbtn.act-btn .actico` | 發動效果 | A |
| `gg_act_atk.webp` | `ui_btn_atk.webp` | `.actbtn.act-atk .actico` | 攻擊 | A |
| `gg_act_flip.webp` | `ui_btn_flip.webp` | `.actbtn.act-flip .actico` | 反轉出勤 | A |
| `gg_act_pos.webp` | `ui_btn_pos.webp` | `.actbtn.act-pos .actico` | 改變表示形式 | A |
| `gg_cardinfo_frame.webp`（800×573） | （2D 原本用 CSS 畫） | `#cardTip` | `border-image: url(gg_cardinfo_frame.webp) 150 140 40 40 fill / 62px 54px 16px 16px stretch`。卡名要對齊上方卡名槽：`.ct-hd{left:46px;right:-6px;padding-left:10px}`；屬性字要放進右上圓座：`.ct-attr{right:-30px;top:-2px;width:34px;height:34px}`。卡名一律仿金漸層，不要依卡種變綠色、粉紅色 | A |
| `gg_icon_atk.webp`（48×128）、`gg_icon_def.webp`（89×128） | （2D 用文字） | `#cardTip .st-atk i`、`#cardTip .st-def i` | 攻擊力長劍、守備力盾牌圖示。2D 版若沒有 `.st-atk` 結構，要在卡片資訊的攻守數字前加 `<i>` | A |
| `gg_box.webp`（512×256） | （CSS） | `#oppSay`、`#bubble` | 對手發話框、行動按鈕底框。`border-image: url(gg_box.webp) 56 fill / 14px stretch` | A |
| `gg_pill.webp`（512×128） | （CSS） | `#status`、`#nsBadge`、`#skipHint` | 單行狀態標籤。`border-image: url(gg_pill.webp) 0 64 fill / 0 18px stretch` | A |
| `gg_title_bar.webp`（1000×130） | `title_bar.webp` | `.ribbon`、`.dktitle` | 標題緞帶。`border-image-slice: 0 46 0 136 fill` | A |
| `gg_cancel.webp`（420×154） | `btn_dark.webp` | `.pht-cancel` | 階段選單的「取消」底圖 | A |
| `gg_bar.webp`（640×37） | （CSS） | `.pht-node:not(:last-child)::after` | 階段選單節點之間的連接條 | A |
| `gg_chain_badge.webp`（256×256） | （CSS） | 連鎖編號徽章 | 2D 版若有連鎖數字圓標，可換成這張；中間深色留給數字 | A |
| `gg_medal.webp`（512×512） | `ui_medal.webp`、`gears_medal.webp` | `#phaseBtn`（含 `.opp`、`.ready`） | 階段錶盤，內圓留三行字 | B |
| `gg_banner_myturn.webp`（1600×280） | `ui_banner.webp`、`gears_banner.webp` | `#banner` 顯示「你的回合」時 | **字已做在圖裡**：整張等比顯示，把原本的文字藏起來。3D 版做法：`banner()` 在 `#banner` 加上 `data-t="你的回合"`，CSS 用 `#banner[data-t="你的回合"] span` 換圖 | B |
| `gg_banner_oppturn.webp` | 同上 | `#banner` 顯示「對手的回合」時 | 紅銅色版 | B |
| `gg_banner_start.webp` | 同上 | `#banner` 顯示「決鬥開始」時 | 最亮的金色版 | B |
| `gg_banner.webp`（1600×280） | `ui_banner.webp` | 其他文字的 `#banner span` | 沒有字的版本，給其他橫幅文字用。`border-image: url(gg_banner.webp) 0 260 fill / 0 clamp(48px,9vw,120px) stretch` | B |
| `gg_coin_head.webp`、`gg_coin_tail.webp`（320×320） | `ui_coin_head.webp`、`ui_coin_tail.webp` | `.cf.front`、`.cf.back`、`.rpsbtn[data-rps="0"] i`、`.rpsbtn[data-rps="1"] i` | 先後攻硬幣正反面 | B |
| `gg_sleeve.webp`（560×816） | 預設卡背 `c00.webp` | 卡背 | 可當成一款新卡套「齒輪城鎮」加進外觀的卡套清單，不要直接蓋掉預設卡背 | B |

**3D 版不能直接拿到 2D 版用的素材**：

- 格位底座、盤面、背景：2D 版的 `gears_pad_*`、`gears_board`、`gears_bg` 是平面俯視圖。3D 版的盤面是 3D 模型（`g3d_gears_*.glb`），格位也不一樣，所以不適用。
- 3D 牌堆底座：`g3d_gears_trays.glb` 是 3D 模型，2D 版沒辦法用。

---

## 三、首頁（2D 版首頁可直向）

| 新素材（尺寸 px） | 套用位置 | 注意事項 | 層級 |
|---|---|---|---|
| `lob_btn_solo.webp`、`lob_btn_online.webp`、`lob_btn_deck.webp`、`lob_btn_tutor.webp`（各 1200×200） | 首頁主按鈕：電腦練習（`#bAI` 或包它的按鈕）、連線對戰、編輯牌組（`#bDeck`）、新手教學（`#bTutor`） | 寬高比 6:1，整張等比。左邊 22% 是圖示，文字要放在中間約 22%～78% 的區域，右邊是雙箭頭。2D 版的首頁結構跟 3D 版不同，要先決定按鈕怎麼排 | A |
| `lob_ic_rank.webp`、`lob_ic_replay.webp`、`lob_ic_gallery.webp`、`lob_ic_look.webp`、`lob_ic_help.webp`、`lob_ic_set.webp`（各 160×160） | `.ltools` 裡的 `#bRank`、`#bReplay`、`#bGallery`、`#bLook`、`#bHelp`、`#bLSet` | 3D 版做法：按鈕上方用 `::before` 放圖示，下方放文字（見 `lobby3d.css`） | A |
| `lob_crest.webp`（240×260） | 玩家暱稱旁的徽章 | 六角王冠徽章 | A |
| `lob_nameplate.webp`（900×160） | 玩家名牌底板 | 九宮格 `0 80 0 120`，或依實際比例整張拉伸 | A |
| `lob_deckbar.webp`（1000×150） | `.deckrow`（使用牌組列） | 左端是卡片圖示，右端預留「代碼」按鈕位置 | A |
| `lob_ver.webp`（900×300） | LOGO 下方的版本副標 | 「老機台全面啟動・齒輪街決戰」，字已做在圖裡。**`ui_logo.webp` 本身不能改** | A |
| `lob_chibi.webp`＋`lob_chibi_shadow.webp`（各 1280×1120） | 首頁右側或下方的角色群像（取代 `orbit.js` 的環繞立繪） | 先放陰影再放群像，兩張同大小、同位置疊合。直向手機可放在選單下方或縮小放在背景 | A |
| `lob_bg.webp`（2400×1104） | 首頁背景 `#bg`（首頁時） | **橫向構圖**，直向手機會被裁掉兩側。只用在橫向或電腦版。直向手機改用第八批的 `lob_bg_p.webp`（見 6-3） | B |
| `gg_pill.webp` | 右下角暱稱＋Google 登入條 | 同對戰畫面切法 | A |

---

## 四、功能頁（外觀、圖鑑、排行榜、回放、規則、牌組編輯器）

| 新素材（尺寸 px） | 取代 2D 舊檔 | 套用選擇器 | 注意事項 | 層級 |
|---|---|---|---|---|
| `pg_title.webp`（1000×130） | `title_bar.webp` | 各頁的 `.ribbon`、牌組編輯器 `.dktitle` | 頁面標題牌。九宮格 `0 170 0 170 fill`。標題文字用實色金字（`#f6dc98`）加深色陰影；不要用漸層裁字，會被底圖蓋掉 | A |
| `pg_close.webp`（128×128） | `ic_close.webp` | `.x`、`.ic-close`、各頁右上角關閉鈕 | 齒輪圓框＋立體叉叉 | A |
| `pg_tab.webp`、`pg_tab_on.webp`（各 440×110） | `tab_off.webp`、`tab_on.webp` | `.dktabs button`、`.dktabs button.on` | 分頁按鈕（一般／選中）。左側有圓座，文字左邊要留約 36px。3D 版直排使用，2D 版橫排也可以 | A |
| `pg_row.webp`（1400×120） | （CSS） | 排行榜 `.rrow`、回放清單列 | 九宮格 `0 90 0 140 fill`。左端圓座放名次或播放鍵 | A |
| `pg_medal_1.webp`、`pg_medal_2.webp`、`pg_medal_3.webp`（各 128×128） | （CSS） | 排行榜前三名 `.rrow:nth-child(1..3) .rno` | 金、銀、銅獎章，名次數字疊在中間 | A |
| `pg_cardslot.webp`（300×420） | `deck_slot.webp` | 圖鑑卡片 `.galimg::after`、牌組編輯器卡槽 `.dkmain` 的卡片外框 | 中間透明，比例跟卡片一樣，四邊各外擴約 5% | A |
| `pg_search.webp`（800×90） | `input_frame.webp`、`ic_search.webp` | 搜尋框：圖鑑 `#galQ`、牌組編輯器 `#dkQ`；也可用在 `.fld input`、`.joinrow input` | 九宮格 `0 40 0 90 fill`，左端內建放大鏡，輸入文字左邊要留空間 | A |
| `pg_chip.webp`、`pg_chip_on.webp`（各 300×90） | （CSS） | 圖鑑的篩選鈕 `.galsub button`、牌組編輯器的類型篩選 | 一般／選中 | A |
| `pg_play.webp`（128×128） | （CSS） | 回放清單的播放鍵 | 齒輪框＋三角形 | A |
| `pg_empty.webp`（480×320） | （無） | 清單沒有資料時的插圖（回放、排行榜未登入） | 放在提示文字上方 | A |
| `gg_panel_frame.webp` | `ui_panel.webp` | 各頁的 `.modalin`、首頁設定面板 `.lset` | 同對戰畫面 | A |

**不能用在 2D 版**：`pg_thumb_gears.webp`、`pg_thumb_volcano.webp` 是 3D 場地的縮圖。

---

## 五、特效素材（給 2D 版的特效系統，例如 V2.7 的 PixiJS）

| 新素材（尺寸 px） | 內容 | 2D 可用在 |
|---|---|---|
| `gg_fx_summon.webp`、`gg_fx_spell.webp`、`gg_fx_trap.webp`（各 512×512） | 出勤、魔法、陷阱的法陣（白到淡金，可染色） | 出勤、發動時卡片底下的法陣 |
| `gg_fx_ring.webp`（512×512） | 齒環衝擊波 | 落地、命中衝擊波 |
| `gg_fx_pillar.webp`（256×1024） | 光柱 | 大型出勤光柱 |
| `gg_fx_particles.webp`（512×512，2×2 格） | 火花、蒸汽、齒輪、螺絲粒子 | 粒子系統 |
| `gg_fx_zone.webp`（256×352） | 可選格位的齒輪框 | 可放置格位的提示框 |
| `fx3_explo.webp`（2048×2048，8×8 共 64 格） | 火焰爆炸序列圖 | 命中爆炸（從左上往右讀，每格 256） |
| `fx3_smoke.webp`（1536×1536，6×6 共 36 格） | 黑煙序列圖 | 爆炸後的煙 |
| `fx3_slash.webp`（1024×256，左右無縫） | 流動火焰帶 | 火焰斬擊軌跡（橫向捲動貼圖） |
| `fx3_frost.webp`（768×768） | 冰霜裂紋 | 水屬性命中地面 |
| `fx3_vortex.webp`（512×512） | 漩渦能量紋 | 闇屬性命中（旋轉） |
| `fx3_spark.webp`（256×256） | 十字星芒 | 閃電命中點、亮點 |

特效圖都是白色或原色。要染色請用相乘或加色混合，不要把深色底烘進去。3D 版依屬性分配：地＝火焰，光＝雷電，水＝冰，闇＝暗影。

---

## 六、第八批補齊的素材（原本缺漏的三類）

Codex 第八批已補齊，檔案在 `gears_ui_for_2D.zip` 的 `1_對戰畫面`（三色按鈕）、`5_牌組編輯器圖示`、`2_首頁`（直向背景）與 `6_驗收預覽`。風格與前七批相同。

### 6-1 三色按鈕（層級 A，所有主題共用）

| 新檔 | 尺寸 | 取代 2D 舊圖 | 套用的選擇器 | 說明 |
|---|---|---|---|---|
| `gg_btn_teal.webp` | 600×120 | `btn_teal.webp` | `.btn.teal`、`.btn.pur`（2D 版目前沒有紫色圖，可暫用青綠） | 深青綠面板、黃銅邊 |
| `gg_btn_red.webp` | 600×120 | `btn_red.webp` | `.btn.red`（刪除、放棄等危險操作） | 暗紅銅面板、黃銅邊 |
| `gg_btn_blue.webp` | 600×120 | `btn_blue.webp` | `.btn.blue` | 鋼藍面板、黃銅邊 |

切法與 `gg_btn_primary`、`gg_btn_secondary` 完全相同：`border-image-slice: 30 60 30 60 fill`，文字區在左右各 60px 之間。2D 的 `style.css` 目前是 `--bi:url(btn_xxx.webp)` 加 `border-image: var(--bi) 0 62 fill / 0 var(--bw,18px) stretch`，要一起改成 `30 60 30 60 fill`，並依按鈕高度調整 `--bw`（邊寬 = 60 × 按鈕高 / 120）。

### 6-2 小圖示（層級 A）

圓形黃銅齒輪座加浮雕符號。全部 256×256，透明背景。2D 舊圖是 160px 左右，用 `background-size: contain` 縮小即可，縮到 40px 仍可辨識。

| 新檔 | 取代 2D 舊圖 | 套用的 class |
|---|---|---|
| `gg_ic_back.webp` | `ic_back.webp` | `.ic-back` |
| `gg_ic_search.webp` | `ic_search.webp` | `.ic-search` |
| `gg_ic_filter.webp` | `ic_filter.webp` | `.ic-filter` |
| `gg_ic_sort.webp` | `ic_sort.webp` | `.ic-sort` |
| `gg_ic_trash.webp`（帶暗紅） | `ic_trash.webp` | `.ic-trash` |
| `gg_ic_save.webp`（帶暗青綠） | `ic_save.webp` | `.ic-save` |
| `gg_ic_plus.webp` | `ic_plus.webp` | `.ic-plus` |
| `gg_ic_minus.webp` | `ic_minus.webp` | `.ic-minus` |
| `gg_ic_deck.webp` | `ic_deck.webp` | `.ic-deck` |
| `gg_ic_edit.webp` | `ic_edit.webp` | `.ic-edit` |

`ic_menu`、`ic_info`、`ic_log`、`ic_close` 這四個在前面批次已有對應圖（`gg_btn_menu`、`gg_btn_info`、`gg_btn_log`、`pg_close`），不在這批。

### 6-3 直向首頁背景（層級 B：只在齒輪城鎮主題）

| 新檔 | 尺寸 | 用途 |
|---|---|---|
| `lob_bg_p.webp` | 1206×2622（3 倍，比例 0.46） | 2D 版直向首頁背景（`#bg` 在首頁時）。橫向與電腦版繼續用 `lob_bg.webp`。 |

背景不含標誌、文字、按鈕、角色。分區（以畫面高度計）：

| 區域 | 範圍 | 放什麼 |
|---|---|---|
| 頂端功能列 | 0–7% | 姓名牌（`lob_nameplate`）與六個功能圖示（`lob_ic_*`） |
| 標誌區 | 7–22% | 「封王決鬥」標誌 `ui_logo.webp`（不可改動）與副標 `lob_ver.webp` |
| 角色區 | 22–58% | 五人公仔 `lob_chibi.webp`＋`lob_chibi_shadow.webp`，腳下平台約在 56% |
| 按鈕區 | 58–92% | 四顆主按鈕 `lob_btn_solo/online/deck/tutor`，寬約畫面 66%，置中 |
| 牌組列 | 92–100% | `lob_deckbar.webp` |

合成示意在 `6_驗收預覽/preview_lobby_portrait.jpg`（Codex 做的）。頁面在 402×874 pt 下不捲動。尚未用實機驗證圓角與動態島。

### 6-4 仍然沒有的

2D 版其他 11 套主題各自的錶盤與橫幅：若只套 A 層，這些不用改；若要全部統一成齒輪風格，請改用 B 層全域套用。

---

## 七、建議的套用步驟（給 Gemini）

1. 以使用者指定的 2D 版本為基準。目前正式版以 12/11 版為準，Antigravity 本機副本在 `Desktop\封王決鬥-網站檔案-V2.7.2`。開始前先跟使用者確認基準版本。
2. 把 `gears_ui_for_2D.zip` 的檔案放到 2D 網站根目錄。
3. 新增一個 `gears_ui.css`，放在 `style.css` 和 `theme.css` 之後載入：
   - A 層規則直接寫選擇器。
   - B 層規則前面加 `body.theme-gears`。
   - 九宮格與尺寸可參考 3D 版 `b3d.css` 第 45～109 行（齒輪城鎮介面、第三批）與第 136～142 行（連鎖確認框），把 `body.b3d.t3d-gears` 前綴拿掉（A 層）或換成 `body.theme-gears`（B 層）。
4. 只換圖、不改版面結構，避免動到 2D 版的點擊流程。
5. 用手機直向、橫向和電腦三種尺寸檢查：
   - 按鈕文字不超出框。
   - 卡片資訊的卡名在卡名槽內、屬性字在右上圓座內。
   - 帶字橫幅的文字沒有重複疊上。
6. 推送前執行 2D 版的 Service Worker 清單更新，並更新 `index.html` 裡 CSS 的 `?v=` 版本號。


---

## 八、Gemini 待辦清單（含直向首頁的兩項調整）

使用者看過 Codex 的直向首頁合成圖（`6_驗收預覽/preview_lobby_portrait.jpg`）後，要求以下兩項調整，**請在套用直向首頁時一起做**。兩項只針對 2D 版直向首頁，不影響 3D 版首頁。

| # | 項目 | 現況（目測合成圖，數字為約略值） | 建議目標 |
|---|---|---|---|
| 1 | **縮小五人公仔** | 公仔群寬約佔畫面寬 78%，頭頂約在 23% 高度，副標與公仔頭部幾乎相接 | 縮到原本的約 80%（約佔畫面寬 62～65%），腳下平台仍對準約 56% 高度，水平置中。頭頂約落在 30% 左右，讓副標與公仔之間留出呼吸空間。縮小後兩側會露出更多街景，屬正常 |
| 2 | **「封王決鬥」標誌與「老機台全面啟動」副標更靠近** | 標誌底部約 15.6%，副標頂部約 17%，中間有約 11pt 的縫 | 把副標往上移約 12～16pt，讓副標頂部貼住標誌底部裝飾，間距 0～4pt。兩者保持水平置中。`ui_logo.webp` 與 `lob_ver.webp` 都只能等比縮放與移動，不可重畫、改色、裁切 |

調整後請在 402×874 pt 檢查：頁面不上下捲動、標誌不碰到頂端功能列、副標不蓋住公仔頭部、四顆按鈕仍在 58–92%。

### 完整待辦

1. 先跟使用者確認 2D 版基準版本（目前以 12/11 版為準，Antigravity 本機副本在 `Desktop\封王決鬥-網站檔案-V2.7.2`）。
2. 把 `gears_ui_for_2D.zip` 的檔案放到 2D 網站根目錄。
3. 層級 A（全主題共用）：按鈕、名牌、面板、圖示、卡片資訊框等，直接取代對應舊圖。含第八批的三色按鈕與十個小圖示。
4. 層級 B（只在齒輪城鎮主題）：階段錶盤、帶字橫幅、先後攻硬幣、卡背、直向首頁背景 `lob_bg_p.webp`。
5. 直向首頁排版照第六節分區，並做上表兩項調整。
6. 新增 `gears_ui.css`（在 `style.css`、`theme.css` 之後載入）。
7. 三色按鈕的 `border-image` 改為 `30 60 30 60 fill`（見 6-1）。
8. 用手機直向、橫向與電腦三種尺寸檢查；文字不超出框、卡名在卡名槽內、帶字橫幅不重複疊字。
9. 推送前執行 2D 版 Service Worker 清單更新，並更新 `index.html` 裡 CSS 的 `?v=`。
10. 不要直接推 2D 版正式 repo，先讓使用者確認。

---

## 9. 第九批：新格位底圖（資料夾 7_新格位，優先於舊的 gears_board／gears_pad_*）

直向 2D 格位改成近方形，讓守備卡與攻擊卡同尺寸、不被左右卡遮住。詳見 `7_新格位/格位v2_規格.md`、`格位圖_直向2D.png`。

| 新檔 | 尺寸 | 用途 | 取代 |
|---|---|---|---|
| g2_board.webp | 1200×1280 | 棋盤外框（`.plane` 底） | gears_board.webp（直向用） |
| g2_pad_m.webp | 450×454 | 同仁格位 `.zone.mz` | gears_pad_m.webp |
| g2_pad_s.webp | 450×454 | 魔陷格位 `.zone.sz` | gears_pad_s.webp |
| g2_pad_p.webp | 220×300 | 牌組／休假／辭退槽 `.pile` | gears_pad_p.webp |

牌堆位置：對手在左上（由左：牌組、休假、辭退），我方在右下（由左：辭退、休假、牌組），點對稱。齒輪管線裝飾在右上與左下，不佔牌堆槽。

### 待做（給 Gemini）
11. 把 `zone2.css` 貼到 style.css 最後（只作用於直向 `body.port`）。
12. app.js 約 325–328 行：`zr.width / 1.14` 改 `/ 1.5`；守備的 `.8` 改 `1`。
13. style.css 約 100、651 行的 `enterd` 動畫終點 `scale(.8)` 改 `scale(1)`。
14. 格位底圖換成 `g2_pad_*`，棋盤換成 `g2_board`；注意卡面要在底圖上層。
15. 測試：402×874 五格全守備、攻守混排、人偶立繪位置；橫向與桌面版不受影響。
16. 不要直接推正式 2D repo，先給使用者確認。
