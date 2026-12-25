// 首頁的會員入口（右上角）：用 LINE 登入 → 查自己的會員狀態 → 沒註冊過就在這一頁直接填註冊表。
// 流程（2026-11-12 定）：登入後後台查不到這個人、或查得到但還沒申請過 → 首頁直接跳出註冊表；
//   不離開首頁、不用先加團隊 LINE、不選團隊（沒有團隊的人進中央待審，團隊歸屬審核時再處理）。
// 所有讀寫都走「會員閘道」member-gate（伺服器拿 LIFF access token 問 LINE 驗明正身），前端說了不算。
//
// 網址參數：?member=1＝一進來就打開自己的卡（官方帳號「開通會員」「會員卡」從舊會員中心轉過來用）；?oa=@團隊＝記來源官方帳號
// 預覽（不用登入、不寫資料）：網址加 #preview-member=none｜0｜pending｜rejected｜1｜2（VVIP）
//   none＝後台沒有這個人　0＝有列但沒申請過　1111111＝預覽裡「已有人登記」的編號　2712399＝預覽裡族譜登記成「陳大華」的編號（測提醒）
import { MEMBER } from './data.js';

const GATE = 'https://nsgqsopqlkhayuefdout.supabase.co/functions/v1/member-gate';
const LATER_KEY = 'aplus-reg-later';   // 按過「先逛逛」：之後進站不再自動跳註冊表（右上角按鈕還在）
const OTHER = '__other__';
// 註冊新版（2026-12-26 Randoph 定）：電話與「平常是誰在帶你」必填、推薦人與 CFC 不必填、多「我換了 LINE」。上線前只在網址帶 v2 時出現
const V2 = /[#&]v2\b/.test(location.hash);
const MSG = {
  bad_code: '會員編號是 7 位數字，請再檢查一次',
  bad_name: '請填姓名',
  name_not_zh: '姓名請用中文填寫（不能有英文字母或數字）',
  bad_birthday: '請選生日',
  bad_gender: '請選性別',
  bad_cfc: '請選你的 CFC',
  bad_peak: '請選或填離你最近的高峰或成就',
  bad_sponsor_name: '請填推薦人的姓名',
  bad_phone: '請填手機號碼，09 開頭共 10 碼',
  bad_guide: '請填平常帶你的人的姓名',
  bad_sponsor_code: '推薦人會員編號是 7 位數字；不知道可以空著',
};
// 等級名稱（2026-11-17 Randoph 定）：level 0＝訪客、1＝VIP（綠佳利會員，其他團隊）、2＝VVIP（自己團隊 A Plus）。數字照舊，只改叫法
const LV_LABEL = (lv) => V2 ? (lv >= 1 ? '會員' : '訪客') : (lv >= 2 ? 'VVIP' : lv >= 1 ? 'VIP' : '訪客');
const PREVIEW = {
  none: null,
  0: { name: 'LINE 暱稱', level: 0, ai_credits: 30, status: 'visitor' },
  pending: { name: '王小明', level: 0, ai_credits: 30, status: 'pending', code: '2712345', cfc: '林甘霖、楊牧潔', peak_leader: '游育杰', sponsor_name: '游育杰' },
  rejected: { name: '王小明', level: 0, ai_credits: 30, status: 'rejected', code: '2712345', birthday: '1968-03-09', gender: 'male',
    cfc: '林甘霖、楊牧潔', peak_leader: '游育杰', sponsor_name: '游育杰' },
  1: { name: '預覽會員', level: 1, ai_credits: 80, status: 'member', code: '2712345' },
  2: { name: '預覽會員', level: 2, ai_credits: 80, status: 'member', code: '2712345' },
};

function loadScript(src) {
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = fail; document.head.append(s); });
}
const pad = (n) => String(n).padStart(2, '0');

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
    if (body.fn === 'reg_options') return { ok: true, data: { cfcs: [{ label: '林甘霖、楊牧潔', leaders: ['張憶文', '林甘霖', '楊牧潔', '游育杰'] }, { label: '楊敬豪、林珊合', leaders: ['林珊合', '楊敬豪'] }] } };
    if (body.fn === 'reg_sponsor') return { ok: true, data: { name: { 2675630: '游育杰', 2712399: '陳大華' }[a.p_code] || null } };
    if (body.fn === 'register_member2') {
      if (a.p_code === '1111111' && !a.p_coop) return { ok: true, data: { ok: false, error: 'code_taken' } };
      mockMember = { name: a.p_name, level: 0, ai_credits: 30, status: 'pending', code: a.p_code + (a.p_coop ? 'B' : ''),
        cfc: a.p_cfc, peak_leader: a.p_peak, sponsor_name: a.p_sponsor_name, coop_pending: Boolean(a.p_coop) };
      return { ok: true, data: { ok: true, coop: Boolean(a.p_coop) } };
    }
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
      peaksReq = gate({ action: 'register', fn: 'reg_options' }).then((d) => d.data?.cfcs || [])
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
    btn.replaceChildren();
    const known = member && (member.status === 'member' || member.status === 'pending');
    if (known) {
      if (profile?.pictureUrl) { const img = el('img', 'member-pic'); img.src = profile.pictureUrl; img.alt = ''; btn.append(img); }
      btn.append(el('span', 'member-name', member.name || profile?.displayName || '會員'),
        member.status === 'member' ? el('span', 'member-vip', LV_LABEL(member.level ?? 0)) : el('span', 'member-vip member-wait', '審核中'));
    } else if (logged() && member !== undefined) {
      btn.append(el('span', 'member-name', '註冊成為會員'));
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

  /* ---------- 會員卡／審核中 ---------- */
  function memberCard() {
    const wrap = el('div', 'simple');
    wrap.append(el('h2', 'card-title', member.name || profile?.displayName || '會員'));
    const dl = el('dl', 'port');
    dl.append(el('dt', '', '等級'), el('dd', '', LV_LABEL(member.level ?? 0)), el('dt', '', 'AI 點數'), el('dd', '', `${member.ai_credits ?? 0} 點`));
    if (member.code) dl.append(el('dt', '', '會員編號'), el('dd', '', String(member.code).slice(0, 7)));
    wrap.append(dl);
    if ((member.level ?? 0) >= 1) {   // 會員專區入口（2026-11-22 補：月計劃表、名單本、我的組織）；用 liff.line.me 讓 LINE 裡點了留在 LINE、不用再登入
      const go = el('a', 'button zone-go', '📅 進入會員專區'); go.href = 'https://liff.line.me/2009692859-os7J0TTa';
      wrap.append(el('p', 'simple-line', '計劃表、名單本、我的組織都在這裡。'), go);
    }
    if (canLogout()) { const row = el('div', 'card-buttons reg-actions'); row.append(logoutButton()); wrap.append(row); }
    return wrap;
  }
  function pendingCard() {
    const wrap = el('div', 'simple');
    if (V2) {
      wrap.append(el('h2', 'card-title', member.line_change ? '已收到，等我們確認' : '申請已送出'), el('p', 'simple-line', member.line_change
        ? '我們會打你「原本留的電話」確認是本人。確認後，你原本的資料會全部移到這個 LINE，不用重填。' : '團隊確認後就會通過，這張卡會自動變成正式會員，不用再填一次。'));
      const dl = el('dl', 'port');
      for (const [k, v] of [['會員編號', String(member.code || '').slice(0, 7)], ['姓名', member.name], ['電話', member.phone], ['平常帶你的人', member.guide], ['推薦人', member.sponsor_name]]) if (v) dl.append(el('dt', '', k), el('dd', '', v));
      wrap.append(dl);
      if (member.coop_pending) wrap.append(el('p', 'note', '共同經營・待確認'));
      if (canLogout()) { const row = el('div', 'card-buttons reg-actions'); row.append(logoutButton()); wrap.append(row); }
      return wrap;
    }
    wrap.append(el('h2', 'card-title', '申請已送出'),
      el('p', 'simple-line', '團隊確認後就會通過，這張卡會自動變成正式會員，不用再填一次。'));
    const dl = el('dl', 'port');
    dl.append(el('dt', '', '會員編號'), el('dd', '', String(member.code || '').slice(0, 7)),
      el('dt', '', '姓名'), el('dd', '', member.name || ''),
      el('dt', '', 'CFC'), el('dd', '', member.cfc || ''),
      el('dt', '', '最近的高峰或成就'), el('dd', '', member.peak_leader || ''),
      el('dt', '', '推薦人'), el('dd', '', member.sponsor_name || ''));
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

  async function regCard() {
    const peaks = await loadPeaks();
    const old = member?.status === 'rejected' ? member : {};   // 被退回：把上次填的帶回來改
    const form = el('form', 'simple reg'); form.noValidate = true;
    form.append(el('h2', 'card-title', '註冊成為會員'),
      el('p', 'simple-line', old.status ? '上次的申請被退回了。請檢查下面的資料，改好再送出一次。' : '填好送出，團隊確認後就會通過。'));

    // 會員編號、姓名
    const fCode = input('reg-code', { inputMode: 'numeric', maxLength: 7, placeholder: '7 位數字', autocomplete: 'off', value: String(old.code || '').slice(0, 7) });
    const fName = input('reg-name', { maxLength: 40, placeholder: '中文姓名（跟會員證一樣）', autocomplete: 'name', value: old.name || '' });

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

    // 2026-12-13 改（Randoph）：選 CFC → 推薦人姓名 → 離你最近的高峰或成就；不問推薦人編號，後台用姓名＋最近那位交叉比對接族譜
    const cfcs = peaks || [];
    const fCfcOther = input('reg-cfc-other', { maxLength: 40, placeholder: '你的 CFC 姓名' });
    const fPeakOther = input('reg-peak-other', { maxLength: 40, placeholder: '高峰或成就的姓名' });
    let fCfc = null, fPeak = null;
    const cfcBox = el('div', 'reg-stack'), peakBox = el('div', 'reg-stack');
    const leadersOf = () => (cfcs.find((c) => c.label === fCfc?.value)?.leaders || []);
    function fillPeaks(keep) {
      const list = leadersOf();
      peakBox.replaceChildren();
      if (V2 || !list.length) { fPeak = null; fPeakOther.hidden = false; if (keep) fPeakOther.value = keep; peakBox.append(fPeakOther); return; }
      fPeak = select('reg-peak', '請選擇', [...list.map((n) => [n, n]), [OTHER, '不在名單上（自己填）']]);
      fPeak.addEventListener('change', () => { fPeakOther.hidden = fPeak.value !== OTHER; if (fPeak.value === OTHER) fPeakOther.focus(); });
      if (keep) { fPeak.value = list.includes(keep) ? keep : OTHER; if (fPeak.value === OTHER) fPeakOther.value = keep; }
      fPeakOther.hidden = fPeak.value !== OTHER;
      peakBox.append(fPeak, fPeakOther);
    }
    if (cfcs.length) {
      fCfc = select('reg-cfc', '請選擇', [...cfcs.map((c) => [c.label, c.label]), [OTHER, '其他團隊（自己填）']]);
      fCfc.addEventListener('change', () => {
        fCfcOther.hidden = fCfc.value !== OTHER; if (fCfc.value === OTHER) fCfcOther.focus();
        fillPeaks(fPeak && fPeak.value && fPeak.value !== OTHER ? fPeak.value : fPeakOther.value.trim());
      });
      if (old.cfc) { fCfc.value = cfcs.some((c) => c.label === old.cfc) ? old.cfc : OTHER; if (fCfc.value === OTHER) fCfcOther.value = old.cfc; }
      fCfcOther.hidden = fCfc.value !== OTHER;
      cfcBox.append(fCfc, fCfcOther);
    } else {
      fCfcOther.value = old.cfc || '';
      cfcBox.append(fCfcOther);
    }
    fillPeaks(old.peak_leader || '');
    if (V2) { fPeakOther.placeholder = '他的姓名'; fPeakOther.id = 'reg-peak'; }
    const cField = field('您的 CFC', !V2, cfcBox, V2 ? '不知道可以跳過' : '不確定的話，問介紹你的人');
    cField.querySelector('.reg-label').htmlFor = fCfc ? 'reg-cfc' : 'reg-cfc-other';
    const fSn = input('reg-sn', { maxLength: 40, placeholder: '推薦人的姓名', autocomplete: 'off', value: old.sponsor_name || '' });
    const fPhone = input('reg-phone', { type: 'tel', inputMode: 'numeric', maxLength: 13, placeholder: '09 開頭，共 10 碼', autocomplete: 'tel', value: old.phone || '' });
    const fSc = input('reg-sc', { inputMode: 'numeric', maxLength: 7, placeholder: '7 位數字', autocomplete: 'off', value: old.sponsor_code || '' });
    const sField = field('推薦人姓名', !V2, fSn, V2 ? '介紹你加入的人' : '介紹你加入的人，填姓名就好');
    const pField = V2 ? field('平常是誰在帶你？', true, peakBox, '填他的全名，不用加「老師」「姊」') : field('離你最近的高峰或成就', true, peakBox, '往上數，第一位是高峰或成就的人；推薦人自己就是的話選他');
    pField.querySelector('.reg-label').htmlFor = 'reg-peak';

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
    if (V2) {
      coopYes.className = 'button button-sub'; coopRow.prepend(lineYes); coopRow.classList.add('reg-col');
      coopBox.append(el('p', '', '這個會員編號已經有人登記了。你是哪一種？'), coopRow);
    } else coopBox.append(el('p', '', '這個會員編號已經有人登記了。如果你們是共同經營（兩個人共用這個編號），請按下面按鈕，團隊確認後就會通過。'), coopRow);
    const send = el('button', 'button', '送出'); send.type = 'submit';
    const skip = el('button', 'button button-sub', '先逛逛'); skip.type = 'button';
    const actions = el('div', 'card-buttons reg-actions'); actions.append(send, skip);
    if (canLogout()) actions.append(logoutButton());

    const codeField = field('會員編號', true, fCode); codeField.append(codeMsg);
    if (V2) {
      const fast = el('div', 'reg-fast');
      fast.append(el('p', 'reg-fast-h', '⚡ 下面填了，會加速通過'), sField, field('推薦人會員編號', false, fSc, '不知道可以空著'), cField);
      form.append(codeField, field('姓名', true, fName), field('手機號碼', true, fPhone, '換手機或帳號有問題時，用來聯絡你'), bField, field('性別', true, chips), pField, fast, err, coopBox, actions);
    } else form.append(codeField, field('姓名', true, fName), bField, field('性別', true, chips), cField, sField, pField, err, coopBox, actions);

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
      if (V2) {
        const phone = fPhone.value.replace(/\D/g, ''), guide = fPeakOther.value.trim(), sc = fSc.value.trim();
        if (!/^09\d{8}$/.test(phone)) return fail(MSG.bad_phone, fPhone);
        if (!guide) return fail(MSG.bad_guide, fPeakOther);
        if (sc && !/^\d{7}$/.test(sc)) return fail(MSG.bad_sponsor_code, fSc);
        const c = fCfc ? (fCfc.value === OTHER ? fCfcOther.value.trim() : fCfc.value) : fCfcOther.value.trim();
        return post('register_member3', { p_code: code, p_name: name, p_phone: phone, p_birthday: `${y}-${pad(mo)}-${pad(d)}`, p_gender: gender, p_guide: guide,
          p_sponsor_name: fSn.value.trim() || null, p_sponsor_code: sc || null, p_cfc: c || null, p_mode: coop === 'line' ? 'line' : coop ? 'coop' : null, p_oa: param('oa') });
      }
      let cfc = fCfc ? fCfc.value : OTHER;
      if (!cfc) return fail(MSG.bad_cfc, fCfc);
      if (cfc === OTHER) { cfc = fCfcOther.value.trim(); if (!cfc) return fail('請填你的 CFC 姓名', fCfcOther); }
      const sn = fSn.value.trim();
      if (!sn) return fail(MSG.bad_sponsor_name, fSn);
      let peak = fPeak ? fPeak.value : OTHER;
      if (!peak) return fail(MSG.bad_peak, fPeak);
      if (peak === OTHER) { peak = fPeakOther.value.trim(); if (!peak) return fail('請填高峰或成就的姓名', fPeakOther); }

      return post('register_member2', {
          p_code: code, p_name: name, p_birthday: `${y}-${pad(mo)}-${pad(d)}`, p_gender: gender, p_cfc: cfc, p_peak: peak,
          p_sponsor_name: sn, p_coop: Boolean(coop), p_oa: param('oa') });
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
          if (param('member')) window.liff.login({ redirectUri: location.href.split('#')[0] });   // 從「開通會員」來的：直接登入
          return;
        }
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
