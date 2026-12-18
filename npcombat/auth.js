// 🔴 2026-12-18 上鎖第二段：LIFF 登入後，拿 LINE 的登入證明去 combat-auth 換「資料庫身分證」。
//    資料庫從此認得是誰在操作（學員只看得到自己的名單本、只有管理員能改管理員名單…），前端說的不算。
//    每頁在 liff.getProfile() 之後呼叫一次 await combatSignIn(sb)。身分證約 1 小時，supabase-js 會自己續。
//    sb 建立時要加 COMBAT_AUTH_OPT（不存進瀏覽器：換人用同一支手機也不會帶到上一個人的身分）。
const COMBAT_AUTH_OPT = { persistSession: false, autoRefreshToken: true, storageKey: 'npcombat-auth' };
// 過渡期（舊權限還開著）＝false：換證失敗只記錄、頁面照舊；全部頁面驗過、收掉 anon 那天改成 true
const COMBAT_AUTH_HARD = true;   // 2026-12-18 09:0x 收掉 anon 同時改 true
async function combatSignIn(sb) {
  try { await combatSignIn_(sb); } catch (e) { console.warn('combat-auth', e); if (COMBAT_AUTH_HARD) throw e; }
}
async function combatSignIn_(sb) {
  const at = window.liff && liff.getAccessToken && liff.getAccessToken();
  if (!at) throw new Error('LINE 登入狀態不見了，請關掉頁面、從 LINE 重新打開');
  let d = {};
  for (let i = 0; i < 2; i++) {          // 網路抖一下就再試一次
    try {
      const r = await fetch('https://nsgqsopqlkhayuefdout.supabase.co/functions/v1/combat-auth', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ access_token: at }) });
      d = await r.json();
      if (d.ok) break;
    } catch (e) { d = { ok: false, error: e.message }; }
  }
  if (!d.ok) throw new Error('身分驗證沒過（' + (d.error || '網路') + '），請關掉頁面、從 LINE 重新打開');
  const { error } = await sb.auth.setSession({ access_token: d.session.access_token, refresh_token: d.session.refresh_token });
  if (error) throw error;
}
