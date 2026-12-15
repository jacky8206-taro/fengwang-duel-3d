-- 封王決鬥 — 對戰紀錄新增對手（或電腦）牌組代碼欄位
-- 請於 Supabase Dashboard -> SQL Editor 貼上執行一次，即可讓「對手牌組／電腦牌組」代碼跨裝置雲端同步。
-- （未執行前遊戲亦會自動退回使用本機紀錄與回放資料，不影響戰績寫入與顯示）

alter table public.fw_matches
  add column if not exists opp_deck_code text;
