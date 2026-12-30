// ---------------- S1/S2 导航、首页、命令面板、选区气泡 ----------------
function showHome() {
  if (typeof switchTab === 'function') switchTab('posts');
  $('#homeSec').hidden = false;
  $('#workArea').hidden = true;
  $('#packMenu').hidden = true;
  wbSetOpen(false);
  wbRenderHome();
  if (document.activeElement && $('#workArea').contains(document.activeElement)) document.activeElement.blur();
}
function showWork() {
  $('#homeSec').hidden = true;
  $('#workArea').hidden = false;
  if (typeof switchTab === 'function') switchTab('posts');
}
function runGo(act) {
  $('#packMenu').hidden = true;
  document.querySelectorAll('[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === act));
  switch (act) {
    case 'home': return showHome();
    case 'editor': case 'resume': return showWork();
    case 'hot': showWork(); return openHotModal();
    case 'topics': showWork(); return openTopicModal();
    case 'framework': showWork(); return openFrameModal();
    case 'draft': showWork(); return openDraftModal();
    case 'title': case 'desc': case 'tags': case 'outline':
    case 'polish': case 'continue': case 'custom':
      showWork(); return aiAction(act);
    case 'pack':
      showWork(); $('#packMenu').hidden = !$('#packMenu').hidden; return;
    case 'read': showWork(); return openRead();
    case 'import': showWork(); return $('#btnImportMd').click();
    case 'new': showWork(); return newPost();
    case 'posts': showWork(); wbSetOpen(false); $('#postPanel').style.display = ''; return $('#search').focus();
    case 'links': $('#homeSec').hidden = true; return switchTab('links');
    case 'settings': return openSettings();
    case 'save-draft': showWork(); return save(false);
    case 'publish': showWork(); return typeof prepubBeforePublish === 'function' ? prepubBeforePublish() : save(true);
    case 'prepub': showWork(); return openPrepub();
    case 'history': return openHistory();
    case 'ideaBank': return openIdeaBank();
    case 'persona': return window.BP_PERSONA?.openPersonaModal('personas');
    case 'batch': return window.BP_BATCH?.openBatchModal('setup');
    case 'cmd': return openCmd();
    case 'sync': return $('#btnSync').click();
    case 'site': return $('#btnSite').click();
  }
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); runGo(g.dataset.go); return; }
  if (!e.target.closest('#packMenu') || e.target.closest('[data-ai]')) $('#packMenu').hidden = true;
  if (!e.target.closest('.md-more')) $('#mdMenu').hidden = true;
  if (!e.target.closest('.ai-more')) { const am = $('#aiMoreMenu'); if (am) am.hidden = true; }
});
$('#btnMdMore').onclick = e => { e.stopPropagation(); $('#mdMenu').hidden = !$('#mdMenu').hidden; };
$('#mdMenu').addEventListener('click', e => { if (e.target.closest('button')) $('#mdMenu').hidden = true; });
if ($('#btnAiMore')) $('#btnAiMore').onclick = e => { e.stopPropagation(); $('#aiMoreMenu').hidden = !$('#aiMoreMenu').hidden; };
if ($('#aiMoreMenu')) $('#aiMoreMenu').addEventListener('click', e => { if (e.target.closest('button')) $('#aiMoreMenu').hidden = true; });
if ($('#btnMetaToggle')) $('#btnMetaToggle').onclick = () => {
  const b = $('#metaBody');
  b.hidden = !b.hidden;
  $('#btnMetaToggle').textContent = b.hidden ? '📋 文章信息 ▾' : '📋 收起信息 ▴';
};

const CMD_BASE = [
  { t: '① 按热门事件成文', d: '搜热点/粘贴事件 → 拆时间线 → 选节点 → 选框架 → 成稿', i: '🔥', k: '成文', go: 'hot' },
  { t: '② AI 选题成文', d: '方向标签/拆人群 → 五步联想 → 选定选题 → 选框架 → 成稿', i: '💡', k: '成文', go: 'topics' },
  { t: '③ 选框架成文', d: '选十大框架（原味/AI留存版）→ 填灵感/选题 → 按框架写整篇', i: '📐', k: '成文', go: 'framework' },
  { t: '④ 按灵感成文', d: '选分类 + 模仿文章 + 暖心/原味 + 写下灵感 → 写整篇', i: '✍', k: '成文', go: 'draft' },
  { t: '拟标题', d: '根据正文生成 5 个标题候选', i: '📝', k: 'AI', go: 'title' },
  { t: '写摘要', d: '根据正文生成摘要并填入摘要框', i: '📄', k: 'AI', go: 'desc' },
  { t: '加标签', d: '根据正文生成标签并加入', i: '🏷', k: 'AI', go: 'tags' },
  { t: '起大纲', d: '根据标题生成 Markdown 大纲并插入正文', i: '🗂', k: 'AI', go: 'outline' },
  { t: '润色选中', d: '润色正文中选中的文字', i: '✨', k: 'AI', go: 'polish' },
  { t: '续写', d: '续写正文中选中的文字', i: '✍️', k: 'AI', go: 'continue' },
  { t: '自定义指令', d: '给 AI 发自定义写作指令', i: '🛠', k: 'AI', go: 'custom' },
  { t: '朗读', d: '免费语音朗读，可试听全文或选中段落', i: '🔊', k: '辅助', go: 'read' },
  { t: '导入 .md', d: '选择本地 .md 文件，按原文载入正文', i: '📥', k: '辅助', go: 'import' },
  { t: '新建文章', d: '清空表单开始写新文章', i: '＋', k: '编辑', go: 'new' },
  { t: '开始写作首页', d: '返回四条成文路径与全部功能目录', i: '🏠', k: '导航', go: 'home' },
  { t: '进入编辑器', d: '打开正文编辑与预览分屏', i: '✎', k: '编辑', go: 'editor' },
  { t: '文章列表', d: '展开左侧文章列表面板', i: '📄', k: '管理', go: 'posts' },
  { t: '网址导航', d: '管理 source/_data/link.yml', i: '🧭', k: '管理', go: 'links' },
  { t: '设置', d: 'GitHub 令牌、站点与 Gemini 模型', i: '⚙', k: '管理', go: 'settings' },
  { t: '暂存草稿', d: '暂存为浏览器草稿，不提交 GitHub', i: '💾', k: '发布', go: 'save-draft' },
  { t: '发布前检查', d: '标题、摘要、截断、断图与敏感词逐项核对', i: '🛡', k: '发布', go: 'prepub' },
  { t: '成文历史', d: '查看、对比与恢复 AI 生成的文章版本', i: '🕒', k: '管理', go: 'history' },
  { t: '灵感库', d: '收藏热点、选题与随手灵感笔记', i: '⭐', k: '管理', go: 'ideaBank' },
  { t: '发布到网站', d: '提交到 GitHub 并自动部署', i: '🚀', k: '发布', go: 'publish' },
];
let cmdList = [], cmdIdx = 0;
function cmdItems() {
  const base = CMD_BASE.map(x => ({ ...x, run: () => runGo(x.go) })).concat([
    { t: '✨ 增强可读性', d: '短段呼吸排版 + 纸面词翻人话 + 提画面加金句', i: '✨', k: '单点工具', run: () => { showWork(); $('#btnEnhanceMain')?.click(); } },
    { t: '🎨 免费配图（硅基流动 / Flow）', d: 'AI 策划封面与正文插图，手机/电脑全跨端免费出图', i: '🎨', k: '单点工具', run: () => { showWork(); $('#btnFlowImgMain')?.click(); } },
    { t: '🎙 生成文章语音 (MP3)', d: 'Gemini 免费 TTS / 微软 Edge 神经语音生成播客 MP3', i: '🎙', k: '单点工具', run: () => { showWork(); $('#btnTtsOpen')?.click(); } },
    { t: '🎭 人格库', d: '内置 6 人格 / 我的与导入人格 / 粘贴提示词', i: '🎭', k: '人格', run: () => window.BP_PERSONA?.openPersonaModal('personas') },
    { t: '＋ 粘贴人格提示词', d: '直接粘贴整段人格提示词，一键存为人格卡', i: '📋', k: '人格', run: () => window.BP_PERSONA?.openPastePersona() },
    { t: '🚀 一稿多发（17 平台多选）', d: '沿用当前人格批量生成公众号/小红书/抖音/知乎等版本', i: '🚀', k: '平台', run: () => { showWork(); window.BP_PERSONA?.openMultiPlatformModal('main'); } },
    { t: '🧹 去 AI 味检测与逐句对照', d: '0 额度本地评分 + 逐句对照与单句还原 + 事实保护', i: '🧹', k: '去AI味', run: () => { showWork(); window.BP_PERSONA?.openDeaiDiffModal('main'); } },
    { t: '📱 管理平台档案 (17 平台)', d: '编辑各平台字数、结构、标题与禁用词规范', i: '📱', k: '平台', run: () => window.BP_PERSONA?.openPersonaModal('platforms') },
    { t: '📚 批量成文（一次生成 N 篇）', d: '多选题 / 一题多人格 / 一题多角度 × 多平台批量生成、审阅与单 Commit 发布', i: '📚', k: '批量', run: () => window.BP_BATCH?.openBatchModal('setup') },
  ]);
  const posts = (state.info?.posts || []).map(p => ({
    t: p.title || p.slug, d: '打开文章 · ' + String(p.date || '').slice(0, 16) + ' · ' + ((p.categories || []).join('/') || '未分类'), i: '📄', k: '文章',
    run: () => { showWork(); openPost(p.slug); },
  }));
  return base.concat(posts);
}
function renderCmd() {
  const q = $('#cmdInput').value.trim().toLowerCase();
  cmdList = cmdItems().filter(x => !q || (x.t + ' ' + (x.d || '') + ' ' + (x.k || '')).toLowerCase().includes(q));
  if (cmdIdx >= cmdList.length) cmdIdx = 0;
  $('#cmdList').innerHTML = cmdList.length ? cmdList.map((x, i) => `<div class="cmd-item ${i === cmdIdx ? 'on' : ''}" data-ci="${i}"><span class="ci-ico">${x.i}</span><span class="ci-main"><div class="ci-t">${esc(x.t)}</div><div class="ci-d">${esc(x.d)}</div></span><span class="ci-k">${esc(x.k)}</span></div>`).join('') : '<div class="empty">没有匹配的功能</div>';
  $('#cmdList').querySelectorAll('.cmd-item').forEach(el => el.onclick = () => execCmd(+el.dataset.ci));
}
function execCmd(i) {
  const it = cmdList[i]; if (!it) return;
  closeModal('cmdModal');
  it.run();
}
function openCmd() {
  cmdIdx = 0; $('#cmdInput').value = ''; renderCmd(); openModal('cmdModal');
  setTimeout(() => { $('#cmdInput').focus(); $('#cmdInput').select(); }, 0);
}
$('#btnCmdPalette').onclick = openCmd;
$('#cmdInput').addEventListener('input', () => { cmdIdx = 0; renderCmd(); });
$('#cmdInput').addEventListener('keydown', e => {
  const n = cmdList.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); cmdIdx = (cmdIdx + 1) % Math.max(1, n); renderCmd(); $('#cmdList .cmd-item.on')?.scrollIntoView({ block: 'nearest' }); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); cmdIdx = (cmdIdx - 1 + Math.max(1, n)) % Math.max(1, n); renderCmd(); $('#cmdList .cmd-item.on')?.scrollIntoView({ block: 'nearest' }); }
  else if (e.key === 'Enter') { e.preventDefault(); execCmd(cmdIdx); }
  else if (e.key === 'Escape') { e.preventDefault(); closeModal('cmdModal'); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cmdModal').classList.contains('show')) closeModal('cmdModal'); });

(function initSelBubble() {
  const bub = $('#selBubble');
  function hide() { bub.hidden = true; }
  function caretXY(pos) {
    const cs = getComputedStyle(ta), div = document.createElement('div');
    ['font', 'lineHeight', 'padding', 'border', 'width', 'boxSizing', 'whiteSpace', 'wordWrap', 'letterSpacing', 'tabSize'].forEach(p => div.style[p] = cs[p]);
    div.style.position = 'fixed'; div.style.left = '-99999px'; div.style.top = '0'; div.style.visibility = 'hidden'; div.style.height = 'auto'; div.style.overflow = 'hidden';
    div.appendChild(document.createTextNode(ta.value.slice(0, pos)));
    const span = document.createElement('span'); span.textContent = ta.value.slice(pos) || '.'; div.appendChild(span);
    document.body.appendChild(div);
    const dr = div.getBoundingClientRect(), sr = span.getBoundingClientRect(), br = ta.getBoundingClientRect();
    const x = br.left + (sr.left - dr.left), y = br.top + (sr.top - dr.top);
    div.remove();
    return { x, y };
  }
  function show() {
    if (document.activeElement !== ta || $('#workArea').hidden || !$('#homeSec').hidden) return hide();
    const s = ta.selectionStart, e = ta.selectionEnd;
    if (e <= s || !ta.value.slice(s, e).trim()) return hide();
    const p = caretXY(s);
    bub.hidden = false;
    const w = bub.offsetWidth, h = bub.offsetHeight;
    bub.style.left = Math.min(Math.max(8, p.x - w / 2), Math.max(8, innerWidth - w - 8)) + 'px';
    let top = p.y - h - 10; if (top < 8) top = p.y + 26;
    bub.style.top = top + 'px';
  }
  ['mouseup', 'keyup', 'select'].forEach(ev => ta.addEventListener(ev, () => setTimeout(show, 0)));
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta && !bub.contains(document.activeElement)) hide(); }, 120));
  bub.addEventListener('mousedown', e => e.preventDefault());
  bub.addEventListener('click', e => {
    const b = e.target.closest('[data-sel]'); if (!b) return;
    const act = b.dataset.sel; hide();
    if (act === 'read') {
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
      if (sel) readStart(sel); else toast('请先在正文里选中一段文字', 'err');
    } else aiAction(act);
  });
  window.addEventListener('scroll', hide, true);
  document.addEventListener('mousedown', e => { if (!bub.contains(e.target) && e.target !== ta) hide(); });
})();

// ---------------- S4 接着上次 + 最近编辑（localStorage 持久化） ----------------
const WB_SESS = 'bp_last_session_v1', WB_RECENT = 'bp_recent_posts_v1', WB_DRAFT = 'bp_autosave_draft_v1';
let wbSaveT;
function wbFmtTime(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function wbUpdateWordCount() {
  const el = $('#wbWordCount'); if (el) el.textContent = ($('#body').value || '').replace(/\s+/g, '').length + ' 字';
}
function wbShowAutoHint() {
  const el = $('#wbAutoHint'); if (!el) return;
  const d = new Date();
  el.textContent = `· 已自动本地暂存 ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function wbPersist(force) {
  clearTimeout(wbSaveT);
  wbSaveT = setTimeout(() => {
    try {
      if (!localStorage.getItem(WB_SESS) && !state.dirty && !$('#title').value.trim() && !$('#body').value.trim() && !$('#slug').value.trim()) return;
      const title = $('#title').value.trim() || '（未命名新文章）';
      const slug = state.current?.slug || $('#slug').value.trim() || '';
      const ts = Date.now();
      localStorage.setItem(WB_SESS, JSON.stringify({ path: wbPath, step: wbActive, slug, title, updatedAt: ts }));
      const key = slug || ('title:' + title);
      const recent = (JSON.parse(localStorage.getItem(WB_RECENT) || '[]') || []).filter(x => (x.slug ? x.slug : 'title:' + (x.title || '')) !== key);
      recent.unshift({ slug, title, updatedAt: ts });
      localStorage.setItem(WB_RECENT, JSON.stringify(recent.slice(0, 8)));
      if (state.dirty) localStorage.setItem(WB_DRAFT, JSON.stringify({ slug, title, body: $('#body').value, desc: $('#desc').value, date: $('#date').value, cover: $('#cover').value, tags: state.tags, cats: state.cats, updatedAt: ts }));
      wbRenderHome();
      wbShowAutoHint();
    } catch (_) {}
  }, force ? 0 : 350);
}
function wbRenderHome() {
  let s = null, recent = [];
  try { s = JSON.parse(localStorage.getItem(WB_SESS) || 'null'); recent = JSON.parse(localStorage.getItem(WB_RECENT) || '[]') || []; } catch (_) {}
  const bar = $('#wbResumeBar');
  if (s && bar) {
    bar.hidden = false;
    const pathName = WB_PATHS[s.path]?.name || '① 热点';
    const stepName = WB_PATHS[s.path]?.steps.find(x => x[0] === s.step)?.[1] || WB_STEP_LABEL[s.step] || '1.热点';
    $('#wbResumeTitle').textContent = `接着上次写：${s.title || '（未命名）'}`;
    $('#wbResumeMeta').textContent = `${pathName} · ${stepName} · ${wbFmtTime(s.updatedAt)}`;
  } else if (bar) bar.hidden = true;
  const rb = $('#wbRecentBar'), list = $('#wbRecentList');
  if (rb) rb.hidden = !recent.length;
  if (list) {
    list.innerHTML = recent.slice(0, 8).map((r, i) => `<button type="button" class="wb-pill" data-wbi="${i}" title="${esc(r.title)} · ${wbFmtTime(r.updatedAt)}">📄 ${esc(r.title || '未命名')} <small>${wbFmtTime(r.updatedAt)}</small></button>`).join('');
    list.querySelectorAll('[data-wbi]').forEach(b => b.onclick = () => {
      const r = recent[+b.dataset.wbi]; if (r) wbOpenRecent(r);
    });
  }
}
async function wbResume() {
  let s = null, d = null;
  try { s = JSON.parse(localStorage.getItem(WB_SESS) || 'null'); d = JSON.parse(localStorage.getItem(WB_DRAFT) || 'null'); } catch (_) {}
  if (!s) return;
  showWork();
  state.dirty = false;
  if (d && d.slug === (s.slug || '') && (d.title || d.body) && d.updatedAt >= (s.updatedAt || 0) - 1000) {
    state.current = null;
    fillForm({ slug: d.slug, meta: { title: d.title, date: d.date, tags: d.tags || [], categories: d.cats || [], description: d.desc, cover: d.cover }, body: d.body });
    renderList(); updateButtons(); setDirty(false);
    $('#saveHint').textContent = '已恢复上次自动暂存的草稿（尚未发布）';
  } else if (s.slug && (state.info?.posts || []).some(p => p.slug === s.slug)) {
    await openPost(s.slug);
  }
  wbPath = WB_PATHS[s.path] ? s.path : 'hot';
  const step = s.step === 'stResult' && !wbResultReady ? WB_PATHS[wbPath].steps[0][0] : s.step;
  if (step && document.getElementById(step)) studioShow(step);
  else wbSetOpen(true);
  toast('已恢复上次写作现场', 'ok');
}
async function wbOpenRecent(r) {
  showWork();
  if (r.slug && (state.info?.posts || []).some(p => p.slug === r.slug)) { state.dirty = false; await openPost(r.slug); }
  else if (r.title) { $('#title').value = r.title; markDirty(); }
  wbSetOpen(true);
}
$('#btnWbResume').onclick = wbResume;

// ---------------- S5 成文历史 / 灵感库 / 发布前检查 ----------------
const HIST_KEY = 'bp_gen_history_v1', IDEA_KEY = 'bp_idea_bank_v1';
function s5Load(key) { try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } }
function s5Save(key, list) { try { localStorage.setItem(key, JSON.stringify(list)); } catch (_) {} }
function s5Time(ts) { const d = new Date(ts || Date.now()); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
function s5Words(s) { return String(s || '').replace(/\s+/g, '').length; }
async function s5Copy(text) {
  try { await navigator.clipboard.writeText(text); toast('已复制', 'ok'); }
  catch (_) {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); try { document.execCommand('copy'); toast('已复制', 'ok'); } catch (__) { toast('复制失败，请手动选中复制', 'err'); } t.remove();
  }
}
function s5Diff(a, b) {
  const A = String(a || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 300);
  const B = String(b || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 300);
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const rows = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { rows.push(['same', A[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { rows.push(['del', '- ' + A[i]]); i++; }
    else { rows.push(['add', '+ ' + B[j]]); j++; }
  }
  while (i < n) rows.push(['del', '- ' + A[i++]]);
  while (j < m) rows.push(['add', '+ ' + B[j++]]);
  return rows;
}

// 1. 成文历史
function histAdd(source, title, content) {
  const txt = String(content || '');
  if (!txt.trim()) return;
  const list = s5Load(HIST_KEY);
  list.unshift({
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    time: Date.now(), source: source || 'AI 成稿', title: String(title || '').trim() || '（无标题）',
    content: txt, preview: txt.replace(/\s+/g, ' ').slice(0, 120),
  });
  s5Save(HIST_KEY, list.slice(0, 30));
}
let histSel = null, histCompare = false;
function histCur() {
  const list = s5Load(HIST_KEY);
  if (!list.length) return null;
  if (!histSel || !list.some(x => x.id === histSel)) histSel = list[0].id;
  return list.find(x => x.id === histSel) || list[0];
}
function histRender() {
  const list = s5Load(HIST_KEY), rec = histCur();
  $('#histCount').textContent = `共 ${list.length} 条（最多保留 30 条）`;
  $('#histList').innerHTML = list.length ? list.map(x => `
    <button type="button" class="s5-item ${rec && rec.id === x.id ? 'on' : ''}" data-hid="${esc(x.id)}">
      <div class="t">${esc(x.title)}</div>
      <div class="m"><span class="s5-tag">${esc(x.source)}</span><span>${s5Words(x.content)} 字</span><span>${s5Time(x.time)}</span></div>
    </button>`).join('') : '<div class="empty">还没有 AI 成稿记录</div>';
  $('#histList').querySelectorAll('[data-hid]').forEach(b => b.onclick = () => { histSel = b.dataset.hid; histRender(); });
  $('#btnHistCompare').classList.toggle('pri', histCompare);
  $('#btnHistCompare').textContent = histCompare ? '⇄ 返回完整内容' : '⇄ 对比当前正文';
  if (!rec) { $('#histCurMeta').textContent = ''; $('#histView').innerHTML = '<div class="empty">生成一篇 AI 成稿后会自动留存到这里</div>'; return; }
  $('#histCurMeta').textContent = `${esc(rec.source)} · ${esc(rec.title)} · ${s5Words(rec.content)} 字 · ${s5Time(rec.time)}`;
  if (histCompare) {
    const rows = s5Diff(rec.content, $('#body').value);
    $('#histView').innerHTML = `<div class="s5-diff"><div class="s5-diff-hd">🕒 历史成稿（红色 -） vs 📝 当前正文（绿色 +）</div>${rows.map(([c, t]) => `<div class="${c}">${esc(t)}</div>`).join('')}</div>`;
  } else {
    $('#histView').innerHTML = `<div class="s5-content">${esc(rec.content)}</div>`;
  }
}
function openHistory() { histSel = null; histCompare = false; histRender(); openModal('historyModal'); }
$('#btnHistCompare').onclick = () => { histCompare = !histCompare; histRender(); };
$('#btnHistRestore').onclick = () => {
  const rec = histCur(); if (!rec) return toast('暂无历史记录', 'err');
  if (!confirm(`用这条历史成稿覆盖当前正文？\n\n来源：${rec.source} · ${rec.title}（${s5Words(rec.content)} 字）`)) return;
  $('#body').value = rec.content; markDirty(); updatePreview(); closeModal('historyModal'); toast('已恢复到正文', 'ok');
};
$('#btnHistAppend').onclick = () => {
  const rec = histCur(); if (!rec) return toast('暂无历史记录', 'err');
  const ta2 = $('#body'); ta2.setRangeText((ta2.value.trim() ? '\n\n' : '') + rec.content, ta2.value.length, ta2.value.length, 'end');
  markDirty(); updatePreview(); closeModal('historyModal'); toast('已追加到正文末尾', 'ok');
};
$('#btnHistCopy').onclick = () => { const rec = histCur(); if (rec) s5Copy(rec.content); };
$('#btnHistDelete').onclick = () => {
  const rec = histCur(); if (!rec) return;
  if (!confirm(`删除这条历史记录「${rec.title}」？`)) return;
  s5Save(HIST_KEY, s5Load(HIST_KEY).filter(x => x.id !== rec.id));
  histSel = null; histRender(); toast('已删除历史记录', 'ok');
};

// 2. 灵感库
const IB_TYPE = { hot: '🔥 热点', topic: '💡 选题', note: '📝 随手记' };
let ibFilter = 'all', ibQuery = '';
function ibBadges() {
  const n = s5Load(IDEA_KEY).length;
  ['#ibNavBadge', '#ibHomeBadge', '#ibWbBadge'].forEach(s => { const el = $(s); if (el) el.textContent = n ? String(n) : ''; });
}
function ibAdd(type, title, detail, tags) {
  title = String(title || '').trim();
  if (!title) return false;
  const list = s5Load(IDEA_KEY);
  if (list.some(x => x.title === title && x.type === type)) { toast('灵感库中已有相同条目，未重复收藏'); return false; }
  list.unshift({
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    type: type || 'note', title, detail: String(detail || '').trim(),
    tags: Array.isArray(tags) ? tags.filter(Boolean).map(String) : [], time: Date.now(),
  });
  s5Save(IDEA_KEY, list.slice(0, 200)); ibBadges();
  if ($('#ideaBankModal').classList.contains('show')) ibRender();
  toast('已存入灵感库 ⭐', 'ok'); return true;
}
function ibRender() {
  const list = s5Load(IDEA_KEY), q = ibQuery.trim().toLowerCase();
  $('#ibCount').textContent = `共 ${list.length} 条收藏`;
  document.querySelectorAll('[data-ib-filter]').forEach(b => b.classList.toggle('on', b.dataset.ibFilter === ibFilter));
  const shown = list.filter(x => (ibFilter === 'all' || x.type === ibFilter) && (!q || [x.title, x.detail, ...(x.tags || [])].join(' ').toLowerCase().includes(q)));
  $('#ibList').innerHTML = shown.length ? shown.map(it => `
    <div class="ib-card" data-iid="${esc(it.id)}">
      <div class="hd"><span class="s5-tag ${esc(it.type)}">${IB_TYPE[it.type] || '📝 随手记'}</span><span class="tt">${esc(it.title)}</span><span class="hint">${s5Time(it.time)}</span></div>
      ${it.detail ? `<div class="dt">${esc(it.detail)}</div>` : ''}
      ${(it.tags || []).length ? `<div class="m" style="margin-top:5px">${it.tags.map(t => `<span class="s5-tag">${esc(t)}</span>`).join(' ')}</div>` : ''}
      <div class="ops">
        <button type="button" class="pri" data-ib-op="frame" title="填入框架选题框并打开路径 ③">📐 送去选框架成文</button>
        <button type="button" data-ib-op="draft" title="填入灵感框并打开路径 ④">✍ 送去灵感成文</button>
        <button type="button" data-ib-op="title">填入文章标题</button>
        <button type="button" class="danger" data-ib-op="del">删除</button>
      </div>
    </div>`).join('') : '<div class="empty">没有符合条件的收藏，可点右上角「新建随手灵感」或去收藏热点 / 选题</div>';
  $('#ibList').querySelectorAll('[data-ib-op]').forEach(b => b.onclick = () => ibAction(b.closest('.ib-card').dataset.iid, b.dataset.ibOp));
}
function ibAction(id, op) {
  const it = s5Load(IDEA_KEY).find(x => x.id === id); if (!it) return;
  const text = [it.title, it.detail].filter(Boolean).join('\n');
  if (op === 'frame') {
    closeModal('ideaBankModal'); showWork();
    $('#frameTopic').value = text;
    openFrameModal();
    toast('已填入框架选题框，选好框架即可成文', 'ok');
  } else if (op === 'draft') {
    closeModal('ideaBankModal'); showWork();
    Promise.resolve(openDraftModal()).then(() => { $('#draftInsp').value = text; });
    toast('已带入灵感成文框，点「按这个灵感写文章」即可', 'ok');
  } else if (op === 'title') {
    $('#title').value = it.title; markDirty(); updatePreview(); closeModal('ideaBankModal'); showWork(); toast('已填入文章标题', 'ok');
  } else if (op === 'del') {
    if (!confirm(`删除收藏「${it.title}」？`)) return;
    s5Save(IDEA_KEY, s5Load(IDEA_KEY).filter(x => x.id !== id)); ibBadges(); ibRender(); toast('已删除收藏', 'ok');
  }
}
function openIdeaBank() { ibRender(); openModal('ideaBankModal'); }
ibBadges();
document.querySelectorAll('[data-ib-filter]').forEach(b => b.onclick = () => { ibFilter = b.dataset.ibFilter; ibRender(); });
$('#ibSearch').addEventListener('input', e => { ibQuery = e.target.value; ibRender(); });
$('#btnIbNew').onclick = () => { const box = $('#ibAddBox'); box.hidden = !box.hidden; if (!box.hidden) $('#ibNewTitle').focus(); };
$('#btnIbAddCancel').onclick = () => { $('#ibAddBox').hidden = true; };
$('#btnIbAddSave').onclick = () => {
  const title = $('#ibNewTitle').value.trim();
  if (!title) return toast('请先填写灵感标题', 'err');
  const tags = $('#ibNewTags').value.split(/[，,、\n]+/).map(s => s.trim()).filter(Boolean);
  if (ibAdd('note', title, $('#ibNewDetail').value, tags)) {
    $('#ibNewTitle').value = ''; $('#ibNewDetail').value = ''; $('#ibNewTags').value = ''; $('#ibAddBox').hidden = true;
  }
};
$('#btnWbHistory').onclick = openHistory;
$('#btnWbIdeaBank').onclick = openIdeaBank;
$('#btnFrameTopicStar').onclick = () => {
  const v = $('#frameTopic').value.trim();
  if (!v) return toast('先填写要写的主题或素材', 'err');
  ibAdd('topic', v.split('\n')[0].slice(0, 60), v, []);
};
$('#btnDraftInspStar').onclick = () => {
  const v = $('#draftInsp').value.trim();
  if (!v) return toast('先写下灵感', 'err');
  ibAdd('topic', v.split('\n')[0].slice(0, 60), v, [$('#draftCat').value]);
};
$('#btnTopicInspStar').onclick = () => {
  const v = $('#topicInsp').value.trim();
  if (!v) return toast('先写下事件或灵感', 'err');
  ibAdd('topic', v.split('\n')[0].slice(0, 60), v, topicDirs());
};
$('#btnHotTimelineStar').onclick = () => {
  const headline = hotEventHeadline();
  if (!headline && !$('#hotInput').value.trim()) return toast('先点选一条热点或粘贴事件', 'err');
  ibAdd('hot', headline || '热点事件', $('#hotInput').value.trim(), [hotState.category]);
};

// 3. 发布前检查
const PP_RISK_WORDS = ['国家级', '第一品牌', '全网第一', '销量第一', '世界第一', '绝对', '100%有效', '百分百有效', '根治', '包治百病', '包治', '稳赚不赔', '稳赚', '必赚', '躺赚', '全网最低', '最便宜', '最高级', '顶级', '至尊', '极品', '无敌', '最佳', '最强', '最安全', '最有效', '唯一', '首选', '独家秘方', '祖传秘方', '特效', '万能', '零风险', '永久', '包过', '彻底解决', '一次性解决', '绝无仅有', '史无前例', '驰名商标', '免检产品', '暴利', '领先全球'];
let ppResult = [], prepubSkip = false;
function prepubChecks() {
  const title = $('#title').value.trim(), desc = $('#desc').value.trim(), cover = $('#cover').value.trim();
  const body = $('#body').value, words = s5Words(body), out = [];
  if (!title) out.push({ st: 'err', t: '标题', d: '标题为空，发布前请务必填写。' });
  else if (title.length < 6 || title.length > 40) out.push({ st: 'warn', t: '标题', d: `当前 ${title.length} 字，建议 6–40 字：${esc(title)}` });
  else out.push({ st: 'ok', t: '标题', d: `${title.length} 字，符合 6–40 字建议。` });
  if (!desc) out.push({ st: 'warn', t: '摘要（#desc）', d: '摘要描述未填写，会影响首页卡片与搜索引擎展示。' });
  else out.push({ st: 'ok', t: '摘要（#desc）', d: `已填写 ${desc.length} 字。` });
  const cats = state.cats || [], tags = state.tags || [];
  if (!cats.length || !tags.length) out.push({ st: 'warn', t: '分类与标签', d: `分类：${cats.length ? esc(cats.join('、')) : '<b>未选</b>'}；标签：${tags.length ? esc(tags.join('、')) : '<b>未选</b>'}。建议至少各选 1 个。` });
  else out.push({ st: 'ok', t: '分类与标签', d: `分类：${esc(cats.join('、'))} · 标签：${esc(tags.join('、'))}` });
  if (!cover) out.push({ st: 'warn', t: '封面图（#cover）', d: '封面图未填写，将使用主题默认封面。' });
  else out.push({ st: 'ok', t: '封面图（#cover）', d: '已填写封面地址。' });
  const hasMore = /<!--\s*more\s*-->/.test(body);
  const bodyNotes = [];
  if (words < 100) bodyNotes.push(`正文仅 <b>${words}</b> 字，偏短（建议 ≥100 字）`);
  if (!hasMore) bodyNotes.push('未包含 <code>&lt;!-- more --&gt;</code> 摘要截断标记');
  if (bodyNotes.length) out.push({ st: 'warn', t: '正文字数 & 摘要截断', d: bodyNotes.join('；') + '。', action: !hasMore ? 'insert-more' : '' });
  else out.push({ st: 'ok', t: '正文字数 & 摘要截断', d: `正文 ${words} 字，已包含摘要截断标记。` });
  const urls = [], imgRe = /!\[([^\]]*)\]\(([^)]*)\)/g; let m;
  while ((m = imgRe.exec(body))) urls.push({ label: `正文图片「${m[1] || '无描述'}」`, url: (m[2] || '').trim() });
  if (cover) urls.push({ label: '封面图', url: cover });
  const badImgs = [];
  urls.forEach(x => {
    const u = x.url; let why = '';
    if (!u) why = '空 URL（可能是上传占位或未填完）';
    else if (/^file:\/\//i.test(u)) why = 'file:// 本地文件路径，网站访客无法访问';
    else if (/^[a-z]:[\\/]/i.test(u)) why = '本地磁盘路径（如 C:\\），网站访客无法访问';
    else if (/^blob:/i.test(u)) why = 'blob: 临时地址，刷新后失效';
    else if (/localhost|127\.0\.0\.1/i.test(u)) why = '本机地址，网站访客无法访问';
    if (why) badImgs.push(`${esc(x.label)}：${esc(u || '（空）')} — ${why}`);
  });
  if (badImgs.length) out.push({ st: 'warn', t: '断图 / 本地路径', d: `共检查 ${urls.length} 处图片，发现 ${badImgs.length} 处疑似不可访问路径：`, hits: badImgs });
  else out.push({ st: 'ok', t: '断图 / 本地路径', d: `共检查 ${urls.length} 处图片地址，未发现空 URL 或本地路径。` });
  const hay = [title, desc, body].join('\n'), hits = [];
  PP_RISK_WORDS.forEach(w => { const c = hay.split(w).length - 1; if (c > 0) hits.push(`${esc(w)} ×${c}`); });
  if (hits.length) out.push({ st: 'warn', t: '敏感词 / 违禁词 / 绝对化用词', d: `命中 ${hits.length} 个高危词，请对照《广告法》与平台规范核对：`, hits });
  else out.push({ st: 'ok', t: '敏感词 / 违禁词 / 绝对化用词', d: '未命中内置高危词表（仍建议人工复核）。' });
  return out;
}
function prepubRender() {
  const warn = ppResult.filter(x => x.st !== 'ok').length;
  $('#ppSummary').innerHTML = warn
    ? `检查完成：<b style="color:var(--err)">${warn} 项需留意</b>（提醒不会阻断发布，可随时忽略提醒直接发布）`
    : '✅ 全部检查项通过，可以放心发布。';
  const ico = { ok: '✅', warn: '⚠️', err: '❌' }, lbl = { ok: '通过', warn: '提醒', err: '缺失' };
  $('#ppList').innerHTML = ppResult.map((x, i) => `
    <div class="pp-item ${x.st === 'ok' ? '' : x.st}">
      <span class="pp-ico">${ico[x.st]}</span>
      <div class="pp-main">
        <div class="t">${esc(x.t)} <span class="s5-tag ${x.st === 'ok' ? '' : x.st}" style="margin-left:4px">${lbl[x.st]}</span></div>
        <div class="d">${x.d}</div>
        ${(x.hits || []).length ? `<div class="pp-hits">${x.hits.join('　·　')}</div>` : ''}
        ${x.action === 'insert-more' ? `<button type="button" class="star-btn" data-pp-act="insert-more" style="margin-top:6px">✂ 一键插入摘要截断</button>` : ''}
      </div>
    </div>`).join('');
  $('#ppList').querySelectorAll('[data-pp-act]').forEach(b => b.onclick = () => prepubInsertMore());
  $('#ppSkip').checked = prepubSkip;
}
function prepubRun() { ppResult = prepubChecks(); prepubRender(); return ppResult; }
function prepubInsertMore() {
  const ta2 = $('#body'), txt = ta2.value;
  if (/<!--\s*more\s*-->/.test(txt)) return;
  const paras = txt.split(/\n\s*\n/), at = Math.min(2, paras.length);
  paras.splice(at, 0, '<!-- more -->');
  ta2.value = paras.join('\n\n');
  markDirty(); updatePreview(); toast('已在第 2 段后插入摘要截断标记', 'ok');
  prepubRun();
}
function openPrepub() { showWork(); prepubRun(); openModal('prepubModal'); }
function prepubBeforePublish() {
  if (prepubSkip) return save(true);
  const r = prepubRun();
  if (r.some(x => x.st !== 'ok')) { openModal('prepubModal'); return; }
  return save(true);
}
$('#btnPrepubCheck').onclick = openPrepub;
$('#ppRecheck').onclick = prepubRun;
$('#ppSkip').onchange = e => { prepubSkip = e.target.checked; if (prepubSkip) toast('已设置本次跳过检查', 'ok'); };
$('#ppForcePub').onclick = () => { closeModal('prepubModal'); save(true); };

// ---------------- 启动 ----------------
(async function init() {
  setView(state.view);
  try { await loadInfo(); }
  catch (e) { toast('加载失败：' + e.message, 'err'); }
  try { newPost(true); } catch (e) { console.error(e); }
  checkDeploy();
  if (!window.GH_STATE.cfg.token) {
    showLog('👋 首次使用：只需填一次 GitHub 令牌',
      '这个发布器已作为网页放在你的博客站点上，<b>不需要本地启动任何程序</b>。<br>点「设置」粘贴一个有 <b>repo</b> 权限的 GitHub 个人令牌，就能在任意浏览器直接写文章、发文章、传图片。<br><span class="hint">令牌只保存在当前浏览器，不会上传任何服务器；提交文章后 GitHub Actions 会自动部署网站。</span>', []);
    openSettings();
  }
  showHome();
})();
