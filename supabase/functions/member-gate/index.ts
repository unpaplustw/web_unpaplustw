// 會員閘道（member-gate）：全站「誰在操作」由這裡驗證，前端說了不算。
// 做法沿用 analyze-product：前端交 LIFF access token → 問 LINE 這是不是我們頻道發的、是哪個人 → 才用這個身分做事。
// （access token 會被 LIFF 自動續期；idToken 約 1 小時就過期，不用它。見 wiki 工具庫/LINE.md）
//
// 目前的動作：
//   me       → 回傳自己的會員資料與狀態（visitor／pending／rejected／member；查不到列＝null；不含電話 email）
//   academy  → 環球致富學院的 9 支函式（白名單），身分欄一律換成驗證過的 userId，前端傳的不算
//              （2026-11-10 起學院不單獨上鎖：VIP1 以上直接進，沒有申請、審核、特批、停權）
//   admin    → 會員中心後台的 9 支函式（白名單，同上）；能不能做由 DB 授權表 admin_grants 判斷
//   register → 首頁註冊表的 3 支函式（白名單，同上）；頭像由這裡用 LINE 驗過的帶入，前端傳的不算（2026-12-22 舊 register_member 退場）
//   sutra    → 藏經閣的 1 支函式（白名單，同上）；內容放 DB 的 sutra_items，網頁原始碼裡沒有
//   zone     → 會員專區（/members/，2026-11-21）的函式（白名單，同上）：計劃表行動分數、本月目標、名單本、我的組織；
//              誰能看／改由 DB 判斷（本人、族譜上線看、代填授權改），這裡只負責「你是誰」
// 之後要加的（發通行證、加點數…）都在這裡加 action，敏感動作一律只走這支。
import { createClient } from 'jsr:@supabase/supabase-js@2';

const LINE_CHANNEL_ID = '2009692859'; // 全站 LIFF 共用的 LINE Login channel
const ALLOW_ORIGINS = ['https://unpaplus.com.tw', 'http://localhost:8767'];
const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

type Spec = { id: string; args: string[]; pic?: string };

// 學院通道：fn → 身分參數名、允許前端帶的其他參數（其餘一律丟掉）
const ACADEMY: Record<string, Spec> = {
  get_academy_context:      { id: 'p_line_user_id',  args: [] },                        // 能不能進：ok／not_member
  get_academy_lesson:       { id: 'p_line_user_id',  args: ['p_lesson_id'] },
  get_academy_starter:     { id: 'p_line_user_id',  args: [] },                        // 培訓計劃（原新手村）17 堂＋自己的進度
  get_academy_system:       { id: 'p_line_user_id',  args: [] },                        // 制度介紹：各階（初階…）＋自己的進度（2026-12-11）
  log_academy_progress:     { id: 'p_line_user_id',  args: ['p_lesson_id', 'p_pct'] },  // 看到幾成（>=90 算看過）
  academy_exam_status:      { id: 'p_line_user_id',  args: ['p_exam'] },                // 小考：考過沒、最高分（2026-12-11）
  academy_exam_start:       { id: 'p_line_user_id',  args: ['p_exam'] },                // 小考：抽 20 題（不含答案）
  academy_exam_answer:      { id: 'p_line_user_id',  args: ['p_attempt', 'p_qid', 'p_ans'] }, // 小考：答一題、馬上對答案（答過就鎖）
  academy_exam_submit:      { id: 'p_line_user_id',  args: ['p_attempt', 'p_answers'] }, // 小考：交卷改分，及格 DB 自動發徽章
};

// 會員中心後台（/members/admin/）：權限由 DB 的 admin_can() 照授權表判斷，這裡只負責「你是誰」
const ADMIN: Record<string, Spec> = {
  admin_whoami:       { id: 'p_caller_line_id', args: [] },
  admin_list_members2: { id: 'p_caller_line_id', args: ['p_status'] },            // 2026-12-26：三種關係、缺哪些資料、換 LINE 申請
  admin_approve2:     { id: 'p_caller_line_id', args: ['p_member_id', 'p_team'] },
  admin_line_change:  { id: 'p_caller_line_id', args: ['p_request_id', 'p_ok'] },       // 換 LINE：打電話確認後才按
  admin_set_team:     { id: 'p_caller_line_id', args: ['p_member_id', 'p_team'] },
  admin_set_leader_team: { id: 'p_caller_line_id', args: ['p_member_code', 'p_team'] }, // 他帶進來的新會員算哪一種
  admin_set_disabled: { id: 'p_caller_line_id', args: ['p_member_id', 'p_on'] },        // 帳號被盜先停用
  admin_reject:       { id: 'p_caller_line_id', args: ['p_member_id'] },
  admin_list_grants:  { id: 'p_caller_line_id', args: [] },
  admin_set_grant:    { id: 'p_caller_line_id', args: ['p_member_id', 'p_action', 'p_scope_type', 'p_scope_id', 'p_on'] },
  admin_list_lineage: { id: 'p_caller_line_id', args: ['p_filter'] },   // 族譜（中央／manage_peaks 權）
  admin_save_lineage: { id: 'p_caller_line_id', args: ['p_member_code', 'p_name', 'p_sponsor_code', 'p_sponsor_name', 'p_peak_core'] },
  admin_events_list:  { id: 'p_caller_line_id', args: [] },                     // 近期活動（中央，2026-11-23）
  admin_event_save:   { id: 'p_caller_line_id', args: ['p_id', 'p_day', 'p_time', 'p_kind', 'p_title', 'p_place', 'p_link'] },
  admin_event_cancel: { id: 'p_caller_line_id', args: ['p_id', 'p_on'] },
  admin_events_open_until: { id: 'p_caller_line_id', args: ['p_grp', 'p_until'] },   // 活動：某一區開放到哪一天（2026-12-23）
  admin_event_open:   { id: 'p_caller_line_id', args: ['p_id', 'p_flag'] },             // 活動：單獨先開／先藏
  admin_set_admin:    { id: 'p_caller_line_id', args: ['p_member_id', 'p_on'] },        // 設／取消管理員（只有中央；會員中心＋實戰班共用，2026-12-24）
  admin_rename:       { id: 'p_caller_line_id', args: ['p_member_id', 'p_name'] },   // 待審改中文姓名（2026-12-08）
  admin_honor_find:   { id: 'p_caller_line_id', args: ['p_q'] },                       // 位階：找人（2026-12-11；12-18 補回，v21 漏掉）
  admin_honor_save:   { id: 'p_caller_line_id', args: ['p_member_code', 'p_bc', 'p_honor', 'p_ym'] },
  admin_honor_revoke: { id: 'p_caller_line_id', args: ['p_id'] },
};
// 首頁註冊（2026-11-12）：登入後後台查不到、或還沒申請過 → 首頁直接填表；不用先加團隊 OA
const REGISTER: Record<string, Spec> = {
  reg_options:     { id: 'p_line_user_id', args: [] },                 // CFC 各組＋各組領袖下拉（2026-12-13 起）
  reg_sponsor:     { id: 'p_line_user_id', args: ['p_code'] },         // 推薦人編號 → 族譜姓名
  // 2026-12-26 會員開通：電話與帶領人必填、推薦人與 CFC 選填；p_mode＝null／coop（共同經營）／line（換了 LINE，送申請給管理員打電話確認）
  register_member3: { id: 'p_line_user_id', pic: 'p_picture_url',
                     args: ['p_code', 'p_name', 'p_phone', 'p_birthday', 'p_gender', 'p_guide', 'p_sponsor_name', 'p_sponsor_code', 'p_cfc', 'p_mode', 'p_oa'] },
};
// 藏經閣（/sutra/，2026-11-12）：心法內容只給 VIP1 以上；能不能看由 DB 的 get_sutra() 判斷（跟學院同一條規則）
const SUTRA: Record<string, Spec> = {
  get_sutra: { id: 'p_line_user_id', args: [] },
};
// 會員專區（/members/，2026-11-21）：p_member_id 空＝自己；看別人要是族譜下線，改別人要代填授權（DB 的 zone_can_view／zone_can_edit）
const ZONE: Record<string, Spec> = {
  plan_get:       { id: 'p_line_user_id', args: ['p_member_id', 'p_from'] },
  act_save_day:   { id: 'p_line_user_id', args: ['p_member_id', 'p_day', 'p_meet', 'p_invite', 'p_present', 'p_seminar'] },  // 行動分數：認識／邀約／溝通本／說明會（2026-12-18 換掉舊的時數 plan_save_day）
  plan_save_goal: { id: 'p_line_user_id', args: ['p_member_id', 'p_goal', 'p_meeting'] },
  book_list:      { id: 'p_line_user_id', args: ['p_member_id'] },
  book_add:       { id: 'p_line_user_id', args: ['p_member_id', 'p_name'] },
  book_move:      { id: 'p_line_user_id', args: ['p_contact_id', 'p_to'] },
  book_rename:    { id: 'p_line_user_id', args: ['p_contact_id', 'p_name'] },
  book_hide:      { id: 'p_line_user_id', args: ['p_contact_id'] },     // 拿掉＝隱藏，不刪
  zone_org:       { id: 'p_line_user_id', args: [] },                  // 我的組織：族譜下線＋本週行動分數＋名單本卡住數（2026-11-22；12-18 改分數）
  close_add:      { id: 'p_line_user_id', args: ['p_contact_id', 'p_code', 'p_sponsor_code', 'p_plan', 'p_size', 'p_product'] },  // 締結：會員編號、推薦人、方案、商品（2026-11-22）
  events_upcoming: { id: 'p_line_user_id', args: [] },                 // 近期活動：今天起 30 天（2026-11-23）
  zone_certs:     { id: 'p_line_user_id', args: ['p_member_id'] },     // 我的認證（2026-11-29；第一枚＝自我定位合格・銅）
  zone_honors:    { id: 'p_line_user_id', args: [] },                  // 我的榮譽（2026-12-11；12-18 補回，v21 漏掉）
  zone_fill_profile: { id: 'p_line_user_id', args: ['p_birthday', 'p_gender', 'p_phone', 'p_guide'] },   // 補資料：只補空的（2026-12-26）
  sp_get:         { id: 'p_line_user_id', args: [] },                  // 我的自我定位：讀自己的（2026-12-09）
  sp_save:        { id: 'p_line_user_id', args: ['p_beats', 'p_submit'] },  // 存草稿／送出（審核中不能改）
  sp_answer:      { id: 'p_line_user_id', args: ['p_answers'] },       // 回答回問 → 回到審核中
};
const CHANNELS: Record<string, Record<string, Spec>> = { academy: ACADEMY, admin: ADMIN, register: REGISTER, sutra: SUTRA, zone: ZONE };

function cors(req: Request) {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOW_ORIGINS.includes(o) ? o : ALLOW_ORIGINS[0],
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

// access token → 可信的 LINE 身分；驗不過回 null
async function verifyLine(accessToken: string) {
  const vr = await fetch('https://api.line.me/oauth2/v2.1/verify?access_token=' + encodeURIComponent(accessToken));
  const vd = await vr.json().catch(() => ({}));
  if (!vr.ok || String(vd.client_id) !== LINE_CHANNEL_ID || !(vd.expires_in > 0)) return null;
  const pr = await fetch('https://api.line.me/v2/profile', { headers: { Authorization: 'Bearer ' + accessToken } });
  const pd = await pr.json().catch(() => ({}));
  if (!pr.ok || !pd.userId) return null;
  return { userId: pd.userId as string, displayName: pd.displayName as string, pictureUrl: (pd.pictureUrl ?? null) as string | null };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { ok: false, error: 'method' }, 405);
  let body: { access_token?: string; action?: string; fn?: string; args?: Record<string, unknown> } = {};
  try { body = await req.json(); } catch { return json(req, { ok: false, error: 'bad_json' }, 400); }
  if (!body.access_token) return json(req, { ok: false, error: 'no_token' }, 401);

  const who = await verifyLine(body.access_token);
  if (!who) return json(req, { ok: false, error: 'invalid_token' }, 401);

  switch (body.action ?? 'me') {
    case 'me': {
      const { data, error } = await sb.rpc('get_member_card', { p_line_user_id: who.userId });
      if (error) return json(req, { ok: false, error: 'db' }, 500);
      const member = data && data.id ? {
        name: data.name, level: data.level ?? 0, ai_credits: data.ai_credits ?? 0, status: data.status,
        code: data.code, birthday: data.birthday, gender: data.gender, peak_leader: data.peak_leader,
        sponsor_code: data.sponsor_code, sponsor_name: data.sponsor_name, coop_pending: data.coop_pending, cfc: data.cfc,
        phone: data.phone, guide: data.guide, line_change: data.line_change ?? false, missing: data.missing ?? [],
      } : null;
      return json(req, { ok: true, profile: { displayName: who.displayName, pictureUrl: who.pictureUrl }, member });
    }
    case 'academy':
    case 'admin':
    case 'register':
    case 'zone':
    case 'sutra': {
      const list = CHANNELS[body.action], fn = body.fn ?? '';
      const spec = Object.hasOwn(list, fn) ? list[fn] : null;
      if (!spec) return json(req, { ok: false, error: 'unknown_fn' }, 400);
      const { data: off } = await sb.from('members').select('disabled_at').eq('line_user_id', who.userId).maybeSingle();
      if (off?.disabled_at) return json(req, { ok: false, error: 'disabled' }, 403);   // 停用中：什麼都不能做
      const params: Record<string, unknown> = { [spec.id]: who.userId };
      for (const k of spec.args) params[k] = body.args?.[k] ?? null;
      if (spec.pic) params[spec.pic] = who.pictureUrl;
      const { data, error } = await sb.rpc(fn, params);
      if (error) return json(req, { ok: false, error: 'db' }, 500);
      return json(req, { ok: true, data });
    }
    default:
      return json(req, { ok: false, error: 'unknown_action' }, 400);
  }
});
