// 星星点灯 · 网页版 GitHub API 适配层
// 浏览器直连 GitHub Contents / Trees API，提交即触发仓库的 GitHub Actions 部署。
(function () {
  const C = window.BP_CORE;
  const DEF = {
    owner: 'qq3320666-dotcom',
    repo: 'qq3320666-dotcom.github.io',
    branch: 'main',
    siteUrl: 'https://www.daxin.xyz.ci',
    token: '',
    aiKey: '',
    aiModel: 'gemini-3.5-flash-lite',
    sfKey: '',
    sfModel: 'Kwai-Kolors/Kolors',
    imgEngine: 'siliconflow',
    ttsEngine: 'gemini',
    ttsGeminiModel: 'gemini-3.8-flash-tts',
    ttsGeminiVoice: 'Vindemiatrix',
    ttsEdgeVoice: 'zh-CN-XiaoxiaoNeural',
    ttsEdgeRate: '-5%',
    ttsEdgeProxyUrl: '',
  };
  let cfg;
  try { cfg = { ...DEF, ...(JSON.parse(localStorage.getItem('bp_gh_cfg') || '{}')) }; }
  catch (_) { cfg = { ...DEF }; }
  window.BP_CFG = cfg;
  function saveCfg() { localStorage.setItem('bp_gh_cfg', JSON.stringify(cfg)); }

  const API = 'https://api.github.com';
  const RAW = () => `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${cfg.branch}`;
  let treeCache = null;
  let postsCache = null;        // [{slug,title,date,categories,tags,sha,path}]
  let postsFullCache = null;    // [{slug,sha,path,raw,meta,body,extra}]

  function toB64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  function fromB64(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function ghErr(r, j) {
    const msg = j?.message || `GitHub API ${r.status}`;
    const e = new Error(msg);
    e.status = r.status;
    e.log = msg;
    if (r.status === 401 || r.status === 403) {
      e.message = msg + '\n（请点右上角「⚙ 设置」检查 GitHub 令牌是否有效、是否勾选 repo 权限）';
    }
    return e;
  }
  async function gh(method, path, body) {
    if (!cfg.token) {
      const e = new Error('尚未填写 GitHub 令牌，请点右上角「⚙ 设置」填一次（只保存在本浏览器）');
      e.needToken = true; throw e;
    }
    const opt = {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(API + path, opt);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw ghErr(r, j);
    return j;
  }
  async function getTree(force) {
    if (treeCache && !force) return treeCache;
    const j = await gh('GET', `/repos/${cfg.owner}/${cfg.repo}/git/trees/${encodeURIComponent(cfg.branch)}?recursive=1`);
    treeCache = (j.tree || []).filter(x => x.type === 'blob').map(x => ({ path: x.path, sha: x.sha }));
    return treeCache;
  }
  const findInTree = (tree, p) => tree.find(x => x.path === p);
  async function readRaw(path, force) {
    const r = await fetch(`${RAW()}/${path.split('/').map(encodeURIComponent).join('/')}?t=${force ? Date.now() : (treeCache?.length || 0)}`);
    if (!r.ok) throw new Error(`读取 ${path} 失败（HTTP ${r.status}）`);
    return await r.text();
  }
  async function readTextWithSha(path, force) {
    const tree = await getTree(force);
    let entry = findInTree(tree, path);
    if (!entry && force) { entry = findInTree(await getTree(true), path); }
    if (!entry) return { text: '', sha: null, exists: false };
    return { text: await readRaw(path, !!force), sha: entry.sha, exists: true };
  }
  async function commitFile(path, text, message, forceTree) {
    const tree = await getTree(forceTree);
    const entry = findInTree(tree, path);
    const body = { message, content: toB64(text), branch: cfg.branch };
    if (entry) body.sha = entry.sha;
    let j;
    try {
      j = await gh('PUT', `/repos/${cfg.owner}/${cfg.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, body);
    } catch (e) {
      if (e.status === 409 && !forceTree) return commitFile(path, text, message, true);
      throw e;
    }
    if (treeCache) {
      const i = treeCache.findIndex(x => x.path === path);
      const sha = j?.content?.sha || '';
      if (i >= 0) treeCache[i] = { path, sha }; else treeCache.push({ path, sha });
    }
    postsCache = postsFullCache = null;
    return j;
  }
  async function removeFile(path, message, forceTree) {
    const tree = await getTree(forceTree);
    const entry = findInTree(tree, path);
    if (!entry) return null;
    let j;
    try {
      j = await gh('DELETE', `/repos/${cfg.owner}/${cfg.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, { message, sha: entry.sha, branch: cfg.branch });
    } catch (e) {
      if (e.status === 409 && !forceTree) return removeFile(path, message, true);
      throw e;
    }
    if (treeCache) treeCache = treeCache.filter(x => x.path !== path);
    postsCache = postsFullCache = null;
    return j;
  }
  async function loadPosts(force) {
    if (postsCache && !force) return postsCache;
    const tree = await getTree(force);
    const files = tree.filter(x => /^source\/_posts\/[^/]+\.md$/i.test(x.path));
    const full = [];
    for (let i = 0; i < files.length; i += 6) {
      const batch = await Promise.all(files.slice(i, i + 6).map(async f => {
        const raw = await readRaw(f.path, force);
        const parsed = C.parsePost(raw);
        return { slug: f.path.split('/').pop().replace(/\.md$/i, ''), path: f.path, sha: f.sha, raw, ...parsed };
      }));
      full.push(...batch);
    }
    postsFullCache = full;
    window.BP_POSTS_FULL = full;
    postsCache = full.map(p => ({
      slug: p.slug, title: p.meta.title, date: String(p.meta.date || ''),
      categories: p.meta.categories || [], tags: p.meta.tags || [],
      audio: p.meta.audio || '',
    })).sort((a, b) => (b.date > a.date ? 1 : -1));
    window.BP_POSTS = postsCache;
    return postsCache;
  }
  function collectTaxonomy(posts) {
    const cats = new Set(), tags = new Set();
    posts.forEach(p => { (p.categories || []).forEach(c => cats.add(c)); (p.tags || []).forEach(t => tags.add(t)); });
    return { categories: [...cats], tags: [...tags] };
  }
  const stripFence = t => String(t || '').replace(/^```(?:markdown|md|text)?\s*\n?/, '').replace(/\n?```\s*$/, '').trim();

  async function callAI(prompt, model, maxOutputTokens, system, apiKey, temperature, useSearch) {
    const m = model && C.ALL_MODELS.some(x => x.id === model) ? model : cfg.aiModel;
    return await C.callGemini(prompt, { model: m, apiKey, maxOutputTokens, system, temperature, useSearch: !!useSearch });
  }

  const routes = {
    'GET /api/info': async () => {
      const posts = await loadPosts();
      return {
        config: {
          repoUrl: `https://github.com/${cfg.owner}/${cfg.repo}.git`,
          repoDir: 'GitHub 在线仓库（网页直连）',
          branch: cfg.branch, siteUrl: cfg.siteUrl,
          proxy: 'none', proxyEffective: '浏览器直连 GitHub', port: 0,
          online: true,
        },
        ai: C.aiPublic(),
        repoReady: true,
        posts, ...collectTaxonomy(posts),
        status: { changes: [], ahead: 0, commits: [] },
      };
    },
    'POST /api/init': async () => ({ ok: true, log: '网页版直连 GitHub 仓库，无需下载' }),
    'POST /api/sync': async () => {
      await loadPosts(true);
      return { ok: true, log: '已刷新为 GitHub 最新内容', logs: ['已重新读取 GitHub 仓库最新文章与导航'] };
    },
    'GET /api/post': async (_req, urlObj) => {
      const slug = urlObj.searchParams.get('slug');
      const p = (postsFullCache || []).find(x => x.slug === slug) ||
        (await loadPosts(true), (postsFullCache || []).find(x => x.slug === slug));
      if (!p) throw new Error('文章不存在');
      return { slug, meta: p.meta, body: p.body, extra: p.extra };
    },
    'POST /api/save': async (_req, _u, body) => {
      const slug = C.safeSlug(body.slug);
      if (!String(body.meta?.title || '').trim()) throw new Error('标题不能为空');
      const path = `source/_posts/${slug}.md`;
      const text = C.buildPost(body);
      const logs = [];
      if (body.originalSlug && body.originalSlug !== slug) {
        const oldPath = `source/_posts/${C.safeSlug(body.originalSlug)}.md`;
        const tree = await getTree();
        if (findInTree(tree, path)) throw new Error('该文件名已被其他文章占用');
        await removeFile(oldPath, `重命名文章：${body.meta.title}`);
        logs.push(`已删除旧文件 ${oldPath}`);
      } else if (!body.originalSlug && findInTree(await getTree(), path)) {
        throw new Error('该文件名已存在，请换一个');
      }
      await commitFile(path, text, `${body.originalSlug ? '更新' : '发布'}文章：${body.meta.title}`);
      logs.push(`已提交 ${path} 到 GitHub（触发自动部署）`);
      return { ok: true, slug, logs, url: `${cfg.siteUrl.replace(/\/$/, '')}/${encodeURIComponent(slug)}/` };
    },
    'POST /api/delete': async (_req, _u, body) => {
      const slug = C.safeSlug(body.slug);
      const path = `source/_posts/${slug}.md`;
      const p = (postsFullCache || []).find(x => x.slug === slug);
      if (!findInTree(await getTree(), path)) throw new Error('文章不存在');
      await removeFile(path, `删除文章：${p?.meta?.title || slug}`);
      return { ok: true, logs: [`已从 GitHub 删除 ${path}`] };
    },
    'GET /api/links': async () => {
      const y = await readTextWithSha('source/_data/link.yml');
      const idx = await readTextWithSha('source/link/index.md');
      if (!y.exists) return { classes: [], intro: '' };
      const { classes } = C.parseLinks(y.text);
      const intro = idx.exists ? C.parsePostRaw(idx.text).body : '';
      return { classes, intro };
    },
    'POST /api/links': async (_req, _u, body) => {
      const classes = (body.classes || []).map(c => ({
        ...c,
        class_name: String(c.class_name || '').trim(),
        class_desc: String(c.class_desc || '').trim(),
        link_list: (c.link_list || []).filter(it => String(it.name || '').trim() && String(it.link || '').trim())
          .map(it => Object.fromEntries(Object.entries(it).map(([k, v]) => [k, String(v ?? '').trim()]))),
      })).filter(c => c.class_name);
      const y = await readTextWithSha('source/_data/link.yml');
      const header = y.exists ? C.parseLinks(y.text).header : '';
      await commitFile('source/_data/link.yml', C.buildLinks(header, classes), '更新网址导航');
      const logs = ['已提交 source/_data/link.yml 到 GitHub'];
      if (typeof body.intro === 'string') {
        const idx = await readTextWithSha('source/link/index.md');
        if (idx.exists) {
          const raw = C.parsePostRaw(idx.text);
          await commitFile('source/link/index.md', `---\n${raw.fm}\n---\n\n${body.intro.replace(/\r\n/g, '\n').trim()}\n`, '更新网址导航说明');
          logs.push('已提交 source/link/index.md 到 GitHub');
        }
      }
      return { ok: true, logs, url: `${cfg.siteUrl.replace(/\/$/, '')}/link/` };
    },
    'POST /api/publish-all': async () => ({
      logs: ['网页版所有改动都已直接提交到 GitHub，无需额外推送'],
    }),
    'POST /api/upload': async (_req, _u, body) => {
      const raw = String(body.data || '');
      let m = raw.match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
      let mime = m ? m[1] : '';
      let b64 = m ? m[2] : '';
      if (!m) {
        const m2 = raw.match(/^data:([^;]*);base64,(.+)$/);
        if (m2) {
          b64 = m2[2];
          if (b64.startsWith('iVBOR')) mime = 'image/png';
          else if (b64.startsWith('/9j/')) mime = 'image/jpeg';
          else if (b64.startsWith('UklGR')) mime = 'image/webp';
          else if (b64.startsWith('R0lGOD')) mime = 'image/gif';
        }
      }
      if (!mime || !b64) throw new Error('只支持图片');
      const extMap = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg' };
      const ext = extMap[mime] || '.png';
      const now = new Date();
      const month = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
      const base = String(body.name || 'image').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'image';
      const fname = `${base}-${now.getTime().toString(36)}${ext}`;
      const path = `source/img/posts/${month}/${fname}`;
      // 图片是二进制：直接走 Contents API 写 base64
      const tree = await getTree();
      const entry = findInTree(tree, path);
      await gh('PUT', `/repos/${cfg.owner}/${cfg.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
        { message: `上传图片：${fname}`, content: b64, branch: cfg.branch, ...(entry ? { sha: entry.sha } : {}) });
      if (treeCache) treeCache.push({ path, sha: '' });
      return { url: `/img/posts/${month}/${fname}` };
    },
    'POST /api/upload-audio': async (_req, _u, body) => {
      const slug = C.safeSlug(body.slug);
      const raw = String(body.data || '');
      const m = raw.match(/^data:(audio\/[\w+.-]+|application\/octet-stream);base64,(.+)$/i);
      if (!m) throw new Error('只支持 MP3 / M4A / WAV 音频文件');
      const mime = m[1].toLowerCase();
      const b64 = m[2].replace(/\s/g, '');
      const extMap = { 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/aac': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/x-wav': '.wav' };
      const ext = extMap[mime] || '.mp3';
      const approxBytes = Math.floor(b64.length * 0.75);
      if (approxBytes > 24 * 1024 * 1024) throw new Error('音频文件超过 24MB，请压缩后再上传');
      const path = `source/audio/${slug}${ext}`;
      const doPut = async (forceTree) => {
        const tree = await getTree(forceTree);
        const entry = findInTree(tree, path);
        try {
          return await gh('PUT', `/repos/${cfg.owner}/${cfg.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`,
            { message: `上传文章语音：${slug}${ext}`, content: b64, branch: cfg.branch, ...(entry ? { sha: entry.sha } : {}) });
        } catch (e) {
          if (e.status === 409 && !forceTree) return doPut(true);
          throw e;
        }
      };
      const j = await doPut(false);
      if (treeCache) {
        const idx = treeCache.findIndex(x => x.path === path);
        const sha = j?.content?.sha || '';
        if (idx >= 0) treeCache[idx] = { path, sha }; else treeCache.push({ path, sha });
      }
      return { ok: true, url: `/audio/${slug}${ext}`, size: approxBytes };
    },
    'POST /api/delete-audio': async (_req, _u, body) => {
      const audioUrl = String(body.audio || '').trim();
      const m = audioUrl.match(/^\/audio\/([^/]+\.(?:mp3|m4a|ogg|wav))$/i);
      if (!m) return { ok: true, skipped: true };
      const path = `source/audio/${m[1]}`;
      await removeFile(path, `删除文章语音：${m[1]}`);
      return { ok: true, path };
    },
    'POST /api/config': async (_req, _u, body) => {
      if (typeof body.siteUrl === 'string' && body.siteUrl.trim()) cfg.siteUrl = body.siteUrl.trim();
      if (typeof body.branch === 'string' && body.branch.trim()) { cfg.branch = body.branch.trim(); treeCache = postsCache = postsFullCache = null; }
      if (typeof body.githubToken === 'string' && body.githubToken.trim()) {
        cfg.token = body.githubToken.trim(); treeCache = postsCache = postsFullCache = null;
      }
      if (body.clearGithubToken) { cfg.token = ''; treeCache = postsCache = postsFullCache = null; }
      if (typeof body.aiModel === 'string' && C.ALL_MODELS.some(m => m.id === body.aiModel.trim())) cfg.aiModel = body.aiModel.trim();
      if (typeof body.aiApiKey === 'string' && body.aiApiKey.trim()) cfg.aiKey = body.aiApiKey.trim();
      if (body.clearAiKey) cfg.aiKey = '';
      if (typeof body.sfKey === 'string' && body.sfKey.trim()) cfg.sfKey = body.sfKey.trim();
      if (body.clearSfKey) cfg.sfKey = '';
      if (typeof body.sfModel === 'string' && body.sfModel.trim()) cfg.sfModel = body.sfModel.trim();
      if (typeof body.imgEngine === 'string' && body.imgEngine.trim()) cfg.imgEngine = body.imgEngine.trim();
      if (typeof body.ttsEngine === 'string' && body.ttsEngine.trim()) cfg.ttsEngine = body.ttsEngine.trim();
      if (typeof body.ttsGeminiModel === 'string' && body.ttsGeminiModel.trim()) cfg.ttsGeminiModel = body.ttsGeminiModel.trim();
      if (typeof body.ttsGeminiVoice === 'string' && body.ttsGeminiVoice.trim()) cfg.ttsGeminiVoice = body.ttsGeminiVoice.trim();
      if (typeof body.ttsEdgeVoice === 'string' && body.ttsEdgeVoice.trim()) cfg.ttsEdgeVoice = body.ttsEdgeVoice.trim();
      if (typeof body.ttsEdgeRate === 'string' && body.ttsEdgeRate.trim()) cfg.ttsEdgeRate = body.ttsEdgeRate.trim();
      if (typeof body.ttsEdgeProxyUrl === 'string') cfg.ttsEdgeProxyUrl = body.ttsEdgeProxyUrl.trim();
      saveCfg();
      return { ok: true, config: { ...cfg, token: undefined, aiApiKey: undefined, sfKey: undefined, proxyEffective: '浏览器直连 GitHub' }, ai: C.aiPublic() };
    },
    'POST /api/ai/test': async (_req, _u, body) => {
      const apiKey = (typeof body.apiKey === 'string' && body.apiKey.trim()) ? body.apiKey.trim() : cfg.aiKey;
      const r = await callAI('请只回复两个字：正常', body.model, 512, C.AI_SYSTEM, apiKey);
      const info = C.aiModelsPublic().find(m => m.id === r.model);
      return { ok: true, model: r.model, reply: r.text.slice(0, 60), limit: info ? `${info.limitText}，今天还剩 ${info.usage.dayLeft} 次` : '' };
    },
    'POST /api/ai/usage': async (_req, _u, body) => {
      const action = String(body.action || '');
      const model = body.model && C.ALL_MODELS.some(x => x.id === body.model) ? body.model : cfg.aiModel;
      const m = C.FREE_MODELS.find(x => x.id === model);
      if (m && action === 'calibrate') {
        const used = Number(body.used);
        if (!Number.isInteger(used) || used < 0 || used > m.rpd) throw new Error(`今日已用次数需为 0 ~ ${m.rpd} 的整数`);
        const rec = C.aiUsageData[model] || {};
        rec[C.ptDay()] = { ts: [], base: used, tokens: C.dayRec(model, C.ptDay()).tokens };
        C.aiUsageData[model] = rec; C.saveUsage();
      } else if (action === 'reset') {
        if (body.model) delete C.aiUsageData[body.model]; else C.aiUsageData = {};
        C.saveUsage();
      } else if (action === 'calibrate' && !m) throw new Error('付费模型按量计费，没有免费次数可校准；准确用量请看 Google AI Studio 账单');
      else throw new Error('未知的用量操作：' + action);
      return { ok: true, action, model, usage: C.aiUsage(model), ai: C.aiPublic(), config: { ...cfg, token: undefined, aiApiKey: undefined } };
    },
    'POST /api/ai': async (_req, _u, body) => {
      const action = String(body.action || 'custom');
      if (!C.AI_PROMPTS[action]) throw new Error('未知的 AI 操作：' + action);
      const ctx = {
        title: String(body.title || '').trim(), body: String(body.body || '').trim(),
        selection: String(body.selection || '').trim(), before: String(body.before || '').trim(),
        prompt: String(body.prompt || '').trim(),
      };
      if (['polish', 'continue'].includes(action) && !ctx.selection) throw new Error('请先在正文里选中一段文字');
      if (action === 'custom' && !ctx.prompt) throw new Error('请输入自定义指令');
      if (['title', 'desc', 'tags', 'outline'].includes(action) && !ctx.title && !ctx.body) throw new Error('请先填写标题或正文内容');
      const customSys = typeof body.system === 'string' && body.system.trim() ? body.system.trim() : undefined;
      const customMax = Number(body.maxOutputTokens);
      const maxTok = Number.isFinite(customMax) && customMax >= 512 && customMax <= 32768 ? Math.round(customMax) : 8192;
      const customTemp = typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : undefined;
      const r = await callAI(C.AI_PROMPTS[action](ctx), body.model, maxTok, customSys, undefined, customTemp);
      return { ok: true, action, model: r.model, text: stripFence(r.text), usage: r.usage, truncated: !!r.truncated, finishReason: r.finishReason || '' };
    },
    'POST /api/ai/slug': async (_req, _u, body) => {
      const title = String(body.title || '').trim();
      if (!title) throw new Error('请先填写文章标题再生成网址');
      const r = await callAI(C.AI_PROMPTS.slug({ title, desc: String(body.desc || '').trim(), body: String(body.body || '').trim() }), body.model, 1024);
      const slug = C.cleanEnglishSlug(r.text.split(/[\s\n]/)[0] || r.text);
      if (!slug || slug.split('-').length < 2) throw new Error('未能生成合适的英文网址，请手动填写或重试');
      return { ok: true, slug: C.uniqueSlug(slug, body.excludeSlug || '', await loadPosts()), model: r.model, usage: r.usage };
    },
    'POST /api/ai/topics': async (_req, _u, body) => {
      const method = body.method === 'chain' ? 'chain' : 'perspectives';
      const inspiration = String(body.inspiration || '').trim();
      if (!inspiration) throw new Error('请先写下你想到的事件或选题');
      const prompt = method === 'chain' ? C.AI_PROMPTS.topicChain({ inspiration }) : C.AI_PROMPTS.topicPerspectives({ inspiration });
      const r = await callAI(prompt, body.model, 3072);
      const text = stripFence(r.text);
      const options = [...text.matchAll(/【选题\d+】\s*(.+)/g)].map(x => x[1].split('｜')[0].trim()).filter(Boolean);
      return { ok: true, method, text, options, model: r.model, usage: r.usage };
    },
    'POST /api/ai/topics/groups': async (_req, _u, body) => {
      const inspiration = String(body.inspiration || '').trim();
      if (!inspiration) throw new Error('请先写下你想到的事件或灵感');
      const directions = C.normDirections(body.directions);
      const customGroups = (Array.isArray(body.customGroups) ? body.customGroups : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 6);
      const r = await callAI(C.AI_PROMPTS.topicGroups({ inspiration, directions, customGroups }), body.model, 6144);
      const text = stripFence(r.text);
      const groups = C.parseGroups(text);
      if (!groups.length) throw new Error('未能解析出人群清单，请点一次重试');
      return { ok: true, text, groups, directions, smallAndBig: C.isSmallAndBig(directions), model: r.model, usage: r.usage };
    },
    'POST /api/ai/topics/chain': async (_req, _u, body) => {
      const inspiration = String(body.inspiration || '').trim();
      if (!inspiration) throw new Error('请先写下你想到的事件或灵感');
      const directions = C.normDirections(body.directions);
      const fromNode = body.fromNode && body.fromNode.keyword
        ? { key: String(body.fromNode.key || 'A'), keyword: String(body.fromNode.keyword).slice(0, 120), reason: String(body.fromNode.reason || '').slice(0, 300) }
        : null;
      const prevChain = Array.isArray(body.prevChain)
        ? body.prevChain.map(n => `${n.key || ''}. ${n.keyword || ''}`).filter(Boolean).join('；').slice(0, 600)
        : String(body.prevChain || '').slice(0, 600);
      const chainStyle = body.chainStyle === 'free' ? 'free' : 'cross';
      const chainLogics = C.normChainLogics(body.chainLogics);
      const guideText = String(body.guideText || '').trim().slice(0, 200);
      const stepCount = Math.max(2, Math.min(5, Number(body.stepCount) || (chainStyle === 'free' ? 4 : (fromNode ? 3 : 4))));
      const promptFn = chainStyle === 'free' ? C.AI_PROMPTS.topicChainStepFree : C.AI_PROMPTS.topicChainStep;
      const r = await callAI(promptFn({ inspiration, directions, chainLogics, fromNode, prevChain, guideText, stepCount }), body.model, 6144);
      const text = stripFence(r.text);
      const chain = C.parseChain(text);
      if (chain.length < 2) throw new Error('未能解析出联想链，请点一次重试');
      return { ok: true, text, chain, directions, chainStyle, chainLogics, fromNode, guideText, smallAndBig: C.isSmallAndBig(directions), model: r.model, usage: r.usage };
    },
    'POST /api/ai/topics/titles': async (_req, _u, body) => {
      const method = body.method === 'chain' ? 'chain' : 'perspectives';
      const inspiration = String(body.inspiration || '').trim();
      if (!inspiration) throw new Error('请先写下你想到的事件或灵感');
      const directions = C.normDirections(body.directions);
      const selectedGroups = Array.isArray(body.selectedGroups)
        ? body.selectedGroups.map(g => typeof g === 'string' ? { name: g, pain: '' } : { name: String(g.name || ''), pain: String(g.pain || '') }).filter(g => g.name).slice(0, 8) : [];
      const selectedNodes = Array.isArray(body.selectedNodes)
        ? body.selectedNodes.map(n => typeof n === 'string' ? { key: '', keyword: n, reason: '' } : { key: String(n.key || ''), keyword: String(n.keyword || ''), reason: String(n.reason || '') }).filter(n => n.keyword).slice(0, 3) : [];
      if (method === 'perspectives' && !selectedGroups.length) throw new Error('请先勾选至少 1 类关注人群');
      if (method === 'chain' && !selectedNodes.length) throw new Error('请先勾选 1~3 个联想节点');
      const tone = body.tone === 'warm' ? 'warm' : 'default';
      const chainStyle = body.chainStyle === 'free' ? 'free' : 'cross';
      const chainLogics = C.normChainLogics(body.chainLogics);
      const r = await callAI(C.AI_PROMPTS.topicTitles({ inspiration, directions, chainStyle, chainLogics, selectedGroups, selectedNodes, method, tone, count: method === 'chain' ? '3~5' : '5' }), body.model, 6144);
      const text = stripFence(r.text);
      const options = C.parseTopicOptions(text);
      if (!options.length) throw new Error('未能解析出候选标题，请点一次重试');
      return { ok: true, method, tone, chainStyle, text, options, directions, chainLogics, selectedGroups, selectedNodes, smallAndBig: C.isSmallAndBig(directions), model: r.model, usage: r.usage };
    },
    'POST /api/ai/hot/search': async (_req, _u, body) => {
      const category = String(body.category || '综合').trim().slice(0, 30);
      const keyword = String(body.keyword || '').trim().slice(0, 80);
      const today = C.shanghaiToday();
      const r = await callAI(C.AI_PROMPTS.hotSearch({ category, keyword, today }), body.model, 8192, undefined, undefined, 0.35, true);
      const text = stripFence(r.text);
      const events = C.parseHotEvents(text, today);
      if (!events.length) throw new Error('未能解析出热点列表，请点一次重试或改用手动粘贴');
      return { ok: true, today, category, keyword, text, events, sources: r.sources || [], searchQueries: r.searchQueries || [], model: r.model, usage: r.usage };
    },
    'POST /api/ai/hot/timeline': async (_req, _u, body) => {
      const eventText = String(body.eventText || '').trim();
      if (!eventText) throw new Error('请先选中一条热点，或在框里粘贴事件素材');
      const useSearch = !!body.useSearch;
      const today = C.shanghaiToday();
      const r = await callAI(C.AI_PROMPTS.hotTimeline({ eventText, today, useSearch }), body.model, 8192, undefined, undefined, 0.3, useSearch);
      const text = stripFence(r.text);
      const timeline = C.parseHotTimeline(text, today);
      if (!timeline.length) throw new Error('未能解析出时间线节点，请点一次重试');
      return { ok: true, today, useSearch, text, timeline, sources: r.sources || [], model: r.model, usage: r.usage };
    },
    'POST /api/ai/style-topics': async (_req, _u, body) => {
      const mode = body.mode === 'draft' ? 'draft' : 'framework';
      const useSearch = !!body.useSearch;
      const seed = String(body.seed || '').trim().slice(0, 160);
      const humanThemes = C.normHumanThemes(body.humanThemes);
      const today = C.shanghaiToday();
      const posts = await loadPosts();
      const existingTitles = posts.slice(0, 25).map(p => p.title).filter(Boolean);
      const ctx = { mode, useSearch, seed, humanThemes, today, existingTitles };
      if (mode === 'draft') {
        const category = String(body.category || '随笔').trim();
        const tone = body.tone === 'warm' ? 'warm' : 'default';
        const slugs = Array.isArray(body.slugs) ? body.slugs.map(s => String(s).trim()).filter(Boolean) : [];
        const samples = C.collectStyleSamples(category, 4, slugs);
        ctx.category = category;
        ctx.tone = tone;
        ctx.sampleSummaries = samples.map(s => ({ title: s.title, description: s.description }));
      } else {
        ctx.packName = String(body.packName || '').trim();
        ctx.frameNo = String(body.frameNo || '').trim();
        ctx.frameName = String(body.frameName || '').trim();
        ctx.frameShort = String(body.frameShort || '').trim();
        ctx.humanSwitch = String(body.humanSwitch || '').trim();
        ctx.engine = String(body.engine || '').trim();
        ctx.sample = String(body.sample || '').trim();
        ctx.variantName = String(body.variantName || '').trim();
        ctx.variantDesc = String(body.variantDesc || '').trim();
        ctx.intensityLabel = String(body.intensityLabel || '').trim();
      }
      const r = await callAI(C.AI_PROMPTS.styleTopics(ctx), body.model, 8192, undefined, undefined, useSearch ? 0.45 : 0.9, useSearch);
      const text = stripFence(r.text);
      const topics = C.parseStyleTopics(text, today);
      if (!topics.length) throw new Error('未能解析出选题列表，请点一次重试');
      return { ok: true, mode, useSearch, today, humanThemes, text, topics, sources: r.sources || [], model: r.model, usage: r.usage };
    },
    'POST /api/ai/enhance': async (_req, _u, body) => {
      const content = String(body.body || '').trim();
      if (!content) throw new Error('正文为空，无法增强可读性');
      const title = String(body.title || '').trim();
      const realMaterial = String(body.realMaterial || '').trim().slice(0, 1200);
      const r = await callAI(C.AI_PROMPTS.enhanceReadability({ title, body: content, realMaterial }), body.model, 16384, undefined, undefined, 0.78);
      return { ok: true, text: stripFence(r.text), model: r.model, usage: r.usage, truncated: !!r.truncated };
    },
    'POST /api/ai/plan-images': async (_req, _u, body) => {
      const content = String(body.body || '').trim();
      if (!content) throw new Error('请先写好或生成正文，再策划配图');
      const title = String(body.title || '').trim();
      const count = Math.max(1, Math.min(4, Number(body.count) || 3));
      const style = String(body.style || 'raw_photo').trim();
      const r = await callAI(C.AI_PROMPTS.planImages({ title, body: content, count, style }), body.model, 6144, undefined, undefined, 0.65);
      const text = stripFence(r.text);
      const items = C.parseImagePlan(text);
      if (!items.length) throw new Error('未能解析出配图方案，请点一次重试');
      return { ok: true, items, text, model: r.model, usage: r.usage };
    },
    'POST /api/ai/draft': async (_req, _u, body) => {
      const category = String(body.category || '随笔').trim();
      const inspiration = String(body.inspiration || '').trim();
      if (!inspiration) throw new Error('请先写下你的灵感');
      await loadPosts();
      const words = { short: '800~1100 字', medium: '1300~1800 字', long: '2000~2600 字' }[body.length] || '1300~1800 字';
      const slugs = Array.isArray(body.slugs) ? body.slugs.map(s => String(s).trim()).filter(Boolean) : [];
      const samples = C.collectStyleSamples(category, 3, slugs);
      const sampleText = samples.length
        ? samples.map((s, i) => `【样本 ${i + 1}】\n标题：${s.title}\n摘要：${s.description}\n正文：\n${s.excerpt}`).join('\n\n---\n\n')
        : '（暂无可参考的已发布文章，请按「星星点灯」博客一贯的随笔口吻写：第一人称、从具体小事起笔、短段落、层层反问推进、结尾留温度）';
      const topicContext = C.buildTopicContext(body);
      const tone = C.DRAFT_TONE_STYLES[body.tone] ? body.tone : 'default';
      const style = C.DRAFT_TONE_STYLES[tone];
      const warmRef = tone === 'warm' ? C.warmReferenceText() : '';
      const warmBlock = warmRef
        ? `\n\n---\n\n【暖心语感范本：本博客第一篇《灯亮了，故事就从这里开始》】\n${warmRef}\n（重点体会它的标题气质、短句节奏、温和的小标题与祝愿式收尾；严禁照搬其中「灯」「星光」「长夜」「茶」等具体意象与句子，必须换成贴合本次灵感的新意象）`
        : '';
      const realMaterial = String(body.realMaterial || '').trim().slice(0, 1200);
      const realBlock = realMaterial ? `\n\n【🌶 作者亲历真料 / 真实细节（最高优先级！必须当作核心血肉自然融进开头或关键段落，绝不要编造假茶馆朋友）】\n${realMaterial}` : '';
      const prompt = `你要为个人博客「星星点灯」写一篇「${category}」分类的新文章。\n\n我的灵感是：\n${inspiration}${realBlock}${topicContext}\n\n下面是已发布的文章原文（由你指定或按该分类自动挑选），${style.sampleNote}\n\n${sampleText}${warmBlock}\n\n写作与可读性要求：\n- 开头前 3 句直接进入具体画面、反差或真实感受，绝不先绕弯铺垫大道理，也严禁编造“我和同行在老茶馆喝酽茶”这类一眼假的 AI 虚构寒暄\n- 手机端短段呼吸排版：每段严格 1～3 句话（约 25～85 字），关键句单独成行，绝对不要写 140 字以上的大砖头段落\n- 第一人称「我」，说人话、算细账，像和老朋友聊天，克制、真诚、有画面感；不堆纸面大词、不写空洞口号和 AI 腔${style.extra}\n- 用 2~4 个 ## 小标题分层，每 250~350 字设一处 **核心金句加粗** 或 > 短引用锚点，结尾留一句让人有共鸣、想接话的余味\n- 篇幅 ${words}，有具体细节，不要车轱辘重复同一个道理\n- 严格按下面格式输出，不要任何解释或代码块：\n标题：${style.titleHint}\n网址：<2~4 个英文小写单词，用 - 连接，贴合标题做网址，如 first-light>\n摘要：<一句话概括，30~60 字>\n---\n<正文 Markdown，从第一段开始，不要重复标题，不要写 frontmatter>`;
      const r = await callAI(prompt, body.model, 16384, style.system);
      const text = stripFence(r.text);
      const m = text.match(/^标题[：:]\s*(.+)\n网址[：:]\s*(.+)\n摘要[：:]\s*([\s\S]*?)\n-{3,}\n([\s\S]+)$/);
      let title, description, article, slug = '';
      if (m) {
        title = m[1].trim(); slug = C.cleanEnglishSlug(m[2]);
        description = m[3].trim().replace(/\s*\n\s*/g, ' '); article = m[4].trim();
      } else {
        const tm = text.match(/^标题[：:]\s*(.+)$/m), sm = text.match(/^网址[：:]\s*(.+)$/m), dm = text.match(/^摘要[：:]\s*(.+)$/m);
        title = tm ? tm[1].trim() : `${category} · ${inspiration.slice(0, 24)}`;
        slug = sm ? C.cleanEnglishSlug(sm[1]) : '';
        description = dm ? dm[1].trim() : '';
        article = text.replace(/^标题[：:].*\n?/m, '').replace(/^网址[：:].*\n?/m, '').replace(/^摘要[：:].*\n?/m, '').replace(/^-{3,}\s*\n?/m, '').trim();
      }
      if (slug) slug = C.uniqueSlug(slug, '', await loadPosts());
      return { ok: true, model: r.model, category, tone, title, slug, description, body: article, text, sampleCount: samples.length, manual: !!slugs.length, usage: r.usage };
    },
  };

  window.GH_API = async function (path, data) {
    const [method, ...rest] = path.split(' ');
    const full = rest.join(' ');
    const urlPath = full.split('?')[0];
    const urlObj = new URL(full.startsWith('/') ? 'http://localhost' + full : full);
    const key = `${method} ${urlPath}`;
    const fn = routes[key];
    if (!fn) throw new Error('网页版暂不支持：' + key);
    return await fn(null, urlObj, data === undefined ? {} : data);
  };
  window.GH_STATE = {
    get cfg() { return cfg; },
    saveCfg,
    clearCache() { treeCache = postsCache = postsFullCache = null; },
    getPosts() { return postsCache; },
  };
})();
