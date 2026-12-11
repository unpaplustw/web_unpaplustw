# -*- coding: utf-8 -*-
"""像素勳章產生器 v2（64×64 格）：外框顏色＝第幾階，中間圖案＝哪一種認證。
2026-11-27 24 格樣張定版型；2026-12-09 麥克風改偶數寬置中；
2026-12-11 Randoph「像素徽章顆粒度太大了，難道不能在做細一點嗎」→ 改 64 格（圖案座標仍用 48 格空間寫、畫時放大），
圖案改成用形狀畫（圓、圓角方塊、線段）再落到格子上，外圈加光影與鉚釘。
用法：python3 make_badges.py [輸出資料夾] → selfpos_1.svg（自我定位・銅）、system_1.svg（制度通・銅；銀 system_2＝進階、金 system_3＝高階，開放時再產）、locked.svg（預留）
"""
import math, os, sys
N = 64; K = N / 48; CX, CY = 24.0, 25.5   # 形狀座標一律用 48 格空間寫，畫的時候換算成 N 格（K＝放大倍數）
OUT = '#2d2a24'; CREAM = '#fbf3dc'; CREAM_HI = '#fffaf0'; CREAM_LO = '#efe2c2'
TIERS = [('銅', '#eab27c', '#c07f45', '#7e4a22'), ('銀', '#f4f6f8', '#b4bcc6', '#6f7883'), ('金', '#f9e59a', '#d9b03a', '#8f6f08'),
         ('白金', '#eafcf9', '#9fd6d1', '#4a918d'), ('鑽石', '#e8f3ff', '#86bdf5', '#3a6fbd')]
LOCK = ('預留', '#f1eee8', '#cfcabf', '#9a958a')

def seg_d(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay; L = vx * vx + vy * vy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * vx + (py - ay) * vy) / L))
    return math.hypot(px - ax - t * vx, py - ay - t * vy)
def rrect(px, py, x0, y0, x1, y1, r):   # 圓角方塊
    qx = max(x0 + r - px, 0, px - (x1 - r)); qy = max(y0 + r - py, 0, py - (y1 - r))
    return math.hypot(qx, qy) <= r
class Canvas:
    def __init__(s): s.g = {}; s.sc = 1.0     # sc：圖案縮放（以徽章中心為準），外框不受影響
    def fill(s, fn, c):
        for y in range(N):
            for x in range(N):
                px, py = (x + .5) / K, (y + .5) / K
                if fn(CX + (px - CX) / s.sc, CY + (py - CY) / s.sc): s.g[(x, y)] = c
    def svg(s):
        rects = ''
        for y in range(N):
            x = 0
            while x < N:
                c = s.g.get((x, y))
                if c is None: x += 1; continue
                w = 1
                while s.g.get((x + w, y)) == c: w += 1
                rects += f'<rect x="{x}" y="{y}" width="{w}" height="1" fill="{c}"/>'; x += w
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N} {N}" shape-rendering="crispEdges">{rects}</svg>'

def medal(cv, pal, tier, ribbon=True):
    name, lt, md, dk = pal
    if ribbon:   # 掛帶：深藍－橘－深藍（預留用灰色），外框
        cols = ['#2f4a6d', '#c9784f', '#2f4a6d'] if pal is not LOCK else [md, lt, md]
        cv.fill(lambda x, y: 17.4 <= x < 30.6 and 0 <= y < 7.5, OUT)
        cv.fill(lambda x, y: 18.4 <= x < 29.6 and 1 <= y < 7.5, cols[0])
        cv.fill(lambda x, y: 21.6 <= x < 26.4 and 1 <= y < 7.5, cols[1])
    def ringc(px, py):
        dx, dy = px - CX, py - CY; d = math.hypot(dx, dy)
        if d >= 20.6: return None
        if d >= 19.4: return OUT
        if d >= 17.0:
            t = (-dx - dy) / (d * 1.4142)          # 左上亮、右下暗
            return lt if t > .3 else (dk if t < -.45 else md)
        if d >= 16.1: return dk
        if d >= 15.2: return OUT
        t = (-dx - dy) / max(d, .1) / 1.4142
        return CREAM_HI if (d > 11.8 and t > .55) else (CREAM_LO if (d > 12.6 and t < -.6) else CREAM)
    for y in range(N):
        for x in range(N):
            c = ringc((x + .5) / K, (y + .5) / K)
            if c: cv.g[(x, y)] = c
    for k in range(12):   # 外圈鉚釘
        a = k * math.pi / 6
        rx, ry = CX + 18.2 * math.cos(a), CY + 18.2 * math.sin(a)
        cv.fill(lambda px, py, rx=rx, ry=ry: math.hypot(px - rx, py - ry) <= .8, lt if math.sin(a) + math.cos(a) < 0 else dk)
    if tier >= 3:   # 白金、鑽石：框外十字閃光
        for sx, sy in ((41.5, 7.5), (6.5, 42.5)):
            cv.fill(lambda x, y, sx=sx, sy=sy: (abs(x - sx) < .5 and abs(y - sy) < 2.5) or (abs(y - sy) < .5 and abs(x - sx) < 2.5), md)

def mic(cv):
    W, L = '#ffffff', '#a89a80'
    cv.fill(lambda x, y: seg_d(x, y, 24, 22.5, 24, 22.5) <= 7.6 and y >= 22.5, OUT)            # 托架 U 形外緣
    cv.fill(lambda x, y: seg_d(x, y, 24, 22.5, 24, 22.5) <= 6.2 and y >= 22.5, CREAM)
    cv.fill(lambda x, y: abs(x - 24) > 6.2 and abs(x - 24) <= 7.6 and 19 <= y <= 22.5, OUT)   # 托架兩側往上
    cv.fill(lambda x, y: rrect(x, y, 18.5, 10, 29.5, 27, 5.5), OUT)                            # 麥克風頭
    cv.fill(lambda x, y: rrect(x, y, 19.8, 11.3, 28.2, 25.7, 4.3), W)
    for gy in (15, 18, 21, 24):                                                                  # 網格
        cv.fill(lambda x, y, gy=gy: gy <= y < gy + 1 and rrect(x, y, 20.8, 12, 27.2, 25, 3.6), L)
    cv.fill(lambda x, y: 21.6 <= x <= 22.6 and 13 <= y <= 17 and rrect(x, y, 19.8, 11.3, 28.2, 25.7, 4.3), '#ffffff')
    cv.fill(lambda x, y: 22.6 <= x <= 25.4 and 30 <= y <= 34, OUT)                              # 立桿
    cv.fill(lambda x, y: rrect(x, y, 18, 33.5, 30, 36.5, 1.4), OUT)                             # 底座

def tree(cv):   # 雙軌：你（橘）往下分左右兩邊（深藍）
    def person(cx, cy, body):
        cv.fill(lambda x, y: y <= cy + 6.4 and math.hypot(x - cx, y - (cy + 6.4)) <= 5.4, OUT)        # 肩膀外框
        cv.fill(lambda x, y: y <= cy + 5.4 and math.hypot(x - cx, y - (cy + 6.4)) <= 4.3, body)
        cv.fill(lambda x, y: math.hypot(x - cx, y - (cy - 1)) <= 3.4, OUT)                             # 頭
        cv.fill(lambda x, y: math.hypot(x - cx, y - (cy - 1)) <= 2.4, '#f3d2ae')
    line = lambda ax, ay, bx, by: cv.fill(lambda x, y: seg_d(x, y, ax, ay, bx, by) <= 1.0, OUT)
    line(24, 18.6, 24, 22); line(16, 22, 32, 22); line(16, 22, 16, 24.6); line(32, 22, 32, 24.6)
    person(24, 12.4, '#c9784f')
    person(16, 28.2, '#2f4a6d')
    person(32, 28.2, '#2f4a6d')

def qmark(cv, ink='#8f8a7f'):
    cv.fill(lambda x, y: 4.2 <= math.hypot(x - 24, y - 18) <= 6.6 and not (x < 24 and y > 18.5) , ink)
    cv.fill(lambda x, y: 22.6 <= x <= 25.4 and 23 <= y <= 28.5, ink)
    cv.fill(lambda x, y: abs(x - 24) <= 1.5 and 31 <= y <= 34, ink)

SAFE = 12.6   # 圖案離中心最遠不能超過這個距離（內框在 15.2，留 2.6 格空隙；2026-12-11 Randoph：「可以不要超過原框嗎」）
def reach(icon):   # 圖案畫在空白畫布上，量最遠一格離中心多遠（48 格空間）
    cv = Canvas(); icon(cv)
    return max(math.hypot((x + .5) / K - CX, (y + .5) / K - CY) for (x, y) in cv.g)
def build(pal, tier, icon, **kw):
    cv = Canvas(); medal(cv, pal, tier, **kw)
    cv.sc = min(1.0, SAFE / reach(icon)); icon(cv); cv.sc = 1.0
    return cv.svg()
if __name__ == '__main__':
    here = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
    for fn, svg in (('selfpos_1.svg', build(TIERS[0], 0, mic)), ('system_1.svg', build(TIERS[0], 0, tree)),
                    ('locked.svg', build(LOCK, 0, qmark))):
        open(os.path.join(here, fn), 'w').write(svg); print('ok', fn)
