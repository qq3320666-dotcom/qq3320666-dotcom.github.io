const $ = s => document.querySelector(s);
const state = { info: null, current: null /* {slug, extra} 或 null=新文章 */, tags: [], cats: [], dirty: false, coverMode: false, view: localStorage.getItem('bp_view') || 'split' };

// ---------------- 通用 ----------------
async function api(path, data) {
  if (!window.GH_STATE.cfg.token && path !== '/api/config') {
    const e = new Error('请先点右上角「⚙ 设置」，填一次 GitHub 个人令牌（只保存在本浏览器）');
    e.needToken = true; throw e;
  }
  const method = data === undefined ? 'GET' : 'POST';
  try { return await window.GH_API(`${method} ${path}`, data); }
  catch (e) {
    if (e.needToken) throw e;
    const err = new Error(e.message || '请求失败');
    err.log = e.log || e.message;
    throw err;
  }
}
let toastT;
function toast(msg, type = '') { const t = $('#toast'); t.textContent = msg; t.className = 'show ' + type; clearTimeout(toastT); toastT = setTimeout(() => t.className = '', 2800); }
function openModal(id) { $('#' + id).classList.add('show'); }
function closeModal(id) { $('#' + id).classList.remove('show'); }
function showLog(title, msg, logs) { $('#logTitle').textContent = title; $('#logMsg').innerHTML = msg; $('#logPre').textContent = (logs || []).join('\n\n'); $('#logPre').style.display = logs && logs.length ? '' : 'none'; openModal('logModal'); }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
function nowLocal() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; }
function toHexoDate(v) { if (!v) v = nowLocal(); v = v.replace('T', ' '); if (v.length === 16) v += ':00'; return v; }
function fromHexoDate(v) { v = String(v || '').trim(); if (!v) return nowLocal(); const m = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/); return m ? `${m[1]}T${m[2].length === 5 ? m[2] + ':00' : m[2]}` : (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T00:00:00' : nowLocal()); }
async function withBusy(btn, fn) { const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + btn.textContent.replace(/^\S+\s/, ''); try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; } }

// ---------------- Markdown 预览（轻量渲染） ----------------
function siteUrl(u) {
  if (!u) return u;
  if (/^https?:\/\//i.test(u)) return u;
  const c = window.GH_STATE.cfg;
  if (/^\/(img|audio)\//.test(u)) return `https://raw.githubusercontent.com/${c.owner}/${c.repo}/${c.branch}/source${u}`;
  return c.siteUrl.replace(/\/$/, '') + u;
}
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, a, u) => `<img alt="${a}" src="${siteUrl(u.replace(/&amp;/g, '&'))}">`)
       .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<a href="$2" target="_blank">$1</a>')
       .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>')
       .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
       .replace(/~~([^~]+)~~/g, '<del>$1</del>')
       .replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank">$2</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}
function renderMd(src) {
  const lines = src.replace(/\r\n/g, '\n').split('\n'); const out = []; let i = 0;
  while (i < lines.length) {
    let l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`); continue; }
    if (/^\s*$/.test(l)) { i++; continue; }
    if (/^<!--\s*more\s*-->/.test(l)) { out.push('<p style="text-align:center;color:#aaa;border-top:1px dashed #ccc;font-size:12px">— 首页摘要截断位置 —</p>'); i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$/.test(l.trim())) { out.push('<hr>'); i++; continue; }
    if (/^>/.test(l)) { const buf = []; while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${renderMd(buf.join('\n'))}</blockquote>`); continue; }
    if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*+]|\d+\.)\s+/, ''));
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(t => `<li>${inline(t)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`); continue;
    }
    const isTableRow = r => /\|/.test(r) && /^\s*\|?[^|\n].*\|?\s*$/.test(r);
    const isSepRow = r => /\|/.test(r) && /-/.test(r) && /^\s*\|?[\s:|-]+\|?\s*$/.test(r);
    if (isTableRow(l) && i + 1 < lines.length && isSepRow(lines[i + 1])) {
      const row = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => inline(c.trim().replace(/\\\|/g, '|')));
      const head = row(l); i += 2; const rows = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(row(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); continue;
    }
    const buf = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s+)/.test(lines[i])) buf.push(lines[i++]);
    if (!buf.length) buf.push(lines[i++]);
    out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
  }
  return out.join('\n');
}
let prevT;
function updatePreview() { wbUpdateWordCount(); clearTimeout(prevT); prevT = setTimeout(() => { $('#preview').innerHTML = (state.tags.length || state.cats.length ? '' : '') + `<h1>${esc($('#title').value || '（无标题）')}</h1>` + renderMd($('#body').value); }, 120); }

// ---------------- 标签/分类 chips ----------------
function setupChips(boxId, key) {
  const box = $('#' + boxId), input = box.querySelector('input');
  const add = v => { v = v.trim().replace(/[,，]$/, '').trim(); if (v && !state[key].includes(v)) { state[key].push(v); render(); markDirty(); } input.value = ''; };
  function render() { box.querySelectorAll('.chip').forEach(c => c.remove()); state[key].forEach((t, idx) => { const c = document.createElement('span'); c.className = 'chip'; c.innerHTML = `${esc(t)}<b title="移除">×</b>`; c.querySelector('b').onclick = () => { state[key].splice(idx, 1); render(); markDirty(); }; box.insertBefore(c, input); }); }
  input.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ',' || e.key === '，') && !e.isComposing) { e.preventDefault(); add(input.value); } else if (e.key === 'Backspace' && !input.value && state[key].length) { state[key].pop(); render(); markDirty(); } });
  input.addEventListener('change', () => { if (input.value) add(input.value); });
  input.addEventListener('blur', () => { if (input.value) add(input.value); });
  box.addEventListener('click', () => input.focus());
  return render;
}
const renderTags = setupChips('tagChips', 'tags');
const renderCats = setupChips('catChips', 'cats');

// ---------------- 数据加载 ----------------
async function loadInfo() {
  state.info = await api('/api/info');
  state.ai = state.info.ai || { configured: false, model: 'gemini-3.5-flash-lite', models: [] };
  if (!state.aiModel) state.aiModel = state.ai.model;
  updateAiTag();
  const { status, categories, tags, repoReady, config } = state.info;
  $('#catList').innerHTML = categories.map(c => `<option value="${esc(c)}">`).join('');
  $('#tagList').innerHTML = tags.map(c => `<option value="${esc(c)}">`).join('');
  const b = $('#gitBadge');
  b.onclick = () => {
    if (!window.GH_STATE.cfg.token) return openSettings();
    showGitDetails();
  };
  if (!window.GH_STATE.cfg.token) { b.className = 'badge err'; b.textContent = '⚙ 请设置 GitHub 令牌'; b.title = '点击去设置'; }
  else { b.className = 'badge ok'; b.textContent = '☁ 浏览器直连 GitHub'; b.title = '点击查看详情'; }
  renderList();
  return repoReady;
}
function fmtGitChange(line) {
  const code = line.slice(0, 2), file = line.slice(3);
  const map = { '??': '新增文件', 'A ': '新增', 'M ': '已修改（待提交）', ' M': '已修改（待提交）', 'MM': '已修改', 'D ': '已删除（待提交）', ' D': '已删除（待提交）', 'R ': '重命名', 'A?': '新增' };
  return `${map[code] || code.trim() || '改动'}：${file}`;
}
function showGitDetails() {
  const st = state.info?.status || { changes: [], ahead: 0, commits: [] };
  const changes = st.changes || [], commits = st.commits || [];
  if (!state.info?.repoReady) return showLog('仓库未下载', '首次使用时会自动从 GitHub 下载博客仓库。', []);
  if (!changes.length && !st.ahead) return toast('已与 GitHub 同步，没有未推送的改动', 'ok');
  const lines = [];
  if (changes.length) { lines.push('── 工作区文件改动（尚未提交）──', ...changes.map(fmtGitChange)); }
  if (st.ahead) { lines.push('', `── 本地提交（${st.ahead} 个，尚未推送到 GitHub）──`, ...commits); }
  const summary = [
    changes.length ? `工作区改动 <b>${changes.length}</b> 项` : '',
    st.ahead ? `已提交未推送 <b>${st.ahead}</b> 个` : '',
  ].filter(Boolean).join('　·　');
  showLog('未推送改动详情', `${summary}<br><span class="hint">⚠️「⬇ 下载 GitHub 覆盖本地」会删掉本地多出的内容；要发到网站请点「⬆ 上传本地到 GitHub」。</span>`, [lines.join('\n')]);
}
function renderList() {
  const kw = $('#search').value.trim().toLowerCase();
  const posts = (state.info?.posts || []).filter(p => !kw || [p.title, p.slug, ...(p.categories || []), ...(p.tags || [])].join(' ').toLowerCase().includes(kw));
  $('#postCount').textContent = `共 ${state.info?.posts.length || 0} 篇文章` + (kw ? `，匹配 ${posts.length} 篇` : '') + ' · 点击文章即可编辑';
  $('#postList').innerHTML = posts.length ? posts.map(p => `<div class="post ${state.current?.slug === p.slug ? 'active' : ''}" data-slug="${esc(p.slug)}" title="点击编辑"><div class="ops"><button data-op="view" title="在网站查看">查看</button><button data-op="del" class="danger" title="删除">删除</button></div><div class="t">${esc(p.title || p.slug)}</div><div class="m">${esc(String(p.date).slice(0, 16))} · ${esc((p.categories || []).join('/') || '未分类')}${p.audio ? '<span class="aud-tag" title="已配预生成文章语音">🎧语音</span>' : ''}</div></div>`).join('') : '<div class="empty">暂无文章</div>';
}
$('#postList').addEventListener('click', e => {
  const el = e.target.closest('.post'); if (!el) return;
  if (typeof showWork === 'function') showWork();
  const op = e.target.closest('[data-op]')?.dataset.op;
  const p = state.info.posts.find(x => x.slug === el.dataset.slug);
  if (op === 'view') return window.open(`${state.info.config.siteUrl.replace(/\/$/, '')}/${encodeURIComponent(el.dataset.slug)}/`);
  if (op === 'del') return deletePost(el.dataset.slug, p?.title || el.dataset.slug);
  openPost(el.dataset.slug);
});
$('#search').addEventListener('input', renderList);

function fillForm(d) {
  $('#title').value = d.meta.title || ''; $('#slug').value = d.slug || ''; $('#date').value = fromHexoDate(d.meta.date);
  $('#desc').value = d.meta.description || ''; $('#cover').value = d.meta.cover || ''; $('#body').value = d.body || '';
  if ($('#audio')) { $('#audio').value = d.meta.audio || ''; $('#audioVoice').value = d.meta.audio_voice || ''; }
  state.tags = [...(d.meta.tags || [])]; state.cats = [...(d.meta.categories || [])];
  renderTags(); renderCats(); updateCoverPrev(); updateAudioPrev(); updatePreview();
}
function confirmLeave() { return !state.dirty || confirm('当前文章有未保存的修改，确定要离开吗？'); }
async function openPost(slug) {
  if (!confirmLeave()) return;
  try {
    const d = await api('/api/post?slug=' + encodeURIComponent(slug));
    state.current = { slug, extra: d.extra, meta: d.meta };
    fillForm(d); setDirty(false); renderList(); updateButtons();
    $('#saveHint').textContent = `正在编辑：source/_posts/${slug}.md`;
    wbPersist();
  } catch (e) { toast(e.message, 'err'); }
}
function newPost(skipConfirm) {
  if (!skipConfirm && !confirmLeave()) return;
  state.current = null;
  const d = new Date();
  fillForm({ slug: '', meta: { date: '', tags: [], categories: ['随笔'] }, body: '' });
  const draft = JSON.parse(localStorage.getItem('bp_web_draft') || 'null');
  if (draft && (draft.title || draft.body) && confirm(`发现上次未发布的新文章草稿「${draft.title || '无标题'}」，要恢复吗？`)) {
    $('#title').value = draft.title; $('#slug').value = draft.slug; $('#desc').value = draft.desc; $('#cover').value = draft.cover; $('#body').value = draft.body;
    if ($('#audio')) { $('#audio').value = draft.audio || ''; $('#audioVoice').value = draft.audioVoice || ''; }
    state.tags = draft.tags || []; state.cats = draft.cats || []; renderTags(); renderCats(); updatePreview(); updateCoverPrev(); updateAudioPrev();
  }
  setDirty(false); renderList(); updateButtons();
  $('#saveHint').textContent = '新文章（尚未保存）'; $('#title').focus();
  wbPersist();
}
function updateButtons() { const ex = !!state.current; $('#btnDelete').style.display = ex ? '' : 'none'; $('#btnView').style.display = ex ? '' : 'none'; }
function setDirty(v) { state.dirty = v; document.title = (v ? '● ' : '') + '星星点灯 · 文章发布器'; }
function markDirty() {
  setDirty(true);
  if (!state.current) localStorage.setItem('bp_web_draft', JSON.stringify({ title: $('#title').value, slug: $('#slug').value, desc: $('#desc').value, cover: $('#cover').value, audio: $('#audio')?.value || '', audioVoice: $('#audioVoice')?.value || '', body: $('#body').value, tags: state.tags, cats: state.cats }));
  wbPersist();
  wbUpdateWordCount();
}
['#title', '#slug', '#date', '#desc', '#cover', '#audio', '#body'].forEach(s => $(s)?.addEventListener('input', () => { markDirty(); if (s === '#body' || s === '#title') updatePreview(); if (s === '#cover') updateCoverPrev(); if (s === '#audio') updateAudioPrev(); }));
function updateCoverPrev() { const v = $('#cover').value.trim(); const img = $('#coverPrev'); if (v) { img.src = siteUrl(v); img.style.display = 'block'; img.onerror = () => img.style.display = 'none'; } else img.style.display = 'none'; }
function updateAudioPrev() {
  const aEl = $('#audio'); if (!aEl) return;
  const v = aEl.value.trim(), voice = $('#audioVoice')?.value.trim() || '';
  const aud = $('#audioFormPrev'), clr = $('#btnAudioClear'), hint = $('#audioFormHint');
  if (v) {
    aud.src = siteUrl(v) + (v.includes('?') ? '&' : '?') + 't=' + Date.now();
    aud.style.display = 'block'; clr.style.display = '';
    hint.textContent = `✅ 已绑定文章语音：${v}${voice ? ' · 音色：' + voice : ''}（发布本文后，读者页自动切为真人播客播放器）`;
  } else {
    aud.pause(); aud.removeAttribute('src'); aud.style.display = 'none'; clr.style.display = 'none'; hint.textContent = '';
  }
}

// ---------------- 保存/发布 ----------------
function collect(publish) {
  const pending = document.querySelectorAll('.chips input'); pending.forEach(i => i.value && i.dispatchEvent(new Event('blur')));
  return {
    slug: $('#slug').value.trim(), originalSlug: state.current?.slug || '', extra: state.current?.extra || '', publish,
    meta: { ...(state.current?.meta || {}), title: $('#title').value.trim(), date: toHexoDate($('#date').value), tags: state.tags, categories: state.cats, description: $('#desc').value.trim(), cover: $('#cover').value.trim(), audio: $('#audio')?.value.trim() || '', audio_voice: $('#audio')?.value.trim() ? ($('#audioVoice')?.value.trim() || '') : '' },
    body: $('#body').value,
  };
}
async function genSlug(silent) {
  const title = $('#title').value.trim();
  if (!title) { if (!silent) toast('请先填写文章标题', 'err'); return ''; }
  try {
    const r = await api('/api/ai/slug', { title, desc: $('#desc').value.trim(), body: $('#body').value.slice(0, 600), excludeSlug: state.current?.slug || '' });
    $('#slug').value = r.slug;
    markDirty();
    if (!silent) toast('已按标题生成英文网址：' + r.slug, 'ok');
    await refreshAiUsage();
    return r.slug;
  } catch (e) {
    if (!silent) toast(e.message, 'err');
    return '';
  }
}
$('#btnGenSlug').onclick = () => withBusy($('#btnGenSlug'), () => genSlug(false));

async function save(publish) {
  const data = collect(publish);
  if (!data.meta.title) return toast('请先填写标题', 'err');
  if (!data.body.trim() && !confirm('正文是空的，确定继续吗？')) return;
  if (publish && !confirm(`确定把「${data.meta.title}」发布到网站吗？\n\n将直接提交到 GitHub 仓库，自动构建部署约需 1~3 分钟。`)) return;
  const btn = publish ? $('#btnPublish') : $('#btnSave');
  await withBusy(btn, async () => {
    try {
      if (!data.slug) {
        const r0 = await api('/api/ai/slug', { title: data.meta.title, desc: data.meta.description, body: data.body.slice(0, 600), excludeSlug: state.current?.slug || '' });
        data.slug = r0.slug;
        $('#slug').value = r0.slug;
        await refreshAiUsage();
      }
      if (!publish) {
        localStorage.setItem('bp_web_draft', JSON.stringify(data));
        setDirty(false);
        $('#saveHint').textContent = '已暂存为浏览器草稿（点「发布到网站」才会提交到 GitHub）';
        toast('已暂存草稿，尚未发布', 'ok');
        return;
      }
      const r = await api('/api/save', { ...data, publish: true });
      localStorage.removeItem('bp_web_draft');
      try { localStorage.removeItem('bp_web_draft'); } catch (_) {}
      state.current = { slug: r.slug, extra: data.extra, meta: data.meta };
      setDirty(false); await loadInfo(); updateButtons();
      $('#saveHint').textContent = `正在编辑：source/_posts/${r.slug}.md`;
      showLog('🎉 发布成功', `已直接提交到 GitHub，自动部署通常需要 1~3 分钟。<br>文章地址：<a href="${esc(r.url)}" target="_blank">${esc(r.url)}</a><br><span class="hint">可点击顶部「部署状态」查看进度。</span>`, r.logs); watchDeploy();
    } catch (e) { showLog('❌ 操作失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); loadInfo().catch(() => {}); }
  });
}
function failTip(e) {
  const s = (e.log || e.message || '');
  if (e.needToken || /401|Bad credentials|token/i.test(s)) return '<br><br>💡 请点右上角「⚙ 设置」，填入有 <b>repo</b> 权限的 GitHub 个人令牌（只保存在当前浏览器）。';
  if (/403|resource not accessible/i.test(s)) return '<br><br>💡 令牌权限不足：生成令牌时请勾选 <b>repo</b>，且该账号需对博客仓库有写入权限。';
  if (/409|conflict|sha/i.test(s)) return '<br><br>💡 文件在 GitHub 上有更新，请点顶部「⟳ 刷新」后再试。';
  if (/Failed to fetch|NetworkError|timed out/i.test(s)) return '<br><br>💡 网络连不上 GitHub：请检查网络或代理后重试。';
  return '';
}
$('#btnSave').onclick = () => save(false);
$('#btnPublish').onclick = () => typeof prepubBeforePublish === 'function' ? prepubBeforePublish() : save(true);
$('#btnNew').onclick = () => newPost();
$('#btnDelete').onclick = async () => {
  if (!state.current || !confirm(`确定删除「${$('#title').value}」吗？\n\n会同时从网站上删除（推送到 GitHub）。`)) return;
  await withBusy($('#btnDelete'), async () => {
    try { const r = await api('/api/delete', { slug: state.current.slug }); setDirty(false); await loadInfo(); newPost(true); showLog('已删除', '文章已删除并推送，网站将在几分钟后更新。', r.logs); watchDeploy(); }
    catch (e) { showLog('❌ 删除失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); loadInfo(); }
  });
};
$('#btnView').onclick = () => state.current && window.open(`${state.info.config.siteUrl.replace(/\/$/, '')}/${encodeURIComponent(state.current.slug)}/`);
$('#btnSite').onclick = () => window.open((state.info && state.info.config && state.info.config.siteUrl) || 'https://www.daxin.xyz.ci');
$('#btnSync').onclick = () => withBusy($('#btnSync'), async () => {
  if (!confirmLeave()) return;
  try {
    const r = await api('/api/sync', {});
    await loadInfo();
    if (state.current) {
      if (state.info.posts.some(p => p.slug === state.current.slug)) await openPost(state.current.slug);
      else { newPost(true); toast('正在编辑的文章在 GitHub 上已不存在，已切换为新文章', 'err'); }
    }
    toast('已刷新为 GitHub 最新内容', 'ok');
  }
  catch (e) { showLog('❌ 刷新失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); }
});
$('#btnPushAll').onclick = () => withBusy($('#btnPushAll'), async () => {
  if (!confirm('把本地所有已保存但未发布的改动推送到网站？')) return;
  try { const r = await api('/api/publish-all', {}); await loadInfo(); showLog('推送完成', '所有改动已推送，网站将在几分钟后更新。', r.logs); watchDeploy(); }
  catch (e) { showLog('❌ 推送失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); }
});

// ---------------- 编辑器工具 ----------------
const ta = $('#body');
function wrapSel(before, after = before, ph = '文字') {
  const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e) || ph;
  ta.setRangeText(before + sel + after, s, e, 'end');
  if (!ta.value.slice(s, e)) { ta.selectionStart = s + before.length; ta.selectionEnd = s + before.length + sel.length; }
  ta.focus(); markDirty(); updatePreview();
}
function linePrefix(prefix) {
  const s = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, e = ta.selectionEnd;
  const block = ta.value.slice(s, e).split('\n').map((l, i) => (typeof prefix === 'function' ? prefix(i) : prefix) + l).join('\n');
  ta.setRangeText(block, s, e, 'end'); ta.focus(); markDirty(); updatePreview();
}
function insert(text) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); markDirty(); updatePreview(); }
const mdActions = {
  h2: () => linePrefix('## '), h3: () => linePrefix('### '), bold: () => wrapSel('**'), italic: () => wrapSel('*'),
  quote: () => linePrefix('> '), ul: () => linePrefix('- '), ol: () => linePrefix(i => `${i + 1}. `),
  link: () => { const u = prompt('链接地址：', 'https://'); if (u) wrapSel('[', `](${u})`, '链接文字'); },
  img: () => { state.coverMode = false; $('#filePick').click(); },
  code: () => wrapSel('\n```\n', '\n```\n', '代码'), hr: () => insert('\n\n---\n\n'), more: () => insert('\n\n<!-- more -->\n\n'),
};
document.querySelectorAll('[data-md]').forEach(b => b.onclick = () => mdActions[b.dataset.md]());
function setView(v) { state.view = v; localStorage.setItem('bp_view', v); $('#split').className = 'split ' + (v === 'split' ? '' : v); document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('pri', b.dataset.view === v)); }
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); save(false); }
  else if (k === 'p') { e.preventDefault(); if (!$('#cmdModal').classList.contains('show')) openCmd(); }
  else if (document.activeElement === ta && k === 'b') { e.preventDefault(); mdActions.bold(); }
  else if (document.activeElement === ta && k === 'i') { e.preventDefault(); mdActions.italic(); }
  else if (k === 'k') {
    e.preventDefault();
    const hasSel = document.activeElement === ta && ta.selectionStart !== ta.selectionEnd;
    if (e.shiftKey || !hasSel) { if (!$('#cmdModal').classList.contains('show')) openCmd(); } else mdActions.link();
  }
});
ta.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); insert('  '); } });
window.addEventListener('beforeunload', e => { if (state.dirty || state.linksDirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------------- 图片上传（按钮 / 粘贴 / 拖拽） ----------------
function readAsDataURL(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); }); }
async function uploadFiles(files, toCover) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    if (f.size > 20 * 1024 * 1024) { toast(`${f.name} 超过 20MB`, 'err'); continue; }
    const ph = `![上传中…${Date.now()}]()`;
    if (!toCover) insert(`\n${ph}\n`);
    try {
      const r = await api('/api/upload', { name: f.name, data: await readAsDataURL(f) });
      if (toCover) { $('#cover').value = r.url; updateCoverPrev(); markDirty(); }
      else { ta.value = ta.value.replace(ph, `![${f.name.replace(/\.[^.]+$/, '')}](${r.url})`); markDirty(); updatePreview(); }
      toast('图片已上传', 'ok');
    } catch (e) { ta.value = ta.value.replace(ph, ''); toast('上传失败：' + e.message, 'err'); }
  }
}
$('#filePick').onchange = e => { uploadFiles([...e.target.files], state.coverMode); e.target.value = ''; };
$('#btnCover').onclick = () => { state.coverMode = true; $('#filePick').click(); };
// 从预览面板/富文本复制时，浏览器会把表格拍平成纯文本；用剪贴板里的 HTML 还原成 Markdown 表格
function pasteWithTables(plain, html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tables = [...doc.querySelectorAll('table')];
  if (!tables.length) return null;
  const cell = c => (c.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
  const toMd = t => {
    const rows = [...t.querySelectorAll('tr')].map(tr => [...tr.querySelectorAll('th,td')].map(cell)).filter(r => r.length);
    if (!rows.length) return '';
    const w = Math.max(...rows.map(r => r.length));
    const pad = r => { const c = r.slice(); while (c.length < w) c.push(''); return `| ${c.join(' | ')} |`; };
    return [pad(rows[0]), '|' + Array(w).fill('---').join('|') + '|', ...rows.slice(1).map(pad)].join('\n');
  };
  let out = plain, replaced = 0;
  for (const t of tables) {
    const trs = [...t.querySelectorAll('tr')];
    if (!trs.length) continue;
    const head = [...trs[0].querySelectorAll('th,td')].map(cell);
    const tail = [...trs[trs.length - 1].querySelectorAll('th,td')].map(cell);
    const lines = out.split('\n');
    const start = lines.findIndex(l => head[0] && l.includes(head[0]));
    if (start < 0) continue;
    let end = start;
    for (let k = start; k < lines.length && k < start + 200; k++) {
      if (tail.some(c => c && lines[k].includes(c))) end = k;
    }
    lines.splice(start, end - start + 1, toMd(t));
    out = lines.join('\n');
    replaced++;
  }
  return replaced ? out : null;
}
ta.addEventListener('paste', e => {
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); uploadFiles(files); return; }
  const html = e.clipboardData?.getData('text/html') || '';
  const plain = e.clipboardData?.getData('text/plain') || '';
  if (/<table[\s>]/i.test(html) && !plain.includes('|')) {
    const fixed = pasteWithTables(plain, html);
    if (fixed) { e.preventDefault(); insert(fixed); toast('已保留表格格式', 'ok'); }
  }
});
$('#btnImportMd').onclick = () => $('#mdPick').click();
$('#mdPick').onchange = async e => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  try {
    const text = await f.text();
    ta.value = text; markDirty(); updatePreview();
    toast(`已导入 ${f.name}（原文载入，表格已保留）`, 'ok');
  } catch (err) { toast('导入失败：' + err.message, 'err'); }
};
ta.addEventListener('dragover', e => { e.preventDefault(); ta.classList.add('drag'); });
ta.addEventListener('dragleave', () => ta.classList.remove('drag'));
ta.addEventListener('drop', e => { ta.classList.remove('drag'); const files = [...e.dataTransfer.files]; if (files.length) { e.preventDefault(); uploadFiles(files); } });

// ---------------- 部署状态（浏览器直接查询 GitHub API） ----------------
function repoPath() { const m = (state.info?.config.repoUrl || '').match(/github\.com[/:](.+?)(\.git)?$/); return m ? m[1] : ''; }
let deployTimer;
async function checkDeploy() {
  const b = $('#deployBadge');
  try {
    const tk = window.GH_STATE.cfg.token; const r = await fetch(`https://api.github.com/repos/${repoPath()}/actions/runs?per_page=1`, tk ? { headers: { Authorization: `Bearer ${tk}` } } : {}); const j = await r.json();
    const run = j.workflow_runs?.[0]; if (!run) { b.textContent = '部署状态未知'; return true; }
    const t = new Date(run.updated_at).toLocaleTimeString();
    if (run.status !== 'completed') { b.className = 'badge warn'; b.innerHTML = `<span class="spin"></span>部署中…`; return false; }
    if (run.conclusion === 'success') { b.className = 'badge ok'; b.textContent = `✓ 已部署 ${t}`; }
    else { b.className = 'badge err'; b.textContent = `✗ 部署失败 ${t}`; }
    b.title = run.display_title || ''; return true;
  } catch (_) { b.className = 'badge'; b.textContent = '部署状态（点击查看）'; return true; }
}
function watchDeploy() { clearInterval(deployTimer); let n = 0; setTimeout(checkDeploy, 4000); deployTimer = setInterval(async () => { if ((await checkDeploy()) && n > 3 || ++n > 60) clearInterval(deployTimer); }, 8000); }
$('#deployBadge').onclick = () => window.open(`https://github.com/${repoPath()}/actions`);

// ---------------- 设置 ----------------
function fmtLimit(m) {
  const left = m.usage ? `，今天还能用 ${m.usage.dayLeft}/${m.rpd} 次` : `，每天最多 ${m.rpd} 次`;
  return `每天最多 ${m.rpd} 次 · 每分钟最多 ${m.rpm} 次 · 每分钟约 ${Math.round(m.tpm / 10000)} 万字${left}`;
}
function syncAiState() {
  if (window.GH_STATE && window.BP_CORE && window.BP_CORE.aiPublic) {
    state.ai = window.BP_CORE.aiPublic();
  }
  return !!state.ai?.configured;
}
function updateAiTag() {
  syncAiState();
  const ai = state.ai || { configured: false, model: '', models: [] };
  const m = ai.models.find(x => x.id === state.aiModel) || ai.models.find(x => x.id === ai.model);
  const b = $('#aiModelTag');
  if (!ai.configured) { b.textContent = '✨ AI 未配置（点此设置）'; return; }
  if (m?.tier === 'paid') { b.textContent = `💳 ${m.name} · 按量计费（输入 ${m.inPrice} / 输出 ${m.outPrice} $/百万）`; return; }
  const left = m?.usage ? (m.usage.dayBlocked ? ' · 🛑 已拦截防扣费' : ` · 今天还能用 ${m.usage.dayLeft}/${m.rpd} 次`) : '';
  b.textContent = `✨ ${m ? m.name : ai.model}${left}`;
  if (typeof updateHotQuotaHint === 'function') updateHotQuotaHint();
}
async function refreshAiUsage() {
  try {
    const info = await api('/api/info');
    if (info.ai) state.ai = info.ai;
    updateAiTag();
    if ($('#setModal').classList.contains('show')) renderAiModels();
  } catch (_) {}
}
function renderAiModels() {
  const models = (state.ai?.models || []).filter(m => m.tier !== 'paid');
  const groups = [...new Set(models.map(m => m.group))];
  $('#aiModelList').innerHTML = groups.map(g => `
    <div style="grid-column:1/-1;font-size:11.5px;color:var(--muted);padding:4px 6px 0">${esc(g)}</div>
    ${models.filter(m => m.group === g).map(m => {
      const u = m.usage || { dayLeft: m.rpd, minuteLeft: m.rpm, todayUsed: 0, minuteUsed: 0, dayBlocked: false, minuteBlocked: false, tokenIn: 0, tokenOut: 0 };
      const cls = u.dayBlocked ? 'out' : (u.dayLeft <= 3 || u.minuteBlocked ? 'low' : '');
      const fmtTok = n => n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n || 0);
      const statusLine = u.dayBlocked ? '🛑 <b>0</b> / ' + m.rpd + ' 次 · 已拦截防扣费'
        : `今天还能用 <b>${u.dayLeft}</b> / ${m.rpd} 次${u.minuteBlocked ? ' · ⏸ 每分钟已拦截' : ''}`;
      return `
      <div class="ai-model ${state.aiModel === m.id ? 'on' : ''}" data-id="${esc(m.id)}">
        <input type="radio" name="aiModel" ${state.aiModel === m.id ? 'checked' : ''} style="width:auto" readonly>
        <div><div class="nm">${esc(m.name)}${m.recommended ? ' <span class="badge ok" style="font-size:10px;padding:1px 6px">推荐</span>' : ''}</div><div class="id">${esc(m.id)}</div></div>
        <div class="lim ${cls}">${statusLine}<br><small>每分钟 ${u.minuteLeft}/${m.rpm} 次 · 每分钟约 ${Math.round(m.tpm / 10000)} 万字</small><br><small>今日 token：输入 ${fmtTok(u.tokenIn)} / 输出 ${fmtTok(u.tokenOut)}</small></div>
        <div class="nt">${esc(m.note)}</div>
      </div>`;
    }).join('')}`).join('');
  $('#aiModelList').querySelectorAll('.ai-model').forEach(el => el.onclick = () => { state.aiModel = el.dataset.id; renderAiModels(); updateAiTag(); $('#aiTestResult').textContent = ''; });
  if ($('#usageModel')) {
    const sel = $('#usageModel');
    if (!sel.options.length) sel.innerHTML = models.map(m => `<option value="${esc(m.id)}">${esc(m.name)}（每天最多 ${m.rpd} 次）</option>`).join('');
    sel.value = state.aiModel;
    syncUsageUsed();
  }
  $('#aiFreeNote').innerHTML = '免费层说明：完全不花钱，但每天/每分钟有次数上限。<b>「今天还能用几次」是本机按你的使用记录估算</b>，每天太平洋时间午夜清零；如果别的软件也用同一个 Google 项目，实际可能更少。限额按 <b>Google Cloud 项目</b>统计（同项目多建 Key 不会叠加），最终以 <a href="https://aistudio.google.com/" target="_blank" style="color:var(--pri)">AI Studio 面板</a>为准。免费层的请求内容可能被 Google 用于改进产品。';
  $('#aiGuardNote').innerHTML = '<b style="color:var(--err)">🛑 防扣费保护已开启</b>：本机按每个模型的免费次数（500 / 20 次每天）计数，达到上限或 Google 返回 429 后，<b>直接拦截、不再发送任何请求</b>，避免已绑定银行卡的账号自动进入付费计费。换一个模型可继续用；若官方额度其实还有，核对 <a href="https://aistudio.google.com/" target="_blank" style="color:var(--pri)">AI Studio</a> 后点下方「校准今日已用」或「重置本机计数」即可放行。';
  renderPaidModels();
  renderPaidPriceTable();
}
function renderPaidModels() {
  const box = $('#paidModelList'); if (!box) return;
  const paid = (state.ai?.models || []).filter(m => m.tier === 'paid');
  box.innerHTML = paid.map(m => `
    <div class="ai-model ${state.aiModel === m.id ? 'on' : ''}" data-id="${esc(m.id)}">
      <input type="radio" name="aiModel" ${state.aiModel === m.id ? 'checked' : ''} style="width:auto" readonly>
      <div><div class="nm">💳 ${esc(m.name)}</div><div class="id">${esc(m.id)}</div></div>
      <div class="lim">输入 <b>${esc(m.inPrice)}</b> / 输出 <b>${esc(m.outPrice)}</b><br><small>美元 / 每百万 token · 按量计费</small></div>
      <div class="nt">${esc(m.note)}</div>
    </div>`).join('');
  box.querySelectorAll('.ai-model').forEach(el => el.onclick = () => {
    const m = paid.find(x => x.id === el.dataset.id);
    const ok = confirm(`切换到收费模型「${m.name}」？\n\n单价：输入 ${m.inPrice} / 输出 ${m.outPrice}（美元 / 每百万 token，输出含思考）\n前提：你已在 Google AI Studio 开通付费层并绑定银行卡，否则调用会失败。\n\n钱直接付给 Google，发布器不收费；本机免费额度熔断对它不生效。确定切换吗？`);
    if (!ok) { renderAiModels(); return; }
    state.aiModel = m.id; renderAiModels(); updateAiTag(); $('#aiTestResult').textContent = '';
    toast('已切到收费模型：' + m.name + '（按量计费）', 'ok');
  });
}
function renderPaidPriceTable() {
  const note = $('#paidPriceNote'), box = $('#paidPriceTable');
  if (!note || !box) return;
  const rows = state.ai?.paidPriceTable || [];
  const est = r => {
    const i = parseFloat(r.inPrice.replace(/[^\d.]/g, '')), o = parseFloat(r.outPrice.replace(/[^\d.]/g, ''));
    if (!i || !o) return '';
    const usd = 0.002 * i + 0.003 * o; // 约 1500 字文章：输入 2 千 + 输出 3 千 token
    return `≈ ¥${(usd * 7.2).toFixed(2)}`;
  };
  note.innerHTML = '<b>收费层价目表（2026-12-24 核对 Google 官方）</b>：开通付费层后，该 Google 项目的请求按下面单价计费，不再受免费层每日次数限制。以写一篇约 1500 字文章（输入约 2 千 token、输出约 3 千 token）估算，实际随输出长度与思考 token 浮动。';
  box.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:11.5px">
    <tr style="text-align:left;color:var(--muted);border-bottom:1px solid var(--line)"><th style="padding:4px 6px">模型</th><th>免费层</th><th>输入 $/百万</th><th>输出 $/百万</th><th>写一篇约</th></tr>
    ${rows.map(r => `<tr style="border-bottom:1px solid var(--line)">
      <td style="padding:4px 6px"><b>${esc(r.name)}</b><br><small style="color:var(--muted)">${esc(r.id)}${r.note ? ' · ' + esc(r.note) : ''}</small></td>
      <td>${esc(r.free)}</td><td>${esc(r.inPrice)}</td><td>${esc(r.outPrice)}</td><td>${est(r)}</td>
    </tr>`).join('')}
  </table><div class="hint" style="margin-top:6px">价格来源：<a href="https://ai.google.dev/gemini-api/docs/pricing" target="_blank" style="color:var(--pri)">Google Gemini API 官方定价 ↗</a>。未开通付费层时，上面标「有」的模型仍按免费额度使用、不扣费；标「不可用」的三个模型必须付费才能调用。</div>`;
}
function syncUsageUsed() {
  const sel = $('#usageModel'), inp = $('#usageUsed');
  if (!sel || !inp) return;
  const m = (state.ai?.models || []).find(x => x.id === sel.value);
  if (!m) return;
  inp.placeholder = `0 ~ ${m.rpd}`;
  if (document.activeElement !== inp) inp.value = m.usage?.todayUsed ?? 0;
}
function openSettings() {
  const c = state.info?.config || {
    siteUrl: 'https://www.daxin.xyz.ci', branch: 'main', proxy: 'none', proxyEffective: '浏览器直连 GitHub',
    repoUrl: window.GH_STATE ? `https://github.com/${window.GH_STATE.cfg.owner}/${window.GH_STATE.cfg.repo}.git` : ''
  };
  $('#setSite').value = c.siteUrl; $('#setProxy').value = 'none'; $('#setBranch').value = c.branch;
  $('#setProxyEff').textContent = '浏览器直连 GitHub';
  $('#setGhToken').type = 'password'; $('#btnShowGhToken').textContent = '显示';
  $('#setGhToken').value = window.GH_STATE.cfg.token || '';
  $('#setGhTokenState').textContent = window.GH_STATE.cfg.token ? '已保存 GitHub 令牌（留空表示不修改）' : '尚未填写，粘贴后点「保存设置」';
  $('#setRepo').textContent = `直连仓库：${c.repoUrl}（提交即触发 GitHub Actions 自动部署）`;
  $('#setAiKey').value = ''; $('#setAiKey').type = 'password'; $('#btnShowKey').textContent = '显示';
  $('#setAiKeyState').textContent = state.ai?.configured ? '✅ 已保存 Key（留空表示不修改，直接点「保存设置」即可）' : '尚未配置 Key，粘贴后点「保存设置」或「测试当前模型」';
  if ($('#setSfKey')) {
    $('#setSfKey').value = ''; $('#setSfKey').type = 'password'; $('#btnShowSfKey').textContent = '显示';
    $('#setSfKeyState').textContent = window.GH_STATE?.cfg?.sfKey ? '✅ 已保存硅基流动 Key（手机/电脑均可用国内免费高清生图）' : '未填写（可选；不填也能直接用零配置免费生图）';
  }
  $('#aiTestResult').textContent = '';
  state.aiModel = state.ai?.model || 'gemini-3.5-flash-lite';
  renderAiModels(); updateAiTag();
  openModal('setModal');
}
$('#btnShowGhToken').onclick = () => { const i = $('#setGhToken'); i.type = i.type === 'password' ? 'text' : 'password'; $('#btnShowGhToken').textContent = i.type === 'password' ? '显示' : '隐藏'; };
$('#btnClearGhToken').onclick = async () => { await api('/api/config', { clearGithubToken: true }); $('#setGhToken').value = ''; $('#setGhTokenState').textContent = '已清除 GitHub 令牌'; toast('已清除 GitHub 令牌', 'ok'); try { await loadInfo(); } catch (_) {} };
$('#btnSettings').onclick = openSettings;
$('#aiModelTag').onclick = openSettings;
$('#btnShowKey').onclick = () => { const i = $('#setAiKey'); i.type = i.type === 'password' ? 'text' : 'password'; $('#btnShowKey').textContent = i.type === 'password' ? '显示' : '隐藏'; };
if ($('#btnShowSfKey')) $('#btnShowSfKey').onclick = () => { const i = $('#setSfKey'); i.type = i.type === 'password' ? 'text' : 'password'; $('#btnShowSfKey').textContent = i.type === 'password' ? '显示' : '隐藏'; };
if ($('#btnClearSfKey')) $('#btnClearSfKey').onclick = async () => { await api('/api/config', { clearSfKey: true }); $('#setSfKey').value = ''; $('#setSfKeyState').textContent = '已清除硅基流动 Key'; if (typeof syncFpEngineUI === 'function') syncFpEngineUI(); toast('已清除硅基流动 Key', 'ok'); };
$('#btnSaveSet').onclick = async () => {
  try {
    const body = { siteUrl: $('#setSite').value, branch: $('#setBranch').value, aiModel: state.aiModel,
      aiApiKey: $('#setAiKey').value.trim(), githubToken: $('#setGhToken').value.trim(), sfKey: $('#setSfKey') ? $('#setSfKey').value.trim() : '' };
    const r = await api('/api/config', body);
    if (r.ai) state.ai = r.ai;
    syncAiState(); updateAiTag();
    closeModal('setModal'); toast(body.aiApiKey ? '设置已保存，Gemini Key 已生效' : '设置已保存', 'ok');
    try { await loadInfo(); updateAiTag(); } catch (e) { toast('读取仓库失败：' + e.message, 'err'); }
  } catch (e) { toast(e.message, 'err'); }
};
$('#btnClearKey').onclick = async () => {
  if (!confirm('清除本机保存的 Gemini API Key？')) return;
  try { await api('/api/config', { clearAiKey: true }); await loadInfo(); $('#setAiKey').value = ''; $('#setAiKeyState').textContent = '已清除 Key'; updateAiTag(); toast('已清除 Gemini API Key', 'ok'); }
  catch (e) { toast(e.message, 'err'); }
};
$('#btnAiTest').onclick = () => withBusy($('#btnAiTest'), async () => {
  const key = $('#setAiKey').value.trim();
  $('#aiTestResult').textContent = '测试中…';
  try {
    const r = await api('/api/ai/test', { model: state.aiModel, apiKey: key || undefined });
    let saved = false;
    if (key) {
      const c = await api('/api/config', { aiApiKey: key, aiModel: state.aiModel });
      if (c.ai) state.ai = c.ai;
      syncAiState(); updateAiTag(); saved = true;
    }
    $('#aiTestResult').innerHTML = `<span style="color:var(--ok)">✓ 可用</span>（${esc(r.model)} · ${esc(r.limit)}）${saved ? '，Key 已自动保存' : ''}`;
    await refreshAiUsage();
  } catch (e) {
    $('#aiTestResult').innerHTML = `<span style="color:var(--err)">✗ ${esc(e.message)}</span>`;
  }
});
$('#usageModel').onchange = syncUsageUsed;
$('#btnUsageCalibrate').onclick = () => withBusy($('#btnUsageCalibrate'), async () => {
  const model = $('#usageModel').value;
  const used = $('#usageUsed').value.trim();
  if (!/^\d+$/.test(used)) return toast('请填 0 或正整数（今日已用次数）', 'err');
  try {
    const r = await api('/api/ai/usage', { action: 'calibrate', model, used: Number(used) });
    state.ai = r.ai; state.info.config = r.config;
    renderAiModels(); updateAiTag();
    $('#usageMsg').textContent = `已把「${model}」今日已用设为 ${r.usage.todayUsed} 次，今天还能用 ${r.usage.dayLeft} 次（token 累计保持不变：输入 ${r.usage.tokenIn} / 输出 ${r.usage.tokenOut}）`;
    toast('用量已校准', 'ok');
  } catch (e) { $('#usageMsg').textContent = e.message; toast(e.message, 'err'); }
});
$('#btnUsageReset').onclick = () => withBusy($('#btnUsageReset'), async () => {
  if (!confirm('重置本机 AI 用量计数和 token 累计，解除防扣费拦截？\n只清除发布器本地记录，不会改变 Google 官方额度；若官方免费额度确已用完，继续调用可能触发已绑卡账号扣费。')) return;
  try {
    const r = await api('/api/ai/usage', { action: 'reset' });
    state.ai = r.ai; state.info.config = r.config;
    renderAiModels(); updateAiTag();
    $('#usageMsg').textContent = '已清空本机所有模型的次数与 token 记录，今天均按未使用计算';
    toast('本机计数已重置', 'ok');
  } catch (e) { toast(e.message, 'err'); }
});


// ---------------- 免费语音朗读（浏览器本机 Web Speech，零费用） ----------------
const readState = { chunks: [], idx: 0, playing: false, paused: false };
const synth = window.speechSynthesis || null;
function cleanForSpeech(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.、)]\s+/gm, '')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/[*`_~]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
function splitSpeechChunks(text, max = 160) {
  const out = [];
  for (const para of text.split(/\n+/)) {
    let cur = '';
    for (const seg of para.split(/(?<=[。！？!?；;，,、])/)) {
      if ((cur + seg).length > max && cur) { out.push(cur.trim()); cur = seg; }
      else cur += seg;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.filter(Boolean);
}
function loadReadVoices() {
  if (!synth) return;
  const sel = $('#readVoice');
  const prev = sel.value;
  const voices = synth.getVoices().filter(v => /zh|cmn|Chinese/i.test(v.lang + ' ' + v.name));
  const score = v => (/xiaoxiao|yunxi|yunyang|Natural|Online|神经|晓晓|云希/i.test(v.name) ? 100 : 0)
    + (/zh-CN|zh_CN|cmn-Hans/i.test(v.lang) ? 20 : 0) + (/huihui|yaoyao|kangkang/i.test(v.name) ? 5 : 0);
  voices.sort((a, b) => score(b) - score(a));
  sel.innerHTML = (voices.length ? voices : synth.getVoices()).map(v => `<option value="${esc(v.name)}">${esc(v.name)}（${esc(v.lang)}）</option>`).join('');
  if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
}
function readStop(silent) {
  readState.chunks = []; readState.idx = 0; readState.playing = false; readState.paused = false;
  if (synth) synth.cancel();
  $('#readStatus').textContent = silent ? '准备就绪' : '已停止';
}
function readNext() {
  if (!readState.playing || !synth) return;
  if (readState.idx >= readState.chunks.length) {
    readState.playing = false; $('#readStatus').textContent = '朗读完成'; return;
  }
  const u = new SpeechSynthesisUtterance(readState.chunks[readState.idx]);
  const name = $('#readVoice').value;
  const v = synth.getVoices().find(x => x.name === name);
  if (v) u.voice = v;
  u.lang = v?.lang || 'zh-CN';
  u.rate = Number($('#readRate').value) || 1;
  u.pitch = Number($('#readPitch').value) || 1;
  $('#readStatus').textContent = `朗读中…（第 ${readState.idx + 1}/${readState.chunks.length} 段）`;
  u.onend = () => { if (readState.playing) { readState.idx++; readNext(); } };
  u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { readState.playing = false; $('#readStatus').textContent = '朗读出错：' + (e.error || '未知错误'); } };
  synth.speak(u);
}
function readStart(text) {
  if (!synth) return toast('当前浏览器不支持语音朗读，请用 Edge 或 Chrome 打开', 'err');
  const clean = cleanForSpeech(text);
  if (!clean) return toast('没有可朗读的文字', 'err');
  readStop(true);
  loadReadVoices();
  readState.chunks = splitSpeechChunks(clean);
  readState.idx = 0; readState.playing = true; readState.paused = false;
  readNext();
}
function openRead() {
  if (!synth) return toast('当前浏览器不支持语音朗读，请用 Edge 或 Chrome 打开', 'err');
  loadReadVoices();
  $('#readStatus').textContent = '准备就绪：可朗读全文或选中的段落';
  openModal('readModal');
}
function closeRead() { readStop(true); closeModal('readModal'); }
$('#btnRead').onclick = openRead;
$('#btnReadFull').onclick = () => readStart([$('#title').value.trim(), $('#desc').value.trim(), $('#body').value].filter(Boolean).join('\n\n'));
$('#btnReadSel').onclick = () => {
  const ta = $('#body');
  const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
  if (sel) readStart(sel); else toast('请先在正文里选中一段文字', 'err');
};
$('#btnReadPause').onclick = () => {
  if (!synth || !readState.playing) return;
  if (readState.paused) { synth.resume(); readState.paused = false; $('#readStatus').textContent = '继续朗读…'; }
  else { synth.pause(); readState.paused = true; $('#readStatus').textContent = '已暂停'; }
};
$('#btnReadStop').onclick = () => readStop(false);
$('#readRate').oninput = () => $('#readRateVal').textContent = Number($('#readRate').value).toFixed(1);
$('#readPitch').oninput = () => $('#readPitchVal').textContent = Number($('#readPitch').value).toFixed(1);
if (synth) { loadReadVoices(); synth.onvoiceschanged = loadReadVoices; }

// ---------------- 文章列表快捷操作 ----------------
async function deletePost(slug, title) {
  if (!confirm(`确定删除「${title}」吗？\n\n会同时从网站上删除（推送到 GitHub）。`)) return;
  try {
    const r = await api('/api/delete', { slug });
    if (state.current?.slug === slug) { setDirty(false); newPost(true); }
    await loadInfo(); showLog('已删除', `「${esc(title)}」已删除并推送，网站将在几分钟后更新。`, r.logs); watchDeploy();
  } catch (e) { showLog('❌ 删除失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); loadInfo(); }
}

// ---------------- 标签页切换 ----------------
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
async function switchTab(tab) {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelector('main').classList.toggle('links-mode', tab === 'links');
  $('#linksSec').hidden = tab !== 'links';
  if (tab === 'links' && !state.links) await loadLinks();
}

// ---------------- 网址导航管理 ----------------
function favicon(link) { try { return 'https://favicon.im/' + new URL(link).hostname; } catch (_) { return ''; } }
function normLink(v) { v = v.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; return v; }
function setLinksDirty(v) { state.linksDirty = v; $('#lHint').textContent = v ? '● 有未保存的修改' : '编辑的是 source/_data/link.yml'; }
async function loadLinks() {
  try { state.links = await api('/api/links'); $('#lIntro').value = state.links.intro || ''; renderLinks(); setLinksDirty(false); }
  catch (e) { toast('读取网址导航失败：' + e.message, 'err'); }
}
function renderLinks() {
  const cls = state.links.classes;
  $('#qClass').innerHTML = cls.map((c, i) => `<option value="${i}">${esc(c.class_name || '（未命名）')}</option>`).join('');
  $('#lClasses').innerHTML = cls.map((c, ci) => `
    <div class="lcard" data-ci="${ci}">
      <div class="lhead">
        <input class="cn" data-cf="class_name" value="${esc(c.class_name)}" placeholder="分类名称">
        <input class="cd" data-cf="class_desc" value="${esc(c.class_desc)}" placeholder="分类描述（可留空）">
        <button data-act="cup" title="上移分类" ${ci === 0 ? 'disabled' : ''}>↑</button>
        <button data-act="cdown" title="下移分类" ${ci === cls.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="danger" data-act="cdel">删除分类</button>
      </div>
      ${c.link_list.length ? `<table class="ltab"><tr><th style="width:36px">图标</th><th style="width:16%">名称</th><th style="width:26%">网址</th><th>简介</th><th style="width:16%">图标地址</th><th style="width:1%"></th></tr>
      ${c.link_list.map((it, li) => `<tr data-li="${li}">
        <td><img src="${esc(it.avatar || favicon(it.link))}" onerror="this.style.visibility='hidden'" onload="this.style.visibility='visible'"></td>
        <td><input data-k="name" value="${esc(it.name)}" placeholder="名称"></td>
        <td><input data-k="link" value="${esc(it.link)}" placeholder="https://"></td>
        <td><input data-k="descr" value="${esc(it.descr)}" placeholder="一句话简介"></td>
        <td><input data-k="avatar" value="${esc(it.avatar)}" placeholder="留空自动获取"></td>
        <td class="opsc">
          <button data-act="open" title="打开网址">↗</button>
          <button data-act="up" title="上移" ${li === 0 ? 'disabled' : ''}>↑</button>
          <button data-act="down" title="下移" ${li === c.link_list.length - 1 ? 'disabled' : ''}>↓</button>
          ${cls.length > 1 ? `<select data-act="move" title="移到其他分类" style="width:auto;padding:3px 4px;font-size:12px"><option value="">移到…</option>${cls.map((o, oi) => oi === ci ? '' : `<option value="${oi}">${esc(o.class_name || '（未命名）')}</option>`).join('')}</select>` : ''}
          <button class="danger" data-act="del" title="删除">✕</button>
        </td></tr>`).join('')}</table>` : '<div class="lempty">这个分类还没有网址</div>'}
      <button data-act="add" style="margin-top:8px">＋ 添加网址</button>
    </div>`).join('') || '<div class="lcard lempty">还没有分类，点下面「新增分类」开始</div>';
}
const lc = $('#lClasses');
lc.addEventListener('input', e => {
  const card = e.target.closest('[data-ci]'); if (!card) return;
  const c = state.links.classes[+card.dataset.ci];
  if (e.target.dataset.cf) { c[e.target.dataset.cf] = e.target.value; if (e.target.dataset.cf === 'class_name') $('#qClass').options[+card.dataset.ci].text = e.target.value || '（未命名）'; }
  const row = e.target.closest('[data-li]');
  if (row && e.target.dataset.k) {
    const it = c.link_list[+row.dataset.li], k = e.target.dataset.k;
    it[k] = e.target.value;
    if (k === 'link' && (!it.avatar || it.avatar.startsWith('https://favicon.im/'))) { it.avatar = favicon(normLink(it.link)); row.querySelector('[data-k=avatar]').value = it.avatar; }
    if (k === 'link' || k === 'avatar') row.querySelector('img').src = it.avatar || favicon(normLink(it.link));
  }
  setLinksDirty(true);
});
lc.addEventListener('change', e => {
  if (e.target.dataset.k === 'link') { const card = e.target.closest('[data-ci]'), row = e.target.closest('[data-li]'); const it = state.links.classes[+card.dataset.ci].link_list[+row.dataset.li]; it.link = normLink(it.link); e.target.value = it.link; }
  if (e.target.dataset.act === 'move' && e.target.value !== '') {
    const card = e.target.closest('[data-ci]'), row = e.target.closest('[data-li]'); const cls = state.links.classes;
    const [it] = cls[+card.dataset.ci].link_list.splice(+row.dataset.li, 1); cls[+e.target.value].link_list.push(it);
    renderLinks(); setLinksDirty(true); toast(`已移到「${cls[+e.target.value].class_name}」`);
  }
});
lc.addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]'); if (!btn) return;
  const ci = +btn.closest('[data-ci]').dataset.ci, cls = state.links.classes, list = cls[ci].link_list;
  const li = btn.closest('[data-li]') ? +btn.closest('[data-li]').dataset.li : -1;
  const swap = (arr, a, b) => { [arr[a], arr[b]] = [arr[b], arr[a]]; };
  switch (btn.dataset.act) {
    case 'open': if (list[li].link) window.open(list[li].link); return;
    case 'up': swap(list, li, li - 1); break;
    case 'down': swap(list, li, li + 1); break;
    case 'del': if (!confirm(`删除「${list[li].name || list[li].link || '这一行'}」？`)) return; list.splice(li, 1); break;
    case 'add': list.push({ name: '', link: '', avatar: '', descr: '' }); break;
    case 'cup': swap(cls, ci, ci - 1); break;
    case 'cdown': swap(cls, ci, ci + 1); break;
    case 'cdel': if (!confirm(`删除分类「${cls[ci].class_name}」及其中 ${list.length} 个网址？`)) return; cls.splice(ci, 1); break;
  }
  renderLinks(); setLinksDirty(true);
  if (btn.dataset.act === 'add') { const rows = lc.querySelectorAll(`[data-ci="${ci}"] [data-li]`); rows[rows.length - 1]?.querySelector('[data-k=name]').focus(); }
});
$('#lAddClass').onclick = () => { const n = prompt('新分类名称：'); if (!n || !n.trim()) return; state.links.classes.push({ class_name: n.trim(), class_desc: '', link_list: [] }); renderLinks(); setLinksDirty(true); };
$('#lIntro').addEventListener('input', () => setLinksDirty(true));
$('#qLink').addEventListener('change', () => { const v = normLink($('#qLink').value); $('#qLink').value = v; if (!$('#qName').value) try { $('#qName').value = new URL(v).hostname.replace(/^www\./, ''); } catch (_) {} });
$('#qAdd').onclick = () => {
  const link = normLink($('#qLink').value), name = $('#qName').value.trim();
  if (!link) return toast('请填写网址', 'err');
  if (!name) return toast('请填写网站名称', 'err');
  const cls = state.links.classes;
  if (!cls.length) cls.push({ class_name: '常用网址', class_desc: '', link_list: [] });
  const dup = cls.flatMap(c => c.link_list).find(it => it.link.replace(/\/$/, '') === link.replace(/\/$/, ''));
  if (dup && !confirm(`这个网址已经存在（${dup.name}），还要添加吗？`)) return;
  const ci = +($('#qClass').value || 0);
  cls[ci].link_list.push({ name, link, avatar: favicon(link), descr: $('#qDescr').value.trim() });
  ['#qLink', '#qName', '#qDescr'].forEach(s => $(s).value = '');
  renderLinks(); $('#qClass').value = ci; setLinksDirty(true); toast(`已添加到「${cls[ci].class_name}」，记得保存或发布`, 'ok');
};
async function saveLinks(publish) {
  const cls = state.links.classes;
  const bad = cls.flatMap(c => c.link_list.map(it => ({ c, it }))).filter(({ it }) => !!it.name.trim() !== !!it.link.trim());
  if (bad.length && !confirm(`有 ${bad.length} 行只填了名称或只填了网址，这些行会被忽略。继续吗？`)) return;
  if (cls.some(c => !c.class_name.trim())) return toast('有分类没有填名称', 'err');
  if (publish && !confirm('确定把网址导航发布到网站吗？')) return;
  await withBusy(publish ? $('#lPublish') : $('#lSave'), async () => {
    try {
      const r = await api('/api/links', { classes: cls, intro: $('#lIntro').value, publish });
      await loadLinks(); loadInfo();
      if (publish) { showLog('🎉 网址导航已发布', `约 1~3 分钟后生效：<a href="${esc(r.url)}" target="_blank">${esc(r.url)}</a>`, r.logs); watchDeploy(); }
      else toast('已保存到本地（尚未发布）', 'ok');
    } catch (e) { showLog('❌ 操作失败', esc(e.message.split('\n')[0]) + failTip(e), [e.log || e.message]); loadInfo(); }
  });
}
$('#lSave').onclick = () => saveLinks(false);
$('#lPublish').onclick = () => saveLinks(true);
$('#lReload').onclick = () => { if (!state.linksDirty || confirm('放弃所有未保存的修改？')) loadLinks(); };
$('#lView').onclick = () => window.open(state.info.config.siteUrl.replace(/\/$/, '') + '/link/');

