#!/usr/bin/env python3
"""產生 sw.js 裡的素材清單（檔名 → 內容雜湊）。

每次推上 GitHub 前都要執行一次：
    python3 tools/build_sw.py
有改過的檔案雜湊才會變，玩家手機只會重新下載那些檔案。
"""
import hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = ('.webp', '.png', '.jpg', '.mp3', '.js', '.css', '.html', '.webmanifest', '.woff2', '.glb')
SKIP = {'sw.js'}

def main():
    files = {}
    for name in sorted(os.listdir(ROOT)):
        p = os.path.join(ROOT, name)
        if not os.path.isfile(p) or name in SKIP or not name.endswith(EXT):
            continue
        with open(p, 'rb') as f:
            files[name] = hashlib.md5(f.read()).hexdigest()[:10]
    sw = os.path.join(ROOT, 'sw.js')
    src = open(sw, encoding='utf-8').read()
    body = 'const FILES = ' + json.dumps(files, ensure_ascii=False, separators=(',', ':')) + ';'
    new, n = re.subn(r'/\*FILES\*/.*?/\*END\*/', '/*FILES*/' + body + '/*END*/', src, flags=re.S)
    if n != 1:
        sys.exit('sw.js 找不到 /*FILES*/ … /*END*/ 標記')
    if new != src:
        open(sw, 'w', encoding='utf-8').write(new)
    print('sw.js：%d 個檔案' % len(files))

if __name__ == '__main__':
    main()
