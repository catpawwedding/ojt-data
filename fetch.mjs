// 從勞動部在職訓練網抓「產業人才投資方案」目前開放的全部課程 → raw.json
// 用法：node fetch.mjs        （單線、每筆間隔 1 秒，別並行打官網）
// 🔴 抓到 0 筆或解析失敗太多直接中止，不寫空檔
import fs from 'node:fs';

const BASE = 'https://ojt.wda.gov.tw';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
let COOKIE = {};
const ck = () => Object.entries(COOKIE).map(([k, v]) => k + '=' + v).join('; ');
async function req(path, body, extra = {}) {
  const r = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET', redirect: 'manual',
    headers: { 'User-Agent': UA, 'Cookie': ck(), 'Referer': BASE + '/ClassSearch', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } : {}), ...extra },
    body: body ? new URLSearchParams(body) : undefined,
  });
  for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); COOKIE[kv.slice(0, i)] = kv.slice(i + 1); }
  return { status: r.status, text: await r.text() };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tokenOf = h => (h.match(/'__SECURITY_FORM_ID__'\);\s*\$\(el\)\.attr\('value', '([^']+)'/) || [])[1];
const strip = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
  .replace(/<br\s*\/?>|<\/(p|div|tr|td|th|li|h\d|span|label|dd|dt)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/[ \t\r ]+/g, ' ').replace(/\n\s*\n+/g, '\n');

// 1) 清單：計畫課程列表 → 產投，每頁全部
async function list() {
  const p0 = await req('/PlanClassSearch'); const tok = tokenOf(p0.text);
  if (!tok) throw new Error('拿不到表單 token');
  const p1 = await req('/PlanClassSearch', { 'Form.PlanType': '1', 'Form.ABILITYS': '', __SECURITY_FORM_ID__: tok });
  const total = +(p1.text.match(/search-pager-mark">(\d+)</) || [])[1];
  const rid = (p1.text.match(/name="rid"[^>]*value="([^"]*)"/) || [])[1] || '';
  let html = p1.text;
  if (total > 10) {
    const all = await req('/PlanClassSearch', { rid, p: `1-0-${total}`, psize: '0', IsFirst: 'N', TPLANID: '28', PlanType: '1' }, { 'X-Requested-With': 'XMLHttpRequest' });
    // 換頁 AJAX 回的是 {"Result":"<tr>…"}
    try { const j = JSON.parse(all.text); if (j.Result) html = j.Result; } catch { console.error('一次抓全部失敗，只拿到第一頁'); }
  }
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(m => m[0]).filter(r => /showclassdetail\(/.test(r));
  const out = rows.map(r => {
    const td = [...r.matchAll(/<td[\s\S]*?<\/td>/g)].map(m => strip(m[0]).trim().replace(/\s+/g, ' '));
    return { id: (r.match(/showclassdetail\(\s*1\s*,\s*'N'\s*,\s*(\d+)/) || [])[1], stRaw: td[9] || '' };
  }).filter(o => o.id);
  return { total, tok, out };
}

// 2) 詳情頁 → 欄位
const roc = s => { const m = String(s).match(/(\d{2,3})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/); if (!m) return ''; return (+m[1] + 1911) + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') + (m[4] ? ' ' + m[4].padStart(2, '0') + ':' + m[5] : ''); };
const num = s => +(String(s).replace(/[^\d]/g, '') || 0);
function parse(id, t) {
  const a = t.indexOf('訓練單位：'), b = t.indexOf('\n上課日期\n');
  t = t.slice(a, b > a ? b : a + 6000);
  const L = t.split('\n').map(s => s.trim()).filter(Boolean);
  const after = lab => { const i = L.findIndex(s => s.replace(/\s/g, '').startsWith(lab)); if (i < 0) return ''; const rest = L[i].slice(L[i].indexOf('：') + 1).trim(); return rest || L[i + 1] || ''; };
  let addrA = after('學科場地地址：'), addrB = after('術科場地地址：');
  if (/^術科場地地址/.test(addrA)) addrA = ''; if (/^聯絡人|^開啟Google/.test(addrB)) addrB = '';
  const addr = (addrA || addrB).replace(/^\d{3,6}/, '').trim();
  const city = after('縣市別：').trim();
  let dist = ''; const dm = addr.split(city)[1]; if (dm) { const m = dm.match(/^(.{1,3}?[區鎮鄉市])/); if (m) dist = m[1]; }
  const nameRaw = after('課程名稱：'); const mm = nameRaw.match(/\(([^()]*)\)\s*$/); const mtxt = mm ? mm[1] : '';
  const mode = /混成|實體\+|實體＋/.test(mtxt) ? '混成' : /遠距|線上|視訊/.test(mtxt) ? '遠距' : '實體';
  const n = nameRaw.replace(/\([^()]*(課程|遠距|混成)[^()]*\)\s*$/, '').trim();
  const fee = t.match(/學員負擔：\s*([\d,]+)/), gov = t.match(/政府負擔：\s*([\d,]+)/);
  const si = L.findIndex(s => s.replace(/\s/g, '').startsWith('報名日期'));
  const tp = after('預定訓練起訖日期：').split('~');
  const ki = L.findIndex(s => s.replace(/\s/g, '').startsWith('專長能力'));
  const skills = []; if (ki >= 0) for (let i = ki + 1; i < L.length; i++) { if (/^(教學方法|招訓方式|遴選方式|是否為|備註|課程大綱)/.test(L[i])) break; const m = L[i].match(/^(.{2,30}?)\s*：/); if (m) skills.push(m[1].trim()); }
  return {
    id: +id, n, org: after('訓練單位：'), city, dist, addr, mode, plan: after('所屬計畫：'),
    cap: num(after('每班人數')), enr: num(after('已報名人數：')), views: num(after('瀏覽人次：')), hrs: num(after('訓練時數')),
    self: fee ? num(fee[1]) : 0, gov: gov ? num(gov[1]) : 0,
    su: roc(L[si + 1] || ''), se: roc(L[si + 2] || ''), ts: roc(tp[0]), te: roc(tp[1] || ''),
    sch: after('上課時間：').replace(/\s+/g, ' ').trim(), skills: [...new Set(skills)].slice(0, 6), tel: after('電話：'),
  };
}

const ONLY = process.argv[2]; // 測試用：node fetch.mjs 173253
const { total, tok, out } = await list();
console.log('官網合計', total, '｜清單抓到', out.length);
if (!out.length) { console.error('清單 0 筆，中止'); process.exit(1); }
const ids = ONLY ? out.filter(o => o.id === ONLY) : out;
const courses = [], fails = [];
for (const [i, o] of ids.entries()) {
  try {
    const d = await req('/ClassSearch/Detail', { useCache: '2', PlanType: '1', ProvideLocation: 'N', OCID: o.id, __SECURITY_FORM_ID__: tok });
    const c = parse(o.id, strip(d.text));
    if (d.status !== 200 || !c.n || !c.city) throw new Error('status ' + d.status);
    c.stRaw = o.stRaw; courses.push(c);
  } catch (e) { fails.push(o.id + ' ' + e.message); }
  if ((i + 1) % 20 === 0) console.log(i + 1, '/', ids.length);
  await sleep(1000);
}
console.log('成功', courses.length, '失敗', fails.length, fails.slice(0, 5));
if (ONLY) { console.log(JSON.stringify(courses[0], null, 1)); process.exit(0); }
if (courses.length < out.length * 0.9) { console.error('失敗太多，不覆蓋 raw.json'); process.exit(1); }
const n = new Date(); const tw = new Date(n.getTime() + 8 * 3600e3); // 用台灣日期（VM 跑 UTC）
fs.writeFileSync(new URL('./raw.json', import.meta.url), JSON.stringify({ updated: `${tw.getUTCFullYear() - 1911}/${tw.getUTCMonth() + 1}/${tw.getUTCDate()}`, fetchedAt: n.toISOString(), courses }));
console.log('已寫 raw.json');
