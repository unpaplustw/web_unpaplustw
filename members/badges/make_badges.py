# -*- coding: utf-8 -*-
"""像素勳章產生器（24×24 格）：外框顏色＝第幾階，中間圖案＝哪一種認證。
2026-11-27 樣張定版型；2026-12-09 麥克風改成偶數寬 12 格對稱、垂直置中（Randoph：「麥克風好像歪歪的」）。
圓框中心落在兩格之間（x=12.0、y=12.5），所以圖案要偶數寬才不會偏半格。
用法：python3 make_badges.py  → 產 selfpos_1.svg（自我定位・銅）、sysbasic_1.svg（制度通・初階）
"""
import math, os
N = 24; CX, CY = 11.5, 13.0
OUT = '#2d2a24'
TIERS = [('銅', '#e0a46b', '#b8743d', '#7e4a22'), ('銀', '#eef1f4', '#b4bcc6', '#7a838e'), ('金', '#f7e08e', '#d9b03a', '#9c7a0a'),
         ('白金', '#e6faf7', '#9fd6d1', '#4f9a96'), ('鑽石', '#e3f1ff', '#86bdf5', '#3d74c4')]
# 預留徽章（2026-12-10 Randoph：獎盃點進去要有預留徽章）：灰色框＋問號，還沒開放的認證用
LOCK = ('預留', '#eeebe4', '#cfcabf', '#a29d92')
QMARK = ["....OOOO....",
         "...OO..OO...",
         "..OO....OO..",
         "........OO..",
         ".......OO...",
         "......OO....",
         ".....OO.....",
         ".....OO.....",
         "............",
         ".....OO.....",
         ".....OO....."]
MIC = ["....OOOO....",
       "...OWWWWO...",
       "...OWLLWO...",
       "...OWWWWO...",
       "...OWLLWO...",
       ".O.OWWWWO.O.",
       ".O..OOOO..O.",
       "..O......O..",
       "...OOOOOO...",
       ".....OO.....",
       "...OOOOOO..."]
TREE = ["....OOOO....",   # 制度通・初階（2026-12-11）：雙軌，一個人往下分左右兩邊（Randoph：不能用書本，不然每個都是書本）
        "....OWWO....",
        "....OWWO....",
        "....OOOO....",
        ".....OO.....",
        "..OOOOOOOO..",
        "..OO....OO..",
        "OOOOO..OOOOO",
        "OWWWO..OWWWO",
        "OWWWO..OWWWO",
        "OOOOO..OOOOO"]
def badge(t, icon, ox, oy, pal=None, ink=None):
    name, lt, md, dk = pal or TIERS[t]
    g = {}
    for y in range(N):
        for x in range(N):
            dx, dy = x - CX, y + 0.5 - CY
            d = math.hypot(dx, dy)
            if d < 10.6:
                if d >= 9.6: c = OUT
                elif d >= 8.8: c = lt if (dx + dy) < -3 else (dk if (dx + dy) > 3 else md)
                elif d >= 7.6: c = md
                elif d >= 6.8: c = dk
                else: c = '#fbf3dc'
                g[(x, y)] = c
    if t < 4:   # 掛帶（預留徽章用灰色掛帶）
        for y in range(0, 3):
            for x, c in ((8, '#2f4a6d'), (9, '#2f4a6d'), (10, '#c9784f'), (11, '#c9784f'), (12, '#c9784f'), (13, '#2f4a6d'), (14, '#2f4a6d')) if not pal else ((8, md), (9, md), (10, lt), (11, lt), (12, lt), (13, md), (14, md)):
                g[(x, y)] = OUT if x in (8, 14) or y == 0 else c
    for j, row in enumerate(icon):
        for i, ch in enumerate(row):
            if ch != '.': g[(ox + i, oy + j)] = {'O': ink or OUT, 'W': '#ffffff', 'L': '#a89a80'}[ch]
    if t >= 3:  # 白金、鑽石：框外十字閃光
        for cx, cy in ((20, 4), (3, 21)):
            for p in ((cx, cy - 1), (cx, cy + 1), (cx - 1, cy), (cx + 1, cy)): g[p] = md
            g[(cx, cy)] = '#ffffff'
    rects = ''
    for y in range(N):
        x = 0
        while x < N:
            c = g.get((x, y))
            if c is None: x += 1; continue
            w = 1
            while g.get((x + w, y)) == c: w += 1
            rects += f'<rect x="{x}" y="{y}" width="{w}" height="1" fill="{c}"/>'; x += w
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N} {N}" shape-rendering="crispEdges">{rects}</svg>'
if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    open(os.path.join(here, 'selfpos_1.svg'), 'w').write(badge(0, MIC, 6, 7)); print('ok selfpos_1.svg')
    open(os.path.join(here, 'locked.svg'), 'w').write(badge(0, QMARK, 6, 7, pal=LOCK, ink='#8f8a7f')); print('ok locked.svg')
    open(os.path.join(here, 'sysbasic_1.svg'), 'w').write(badge(0, TREE, 6, 7)); print('ok sysbasic_1.svg')
