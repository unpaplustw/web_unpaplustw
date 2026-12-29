// 首頁的會員入口（右上角）：用 LINE 登入 → 查自己的會員狀態 → 沒註冊過就在這一頁直接填註冊表。
// 流程（2026-11-12 定）：登入後後台查不到這個人、或查得到但還沒申請過 → 首頁直接跳出註冊表；
//   不離開首頁、不用先加團隊 LINE、不選團隊（沒有團隊的人進中央待審，團隊歸屬審核時再處理）。
// 所有讀寫都走「會員閘道」member-gate（伺服器拿 LIFF access token 問 LINE 驗明正身），前端說了不算。
//
// 網址參數：?member=1＝一進來就打開自己的卡（官方帳號「開通會員」「會員卡」從舊會員中心轉過來用）；?oa=@團隊＝記來源官方帳號
// 預覽（不用登入、不寫資料）：網址加 #preview-member=none｜0｜pending｜rejected｜1
//   none＝後台沒有這個人　0＝有列但沒申請過　1111111＝預覽裡「已有人登記」的編號　2712399＝預覽裡族譜登記成「陳大華」的編號（測提醒）
import { MEMBER } from './data.js';

const GATE = 'https://nsgqsopqlkhayuefdout.supabase.co/functions/v1/member-gate';
const LATER_KEY = 'aplus-reg-later';   // 按過「先逛逛」：之後進站不再自動跳註冊表（右上角按鈕還在）
const OTHER = '__other__';
const TRIED_KEY = 'aplus-login-tried';
// 會員開通（2026-12-26 Randoph 定）：來填的人本來就是綠佳利會員，是「開通官網」不是入會。組織只問兩件（同日再改）：介紹人姓名必填、編號選填（照綠佳利 App）、你上面最近的高峰領袖（選了自動帶出 CFC；存 members.guide）。不問「平常是誰在帶你」，會填到旁線；送出後會員編號不能改

const MSG = {
  bad_code: '會員編號是 7 位數字，請再檢查一次',
  bad_name: '請填姓名',
  name_not_zh: '姓名請用中文填寫（不能有英文字母或數字）',
  bad_birthday: '請選生日',
  bad_gender: '請選性別',
  disabled: '這個帳號暫停使用，請聯絡平常帶你的人',
  bad_phone: '請填手機號碼，09 開頭共 10 碼',
  bad_guide: '請選你上面最近的高峰領袖；不確定就問介紹人',
  bad_cfc: '領袖不在名單上，請再選您的 CFC；不知道就問介紹人',
  bad_sponsor_name: '請填介紹人姓名，照綠佳利 App 上寫的填',
  sponsor_self: '介紹人編號填成你自己的編號了，請看 App 上的「介紹人會員 ID」',
  bad_sponsor_code: '介紹人會員編號是 7 位數字；不知道可以空著',
};
// 前台一律只寫「會員」；系統／合作／一般 三種關係只有後台看得到（2026-12-26 Randoph 定，取代 VIP／VVIP）
const LV_LABEL = (lv) => (lv >= 1 ? '會員' : '訪客');
const PREVIEW = {
  none: null,
  0: { name: 'LINE 暱稱', level: 0, ai_credits: 30, status: 'visitor' },
  pending: { name: '範例會員', level: 0, ai_credits: 30, status: 'pending', code: '2712345', phone: '0912345678', guide: '張憶文', cfc: '林甘霖、楊牧潔', sponsor_name: '範例介紹人' },
  rejected: { name: '範例會員', level: 0, ai_credits: 30, status: 'rejected', code: '2712345', birthday: '1968-03-09', gender: 'male',
    phone: '0912345678', guide: '張憶文', cfc: '林甘霖、楊牧潔', sponsor_name: '範例介紹人', sponsor_code: '2700001' },
  1: { name: '預覽會員', level: 1, ai_credits: 80, status: 'member', code: '2712345' },

};

function loadScript(src) {
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
}
const pad = (n) => String(n).padStart(2, '0');

// 進學院／會員專區的按鈕（2026-12-29 Randoph：平板瀏覽器按了竟然跳到 LINE）：
// 在 LINE 裡 → LIFF 網址，免登入；瀏覽器已登入 → 站內網址，留在原地；瀏覽器沒登入 → LIFF 網址，按鈕先寫明會用 LINE 打開
const WEB_KEY = 'aplus-web-login';   // 瀏覽器登入過的記號，給沒載 LIFF 的介紹頁用
const ZONES = { academy: { web: '/academy/app.html', liff: 'https://liff.line.me/2009692859-wevHkClh', ask: '用 LINE 打開學院' },
  members: { web: '/members/', liff: 'https://liff.line.me/2009692859-os7J0TTa', ask: '用 LINE 打開會員專區' } };
const zoneBtns = new Set();
const inLine = () => { try { if (window.liff?.isInClient()) return true; } catch { /* 還沒載好 */ } return /\bLine\//i.test(navigator.userAgent); };
const webLogged = () => { try { return Boolean(window.liff?.isLoggedIn()); } catch { return false; } };
export function zoneButton(a, key, label) {
  const z = ZONES[key];
  const set = () => { const line = inLine(), ok = webLogged(); a.href = !line && ok ? z.web : z.liff; a.textContent = line || ok ? label : z.ask; };
  set(); a.addEventListener('click', set); zoneBtns.add(set);
  return a;
}

export function initMember({ openCard, el }) {
  const btn = document.getElementById('member-btn');
  const preview = (location.hash.match(/preview-member=(none|pending|rejected|\d)/) || [])[1];
  if (!MEMBER.liffId && !preview) return; // 首頁 LIFF 還沒建好：先不顯示，現在的首頁完全不受影響
  btn.hidden = false;

  let lineUserId = null, profile = null, member = undefined; // undefined＝還沒查；null＝後台沒有這個人
  let peaksReq = null;                                       // CFC 各組＋各組領袖（查過就留著；同時只查一次）
  let regForm = null;                                        // 正在填的註冊表：關掉再開、連按兩下都是同一張，打過的字不會不見
  let mockMember = preview ? PREVIEW[preview] : null;

  const param = (k) => new URLSearchParams(location.search).get(k);   // 要等 liff.init 之後才讀（LIFF 會先把參數包在 liff.state）
  const logged = () => Boolean(preview || lineUserId);
  const needReg = () => member === null || member?.status === 'visitor' || member?.status === 'rejected';
  const later = () => { try { return localStorage.getItem(LATER_KEY) === '1'; } catch { return false; } };

  /* ---------- 會員閘道 ---------- */
  function mock(body) {
    if (body.action === 'me') return { ok: true, member: mockMember };
    const a = body.args || {};
    if (body.fn === 'reg_options') return { ok: true, data: { cfcs: [{ label: '顏麗玉、游天貴', leaders: ['顏麗玉、游天貴', '李宥妍'] }, { label: '楊敬豪、林珊合', leaders: ['楊敬豪、林珊合'] }, { label: '林甘霖、楊牧潔', leaders: ['林甘霖、楊牧潔', '張憶文', '游育杰'] }], others: ['黃致豪'], other_cfc: { 黃致豪: '李美潤' } } };
    if (body.fn === 'reg_sponsor') return { ok: true, data: { name: { 2675630: '游育杰', 2712399: '陳大華' }[a.p_code] || null } };
    if (body.fn === 'register_member3') {
      if (a.p_code === '1111111' && !a.p_mode) return { ok: true, data: { ok: false, error: 'code_taken' } };
      mockMember = { name: a.p_name, level: 0, ai_credits: 30, status: 'pending', code: a.p_code, phone: a.p_phone, guide: a.p_guide, cfc: a.p_cfc,
        sponsor_name: a.p_sponsor_name, coop_pending: a.p_mode === 'coop', line_change: a.p_mode === 'line' };
      return { ok: true, data: { ok: true } };
    }
    return { ok: false };
  }
  async function gate(body) {
    if (preview) return mock(body);
    const res = await fetch(GATE, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: window.liff.getAccessToken(), ...body }) });
    const d = await res.json();
    if (!d.ok) {
      if (d.error === 'invalid_token' || d.error === 'no_token') expire();
      throw new Error(d.error || 'gate');
    }
    return d;
  }
  // LINE 登入過期：當成還沒登入，右上角變回「會員登入」，按了就重新登入（不然會卡在按了沒反應）
  function expire() {
    try { window.liff.logout(); } catch { /* 沒得登出也沒關係 */ }
    lineUserId = null; member = undefined; paint();
  }
  function loadPeaks() {
    if (!peaksReq) {
      peaksReq = gate({ action: 'register', fn: 'reg_options' }).then((d) => Object.assign(d.data?.cfcs || [], { others: d.data?.others || [], otherCfc: d.data?.other_cfc || {} }))
        .catch(() => { peaksReq = null; return null; });   // 沒載到：CFC 與最近的高峰都讓他自己填
    }
    return peaksReq;
  }
  async function lookup() {
    const d = await gate({ action: 'me' });
    if (d.profile) profile = { ...profile, ...d.profile };
    member = d.member;                       // null＝後台沒有這個人
  }

  /* ---------- 右上角按鈕 ---------- */
  function paint() {
    if (!preview) { try { if (webLogged()) localStorage.setItem(WEB_KEY, '1'); else localStorage.removeItem(WEB_KEY); } catch { /* 記不住就算了 */ } }
    zoneBtns.forEach((f) => f());
    btn.replaceChildren();
    const known = member && (member.status === 'member' || member.status === 'pending');
    if (known) {
      if (profile?.pictureUrl) { const img = el('img', 'member-pic'); img.src = profile.pictureUrl; img.alt = ''; btn.append(img); }
      btn.append(el('span', 'member-name', member.name || profile?.displayName || '會員'),
        member.status === 'member' ? el('span', 'member-vip', LV_LABEL(member.level ?? 0)) : el('span', 'member-vip member-wait', '審核中'));
    } else if (logged() && member !== undefined) {
      btn.append(el('span', 'member-name', '會員開通'));
    } else {
      btn.append(el('span', 'member-name', '會員登入'));
    }
  }

  function logoutButton() {
    const out = el('button', 'button button-sub', '登出'); out.type = 'button';
    out.addEventListener('click', () => { window.liff.logout(); location.reload(); });
    return out;
  }
  const canLogout = () => !preview && window.liff?.isLoggedIn?.();

  function loginCard() {
    const w = el('div', 'simple'), row = el('div', 'card-buttons'), go = el('button', 'button', '用 LINE 登入'); go.type = 'button';
    go.addEventListener('click', () => btn.click()); row.append(go);
    w.append(el('h2', 'card-title', '還沒登入'), el('p', 'simple-line', '請按這裡用 LINE 登入。如果一直登不進去，請關掉無痕模式再試一次。'), row);
    return w;
  }

  /* ---------- 會員卡／審核中 ---------- */
  function memberCard() {
    const wrap = el('div', 'simple');
    wrap.append(el('h2', 'card-title', member.name || profile?.displayName || '會員'));
    const dl = el('dl', 'port');
    dl.append(el('dt', '', '等級'), el('dd', '', LV_LABEL(member.level ?? 0)), el('dt', '', 'AI 點數'), el('dd', '', `${member.ai_credits ?? 0} 點`));
    if (member.code) dl.append(el('dt', '', '會員編號'), el('dd', '', String(member.code).slice(0, 7)));
    wrap.append(dl);
    if ((member.level ?? 0) >= 1) {   // 會員專區入口（2026-11-22 補：月計劃表、名單本、我的組織）；網址看人在哪裡決定，見 zoneButton
      const go = zoneButton(el('a', 'button zone-go'), 'members', '📅 進入會員專區');
      wrap.append(el('p', 'simple-line', '計劃表、名單本、我的組織都在這裡。'), go);
    }
    if (canLogout()) { const row = el('div', 'card-buttons reg-actions'); row.append(logoutButton()); wrap.append(row); }
    return wrap;
  }
  function pendingCard() {
    const wrap = el('div', 'simple');
    wrap.append(el('h2', 'card-title', member.line_change ? '已收到，等我們確認' : '申請已送出'), el('p', 'simple-line', member.line_change
      ? '我們會打你「原本留的電話」確認是本人。確認後，你原本的資料會全部移到這個 LINE，不用重填。' : '團隊確認後就會通過，這張卡會自動變成正式會員，不用再填一次。'));
    const dl = el('dl', 'port');
    for (const [k, v] of [['會員編號', String(member.code || '').slice(0, 7)], ['姓名', member.name], ['電話', member.phone], ['介紹人', member.sponsor_name], ['最近的高峰領袖', member.guide]]) if (v) dl.append(el('dt', '', k), el('dd', '', v));
    wrap.append(dl);
    if (member.coop_pending) wrap.append(el('p', 'note', '共同經營・待確認'));
    if (canLogout()) { const row = el('div', 'card-buttons reg-actions'); row.append(logoutButton()); wrap.append(row); }
    return wrap;
  }

  /* ---------- 註冊表 ---------- */
  function field(label, required, control, hint) {
    const box = el('div', 'reg-field');
    const lab = el(control.id ? 'label' : 'p', 'reg-label', label);
    lab.append(el('span', required ? 'reg-tag' : 'reg-tag reg-opt', required ? '必填' : '選填'));
    if (control.id) lab.htmlFor = control.id;
    box.append(lab, control);
    if (hint) box.append(el('p', 'reg-hint', hint));
    return box;
  }
  function input(id, props) { const i = el('input', 'reg-input'); i.id = id; i.type = 'text'; Object.assign(i, props); return i; }
  function select(id, first, options) {
    const s = el('select', 'reg-select'); s.id = id;
    const o0 = el('option', '', first); o0.value = ''; s.append(o0);
    for (const [value, text] of options) { const o = el('option', '', text); o.value = value; s.append(o); }
    return s;
  }

  // 沒有會員證，資料都在綠佳利 App（2026-12-26 Randoph）：教他打開哪裡看
  function whereBox() {
    const box = el('div', 'reg-where'), ol = el('ol');
    const step = (text, img) => { const li = el('li'); li.append(el('span', '', text)); if (img) { const m = el('img'); m.src = `/island/img/${img}`; m.alt = ''; m.width = m.height = 44; li.append(m); } ol.append(li); };
    step('打開手機裡的「NaturallyPlus」App', 'np-app.png');
    step('按右上角的 QR Code 圖示', 'np-qr.png');
    step('會員編號、介紹人都在這一頁，照著填');
    box.append(el('p', 'reg-fast-h', '📱 資料在哪裡看？'), ol);
    return box;
  }

  async function regCard() {
    const peaks = await loadPeaks();
    const old = member?.status === 'rejected' ? member : {};   // 被退回：把上次填的帶回來改
    const form = el('form', 'simple reg'); form.noValidate = true;
    form.append(el('h2', 'card-title', '會員開通'),
      el('p', 'simple-line', old.status ? '上次的申請被退回了。請檢查下面的資料，改好再送出一次。' : '你已經是綠佳利會員，照綠佳利 App 裡的資料填，確認後就能使用。'));
    form.append(whereBox());

    // 會員編號、姓名
    const fCode = input('reg-code', { inputMode: 'numeric', maxLength: 7, placeholder: '7 位數字', autocomplete: 'off', value: String(old.code || '').slice(0, 7) });
    const fName = input('reg-name', { maxLength: 40, placeholder: '中文姓名（跟 App 一樣）', autocomplete: 'name', value: old.name || '' });

    // 生日：年月日三格下拉（比月曆好選）
    const thisYear = new Date().getFullYear();
    const years = []; for (let y = thisYear; y >= 1925; y -= 1) years.push([String(y), `${y}（民國 ${y - 1911} 年）`]);
    const fY = select('reg-y', '年', years);
    const fM = select('reg-m', '月', Array.from({ length: 12 }, (_, i) => [String(i + 1), `${i + 1} 月`]));
    const fD = select('reg-d', '日', Array.from({ length: 31 }, (_, i) => [String(i + 1), `${i + 1} 日`]));
    fM.setAttribute('aria-label', '生日的月'); fD.setAttribute('aria-label', '生日的日');
    const bRow = el('div', 'reg-row'); bRow.append(fY, fM, fD);
    const bd = /^(\d{4})-(\d{2})-(\d{2})/.exec(old.birthday || '');
    if (bd) { fY.value = String(Number(bd[1])); fM.value = String(Number(bd[2])); fD.value = String(Number(bd[3])); }
    const bField = field('生日', true, bRow); bField.querySelector('.reg-label').htmlFor = 'reg-y';

    // 性別
    let gender = old.gender || '';
    const chips = el('div', 'reg-chips');
    const gBtn = [['male', '男'], ['female', '女']].map(([v, t]) => {
      const b = el('button', 'reg-chip', t); b.type = 'button'; b.setAttribute('aria-pressed', String(gender === v));
      b.addEventListener('click', () => { gender = v; gBtn.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
      chips.append(b); return b;
    });

    // 最近的高峰領袖：名單與順序照資料庫 reg_leader（Randoph 核定，夫妻一格）；選了就知道 CFC。不在名單上才自己寫、另外問 CFC
    const cfcs = peaks || [], others = peaks?.others || [], cfcOf = new Map();
    const fGuide = input('reg-guide', { maxLength: 40, placeholder: '領袖的姓名', autocomplete: 'off' });
    let fLead = null; const leadBox = el('div', 'reg-stack');
    if (cfcs.length) {
      fLead = select('reg-lead', '請選擇', []);
      const group = (label, names, cfc) => { const g = el('optgroup'); g.label = label; for (const n of names) { if (cfcOf.has(n)) continue; cfcOf.set(n, cfc); const o = el('option', '', n); o.value = n; g.append(o); } if (g.children.length) fLead.append(g); };
      for (const c of cfcs) group(`${c.label} 團隊`, c.leaders || [], c.label);
      group('其他團隊', others, '其他團隊');
      for (const n of others) if (peaks.otherCfc[n]) cfcOf.set(n, peaks.otherCfc[n]);
      const g = el('optgroup'); g.label = '找不到'; const o = el('option', '', '不在名單上（自己寫）'); o.value = OTHER; g.append(o); fLead.append(g);
      leadBox.append(fLead);
    }
    leadBox.append(fGuide);
    const fCfcOther = input('reg-cfc-other', { maxLength: 40, placeholder: '你的 CFC 姓名' });
    let fCfc = null; const cfcBox = el('div', 'reg-stack');
    if (cfcs.length) {
      fCfc = select('reg-cfc', '請選擇', [...cfcs.map((c) => [c.label, c.label]), [OTHER, '其他團隊（自己填）']]);
      fCfc.addEventListener('change', () => { fCfcOther.hidden = fCfc.value !== OTHER; if (fCfc.value === OTHER) fCfcOther.focus(); });
      cfcBox.append(fCfc);
    }
    cfcBox.append(fCfcOther);
    const lField = field('你上面最近的高峰領袖', true, leadBox, '從介紹人一直往上找，第一位高峰就是。教練、別線的老師不算；不確定就問介紹人');
    lField.querySelector('.reg-label').htmlFor = fLead ? 'reg-lead' : 'reg-guide';
    const cField = field('您的 CFC', true, cfcBox, '不知道就問介紹人');
    cField.querySelector('.reg-label').htmlFor = fCfc ? 'reg-cfc' : 'reg-cfc-other';
    const written = () => !fLead || fLead.value === OTHER;
    function showLead() { fGuide.hidden = !written(); cField.hidden = !written(); fCfcOther.hidden = Boolean(fCfc) && fCfc.value !== OTHER; }
    if (old.guide) { if (fLead) fLead.value = [...cfcOf.keys()].find((k) => k === old.guide || k.split('、').includes(old.guide)) || OTHER; if (written()) fGuide.value = old.guide; }
    if (old.cfc && written()) { if (fCfc) fCfc.value = cfcs.some((c) => c.label === old.cfc) ? old.cfc : OTHER; if (!fCfc || fCfc.value === OTHER) fCfcOther.value = old.cfc; }
    if (fLead) fLead.addEventListener('change', () => { showLead(); if (written()) fGuide.focus(); });
    showLead();
    const fPhone = input('reg-phone', { type: 'tel', inputMode: 'numeric', maxLength: 13, placeholder: '09 開頭，共 10 碼', autocomplete: 'tel', value: old.phone || '' });
    const fSn = input('reg-sn', { maxLength: 40, placeholder: '介紹人的姓名', autocomplete: 'off', value: old.sponsor_name || '' });
    const fSc = input('reg-sc', { inputMode: 'numeric', maxLength: 7, placeholder: '7 位數字', autocomplete: 'off', value: old.sponsor_code || '' });

    // 自己的編號：族譜已有這個編號、名字卻不一樣 → 當場提醒（2026-12-13，防打錯編號）
    const codeMsg = el('p', 'reg-hint reg-warn'); codeMsg.hidden = true; codeMsg.setAttribute('aria-live', 'polite');
    let codeAsked = '', codeName = null;
    function showCodeMsg() {
      const nm = fName.value.trim();
      codeMsg.hidden = !(codeName && nm && codeName !== nm);
      if (!codeMsg.hidden) codeMsg.textContent = `⚠️ 系統裡這個編號登記的是「${codeName}」，請確認編號沒有打錯`;
    }
    async function checkCode() {
      const code = fCode.value.trim();
      if (!/^\d{7}$/.test(code)) { codeName = null; codeAsked = ''; showCodeMsg(); return; }
      if (code === codeAsked) { showCodeMsg(); return; }
      codeAsked = code;
      try {
        const nm = (await gate({ action: 'register', fn: 'reg_sponsor', args: { p_code: code } })).data?.name || null;
        if (codeAsked !== code) return;
        codeName = nm; showCodeMsg();
      } catch { codeName = null; showCodeMsg(); }
    }
    fCode.addEventListener('input', checkCode);
    fName.addEventListener('input', showCodeMsg);
    if (old.code) checkCode();
    // 錯誤訊息、共同經營詢問、按鈕
    const err = el('p', 'reg-err'); err.hidden = true; err.setAttribute('role', 'alert');
    const coopBox = el('div', 'reg-coop'); coopBox.hidden = true;
    const coopYes = el('button', 'button', '我們是共同經營'); coopYes.type = 'button';
    const coopNo = el('button', 'button button-sub', '我再檢查一下編號'); coopNo.type = 'button';
    const coopRow = el('div', 'card-buttons'); coopRow.append(coopYes, coopNo);
    const lineYes = el('button', 'button', '我換了 LINE'); lineYes.type = 'button';
    coopYes.className = 'button button-sub'; coopRow.prepend(lineYes); coopRow.classList.add('reg-col');
    coopBox.append(el('p', '', '這個會員編號已經有人登記了。你是哪一種？'), coopRow);
    const send = el('button', 'button', '送出'); send.type = 'submit';
    const skip = el('button', 'button button-sub', '我還不是會員，先逛逛'); skip.type = 'button';
    const actions = el('div', 'card-buttons reg-actions'); actions.append(send, skip);
    if (canLogout()) actions.append(logoutButton());

    const codeField = field('會員編號', true, fCode, '照 App 上的 7 位數字，送出後不能改'); codeField.append(codeMsg);
    const fast = el('div', 'reg-fast');
    fast.append(el('p', 'reg-fast-h', '📱 介紹人，照 App 填'), field('介紹人姓名', true, fSn, '就是 App 上的「介紹人姓名」，寫公司名也照填'), field('介紹人會員編號', false, fSc, 'App 上的「介紹人會員 ID」，有填會更快通過'));
    form.append(codeField, field('姓名', true, fName), field('手機號碼', true, fPhone, '換手機或帳號有問題時，用來聯絡你'), bField, field('性別', true, chips),
      fast, lField, cField, err, coopBox, actions);

    const fail = (text, focus) => { err.textContent = text; err.hidden = false; (focus || err).scrollIntoView({ block: 'center' }); focus?.focus({ preventScroll: true }); };
    async function submit(coop) {
      err.hidden = true;
      const code = fCode.value.trim(), name = fName.value.trim();
      if (!/^\d{7}$/.test(code)) return fail(MSG.bad_code, fCode);
      if (!name) return fail(MSG.bad_name, fName);
      if (!/[\u4e00-\u9fff\u3400-\u4dbf]/.test(name) || /[A-Za-z0-9Ａ-Ｚａ-ｚ０-９]/.test(name)) return fail(MSG.name_not_zh, fName);   // 2026-12-08 一律中文（沒有海外服務）
      const y = Number(fY.value), mo = Number(fM.value), d = Number(fD.value);
      const day = new Date(y, mo - 1, d);
      if (!y || !mo || !d || day.getMonth() !== mo - 1 || day > new Date()) return fail(MSG.bad_birthday, !y ? fY : !mo ? fM : fD);
      if (!gender) return fail(MSG.bad_gender, gBtn[0]);
      const phone = fPhone.value.replace(/\D/g, ''), guide = (written() ? fGuide.value : fLead.value).trim(), sc = fSc.value.trim();
      if (!/^09\d{8}$/.test(phone)) return fail(MSG.bad_phone, fPhone);
      if (!fSn.value.trim()) return fail(MSG.bad_sponsor_name, fSn);
      if (sc && !/^\d{7}$/.test(sc)) return fail(MSG.bad_sponsor_code, fSc);
      if (sc === code) return fail(MSG.sponsor_self, fSc);
      if (!guide) return fail(MSG.bad_guide, written() && fLead ? fGuide : fLead || fGuide);
      const c = !written() ? cfcOf.get(guide) : fCfc ? (fCfc.value === OTHER ? fCfcOther.value.trim() : fCfc.value) : fCfcOther.value.trim();
      if (!c) return fail(MSG.bad_cfc, fCfc && fCfc.value !== OTHER ? fCfc : fCfcOther);
      post('register_member3', { p_code: code, p_name: name, p_phone: phone, p_birthday: `${y}-${pad(mo)}-${pad(d)}`, p_gender: gender, p_guide: guide,
        p_sponsor_name: fSn.value.trim(), p_sponsor_code: sc || null, p_cfc: c, p_mode: coop === 'line' ? 'line' : coop ? 'coop' : null, p_oa: param('oa') });
    }
    async function post(fn, args) {
      send.disabled = coopYes.disabled = lineYes.disabled = true; send.textContent = '送出中…';
      try {
        const r = (await gate({ action: 'register', fn, args })).data || {};
        if (r.ok || r.error === 'pending' || r.error === 'already_member') {   // 送出成功（或其實早就送過）→ 換成最新的卡
          regForm = null;
          await lookup(); paint(); openMine(); return;
        }
        if (r.error === 'code_taken') { coopBox.hidden = false; coopBox.scrollIntoView({ block: 'center' }); }
        else fail(MSG[r.error] || '送出失敗，請再試一次');
      } catch (e) {
        fail(/_token$/.test(e?.message || '') ? '登入過期了。請關掉這一頁重新打開，登入後再填一次' : '連線失敗，請再試一次');
      }
      send.disabled = coopYes.disabled = lineYes.disabled = false; send.textContent = '送出';
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); coopBox.hidden = true; submit(false); });
    coopYes.addEventListener('click', () => submit(true));
    lineYes.addEventListener('click', () => submit('line'));
    coopNo.addEventListener('click', () => { coopBox.hidden = true; fCode.focus(); });
    fCode.addEventListener('input', () => { coopBox.hidden = true; });
    skip.addEventListener('click', () => {
      try { localStorage.setItem(LATER_KEY, '1'); } catch { /* 無痕模式：下次還會跳 */ }
      document.getElementById('card-close').click();
    });
    return form;
  }

  /* ---------- 開哪一張 ---------- */
  async function openMine() {
    if (member?.status === 'member') return openCard(memberCard(), false);
    if (member?.status === 'pending') return openCard(pendingCard(), false);
    if (member?.status === 'disabled') { const w = el('div', 'simple'); w.append(el('h2', 'card-title', '這個帳號暫停使用'), el('p', 'simple-line', '請聯絡平常帶你的人，確認後就會恢復，資料都還在。')); return openCard(w, false); }
    const tour = document.getElementById('tour'); if (tour) tour.hidden = true;   // 註冊表優先，導覽下次再看
    if (!regForm) regForm = regCard();                       // 同一張表只建一次（連按、關掉再開都不重建）
    const form = await regForm;
    if (form.isConnected && !document.getElementById('card').hidden) return;   // 已經開著：不動它
    openCard(form, true);
  }

  btn.addEventListener('click', async () => {
    if (!logged()) { // 還沒登入：LINE 登入後會回到這一頁，沒註冊過的會直接看到註冊表
      if (!window.liff) return;
      window.liff.login({ redirectUri: location.href.split('#')[0] });
      return;
    }
    if (member === undefined) { try { await lookup(); paint(); } catch { return; } }
    openMine();
  });

  // 切回這一頁：重查狀態（審核通過了就自動換成會員卡）。填到一半的註冊表不動它。
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || preview || !lineUserId || member?.status === 'member') return;
    const before = member?.status;
    try { await lookup(); } catch { return; }
    paint();
    if (before === 'pending' && member?.status === 'member') openCard(memberCard(), false);
  });

  (async () => {
    paint();
    try {
      if (!preview) {
        await loadScript(MEMBER.liffSdk);
        await window.liff.init({ liffId: MEMBER.liffId });
        if (!window.liff.isLoggedIn()) {
          if (!param('member')) return;
          // 從「開通會員」來的：自動登入只試一次；沒成功（或這支手機不給記）就停下來讓他按，絕不來回跳（2026-12-26）
          let tried = true; try { tried = sessionStorage.getItem(TRIED_KEY) === '1'; sessionStorage.setItem(TRIED_KEY, '1'); } catch { /* 記不住：不自動登入 */ }
          if (!tried) window.liff.login({ redirectUri: location.href.split('#')[0] });
          else openCard(loginCard(), false);
          return;
        }
        try { sessionStorage.removeItem(TRIED_KEY); } catch { /* 沒得記就算了 */ }
        profile = await window.liff.getProfile();
        lineUserId = profile.userId;
      }
      await lookup();
    } catch (e) { console.warn('member', e); }
    paint();
    if (member === undefined) return;                       // 沒查成：不亂跳，按鈕再按一次會重查
    if (param('member')) openMine();
    else if (needReg() && !later()) openMine();             // 第一次進來、後台沒建檔 → 直接註冊
  })();
}
