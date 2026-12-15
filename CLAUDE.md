# 封王決鬥 網站

- 遊戲有 Service Worker（sw.js），玩家手機會把素材存起來，只重新下載有改過的檔案。
- **每次推上 GitHub 前都要執行 `python3 tools/build_sw.py`**，更新 sw.js 裡的檔案雜湊清單；沒執行的話，改過的圖片或音效玩家會一直看到舊版。
- 新增素材檔放在根目錄即可，build_sw.py 會自動收進清單（webp、png、jpg、mp3、js、css、html）。
- 3D 盤面在 board3d.js（ES module，Three.js 放在 lib/three/，用 index.html 的 importmap 載入）。app.js 的 render()／play() 在 `D3()` 為真時呼叫 B3D，DOM 盤面仍會畫出來，只是隱藏，用來沿用點擊與選單流程。
- 房間對戰與 2D 版分開：PeerJS 前綴 fwduel3d-、公開房間 theme 欄位前綴「3d:」、觀戰頻道 fw3dspec:、Service Worker 快取 fw3d-*。帳號、牌組、設定與 2D 版共用（同網域、同 Supabase）。
