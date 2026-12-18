// 讀 raw.json（瀏覽器抓下來、已初步解析的課程）→ 補上課時段、課程類別 → 寫 data.json
// 🔴 空的產出＝失敗：課程數 0 或缺關鍵欄位直接中止
import fs from 'node:fs';

const raw = JSON.parse(fs.readFileSync(new URL('./raw.json', import.meta.url), 'utf8'));
if (!Array.isArray(raw.courses) || raw.courses.length === 0) { console.error('raw.json 沒有課程，中止'); process.exit(1); }

const CATS = [
  ['語言', /日文|日語|英文|英語|韓文|韓語|多益|TOEIC|西班牙|德文|德語|法文|法語|越南|泰語|華語|N[1-5]/i],
  ['AI／電腦', /AI|人工智慧|ChatGPT|GPT|生成式|Python|程式|Excel|Office|Word|PowerPoint|大數據|數據|資料分析|電腦|網頁|App|雲端|資安|Power ?BI|自動化|ERP|Arduino|物聯網|IoT|數位|軟體|機器學習|LLM|Agent|Copilot|Gemini/i],
  ['設計／影音', /設計|Photoshop|Illustrator|影片|剪輯|攝影|影音|3D|動畫|繪|插畫|UI|UX|Canva|美術|AutoCAD|CAD|SketchUp|視覺|配音|Podcast/i],
  ['行銷／電商', /行銷|社群|電商|直播|品牌|廣告|自媒體|銷售|業務|網購|SEO|文案|客服|門市|零售|會展/i],
  ['管理／財會', /管理|領導|會計|財務|稅|人資|人力資源|專案|簿記|記帳|勞動法|職安|ISO|品質|主管|ESG|永續|碳|淨零|土地|精實|生產|工作教導|工作改善|理財|保險|不動產|貿易|物流|供應鏈|採購|法律|法規|溝通|簡報/i],
  ['餐飲烘焙', /烘焙|餐飲|廚|料理|咖啡|調酒|飲料|甜點|麵包|中餐|西餐|蛋糕|茶|點心|丙級.*(?:食|餐)|蔬食|便當|飲食/],
  ['美業／照護', /美容|美髮|美甲|美睫|彩妝|芳療|按摩|紋繡|護膚|照顧|照服|長照|月子|保母|托育|產後|紓壓|身體|健康|運動|瑜珈|體適能|整體造型|髮型|推拿|整復/],
  ['技術／工程', /電機|機械|CNC|焊|水電|冷凍|空調|汽車|機車|電工|PLC|配電|維修|建築|室內|裝修|木工|無人機|堆高機|起重|模具|半導體|電子|光電|製程|工業|檢測|自動控制|太陽能|儲能|電動|車輛|鉗工|測量|消防|鏟裝|繩索|飛行器|BIM|醫療器材|安規|EMC|綠能|大樓事務|製藥|生技/i],
  ['手作／文創', /花藝|手作|皮革|編織|文創|陶|飾品|園藝|拼布|刺繡|金工|香氛|蠟燭|植栽|擬真花|鞋|開版/],
];
function category(c) {
  const hay = c.n + ' ' + (c.skills || []).join(' ');
  for (const [k, re] of CATS) if (re.test(c.n)) return k;
  for (const [k, re] of CATS) if (re.test(hay)) return k;
  return '其他';
}
// 一堂課可屬於多類（例：AI 行銷班同時算 AI 與行銷）；只看課名，避免技能欄雜訊
function categories(c) {
  const hit = CATS.filter(([, re]) => re.test(c.n)).map(([k]) => k);
  return hit.length ? hit : [category(c)];
}

// 上課時間字串 → 平日晚上 / 平日白天 / 週六 / 週日
const WD = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };
function slots(sch) {
  const s = (sch || '').replace(/（[^）]*）|\([^)]*\)/g, ' '); // 去掉「(12/25停課)」這種括號備註
  const out = new Set();
  // 逐段：每段 = 一組星期 + 後面跟著的時間
  const re = /(?:每週|週|星期|禮拜)([一二三四五六日天、,，及與和至到~～\-]+)|(\d{1,2})[:：]\d{2}/g;
  let days = [], pending = false, m;
  while ((m = re.exec(s))) {
    if (m[1]) {
      const g = m[1]; const d = [];
      const rng = g.match(/([一二三四五六日天])\s*[至到~～\-]\s*([一二三四五六日天])/);
      if (rng) { for (let i = WD[rng[1]]; i <= WD[rng[2]]; i++) d.push(i); }
      for (const ch of g) if (WD[ch]) d.push(WD[ch]);
      // 「週一、週三 19:00」連續寫法：上一組星期還沒配到時間就合併
      days = pending ? days.concat(d) : d; pending = true;
    } else if (m[2] != null) {
      const h = +m[2];
      for (const d of days) {
        if (d === 6) out.add('sat'); else if (d === 7) out.add('sun');
        else out.add(h >= 17 ? 'wkn' : 'wkd');
      }
      pending = false;
    }
  }
  return [...out].sort((a, b) => ['wkd', 'wkn', 'sat', 'sun'].indexOf(a) - ['wkd', 'wkn', 'sat', 'sun'].indexOf(b));
}

const ST = { '招生中': '招生中', '接受以備取身份報名': '可備取', '尚未開始招生': '未開放' };
const courses = raw.courses.map(c => ({
  ...c,
  sch: /^訓練期限/.test(c.sch || '') ? '' : c.sch,
  st: ST[c.stRaw] || (c.stRaw ? c.stRaw : '招生中'),
  slots: slots(/^訓練期限/.test(c.sch || '') ? '' : c.sch),
  cat: category(c),
  cats: categories(c),
}));

const bad = courses.filter(c => !c.n || !c.city || !c.ts || !c.se);
if (bad.length) { console.error('缺關鍵欄位：', bad.map(c => c.id).join(',')); process.exit(1); }

const noSlot = courses.filter(c => !c.slots.length);
const stat = k => courses.reduce((m, c) => { [].concat(c[k]).forEach(v => m[v] = (m[v] || 0) + 1); return m; }, {});
const OUT = process.env.OUT || new URL('./site/data.json', import.meta.url);
fs.writeFileSync(OUT, JSON.stringify({ updated: raw.updated, fetchedAt: raw.fetchedAt || new Date().toISOString(), source: 'https://ojt.wda.gov.tw/ClassSearch', courses }));
console.log('課程', courses.length, '｜狀態', JSON.stringify(stat('st')));
console.log('類別', JSON.stringify(stat('cat')));
console.log('時段', JSON.stringify(stat('slots')), '｜沒判出時段', noSlot.length, noSlot.map(c => c.id + ':' + c.sch).slice(0, 15).join('\n'));
console.log('縣市', JSON.stringify(stat('city')));
