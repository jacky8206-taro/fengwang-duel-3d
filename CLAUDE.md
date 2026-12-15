# 封王決鬥 網站

- 遊戲有 Service Worker（sw.js），玩家手機會把素材存起來，只重新下載有改過的檔案。
- **每次推上 GitHub 前都要執行 `python3 tools/build_sw.py`**，更新 sw.js 裡的檔案雜湊清單；沒執行的話，改過的圖片或音效玩家會一直看到舊版。
- 新增素材檔放在根目錄即可，build_sw.py 會自動收進清單（webp、png、jpg、mp3、js、css、html）。
