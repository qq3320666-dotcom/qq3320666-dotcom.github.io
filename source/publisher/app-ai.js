// ---------------- AI 写作助手 ----------------
const AI_LABELS = { title: '拟标题', desc: '写摘要', tags: '加标签', outline: '起大纲', polish: '润色选中', continue: '续写', custom: '自定义' };
let aiCtx = null;
async function aiAction(action) {
  const btn = document.querySelector(`[data-ai="${action}"]`);
  syncAiState();
  if (!state.ai?.configured && !$('#setAiKey').value.trim()) {
    toast('请先在「设置 → Gemini AI」里粘贴免费 API Key', 'err'); return openSettings();
  }
  if (!state.ai?.configured) {
    try {
      const c = await api('/api/config', { aiApiKey: $('#setAiKey').value.trim(), aiModel: state.aiModel });
      if (c.ai) state.ai = c.ai;
      syncAiState(); updateAiTag();
      $('#setAiKey').value = '';
    } catch (e) { return toast(e.message, 'err'); }
  }
  let customPrompt = '';
  if (action === 'custom') { customPrompt = prompt('给 AI 的指令（会附上当前标题与正文）：', '把这篇文章改写成更口语化的风格'); if (!customPrompt) return; }
  const ta2 = $('#body');
  const selection = ta2.value.slice(ta2.selectionStart, ta2.selectionEnd).trim();
  const payload = { action, title: $('#title').value.trim(), body: ta2.value, selection, before: ta2.value.slice(Math.max(0, ta2.selectionStart - 600), ta2.selectionStart).trim(), prompt: customPrompt, model: state.aiModel };
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai', payload);
      await refreshAiUsage();
      if (action === 'desc') {
        $('#desc').value = r.text; markDirty(); toast('摘要已生成并填入', 'ok'); return;
      }
      if (action === 'tags') {
        const tags = r.text.split(/[，,、\n]+/).map(s => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 8);
        if (!tags.length) return toast('AI 没有返回标签，请重试', 'err');
        tags.forEach(t => { if (!state.tags.includes(t)) state.tags.push(t); });
        renderTags(); markDirty(); toast('已加入标签：' + tags.join('、'), 'ok'); return;
      }
      aiCtx = { action, start: ta2.selectionStart, end: ta2.selectionEnd };
      $('#aiModalTitle').textContent = '✨ ' + AI_LABELS[action] + ' · ' + r.model;
      $('#aiResultText').value = r.text;
      const u = r.usage ? ` · 本次输入 ${r.usage.promptTokenCount || '?'} / 输出 ${r.usage.candidatesTokenCount || '?'} token` : '';
      const limit = state.ai?.models.find(m => m.id === r.model);
      $('#aiModalMeta').textContent = `模型：${r.model}（${limit ? fmtLimit(limit) : ''}）${u}　·　可在下方直接应用，或手动编辑后应用`;
      if (typeof histAdd === 'function') histAdd('AI · ' + (AI_LABELS[action] || action), $('#title').value.trim() || '（未命名）', r.text);
      openModal('aiModal');
    } catch (e) { await refreshAiUsage(); showLog('❌ AI 调用失败', esc(e.message), [e.message]); }
  });
}
function applyAiResult(how) {
  const txt = $('#aiResultText').value.trim();
  if (!txt) return toast('结果为空', 'err');
  const ta2 = $('#body');
  if (how === 'title') { $('#title').value = txt.split('\n')[0].replace(/^\d+[.、)]\s*/, '').replace(/^[-*]\s*/, '').trim(); markDirty(); updatePreview(); toast('已填入标题（其余候选可继续复制）', 'ok'); }
  else if (how === 'desc') { $('#desc').value = txt.replace(/\s*\n\s*/g, ' ').trim(); markDirty(); toast('已填入摘要', 'ok'); }
  else if (how === 'tags') { const tags = txt.split(/[，,、\n]+/).map(s => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 8); tags.forEach(t => { if (!state.tags.includes(t)) state.tags.push(t); }); renderTags(); markDirty(); toast('已加入标签', 'ok'); }
  else if (how === 'replace' || how === 'insert') {
    const s = aiCtx ? aiCtx.start : ta2.selectionStart, e = how === 'replace' && aiCtx ? aiCtx.end : ta2.selectionEnd;
    ta2.setRangeText(txt, s, e, 'end'); ta2.focus(); markDirty(); updatePreview(); toast(how === 'replace' ? '已替换选中内容' : '已插入正文', 'ok');
  }
  closeModal('aiModal');
}
// ---------------- 按分类文风写整篇（灵感成文） ----------------
async function ensureAiReady() {
  syncAiState();
  if (!state.ai?.configured && !$('#setAiKey').value.trim()) {
    toast('请先在「设置 → Gemini AI」里粘贴免费 API Key', 'err'); openSettings(); return false;
  }
  if (!state.ai?.configured) {
    try {
      const c = await api('/api/config', { aiApiKey: $('#setAiKey').value.trim(), aiModel: state.aiModel });
      if (c.ai) state.ai = c.ai;
      syncAiState(); updateAiTag();
      $('#setAiKey').value = '';
    } catch (e) { toast(e.message, 'err'); return false; }
  }
  return true;
}
let draftTone = 'default';
const DRAFT_TONE_HINTS = {
  default: '原味：按该分类样本的叙述方式与口吻',
  warm: '暖心版：对齐《灯亮了，故事就从这里开始》的标题与治愈语感，读完被稳稳托住',
};
function setDraftTone(tone) {
  draftTone = ['default', 'warm'].includes(tone) ? tone : 'default';
  document.querySelectorAll('[data-tone]').forEach(b => b.classList.toggle('on', b.dataset.tone === draftTone));
  $('#draftToneHint').textContent = DRAFT_TONE_HINTS[draftTone];
  if (typeof updateDraftStyleBadge === 'function') updateDraftStyleBadge();
}
document.querySelectorAll('[data-tone]').forEach(b => b.onclick = () => setDraftTone(b.dataset.tone));

async function openDraftModal(ctx = null) {
  syncAiState();
  const aiReady = !!state.ai?.configured || !!$('#setAiKey').value.trim();
  const cats = [...new Set([...(state.info?.categories || []), ...(state.cats || []), '随笔', '商业', '实事'])];
  const cur = state.cats?.[0] || cats[0] || '随笔';
  $('#draftCat').innerHTML = cats.map(c => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__custom__">✎ 自定义分类…</option>';
  draftTopicContext = ctx;
  setDraftTone(ctx?.tone || draftTone);
  $('#draftInsp').value = '';
  $('#draftOut').style.display = 'none';
  if (ctx) {
    const parts = [];
    if (ctx.directions?.length) parts.push('方向：' + ctx.directions.join('、'));
    if (ctx.selectedGroups?.length) parts.push('人群：' + ctx.selectedGroups.map(g => g.name).join('、'));
    if (ctx.selectedNodes?.length) parts.push('节点：' + ctx.selectedNodes.map(n => `${n.key}.${n.keyword}`).join('、'));
    $('#draftMeta').textContent = '已带入选题上下文（' + parts.join(' / ') + '），正文将按此展开';
  } else $('#draftMeta').textContent = '只学习参考文章的口吻与结构，不会照搬原文内容';
  renderDraftSamples();
  if (typeof updateDraftStyleBadge === 'function') updateDraftStyleBadge();
  if (!aiReady) $('#draftMeta').textContent += '（未配置 Gemini Key，点「按这个灵感写文章」时再配置）';
  openModal('draftModal');
  $('#draftInsp').focus();
}
function renderDraftSamples() {
  const cat = $('#draftCat').value;
  const manual = $('#draftSampleMode').value === 'manual';
  $('#draftSamplePick').style.display = manual ? '' : 'none';
  if (!manual) return;
  const all = state.info?.posts || [];
  const inCat = all.filter(p => (p.categories || []).includes(cat));
  const posts = [...inCat, ...all.filter(p => !(p.categories || []).includes(cat))];
  $('#draftSampleHint').textContent = `「${cat}」有 ${inCat.length} 篇，共 ${all.length} 篇可选（可跨分类挑文风样本，建议 1~5 篇）`;
  $('#draftSampleList').innerHTML = posts.map(p => `
    <label style="display:flex;gap:7px;align-items:center;margin:4px 0;color:inherit;font-size:12.5px;cursor:pointer">
      <input type="checkbox" class="draft-sample" value="${esc(p.slug)}" style="width:auto;margin:0">
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title || p.slug)}</span>
      <span class="hint" style="margin-left:auto;white-space:nowrap">${esc((p.categories || []).join('/'))} · ${esc(String(p.date || '').slice(0, 10))}</span>
    </label>`).join('') || '<div class="hint">暂无文章</div>';
}
$('#draftCat').onchange = () => {
  if ($('#draftCat').value === '__custom__') {
    const v = prompt('输入新分类名称（新分类没有参考文章，可切到「手动挑选文章」跨分类选样本）：', '');
    if (v && v.trim()) {
      const name = v.trim();
      if (![...$('#draftCat').options].some(o => o.value === name)) $('#draftCat').insertBefore(new Option(name, name), $('#draftCat').lastElementChild);
      $('#draftCat').value = name;
    } else $('#draftCat').value = curCat();
  }
  renderDraftSamples();
  if (typeof updateDraftStyleBadge === 'function') updateDraftStyleBadge();
};
function curCat() { return state.cats?.[0] || state.info?.categories?.[0] || '随笔'; }
$('#draftSampleMode').onchange = renderDraftSamples;
$('#btnDraftAll').onclick = () => document.querySelectorAll('.draft-sample').forEach(x => x.checked = true);
$('#btnDraftNone').onclick = () => document.querySelectorAll('.draft-sample').forEach(x => x.checked = false);
async function generateDraft() {
  const inspiration = $('#draftInsp').value.trim();
  if (!inspiration) return toast('先写下你的灵感吧', 'err');
  if (!(await ensureAiReady())) return;
  const category = $('#draftCat').value;
  const manual = $('#draftSampleMode').value === 'manual';
  const slugs = manual ? [...document.querySelectorAll('.draft-sample:checked')].map(x => x.value) : [];
  if (manual && !slugs.length) return toast('请至少勾选 1 篇参考文章', 'err');
  $('#draftMeta').textContent = manual ? `正在参考你选的 ${slugs.length} 篇文章写稿…` : `正在自动参考「${category}」已发布文章写稿…`;
  await withBusy($('#btnDraftGen'), async () => {
    try {
      const r = await api('/api/ai/draft', { category, inspiration, realMaterial: $('#draftRealMaterial')?.value.trim() || '', length: $('#draftLen').value, slugs, tone: draftTone, model: state.aiModel, ...(draftTopicContext || {}) });
      await refreshAiUsage();
      $('#draftTitle').value = r.title || '';
      $('#draftSlug').value = r.slug || '';
      $('#draftDesc').value = r.description || '';
      $('#draftBody').value = r.body || r.text || '';
      if (typeof histAdd === 'function') histAdd('灵感成文', $('#draftTitle').value.trim() || inspiration.slice(0, 40), $('#draftBody').value);
      $('#draftOut').style.display = 'grid';
      const left = state.ai?.models?.find(m => m.id === r.model)?.usage?.dayLeft;
      $('#draftMeta').textContent = `${r.tone === 'warm' ? '☀ 暖心版' : '原味'} · ${r.manual ? '已手动参考' : '已自动参考'} ${r.sampleCount} 篇文章 · ${r.model}${left != null ? ` · 今天还能用 ${left} 次` : ''} · 可先修改再填入`;
      if (typeof studioMarkOk === 'function') studioMarkOk();
    } catch (e) {
      await refreshAiUsage();
      $('#draftMeta').textContent = '只学习参考文章的口吻与结构，不会照搬原文内容';
      showLog('❌ 生成失败', esc(e.message), [e.message]);
    }
  });
}
$('#btnDraftGen').onclick = generateDraft;
$('#btnDraftAgain').onclick = generateDraft;
$('#btnDraftApply').onclick = () => {
  if (!confirmLeave()) return;
  const cat = $('#draftCat').value, d = new Date();
  state.current = null;
  $('#slug').value = `post-${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  $('#date').value = ''; $('#cover').value = '';
  state.tags = []; state.cats = [cat];
      $('#title').value = $('#draftTitle').value.trim();
      $('#slug').value = $('#draftSlug').value.trim();
      $('#desc').value = $('#draftDesc').value.trim();
      $('#body').value = $('#draftBody').value.trim();
      renderTags(); renderCats(); updateCoverPrev(); updatePreview();
  setDirty(true); renderList(); updateButtons();
  $('#saveHint').textContent = '新文章（尚未保存）';
  closeModal('draftModal');
  toast('已填入新文章，检查后点「保存到本地」或「发布到网站」', 'ok');
};
$('#btnDraftReplace').onclick = () => {
  if (!confirm('用生成的内容覆盖当前正在编辑的标题、摘要和正文？')) return;
  $('#title').value = $('#draftTitle').value.trim();
  $('#desc').value = $('#draftDesc').value.trim();
  $('#body').value = $('#draftBody').value.trim();
  if (!$('#slug').value.trim() && $('#draftSlug').value.trim()) $('#slug').value = $('#draftSlug').value.trim();
  const cat = $('#draftCat').value;
  if (!state.cats.includes(cat)) state.cats.push(cat);
  renderCats(); markDirty(); updatePreview();
  closeModal('draftModal');
  toast('已覆盖当前文章', 'ok');
};
document.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => b.dataset.ai === 'draft' ? openDraftModal() : b.dataset.ai === 'hot' ? openHotModal() : b.dataset.ai === 'topics' ? openTopicModal() : b.dataset.ai === 'framework' ? openFrameModal() : aiAction(b.dataset.ai));
document.querySelectorAll('[data-ai-apply]').forEach(b => b.onclick = () => applyAiResult(b.dataset.aiApply));
$('#btnAiCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#aiResultText').value); toast('已复制', 'ok'); } catch (_) { $('#aiResultText').select(); document.execCommand('copy'); toast('已复制', 'ok'); } };

// ---------------- 内容框架（双版本：原味实战版 + 原 AI 留存版） ----------------
const frameState = {
  packId: localStorage.getItem('bp_frame_pack') || 'raw',
  fid: localStorage.getItem('bp_frame_id') || 'f1',
  variant: 'auto',
  format: localStorage.getItem('bp_frame_fmt_v2') || 'article',
  intensity: localStorage.getItem('bp_frame_int_v2') || 'balanced',
  topicCtx: null,
  rec: null,
};
function curFramePack() {
  const packs = window.BP_FRAMEWORK_PACKS || {};
  return packs[frameState.packId] || packs.raw || packs.legacy;
}
function curFrameSpec() {
  const list = curFramePack()?.frameworks || [];
  return list.find(f => f.id === frameState.fid) || list[0] || null;
}
function syncFrameVariantDefault() {
  const f = curFrameSpec();
  const vs = f?.variants || [];
  if (!vs.length) { frameState.variant = ''; return; }
  if (!vs.some(v => v.id === frameState.variant)) frameState.variant = vs[0].id;
}
function renderFrameTopicBanner() {
  const box = $('#frameTopicBanner');
  const tc = frameState.topicCtx;
  if (!tc) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const parts = [];
  if (tc.directions?.length) parts.push(`方向：${tc.directions.join('、')}`);
  if (tc.chainLogics?.length) parts.push(`推演：${tc.chainLogics.join('、')}`);
  if (tc.selectedGroups?.length) parts.push(`人群：${tc.selectedGroups.map(g => g.name || g).join('、')}`);
  if (tc.selectedNodes?.length) parts.push(`节点：${tc.selectedNodes.map(n => `${n.key ? n.key + '.' : ''}${n.keyword || n}`).join(' → ')}`);
  if (tc.timeline?.length) { const vc = tc.timeline.filter(n => n && n.verified).length; parts.push(`时间线：${tc.timeline.length} 节点（已核实 ${vc}）`); }
  const rec = frameState.rec;
  const needJump = rec && rec.id !== frameState.fid;
  box.style.display = 'grid';
  box.innerHTML = `
    <div class="row" style="flex-wrap:wrap;gap:6px">
      <span>🔗 <b>已打通 AI 选题：</b>${esc(tc.title || tc.inspiration || '已带入选题上下文')}</span>
      <div class="sp"></div>
      ${needJump ? `<button type="button" id="btnFrJumpRec" style="padding:2px 8px;font-size:11.5px;border-color:#e86a17;color:#c2410c;background:#fff">⭐ 切到推荐框架</button>` : ''}
      <button type="button" id="btnFrBackTopic" style="padding:2px 8px;font-size:11.5px">← 回改选题</button>
      <button type="button" id="btnFrClearTopic" style="padding:2px 8px;font-size:11.5px">✕ 解除绑定</button>
    </div>
    ${parts.length ? `<div class="hint">${esc(parts.join(' ｜ '))}</div>` : ''}
    ${rec ? `<div style="font-size:12px;color:#9a3412">⭐ ${esc(rec.reason)}（也可自由点选其他任意框架）</div>` : ''}`;
  const jb = $('#btnFrJumpRec');
  if (jb) jb.onclick = () => { frameState.fid = rec.id; localStorage.setItem('bp_frame_id', rec.id); syncFrameVariantDefault(); renderFrameAll(); };
  $('#btnFrBackTopic').onclick = () => { studioShow('stTopic'); };
  $('#btnFrClearTopic').onclick = () => { frameState.topicCtx = null; frameState.rec = null; renderFrameAll(); if ($('#stFrameFlow')) $('#stFrameFlow').textContent = '没有选题也可以直接填主题开写'; toast('已解除选题上下文绑定', 'ok'); };
}
function renderFramePacks() {
  const packs = Object.values(window.BP_FRAMEWORK_PACKS || {});
  $('#framePacks').innerHTML = packs.map(p => `
    <button type="button" class="frame-pack ${p.id === 'raw' ? 'raw' : ''} ${frameState.packId === p.id ? 'on' : ''}" data-fpack="${esc(p.id)}">
      <div class="pt">${esc(p.name)} <span class="frame-badge">${esc(p.badge)}</span></div>
      <div class="pd">${esc(p.desc)}</div>
    </button>`).join('');
  $('#framePacks').querySelectorAll('[data-fpack]').forEach(el => el.onclick = () => {
    frameState.packId = el.dataset.fpack;
    localStorage.setItem('bp_frame_pack', frameState.packId);
    syncFrameVariantDefault();
    renderFrameAll();
  });
}
function renderFrameList() {
  const fs = curFramePack()?.frameworks || [];
  const fCur = curFrameSpec();
  const recId = frameState.rec?.id || '';
  $('#frameList').innerHTML = fs.map(f => `
    <div class="topic-card ${fCur?.id === f.id ? 'on' : ''}" data-fid="${esc(f.id)}" style="display:block;cursor:pointer">
      <div class="nm">${esc(f.no)} · ${esc(f.name)}${recId === f.id ? '<span class="frame-rec-tag">⭐ 适配</span>' : ''}${f.variants?.length ? ` <span class="topic-layer">${f.variants.length} 变体</span>` : ''}</div>
      <div class="ds">${esc(f.short)}</div>
    </div>`).join('');
  $('#frameList').querySelectorAll('[data-fid]').forEach(el => el.onclick = () => {
    frameState.fid = el.dataset.fid;
    localStorage.setItem('bp_frame_id', frameState.fid);
    syncFrameVariantDefault();
    renderFrameAll();
  });
}
function renderFrameDetail() {
  const pack = curFramePack(), f = curFrameSpec();
  if (!f) return;
  const isRaw = pack?.id === 'raw';
  $('#frameRawOpts').style.display = 'flex';
  if ($('#frameIntensityWrap')) $('#frameIntensityWrap').style.display = isRaw ? '' : 'none';
  if (!isRaw) {
    $('#frameDetail').innerHTML = `
      <div style="font-weight:600;font-size:13.5px;margin-bottom:6px">${esc(f.no)} · ${esc(f.name)} <span class="hint" style="font-weight:400">｜标本：${esc(f.sample)}（原 AI 留存版）</span></div>
      <div style="font-size:12.5px;line-height:1.7;color:var(--text)">${f.steps.map((s, i) => `<div style="margin:3px 0"><b style="color:var(--pri2)">${i + 1}.</b> ${esc(s)}</div>`).join('')}</div>
      <div class="hint" style="margin-top:8px">✨ 正向边界：${esc(f.positive)}</div>`;
    if (typeof updateFrameStyleBadge === 'function') updateFrameStyleBadge();
    return;
  }
  const vs = f.variants || [];
  const curV = vs.find(v => v.id === frameState.variant) || vs[0];
  $('#frameDetail').innerHTML = `
    <div style="font-weight:700;font-size:14px;margin-bottom:8px;color:#c2410c">${esc(f.no)} · ${esc(f.name)} <span class="hint" style="font-weight:400">｜标本：${esc(f.sample)}</span></div>
    <div class="frame-kv"><b>🎯 人性开关：</b>${esc(f.humanSwitch)}</div>
    <div class="frame-kv"><b>⚙ 核心引擎与佐料：</b>${esc(f.engine)}</div>
    ${vs.length ? `<div style="margin:8px 0">
      <div style="font-size:12px;font-weight:600;color:var(--muted);margin-bottom:5px">🔀 变体 / 轨道选择（点选切换不同打法）：</div>
      <div class="topic-tags">${vs.map(v => `<button type="button" class="topic-tag ${curV?.id === v.id ? 'on' : ''}" data-fvar="${esc(v.id)}" title="${esc(v.desc)}">${esc(v.name)}</button>`).join('')}</div>
      ${curV ? `<div class="hint" style="margin-top:5px">当前变体说明：${esc(curV.desc)}</div>` : ''}
    </div>` : ''}
    <div style="font-size:12.5px;line-height:1.7;color:var(--text);margin-top:6px">${f.steps.map((s, i) => `<div style="margin:4px 0"><b style="color:#c2410c">${i + 1}.</b> ${esc(s)}</div>`).join('')}</div>
    <details class="frame-formula"><summary>📋 展开查看原书「万能填空公式」与标本语感</summary>
      <pre>${esc(f.formula)}</pre>
      ${(f.anchors || []).length ? `<div class="hint" style="margin-top:6px">${f.anchors.map(a => `<div>• ${esc(a)}</div>`).join('')}</div>` : ''}
    </details>
    <div class="hint" style="margin-top:8px">${frameState.intensity === 'keepbone' ? '🛡 当前「理性克制版」：' + esc(f.detoxKeepBone) : (frameState.intensity === 'full' ? '🔥 当前「强焦虑流量版」：' + esc(f.rawFlavorNote) + '（完整保留焦虑与紧迫钩子）' : '⚡ 当前「强钩子 + 硬干货」：' + esc(f.rawFlavorNote) + ' + 后半段扎实落点')}</div>`;
  $('#frameDetail').querySelectorAll('[data-fvar]').forEach(b => b.onclick = () => {
    frameState.variant = b.dataset.fvar;
    renderFrameDetail();
  });
  if (typeof updateFrameStyleBadge === 'function') updateFrameStyleBadge();
}
function renderFrameSelectors() {
  const fmts = window.BP_FRAMEWORK_FORMATS || {};
  const ints = window.BP_FRAMEWORK_INTENSITIES || {};
  $('#frameFormat').innerHTML = Object.entries(fmts).map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)}</option>`).join('');
  $('#frameIntensity').innerHTML = Object.entries(ints).map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)}</option>`).join('');
  $('#frameFormat').value = fmts[frameState.format] ? frameState.format : 'article';
  $('#frameIntensity').value = ints[frameState.intensity] ? frameState.intensity : 'balanced';
}
function renderFrameAll() {
  renderFrameTopicBanner();
  renderFramePacks();
  renderFrameList();
  renderFrameDetail();
  const p = curFramePack();
  $('#frameMeta').textContent = `当前：${p?.shortName || ''}${frameState.topicCtx ? ' · 已绑定 AI 选题上下文' : ''} · 选好框架、填好主题即可生成`;
}
$('#frameFormat').onchange = () => { frameState.format = $('#frameFormat').value; localStorage.setItem('bp_frame_fmt_v2', frameState.format); };
$('#frameIntensity').onchange = () => { frameState.intensity = $('#frameIntensity').value; localStorage.setItem('bp_frame_int_v2', frameState.intensity); renderFrameDetail(); };
$('#btnFrameToTopic').onclick = () => {
  const seed = $('#frameTopic').value.trim();
  openTopicModal();
  if (seed && !$('#topicInsp').value.trim()) $('#topicInsp').value = seed;
  toast(seed ? '已把主题带入 AI 选题，拆完角度后可一键回到内容框架写作' : '拆完选题后可点「用选中选题按内容框架写」直达回来', 'ok');
};
function openFrameModal(topicCtx = null) {
  if (topicCtx && typeof topicCtx === 'object') {
    frameState.topicCtx = topicCtx;
    frameState.rec = window.BP_FRAMEWORK_RECOMMEND ? window.BP_FRAMEWORK_RECOMMEND(topicCtx) : null;
    if (frameState.rec?.id) {
      frameState.fid = frameState.rec.id;
      localStorage.setItem('bp_frame_id', frameState.fid);
    }
    const lines = [];
    if (topicCtx.title) lines.push(`选题：${topicCtx.title}`);
    if (topicCtx.angle) lines.push(`切入思路：${topicCtx.angle}`);
    if (topicCtx.inspiration && topicCtx.inspiration !== topicCtx.title) lines.push(`原事件 / 灵感：${topicCtx.inspiration}`);
    $('#frameTopic').value = lines.join('\n');
  }
  renderFrameSelectors();
  syncFrameVariantDefault();
  renderFrameAll();
  const hasBody = !!$('#body').value.trim();
  $('#frameUseDraft').disabled = !hasBody;
  if (!hasBody) $('#frameUseDraft').checked = false;
  openModal('frameModal'); $('#frameTopic').focus();
}
function buildCurFrameReq(topic) {
  const f = curFrameSpec();
  const ctx = {
    topic,
    realMaterial: $('#frameRealMaterial')?.value.trim() || '',
    extra: $('#frameExtra').value.trim(),
    draft: $('#frameUseDraft').checked ? $('#body').value.trim() : '',
    topicCtx: frameState.topicCtx,
    variant: frameState.variant,
    format: frameState.format,
    intensity: frameState.intensity,
  };
  return { f, pack: curFramePack(), ctx, req: window.BP_FRAMEWORK_BUILD(frameState.packId, f, ctx) };
}
$('#btnFrameSkeleton').onclick = () => {
  const f = curFrameSpec();
  if (!f) return;
  const text = window.BP_FRAMEWORK_SKELETON(frameState.packId, f, { topic: $('#frameTopic').value.trim(), variant: frameState.variant });
  const ta2 = $('#body');
  if (ta2.value.trim() && !confirm('把这套骨架插入正文末尾吗？')) return;
  ta2.setRangeText((ta2.value.trim() ? '\n\n' : '') + text, ta2.value.length, ta2.value.length, 'end');
  markDirty(); updatePreview(); closeModal('frameModal');
  toast(`已把「${curFramePack().shortName} · ${f.name}」骨架插入正文`, 'ok');
};
$('#btnFramePreview').onclick = () => {
  const topic = $('#frameTopic').value.trim() || '（示例主题：尚未填写）';
  const { f, pack, req } = buildCurFrameReq(topic);
  const sysText = req.system ? req.system : '（使用发布器默认博客系统提示词 AI_SYSTEM）';
  showLog(`👁 提示词预览 · ${pack.shortName} · ${f.no}`,
    `当前版本：<b>${esc(pack.name)}</b>${req.variant ? ` ｜ 变体：<b>${esc(req.variant.name)}</b>` : ''}`,
    [`=== SYSTEM INSTRUCTION ===\n${sysText}`, `=== USER PROMPT ===\n${req.prompt}`]);
};
let frameLastRun = null;
function loadFrameMetaPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('bp_frame_meta_prefs') || 'null');
    if (saved && typeof saved === 'object') {
      document.querySelectorAll('[data-frmeta]').forEach(cb => {
        if (cb.dataset.frmeta in saved) cb.checked = !!saved[cb.dataset.frmeta];
      });
    }
  } catch (_) {}
}
function saveFrameMetaPrefs() {
  const obj = {};
  document.querySelectorAll('[data-frmeta]').forEach(cb => { obj[cb.dataset.frmeta] = cb.checked; });
  try { localStorage.setItem('bp_frame_meta_prefs', JSON.stringify(obj)); } catch (_) {}
}
document.querySelectorAll('[data-frmeta]').forEach(cb => cb.onchange = saveFrameMetaPrefs);
$('#btnFrChkAll').onclick = () => { document.querySelectorAll('[data-frmeta]').forEach(cb => cb.checked = true); saveFrameMetaPrefs(); };
$('#btnFrChkNone').onclick = () => { document.querySelectorAll('[data-frmeta]').forEach(cb => cb.checked = false); saveFrameMetaPrefs(); };
function updateFrWordCount() {
  const len = $('#frBody').value.replace(/\s+/g, '').length;
  $('#frWordCount').textContent = `约 ${len} 字`;
}
$('#frBody').addEventListener('input', () => { updateFrWordCount(); updateFrTruncUI(false); });
function resetFrMetaFields() {
  $('#frMetaOut').style.display = 'none';
  $('#frTitlePicksWrap').style.display = 'none';
  $('#frTitlePicks').innerHTML = '';
  ['#frMetaTitle', '#frMetaCat', '#frMetaTags', '#frMetaSlug', '#frMetaDesc'].forEach(s => $(s).value = '');
  $('#frMetaHint').textContent = '只把勾选的项打包成 1 次 AI 请求生成；只想用正文可直接点下方按钮，无需生成。';
}
function renderFrTitlePicks(titles) {
  const list = (titles || []).filter(Boolean);
  if (!list.length) { $('#frTitlePicksWrap').style.display = 'none'; $('#frTitlePicks').innerHTML = ''; return; }
  $('#frTitlePicksWrap').style.display = '';
  $('#frTitlePicks').innerHTML = list.map((t, i) => `<button type="button" class="fr-title-pick ${i === 0 ? 'on' : ''}" data-fti="${i}">${i + 1}. ${esc(t)}</button>`).join('');
  $('#frTitlePicks').querySelectorAll('[data-fti]').forEach(b => b.onclick = () => {
    $('#frTitlePicks').querySelectorAll('[data-fti]').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    $('#frMetaTitle').value = list[Number(b.dataset.fti)];
  });
  $('#frMetaTitle').value = list[0];
}
async function runFrameWrite(btn) {
  const topic = $('#frameTopic').value.trim();
  if (!topic) return toast('先写下要写的主题或素材', 'err');
  if (!(await ensureAiReady())) return;
  const { f, pack, req } = buildCurFrameReq(topic);
  await withBusy(btn, async () => {
    try {
      const payload = { action: 'framework', prompt: req.prompt, model: state.aiModel };
      if (req.system) payload.system = req.system;
      if (req.maxOutputTokens) payload.maxOutputTokens = req.maxOutputTokens;
      if (req.temperature != null) payload.temperature = req.temperature;
      const r = await api('/api/ai', payload);
      await refreshAiUsage();
      frameLastRun = { packId: pack.id, packName: pack.shortName, spec: f, variant: req.variant, model: r.model, topicTitle: frameState.topicCtx?.title || '' };
      $('#frTitle').textContent = `📐 [${pack.shortName}] ${f.no} · ${f.name}`;
      $('#frBody').value = r.text;
      frBodyBackup = '';
      if ($('#btnFrEnhanceUndo')) $('#btnFrEnhanceUndo').style.display = 'none';
      frPendingCover = '';
      const isHotReview = f.id === 'f8' && !!frameState.topicCtx?.hotEvent;
      if (typeof histAdd === 'function') histAdd(isHotReview ? '热点锐评' : '框架成文 · ' + f.name, frameLastRun.topicTitle || topic.slice(0, 40), r.text);
      if ($('#frVideoBox')) { $('#frVideoBox').style.display = 'none'; $('#frVideoBody').value = ''; }
      updateFrWordCount();
      updateFrTruncUI(r.truncated);
      loadFrameMetaPrefs();
      resetFrMetaFields();
      $('#btnFrUseTopicTitle').style.display = frameLastRun.topicTitle ? '' : 'none';
      if (frameLastRun.topicTitle) { $('#frMetaOut').style.display = 'grid'; $('#frMetaTitle').value = frameLastRun.topicTitle; $('#frMetaHint').textContent = '已自动带入 ① 选定的选题标题；还想要标签/摘要/更多候选标题，勾选后点「按勾选生成配套信息」（不点不耗额度）。'; }
      if (typeof studioMarkOk === 'function') studioMarkOk();
      const limit = state.ai?.models.find(m => m.id === r.model);
      $('#frStatusMeta').textContent = `版本：${pack.shortName} · 框架：${f.no} ${f.name}${req.variant ? '（' + req.variant.name + '）' : ''} · 模型：${r.model}${limit ? '（' + fmtLimit(limit) + '）' : ''}`;
      openModal('frameResultModal');
    } catch (e) { await refreshAiUsage(); showLog('❌ 生成失败', esc(e.message), [e.message]); }
  });
}
$('#btnFrUseTopicTitle').onclick = () => {
  if (!frameLastRun?.topicTitle) return;
  $('#frMetaOut').style.display = 'grid';
  $('#frMetaTitle').value = frameLastRun.topicTitle;
  if (typeof studioMarkOk === 'function') studioMarkOk();
  toast('已直接填入选题阶段定好的标题', 'ok');
};
$('#btnFrameWrite').onclick = () => runFrameWrite($('#btnFrameWrite'));
$('#btnFrAgain').onclick = () => wbPath === 'draft' ? $('#btnDraftAgain').click() : runFrameWrite($('#btnFrAgain'));
function looksIncomplete(txt) {
  const s = String(txt || '').trim();
  if (!s) return false;
  return !/[。！？!?…》”"』」)）\]]$/.test(s);
}
function updateFrTruncUI(truncated) {
  const txt = $('#frBody').value.trim();
  const bad = !!truncated || looksIncomplete(txt);
  const warn = $('#frTruncWarn');
  if (warn) warn.style.display = bad ? 'flex' : 'none';
}
$('#btnFrContinue').onclick = async () => {
  const cur = $('#frBody').value.trim();
  if (!cur) return toast('正文为空，无法续写', 'err');
  if (!(await ensureAiReady())) return;
  const f = frameLastRun?.spec || curFrameSpec();
  const isRaw = (frameLastRun?.packId || frameState.packId) === 'raw';
  const prompt = `下面是尚未写完的文章末尾片段，请你**无缝紧接最后一个字继续写完剩下的内容与完整收尾**。

【硬性要求】
- 不要重复已写过的内容，不要加“接上文”之类的说明，直接从断点往下续写；
- 保持前文完全一致的口吻、锋芒与框架结构（${f ? f.no + ' · ' + f.name : '原框架'}），把论据补足并给一个干脆有力、完整的结尾；
- 绝对禁止出现“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等绝对政治化词汇。

【已写末尾内容】
${cur.slice(-1800)}`;
  const sys = isRaw && f?.systemPersona ? f.systemPersona : undefined;
  await withBusy($('#btnFrContinue'), async () => {
    try {
      const r = await api('/api/ai', { action: 'framework', prompt, system: sys, maxOutputTokens: 16384, temperature: 0.85, model: state.aiModel });
      await refreshAiUsage();
      const tail = r.text.trim();
      const joiner = /[\n]$/.test(cur) || /^[，。！？、；：]/.test(tail) ? '' : '\n\n';
      $('#frBody').value = cur + joiner + tail;
      updateFrWordCount();
      updateFrTruncUI(r.truncated);
      toast(r.truncated ? '已续写一段，若仍未收尾可再点一次「接着写完」' : '已补齐文章结尾', 'ok');
    } catch (e) { await refreshAiUsage(); showLog('❌ 续写失败', esc(e.message), [e.message]); }
  });
};
$('#btnFrToVideo').onclick = async () => {
  const body = $('#frBody').value.trim();
  if (!body) return toast('正文为空，无法改写短视频口播', 'err');
  if (!(await ensureAiReady())) return;
  const f = frameLastRun?.spec || curFrameSpec();
  const intKey = frameState.intensity || 'balanced';
  const intRule = intKey === 'keepbone'
    ? '情绪尺度【理性克制版】：保留节奏反差与干货密度，不刻意制造恐慌焦虑。'
    : (intKey === 'full'
      ? '情绪尺度【强焦虑流量版】：前 3 秒必须把痛点刺痛、落伍焦虑或损失紧迫感直接砸到脸上，句句带压迫感与反差，结尾留空钩或扎心反问拉高评论率，绝不温和安慰！'
      : '情绪尺度【强钩子 + 硬干货】：前 3 秒把痛点焦虑与紧迫反差拉满留住划走冲动，后半段给硬核实锤与清醒收口。');
  const prompt = `请把下面这篇博客文章改编成一条可直接拍摄/配音的**短视频口播脚本（约 350~650 字，60~90 秒）**。

【要求】
1. ${intRule}
2. 保留原文最狠的钩子、核心反差、关键硬事实与收尾金句，前 3 秒零废话直接砸痛点；
3. 短句口语化，一口气念起来顺嘴不拗口，用【画面/停顿】简短标注关键切镜与语气转折（3~6 处即可，不要太琐碎）；
4. 绝对禁止出现“路线、斗争、阶级、派系、站队、阵营、清洗、纲领、体制、意识形态、平庸之恶”等绝对政治化词汇；
5. 直接输出口播脚本正文，不要解释、不要代码块。

【参考框架】${f ? f.no + ' · ' + f.name : '原味口播'}

【博客正文】
${body.slice(0, 6000)}`;
  await withBusy($('#btnFrToVideo'), async () => {
    try {
      const r = await api('/api/ai', { action: 'framework', prompt, maxOutputTokens: 8192, temperature: 0.88, model: state.aiModel });
      await refreshAiUsage();
      $('#frVideoBox').style.display = 'grid';
      $('#frVideoBody').value = r.text;
      if (typeof histAdd === 'function') histAdd('口播脚本', frameLastRun?.topicTitle || $('#frMetaTitle').value.trim() || '短视频口播脚本', r.text);
      const vlen = r.text.replace(/\s+/g, '').length;
      $('#frVideoCount').textContent = `约 ${vlen} 字（约 ${Math.max(25, Math.round(vlen / 4.2))} 秒口播）`;
      toast('已生成配套短视频口播脚本（博客正文未改动）', 'ok');
    } catch (e) { await refreshAiUsage(); showLog('❌ 转短视频脚本失败', esc(e.message), [e.message]); }
  });
};
$('#btnFrCopyVideo').onclick = async () => {
  const txt = $('#frVideoBody').value.trim();
  if (!txt) return toast('口播脚本为空', 'err');
  try { await navigator.clipboard.writeText(txt); toast('已复制短视频口播脚本', 'ok'); }
  catch (_) { $('#frVideoBody').select(); document.execCommand('copy'); toast('已复制短视频口播脚本', 'ok'); }
};

$('#btnFrBack').onclick = () => { openFrameModal(); };
$('#btnFrCopy').onclick = async () => {
  const txt = $('#frBody').value.trim();
  if (!txt) return toast('正文为空', 'err');
  try { await navigator.clipboard.writeText(txt); toast('已复制正文', 'ok'); }
  catch (_) { $('#frBody').select(); document.execCommand('copy'); toast('已复制正文', 'ok'); }
};
$('#btnFrGenMeta').onclick = async () => {
  const body = $('#frBody').value.trim();
  if (!body) return toast('正文为空，无法生成配套信息', 'err');
  const fields = {};
  document.querySelectorAll('[data-frmeta]').forEach(cb => { fields[cb.dataset.frmeta] = cb.checked; });
  const pickedNames = Object.entries(fields).filter(([, v]) => v).map(([k]) => ({ title: '标题', tags: '标签', desc: '摘要', slug: '英文网址', category: '分类' }[k]));
  if (!pickedNames.length) return toast('请先勾选至少一项（如标题或标签）', 'err');
  if (!(await ensureAiReady())) return;
  const existingCats = [...new Set([...(state.info?.categories || []), ...(state.cats || [])])];
  const req = window.BP_FRAMEWORK_META_BUILD(frameLastRun?.packId || frameState.packId, frameLastRun?.spec || curFrameSpec(), { body, fields, existingCats });
  $('#frMetaHint').textContent = `正在一次性生成：${pickedNames.join('、')}…`;
  await withBusy($('#btnFrGenMeta'), async () => {
    try {
      const r = await api('/api/ai', { action: 'meta', prompt: req.prompt, system: req.system, maxOutputTokens: req.maxOutputTokens, temperature: req.temperature, model: state.aiModel });
      await refreshAiUsage();
      const parsed = window.BP_FRAMEWORK_META_PARSE(r.text);
      $('#frMetaOut').style.display = 'grid';
      if (fields.title) renderFrTitlePicks([...new Set([frameLastRun?.topicTitle, ...parsed.titles].filter(Boolean))]);
      if (typeof studioMarkOk === 'function') studioMarkOk();
      if (fields.tags && parsed.tags.length) $('#frMetaTags').value = parsed.tags.join('，');
      if (fields.desc && parsed.desc) $('#frMetaDesc').value = parsed.desc;
      if (fields.slug && parsed.slug) {
        const s = window.BP_CORE?.uniqueSlug ? window.BP_CORE.uniqueSlug(parsed.slug) : parsed.slug;
        $('#frMetaSlug').value = s;
      }
      if (fields.category && parsed.category) $('#frMetaCat').value = parsed.category;
      const left = state.ai?.models.find(m => m.id === r.model)?.usage?.dayLeft;
      $('#frMetaHint').textContent = `已生成：${pickedNames.join('、')}（1 次调用 · ${r.model}${left != null ? ' · 今日剩余 ' + left + ' 次' : ''}），可直接在下方修改后填入。`;
      toast(`已生成 ${pickedNames.join('、')}`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#frMetaHint').textContent = '配套信息生成失败，可重试或手动填写';
      showLog('❌ 配套信息生成失败', esc(e.message), [e.message]);
    }
  });
};
function collectFrMeta() {
  return {
    body: $('#frBody').value.trim(),
    title: $('#frMetaTitle').value.trim(),
    cat: $('#frMetaCat').value.trim(),
    tags: $('#frMetaTags').value.split(/[，,、\n]+/).map(s => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 8),
    slug: $('#frMetaSlug').value.trim(),
    desc: $('#frMetaDesc').value.trim(),
  };
}
$('#btnFrNewPost').onclick = () => {
  const d = collectFrMeta();
  if (!d.body) return toast('正文为空', 'err');
  if (!confirmLeave()) return;
  state.current = null;
  $('#title').value = d.title;
  $('#slug').value = d.slug;
  $('#date').value = ''; $('#cover').value = frPendingCover || '';
  $('#desc').value = d.desc;
  $('#body').value = d.body;
  state.tags = d.tags;
  state.cats = d.cat ? [d.cat] : [];
  renderTags(); renderCats(); updateCoverPrev(); updatePreview();
  setDirty(true); renderList(); updateButtons();
  $('#saveHint').textContent = '新文章（尚未保存）';
  closeModal('frameResultModal');
  const filled = ['正文', d.title && '标题', d.tags.length && '标签', d.desc && '摘要', d.slug && '网址', d.cat && '分类'].filter(Boolean);
  toast(`已新建文章并填入：${filled.join('、')}`, 'ok');
};
$('#btnFrFillCur').onclick = () => {
  const d = collectFrMeta();
  if (!d.body) return toast('正文为空', 'err');
  if ($('#body').value.trim() && !confirm('用生成的正文覆盖当前编辑区？（已生成的标题/标签等会一并更新，未生成的项保持当前原样）')) return;
  $('#body').value = d.body;
  if (d.title) $('#title').value = d.title;
  if (d.desc) $('#desc').value = d.desc;
  if (d.slug && !$('#slug').value.trim()) $('#slug').value = d.slug;
  if (frPendingCover) { $('#cover').value = frPendingCover; updateCoverPrev(); }
  if (d.tags.length) { d.tags.forEach(t => { if (!state.tags.includes(t)) state.tags.push(t); }); renderTags(); }
  if (d.cat && !state.cats.includes(d.cat)) { state.cats.push(d.cat); renderCats(); }
  markDirty(); updatePreview();
  closeModal('frameResultModal');
  const filled = ['正文', d.title && '标题', d.tags.length && '标签', d.desc && '摘要', d.slug && '网址', d.cat && '分类'].filter(Boolean);
  toast(`已填入当前文章：${filled.join('、')}`, 'ok');
};
$('#btnFrAppendBody').onclick = () => {
  const txt = $('#frBody').value.trim();
  if (!txt) return toast('正文为空', 'err');
  const ta2 = $('#body');
  ta2.setRangeText((ta2.value.trim() ? '\n\n' : '') + txt, ta2.value.length, ta2.value.length, 'end');
  markDirty(); updatePreview();
  closeModal('frameResultModal');
  toast('已仅把正文追加到当前文章末尾', 'ok');
};
// ---------------- AI 选题（方向可选 + 人群/联想链两步交互） ----------------
const TOPIC_DIR_FOLK = ['生活消费与避坑', '老百姓心里话', '民生与阶层'];
const TOPIC_DIR_BIG = ['政治与治理', '经济与产业', '金融与资本', '国际与地缘', '商业与内幕', '法律与合规', '历史与周期', '人性与心理', '科技与工具'];
const topicState = { customDirs: [], groups: [], chain: [], chainOrigin: '', extendFrom: null, options: [], method: 'perspectives', chainStyle: 'cross' };
let topicSelected = null;
let draftTopicContext = null;
let topicTone = 'default';
const TOPIC_TONE_HINTS = {
  default: '原味：候选标题有反差感或设问感',
  warm: '暖心版：像《灯亮了，故事就从这里开始》那样短而轻、有亮意',
};
document.querySelectorAll('[data-topic-tone]').forEach(b => b.onclick = () => {
  topicTone = b.dataset.topicTone;
  document.querySelectorAll('[data-topic-tone]').forEach(x => x.classList.toggle('on', x === b));
  $('#topicToneHint').textContent = TOPIC_TONE_HINTS[topicTone];
});

function openTopicModal() { openModal('topicModal'); $('#topicInsp').focus(); }
function topicMethod() { return document.querySelector('input[name="topicMethod"]:checked')?.value || 'perspectives'; }
function topicDirs() {
  const picked = [...document.querySelectorAll('.topic-tag.on[data-dir]')].map(b => b.dataset.dir).filter(d => d !== '不限（自动跨界）');
  return [...new Set([...picked, ...topicState.customDirs])];
}
function topicSmallAndBig(dirs) {
  return TOPIC_DIR_FOLK.some(x => dirs.includes(x)) && TOPIC_DIR_BIG.some(x => dirs.includes(x));
}
function updateTopicDirHint() {
  const dirs = topicDirs();
  $('#topicDirHint').innerHTML = topicSmallAndBig(dirs)
    ? '<b style="color:var(--pri2)">已触发「以小见大」</b>：从普通人日常痛点切入，讲透背后大逻辑'
    : (dirs.length ? `已选 ${dirs.length} 个方向：${esc(dirs.join('、'))}` : '默认「不限（自动跨界）」，可多选方向');
}
function renderCustomDirs() {
  $('#topicCustomDirs').innerHTML = topicState.customDirs.map(d =>
    `<button type="button" class="topic-tag on" data-cdir="${esc(d)}">${esc(d)}<span class="topic-tag-del" data-del-dir="${esc(d)}">×</span></button>`).join('');
  $('#topicCustomDirs').querySelectorAll('[data-del-dir]').forEach(el => el.onclick = (e) => {
    e.stopPropagation();
    topicState.customDirs = topicState.customDirs.filter(x => x !== el.dataset.delDir);
    renderCustomDirs(); updateTopicDirHint();
  });
}
document.querySelectorAll('.topic-tag[data-dir]').forEach(el => el.onclick = () => {
  const isAny = el.dataset.dir === '不限（自动跨界）';
  if (isAny) {
    document.querySelectorAll('.topic-tag[data-dir]').forEach(x => x.classList.toggle('on', x === el));
  } else {
    document.querySelector('.topic-tag[data-dir="不限（自动跨界）"]').classList.remove('on');
    el.classList.toggle('on');
    if (!document.querySelectorAll('.topic-tag.on[data-dir]').length) {
      document.querySelector('.topic-tag[data-dir="不限（自动跨界）"]').classList.add('on');
    }
  }
  updateTopicDirHint();
});
function addCustomDir() {
  const v = $('#topicCustomDirInput').value.trim();
  if (!v) return;
  if (!topicState.customDirs.includes(v) && !document.querySelector(`.topic-tag[data-dir="${CSS.escape(v)}"]`)) topicState.customDirs.push(v);
  $('#topicCustomDirInput').value = '';
  document.querySelector('.topic-tag[data-dir="不限（自动跨界）"]').classList.remove('on');
  renderCustomDirs(); updateTopicDirHint();
}
$('#btnAddTopicDir').onclick = addCustomDir;
$('#topicCustomDirInput').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomDir(); } };
updateTopicDirHint();

const CHAIN_LOGIC_NOTES = {
  '供需与价格传导': '消费信任/供给变化 → 现货与产业链 → 期货/资本与受益方',
  '利益链与谁受益': '谁借机出清对手、谁拿定价权、谁是隐性大赢家',
  '政策与行业洗牌': '合规成本 → 劣币退出 → 格局重塑 → 长期周期',
  '民生与社会演变': '宏观变化 → 普通人的钱包、就业与心理选择',
};
function topicLogics() {
  if (chainStyleVal() !== 'cross') return [];
  return [...document.querySelectorAll('.topic-tag.on[data-logic]')]
    .map(b => b.dataset.logic).filter(d => d !== '不限（自动匹配）');
}
function updateTopicLogicHint() {
  const picked = topicLogics();
  $('#topicLogicHint').innerHTML = picked.length
    ? `已选 ${picked.length} 条：${esc(picked.join('、'))}`
    : '未指定：按切入方向自动选传导线（仍强制跨层破圈）';
}
document.querySelectorAll('.topic-tag[data-logic]').forEach(el => el.onclick = () => {
  const isAny = el.dataset.logic === '不限（自动匹配）';
  if (isAny) {
    document.querySelectorAll('.topic-tag[data-logic]').forEach(x => x.classList.toggle('on', x === el));
  } else {
    document.querySelector('.topic-tag[data-logic="不限（自动匹配）"]').classList.remove('on');
    el.classList.toggle('on');
    if (!document.querySelectorAll('.topic-tag.on[data-logic]').length) {
      document.querySelector('.topic-tag[data-logic="不限（自动匹配）"]').classList.add('on');
    }
  }
  updateTopicLogicHint();
});
updateTopicLogicHint();

const CHAIN_STYLE_HINTS = {
  cross: '跨层传导：硬因果、不降维、跨层破圈（可配推演逻辑）',
  free: '自由联想：后续会发生的事 / 换个角度看，生活化有画面感',
};
function chainStyleVal() { return topicState.chainStyle || 'cross'; }
function updateChainStyleUi() {
  const s = chainStyleVal();
  document.querySelectorAll('[data-chain-style]').forEach(x => x.classList.toggle('on', x.dataset.chainStyle === s));
  $('#topicStyleHint').textContent = CHAIN_STYLE_HINTS[s];
  $('#topicLogicBox').style.display = s === 'cross' ? '' : 'none';
  $('#topicExtendSteps').querySelector('option[value="4"]').style.display = s === 'free' ? '' : 'none';
}
document.querySelectorAll('[data-chain-style]').forEach(el => el.onclick = () => {
  topicState.chainStyle = el.dataset.chainStyle;
  if (topicState.chainStyle === 'free') $('#topicExtendSteps').value = '4';
  else if ($('#topicExtendSteps').value === '4') $('#topicExtendSteps').value = '3';
  updateChainStyleUi();
});
updateChainStyleUi();

document.querySelectorAll('[data-topic-method]').forEach(el => el.onclick = () => {
  document.querySelectorAll('[data-topic-method]').forEach(x => x.classList.remove('on'));
  el.classList.add('on');
  el.querySelector('input').checked = true;
  const m = el.dataset.topicMethod;
  topicState.method = m;
  $('#topicPerspectivesStep').style.display = m === 'perspectives' ? '' : 'none';
  $('#topicChainStep').style.display = m === 'chain' ? '' : 'none';
  $('#topicExtendBox').style.display = 'none';
  $('#topicMeta').textContent = m === 'chain' ? '第一步先按推演逻辑展示跨层联想链，勾选节点后再出标题' : '第一步先拆分关注人群，勾选人群后再出标题';
});

function updateGroupHint() {
  const n = topicState.groups.filter(g => g.checked).length;
  $('#topicGroupsHint').textContent = n ? `已勾选 ${n} 类人群，点「第二步：生成选题」` : '勾选 1 类或多类人群';
}
function renderTopicGroups() {
  $('#topicGroups').innerHTML = topicState.groups.map((g, i) => `
    <label class="topic-card ${g.checked ? 'on' : ''}" data-gi="${i}">
      <input type="checkbox" ${g.checked ? 'checked' : ''} style="width:auto;margin:0">
      <div style="min-width:0"><div class="nm">${esc(g.name)}${g.custom ? ' <span class="hint">（手动补充）</span>' : ''}</div>
      <div class="ds">${esc(g.pain || '（待 AI 补充说明）')}</div></div>
    </label>`).join('');
  $('#topicGroups').querySelectorAll('input').forEach((cb, i) => cb.onchange = () => {
    topicState.groups[i].checked = cb.checked;
    cb.closest('.topic-card').classList.toggle('on', cb.checked);
    updateGroupHint();
  });
  updateGroupHint();
}
function addCustomGroup() {
  const v = $('#topicCustomGroup').value.trim();
  if (!v) return;
  const exists = topicState.groups.find(g => g.name === v);
  if (exists) { exists.checked = true; exists.custom = true; }
  else topicState.groups.push({ name: v, pain: '（手动补充，生成时由 AI 补上痛点）', checked: true, custom: true });
  $('#topicCustomGroup').value = '';
  renderTopicGroups();
}
$('#btnAddTopicGroup').onclick = addCustomGroup;
$('#topicCustomGroup').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomGroup(); } };

function updateChainHint() {
  const sel = topicState.chain.filter(n => n.checked).slice(0, 3);
  $('#topicChainSelHint').textContent = sel.length ? `已勾选 ${sel.length} 个节点（${sel.map(n => n.key).join('、')}），点「基于选中节点生成选题」` : '勾选 1~3 个节点';
}
function openTopicExtend(i) {
  const n = topicState.chain[i];
  if (!n) return;
  topicState.extendFrom = { key: n.key, keyword: n.keyword, reason: n.reason, layer: n.layer || '' };
  $('#topicExtendTitle').textContent = `↳ 从「${n.key}. ${n.keyword}」继续往下推演`;
  $('#topicExtendGuide').value = '';
  $('#topicExtendBox').style.display = 'grid';
  $('#topicExtendGuide').focus();
}
function renderTopicChain() {
  const html = [];
  topicState.chain.forEach((n, i) => {
    if (i > 0) html.push(`<div class="topic-arrow">↓ 由 ${esc(topicState.chain[i - 1].key)} 引出</div>`);
    html.push(`<div class="topic-chain-item ${n.checked ? 'on' : ''}" data-ci="${i}">
      <div class="k">${esc(n.key)}</div>
      <div class="bd"><div class="nm">${esc(n.keyword)}${n.layer ? `<span class="topic-layer">${esc(n.layer)}</span>` : ''}</div><div class="ds">${esc(n.reason || '原事件起点')}</div></div>
      ${n.selectable ? `<button type="button" class="mini" data-extend="${i}" title="以该节点为新起点继续往下推演 2~3 步">↳ 从该节点续推</button><input type="checkbox" ${n.checked ? 'checked' : ''} style="width:auto;margin:0">` : '<span class="hint" style="font-size:11px;white-space:nowrap">起点</span>'}
    </div>`);
  });
  $('#topicChainList').innerHTML = html.join('');
  $('#topicChainList').querySelectorAll('[data-extend]').forEach(b => b.onclick = (e) => {
    e.stopPropagation(); e.preventDefault();
    openTopicExtend(Number(b.dataset.extend));
  });
  $('#topicChainList').querySelectorAll('input').forEach(cb => cb.onchange = (e) => {
    e.stopPropagation();
    const i = Number(cb.closest('.topic-chain-item').dataset.ci);
    topicState.chain[i].checked = cb.checked;
    cb.closest('.topic-chain-item').classList.toggle('on', cb.checked);
    updateChainHint();
  });
  $('#topicChainList').querySelectorAll('.topic-chain-item').forEach(el => el.onclick = (e) => {
    if (e.target.closest('button') || e.target.tagName === 'INPUT') return;
    const i = Number(el.dataset.ci);
    if (!topicState.chain[i].selectable) return;
    topicState.chain[i].checked = !topicState.chain[i].checked;
    el.querySelector('input').checked = topicState.chain[i].checked;
    el.classList.toggle('on', topicState.chain[i].checked);
    updateChainHint();
  });
  $('#topicChainHint').textContent = topicState.chainOrigin
    ? `当前链条：从「${topicState.chainOrigin}」往下延伸`
    : (chainStyleVal() === 'cross'
      ? '跨层破圈推演 A→B→C→D→E，原事件不降维、不写小说化人物；勾选节点再出标题'
      : '自由联想 A→B→C→D→E：后续会发生的事 / 换个角度看，有画面感');
  updateChainHint();
}
$('#btnTopicExtendCancel').onclick = () => { $('#topicExtendBox').style.display = 'none'; topicState.extendFrom = null; };
$('#btnTopicExtendGo').onclick = () => {
  const fromNode = topicState.extendFrom;
  if (!fromNode) return;
  const guideText = $('#topicExtendGuide').value.trim();
  const stepCount = Number($('#topicExtendSteps').value) || 3;
  $('#topicExtendBox').style.display = 'none';
  runTopicChain({ fromNode, guideText, stepCount }, $('#btnTopicChain'));
};
$('#topicExtendGuide').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#btnTopicExtendGo').click(); } };
function renderTopicOptions(method, options) {
  const box = method === 'chain' ? $('#topicCOptions') : $('#topicPOptions');
  const label = method === 'chain' ? '节点' : '人群';
  box.innerHTML = (options || []).map((o, i) => `
    <div class="topic-opt-card" data-oi="${i}" role="button" tabindex="0" style="position:relative">
      <div class="t" style="padding-right:66px">${i + 1}. ${esc(o.title)}</div>
      <div class="m">${label}：${esc(o.tag || '不限')}${o.angle ? ' · ' + esc(o.angle) : ''}</div>
      <button type="button" class="star-btn" data-star-topic="${i}" title="收藏这个选题" style="position:absolute;right:8px;top:7px">⭐ 收藏</button>
    </div>`).join('');
  box.querySelectorAll('[data-star-topic]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const o = options[Number(b.dataset.starTopic)];
    if (o && typeof ibAdd === 'function') ibAdd('topic', o.title, [o.tag, o.angle].filter(Boolean).join(' · '), [o.tag || label]);
  });
  box.querySelectorAll('.topic-opt-card').forEach(b => b.onclick = () => {
    const o = options[Number(b.dataset.oi)];
    topicSelected = { ...o, method };
    box.querySelectorAll('.topic-opt-card').forEach(x => x.classList.remove('pri'));
    b.classList.add('pri');
    $('#topicOut').style.display = 'grid';
    $('#topicMeta').textContent = `已选：「${o.title}」${o.tag ? `（${label}：${o.tag}）` : ''}，点「用选中选题写整篇」可带入全部上下文`;
  });
  topicState.options = options || [];
  topicSelected = null;
  $('#topicOut').style.display = 'grid';
  $('#topicMeta').textContent = `已生成 ${(options || []).length} 个候选选题，点一个即可写整篇`;
}

async function runTopicGroups() {
  const inspiration = $('#topicInsp').value.trim();
  if (!inspiration) return toast('先写下你想到的事件或灵感', 'err');
  if ($('#topicCustomGroup').value.trim()) addCustomGroup();
  const customGroups = topicState.groups.filter(g => g.custom).map(g => g.name);
  $('#topicMeta').textContent = '正在按切入方向拆分 6~8 类关注人群…';
  await withBusy($('#btnTopicGroups'), async () => {
    try {
      const r = await api('/api/ai/topics/groups', { inspiration, directions: topicDirs(), customGroups, model: state.aiModel });
      await refreshAiUsage();
      const merged = new Map();
      topicState.groups.filter(g => g.custom).forEach(g => merged.set(g.name, { ...g, pain: '（待 AI 补充说明）' }));
      (r.groups || []).forEach(g => {
        const old = merged.get(g.name);
        merged.set(g.name, old ? { ...old, pain: g.pain || old.pain } : { name: g.name, pain: g.pain || '', checked: false, custom: false });
      });
      topicState.groups = [...merged.values()];
      topicState.options = []; topicSelected = null;
      $('#topicPOptions').innerHTML = ''; $('#topicPTitleHint').textContent = '';
      $('#topicOut').style.display = 'none';
      $('#topicText').value = r.text;
      renderTopicGroups();
      $('#topicMeta').textContent = `已拆出 ${topicState.groups.length} 类人群，勾选后点「第二步：生成选题」`;
    } catch (e) {
      await refreshAiUsage();
      $('#topicMeta').textContent = '人群拆分失败，可重试或调整方向';
      showLog('❌ 人群拆分失败', esc(e.message), [e.message]);
    }
  });
}
async function runTopicChain(payload = {}, btn = $('#btnTopicChain')) {
  const inspiration = $('#topicInsp').value.trim();
  if (!inspiration) return toast('先写下你想到的事件或灵感', 'err');
  if ((payload.regen || payload.fromNode) && topicState.chain.length < 2) return toast('请先点「第一步：展示联想链」', 'err');
  const style = chainStyleVal();
  $('#topicMeta').textContent = payload.fromNode
    ? `正从「${payload.fromNode.keyword}」${style === 'cross' ? '跨层' : ''}续推 ${payload.stepCount || (style === 'free' ? 4 : 3)} 步…`
    : (payload.regen ? '正在换个路径重新联想…' : (style === 'cross' ? '正在按推演逻辑跨层破圈推演五步链…' : '正在按旧版自由联想推演五步链…'));
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai/topics/chain', {
        inspiration, directions: topicDirs(), chainStyle: style, chainLogics: topicLogics(), model: state.aiModel,
        fromNode: payload.fromNode || null,
        guideText: payload.guideText || '',
        stepCount: payload.stepCount || (style === 'free' ? 4 : (payload.fromNode ? 3 : 4)),
        regen: !!payload.regen,
        prevChain: payload.regen ? topicState.chain.map(n => `${n.key}. ${n.keyword}`) : [],
      });
      await refreshAiUsage();
      topicState.chain = (r.chain || []).map(n => ({ ...n, checked: false }));
      topicState.chainOrigin = r.fromNode ? `${r.fromNode.key}. ${r.fromNode.keyword}` : '';
      topicState.options = []; topicSelected = null;
      topicState.extendFrom = null;
      $('#topicExtendBox').style.display = 'none';
      $('#topicCOptions').innerHTML = ''; $('#topicCTitleHint').textContent = '';
      $('#topicOut').style.display = 'none';
      $('#topicText').value = r.text;
      renderTopicChain();
      $('#topicMeta').textContent = `已展示 ${topicState.chain.length} 步联想链，勾选 1~3 个节点后再出标题`;
    } catch (e) {
      await refreshAiUsage();
      $('#topicMeta').textContent = '联想链生成失败，可重试或换个方向';
      showLog('❌ 联想链生成失败', esc(e.message), [e.message]);
    }
  });
}
async function runTopicTitles(method) {
  const inspiration = $('#topicInsp').value.trim();
  if (!inspiration) return toast('先写下你想到的事件或灵感', 'err');
  const selectedGroups = topicState.groups.filter(g => g.checked);
  const selectedNodes = topicState.chain.filter(n => n.checked).slice(0, 3);
  if (method === 'perspectives' && !selectedGroups.length) return toast('请先勾选至少 1 类关注人群', 'err');
  if (method === 'chain' && !selectedNodes.length) return toast('请先勾选 1~3 个联想节点', 'err');
  const btn = method === 'chain' ? $('#btnTopicTitlesC') : $('#btnTopicTitlesP');
  const hint = method === 'chain' ? $('#topicCTitleHint') : $('#topicPTitleHint');
  hint.textContent = '正在围绕勾选内容生成候选标题…';
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai/topics/titles', {
        method, inspiration, directions: topicDirs(), chainStyle: chainStyleVal(), chainLogics: topicLogics(), selectedGroups, selectedNodes, tone: topicTone, model: state.aiModel,
      });
      await refreshAiUsage();
      $('#topicText').value = r.text;
      renderTopicOptions(method, r.options);
      hint.textContent = `已生成 ${(r.options || []).length} 个候选标题`;
    } catch (e) {
      await refreshAiUsage();
      hint.textContent = '';
      $('#topicMeta').textContent = '候选标题生成失败';
      showLog('❌ 标题生成失败', esc(e.message), [e.message]);
    }
  });
}
$('#btnTopicGroups').onclick = runTopicGroups;
$('#btnTopicTitlesP').onclick = () => runTopicTitles('perspectives');
$('#btnTopicChain').onclick = () => runTopicChain();
$('#btnTopicChainRegen').onclick = () => runTopicChain({ regen: true }, $('#btnTopicChainRegen'));
$('#btnTopicTitlesC').onclick = () => runTopicTitles('chain');
$('#btnTopicCopy').onclick = () => { $('#topicText').select(); document.execCommand('copy'); toast('已复制全部选题', 'ok'); };

function topicDraftContext() {
  const isChain = (topicSelected?.method || topicState.method) === 'chain';
  const dirs = topicDirs();
  const ctx = { directions: dirs, chainStyle: chainStyleVal(), chainLogics: topicLogics(), tone: topicTone };
  if (isChain) ctx.selectedNodes = topicState.chain.filter(n => n.checked).slice(0, 3);
  else ctx.selectedGroups = topicState.groups.filter(g => g.checked);
  if (topicSelected?.title) {
    const label = isChain ? '节点' : '人群';
    ctx.topicNote = `选题：${topicSelected.title}${topicSelected.tag ? `（${label}：${topicSelected.tag}）` : ''}${topicSelected.angle ? '；展开思路：' + topicSelected.angle : ''}`;
  }
  return ctx;
}
$('#btnTopicTitle').onclick = () => {
  if (!topicSelected) return toast('先点一个候选选题', 'err');
  $('#title').value = topicSelected.title; markDirty(); updatePreview();
  closeModal('topicModal'); toast('已填入标题', 'ok');
};
$('#btnTopicFrame').onclick = () => {
  if (!topicSelected) return toast('先生成并点选一个候选选题', 'err');
  const base = topicDraftContext();
  const dirs = topicDirs();
  const tc = {
    ...base,
    inspiration: $('#topicInsp').value.trim(),
    title: topicSelected.title || '',
    tag: topicSelected.tag || '',
    angle: topicSelected.angle || '',
    smallAndBig: topicSmallAndBig(dirs),
  };
  closeModal('topicModal');
  openFrameModal(tc);
  toast('已带入选题、人群/传导链，并自动标出推荐框架，点「按这个框架写整篇」即可成文', 'ok');
};
$('#btnTopicDraft').onclick = () => {
  if (!topicSelected) return toast('先生成并点选一个候选选题', 'err');
  const ctx = topicDraftContext();
  closeModal('topicModal');
  openDraftModal(ctx);
  $('#draftInsp').value = `选题：${topicSelected.title}\n\n围绕这个选题，严格按照本轮选定的切入点展开。`;
  toast('已带入选题与上下文，点「按这个灵感写文章」即可成文', 'ok');
};

// ---------------- S3 合并写作台（右侧面板）+ S4 连贯层（路径进度条 / 自动带入 / 接着上次） ----------------
const STUDIO_MAP = { hotModal: 'stHot', topicModal: 'stTopic', frameModal: 'stFrame', frameResultModal: 'stResult', draftModal: 'stDraft' };
const WB_PATHS = {
  hot: { name: '① 热点', steps: [['stHot', '1.热点'], ['stTopic', '2.选题'], ['stFrame', '3.框架'], ['stResult', '4.成稿与包装']] },
  topics: { name: '② AI选题', steps: [['stTopic', '1.选题'], ['stFrame', '2.框架'], ['stResult', '3.成稿与包装']] },
  framework: { name: '③ 选框架', steps: [['stFrame', '1.框架'], ['stResult', '2.成稿与包装']] },
  draft: { name: '④ 按灵感', steps: [['stDraft', '1.灵感成文'], ['stResult', '2.成稿与包装']] },
};
const WB_STEP_LABEL = { stHot: '1.热点', stTopic: '2.选题', stFrame: '3.框架', stDraft: '1.灵感成文', stResult: '成稿与包装' };
const WB_SID_TO_PATH = { stHot: 'hot', stTopic: 'topics', stFrame: 'framework', stDraft: 'draft' };
function openHotModal() { openModal('hotModal'); updateHotQuotaHint(); }
let studioFrameReady = false;
let wbPath = 'hot', wbActive = 'stHot', wbResultReady = false;
(function buildStudio() {
  const hd = $('#stResultHd'), sp = hd.querySelector('.sp');
  const frTitle = $('#frTitle'), frBack = $('#btnFrBack');
  if (frTitle) hd.insertBefore(frTitle, sp);
  if (frBack) { frBack.textContent = '↑ 回 ③ 换框架'; frBack.style.marginRight = '0'; hd.appendChild(frBack); }
  for (const [mid, sid] of Object.entries(STUDIO_MAP)) {
    const m = document.getElementById(mid);
    const bd = m && m.querySelector('.bd');
    if (!bd) continue;
    const target = document.getElementById(sid + 'Body');
    if (!target) continue;
    bd.style.maxHeight = ''; bd.style.overflow = '';
    target.appendChild(bd);
    m.remove();
  }
})();
const _rawOpenModal = openModal, _rawCloseModal = closeModal;
function wbOkMap() {
  return {
    stHot: typeof hotCheckedTimeline === 'function' && hotCheckedTimeline().length > 0,
    stTopic: !!topicSelected,
    stFrame: !!frameLastRun,
    stDraft: !!$('#draftBody').value.trim(),
    stResult: !!$('#frBody').value.trim() && (!!$('#frMetaTitle').value.trim() || !!$('#frTitlePicks').children.length),
  };
}
function wbSetOpen(open) {
  const main = document.querySelector('main');
  main.classList.toggle('wb-open', !!open);
  $('#btnWbToggle').classList.toggle('on', !!open);
  if (open) {
    $('#postPanel').style.display = 'none';
    if (!studioFrameReady) studioInitFrame();
    wbRenderAll();
  }
  wbPersist();
}
function wbRenderAll() { wbRenderPaths(); wbRenderSteps(); wbRenderNext(); studioMarkOk(); }
function wbRenderPaths() {
  document.querySelectorAll('[data-wb-path]').forEach(b => b.classList.toggle('on', b.dataset.wbPath === wbPath));
}
function wbRenderSteps() {
  const steps = WB_PATHS[wbPath].steps, ok = wbOkMap();
  $('#wbSteps').innerHTML = steps.map(([sid, label]) => {
    const done = !!ok[sid];
    return `<button type="button" data-wb-step="${sid}" class="${sid === wbActive ? 'on' : ''} ${done ? 'ok' : ''}" ${sid === 'stResult' && !wbResultReady ? 'disabled title="先生成成稿"' : ''}>${esc(label)}${done ? '<i class="wb-chk">✓</i>' : ''}</button>`;
  }).join('');
  $('#wbSteps').querySelectorAll('[data-wb-step]').forEach(b => b.onclick = () => {
    const sid = b.dataset.wbStep;
    if (sid === 'stResult' && !wbResultReady) return toast('先在「' + WB_STEP_LABEL[steps[0][0]] + '」生成成稿，再进入成稿与包装', 'err');
    studioShow(sid);
  });
}
function wbRenderNext() {
  const bar = $('#wbNextBar'), steps = WB_PATHS[wbPath].steps;
  const idx = steps.findIndex(x => x[0] === wbActive);
  let html = '';
  if (wbActive === 'stHot') html = '<button type="button" class="pri" id="wbNextBtn">下一步：带入选中的热点 / 时间线去选题 →</button>';
  else if (wbActive === 'stTopic') html = '<button type="button" class="pri" id="wbNextBtn">下一步：把选题带入框架 →</button>';
  else if (wbActive === 'stFrame') html = `<button type="button" class="pri" id="wbNextBtn">${wbResultReady ? '下一步：成稿与包装 →' : '✨ 按框架写整篇，进入成稿与包装 →'}</button>`;
  else if (wbActive === 'stDraft') html = '<button type="button" class="pri" id="wbNextBtn">下一步：带入成稿与包装 →</button>';
  else if (wbActive === 'stResult') html = '<button type="button" id="wbPrevBtn">← 返回上一步</button><button type="button" class="pri" id="wbNextBtn">📥 填入当前文章 →</button>';
  bar.innerHTML = html;
  if ($('#wbNextBtn')) $('#wbNextBtn').onclick = wbNext;
  if ($('#wbPrevBtn')) $('#wbPrevBtn').onclick = () => studioShow(steps[Math.max(0, idx - 1)][0]);
}
function wbCarryDraftToResult() {
  $('#frTitle').textContent = '✍ 灵感成文 · 成稿与包装';
  $('#frBody').value = $('#draftBody').value;
  $('#frMetaOut').style.display = 'grid';
  $('#frTitlePicksWrap').style.display = 'none';
  $('#frTitlePicks').innerHTML = '';
  $('#frMetaTitle').value = $('#draftTitle').value.trim();
  $('#frMetaSlug').value = $('#draftSlug').value.trim();
  $('#frMetaDesc').value = $('#draftDesc').value.trim();
  $('#frMetaCat').value = $('#draftCat').value;
  $('#frMetaTags').value = '';
  $('#frVideoBox').style.display = 'none';
  $('#btnFrUseTopicTitle').style.display = 'none';
  updateFrWordCount(); updateFrTruncUI(false);
  $('#frStatusMeta').textContent = '已从灵感成文带入正文与标题，可继续生成标签 / 摘要或填入文章';
  wbResultReady = true;
  studioMarkOk();
}
function wbCarry() {
  if (wbActive === 'stHot') {
    const nodes = typeof hotCheckedTimeline === 'function' ? hotCheckedTimeline() : [];
    const headline = typeof hotEventHeadline === 'function' ? hotEventHeadline() : '';
    if (nodes.length) {
      $('#topicInsp').value = `热门事件：${headline}\n\n时间线关键节点：\n${typeof hotTimelineBlock === 'function' ? hotTimelineBlock(nodes) : ''}`;
      switchTopicMethodUI('chain');
      if (typeof fillTopicChainFromTimeline === 'function') fillTopicChainFromTimeline(nodes);
      toast('已把选中的时间线节点与热点事件带入选题', 'ok');
    } else if ($('#hotInput').value.trim()) {
      $('#topicInsp').value = $('#hotInput').value.trim();
      toast('已把热点事件素材带入选题', 'ok');
    } else { toast('先联网搜热点 / 粘贴事件，或拆出时间线并勾选节点', 'err'); return null; }
    return 'stTopic';
  }
  if (wbActive === 'stTopic') {
    if (typeof studioSyncTopic === 'function') studioSyncTopic();
    if (!$('#frameTopic').value.trim()) { toast('先生成并点选一个候选选题', 'err'); return null; }
    toast('已把选题、方向与切入思路带入框架', 'ok');
    return 'stFrame';
  }
  if (wbActive === 'stFrame') {
    if (wbResultReady) return 'stResult';
    if (!$('#frameTopic').value.trim()) { toast('先写下要写的主题或素材', 'err'); return null; }
    $('#btnFrameWrite').click();
    return null;
  }
  if (wbActive === 'stDraft') {
    if ($('#draftOut').style.display === 'none') { toast('先点「按这个灵感写文章」生成成稿', 'err'); return null; }
    wbCarryDraftToResult();
    toast('已把灵感成文的正文与标题带入「成稿与包装」', 'ok');
    return 'stResult';
  }
  if (wbActive === 'stResult') { $('#btnFrFillCur').click(); return null; }
  return null;
}
function wbNext() { const next = wbCarry(); if (next) studioShow(next); }
function studioShow(sid, smooth = true) {
  const sec = document.getElementById(sid);
  if (!sec) return;
  if (sid === 'stResult' && !wbResultReady) return toast('先生成成稿，才能进入「成稿与包装」', 'err');
  if (WB_SID_TO_PATH[sid] && WB_SID_TO_PATH[sid] !== wbPath) wbPath = WB_SID_TO_PATH[sid];
  wbActive = sid;
  document.querySelectorAll('#workbenchPanel .studio-sec').forEach(s => {
    const on = s.id === sid;
    s.classList.toggle('wb-active', on);
    s.style.display = on ? '' : 'none';
  });
  $('#btnFrBack').textContent = wbPath === 'draft' ? '← 回 ④ 灵感成文' : '↑ 回 ③ 换框架';
  $('#btnFrBack').onclick = wbPath === 'draft' ? () => studioShow('stDraft') : () => openFrameModal();
  wbSetOpen(true);
  $('#wbScroll').scrollTop = 0;
  wbPersist();
}
function studioMarkStep(sid) { wbActive = sid; wbRenderSteps(); }
function studioMarkOk() { if (typeof updateHotQuotaHint === 'function') updateHotQuotaHint(); wbRenderSteps(); }
function studioInitFrame() {
  renderFrameSelectors();
  syncFrameVariantDefault();
  renderFrameAll();
  const hasBody = !!$('#body').value.trim();
  $('#frameUseDraft').disabled = !hasBody;
  if (!hasBody) $('#frameUseDraft').checked = false;
  studioFrameReady = true;
}
openModal = function (id) {
  const sid = STUDIO_MAP[id];
  if (!sid) return _rawOpenModal(id);
  if (sid === 'stResult') wbResultReady = true;
  if (!studioFrameReady) studioInitFrame();
  studioShow(sid);
};
closeModal = function (id) {
  if (!STUDIO_MAP[id]) return _rawCloseModal(id);
  wbSetOpen(false);
};
$('#btnWbClose').onclick = () => wbSetOpen(false);
$('#btnWbCollapse').onclick = () => wbSetOpen(false);
$('#btnWbToggle').onclick = () => wbSetOpen(!document.querySelector('main').classList.contains('wb-open'));
$('#btnWbWide').onclick = () => { const wide = document.querySelector('main').classList.toggle('wb-wide'); $('#btnWbWide').textContent = wide ? '标准' : '宽屏'; };
document.querySelectorAll('[data-wb-path]').forEach(b => b.onclick = () => {
  wbPath = b.dataset.wbPath;
  const first = WB_PATHS[wbPath].steps[0][0];
  studioShow(first);
});
$('#frMetaTitle').addEventListener('input', studioMarkOk);
// 选中候选选题 → 静默同步到 ② 内容框架（主题、人群/节点、推荐框架全带上）
function studioSyncTopic() {
  if (!topicSelected) return;
  const dirs = topicDirs();
  const tc = {
    ...topicDraftContext(),
    inspiration: $('#topicInsp').value.trim(),
    title: topicSelected.title || '',
    tag: topicSelected.tag || '',
    angle: topicSelected.angle || '',
    smallAndBig: topicSmallAndBig(dirs),
    ...(hotCheckedTimeline().length ? { hotEvent: hotState.selectedEvent || { title: hotEventHeadline(), date: '', summary: '', source: '' }, timeline: hotCheckedTimeline() } : {}),
  };
  frameState.topicCtx = tc;
  frameState.rec = window.BP_FRAMEWORK_RECOMMEND ? window.BP_FRAMEWORK_RECOMMEND(tc) : null;
  if (frameState.rec?.id) { frameState.fid = frameState.rec.id; localStorage.setItem('bp_frame_id', frameState.fid); }
  const lines = [`选题：${tc.title}`];
  if (tc.angle) lines.push(`切入思路：${tc.angle}`);
  if (tc.inspiration && tc.inspiration !== tc.title) lines.push(`原事件 / 灵感：${tc.inspiration}`);
  $('#frameTopic').value = lines.join('\n');
  if (!studioFrameReady) studioInitFrame(); else { syncFrameVariantDefault(); renderFrameAll(); }
  $('#stFrameFlow').textContent = `已同步选题「${tc.title}」${frameState.rec ? '，已标出推荐框架 ⭐' : ''}`;
  studioMarkOk();
  wbPersist();
}
['#topicPOptions', '#topicCOptions'].forEach(s => {
  const box = $(s);
  if (box) box.addEventListener('click', e => { if (e.target.closest('.topic-opt-card')) { studioSyncTopic(); toast('已同步到框架，点「下一步：把选题带入框架 →」即可成文', 'ok'); } });
});
$('#btnTopicFrame').onclick = () => {
  if (!topicSelected) return toast('先生成并点选一个候选选题', 'err');
  studioSyncTopic();
  studioShow('stFrame');
};

// ---------------- ⓪ 热门事件：联网搜 / 手动粘贴 → 时间线拆分 → A联想 / B选题 / C锐评 ----------------
const hotState = { category: '综合', events: [], selectedEvent: null, sources: [], timeline: [] };
function updateHotQuotaHint() {
  const el = $('#hotQuotaHint');
  if (!el) return;
  const ai = state.ai;
  if (!ai?.configured) { el.textContent = '尚未填写 Gemini Key'; return; }
  const m = (ai.models || []).find(x => x.id === state.aiModel);
  if (!m) { el.textContent = ''; return; }
  if (m.tier === 'paid') { el.textContent = `当前：${m.name}（按量计费）`; return; }
  const u = m.usage;
  el.textContent = u ? `当前：${m.name} · 今日剩余 ${u.dayLeft}/${m.rpd} 次` : `当前：${m.name}`;
}
function hotCheckedTimeline() {
  return hotState.timeline.filter(n => n.checked && String(n.fact || '').trim());
}
function hotEventHeadline() {
  if (hotState.selectedEvent?.title) return hotState.selectedEvent.title;
  const first = ($('#hotInput').value || '').trim().split(/\r?\n/).find(Boolean) || '';
  return first.replace(/^(?:事件|标题|热点)[：:]\s*/, '').slice(0, 60);
}
function hotTimelineBlock(nodes) {
  return nodes.map((n, i) => `${i + 1}. [${n.date}｜${n.stage}｜${n.verified ? '已核实' : '待核实'}] ${n.fact}`).join('\n');
}
function renderHotSources(sources) {
  const box = $('#hotSourcesBox'), list = $('#hotSourcesList');
  if (!sources || !sources.length) { box.style.display = 'none'; list.innerHTML = ''; return; }
  box.style.display = '';
  list.innerHTML = sources.map((s, i) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">[${i + 1}] ${esc(s.title)}</a>`).join('');
}
function renderHotEvents() {
  const box = $('#hotEventsList');
  if (!hotState.events.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = 'grid';
  box.innerHTML = hotState.events.map((ev, i) => `
    <div class="hot-card-wrap">
    <div class="hot-card ${hotState.selectedEvent === ev ? 'on' : ''}" data-hi="${i}" role="button" tabindex="0">
      <div class="ht">${i + 1}. ${esc(ev.title)}</div>
      <div class="hs">${esc(ev.summary || '')}</div>
      <div class="hm">
        ${ev.date ? `<span>📅 ${esc(ev.date)}</span>` : ''}
        ${ev.stale ? '<span class="hot-badge stale">⚠ 超过3天·可能已过期</span>' : ''}
        ${ev.source ? `<span>📰 ${esc(ev.source)}</span>` : ''}
      </div>
    </div>
    <button type="button" class="star-btn" data-star-hot="${i}" title="收藏这条热点">⭐ 收藏</button>
    </div>`).join('');
  box.querySelectorAll('[data-star-hot]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const ev = hotState.events[Number(b.dataset.starHot)];
    if (ev && typeof ibAdd === 'function') ibAdd('hot', ev.title, ev.summary || '', [hotState.category]);
  });
  box.querySelectorAll('[data-hi]').forEach(b => b.onclick = () => {
    const ev = hotState.events[Number(b.dataset.hi)];
    hotState.selectedEvent = ev;
    box.querySelectorAll('[data-hi]').forEach(x => x.classList.toggle('on', x === b));
    $('#hotInput').value = `事件：${ev.title}${ev.date ? '（' + ev.date + '）' : ''}\n核心事实：${ev.summary || ''}${ev.source ? '\n来源：' + ev.source : ''}`;
    $('#stHotFlow').textContent = `已选中「${ev.title}」，点下方「拆成时间线」即可拆硬事实`;
    $('#hotMeta').textContent = `已选中「${ev.title}」，可点「拆成时间线」`;
    studioMarkOk();
  });
}
function renderHotTimeline() {
  const wrap = $('#hotTimelineWrap'), box = $('#hotTimelineList');
  if (!hotState.timeline.length) { wrap.style.display = 'none'; box.innerHTML = ''; return; }
  wrap.style.display = 'grid';
  box.innerHTML = hotState.timeline.map((n, i) => `
    <div class="hot-tl-item ${n.checked ? 'on' : ''} ${n.verified ? '' : 'unv'}" data-ti="${i}">
      <input type="checkbox" ${n.checked ? 'checked' : ''} style="width:auto;margin-top:4px">
      <div class="hot-tl-body">
        <div class="hot-tl-hd">
          <b>${esc(n.date)}</b>
          <span class="hot-badge stage">${esc(n.stage)}</span>
          <button type="button" class="hot-badge ${n.verified ? 'ok' : 'warn'}" data-tver="${i}" style="cursor:pointer" title="点击切换「已核实 / 待核实」（仅已核实节点会作为硬账写入框架八）">${n.verified ? '✓ 已核实' : '⚠ 待核实（点此确认）'}</button>
          ${n.stale ? '<span class="hot-badge stale">⚠ 超过3天</span>' : ''}
          ${n.source ? `<span class="hint">来源：${esc(n.source)}</span>` : ''}
        </div>
        <input type="text" class="hot-tl-fact" data-tfact="${i}" value="${esc(n.fact)}">
      </div>
    </div>`).join('');
  box.querySelectorAll('input[type="checkbox"]').forEach((cb, i) => cb.onchange = () => {
    hotState.timeline[i].checked = cb.checked;
    cb.closest('.hot-tl-item').classList.toggle('on', cb.checked);
    updateHotTlHint();
  });
  box.querySelectorAll('[data-tver]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.tver);
    hotState.timeline[i].verified = !hotState.timeline[i].verified;
    hotState.timeline[i].statusText = hotState.timeline[i].verified ? '已核实' : '待核实';
    if (hotState.timeline[i].verified) hotState.timeline[i].checked = true;
    renderHotTimeline();
  });
  box.querySelectorAll('[data-tfact]').forEach(inp => inp.oninput = () => {
    hotState.timeline[Number(inp.dataset.tfact)].fact = inp.value;
  });
  updateHotTlHint();
  studioMarkOk();
}
function updateHotTlHint() {
  const sel = hotCheckedTimeline();
  const vc = sel.filter(n => n.verified).length;
  const uc = sel.length - vc;
  $('#hotTlHint').textContent = sel.length
    ? `已勾选 ${sel.length} 个节点（已核实 ${vc} / 待核实 ${uc}）；锐评第三段硬账仅采用「已核实」节点`
    : '请至少勾选 1 个时间线节点';
}
$('#hotCatTags').querySelectorAll('[data-hot-cat]').forEach(b => b.onclick = () => {
  hotState.category = b.dataset.hotCat;
  $('#hotCatTags').querySelectorAll('[data-hot-cat]').forEach(x => x.classList.toggle('on', x === b));
});
$('#hotKeyword').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#btnHotSearch').click(); } };
$('#btnHotClear').onclick = () => {
  $('#hotInput').value = '';
  hotState.selectedEvent = null;
  hotState.timeline = [];
  renderHotEvents();
  renderHotTimeline();
  $('#stHotFlow').textContent = '联网搜今日热点或手动粘贴 → 拆时间线 → 联想 / 选题 / 锐评';
  studioMarkOk();
};
$('#btnHotSearch').onclick = async () => {
  if (!(await ensureAiReady())) return;
  const category = hotState.category || '综合';
  const keyword = $('#hotKeyword').value.trim();
  $('#hotMeta').textContent = `正在联网检索「${category}${keyword ? ' · ' + keyword : ''}」今日热门事件…`;
  await withBusy($('#btnHotSearch'), async () => {
    try {
      const r = await api('/api/ai/hot/search', { category, keyword, model: state.aiModel });
      await refreshAiUsage();
      hotState.events = r.events || [];
      hotState.selectedEvent = null;
      hotState.sources = r.sources || [];
      renderHotEvents();
      renderHotSources(hotState.sources);
      $('#hotMeta').textContent = `已检出 ${hotState.events.length} 条热点（日期基准：${r.today}），点选一条即可拆时间线`;
      toast(`已搜到 ${hotState.events.length} 条今日热点`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#hotMeta').textContent = '联网搜热点失败，可换模型重试或直接手动粘贴新闻';
      showLog('❌ 联网搜热点失败', esc(e.message), [e.message]);
    }
  });
};
$('#btnHotTimeline').onclick = async () => {
  const eventText = $('#hotInput').value.trim();
  if (!eventText) return toast('先在上方点选一条热点，或在框里粘贴新闻/热搜', 'err');
  if (!(await ensureAiReady())) return;
  const useSearch = $('#hotTlUseSearch').checked;
  $('#hotMeta').textContent = useSearch ? '正在联网核实并拆分时间线…' : '正在严格按粘贴原文拆时间线（不补充外部内容）…';
  await withBusy($('#btnHotTimeline'), async () => {
    try {
      const r = await api('/api/ai/hot/timeline', { eventText, useSearch, model: state.aiModel });
      await refreshAiUsage();
      hotState.timeline = (r.timeline || []).map(n => ({ ...n, checked: n.checked !== false }));
      if (r.sources && r.sources.length) { hotState.sources = r.sources; renderHotSources(hotState.sources); }
      renderHotTimeline();
      const vc = hotState.timeline.filter(n => n.verified).length;
      $('#stHotFlow').textContent = `已拆出 ${hotState.timeline.length} 个时间节点（已核实 ${vc}），选下方 A / B / C 继续`;
      $('#hotMeta').textContent = `时间线拆分完成（${useSearch ? '已联网核实' : '纯原文整理'}），选下方 A / B / C 进入下一步`;
      toast(`已拆出 ${hotState.timeline.length} 个时间线节点`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#hotMeta').textContent = '时间线拆分失败，可重试';
      showLog('❌ 时间线拆分失败', esc(e.message), [e.message]);
    }
  });
};
function switchTopicMethodUI(method) {
  const radio = document.querySelector(`input[name="topicMethod"][value="${method}"]`);
  if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change')); }
}
function fillTopicChainFromTimeline(nodes) {
  const headline = hotEventHeadline() || '热门事件';
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const list = [{
    key: 'A',
    keyword: headline.slice(0, 28),
    reason: '热门事件起点（来自 ⓪ 热点）',
    layer: '热点触发',
    selectable: false,
    checked: false,
  }];
  nodes.slice(0, 6).forEach((n, i) => {
    list.push({
      key: letters[i + 1] || String(i + 2),
      keyword: `[${n.date}·${n.stage}] ${n.fact.slice(0, 26)}`,
      reason: `${n.fact}（${n.verified ? '已核实' : '待核实'}${n.source ? ' · ' + n.source : ''}）`,
      layer: n.stage || '时间节点',
      selectable: true,
      checked: i < 3,
    });
  });
  topicState.chain = list;
  topicState.chainOrigin = `热门事件时间线：${headline}`;
  renderTopicChain();
}
$('#btnHotToChain').onclick = () => {
  const nodes = hotCheckedTimeline();
  if (!nodes.length) return toast('请先勾选至少 1 个时间线节点', 'err');
  const headline = hotEventHeadline();
  $('#topicInsp').value = `热门事件：${headline}\n\n时间线关键节点：\n${hotTimelineBlock(nodes)}`;
  switchTopicMethodUI('chain');
  fillTopicChainFromTimeline(nodes);
  openTopicExtend(topicState.chain.length - 1);
  studioShow('stTopic');
  toast('已带入 ① 联想链并锚定最后节点，点「继续破圈推演」即可往后联想', 'ok');
};
$('#btnHotToTitles').onclick = async () => {
  const nodes = hotCheckedTimeline();
  if (!nodes.length) return toast('请先勾选至少 1 个时间线节点', 'err');
  const headline = hotEventHeadline();
  $('#topicInsp').value = `热门事件：${headline}\n\n时间线关键节点：\n${hotTimelineBlock(nodes)}`;
  switchTopicMethodUI('chain');
  fillTopicChainFromTimeline(nodes);
  studioShow('stTopic');
  await runTopicTitles('chain');
};
$('#btnHotToF8').onclick = () => {
  const nodes = hotCheckedTimeline();
  if (!nodes.length) return toast('请先勾选至少 1 个时间线节点', 'err');
  const vc = nodes.filter(n => n.verified).length;
  if (!vc && !confirm('当前勾选的节点都标为「待核实」，框架八第三段硬账不会引用待核实信息。仍要直接进入框架八吗？（也可以先点节点上的「待核实」徽章人工确认）')) return;
  const headline = hotEventHeadline();
  const tc = {
    inspiration: $('#hotInput').value.trim(),
    title: headline,
    hotEvent: hotState.selectedEvent || { title: headline, date: '', summary: '', source: '' },
    timeline: nodes,
    preferFramework: 'f8',
  };
  openFrameModal(tc);
  $('#stFrameFlow').textContent = `已从 ⓪ 热点直达框架八锐评（已核实 ${vc} / 共 ${nodes.length} 节点）`;
  toast('已自动选中框架八（官媒锐评），时间线已核实硬事实将直接喂入第三段溯源钉账', 'ok');
};

// ---------------- 按当前风格找选题（九大内容框架 + 博客分类文风 + 人性主题可选） ----------------
const styleTopicState = {
  frame: { topics: [], selected: null, sources: [] },
  draft: { topics: [], selected: null, sources: [] },
};
function setupHumanThemePicker(boxSel, hintSel) {
  const box = $(boxSel), hint = $(hintSel);
  if (!box) return () => [];
  const list = window.BP_CORE?.HUMAN_THEMES || [];
  box.innerHTML = `<button type="button" class="topic-tag on" data-ht="不限（自动匹配）">不限（自动匹配）</button>` +
    list.map(x => `<button type="button" class="topic-tag" data-ht="${esc(x.label)}" title="${esc(x.hint)}">${esc(x.label)}</button>`).join('');
  const getPicked = () => [...box.querySelectorAll('.topic-tag.on[data-ht]')].map(b => b.dataset.ht).filter(v => v !== '不限（自动匹配）');
  const syncHint = () => {
    const p = getPicked();
    if (hint) hint.textContent = p.length ? `已选 ${p.length} 个人性主题：${p.join('、')}` : '默认「不限（自动匹配）」';
  };
  box.querySelectorAll('[data-ht]').forEach(el => el.onclick = () => {
    const isAny = el.dataset.ht === '不限（自动匹配）';
    if (isAny) {
      box.querySelectorAll('[data-ht]').forEach(x => x.classList.toggle('on', x === el));
    } else {
      box.querySelector('[data-ht="不限（自动匹配）"]')?.classList.remove('on');
      el.classList.toggle('on');
      if (!box.querySelectorAll('.topic-tag.on[data-ht]').length) {
        box.querySelector('[data-ht="不限（自动匹配）"]')?.classList.add('on');
      }
    }
    syncHint();
  });
  syncHint();
  return getPicked;
}
const getFrameHumanThemes = setupHumanThemePicker('#frameHumanTags', '#frameHumanHint');
const getDraftHumanThemes = setupHumanThemePicker('#draftHumanTags', '#draftHumanHint');

function renderStyleSources(boxSel, listSel, sources) {
  const box = $(boxSel), list = $(listSel);
  if (!box || !list) return;
  if (!sources || !sources.length) { box.style.display = 'none'; list.innerHTML = ''; return; }
  box.style.display = '';
  list.innerHTML = sources.map((s, i) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">[${i + 1}] ${esc(s.title)}</a>`).join('');
}
function updateFrameStyleBadge() {
  const el = $('#frameStyleBadge');
  if (!el) return;
  const pack = curFramePack(), f = curFrameSpec();
  if (!f) return;
  const vs = f.variants || [];
  const curV = pack?.id === 'raw' ? (vs.find(v => v.id === frameState.variant) || vs[0]) : null;
  const vText = curV && curV.id !== 'auto' ? ` · ${curV.name.split('·')[0].trim()}` : '';
  el.textContent = `${pack?.shortName || ''} · ${f.no} ${f.name.split('（')[0].trim()}${vText}`;
}
function updateDraftStyleBadge() {
  const el = $('#draftStyleBadge');
  if (!el) return;
  const cat = $('#draftCat')?.value || '随笔';
  const toneTxt = draftTone === 'warm' ? '☀ 暖心版' : '原味';
  el.textContent = `${cat === '__custom__' ? '自定义' : cat} · ${toneTxt}`;
  el.classList.toggle('warm', draftTone === 'warm');
}
function renderStyleTopicCards(kind, listSel, onPick) {
  const box = $(listSel);
  const st = styleTopicState[kind];
  if (!box) return;
  if (!st.topics.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = 'grid';
  box.innerHTML = st.topics.map((t, i) => `
    <button type="button" class="st-card ${st.selected === t ? 'on' : ''}" data-sti="${i}">
      <div class="st-t">${i + 1}. ${esc(t.title)}</div>
      ${t.material ? `<div class="st-m">📌 ${esc(t.material)}</div>` : ''}
      ${t.angle ? `<div class="st-a">⚡ ${esc(t.angle)}</div>` : ''}
      <div class="st-meta">
        ${t.tag ? `<span class="hot-badge stage">${esc(t.tag)}</span>` : ''}
        ${t.stale ? '<span class="hot-badge stale">⚠ 超过3天·注意时效</span>' : ''}
      </div>
    </button>`).join('');
  box.querySelectorAll('[data-sti]').forEach(b => b.onclick = () => {
    const t = st.topics[Number(b.dataset.sti)];
    st.selected = t;
    box.querySelectorAll('[data-sti]').forEach(x => x.classList.toggle('on', x === b));
    onPick(t);
  });
}
async function runFrameStyleTopics(useSearch, btn) {
  if (!(await ensureAiReady())) return;
  const pack = curFramePack(), f = curFrameSpec();
  if (!f) return toast('请先选一个内容框架', 'err');
  const vs = f.variants || [];
  const curV = pack?.id === 'raw' ? (vs.find(v => v.id === frameState.variant) || vs[0]) : null;
  const ints = window.BP_FRAMEWORK_INTENSITIES || {};
  const intensityLabel = pack?.id === 'raw' ? (ints[frameState.intensity]?.label || '') : '';
  const seed = $('#frameStSeed').value.trim();
  const humanThemes = getFrameHumanThemes();
  const htText = humanThemes.length ? ` × ${humanThemes.join('/')}` : '';
  $('#frameStMeta').textContent = useSearch
    ? `正在联网搜今日最配「${f.no} · ${f.name.split('（')[0]}${htText}」的真实热点…`
    : `正在按「${f.no} · ${f.name.split('（')[0]}${htText}」基因脑暴适配选题…`;
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai/style-topics', {
        mode: 'framework', useSearch, seed, humanThemes, model: state.aiModel,
        packName: pack?.name || '',
        frameNo: f.no || '',
        frameName: f.name || '',
        frameShort: f.short || '',
        humanSwitch: f.humanSwitch || '',
        engine: f.engine || '',
        sample: f.sample || '',
        variantName: curV?.name || '',
        variantDesc: curV?.desc || '',
        intensityLabel,
      });
      await refreshAiUsage();
      styleTopicState.frame = { topics: r.topics || [], selected: null, sources: r.sources || [] };
      $('#btnFrameStSendTopic').style.display = 'none';
      renderStyleSources('#frameStSrcBox', '#frameStSrcList', r.sources || []);
      renderStyleTopicCards('frame', '#frameStList', t => {
        const lines = [`选题：${t.title}`];
        if (t.material) lines.push(`核心素材：${t.material}`);
        if (t.angle) lines.push(`切入思路：${t.angle}`);
        if (humanThemes.length) lines.push(`人性主题：${humanThemes.join('、')}`);
        $('#frameTopic').value = lines.join('\n');
        frameState.topicCtx = {
          title: t.title,
          angle: t.angle || '',
          tag: [t.tag, ...humanThemes].filter(Boolean).join(' · '),
          inspiration: t.material || t.title,
        };
        frameState.rec = null;
        renderFrameTopicBanner();
        $('#btnFrameStSendTopic').style.display = '';
        $('#stFrameFlow').textContent = `已锁定本风格选题「${t.title}」，可直接点下方「✨ 按这个框架写整篇」`;
        toast('已填入下方主题框并锁定当前风格与变体，可直接开写！', 'ok');
      });
      const left = state.ai?.models?.find(m => m.id === r.model)?.usage?.dayLeft;
      $('#frameStMeta').textContent = `已找到 ${r.topics.length} 个「${f.no}」专属选题（${useSearch ? '联网今日热点 · ' + r.today : 'AI 脑暴'}${left != null ? ' · 今日剩余 ' + left + ' 次' : ''}），点选一条即可填入主题框`;
      toast(`已找到 ${r.topics.length} 个适配选题`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#frameStMeta').textContent = '找选题失败，可重试或切换模型';
      showLog('❌ 按风格找选题失败', esc(e.message), [e.message]);
    }
  });
}
async function runDraftStyleTopics(useSearch, btn) {
  if (!(await ensureAiReady())) return;
  const category = $('#draftCat').value === '__custom__' ? '随笔' : ($('#draftCat').value || '随笔');
  const manual = $('#draftSampleMode').value === 'manual';
  const slugs = manual ? [...document.querySelectorAll('.draft-sample:checked')].map(x => x.value) : [];
  const seed = $('#draftStSeed').value.trim();
  const humanThemes = getDraftHumanThemes();
  const htText = humanThemes.length ? ` × ${humanThemes.join('/')}` : '';
  $('#draftStMeta').textContent = useSearch
    ? `正在联网搜今日最配「${category} · ${draftTone === 'warm' ? '暖心版' : '原味'}${htText}」的真实热点…`
    : `正在按「${category} · ${draftTone === 'warm' ? '暖心版' : '原味'}${htText}」文风脑暴适配选题…`;
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai/style-topics', {
        mode: 'draft', useSearch, seed, humanThemes, category, tone: draftTone, slugs, model: state.aiModel,
      });
      await refreshAiUsage();
      styleTopicState.draft = { topics: r.topics || [], selected: null, sources: r.sources || [] };
      renderStyleSources('#draftStSrcBox', '#draftStSrcList', r.sources || []);
      renderStyleTopicCards('draft', '#draftStList', t => {
        const lines = [`选题：${t.title}`];
        if (t.material) lines.push(`核心素材：${t.material}`);
        if (t.angle) lines.push(`切入思路：${t.angle}`);
        if (humanThemes.length) lines.push(`人性主题：${humanThemes.join('、')}`);
        $('#draftInsp').value = lines.join('\n');
        toast('已填入「我的灵感」框，点「按这个灵感写文章」即可成文！', 'ok');
      });
      const left = state.ai?.models?.find(m => m.id === r.model)?.usage?.dayLeft;
      $('#draftStMeta').textContent = `已找到 ${r.topics.length} 个「${category}」适配选题（${useSearch ? '联网今日热点 · ' + r.today : 'AI 脑暴'}${left != null ? ' · 今日剩余 ' + left + ' 次' : ''}），点选一条自动填入灵感框`;
      toast(`已找到 ${r.topics.length} 个适配选题`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#draftStMeta').textContent = '找选题失败，可重试或切换模型';
      showLog('❌ 按分类文风找选题失败', esc(e.message), [e.message]);
    }
  });
}
$('#btnFrameStBrain').onclick = () => runFrameStyleTopics(false, $('#btnFrameStBrain'));
$('#btnFrameStSearch').onclick = () => runFrameStyleTopics(true, $('#btnFrameStSearch'));
$('#frameStSeed').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#btnFrameStBrain').click(); } };
$('#btnFrameStSendTopic').onclick = () => {
  const t = styleTopicState.frame.selected;
  if (!t) return toast('请先点选一条选题', 'err');
  $('#topicInsp').value = [t.title, t.material ? '素材：' + t.material : '', t.angle ? '切入：' + t.angle : ''].filter(Boolean).join('\n');
  studioShow('stTopic');
  toast('已送入 ① AI 选题，可继续拆关注人群或做五步跨层联想', 'ok');
};
$('#btnFrameStToggle').onclick = () => {
  const bd = $('#frameStyleTopicBody');
  const hide = bd.style.display !== 'none';
  bd.style.display = hide ? 'none' : 'grid';
  $('#btnFrameStToggle').textContent = hide ? '展开' : '收起';
};
$('#btnDraftStBrain').onclick = () => runDraftStyleTopics(false, $('#btnDraftStBrain'));
$('#btnDraftStSearch').onclick = () => runDraftStyleTopics(true, $('#btnDraftStSearch'));
$('#draftStSeed').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#btnDraftStBrain').click(); } };
$('#btnDraftStToggle').onclick = () => {
  const bd = $('#draftStyleTopicBody');
  const hide = bd.style.display !== 'none';
  bd.style.display = hide ? 'none' : 'grid';
  $('#btnDraftStToggle').textContent = hide ? '展开' : '收起';
};
updateFrameStyleBadge();

// ---------------- 一键增强可读性（去 AI 味 + 手机端短段呼吸排版 + 提画面 + 加金句） ----------------
let frBodyBackup = '';
let frPendingCover = '';
async function runEnhanceReadability(target) {
  const isFr = target === 'fr';
  const bodyEl = isFr ? $('#frBody') : $('#body');
  const titleEl = isFr ? $('#frMetaTitle') : $('#title');
  const btn = isFr ? $('#btnFrEnhance') : $('#btnEnhanceMain');
  const rawBody = bodyEl.value.trim();
  if (!rawBody) return toast('正文为空，请先写好或生成正文', 'err');
  if (!(await ensureAiReady())) return;
  const realMaterial = isFr ? ($('#frameRealMaterial')?.value.trim() || '') : '';
  await withBusy(btn, async () => {
    try {
      const r = await api('/api/ai/enhance', { title: titleEl?.value?.trim() || $('#title')?.value?.trim() || '', body: rawBody, realMaterial, model: state.aiModel });
      await refreshAiUsage();
      if (isFr) {
        frBodyBackup = rawBody;
        bodyEl.value = r.text;
        updateFrWordCount();
        updateFrTruncUI(r.truncated);
        if ($('#btnFrEnhanceUndo')) $('#btnFrEnhanceUndo').style.display = '';
        toast('已救活文风：短段呼吸排版 + 去大词 + 提画面与金句（可点「撤销精修」还原）', 'ok');
      } else {
        if (confirm('已生成增强可读性精修版，是否直接替换当前正文？（点「取消」将在弹窗中预览对比）')) {
          bodyEl.value = r.text;
          markDirty(); updatePreview();
          toast('已应用增强可读性精修版', 'ok');
        } else {
          $('#aiModalTitle').textContent = '✨ 增强可读性精修结果';
          $('#aiResultText').value = r.text;
          $('#aiModalMeta').textContent = `模型：${r.model} · 可直接修改后复制，或替换正文`;
          openModal('aiModal');
        }
      }
    } catch (e) {
      await refreshAiUsage();
      showLog('❌ 增强可读性失败', esc(e.message), [e.message]);
    }
  });
}
$('#btnEnhanceMain').onclick = () => runEnhanceReadability('main');
$('#btnFrEnhance').onclick = () => runEnhanceReadability('fr');
$('#btnFrEnhanceUndo').onclick = () => {
  if (!frBodyBackup) return;
  $('#frBody').value = frBodyBackup;
  frBodyBackup = '';
  $('#btnFrEnhanceUndo').style.display = 'none';
  updateFrWordCount(); updateFrTruncUI(false);
  toast('已恢复到精修前的原文', 'ok');
};

// ---------------- 跨端免费配图（零配置免Key云端 / 硅基流动国内高清 / 本机Flow 0积分 三引擎） ----------------
const FLOW_BRIDGE = 'http://127.0.0.1:4568';
const fpState = {
  target: 'main',
  engine: window.GH_STATE?.cfg?.imgEngine === 'flow' ? 'flow' : 'siliconflow',
  bridgeOk: false,
  flowOnline: false,
  items: [],
};
function ratioToDims(ratio, forSf = false) {
  const map = forSf
    ? { '16:9': [1024, 576], '4:3': [1024, 768], '3:2': [1152, 768], '1:1': [1024, 1024], '9:16': [576, 1024] }
    : { '16:9': [1280, 720], '4:3': [1024, 768], '3:2': [1152, 768], '1:1': [1024, 1024], '9:16': [720, 1280] };
  return map[ratio] || map['16:9'];
}
async function blobToDataUrl(blob) {
  let target = blob;
  if (!blob.type || !blob.type.startsWith('image/')) {
    const ab = await blob.arrayBuffer();
    const u = new Uint8Array(ab.slice(0, 12));
    let mime = 'image/png';
    if (u[0] === 0xFF && u[1] === 0xD8) mime = 'image/jpeg';
    else if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4E && u[3] === 0x47) mime = 'image/png';
    else if (u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45) mime = 'image/webp';
    else if (u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46) mime = 'image/gif';
    target = new Blob([ab], { type: mime });
  }
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('图片读取失败'));
    r.readAsDataURL(target);
  });
}
function syncFpEngineUI() {
  const eng = fpState.engine === 'flow' ? 'flow' : 'siliconflow';
  fpState.engine = eng;
  $('#fpEngineTags')?.querySelectorAll('[data-fpeng]').forEach(b => b.classList.toggle('on', b.dataset.fpeng === eng));
  if ($('#fpEngSfBar')) $('#fpEngSfBar').style.display = eng === 'siliconflow' ? 'grid' : 'none';
  if ($('#fpBridgeBar')) $('#fpBridgeBar').style.display = eng === 'flow' ? 'flex' : 'none';
  if (eng === 'siliconflow') {
    const hasKey = !!window.GH_STATE?.cfg?.sfKey;
    if ($('#fpSfModel') && window.GH_STATE?.cfg?.sfModel) $('#fpSfModel').value = window.GH_STATE.cfg.sfModel;
    if ($('#fpSfHint')) $('#fpSfHint').textContent = hasKey
      ? '✅ 已配置硅基流动 Key（国内直连免梯子，手机/电脑随时免费出图，无需开电脑）'
      : '⚠ 请先在上方粘贴免费硅基流动 API Key 点「保存 Key」（只填一次，手机/电脑永久免开电脑直出）';
    if ($('#fpEngSfBar')) $('#fpEngSfBar').className = 'fp-bar ' + (hasKey ? 'ok' : 'warn');
  }
  if (eng === 'flow') checkFlowBridge(false);
  renderFpList();
}
$('#fpEngineTags')?.querySelectorAll('[data-fpeng]').forEach(b => b.onclick = async () => {
  fpState.engine = b.dataset.fpeng;
  try { await api('/api/config', { imgEngine: fpState.engine }); } catch (_) {}
  syncFpEngineUI();
});
if ($('#fpSfModel')) $('#fpSfModel').onchange = async () => {
  try { await api('/api/config', { sfModel: $('#fpSfModel').value }); } catch (_) {}
};
if ($('#btnFpSfSave')) $('#btnFpSfSave').onclick = async () => {
  const k = $('#fpSfKeyQuick').value.trim();
  if (!k) return toast('请先粘贴硅基流动 API Key', 'err');
  await api('/api/config', { sfKey: k, sfModel: $('#fpSfModel').value, imgEngine: 'siliconflow' });
  $('#fpSfKeyQuick').value = '';
  syncFpEngineUI();
  toast('已保存硅基流动 Key（只存于当前浏览器）', 'ok');
};

async function checkFlowBridge(silent = false) {
  const bar = $('#fpBridgeBar'), st = $('#fpBridgeStatus');
  if (!bar || !st) return false;
  if (!silent) { bar.className = 'fp-bar'; st.textContent = '正在检测本机 Flow 0 积分生图桥…'; }
  try {
    const r = await fetch(`${FLOW_BRIDGE}/health`, { signal: AbortSignal.timeout(2000) });
    const j = await r.json();
    if (r.ok && j && j.ok) {
      fpState.bridgeOk = true;
      fpState.flowOnline = !!j.flowOnline;
      bar.className = 'fp-bar ok';
      st.textContent = `⚡ 本机 Flow 0 积分已就绪（Nano Banana 3 · 一分不扣）`;
      renderFpList();
      return true;
    }
  } catch (_) {}
  fpState.bridgeOk = false;
  fpState.flowOnline = false;
  bar.className = 'fp-bar warn';
  st.textContent = '⚠ 当前设备未连接 Flow 桥（电脑双击桌面「启动Flow免费生图.bat」即可连上；手机或未开电脑时，点左侧「🚀 硅基流动」直接云端出图）';
  renderFpList();
  return false;
}
function openFlowImgModal(target = 'main') {
  fpState.target = target;
  const body = target === 'fr' ? $('#frBody').value.trim() : $('#body').value.trim();
  if (!body) return toast('请先写好或生成正文，再策划配图', 'err');
  openModal('imgPlanModal');
  syncFpEngineUI();
}
$('#btnFlowImgMain').onclick = () => openFlowImgModal('main');
$('#btnFrFlowImg').onclick = () => openFlowImgModal('fr');
$('#btnFpCheck').onclick = () => withBusy($('#btnFpCheck'), () => checkFlowBridge(false));

function insertImageAtAnchor(mdText, anchor, mdImgLine, inlineIdx, inlineTotal) {
  const src = String(mdText || '').replace(/\r\n/g, '\n');
  const cleanAnchor = String(anchor || '').trim();
  if (cleanAnchor) {
    const pos = src.indexOf(cleanAnchor);
    if (pos >= 0) {
      const nl = src.indexOf('\n', pos + cleanAnchor.length);
      const cut = nl >= 0 ? nl : src.length;
      return { text: src.slice(0, cut) + '\n\n' + mdImgLine + src.slice(cut), matched: true };
    }
  }
  const paras = src.split(/\n{2,}/);
  if (paras.length >= 3) {
    const ratio = (inlineIdx + 1) / (inlineTotal + 1);
    const idx = Math.max(1, Math.min(paras.length - 1, Math.round(paras.length * ratio)));
    paras.splice(idx, 0, mdImgLine);
    return { text: paras.join('\n\n'), matched: false };
  }
  return { text: src + '\n\n' + mdImgLine, matched: false };
}

function fpEngineLabel() {
  return fpState.engine === 'flow' ? 'Flow 0积分' : '硅基流动';
}

function renderFpList() {
  const box = $('#fpList');
  const genAllBtn = $('#btnFpGenAll');
  const canGen = fpState.engine !== 'flow' || fpState.bridgeOk;
  if (genAllBtn) genAllBtn.style.display = fpState.items.length && canGen ? '' : 'none';
  if (!fpState.items.length) {
    box.innerHTML = '<div class="ai-note" style="text-align:center">点击上方「✨ AI 智能策划配图方案」，自动为这篇文章定制封面 + 正文情绪插图提示词</div>';
    return;
  }
  const engName = fpEngineLabel();
  box.innerHTML = fpState.items.map((it, i) => `
    <div class="fp-card" data-fpi="${i}">
      <div class="fp-card-hd">
        <b>#${i + 1}</b>
        <select data-fpk="role" style="width:auto;padding:4px 8px;font-size:12.5px">
          <option value="cover" ${it.role === 'cover' ? 'selected' : ''}>🖼 封面图</option>
          <option value="inline" ${it.role !== 'cover' ? 'selected' : ''}>📷 正文插图</option>
        </select>
        <select data-fpk="ratio" style="width:auto;padding:4px 8px;font-size:12.5px">
          ${['16:9', '4:3', '3:2', '1:1', '9:16'].map(r => `<option value="${r}" ${it.ratio === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
        ${it.role !== 'cover' ? `<input data-fpk="anchor" value="${esc(it.anchor || '')}" placeholder="插入锚点（摘自正文段落结尾的几个字，留空按位置自动插）" style="flex:1;min-width:180px;padding:4px 8px;font-size:12px">` : '<span class="hint">将作为文章首页卡片与顶部封面图</span>'}
        <div class="sp"></div>
        ${it.uploadedUrl ? `<span class="hot-badge ok">✓ 已上传</span>` : ''}
        <button type="button" class="danger" data-fpact="del" style="padding:2px 8px;font-size:12px">删除</button>
      </div>
      <div class="fp-card-grid">
        <div style="display:grid;gap:6px">
          <div><label>中文画面说明（用作图片 Alt 描述）</label><input data-fpk="scene" value="${esc(it.scene || '')}" placeholder="简洁描写画面内容"></div>
          <div><label>英文生图提示词（已含无文字防乱码约束，可直接修改）</label><textarea data-fpk="prompt" rows="3" style="font:12.5px/1.55 Consolas,sans-serif">${esc(it.prompt || '')}</textarea></div>
          <div class="row" style="flex-wrap:wrap;gap:6px">
            <button type="button" class="pri" data-fpact="gen" ${it.generating ? 'disabled' : ''}>${it.generating ? `<span class="spin"></span>${engName}生成中…` : (it.dataUrl ? `↺ ${engName}重绘` : `⚡ ${engName}生成`)}</button>
            <button type="button" data-fpact="copy">📋 复制提示词</button>
            ${it.dataUrl ? (it.role === 'cover'
              ? `<button type="button" class="pri" data-fpact="apply">${it.uploadedUrl ? '✓ 再设为封面' : '🖼 上传并设为封面'}</button>`
              : `<button type="button" class="pri" data-fpact="apply">${it.inserted ? '✓ 再次插入正文' : '📥 上传并插入正文'}</button>`) : ''}
          </div>
          ${it.err ? `<div class="hint" style="color:var(--err)">⚠ ${esc(it.err)}</div>` : ''}
        </div>
        <div class="fp-preview">
          ${it.dataUrl ? `<img src="${it.dataUrl}" alt="${esc(it.scene || '')}" title="点击新窗口查看大图" onclick="window.open(this.src)">` : `<div class="ph">${it.generating ? `正在调用「${engName}」<br>生成高清配图…<br>约 8~30 秒` : `尚未生成预览<br>点左侧「${engName}生成」`}</div>`}
        </div>
      </div>
    </div>`).join('');

  box.querySelectorAll('.fp-card').forEach(card => {
    const idx = Number(card.dataset.fpi);
    card.querySelectorAll('[data-fpk]').forEach(el => {
      const k = el.dataset.fpk;
      el.oninput = el.onchange = () => {
        fpState.items[idx][k] = el.value;
        if (k === 'role') renderFpList();
      };
    });
    card.querySelectorAll('[data-fpact]').forEach(btn => {
      btn.onclick = async () => {
        const act = btn.dataset.fpact;
        if (act === 'del') { fpState.items.splice(idx, 1); renderFpList(); return; }
        if (act === 'copy') {
          const p = fpState.items[idx].prompt || '';
          try { await navigator.clipboard.writeText(p); toast('已复制英文提示词', 'ok'); }
          catch (_) { toast('复制失败，请手动选中复制', 'err'); }
          return;
        }
        if (act === 'gen') await generateFlowImageAt(idx);
        if (act === 'apply') await applyFlowImageAt(idx, btn);
      };
    });
  });
}

function pickSfImageSize(model, ratio, allowedList) {
  const targetRatio = { '16:9': 16 / 9, '4:3': 4 / 3, '3:2': 1.5, '1:1': 1, '9:16': 9 / 16 }[ratio] || (16 / 9);
  if (Array.isArray(allowedList) && allowedList.length) {
    let best = allowedList[0], bestDiff = Infinity;
    for (const s of allowedList) {
      const m = String(s).match(/^(\d+)x(\d+)$/i);
      if (!m) continue;
      const diff = Math.abs((+m[1] / +m[2]) - targetRatio);
      if (diff < bestDiff) { bestDiff = diff; best = `${m[1]}x${m[2]}`; }
    }
    return best;
  }
  if (/kolors/i.test(model)) {
    return ratio === '9:16' ? '720x1280' : '1024x1024';
  }
  const [w, h] = ratioToDims(ratio, true);
  return `${w}x${h}`;
}
async function fitImageToRatio(dataUrl, ratio) {
  const map = { '16:9': 16 / 9, '4:3': 4 / 3, '3:2': 1.5, '1:1': 1, '9:16': 9 / 16 };
  const target = map[ratio];
  if (!target || !String(dataUrl || '').startsWith('data:image/')) return dataUrl;
  try {
    const img = await new Promise((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = dataUrl;
    });
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) return dataUrl;
    const cur = w / h;
    // 若当前比例已基本匹配目标比例且分辨率不超宽，则直接返回
    if (Math.abs(cur - target) < 0.08 && w <= 1280) return dataUrl;
    let sx = 0, sy = 0, sw = w, sh = h;
    if (cur > target) { sw = Math.round(h * target); sx = Math.round((w - sw) / 2); }
    else { sh = Math.round(w / target); sy = Math.round((h - sh) / 2); }
    const outW = Math.min(sw, 1024);
    const outH = Math.max(1, Math.round(outW / target));
    const c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
    return c.toDataURL('image/jpeg', 0.9);
  } catch (_) {
    return dataUrl;
  }
}

async function generateViaSiliconFlow(prompt, ratio) {
  const key = window.GH_STATE?.cfg?.sfKey || $('#fpSfKeyQuick')?.value.trim() || '';
  if (!key) throw new Error('请先在上方粘贴免费硅基流动 API Key 并点「保存 Key」');
  const model = $('#fpSfModel')?.value || window.GH_STATE?.cfg?.sfModel || 'Kwai-Kolors/Kolors';
  const reqSf = async (imageSize) => {
    const r = await fetch('https://api.siliconflow.cn/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, prompt, image_size: imageSize, batch_size: 1 }),
    });
    const j = await r.json().catch(() => ({}));
    return { r, j };
  };
  let size = pickSfImageSize(model, ratio);
  let { r, j } = await reqSf(size);
  if (!r.ok) {
    const errMsg = j?.message || j?.error?.message || '';
    const m = errMsg.match(/Supported image_size values?:\s*([0-9x,\s]+)/i);
    if (m) {
      const allowed = m[1].match(/\d+x\d+/gi) || [];
      if (allowed.length) {
        size = pickSfImageSize(model, ratio, allowed);
        ({ r, j } = await reqSf(size));
      }
    }
  }
  if (!r.ok) throw new Error(j?.message || j?.error?.message || `硅基流动返回 HTTP ${r.status}`);
  const imgUrl = j?.images?.[0]?.url || j?.data?.[0]?.url;
  if (!imgUrl) throw new Error('硅基流动未返回图片地址');
  try {
    const ir = await fetch(imgUrl);
    if (ir.ok) {
      const blob = await ir.blob();
      const rawUrl = await blobToDataUrl(blob);
      const fitted = await fitImageToRatio(rawUrl, ratio);
      return { dataUrl: fitted, fileName: `sf-${Date.now().toString(36)}.jpg`, remoteUrl: imgUrl };
    }
  } catch (_) {}
  return { dataUrl: imgUrl, fileName: `sf-${Date.now().toString(36)}.png`, remoteUrl: imgUrl, isExternalOnly: true };
}

async function generateFlowImageAt(idx) {
  const it = fpState.items[idx];
  if (!it) return;
  if (!it.prompt.trim()) return toast('提示词为空', 'err');
  const eng = fpState.engine === 'flow' ? 'flow' : 'siliconflow';
  if (eng === 'flow' && !fpState.bridgeOk) {
    const ok = await checkFlowBridge(true);
    if (!ok) return toast('当前设备未连上 Flow 桥，请切到「🚀 硅基流动」直接云端出图，或双击桌面「启动Flow免费生图.bat」', 'err');
  }
  it.generating = true; it.err = '';
  renderFpList();
  try {
    let res;
    if (eng === 'siliconflow') {
      res = await generateViaSiliconFlow(it.prompt.trim(), it.ratio || '16:9');
    } else {
      const r = await fetch(`${FLOW_BRIDGE}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: it.prompt.trim(), aspect_ratio: it.ratio || '16:9', project: 'StarlightBlog' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok || !j.dataUrl) throw new Error(j.error || `HTTP ${r.status}`);
      res = { dataUrl: j.dataUrl, fileName: j.fileName || `flow-${idx + 1}.jpg` };
    }
    it.dataUrl = res.dataUrl;
    it.fileName = res.fileName;
    it.isExternalOnly = !!res.isExternalOnly;
    it.uploadedUrl = '';
    it.inserted = false;
    toast(`第 #${idx + 1} 张已生成完成！点「上传并设为封面 / 插入正文」即可存入博客`, 'ok');
  } catch (e) {
    it.err = e.message || '生图失败';
    toast(`第 #${idx + 1} 张生图失败：${it.err}`, 'err');
  } finally {
    it.generating = false;
    renderFpList();
  }
}

async function applyFlowImageAt(idx, btn) {
  const it = fpState.items[idx];
  if (!it || !it.dataUrl) return;
  await withBusy(btn, async () => {
    try {
      if (!it.uploadedUrl) {
        if (it.isExternalOnly || !String(it.dataUrl).startsWith('data:')) {
          throw new Error('当前图片链接不支持浏览器直接转存，请先点击右侧预览图另存为，再直接粘贴或上传进文章（硅基流动原链 1 小时后过期，不建议直接外链）');
        }
        const safeName = (it.role === 'cover' ? 'cover-' : 'img-') + (it.fileName || 'flow.jpg');
        const up = await api('/api/upload', { name: safeName, data: it.dataUrl });
        it.uploadedUrl = up.url;
      }
      if (it.role === 'cover') {
        if (fpState.target === 'fr') {
          frPendingCover = it.uploadedUrl;
          toast('封面图已上传 GitHub！点「新建文章并填入」或「填入当前文章」时会自动填好封面', 'ok');
        } else {
          $('#cover').value = it.uploadedUrl;
          updateCoverPrev(); markDirty();
          toast('封面图已上传 GitHub 并自动填入封面框！', 'ok');
        }
      } else {
        const alt = (it.scene || '文章配图').replace(/[\[\]]/g, '');
        const mdLine = `![${alt}](${it.uploadedUrl})`;
        const inlineList = fpState.items.filter(x => x.role !== 'cover');
        const inlineIdx = Math.max(0, inlineList.indexOf(it));
        const bodyEl = fpState.target === 'fr' ? $('#frBody') : $('#body');
        const res = insertImageAtAnchor(bodyEl.value, it.anchor, mdLine, inlineIdx, inlineList.length);
        bodyEl.value = res.text;
        if (fpState.target === 'fr') updateFrWordCount();
        else { markDirty(); updatePreview(); }
        it.inserted = true;
        toast(res.matched ? '插图已上传 GitHub 并精确插入到对应段落下方！' : '插图已上传 GitHub 并按阅读节奏自动插入正文！', 'ok');
      }
      renderFpList();
    } catch (e) {
      showLog('❌ 上传或插入图片失败', esc(e.message), [e.log || e.message]);
    }
  });
}

$('#btnFpPlan').onclick = async () => {
  const isFr = fpState.target === 'fr';
  const body = isFr ? $('#frBody').value.trim() : $('#body').value.trim();
  const title = isFr ? ($('#frMetaTitle').value.trim() || $('#title').value.trim()) : $('#title').value.trim();
  if (!body) return toast('正文为空，无法策划配图', 'err');
  if (!(await ensureAiReady())) return;
  const count = Number($('#fpCount').value) || 3;
  const style = $('#fpStyle')?.value || 'raw_photo';
  $('#fpMeta').textContent = `正在按「${$('#fpStyle')?.selectedOptions?.[0]?.textContent?.split('（')[0] || '去 AI 味风格'}」策划 ${count} 张配图方案…`;
  await withBusy($('#btnFpPlan'), async () => {
    try {
      const r = await api('/api/ai/plan-images', { title, body, count, style, model: state.aiModel });
      await refreshAiUsage();
      fpState.items = (r.items || []).map(x => ({ ...x, dataUrl: '', uploadedUrl: '', inserted: false, generating: false, err: '' }));
      renderFpList();
      $('#fpMeta').textContent = `已策划 ${fpState.items.length} 张配图方案（${r.model}），可微调提示词后点「生成」或「复制提示词」`;
      toast(`已策划 ${fpState.items.length} 张配图方案`, 'ok');
    } catch (e) {
      await refreshAiUsage();
      $('#fpMeta').textContent = '配图方案策划失败，可重试';
      showLog('❌ 策划配图方案失败', esc(e.message), [e.message]);
    }
  });
};
$('#btnFpAddOne').onclick = () => {
  fpState.items.push({
    id: 'img' + (fpState.items.length + 1),
    role: fpState.items.length === 0 ? 'cover' : 'inline',
    ratio: '16:9',
    anchor: '',
    scene: fpState.items.length === 0 ? '文章封面主视觉' : '正文情绪插图',
    prompt: 'Candid raw snapshot taken on iPhone 15 Pro, unedited documentary realism of an authentic modern Chinese everyday scene, natural flat ambient light, slight lived-in clutter, muted true-to-life colors, no faces close-up, no text, no words, no letters, no numbers, no watermark, no logo',
    dataUrl: '', uploadedUrl: '', inserted: false, generating: false, err: '',
  });
  renderFpList();
};
$('#btnFpGenAll').onclick = async () => {
  if (!fpState.items.length) return;
  await withBusy($('#btnFpGenAll'), async () => {
    for (let i = 0; i < fpState.items.length; i++) {
      if (!fpState.items[i].dataUrl) await generateFlowImageAt(i);
    }
  });
};

// ---------------- 🎙 免费文章语音生成（Gemini 免费 TTS + 微软 Edge 永久免费 + 本地上传 MP3） ----------------
const ttsState = {
  engine: ['gemini', 'edge', 'local'].includes(window.GH_STATE?.cfg?.ttsEngine) ? window.GH_STATE.cfg.ttsEngine : 'gemini',
  edgeBridgeOk: false,
  running: false,
  abortCtrl: null,
  blob: null,
  blobUrl: '',
  mime: 'audio/mpeg',
  voiceLabel: '',
  isSample: false,
};

function initTtsSelects() {
  const C = window.BP_CORE;
  const gm = $('#ttsGeminiModel'), gv = $('#ttsGeminiVoice'), ev = $('#ttsEdgeVoice');
  if (gm && !gm.options.length) {
    gm.innerHTML = C.TTS_FREE_MODELS.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    gm.value = window.GH_STATE?.cfg?.ttsGeminiModel || C.TTS_FREE_MODELS[0].id;
  }
  if (gv && !gv.options.length) {
    gv.innerHTML = C.GEMINI_TTS_VOICES.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
    gv.value = window.GH_STATE?.cfg?.ttsGeminiVoice || C.GEMINI_TTS_VOICES[0].id;
  }
  if (ev && !ev.options.length) {
    ev.innerHTML = C.EDGE_TTS_VOICES.map(v => `<option value="${esc(v.id)}">${esc(v.label)}</option>`).join('');
    ev.value = window.GH_STATE?.cfg?.ttsEdgeVoice || C.EDGE_TTS_VOICES[0].id;
  }
  if ($('#ttsEdgeRate') && window.GH_STATE?.cfg?.ttsEdgeRate) $('#ttsEdgeRate').value = window.GH_STATE.cfg.ttsEdgeRate;
  if ($('#ttsEdgeProxyUrl')) $('#ttsEdgeProxyUrl').value = window.GH_STATE?.cfg?.ttsEdgeProxyUrl || '';
}

function updateTtsTextStats() {
  const txt = ($('#ttsScript')?.value || '').trim();
  const len = txt.replace(/\s+/g, '').length;
  const mins = Math.max(0.1, len / 250);
  const chunks = window.BP_CORE.splitSpeechChunks(txt, 650).length;
  const durStr = mins < 1 ? `约 ${Math.max(3, Math.round(mins * 60))} 秒` : `约 ${mins.toFixed(1)} 分钟`;
  if ($('#ttsTextStats')) {
    $('#ttsTextStats').textContent = len
      ? `共 ${len} 字 · ${durStr}${ttsState.engine === 'gemini' ? ` · Gemini 自动分 ${chunks} 段合成` : ' · Edge 一次直出 MP3'}`
      : '朗读文本为空';
  }
}

function refreshTtsScriptFromEditor() {
  const txt = window.BP_CORE.cleanTextForSpeech($('#title').value.trim(), $('#body').value, $('#ttsIncludeTitle')?.checked !== false);
  if ($('#ttsScript')) $('#ttsScript').value = txt;
  updateTtsTextStats();
}

function updateTtsGeminiBar() {
  const bar = $('#ttsGeminiBar'), st = $('#ttsGeminiStatus');
  if (!bar || !st) return;
  const hasKey = !!window.GH_STATE?.cfg?.aiKey;
  const modelId = $('#ttsGeminiModel')?.value || 'gemini-3.8-flash-tts';
  const u = window.BP_CORE.ttsUsage(modelId);
  if (!hasKey) {
    bar.className = 'fp-bar warn';
    st.textContent = '⚠ 尚未填写 Gemini API Key，请先点右上角「⚙ 设置」填入免费 Key（或切到右侧「⚡ 微软 Edge」免 Key 使用）';
  } else if (u && u.dayBlocked) {
    bar.className = 'fp-bar warn';
    st.textContent = `🛑 本机保护计数已满（${u.todayUsed}/${u.rpd} 次），防扣费拦截中 · 可换另一个 TTS 模型、切「微软 Edge」或点右侧重置`;
  } else {
    bar.className = 'fp-bar ok';
    st.textContent = `✅ Gemini 免费 TTS 已就绪 · 本机保护余量 ${u ? `${u.dayLeft}/${u.rpd}` : '充足'} 次（自动压缩为 64kbps 小体积 MP3）`;
  }
}

async function checkEdgeTtsBridge(silent = false) {
  const bar = $('#ttsEdgeBar'), st = $('#ttsEdgeStatus');
  if (!bar || !st) return false;
  const proxyUrl = ($('#ttsEdgeProxyUrl')?.value || window.GH_STATE?.cfg?.ttsEdgeProxyUrl || '').trim();
  if (proxyUrl) {
    ttsState.edgeBridgeOk = true;
    bar.className = 'fp-bar ok';
    st.textContent = `☁ 已配置自定义 Edge-TTS 云端代理（手机/电脑通用）：${proxyUrl}`;
    return true;
  }
  if (!silent) { bar.className = 'fp-bar'; st.textContent = '正在检测本机免费服务桥（127.0.0.1:4568）…'; }
  try {
    const r = await fetch(`${FLOW_BRIDGE}/health`, { signal: AbortSignal.timeout(2000) });
    const j = await r.json();
    if (r.ok && j && j.ok && j.edgeTts) {
      ttsState.edgeBridgeOk = true;
      bar.className = 'fp-bar ok';
      st.textContent = '⚡ 本机微软 Edge 神经语音已就绪（永久免费 · 无限次 · 零 Key）';
      return true;
    }
    if (r.ok && j && j.ok && !j.edgeTts) {
      ttsState.edgeBridgeOk = false;
      bar.className = 'fp-bar warn';
      st.textContent = '⚠ 本机桥已启动，但尚未检测到 edge-tts（请重启最新「启动Flow免费生图.bat」或运行 pip install edge-tts）';
      return false;
    }
  } catch (_) {}
  ttsState.edgeBridgeOk = false;
  bar.className = 'fp-bar warn';
  st.textContent = '⚠ 未检测到本机服务桥（电脑双击「启动Flow免费生图.bat」即可用微软 Edge 永久免费语音；手机或不开电脑时请选左侧「🌟 谷歌 Gemini 免费 TTS」）';
  return false;
}

function syncTtsEngineUI() {
  const eng = ttsState.engine;
  $('#ttsEngineTags')?.querySelectorAll('[data-ttseng]').forEach(b => b.classList.toggle('on', b.dataset.ttseng === eng));
  if ($('#ttsGeminiPanel')) $('#ttsGeminiPanel').style.display = eng === 'gemini' ? 'grid' : 'none';
  if ($('#ttsEdgePanel')) $('#ttsEdgePanel').style.display = eng === 'edge' ? 'grid' : 'none';
  if ($('#ttsLocalPanel')) $('#ttsLocalPanel').style.display = eng === 'local' ? 'grid' : 'none';
  if ($('#ttsScriptWrap')) $('#ttsScriptWrap').style.display = eng === 'local' ? 'none' : 'grid';
  if (eng === 'gemini') updateTtsGeminiBar();
  if (eng === 'edge') checkEdgeTtsBridge(false);
  updateTtsTextStats();
}

function openTtsModal() {
  initTtsSelects();
  refreshTtsScriptFromEditor();
  openModal('ttsModal');
  syncTtsEngineUI();
}
function closeTtsModal() {
  if (ttsState.running && ttsState.abortCtrl) {
    if (!confirm('语音正在生成中，确定取消并关闭吗？')) return;
    ttsState.abortCtrl.abort();
  }
  const aud = $('#ttsPreviewAudio');
  if (aud) aud.pause();
  closeModal('ttsModal');
}

// 解码 Gemini 返回的 audio/wav 或 audio/L16;codec=pcm;rate=24000 为单声道 Int16 PCM
function decodeGeminiAudioToPcm(b64, mimeType) {
  const bin = atob(String(b64 || '').replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const isWav = bytes.length >= 44 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45;
  if (isWav) {
    let sampleRate = 24000, channels = 1, bits = 16, dataOff = 44, dataLen = bytes.length - 44;
    let off = 12;
    while (off + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      const sz = view.getUint32(off + 4, true);
      if (id === 'fmt ' && off + 24 <= bytes.length) {
        channels = view.getUint16(off + 10, true) || 1;
        sampleRate = view.getUint32(off + 12, true) || 24000;
        bits = view.getUint16(off + 22, true) || 16;
      } else if (id === 'data') {
        dataOff = off + 8;
        dataLen = Math.min(sz, bytes.length - dataOff);
        break;
      }
      off += 8 + sz + (sz & 1);
    }
    const sampleCount = Math.floor(dataLen / (bits / 8) / channels);
    const pcm = new Int16Array(sampleCount);
    if (bits === 16) {
      for (let i = 0; i < sampleCount; i++) {
        pcm[i] = view.getInt16(dataOff + i * 2 * channels, true);
      }
    }
    return { pcm, sampleRate };
  }
  // 原始 L16 PCM（如 gemini-2.5-flash-preview-tts）
  const rm = String(mimeType || '').match(/rate=(\d+)/i);
  const sampleRate = rm ? Number(rm[1]) : 24000;
  const sampleCount = Math.floor(bytes.length / 2);
  const pcm = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) pcm[i] = view.getInt16(i * 2, true);
  return { pcm, sampleRate };
}

function concatPcmChunks(chunks, sampleRate, gapSec = 0.35) {
  const gapLen = Math.round(sampleRate * gapSec);
  let total = 0;
  chunks.forEach((c, i) => { total += c.length + (i < chunks.length - 1 ? gapLen : 0); });
  const out = new Int16Array(total);
  let pos = 0;
  chunks.forEach((c, i) => {
    out.set(c, pos);
    pos += c.length;
    if (i < chunks.length - 1) pos += gapLen;
  });
  return out;
}

async function encodePcmToMp3Blob(pcm, sampleRate = 24000, kbps = 64, onProgress) {
  if (typeof window.lamejs === 'undefined' || !window.lamejs.Mp3Encoder) {
    throw new Error('MP3 编码器未加载，请刷新页面后重试');
  }
  const encoder = new window.lamejs.Mp3Encoder(1, sampleRate, kbps);
  const blockSize = 1152 * 16;
  const mp3Parts = [];
  for (let i = 0; i < pcm.length; i += blockSize) {
    const slice = pcm.subarray(i, Math.min(i + blockSize, pcm.length));
    const buf = encoder.encodeBuffer(slice);
    if (buf.length > 0) mp3Parts.push(new Uint8Array(buf));
    if (i % (blockSize * 8) === 0) {
      if (onProgress) onProgress(Math.min(99, Math.round((i / pcm.length) * 100)));
      await new Promise(r => setTimeout(r, 0));
    }
  }
  const end = encoder.flush();
  if (end.length > 0) mp3Parts.push(new Uint8Array(end));
  if (onProgress) onProgress(100);
  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

function showTtsResult(blob, voiceLabel, isSample) {
  if (ttsState.blobUrl) { try { URL.revokeObjectURL(ttsState.blobUrl); } catch (_) {} }
  ttsState.blob = blob;
  ttsState.mime = blob.type || 'audio/mpeg';
  ttsState.blobUrl = URL.createObjectURL(blob);
  ttsState.voiceLabel = voiceLabel;
  ttsState.isSample = !!isSample;
  const aud = $('#ttsPreviewAudio');
  aud.src = ttsState.blobUrl;
  const mb = (blob.size / (1024 * 1024)).toFixed(2);
  $('#ttsResultInfo').textContent = `${isSample ? '试听片段 · ' : ''}${mb} MB · ${voiceLabel}`;
  $('#btnTtsUpload').textContent = isSample ? '☁ 上传此试听片段到本文' : '☁ 上传 MP3 并绑定到本文';
  $('#ttsResultBox').style.display = 'grid';
  aud.onloadedmetadata = () => {
    if (Number.isFinite(aud.duration) && aud.duration > 0) {
      const m = Math.floor(aud.duration / 60), s = Math.round(aud.duration % 60);
      $('#ttsResultInfo').textContent = `${isSample ? '试听片段 · ' : ''}${mb} MB · ${m}分${pad(s)}秒 · ${voiceLabel}`;
    }
  };
}

function setTtsRunning(running, pct = 0, msg = '') {
  ttsState.running = running;
  $('#btnTtsSample').disabled = running;
  $('#btnTtsGenFull').disabled = running;
  $('#btnTtsCancel').style.display = running ? '' : 'none';
  $('#ttsProgWrap').style.display = running || pct > 0 ? 'block' : 'none';
  $('#ttsProgBar').style.width = Math.max(0, Math.min(100, pct)) + '%';
  if (msg) $('#ttsStatus').textContent = msg;
}

async function runTtsGenerate(isSample) {
  const fullText = ($('#ttsScript')?.value || '').trim();
  if (!fullText) return toast('朗读正文为空，请先写文章内容', 'err');
  const text = isSample ? fullText.slice(0, 120) : fullText;
  const eng = ttsState.engine;
  ttsState.abortCtrl = new AbortController();
  const signal = ttsState.abortCtrl.signal;

  try {
    if (eng === 'gemini') {
      const modelId = $('#ttsGeminiModel').value || 'gemini-3.8-flash-tts';
      const voiceId = $('#ttsGeminiVoice').value || 'Vindemiatrix';
      const voiceMeta = window.BP_CORE.GEMINI_TTS_VOICES.find(x => x.id === voiceId);
      const shortName = voiceMeta ? voiceMeta.label.split('·')[0].trim() : voiceId;
      const chunks = isSample ? [text] : window.BP_CORE.splitSpeechChunks(text, 650);
      const pcmList = [];
      let sr = 24000;
      for (let i = 0; i < chunks.length; i++) {
        if (signal.aborted) throw new Error('已取消语音生成');
        const basePct = Math.round((i / chunks.length) * 80);
        setTtsRunning(true, Math.max(5, basePct), `正在用 Gemini 合成第 ${i + 1} / ${chunks.length} 段（${shortName}）…`);
        const res = await window.BP_CORE.callGeminiTTS(chunks[i], { model: modelId, voice: voiceId, signal });
        const dec = decodeGeminiAudioToPcm(res.b64, res.mimeType);
        sr = dec.sampleRate || 24000;
        pcmList.push(dec.pcm);
        updateTtsGeminiBar();
      }
      setTtsRunning(true, 85, '全部段落合成完毕，正在压缩为 64kbps 小体积 MP3…');
      const merged = pcmList.length === 1 ? pcmList[0] : concatPcmChunks(pcmList, sr, 0.35);
      const mp3Blob = await encodePcmToMp3Blob(merged, sr, 64, p => {
        setTtsRunning(true, 85 + Math.round(p * 0.15), `正在压缩为 MP3（${p}%）…`);
      });
      showTtsResult(mp3Blob, `Gemini · ${shortName}`, isSample);
      setTtsRunning(false, 100, isSample ? '试听片段生成完成！点下方播放试听' : '🎉 全文 MP3 生成完成！试听满意后点「上传 MP3 并绑定到本文」');
      toast(isSample ? '试听片段已生成' : '全文 MP3 生成完成！', 'ok');
    } else if (eng === 'edge') {
      const voiceId = $('#ttsEdgeVoice').value || 'zh-CN-XiaoxiaoNeural';
      const rate = $('#ttsEdgeRate').value || '-5%';
      const voiceMeta = window.BP_CORE.EDGE_TTS_VOICES.find(x => x.id === voiceId);
      const shortName = voiceMeta ? voiceMeta.label.split('·')[0].trim() : voiceId;
      const proxyUrl = ($('#ttsEdgeProxyUrl')?.value || window.GH_STATE?.cfg?.ttsEdgeProxyUrl || '').trim();
      setTtsRunning(true, 25, `正在用微软 Edge 神经语音合成（${shortName}，永久免费）…`);
      let mp3Blob;
      if (proxyUrl) {
        const rateNum = Number(rate.replace('%', '')) || 0;
        const speed = Math.max(0.5, Math.min(2, 1 + rateNum / 100));
        const r = await fetch(proxyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'tts-1', input: text, voice: voiceId, response_format: 'mp3', speed }),
          signal,
        });
        if (!r.ok) {
          const errTxt = await r.text().catch(() => '');
          throw new Error(`云端 Edge-TTS 代理返回 HTTP ${r.status}：${errTxt.slice(0, 120)}`);
        }
        mp3Blob = await r.blob();
        if (!mp3Blob.type) mp3Blob = new Blob([await mp3Blob.arrayBuffer()], { type: 'audio/mpeg' });
      } else {
        const r = await fetch(`${FLOW_BRIDGE}/tts/edge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voice: voiceId, rate }),
          signal,
        }).catch(() => {
          throw new Error('连不上本机服务桥（127.0.0.1:4568）。请先在电脑双击「启动Flow免费生图.bat」；若在手机上请切到「🌟 谷歌 Gemini 免费 TTS」');
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok || !j.dataUrl) throw new Error(j.error || `本机 Edge 语音返回 HTTP ${r.status}`);
        const bin = atob(j.dataUrl.split(',')[1] || '');
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        mp3Blob = new Blob([u8], { type: 'audio/mpeg' });
      }
      showTtsResult(mp3Blob, `Edge · ${shortName}`, isSample);
      setTtsRunning(false, 100, isSample ? '试听片段生成完成！点下方播放试听' : '🎉 全文 MP3 生成完成！试听满意后点「上传 MP3 并绑定到本文」');
      toast(isSample ? 'Edge 试听片段已生成' : 'Edge 全文 MP3 生成完成！', 'ok');
    }
  } catch (e) {
    setTtsRunning(false, 0, '生成失败：' + (e.message || e));
    if (!/已取消/.test(e.message || '')) toast(e.message || '语音生成失败', 'err');
    updateTtsGeminiBar();
  } finally {
    ttsState.abortCtrl = null;
  }
}

function blobToBase64DataUrl(blob, fallbackMime = 'audio/mpeg') {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      let s = String(r.result || '');
      if (s.startsWith('data:;base64,')) s = `data:${fallbackMime};base64,` + s.slice('data:;base64,'.length);
      resolve(s);
    };
    r.onerror = () => reject(new Error('音频编码读取失败'));
    r.readAsDataURL(blob);
  });
}

$('#btnTtsOpen').onclick = openTtsModal;
$('#btnTtsToolbar').onclick = openTtsModal;
$('#btnAudioClear').onclick = () => {
  if (!confirm('确定解除当前文章的语音绑定吗？（发布后前台将回退为浏览器默认朗读）')) return;
  $('#audio').value = '';
  $('#audioVoice').value = '';
  updateAudioPrev();
  markDirty();
  toast('已解除语音绑定，记得点「🚀 发布到网站」保存修改', 'ok');
};
$('#ttsEngineTags')?.querySelectorAll('[data-ttseng]').forEach(b => b.onclick = async () => {
  ttsState.engine = b.dataset.ttseng;
  try { await api('/api/config', { ttsEngine: ttsState.engine }); } catch (_) {}
  syncTtsEngineUI();
});
$('#ttsGeminiModel')?.addEventListener('change', async () => {
  try { await api('/api/config', { ttsGeminiModel: $('#ttsGeminiModel').value }); } catch (_) {}
  updateTtsGeminiBar();
});
$('#ttsGeminiVoice')?.addEventListener('change', async () => {
  try { await api('/api/config', { ttsGeminiVoice: $('#ttsGeminiVoice').value }); } catch (_) {}
});
$('#ttsEdgeVoice')?.addEventListener('change', async () => {
  try { await api('/api/config', { ttsEdgeVoice: $('#ttsEdgeVoice').value }); } catch (_) {}
});
$('#ttsEdgeRate')?.addEventListener('change', async () => {
  try { await api('/api/config', { ttsEdgeRate: $('#ttsEdgeRate').value }); } catch (_) {}
});
$('#btnTtsSaveProxy')?.addEventListener('click', async () => {
  await api('/api/config', { ttsEdgeProxyUrl: $('#ttsEdgeProxyUrl').value.trim() });
  checkEdgeTtsBridge(false);
  toast('已保存 Edge-TTS 代理地址', 'ok');
});
$('#btnTtsEdgeCheck')?.addEventListener('click', () => withBusy($('#btnTtsEdgeCheck'), () => checkEdgeTtsBridge(false)));
$('#btnTtsResetQuota')?.addEventListener('click', () => {
  const m = $('#ttsGeminiModel').value;
  if (!confirm(`确认重置「${m}」今日的本机语音保护计数吗？（请先确认 Google AI Studio 免费额度仍有余量）`)) return;
  window.BP_CORE.resetTtsUsage(m);
  updateTtsGeminiBar();
  toast('已重置今日 TTS 本机保护计数', 'ok');
});
$('#ttsIncludeTitle')?.addEventListener('change', refreshTtsScriptFromEditor);
$('#btnTtsRefreshText')?.addEventListener('click', () => { refreshTtsScriptFromEditor(); toast('已从当前正文重新提取纯文本', 'ok'); });
$('#ttsScript')?.addEventListener('input', updateTtsTextStats);
$('#btnTtsSample')?.addEventListener('click', () => runTtsGenerate(true));
$('#btnTtsGenFull')?.addEventListener('click', () => runTtsGenerate(false));
$('#btnTtsCancel')?.addEventListener('click', () => { if (ttsState.abortCtrl) ttsState.abortCtrl.abort(); });
$('#btnTtsPickLocal')?.addEventListener('click', () => $('#ttsFilePick').click());
$('#ttsFilePick')?.addEventListener('change', e => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > 24 * 1024 * 1024) return toast('音频文件超过 24MB，请先压缩为 MP3 再上传', 'err');
  showTtsResult(f, `本地音频 · ${f.name.replace(/\.[^.]+$/, '').slice(0, 18)}`, false);
  toast('已载入本地音频，可试听后上传绑定', 'ok');
});
$('#btnTtsDownload')?.addEventListener('click', () => {
  if (!ttsState.blobUrl) return;
  const a = document.createElement('a');
  a.href = ttsState.blobUrl;
  a.download = ($('#slug').value.trim() || 'article-audio') + '.mp3';
  a.click();
});
$('#btnTtsUpload')?.addEventListener('click', async () => {
  if (!ttsState.blob) return toast('请先生成或选择语音文件', 'err');
  if (ttsState.isSample && !confirm('当前选中的只是「前 120 字试听片段」，确定要把它上传绑定到本文吗？')) return;
  await withBusy($('#btnTtsUpload'), async () => {
    try {
      let slug = $('#slug').value.trim();
      if (!slug) {
        if ($('#title').value.trim()) {
          slug = await genSlug(true);
        }
        if (!slug) {
          slug = 'post-' + nowLocal().replace(/[-:T]/g, '').slice(0, 12);
          $('#slug').value = slug;
        }
      }
      const dataUrl = await blobToBase64DataUrl(ttsState.blob, ttsState.mime || 'audio/mpeg');
      const r = await api('/api/upload-audio', { slug, data: dataUrl });
      $('#audio').value = r.url;
      $('#audioVoice').value = ttsState.voiceLabel || '';
      updateAudioPrev();
      markDirty();
      toast('✅ 语音已上传到 GitHub 并绑定本文！点「🚀 发布到网站」即可生效', 'ok');
      closeTtsModal();
    } catch (e) {
      showLog('❌ 上传文章语音失败', esc(e.message) + failTip(e), [e.log || e.message]);
    }
  });
});

