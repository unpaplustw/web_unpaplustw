// 🐙 副總教練小章魚的載入畫面（2026-12-29 Randoph「還是出現還在加載中，但是用一個有趣的來呈現」）
//   宣言按掉後資料還沒到，以前會露出半成品、看起來像當掉。現在小章魚八隻腳＝八個真的步驟，做完一步亮一隻，全亮才進去。
//   🔴 載入快就不演：資料先到就直接收掉，不准為了動畫讓人多等。角色是原創像素圖（與影片 PixelOcto 同一隻）。
const OctoLoad = (() => {
  const BODY = ['.....RRRRRRR.....', '....RRRRRRRRR....', '...RRRRYYYRRRR...', '..RRRRRRRRRRRRRRR',
    '..OOOOOOOOOOOOO..', '.OOOOOOOOOOOOOOO.', '.OOOOOOOOOOOOOOO.', '.OOOWKOOOOOWKOOO.', '.OOOKKOOOOOKKOOO.',
    '.OPPOOOKOKOOOPPO.', '.OOOOOOOKOOOOOOO.', '..OOOOOOOOOOOOO..'];
  const COL = { R: '#c8232c', Y: '#ffd23f', O: '#f28334', K: '#2b1a12', W: '#ffffff', P: '#ff9f8f' };
  const TOTAL = 8, SLOW_MS = 10000;
  const px = (x, y, c) => `<rect x="${x}" y="${y}" width="1.03" height="1.03"${c ? ` fill="${c}"` : ''}/>`;
  const leg = i => { const x = 1 + i * 2, top = BODY.length;      // 兩個腳步輪流出現
    const f = dx => px(x, top) + px(x, top + 1) + px(x, top + 2) + px(x + dx, top + 3) + px(x + dx, top + 4);
    return `<g class="ol-leg"><g class="ol-f0">${f(-1)}</g><g class="ol-f1">${f(1)}</g></g>`; };
  const el = document.createElement('div');
  el.id = 'octoLoad'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<style>
    #octoLoad{position:fixed;inset:0;z-index:990;background:#f7f5f0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;touch-action:none}
    #octoLoad .ol-run{width:170px;animation:olRun 2.4s ease-in-out infinite alternate}
    #octoLoad svg{display:block;width:100%;animation:olHop .4s steps(2) infinite}
    #octoLoad .ol-leg{fill:#e2d8c6;transition:fill .2s}
    #octoLoad .ol-leg.on{fill:#f28334}
    #octoLoad .ol-f0{animation:olA .4s steps(1) infinite}
    #octoLoad .ol-f1{animation:olB .4s steps(1) infinite}
    #octoLoad .ol-say{font-size:26px;font-weight:700;line-height:1.5;color:#2d2a24;margin-top:30px;min-height:78px;word-break:keep-all;overflow-wrap:anywhere}
    #octoLoad .ol-n{font-size:20px;font-weight:700;color:#b8960c}
    #octoLoad .ol-re{display:none;width:100%;max-width:320px;margin-top:24px;padding:18px;border:0;border-radius:14px;background:#b8960c;color:#fff;font-size:20px;font-weight:700;font-family:inherit}
    @keyframes olRun{from{transform:translateX(-46px)}to{transform:translateX(46px)}}
    @keyframes olHop{0%{transform:translateY(0)}100%{transform:translateY(-8px)}}
    @keyframes olA{0%,100%{opacity:1}50%{opacity:0}}
    @keyframes olB{0%,100%{opacity:0}50%{opacity:1}}
    @media (prefers-reduced-motion:reduce){#octoLoad .ol-run,#octoLoad svg,#octoLoad .ol-f0,#octoLoad .ol-f1{animation:none}#octoLoad .ol-f1{opacity:0}}
  </style>
  <div class="ol-run"><svg viewBox="-0.5 -1 18 19" shape-rendering="crispEdges" aria-hidden="true">${
    BODY.map((r, y) => [...r].map((c, x) => c === '.' ? '' : px(x, y, COL[c])).join('')).join('')}${
    Array.from({ length: TOTAL }, (_, i) => leg(i)).join('')}</svg></div>
  <div class="ol-say"></div><div class="ol-n"></div>
  <button type="button" class="ol-re">🔄 重新整理</button>`;
  document.body.appendChild(el);
  const say = el.querySelector('.ol-say'), num = el.querySelector('.ol-n'), re = el.querySelector('.ol-re'), legs = el.querySelectorAll('.ol-leg');
  // 不用 reload()：網址若還掛著登入用的 ?code=… 會拿舊的授權碼再試一次而失敗
  re.onclick = () => location.replace(location.origin + location.pathname);
  let n = 0, over = false, seen = false, slow = false, timer = null;
  const text = t => { if (!slow) say.textContent = t; };
  const paint = () => { legs.forEach((g, i) => g.classList.toggle('on', i < n)); num.textContent = `${n} / ${TOTAL}`; };
  const hide = () => { over = true; clearTimeout(timer); el.remove(); };
  text('🐙 副總教練正在認人…'); paint();
  return {
    step(t) { if (over) return; n = Math.min(TOTAL, n + 1); paint(); if (t) text(t); },
    // 宣言按掉、真的看得到小章魚了，才開始算 10 秒
    seen() { if (over || seen) return; seen = true;
      timer = setTimeout(() => { text('🐙 網路有點塞車，我還在努力…'); slow = true; re.style.display = 'block'; }, SLOW_MS); },
    done() { if (over) return; if (!seen) { hide(); return; }
      over = true; clearTimeout(timer); n = TOTAL; paint(); slow = false; text('🐙 好了，出發！'); re.style.display = 'none'; setTimeout(hide, 350); },
    hide
  };
})();
