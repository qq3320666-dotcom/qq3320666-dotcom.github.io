// 星星点灯 · 发布器网页版核心逻辑（从最新版 server.js 抽取，保证与本地版一致）
// 仅含纯 JS 逻辑，不含 Node fs / child_process。


// Gemini Developer API 免费层（Free Tier）文本模型清单与参考限额
// RPM=每分钟请求数，TPM=每分钟输入 token 数，RPD=每天请求数（太平洋时间午夜重置，按 GCP 项目统计）
// Google 已不再公开静态限额表，实际以 AI Studio 面板及 429 响应中的 quotaValue 为准
const FREE_MODELS = [
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', group: '轻量 · 高额度', rpm: 15, tpm: 250000, rpd: 500, note: '推荐默认：最快、每日 500 次，适合标题/摘要/标签/润色', recommended: true },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', group: '轻量 · 高额度', rpm: 15, tpm: 250000, rpd: 500, note: '上一代轻量模型，额度与 3.5 Flash-Lite 相同' },
  { id: 'gemini-3.1-flash-lite-preview', name: 'Gemini 3.1 Flash-Lite Preview', group: '轻量 · 高额度', rpm: 15, tpm: 250000, rpd: 500, note: '预览版轻量模型，额度同上' },
  { id: 'gemini-flash-lite-latest', name: 'Gemini Flash-Lite Latest', group: '轻量 · 高额度', rpm: 15, tpm: 250000, rpd: 500, note: '别名，自动指向最新 Flash-Lite' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: '最新最强 Flash，适合长文起草与深度润色，每天仅 20 次' },
  { id: 'gemini-3.7-flash', name: 'Gemini 3.7 Flash', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: '免费层排队可能较久，每天 20 次' },
  { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: '速度与质量平衡，每天 20 次' },
  { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: '上一代 Flash，每天 20 次' },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: 'Gemini 3 预览版，每天 20 次' },
  { id: 'gemini-flash-latest', name: 'Gemini Flash Latest', group: '标准 · 高质量', rpm: 5, tpm: 250000, rpd: 20, note: '别名，自动指向最新 Flash' },
];

// ---------- 收费层专属模型（免费层不可用，必须开通 Google AI Studio 付费层并绑卡） ----------
// 单价：美元 / 每 100 万 token（输出含思考 token），来源 https://ai.google.dev/gemini-api/docs/pricing
const PAID_MODELS = [
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', group: '付费专属 · 最强推理', tier: 'paid', inPrice: '$4.00', outPrice: '$20.00', note: '免费层不可用；最强推理，适合深度长文。每百万 token 输入 $4 / 输出 $20' },
  { id: 'gemini-4-neon', name: 'Gemini 4 Neon', group: '付费专属 · 前沿质量', tier: 'paid', inPrice: '$3.00', outPrice: '$15.00', note: '免费层不可用；前沿质量与速度兼顾。每百万 token 输入 $3 / 输出 $15' },
  { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview', group: '付费专属 · Pro 级', tier: 'paid', inPrice: '$2.00', outPrice: '$12.00', note: '免费层不可用；超过 20 万 token 提示为输入 $4 / 输出 $18。每百万 token 输入 $2 / 输出 $12' },
];
// 付费层价目表：包含免费模型在付费层的单价，便于对照「开通付费后会怎么收费」
const PAID_PRICE_TABLE = [
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', free: '不可用', inPrice: '$4.00', outPrice: '$20.00' },
  { id: 'gemini-4-neon', name: 'Gemini 4 Neon', free: '不可用', inPrice: '$3.00', outPrice: '$15.00' },
  { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro', free: '不可用', inPrice: '$2.00', outPrice: '$12.00' },
  { id: 'gemini-4-helium', name: 'Gemini 4 Helium', free: '有', inPrice: '$1.50', outPrice: '$7.50' },
  { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', free: '有', inPrice: '$1.50', outPrice: '$7.50' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', free: '有', inPrice: '$0.75', outPrice: '$3.75', note: '2026-12-31 前；2027-01-01 起 $1.50 / $7.50' },
  { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash', free: '有', inPrice: '$0.75', outPrice: '$3.75', note: '2026-12-31 前；2027-01-01 起 $1.50 / $7.50' },
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite（默认）', free: '有', inPrice: '$0.30', outPrice: '$2.50' },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite', free: '有', inPrice: '$0.25', outPrice: '$1.50', note: '音频输入 $0.50' },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', free: '有', inPrice: '$0.50', outPrice: '$3.00', note: '音频输入 $1.00' },
  { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash-Lite', free: '有', inPrice: '$0.10', outPrice: '$0.40', note: '音频输入 $0.30' },
];
const ALL_MODELS = [...FREE_MODELS, ...PAID_MODELS];

// ---------- AI 免费额度本地用量统计（不进博客仓库） ----------
const USAGE_KEY = 'bp_ai_usage';
function loadUsage() { try { return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}') || {}; } catch (_) { return {}; } }
let aiUsageData = loadUsage();
function saveUsage() { try { localStorage.setItem(USAGE_KEY, JSON.stringify(aiUsageData)); } catch (_) {} }
// Google 免费额度按太平洋时间午夜重置
function ptDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
// 兼容旧格式：[时间戳数组] → { ts: [...], base: 手动校准基数, tokens: { in, out } }
function dayRec(model, day) {
  const rec = aiUsageData[model] || {};
  const cur = rec[day];
  if (Array.isArray(cur)) { rec[day] = { ts: cur, base: 0, tokens: { in: 0, out: 0 } }; return rec[day]; }
  if (cur && Array.isArray(cur.ts)) {
    cur.base = Number(cur.base) || 0;
    if (!cur.tokens || typeof cur.tokens !== 'object') cur.tokens = { in: 0, out: 0 };
    else { cur.tokens.in = Number(cur.tokens.in) || 0; cur.tokens.out = Number(cur.tokens.out) || 0; }
    return cur;
  }
  return (rec[day] = { ts: [], base: 0, tokens: { in: 0, out: 0 } });
}
function recordAiCall(model) {
  const day = ptDay();
  const [y, mo, d] = day.split('-').map(Number);
  const keepFrom = new Date(Date.UTC(y, mo - 1, d - 2)).toISOString().slice(0, 10);
  const rec = aiUsageData[model] || {};
  Object.keys(rec).forEach(k => { if (k < keepFrom) delete rec[k]; });
  dayRec(model, day).ts.push(Date.now());
  aiUsageData[model] = rec;
  saveUsage();
}
function recordAiTokens(model, usage) {
  if (!usage) return;
  const tin = Number(usage.promptTokenCount) || 0;
  const tout = Number(usage.candidatesTokenCount) || 0;
  if (!tin && !tout) return;
  const t = dayRec(model, ptDay()).tokens;
  t.in += tin; t.out += tout;
  saveUsage();
}
function aiUsage(model) {
  const m = FREE_MODELS.find(x => x.id === model);
  if (!m) return null;
  const now = Date.now();
  const day = ptDay();
  const entry = aiUsageData[model]?.[day];
  const ts = Array.isArray(entry) ? entry : (entry?.ts || []);
  const base = Array.isArray(entry) ? 0 : (Number(entry?.base) || 0);
  const tk = Array.isArray(entry) ? {} : (entry?.tokens || {});
  const tokenIn = Number(tk.in) || 0, tokenOut = Number(tk.out) || 0;
  // 只统计当前太平洋日的请求（跨午夜自动清零，不把昨天的次数带到今天）
  const times = ts.filter(t => now - t < 36 * 3600 * 1000 && ptDay(new Date(t)) === day);
  const todayUsed = Math.max(0, base + times.length);
  const minuteUsed = times.filter(t => now - t < 60000).length;
  return {
    todayUsed, minuteUsed,
    dayLeft: Math.max(0, m.rpd - todayUsed),
    minuteLeft: Math.max(0, m.rpm - minuteUsed),
    dayBlocked: todayUsed >= m.rpd,
    minuteBlocked: minuteUsed >= m.rpm,
    tokenIn, tokenOut, tokenTotal: tokenIn + tokenOut,
  };
}
// 防扣费硬熔断：到达本机记录的免费次数上限后，根本不发网络请求
function assertAiQuota(m) {
  const u = aiUsage(m.id);
  if (!u) return;
  if (u.dayBlocked) {
    const e = new Error(`🛑 已拦截防扣费：「${m.name}」今日免费额度已用满（本机记录 ${u.todayUsed}/${m.rpd} 次），未发送任何请求，不会触发付费扣款。请等明天（太平洋时间午夜重置）、换一个模型，或在核对 AI Studio 官方用量后点「校准今日已用 / 重置本机计数」`);
    e.code = 'AI_FREE_LIMIT'; throw e;
  }
  if (u.minuteBlocked) {
    const e = new Error(`⏸ 已拦截防扣费：「${m.name}」这一分钟已用 ${u.minuteUsed}/${m.rpm} 次，稍等约 1 分钟再试（未发送任何请求，避免触发 429 / 付费计费）`);
    e.code = 'AI_FREE_LIMIT'; throw e;
  }
}
// Google 返回 429（含免费层已耗尽）时，直接把该模型今日本机计数顶到上限，后续请求全部拦住
function blockAiModelToday(m) {
  const rec = aiUsageData[m.id] || {};
  const day = ptDay();
  const [y, mo, d] = day.split('-').map(Number);
  const keepFrom = new Date(Date.UTC(y, mo - 1, d - 2)).toISOString().slice(0, 10);
  Object.keys(rec).forEach(k => { if (k < keepFrom) delete rec[k]; });
  const tokens = dayRec(m.id, day).tokens;
  rec[day] = { ts: [], base: m.rpd, tokens };
  aiUsageData[m.id] = rec;
  saveUsage();
}
function aiLimitText(m) {
  if (m.tier === 'paid') return `按量计费：输入 ${m.inPrice} / 输出 ${m.outPrice}（美元 / 每百万 token，输出含思考）`;
  return `每天最多 ${m.rpd} 次 · 每分钟最多 ${m.rpm} 次 · 每分钟约 ${Math.round(m.tpm / 10000)} 万字`;
}
function aiModelsPublic() {
  return ALL_MODELS.map(m => ({ ...m, limitText: aiLimitText(m), usage: aiUsage(m.id) }));
}
function aiPublic() {
  return { configured: !!config.aiApiKey, model: config.aiModel, models: aiModelsPublic(), paidPriceTable: PAID_PRICE_TABLE, guard: true };
}

function unquote(v) {
  v = v.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try { return JSON.parse(v); } catch (_) { return v.slice(1, -1); }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}
function parseInlineList(v) {
  v = v.trim();
  if (v.startsWith('[') && v.endsWith(']')) return v.slice(1, -1).split(',').map(unquote).filter(Boolean);
  return v ? [unquote(v)] : [];
}
const KNOWN = ['title', 'date', 'updated', 'tags', 'categories', 'description', 'cover', 'top_img', 'sticky', 'audio', 'audio_voice'];

function parsePost(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = { title: '', date: '', updated: '', tags: [], categories: [], description: '', cover: '', top_img: '', sticky: '', audio: '', audio_voice: '' };
  const extra = [];
  if (!m) return { meta, body: text, extra: '' };
  const lines = m[1].split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const km = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!km || !KNOWN.includes(km[1])) {
      // 非识别字段（含其子行）原样保留
      extra.push(line);
      continue;
    }
    const [, key, rawVal] = km;
    if (key === 'tags' || key === 'categories') {
      const list = parseInlineList(rawVal);
      while (i + 1 < lines.length && /^\s+-\s*/.test(lines[i + 1])) {
        i++;
        const item = unquote(lines[i].replace(/^\s+-\s*/, ''));
        if (item) list.push(item);
      }
      meta[key] = list;
    } else {
      meta[key] = unquote(rawVal);
    }
  }
  return { meta, body: m[2].replace(/^\n/, ''), extra: extra.join('\n') };
}

// 仅在 YAML 需要时才加引号，保持与手写文章一致的风格
// 只拆分 front-matter 与正文，不解析字段（用于页面文件）
function parsePostRaw(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  return m ? { fm: m[1], body: m[2].trim() } : { fm: '', body: text.trim() };
}
function q(s) {
  s = String(s);
  const needs = s === '' || /^[\s\-?:,\[\]{}#&*!|>'"%@`]/.test(s) || /\s$/.test(s) || /:\s|:$|\s#/.test(s) ||
    /^(true|false|yes|no|on|off|null|~)$/i.test(s) || /^[+-]?(\d[\d_]*(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s) || /[\x00-\x1f"\\]/.test(s);
  return needs ? JSON.stringify(s) : s;
}
function buildPost({ meta, body, extra }) {
  const out = ['---'];
  out.push(`title: ${q(meta.title || '无标题')}`);
  out.push(`date: ${meta.date}`);
  if (meta.updated) out.push(`updated: ${meta.updated}`);
  out.push('tags:');
  (meta.tags || []).forEach(t => out.push(`  - ${q(t)}`));
  out.push('categories:');
  (meta.categories || []).forEach(c => out.push(`  - ${q(c)}`));
  if (meta.description) out.push(`description: ${q(meta.description.replace(/\s*\n\s*/g, ' '))}`);
  if (meta.cover) out.push(`cover: ${q(meta.cover)}`);
  if (meta.top_img) out.push(`top_img: ${q(meta.top_img)}`);
  if (meta.audio) out.push(`audio: ${q(meta.audio)}`);
  if (meta.audio && meta.audio_voice) out.push(`audio_voice: ${q(meta.audio_voice)}`);
  if (meta.sticky !== '' && meta.sticky != null && Number(meta.sticky) > 0) out.push(`sticky: ${Number(meta.sticky)}`);
  if (extra && extra.trim()) out.push(extra.replace(/\s+$/, ''));
  out.push('---', '', '');
  return out.join('\n') + String(body || '').replace(/\r\n/g, '\n').replace(/^\n+/, '').replace(/\s*$/, '\n');
}

// ---------- 网址导航（source/_data/link.yml） ----------
const linkYml = () => path.join(repoDir(), 'source', '_data', 'link.yml');
const linkPage = () => path.join(repoDir(), 'source', 'link', 'index.md');

function parseLinks(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
  const header = [];
  let i = 0;
  while (i < lines.length && !/^-\s/.test(lines[i])) header.push(lines[i++]);
  const classes = [];
  let cls = null, item = null;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*#/.test(l) || !l.trim()) continue;
    let m;
    if ((m = l.match(/^-\s+([\w-]+):\s*(.*)$/))) { cls = { class_name: '', class_desc: '', link_list: [] }; classes.push(cls); item = null; cls[m[1]] = unquote(m[2]); }
    else if (cls && (m = l.match(/^\s{2}([\w-]+):\s*(.*)$/))) { if (m[1] !== 'link_list') cls[m[1]] = unquote(m[2]); item = null; }
    else if (cls && (m = l.match(/^\s{4}-\s+([\w-]+):\s*(.*)$/))) { item = {}; cls.link_list.push(item); item[m[1]] = unquote(m[2]); }
    else if (item && (m = l.match(/^\s{6}([\w-]+):\s*(.*)$/))) { item[m[1]] = unquote(m[2]); }
  }
  return { header: header.join('\n').replace(/\s+$/, ''), classes };
}
function buildLinks(header, classes) {
  const out = [];
  if (header) out.push(header, '');
  classes.forEach(c => {
    out.push(`- class_name: ${q(c.class_name || '未命名分类')}`);
    out.push(`  class_desc: ${c.class_desc ? q(c.class_desc) : ''}`.replace(/\s+$/, ''));
    Object.keys(c).forEach(k => { if (!['class_name', 'class_desc', 'link_list'].includes(k) && c[k] !== '') out.push(`  ${k}: ${q(c[k])}`); });
    out.push('  link_list:');
    (c.link_list || []).forEach(it => {
      const keys = ['name', 'link', 'avatar', 'descr', ...Object.keys(it).filter(k => !['name', 'link', 'avatar', 'descr'].includes(k))];
      let first = true;
      keys.forEach(k => {
        if (it[k] === undefined || it[k] === '') return;
        out.push(`${first ? '    - ' : '      '}${k}: ${q(it[k])}`);
        first = false;
      });
    });
    out.push('');
  });
  return out.join('\n').replace(/\n+$/, '\n');
}

function safeSlug(slug) {
  slug = String(slug || '').trim();
  if (!slug) throw new Error('文件名不能为空');
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(slug)) throw new Error('文件名只能包含字母、数字、中文、- 和 _，且不能以符号开头');
  if (slug.length > 120) throw new Error('文件名太长');
  return slug;
}
function postPath(slug) { return path.join(postsDir(), safeSlug(slug) + '.md'); }
// 把 AI 生成的网址清洗成与首篇 first-light 一致的英文短横线格式，并避免重名
function cleanEnglishSlug(s) {
  return String(s || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}
function uniqueSlug(base, exceptSlug = '', posts = window.BP_POSTS || []) {
  const exists = new Set((posts || []).map(p => p.slug));
  exists.delete(exceptSlug);
  let s = base, n = 2;
  while (exists.has(s)) s = `${base}-${n++}`;
  return s;
}

// ---------- 切入方向标签与结构化解析 ----------
const TOPIC_DIRECTION_GROUPS = {
  folk: ['生活消费与避坑', '老百姓心里话', '民生与阶层'],
  macro: ['政治与治理', '经济与产业', '金融与资本', '国际与地缘'],
  deep: ['商业与内幕', '法律与合规', '历史与周期', '人性与心理', '科技与工具'],
};
const ALL_TOPIC_DIRECTIONS = [...TOPIC_DIRECTION_GROUPS.folk, ...TOPIC_DIRECTION_GROUPS.macro, ...TOPIC_DIRECTION_GROUPS.deep];
function normDirections(arr) {
  return (Array.isArray(arr) ? arr : []).map(x => String(x || '').trim()).filter(x => x && x !== '不限（自动跨界）');
}
function isSmallAndBig(dirs) {
  const set = new Set(dirs);
  return TOPIC_DIRECTION_GROUPS.folk.some(x => set.has(x)) &&
    [...TOPIC_DIRECTION_GROUPS.macro, ...TOPIC_DIRECTION_GROUPS.deep].some(x => set.has(x));
}
function directionGuide(dirs) {
  const list = normDirections(dirs);
  if (!list.length) return '切入方向：不限（自动跨界）。可以自由跨界，但每一步都必须说清与原事件的关联。';
  const groups = [];
  if (list.some(x => TOPIC_DIRECTION_GROUPS.folk.includes(x))) groups.push('人间烟火/老百姓视角');
  if (list.some(x => TOPIC_DIRECTION_GROUPS.macro.includes(x))) groups.push('宏观格局视角');
  if (list.some(x => TOPIC_DIRECTION_GROUPS.deep.includes(x))) groups.push('行业与底层视角');
  let s = `切入方向（必须严格顺着这些方向推演，不要漫无目的乱发散）：${list.join('、')}（视角归属：${groups.join(' + ')}）。`;
  if (isSmallAndBig(list)) s += '\n**以小见大**：同时勾选了老百姓视角与宏观/行业视角，正文与选题请从一个普通人的日常痛点、具体场景或一句心里话切入，再顺着它把背后的大逻辑讲透，不要一上来堆宏观概念。';
  return s;
}
// 五步链式联想的推演逻辑（传导方向）
const CHAIN_LOGIC_DEFS = {
  '供需与价格传导': '事件 → 消费信任/供给变化 → 现货价格与产业链 → 期货/资本市场与受益方；要写清供给曲线、库存、现货升贴水与期货预期的实际联动，不要只盯涨价',
  '利益链与谁受益': '打破惯性负面推演，逐层拆解谁借机出清对手、谁拿走定价权、谁拿到渠道/合规红利、谁是隐性大赢家；每一步点名受益主体与它获得的具体优势',
  '政策与行业洗牌': '合规成本变化 → 劣币退出与集中度提升 → 行业格局重塑 → 长期周期影响；兼顾合规企业受益与短期阵痛，不要只写管控收紧',
  '民生与社会演变': '宏观变化如何一步步传导到普通人的钱包、就业与心理选择；从收入预期、消费取舍、职业选择逐层推演，但不得把原事件降维成某个菜市场小场景',
};
const CHAIN_LOGIC_ALIASES = {
  supply: '供需与价格传导', beneficiaries: '利益链与谁受益', policy: '政策与行业洗牌', livelihood: '民生与社会演变',
};
function normChainLogics(arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).map(x => {
    const s = String(x || '').trim();
    return CHAIN_LOGIC_DEFS[s] ? s : (CHAIN_LOGIC_ALIASES[s] || '');
  }).filter(Boolean))];
}
function chainLogicGuide(logics) {
  const list = normChainLogics(logics);
  if (!list.length) return '推演逻辑：未指定（按切入方向自动选最贴切的传导线，仍须严格遵守下列跨层约束）。';
  return `推演逻辑（必须严格顺着这条传导链往下推，禁止漫无目的乱发散）：\n${list.map(k => `- ${k}：${CHAIN_LOGIC_DEFS[k]}`).join('\n')}`;
}
function parseGroups(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\s*(?:\d+[.、)]|[-*•])\s*(.+?)\s*[｜|]\s*(.+)$/);
    if (m) { out.push({ name: m[1].trim(), pain: m[2].trim() }); continue; }
    const m2 = line.match(/^\s*(?:\d+[.、)]|[-*•])\s*(.+)$/);
    if (m2) {
      const idx = m2[1].search(/[：:]/);
      out.push(idx > 0
        ? { name: m2[1].slice(0, idx).trim(), pain: m2[1].slice(idx + 1).trim() }
        : { name: m2[1].trim(), pain: '' });
    }
  }
  return out;
}
function parseChain(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\s*([A-Ga-g])\s*[.、)：:]\s*(.+?)\s*[｜|]\s*(?:推导|理由)[：:]?\s*(.+)$/);
    let key, keyword, reason;
    if (m) { key = m[1].toUpperCase(); keyword = m[2].trim(); reason = m[3].trim(); }
    else {
      const m2 = line.match(/^\s*([A-Ga-g])\s*[.、)：:]\s*(.+)$/);
      if (!m2) continue;
      key = m2[1].toUpperCase();
      const parts = m2[2].split(/[｜|]/).map(s => s.trim());
      keyword = parts[0].replace(/^起点[：:]\s*/, '').trim();
      reason = parts[1] || '';
    }
    let layer = '';
    const segs = String(reason).split(/[｜|]/).map(s => s.trim());
    const li = segs.findIndex(s => /^层面[：:]/.test(s));
    if (li >= 0) { layer = segs[li].replace(/^层面[：:]\s*/, ''); segs.splice(li, 1); }
    out.push({ key, keyword, reason: segs.join('｜'), layer, selectable: key !== 'A' });
  }
  return out;
}
function parseTopicOptions(text) {
  return [...String(text || '').matchAll(/【选题\d+】\s*(.+)/g)].map(x => {
    const parts = x[1].split('｜').map(s => s.trim());
    return {
      title: parts[0] || '',
      tag: (parts[1] || '').replace(/^(人群|节点|视角|来自第\s*[A-Ea-e]步)[：:]\s*/, '').trim(),
      angle: (parts[2] || '').replace(/^(切入|理由)[：:]\s*/, '').trim(),
    };
  }).filter(o => o.title);
}
const HUMAN_THEMES = [
  { id: 'conflict', label: '立场对立与观点碰撞', hint: '聚焦不同立场、利益或观念的正面交锋与争议张力，天然激发评论区讨论（严禁煽动群体仇恨或违规对立，落点在观点/利益/规则碰撞）' },
  { id: 'contrast', label: '反差与打脸反转', hint: '聚焦强烈前后落差、预期违背、表面体面与暗面真相的戏剧反转' },
  { id: 'fairness', label: '公平感与潜规则', hint: '聚焦明面规则与暗面账本的落差、资源分配不均与普通人的不甘' },
  { id: 'loss', label: '怕吃亏与避坑防骗', hint: '精准按响损失厌恶，拆穿消费/职场/生意里的隐形暗坑，让人看完庆幸没踩雷' },
  { id: 'gain', label: '占便宜与低成本逆袭', hint: '聚焦高性价比、信息差红利、小成本撬动大结果的实用爽感' },
  { id: 'crisis', label: '危机感与时代落伍', hint: '聚焦旧办法失灵、行业洗牌、怕被时代甩下的紧迫感与破局欲' },
  { id: 'face', label: '面子与自尊虚荣', hint: '聚焦体面陷阱、圈层攀比、为了面子付出的隐形代价' },
  { id: 'delusion', label: '侥幸心理与自我欺骗', hint: '聚焦明知不对却找借口、情绪代偿、假努力与温柔陷阱' },
  { id: 'insider', label: '窥探内幕与底层账本', hint: '满足想偷听内行人讲大实话、看穿行业真实利益链的心理' },
  { id: 'elite_fall', label: '慕强心理与标杆破防', hint: '聚焦顶级高手/大品牌/大佬也会翻车的震撼感与普通人的警示' },
  { id: 'empathy', label: '委屈共情与治愈托底', hint: '说中普通人不好意思说出口的心里话、烟火温情与被稳稳接住的治愈感' },
];
const HUMAN_THEME_MAP = Object.fromEntries(HUMAN_THEMES.map(x => [x.label, x.hint]));
function normHumanThemes(arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).map(x => String(x || '').trim()).filter(x => x && x !== '不限（自动匹配）'))].slice(0, 5);
}
function humanThemesGuide(themes) {
  const list = normHumanThemes(themes);
  if (!list.length) return '';
  const details = list.map(t => `- ${t}${HUMAN_THEME_MAP[t] ? '：' + HUMAN_THEME_MAP[t] : ''}`).join('\n');
  return `\n\n【指定人性主题 / 情绪开关（必须把以下人性切口精准揉进每一条选题里，绝不流于平淡）】\n${details}`;
}

function parseStyleTopics(text, todayStr = shanghaiToday()) {
  const out = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const l = rawLine.trim();
    if (!l || /^#/.test(l)) continue;
    let stripped = '';
    const m1 = l.match(/^【选题\s*\d+】\s*(.+)$/);
    if (m1) stripped = m1[1].trim();
    else {
      const m2 = l.match(/^\s*(?:\d+[.、)）]|[-*•])\s*(.+)$/);
      if (m2 && (m2[1].includes('｜') || m2[1].includes('|'))) stripped = m2[1].trim();
    }
    if (!stripped) continue;
    const parts = stripped.split(/[｜|]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) continue;
    const title = parts[0].replace(/^(?:标题|选题)[：:]\s*/, '').replace(/^["'「『【]+|["'」』】]+$/g, '').trim();
    let material = '', angle = '', tag = '';
    for (const p of parts.slice(1)) {
      if (/^(?:素材|事实|背景|事件)[：:]/.test(p)) material = p.replace(/^(?:素材|事实|背景|事件)[：:]\s*/, '').trim();
      else if (/^(?:切入|思路|打法|理由)[：:]/.test(p)) angle = p.replace(/^(?:切入|思路|打法|理由)[：:]\s*/, '').trim();
      else if (/^(?:标签|领域|日期)[：:]/.test(p)) tag = p.replace(/^(?:标签|领域|日期)[：:]\s*/, '').trim();
      else if (!material) material = p;
      else if (!angle) angle = p;
      else if (!tag) tag = p;
    }
    if (!title) continue;
    const stale = isStaleDate(tag || material, todayStr);
    out.push({ title, material, angle, tag, stale });
  }
  return out;
}
function parseImagePlan(text) {
  const raw = String(text || '').replace(/^```(?:json|text|markdown)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
  const out = [];
  // 优先解析 JSON 数组
  try {
    const jm = raw.match(/\[[\s\S]*\]/);
    if (jm) {
      const arr = JSON.parse(jm[0]);
      if (Array.isArray(arr) && arr.length) {
        arr.forEach((it, idx) => {
          const prompt = String(it.prompt || it.enPrompt || '').trim();
          const scene = String(it.scene || it.desc || it.caption || '').trim();
          if (!prompt && !scene) return;
          out.push({
            id: 'img' + (idx + 1),
            role: /cover|封面/i.test(String(it.role || '')) || idx === 0 ? 'cover' : 'inline',
            ratio: ['16:9', '4:3', '3:2', '1:1', '9:16'].includes(String(it.ratio || '').trim()) ? String(it.ratio).trim() : '16:9',
            anchor: String(it.anchor || '').trim(),
            scene: scene || (idx === 0 ? '文章封面主视觉' : `正文插图 ${idx}`),
            prompt: prompt || scene,
          });
        });
        if (out.length) return out;
      }
    }
  } catch (_) {}
  // 兜底：按行【配图1】解析
  for (const rawLine of raw.split(/\r?\n/)) {
    const l = rawLine.trim();
    const m = l.match(/^(?:【配图\s*\d+】|\d+[.、)])\s*(.+)$/);
    if (!m || (!m[1].includes('｜') && !m[1].includes('|'))) continue;
    const parts = m[1].split(/[｜|]/).map(s => s.trim()).filter(Boolean);
    let role = out.length === 0 ? 'cover' : 'inline', ratio = '16:9', anchor = '', scene = '', prompt = '';
    for (const p of parts) {
      if (/^(?:位置|类型|角色)[：:]/.test(p)) role = /封面|cover/i.test(p) ? 'cover' : 'inline';
      else if (/^比例[：:]/.test(p)) ratio = p.replace(/^比例[：:]\s*/, '').trim() || '16:9';
      else if (/^(?:锚点|插入)[：:]/.test(p)) anchor = p.replace(/^(?:锚点|插入)[：:]\s*/, '').trim();
      else if (/^(?:画面|描述|说明)[：:]/.test(p)) scene = p.replace(/^(?:画面|描述|说明)[：:]\s*/, '').trim();
      else if (/^(?:英文|提示词|prompt)[：:]/i.test(p)) prompt = p.replace(/^(?:英文|提示词|prompt)[：:]\s*/i, '').trim();
      else if (!scene) scene = p;
      else if (!prompt) prompt = p;
    }
    if (prompt || scene) out.push({ id: 'img' + (out.length + 1), role, ratio, anchor, scene: scene || '文章配图', prompt: prompt || scene });
  }
  return out;
}
function buildTopicContext(body) {
  const dirs = normDirections(body.directions);
  const lines = [];
  if (dirs.length) lines.push(`- 切入方向：${dirs.join('、')}`);
  const groups = (Array.isArray(body.selectedGroups) ? body.selectedGroups : []).map(g =>
    typeof g === 'string' ? g : `${g.name || ''}${g.pain ? '（最在意：' + g.pain + '）' : ''}`).filter(Boolean);
  if (groups.length) lines.push(`- 选中关注人群：${groups.join('；')}`);
  const nodes = (Array.isArray(body.selectedNodes) ? body.selectedNodes : []).map(n =>
    typeof n === 'string' ? n : `${n.key || ''}. ${n.keyword || ''}${n.reason ? '（推导：' + n.reason + '）' : ''}`).filter(Boolean);
  if (nodes.length) lines.push(`- 选中联想节点：${nodes.join('；')}`);
  const logics = normChainLogics(body.chainLogics);
  if (logics.length) lines.push(`- 推演逻辑（传导方向）：${logics.join('、')}；正文须顺着这条传导链展开，保持原事件格局，不要降维成狭隘小场景`);
  if (body.chainStyle === 'free') lines.push('- 联想风格：自由联想（生活化、视角发散、有画面感），正文可落到具体的人与日常感受');
  if (isSmallAndBig(dirs)) lines.push('- 写法要求：以小见大，从普通人日常痛点切入，讲透背后大逻辑');
  if (body.topicNote) lines.push(`- 选题补充说明：${String(body.topicNote).slice(0, 800)}`);
  if (!lines.length) return '';
  return `\n\n【本轮选题上下文（必须严格遵守，正文风格与深度不要跑偏）】\n${lines.join('\n')}`;
}

// ---------- 热门事件联网检索与时间线解析 ----------
function shanghaiToday(d = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch (_) {
    return d.toISOString().slice(0, 10);
  }
}
function isStaleDate(dateStr, todayStr) {
  const s = String(dateStr || '').trim();
  const base = String(todayStr || shanghaiToday());
  const tm = base.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!tm) return false;
  const todayMs = Date.UTC(+tm[1], +tm[2] - 1, +tm[3]);
  let y, m, d;
  const full = s.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/);
  if (full) { y = +full[1]; m = +full[2]; d = +full[3]; }
  else {
    const md = s.match(/(?:^|[^\d])(\d{1,2})\s*[月/.-]\s*(\d{1,2})/);
    if (!md) return false;
    y = +tm[1]; m = +md[1]; d = +md[2];
    if (m > +tm[2] + 1) y -= 1;
  }
  const dMs = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(dMs)) return false;
  return (todayMs - dMs) / 86400000 > 3;
}
function parseHotEvents(text, todayStr = shanghaiToday()) {
  const out = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const l = rawLine.trim();
    if (!l || /^#/.test(l)) continue;
    const stripped = l.replace(/^\s*(?:\d+[.、)）]|[-*•])\s*/, '').trim();
    if (!stripped.includes('｜') && !stripped.includes('|')) continue;
    const parts = stripped.split(/[｜|]/).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const title = parts[0].replace(/^(?:事件|标题|热点)[：:]\s*/, '').replace(/^["'「『【]+|["'」』】]+$/g, '').trim();
    let date = '', summary = '', source = '';
    for (const p of parts.slice(1)) {
      if (/^(?:日期|时间)[：:]/.test(p)) date = p.replace(/^(?:日期|时间)[：:]\s*/, '').trim();
      else if (/^(?:摘要|事实|简介)[：:]/.test(p)) summary = p.replace(/^(?:摘要|事实|简介)[：:]\s*/, '').trim();
      else if (/^来源[：:]/.test(p)) source = p.replace(/^来源[：:]\s*/, '').trim();
      else if (!summary) summary = p;
    }
    if (!title) continue;
    out.push({ title, date, summary, source, stale: isStaleDate(date, todayStr) });
  }
  return out;
}
function parseHotTimeline(text, todayStr = shanghaiToday()) {
  const out = [];
  let idx = 0;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const l = rawLine.trim();
    if (!l || /^#/.test(l)) continue;
    const stripped = l.replace(/^\s*(?:\d+[.、)）]|[-*•])\s*/, '').trim();
    if (!stripped.includes('｜') && !stripped.includes('|')) continue;
    const parts = stripped.split(/[｜|]/).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const date = parts[0].replace(/^(?:日期|时间)[：:]\s*/, '').trim();
    let stage = '', fact = '', statusText = '', source = '';
    for (const p of parts.slice(1)) {
      if (/^阶段[：:]/.test(p)) stage = p.replace(/^阶段[：:]\s*/, '').trim();
      else if (/^(?:事实|事件|进展|内容)[：:]/.test(p)) fact = p.replace(/^(?:事实|事件|进展|内容)[：:]\s*/, '').trim();
      else if (/^状态[：:]/.test(p)) statusText = p.replace(/^状态[：:]\s*/, '').trim();
      else if (/^来源[：:]/.test(p)) source = p.replace(/^来源[：:]\s*/, '').trim();
      else if (!fact) fact = p;
    }
    if (!fact) continue;
    const verified = /已核实/.test(statusText) && !/待核实|未核实/.test(statusText);
    idx++;
    out.push({
      id: 't' + idx,
      date: date || '时间待补',
      stage: stage || '进展',
      fact,
      verified,
      statusText: verified ? '已核实' : '待核实',
      source: source || (verified ? '公开报道' : '待核实'),
      stale: isStaleDate(date, todayStr),
      checked: verified,
    });
  }
  return out;
}
function extractGroundingSources(cand) {
  const chunks = cand?.groundingMetadata?.groundingChunks || [];
  const seen = new Set();
  const out = [];
  for (const c of chunks) {
    const url = String(c?.web?.uri || '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: String(c?.web?.title || '').trim() || '参考来源', url });
    if (out.length >= 12) break;
  }
  return out;
}

const AI_SYSTEM = '你是中文博客写作助手。输出内容必须直接可用，不要加解释、不要包裹 Markdown 代码块，除非用户明确要求。语言自然、简洁、有个人博客质感。严禁在非历史/时政专论的普通生活、商业、行业文章中使用“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等绝对政治化词汇，遇到类似含义请改用“路子、做法、打法、思路、策略、选择、规矩、行当”等自然生活/商业表达。';
const AI_PROMPTS = {
  framework: (c) => c.prompt,
  meta: (c) => c.prompt,
  title: (c) => `请根据下面这篇文章正文，拟定 5 个有吸引力、适合个人博客的中文标题，每行一个，只输出标题本身，不要编号和解释。\n\n文章现有标题：${c.title || '（未填写）'}\n\n正文：\n${c.body.slice(0, 6000)}`,
  desc: (c) => `请为下面这篇文章写一段 60~120 字的中文摘要描述（用于首页卡片和搜索引擎），直接输出摘要文本，不要加引号或前缀。\n\n标题：${c.title || '（未填写）'}\n\n正文：\n${c.body.slice(0, 6000)}`,
  tags: (c) => `请根据下面这篇文章，给出 3~6 个最贴切的中文标签，用中文逗号「，」分隔，只输出标签，不要编号和解释。\n\n标题：${c.title || '（未填写）'}\n\n正文：\n${c.body.slice(0, 6000)}`,
  outline: (c) => `请围绕下面这篇博客的标题和已有内容，生成一份 Markdown 格式的文章大纲（用 ## 二级标题和 - 要点），直接输出大纲，不要解释。\n\n标题：${c.title || '（未填写）'}\n\n已有内容：\n${c.body.slice(0, 4000)}`,
  polish: (c) => `请润色下面这段中文博客文字，保持原意、语气与 Markdown 格式，让表达更顺畅自然，直接输出润色后的文字。\n\n文章标题：${c.title || '（未填写）'}\n前一段：${c.before || '（无）'}\n要润色的段落：\n${c.selection}`,
  continue: (c) => `请接着下面这段中文博客文字继续写 200~400 字，风格与上下文一致，紧扣文章主题，直接输出续写内容，不要重复原文、不要另起无关话题。\n\n文章标题：${c.title || '（未填写）'}\n当前段落：\n${c.selection}`,
  custom: (c) => `${c.prompt}\n\n--- 文章上下文 ---\n标题：${c.title || '（未填写）'}\n${c.selection ? '选中内容：\n' + c.selection.slice(0, 4000) + '\n' : '正文：\n' + c.body.slice(0, 4000)}`,
  slug: (c) => `请为下面这篇中文博客文章起一个适合做网址的英文短横线文件名（slug）。要求：2~4 个英文小写单词，用 - 连接，贴合文章主题、简洁好记，参考风格：first-light、where-the-tide-comes-from。只输出这个 slug 本身，不要解释、不要引号、不要 .md、不要空格和标点。\n\n标题：${c.title || '（未填写）'}\n摘要：${c.desc || '（无）'}\n正文开头：\n${c.body.slice(0, 600)}`,
  topicPerspectives: (c) => `你是一位资深中文博客选题策划，为个人博客「星星点灯」做选题拆解。围绕下面这个事件，严格按两步产出：\n\n第一步：先拆分出可能对这个事件感兴趣、以及高度关注的人群（列出 4~6 类，每类写清他们为什么会关心、最在意什么）。\n第二步：代入这些不同视角，分别提出一个适合第一人称、从具体小事切入、有反差感或设问感的博客选题，共 5 个。\n\n严格按下面格式输出，不要额外解释：\n## 一、关注人群\n1. <人群>：<他们为什么关心、最在意什么>\n……\n## 二、不同视角下的 5 个选题\n【选题1】<有反差感或设问感的标题>｜视角：<对应人群>｜切入：<一句话说明怎么展开>\n……\n\n事件 / 灵感：\n${c.inspiration}`,
  topicChain: (c) => `你是一位资深中文博客选题策划，为个人博客「星星点灯」做选题联想。以「${c.inspiration}」为起点，做一条 5 步链式联想：由 a 引出 b、由 b 引出 c、由 c 引出 d、由 d 引出 e。每一步既可以是这个选题后续会发生的事，也可以是换个角度看同一件事；都要说清「为什么上一步会引到这一步」，并给出这一步可写的一个具体博客选题（第一人称、从小事切入、有反差或设问感）。最后从 a~e 里挑出最值得写的 3 个并说明理由，让我决定用哪个。\n\n严格按下面格式输出，不要额外解释：\n## 五步链式联想\na. 起点：<起点事件> → 选题：<标题>\nb. 由 a 引出：<后面的事 / 另一个角度>（理由：<一句话>）→ 选题：<标题>\nc. 由 b 引出：……\nd. 由 c 引出：……\ne. 由 d 引出：……\n## 推荐：最值得写的 3 个\n【选题1】<标题>｜来自第 <a~e> 步｜理由：<一句话>\n【选题2】……\n【选题3】……`,
  // ---------- 分步交互式选题 ----------
  topicGroups: (c) => `你是一位资深中文博客选题策划，为个人博客「星星点灯」拆解选题人群。\n\n${directionGuide(c.directions)}\n\n任务：列出 6~8 类可能关注这个事件、或有切身体会的人群。每个人群要具体（不要泛泛写「年轻人」「所有人」），并一句话说清他们最在意什么、痛点是什么。${c.customGroups?.length ? `\n\n用户手动补充的人群（必须原样纳入清单，并为之写出痛点）：${c.customGroups.join('、')}` : ''}\n\n严格按下面格式输出，每行一条，不要标题、不要解释、不要代码块：\n1. <人群名称>｜<一句话：最在意什么 / 痛点是什么>\n2. <人群名称>｜<一句话：最在意什么 / 痛点是什么>\n……\n\n事件 / 灵感：\n${c.inspiration}`,
  topicChainStep: (c) => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const count = Math.max(2, Math.min(5, Number(c.stepCount) || 4));
    const formatLines = letters.slice(0, count + 1).map((L, i) => {
      if (i === 0) return `${L}. <原样保留的起点关键词>｜推导：${c.fromNode ? '沿用用户选定的延伸起点' : '原事件起点'}｜层面：<所属层面>`;
      return `${L}. <核心传导事件，8~16 字>｜推导：<一句话硬因果机制，讲清为什么由 ${letters[i - 1]} 引到 ${L}>｜层面：<层面名>`;
    }).join('\n');
    const isExtend = !!c.fromNode;
    const marketLogic = /(经济与产业|金融与资本|商业与内幕|供需与价格|利益链与谁受益|政策与行业洗牌)/.test([...(c.directions || []), ...(c.chainLogics || [])].join(' '));
    return `你是一位熟悉产业链、供需定价、政策传导与资本市场的中文博客选题策划，为个人博客「星星点灯」做**严谨的跨层传导推演**。这一步只做冷静的机制分析，不写故事、不起标题。\n\n${directionGuide(c.directions)}\n${chainLogicGuide(c.chainLogics)}\n\n【硬性约束 · 必须逐条严格执行】\n1. 严禁篡改或降维原事件 A：A 必须完整保留用户输入的原始格局与主体（例如国家级监管、全行业事件、宏观变化），禁止擅自缩写成「农贸市场肉摊」「某小区门口」「楼下包子铺」之类的狭隘微观场景；${isExtend ? '延伸起点同样原样保留，不许降维。' : ''}\n2. 强制跨层破圈，禁止原地打转：每一步必须跨越到一个**新的层面或下游环节**，层面按「监管/触发层 → 消费与供给结构层 → 现货市场与企业经营层 → 期货/金融预期与资本层 → 行业终局与制度博弈层」逐级或跨级推进；严禁连续两步停留在同一生活场景或同一抽象层面，严禁后面的节点绕回起点形成死循环。每一步的「层面」栏必须与前一步不同。\n3. 推演阶段禁用小说化人物描写：B 及以后的节点只输出【核心传导事件】+【一句话硬因果机制】，禁止出现「挑花眼的买菜阿姨」「社区包子铺老板」「隔壁老王」这类故事化人物包装、口语段子或场景白描；接地气、网感和第一人称包装留到第二步「生成候选标题」再做。\n4. 打破单一负面惯性：${marketLogic ? '必须按真实市场机制推演，至少包含一个建设性/结构性受益环节（如市场出清、消费信心回暖、正规企业受益、定价权转移、合规红利、现货与期货价格联动），禁止一路无脑推成「涨价→黑作坊泛滥→老百姓倒霉」的单一负面死胡同。' : '也不要默认往负面故事上靠，如实呈现正反两面传导。'}\n5. 因果要硬：每一句「推导」必须讲清可验证的作用机制（谁的成本/需求/供给/预期/合规门槛因此改变，进而导致下一层什么变化），不要写「影响了」「引发关注」这类空话。\n\n${isExtend ? `这次**从用户看中的节点「${c.fromNode.key}. ${c.fromNode.keyword}」继续往下深挖**：把它作为新的起点 A（原样保留，推导栏写「沿用用户选定的延伸起点」），再严格跨层往下推 ${count} 步（${letters.slice(1, count + 1).join('、')}）。` : `以原事件为起点 A（原样保留主体与格局，推导栏写「原事件起点」），严格顺着上面选定的切入方向与推演逻辑，跨层推演 ${count} 步。`}${c.guideText ? `\n\n用户额外引导词（必须融入推演方向，但同样不得降维原事件、不得违反跨层规则）：${c.guideText}` : ''}${c.prevChain ? `\n\n上一轮已出现的节点：${c.prevChain}。这次必须换一条明显不同的传导路径，避免重复上面的节点与机制。` : ''}\n\n严格按下面格式输出共 ${count + 1} 行，不要标题、不要解释、不要代码块：\n${formatLines}\n\n事件 / 灵感：\n${c.inspiration}`;
  },
  // 旧版自由联想：生活化、视角发散、有画面感，保留给用户与「跨层传导」自由切换
  topicChainStepFree: (c) => {
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const count = Math.max(2, Math.min(5, Number(c.stepCount) || 4));
    const formatLines = letters.slice(0, count + 1).map((L, i) =>
      i === 0
        ? `${L}. <节点关键词>｜推导：${c.fromNode ? '沿用用户选定的延伸起点' : '原事件起点'}`
        : `${L}. <节点关键词>｜推导：<一句话说明为什么由 ${letters[i - 1]} 引到 ${L}>`
    ).join('\n');
    return `你是一位资深中文博客选题策划，为个人博客「星星点灯」做可控的链式推演。\n\n${directionGuide(c.directions)}\n\n${c.fromNode ? `这次不是从原事件重新发散，而是**从用户看中的节点「${c.fromNode.key}. ${c.fromNode.keyword}」继续往下深挖**：把它作为新的起点 A，顺着它往下推演，给出新的节点。A 行原样写该节点，推导栏写「沿用用户选定的延伸起点」。` : `以原事件为起点 A，严格顺着上面选定的切入方向做推演，不要漫无目的乱发散。A 行写原事件关键词，推导栏写「原事件起点」。`}${c.prevChain ? `\n\n上一轮已出现的节点：${c.prevChain}。这次必须换一条明显不同的因果路径，避免重复上面的节点与角度。` : ''}${c.guideText ? `\n\n用户额外引导词：${c.guideText}` : ''}\n\n要求：每一步都是上一步自然引出的「后续会发生的事」或「换一个角度看同一件事」，因果推导必须一句话讲清「为什么上一步会引到这一步」。节点关键词控制在 8~16 字，具体、有画面感，不要空泛概念；可以落到生活场景、具体的人与日常感受，不必强行上升到宏观层面。\n\n严格按下面格式输出共 ${count + 1} 行，不要标题、不要解释、不要代码块：\n${formatLines}\n\n事件 / 灵感：\n${c.inspiration}`;
  },
  topicTitles: (c) => {
    const dir = directionGuide(c.directions);
    const toneStyle = c.tone === 'warm'
      ? '标题语气【暖心版 · 对齐本博客第一篇《灯亮了，故事就从这里开始》】：短而轻、有画面、带一点亮意与盼头，像一句温柔的招呼；不要设问、不要反差、不制造焦虑，避免「为什么……」「反而……」这类句式；五个标题要用不同意象，不要每条都套「灯」字。'
      : '标题风格：适合第一人称、从具体小事切入、有反差感或设问感。';
    if (c.method === 'chain') {
      const isCross = c.chainStyle === 'cross';
      const nodes = (c.selectedNodes || []).map(n => `${n.key}. ${n.keyword}${isCross && n.layer ? `【层面：${n.layer}】` : ''}${n.reason ? `（${isCross ? '硬因果' : '推导'}：${n.reason}）` : ''}`).join('\n');
      const intro = isCross
        ? `${chainLogicGuide(c.chainLogics)}\n\n${toneStyle}\n\n用户从跨层传导链中勾选了以下节点（标题与切入思路必须紧扣这些节点的传导机制，不得跳到无关话题，也不得把宏观/行业事件降维成凭空虚构的小摊小铺故事）：\n${nodes}\n\n任务：把冷静的传导机制包装成有网感、接地气、适合第一人称博客的 ${c.count || '3~5'} 个中文标题；可以顺着传导链落到普通人的真实感受与日常切口，但底层因果必须忠于选中节点，标题里要让人读出「这件事和我有什么关系」。`
        : `${toneStyle}\n\n用户从联想链中勾选了以下节点（标题必须紧扣这些节点，不得跳到无关话题）：\n${nodes}\n\n任务：针对这些节点，输出 ${c.count || '3~5'} 个适合第一人称、从具体小事切入、有画面感的中文博客标题；允许生活化场景、具体的人和日常感受，保持旧版自由联想的轻松网感。每条标题前标明它对应的节点关键词，并用一句话说明怎么展开。`;
      return `你是一位资深中文博客选题策划，为个人博客「星星点灯」定最终标题。\n\n${dir}\n\n${intro}\n\n严格按下面格式输出，不要标题、不要解释、不要代码块：\n【选题1】<标题>｜节点：<对应节点关键词>｜切入：<一句话展开思路>\n【选题2】<标题>｜节点：<对应节点关键词>｜切入：<一句话展开思路>\n……\n\n原事件 / 灵感：\n${c.inspiration}`;
    }
    const groups = (c.selectedGroups || []).map(g => typeof g === 'string' ? g : `${g.name}${g.pain ? '（最在意：' + g.pain + '）' : ''}`).join('\n');
    return `你是一位资深中文博客选题策划，为个人博客「星星点灯」定最终标题。\n\n${dir}\n\n${toneStyle}\n\n用户从人群清单中勾选了以下人群（标题必须严格围绕这些人群的痛点，不得泛泛而谈）：\n${groups}\n\n任务：输出 5 个中文博客标题；每条标题前标明对应的勾选人群标签，并用一句话说明怎么展开。\n\n严格按下面格式输出，不要标题、不要解释、不要代码块：\n【选题1】<标题>｜人群：<对应人群标签>｜切入：<一句话展开思路>\n【选题2】<标题>｜人群：<对应人群标签>｜切入：<一句话展开思路>\n……\n\n事件 / 灵感：\n${c.inspiration}`;
  },
  hotSearch: (c) => {
    const cat = c.category && c.category !== '综合' ? `聚焦领域：${c.category}` : '领域：综合（优先财经/商业、民生/消费、科技/AI、社会公共讨论）';
    const kw = c.keyword ? `\n附加关键词：${c.keyword}（优先检索与该关键词直接相关的最新事件）` : '';
    return `今天是 ${c.today}。请使用联网搜索，找出最近 72 小时内（优先近 24~48 小时）中文互联网讨论度最高的 6~8 条真实热门事件。\n\n${cat}${kw}\n\n【硬性规则】\n1. 每一条都必须有真实公开报道或官方通报支撑，严禁编造事件、数字、日期或人名。\n2. 涉及公共政策或争议事件时，只客观陈述事实与影响，严禁立场站队，严禁使用“路线、斗争、阶级、派系、阵营、站队”等绝对政治化词汇。\n3. 每条必须标明事件发生的最新具体日期（YYYY-MM-DD），便于判断时效。\n\n严格按下面格式输出 6~8 行，不要小标题、不要开场白、不要解释、不要代码块：\n1. <事件标题，12~26字>｜日期：<YYYY-MM-DD>｜摘要：<一句话核心硬事实，35~70字>｜来源：<媒体或通报机构名>\n2. ...`;
  },
  hotTimeline: (c) => {
    const verifyRule = c.useSearch
      ? '请结合联网搜索核实该事件的完整时间线（今天是 ' + c.today + '）。能从公开报道/官方通报查实日期与事实的节点标「状态：已核实」并写明来源；查不到确切依据的节点必须标「状态：待核实」，绝不允许脑补数字、人名或细节。'
      : '【纯原文整理模式 · 未开启联网搜索】只许从用户粘贴的原始材料中提炼时间线节点！原文明确写出的事实可标「状态：已核实｜来源：用户提供」；原文时间不明、缺少细节或需进一步查证的节点必须标「状态：待核实」，严禁补充原文之外的任何数字、人名或进展。';
    return `请把下面这件热门事件按时间推进拆成 4~6 个清晰的时间线节点（按「起因 → 引爆 → 发酵 → 回应/反转 → 当下最新进展」顺序排列）。\n\n${verifyRule}\n\n【硬性规则】\n- 每个节点只写一条硬事实（谁在什么时候做了什么、关键数字/结果），不写空话套话，不抒情不站队。\n- 严禁出现“路线、斗争、阶级、派系、站队、阵营、意识形态”等绝对政治化词汇。\n\n严格按下面格式输出 4~6 行，不要标题、不要解释、不要代码块：\n1. <YYYY-MM-DD 或 具体时间点>｜阶段：<起因/引爆/发酵/回应/反转/当下>｜事实：<一句话硬事实，25~65字>｜状态：<已核实 或 待核实>｜来源：<媒体/官方通报/用户提供>\n2. ...\n\n事件材料：\n${String(c.eventText || '').slice(0, 5000)}`;
  },
  styleTopics: (c) => {
    const isDraft = c.mode === 'draft';
    const useSearch = !!c.useSearch;
    const avoidBlock = Array.isArray(c.existingTitles) && c.existingTitles.length
      ? `\n\n【已发布文章避重清单（严禁撞题或重复雷同角度）】\n${c.existingTitles.slice(0, 25).map((t, i) => `${i + 1}. ${t}`).join('\n')}`
      : '';
    const seedBlock = c.seed
      ? `\n\n【用户限定领域 / 关键词（必须紧扣，不要跑题）】\n${c.seed}`
      : '\n\n【领域范围】不限领域（优先选普通人有强共鸣的日常消费、职场赚钱、小生意/商业观察、家庭生活或近期公共讨论，题材尽量拉开差异，不要 5 条全挤在同一个行业）。';
    const humanBlock = humanThemesGuide(c.humanThemes);

    let styleBlock = '';
    if (isDraft) {
      const toneDesc = c.tone === 'warm'
        ? '暖心版（对齐本博客第一篇《灯亮了，故事就从这里开始》：轻声、笃定、有微光与盼头，不设问、不制造焦虑、不贩卖恐慌，适合写具体生活里的小确幸、温柔瞬间或给人托底的陪伴感）'
        : '原味（按该分类已有文章的叙述口吻与观察视角：第一人称、从具体小事切入、克制真诚、有反差或思索感）';
      const sampleBlock = Array.isArray(c.sampleSummaries) && c.sampleSummaries.length
        ? `\n- 该分类已有文章气质参考（只体会选材口味与切入感，严禁照搬旧题）：\n${c.sampleSummaries.map((s, i) => `  ${i + 1}. 《${s.title}》${s.description ? ' — ' + s.description : ''}`).join('\n')}`
        : '';
      styleBlock = `【目标写作风格 · 博客分类文风】\n- 目标分类：${c.category || '随笔'}\n- 文风版本：${toneDesc}${sampleBlock}`;
    } else {
      const parts = [
        `- 风格版本：${c.packName || '原味实战版'}`,
        `- 目标框架：${c.frameNo || ''} · ${c.frameName || ''}`,
        c.frameShort ? `- 框架定位：${c.frameShort}` : '',
        c.humanSwitch ? `- 底层人性开关：${c.humanSwitch}` : '',
        c.engine ? `- 核心反转引擎 / 佐料：${c.engine}` : '',
        c.variantName ? `- 选定变体 / 轨道：${c.variantName}${c.variantDesc ? '（' + c.variantDesc + '）' : ''}` : '',
        c.intensityLabel ? `- 情绪张力尺度：${c.intensityLabel}` : '',
        c.sample ? `- 代表标本参考（只学结构张力，严禁照抄旧题材）：${c.sample}` : '',
      ].filter(Boolean);
      styleBlock = `【目标写作风格 · 内容写作框架】\n${parts.join('\n')}`;
    }

    const sourceRule = useSearch
      ? `【选题来源 · 联网搜今日真实热点（今天是 ${c.today}）】\n请先使用联网搜索，检索最近 72 小时内（优先近 24~48 小时）中文互联网正在发酵的真实热门事件/新闻/消费争议${c.seed ? `（重点围绕「${c.seed}」）` : ''}，再**专门筛选出 5~6 个天生最契合上述写作风格的真实事件**，把每个事件包装成可直接套进该风格开写的选题。\n硬性要求：\n1. 每一条都必须有真实公开报道或官方通报支撑，严禁编造事件、日期、数字或人名；\n2. 「素材」栏必须写明具体日期（YYYY-MM-DD）、核心硬事实与来源媒体/机构；\n3. 绝不要硬凑不搭的新闻，宁缺毋滥，确保每条事件都能顺滑按响上述风格的开关或骨架。`
      : `【选题来源 · AI 围绕风格基因精准脑暴（不联网）】\n请你反推最适合用上面这套风格写透的 **6 个高匹配度选题**（涵盖当下普通人最有切肤之痛的生活切片、商业/职场真相、消费暗坑或情绪共振点）。\n硬性要求：\n1. 每一条选题都必须**天生贴合**上述风格的核心反转、人性开关、变体轨道或语感气质，一看就知道用这套风格写会非常炸/非常戳人；\n2. 严禁虚构不存在的“某年某月某官方通报/假新闻”，常青观察与生活/行业现象请用真实普遍存在的场景表述；\n3. 6 条选题的切入场景要尽量错开，给作者丰富的挑选余地。`;

    return `你是中文个人博客「星星点灯」的资深主编，擅长“以风格定选题”——也就是先锁定一种写作风格，再精准找出最适合这种风格发挥最大威力的好选题。\n\n${styleBlock}${humanBlock}${seedBlock}\n\n${sourceRule}${avoidBlock}\n\n【严禁用词红线】\n全篇绝对禁止出现“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等政治化词汇，商业/生活表达请用“路子、做法、打法、门道、思路、选择、规矩、行当”等自然中文词。\n\n严格按下面格式输出 5~6 行，每行一条，不要小标题、不要开场白、不要解释、不要代码块：\n【选题1】<贴合该风格气质的候选标题，12~28字>｜素材：<${useSearch ? 'YYYY-MM-DD + 一句话真实核心事实 + 来源媒体' : '具体生活/行业切口或核心事实背景，25~60字'}>｜切入：<一句话讲清为什么最配当前风格、怎么按该风格骨架打响>｜标签：<${useSearch ? 'YYYY-MM-DD · 领域' : '领域/切口短标签'}>\n【选题2】……`;
  },
  enhanceReadability: (c) => `你是顶级爆款专栏主编，专门把“干巴巴、像 AI 论文、段落密密麻麻”的稿子，彻底改活成让读者一口气滑到底、忍不住点头转发的精修好文。

【本次精修铁律（必须逐条做到）】
1. **开头 3 句直接把最炸的画面/冲突拍到脸上**：如果原稿开头在讲抽象大道理、把最抓人的真实场景藏在了后面，立刻把最扎心的场景/具体账本/冲突句提到开头前 3 句！
2. **手机端短段呼吸排版**：砍碎所有超过 100 字的砖头长段！每段控制在 **1～3 句话（25～85 字）**，关键转折、反问与金句单独成行，读起来有呼吸感、有鼓点节奏。
3. **翻译掉所有纸面大词与 AI 味**：把“外部性风险、可控容器、存量周转率、底层防御失效、值得深思、综上所述”这类端着说话的词，全翻译成**算得出来的明白账、看得见的动作和接地气大白话**；彻底删掉“这间简陋会议室”“我和同行在老茶馆喝酽茶”这类出戏的虚构 AI 套路。
4. **每 250~350 字设 1 处视觉抓手**：合理穿插 \`**加粗核心金句**\`、\`>\` 短金句引用块，或极简对比要点，让扫读的读者也能一路被勾住。
5. **保住核心观点、真实数据与原稿锋芒**：绝不篡改已核实事实，绝不把锋利稿子洗成温吞鸡汤；去掉车轱辘重复话，留硬干货和画面感；结尾如果太像老师说教，改成一句戳心反问或让读者想接话的敞口收尾。
6. **严禁用词红线**：绝对禁止出现“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等政治化词汇。
7. **直接输出精修后的完整 Markdown 正文**，不要加任何前言、修改说明或代码块。${c.realMaterial ? '\n\n【🌶 作者补充的真料 / 真实细节（必须自然融进正文里）】\n' + c.realMaterial : ''}

【文章标题】${c.title || '（未填）'}

【待精修的原稿】
${String(c.body || '').slice(0, 9000)}`,
  planImages: (c) => {
    const count = Math.max(1, Math.min(4, Number(c.count) || 3));
    const styleKey = c.style || 'raw_photo';
    const styleSpecs = {
      raw_photo: {
        name: '📱 纪实手机直拍（最去 AI 味 · 真实中国日常空镜/手部细节）',
        rules: [
          '模拟真实普通人用手机或理光街拍机随手拍出的纪实直出照片：英文提示词优先使用 `candid raw snapshot taken on iPhone 15 Pro, unedited documentary realism, natural flat ambient light, slight everyday clutter, authentic Chinese urban/home setting, subtle natural imperfections, muted true-to-life colors`。',
          '【强烈避开人脸特写】AI 最容易在正脸和油腻打光上露馅！优先画「物件特写（收据、桌面、餐盒、茶杯、旧物件）、手部动作、环境空镜、窗外街景或远远的模糊背影」，尽量不要画清晰的人物正脸或半侧脸特写！',
          '【绝对禁用 AI 油腻词】严禁在 prompt 中出现 `cinematic, dramatic lighting, glowing, masterpiece, 8k, hyperrealistic, photorealistic, studio lighting, volumetric light, bokeh, teal and orange, neon, dreamy, ultra detailed`——这些词会触发廉价油腻 AI 塑料滤镜！',
        ],
      },
      editorial_film: {
        name: '🎞 杂志人文纪实（低饱和自然光 · 《人物》/三联杂志质感）',
        rules: [
          '模拟《三联生活周刊》《人物》等严肃中文杂志的现场人文摄影：使用 `editorial documentary photograph on 35mm Kodak Portra 400, overcast natural window light, quiet authentic Chinese daily environment, understated muted palette, honest unposed composition, natural grain`。',
          '画面克制冷静、有呼吸感与故事留白，优先拍真实环境、背影、手部细节与生活物件，避免夸张情绪表演和假精致样板间。',
          '【绝对禁用 AI 油腻词】严禁出现 `cinematic, dramatic lighting, glowing, masterpiece, 8k, hyperrealistic, studio lighting, neon, oversaturated, smooth skin`。',
        ],
      },
      magazine_illo: {
        name: '✏️ 杂志极简手绘插画（纽约客 / 经济学人专栏风 · 零塑料感）',
        rules: [
          '模拟《纽约客》《经济学人》等顶级思想专栏的纸本概念插画：使用 `minimalist editorial ink and muted watercolor illustration on textured off-white cotton paper, New Yorker magazine style, clean hand-drawn lines, conceptual visual metaphor, generous negative space, warm understated earthy tones`。',
          '用巧妙的「视觉隐喻」呼应文章观点（而不是死板照画写实照片），完全告别 AI 照片的塑胶恐怖谷，高级感与博客辨识度拉满。',
          '保持画面简洁干净、留白充足，绝不堆砌杂乱元素。',
        ],
      },
    };
    const spec = styleSpecs[styleKey] || styleSpecs.raw_photo;
    return `你是中文个人博客「星星点灯」的资深视觉总监，极度厌恶“油腻、塑料感、假精致、一眼 AI 生成”的配图。请通读下面的文章，策划 **${count} 张毫无 AI 味、真正高级耐看的配图方案**。

【本次选定视觉风格】${spec.name}
${spec.rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}

【结构要求】
- 第 1 张固定为 **封面图（role: "cover"，ratio: "16:9"）**：一眼抓住文章情绪核心或视觉隐喻；
- 其余 ${count - 1} 张为 **正文场景插图（role: "inline"，ratio: "16:9"）**：均匀分布在文章前中后段最需要视觉呼吸或情绪转折的段落后。
- **绝对无文字（NO TEXT）**：每条英文 prompt 结尾必须严格加上 \`no text, no words, no letters, no numbers, no watermark, no logo\`，防止出现乱码文字。
- **精准插入锚点（anchor）**：正文插图的 \`anchor\` 字段必须**原样摘抄文章中某一段结尾的 8~18 个连续汉字**（不改字、不加省略号），封面图 \`anchor\` 留空字符串 \`""\`。

【严格输出 JSON 数组（不要任何 Markdown 代码围栏、不要多余解释）】
[
  {
    "role": "cover",
    "ratio": "16:9",
    "anchor": "",
    "scene": "<15~30字中文画面说明，将作为图片 alt 说明>",
    "prompt": "<55~100词高质量英文生图提示词，严格遵守上方去 AI 味风格规则 + 结尾含 no text, no words, no letters, no numbers, no watermark, no logo>"
  },
  {
    "role": "inline",
    "ratio": "16:9",
    "anchor": "<从正文原样摘抄的8~18个连续汉字>",
    "scene": "<15~30字中文画面说明>",
    "prompt": "<55~100词高质量英文生图提示词...>"
  }
]

【文章标题】${c.title || '（未填）'}

【文章正文】
${String(c.body || '').slice(0, 7500)}`;
  },
};
const DRAFT_SYSTEM = '你是一位中文个人博客「星星点灯」的随笔作者，擅长从一件具体小事里写出层层递进的思索。语气像和老朋友聊天，第一人称、克制、真诚、有画面感，不堆术语、不写公文腔和励志鸡汤。绝对禁止使用“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等绝对政治化词汇（用“路子、做法、打法、思路、选择”等自然表达替代）。严格遵守用户要求的输出格式。';
// 暖心版以本博客第一篇《灯亮了，故事就从这里开始》为语感基准，动态读取以便日后改稿自动跟随
function warmReferenceText() {
  try {
    const p = path.join(postsDir(), 'first-light.md');
    if (!fs.existsSync(p)) return '';
    return fs.readFileSync(p, 'utf8').replace(/^---[\s\S]*?---\s*/, '').trim();
  } catch (_) { return ''; }
}
const DRAFT_TONE_STYLES = {
  default: {
    system: DRAFT_SYSTEM,
    sampleNote: '请认真体会它们的叙述方式、口吻、段落节奏、标题和收尾方式，然后围绕上面的灵感写一篇全新的文章。**严禁照搬样本里的事件、人物、案例、具体句子和比喻。**',
    titleHint: '<一个像样本那样有反差感或设问感的标题>',
    extra: '',
  },
  warm: {
    system: '你继承了中文个人博客「星星点灯」开篇《灯亮了，故事就从这里开始》的语感：轻声、笃定、干净、有微光。像在安静的夜里对读的人慢慢说话，不设问、不反差、不审视、不制造焦虑，也不堆道理和鸡汤。绝对禁止使用“路线、斗争、阶级、派系、站队、阵营、意识形态”等政治化词汇。严格遵守用户要求的输出格式。',
    sampleNote: '请体会所附文章的段落节奏与真诚感，但**只学结构与节奏，不模仿其中偏冷峻、反差或设问的语气**；同时重点参照下面这篇《灯亮了，故事就从这里开始》的治愈语感（标题、句式、小标题和收尾），然后围绕上面的灵感写一篇全新的暖心版文章。**严禁照搬任何样本里的事件、人物、案例、具体句子和比喻。**',
    titleHint: '<像《灯亮了，故事就从这里开始》那样短而轻、有画面、带一点亮意和盼头的标题，不要设问、不要反差、不要制造焦虑>',
    extra: '\n- 文风版本【暖心版 · 对齐第一篇《灯亮了，故事就从这里开始》】：\n  - 标题：短、轻、像一句温柔的招呼或一句轻轻落下的话，有画面、有余温，不设问、不制造反差、不吓唬人（如「……就从这里开始」「写给……的你」那种呼吸感，但不要用原句）\n  - 起笔：可用一句简短的题记（`> ✦ …… ✦` 样式）或一句独立成段的极短句轻轻起头，再落到一个具体、有温度的生活场景；不铺垫宏大背景，不先抛问题\n  - 行文：短段落，一段一两句，多用「不……但……」「无论……都要……」「不追求……只求……」这类温和笃定的句式；像和读的人安静地说话，克制、真诚、有画面感，不写「我以前以为……后来才明白……」的层层反问，不评判、不审视、不堆观点\n  - 结构：用 2~4 个温柔具体的小标题分层（如「关于……」「写给……的你」），可穿插一两组简短的 `-` 清单\n  - 收尾：把话轻轻递给正在读的人，用「谢谢你」「愿你……」「我们一起……」这类祝愿与陪伴收束，留一点光和盼头，读完让人觉得被稳稳托住、很治愈，不要喊口号或硬灌鸡汤\n  - 严禁照搬《灯亮了，故事就从这里开始》里的「灯」「星光」「长夜」「茶」「人间值得」等具体意象与句子，必须换成贴合本次灵感的新意象，只复刻它读起来的感觉',
  },
};

async function callGemini(prompt, { model, apiKey, maxOutputTokens = 8192, system = AI_SYSTEM, temperature = 0.85, useSearch = false } = {}) {
  const key = apiKey || BP_CFG.aiKey;
  const m = model || BP_CFG.aiModel;
  if (!key) throw new Error('请先在「设置 → Gemini AI」里填写免费 API Key');
  const fm = FREE_MODELS.find(x => x.id === m);
  if (fm) assertAiQuota(fm); // 免费层硬熔断；收费层按量计费，不受免费次数限制
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
  const temp = typeof temperature === 'number' && Number.isFinite(temperature) ? Math.max(0.1, Math.min(1.5, temperature)) : 0.85;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    systemInstruction: { parts: [{ text: system || AI_SYSTEM }] },
    generationConfig: { temperature: temp, maxOutputTokens },
  };
  if (useSearch) payload.tools = [{ google_search: {} }];
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        let msg = j?.error?.message || `HTTP ${r.status}`;
        if (useSearch && (r.status === 400 || /google_search|search|grounding|tool|not supported/i.test(msg))) {
          msg += '（当前模型可能不支持联网搜索，请换 Gemini 3.5/3.7/3.8 Flash，或改用手动粘贴）';
        }
        if (r.status === 429) {
          if (fm) {
            blockAiModelToday(fm);
            const e = new Error(`🛑 免费额度已用完（429）：${msg}。为防扣费已拦截该模型，请换模型或核对 AI Studio 后重置本机计数。`);
            e.code = 'AI_FREE_LIMIT'; throw e;
          }
          const e = new Error(`付费模型请求被限流（429）：${msg}。请稍后重试或到 AI Studio 核对付费层状态与账单。`);
          e.status = 429; throw e;
        }
        const e = new Error(msg); e.status = r.status;
        if (/API key|not found|permission|不支持联网/i.test(msg)) throw e;
        last = e; continue;
      }
      const cand = j.candidates?.[0] || {};
      const parts = cand.content?.parts || [];
      const nonThought = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
      const text = nonThought || parts.map(p => p.text || '').join('').trim();
      const finishReason = String(cand.finishReason || '');
      if (!text) throw new Error(finishReason === 'MAX_TOKENS' ? '输出被 token 上限截断，请缩短输入或换模型重试' : '模型返回了空内容，请重试');
      recordAiCall(m);
      recordAiTokens(m, j.usageMetadata);
      return {
        text, model: m, usage: j.usageMetadata || null,
        finishReason,
        truncated: finishReason === 'MAX_TOKENS',
        sources: extractGroundingSources(cand),
        searchQueries: cand.groundingMetadata?.webSearchQueries || [],
      };
    } catch (e) {
      last = e;
      if (e.code === 'AI_FREE_LIMIT' || e.status || /API key|模型|截断|空内容|不支持联网/.test(e.message)) throw e;
    }
  }
  throw last;
}
function aiPublic() {
  return { configured: !!BP_CFG.aiKey, model: BP_CFG.aiModel, models: aiModelsPublic(), paidPriceTable: PAID_PRICE_TABLE, guard: true };
}



function getCachedPosts() { return window.BP_POSTS_FULL || []; }
function warmReferenceText() {
  const p = getCachedPosts().find(x => x.slug === 'first-light');
  return p ? String(p.body || '').replace(/^---[\s\S]*?---\s*/, '').trim() : '';
}
function collectStyleSamples(category, maxSamples = 3, slugs = []) {
  const all = getCachedPosts();
  const toSample = x => {
    const b = String(x.body || '').trim();
    return { title: x.meta?.title || x.slug, description: x.meta?.description || '',
      excerpt: b.length > 2600 ? b.slice(0, 2000) + '\n\n……（中间略）……\n\n' + b.slice(-500) : b };
  };
  if (Array.isArray(slugs) && slugs.length) {
    const picked = [];
    for (const s of slugs.slice(0, 8)) {
      const p = all.find(x => x.slug === s);
      if (p && String(p.body || '').trim()) picked.push(toSample(p));
    }
    return picked;
  }
  return all.filter(x => (x.meta?.categories || []).includes(category) && String(x.body || '').trim().length >= 300)
    .sort((a, b) => (String(b.meta?.date) > String(a.meta?.date) ? 1 : -1))
    .slice(0, maxSamples).map(toSample);
}



// ---------- 免费语音合成（Google Gemini TTS 免费层 + 微软 Edge 神经语音） ----------
const TTS_FREE_MODELS = [
  { id: 'gemini-3.8-flash-tts', name: 'Gemini 3.8 Flash TTS（推荐 · 真人电台级）', rpm: 3, rpd: 15, note: '自然情感与呼吸感最强，免费层可用（单篇长文自动分 2~3 段合成）' },
  { id: 'gemini-3.8-flash-lite-tts', name: 'Gemini 3.8 Flash Lite TTS（轻量 · 更快）', rpm: 5, rpd: 30, note: '速度更快、免费额度更高，适合长文分段合成' },
  { id: 'gemini-2.5-flash-preview-tts', name: 'Gemini 2.5 Flash Preview TTS（经典备用）', rpm: 3, rpd: 15, note: '经典预览版（官方 2027-01-30 下线前可用）' },
];
const GEMINI_TTS_VOICES = [
  { id: 'Vindemiatrix', label: '温柔知性女声 · Vindemiatrix（推荐 · 随笔/治愈）' },
  { id: 'Algenib', label: '磁性沉稳男声 · Algenib（推荐 · 深夜电台/商业）' },
  { id: 'Aoede', label: '温暖清澈女声 · Aoede（自然叙事）' },
  { id: 'Leda', label: '轻盈亲切女声 · Leda（轻松日常）' },
  { id: 'Kore', label: '清晰干练女声 · Kore（观点/商业）' },
  { id: 'Charon', label: '低沉厚重男声 · Charon（深度思考）' },
  { id: 'Puck', label: '轻松自然男声 · Puck（朋友聊天）' },
  { id: 'Orus', label: '笃定成熟男声 · Orus（理性剖析）' },
];
const EDGE_TTS_VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓 · 温柔自然女声（推荐 · 最经典）' },
  { id: 'zh-CN-YunxiNeural', label: '云希 · 阳光故事男声（推荐 · 随笔/叙述）' },
  { id: 'zh-CN-YunjianNeural', label: '云健 · 沉稳磁性男声（商业/深度）' },
  { id: 'zh-CN-YunyangNeural', label: '云扬 · 专业沉稳男声（播报感）' },
  { id: 'zh-CN-XiaoyiNeural', label: '晓伊 · 亲切柔和女声（轻松生活）' },
  { id: 'zh-CN-liaoning-XiaobeiNeural', label: '晓北 · 亲切东北腔（接地气闲聊）' },
];

function ttsUsage(model) {
  const m = TTS_FREE_MODELS.find(x => x.id === model);
  if (!m) return null;
  const now = Date.now();
  const day = ptDay();
  const entry = aiUsageData[model]?.[day];
  const ts = Array.isArray(entry) ? entry : (entry?.ts || []);
  const base = Array.isArray(entry) ? 0 : (Number(entry?.base) || 0);
  const times = ts.filter(t => now - t < 36 * 3600 * 1000 && ptDay(new Date(t)) === day);
  const todayUsed = Math.max(0, base + times.length);
  const minuteUsed = times.filter(t => now - t < 60000).length;
  return {
    todayUsed, minuteUsed,
    rpd: m.rpd, rpm: m.rpm,
    dayLeft: Math.max(0, m.rpd - todayUsed),
    minuteLeft: Math.max(0, m.rpm - minuteUsed),
    dayBlocked: todayUsed >= m.rpd,
    minuteBlocked: minuteUsed >= m.rpm,
  };
}
function assertTtsQuota(m) {
  const u = ttsUsage(m.id);
  if (!u) return;
  if (u.dayBlocked) {
    const e = new Error(`🛑 已拦截防扣费：「${m.name}」今日免费调用已达本机保护上限（${u.todayUsed}/${m.rpd} 次），未发送任何请求，不会触发付费扣款。可切到「微软 Edge 永久免费语音」、换另一个 TTS 模型，或确认官方余量后点「重置今日计数」。`);
    e.code = 'AI_FREE_LIMIT'; throw e;
  }
  if (u.minuteBlocked) {
    const e = new Error(`⏸ 稍等片刻：「${m.name}」本分钟已用 ${u.minuteUsed}/${m.rpm} 次，为避免触发 429 限流，请等约 30~60 秒后继续。`);
    e.code = 'AI_FREE_LIMIT'; throw e;
  }
}
function blockTtsModelToday(m) {
  const rec = aiUsageData[m.id] || {};
  const day = ptDay();
  const [y, mo, d] = day.split('-').map(Number);
  const keepFrom = new Date(Date.UTC(y, mo - 1, d - 2)).toISOString().slice(0, 10);
  Object.keys(rec).forEach(k => { if (k < keepFrom) delete rec[k]; });
  const tokens = dayRec(m.id, day).tokens;
  rec[day] = { ts: [], base: m.rpd, tokens };
  aiUsageData[m.id] = rec;
  saveUsage();
}
function resetTtsUsage(model) {
  if (model) delete aiUsageData[model];
  else TTS_FREE_MODELS.forEach(m => { delete aiUsageData[m.id]; });
  saveUsage();
}
function cleanTextForSpeech(title, mdBody, includeTitle = true) {
  let s = String(mdBody || '').replace(/\r\n/g, '\n');
  s = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/^\s*\|?[-: ]+\|[-|: ]+$/gm, '')
    .replace(/^\s*#{1,6}\s*/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.、)]\s+/gm, '')
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\u2726\u272A\u2605\u2606\uFE0F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const lines = s.split('\n').map(x => x.trim()).filter(Boolean);
  const t = String(title || '').replace(/[\u2726\u272A\u2605\u2606\uFE0F]/g, '').trim();
  if (includeTitle && t) {
    const tEnd = /[。！？!?.…]$/.test(t) ? t : t + '。';
    return [tEnd, ...lines].join('\n\n');
  }
  return lines.join('\n\n');
}
function splitSpeechChunks(text, maxChars = 650) {
  const paras = String(text || '').replace(/\r\n/g, '\n').split(/\n+/).map(x => x.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  const pushBuf = () => { if (buf.trim()) { chunks.push(buf.trim()); buf = ''; } };
  for (const p of paras) {
    if (p.length <= maxChars) {
      if (buf && (buf.length + p.length + 2) > maxChars) pushBuf();
      buf = buf ? `${buf}\n\n${p}` : p;
      continue;
    }
    pushBuf();
    const sents = p.match(/[^。！？!?；;…]+(?:[。！？!?；;…]+["'”’）)]*|$)/g) || [p];
    for (const st of sents) {
      const s = st.trim();
      if (!s) continue;
      if (buf && (buf.length + s.length) > maxChars) pushBuf();
      if (s.length > maxChars) {
        for (let i = 0; i < s.length; i += maxChars) chunks.push(s.slice(i, i + maxChars));
      } else {
        buf += s;
      }
    }
    pushBuf();
  }
  pushBuf();
  return chunks;
}
async function callGeminiTTS(text, { model = 'gemini-3.8-flash-tts', voice = 'Vindemiatrix', apiKey, signal } = {}) {
  const key = apiKey || BP_CFG.aiKey;
  const fm = TTS_FREE_MODELS.find(x => x.id === model) || TTS_FREE_MODELS[0];
  if (!key) throw new Error('请先在「⚙ 设置 → Gemini AI」里填写免费 API Key');
  assertTtsQuota(fm);
  const clean = String(text || '').trim();
  if (!clean) throw new Error('朗读内容为空');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(fm.id)}:generateContent`;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: clean }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voice || 'Vindemiatrix' },
        },
      },
    },
  };
  let last;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
        signal,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        let msg = j?.error?.message || `HTTP ${r.status}`;
        if (r.status === 429) {
          blockTtsModelToday(fm);
          const e = new Error(`🛑 Gemini TTS 免费额度已达上限（429）：${msg}。已自动拦截防扣费，请切换「微软 Edge 永久免费语音」或换另一个 TTS 模型。`);
          e.code = 'AI_FREE_LIMIT'; throw e;
        }
        const e = new Error(msg); e.status = r.status;
        if (r.status === 400 || r.status === 401 || r.status === 403 || /API key|not found|permission/i.test(msg)) throw e;
        last = e; continue;
      }
      const parts = j.candidates?.[0]?.content?.parts || [];
      const audioPart = parts.find(p => p.inlineData && p.inlineData.data);
      if (!audioPart) throw new Error('模型未返回音频数据，请重试或换一个音色/模型');
      recordAiCall(fm.id);
      recordAiTokens(fm.id, j.usageMetadata);
      return {
        b64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
        model: fm.id,
        usage: j.usageMetadata || null,
      };
    } catch (e) {
      if (e?.name === 'AbortError') throw new Error('已取消语音生成');
      last = e;
      if (e.code === 'AI_FREE_LIMIT' || e.status || /API key|未返回音频|已取消/.test(e.message)) throw e;
    }
  }
  throw last;
}

window.BP_CORE = {
  FREE_MODELS, PAID_MODELS, PAID_PRICE_TABLE, ALL_MODELS, aiLimitText, aiModelsPublic, aiPublic, aiUsage, assertAiQuota, blockAiModelToday,
  TTS_FREE_MODELS, GEMINI_TTS_VOICES, EDGE_TTS_VOICES, ttsUsage, assertTtsQuota, blockTtsModelToday, resetTtsUsage, cleanTextForSpeech, splitSpeechChunks, callGeminiTTS,
  unquote, parseInlineList, KNOWN, parsePost, parsePostRaw, q, buildPost,
  parseLinks, buildLinks, safeSlug, cleanEnglishSlug, uniqueSlug,
  TOPIC_DIRECTION_GROUPS, ALL_TOPIC_DIRECTIONS, normDirections, isSmallAndBig, directionGuide,
  CHAIN_LOGIC_DEFS, CHAIN_LOGIC_ALIASES, normChainLogics, chainLogicGuide,
  parseGroups, parseChain, parseTopicOptions, parseStyleTopics, parseImagePlan, HUMAN_THEMES, normHumanThemes, buildTopicContext,
  shanghaiToday, isStaleDate, parseHotEvents, parseHotTimeline,
  AI_SYSTEM, AI_PROMPTS, DRAFT_SYSTEM, DRAFT_TONE_STYLES, callGemini,
  warmReferenceText, collectStyleSamples, getCachedPosts,
};
