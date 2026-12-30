/* ============================================================================
 * 星星点灯发布器 · 批量成文（一次生成 N 篇）模块 (B-1 ~ B-4)
 * - 模式 A（多选题）/ 模式 C（一题多人格·框架）/ 模式 B（一题多角度）× 多选平台
 * - 预览清单 + 题目相似度检测 + 额度预估/自动截断 + 串行队列/重试/暂停/断点续跑
 * - 集中审阅（筛选/快捷键/再写一版/多平台矩阵）+ 批量存草稿 + 单 Commit 批量发布 + 错峰发布 + ZIP 导出
 * ========================================================================== */
(function () {
  const LS_BATCHES = 'bp_batches_v1';
  const LS_BATCH_CFG = 'bp_batch_cfg_v1';
  const KEEP_DAYS = 30;

  function loadJson(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (_) { return fb; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }

  const bState = {
    batches: loadJson(LS_BATCHES, []),
    cfg: Object.assign({ maxCount: 20 }, loadJson(LS_BATCH_CFG, {})),
    activeBatchId: null,
    draftItems: [], // 预览清单项
    mode: 'A', // A | C | B
    running: false,
    paused: false,
    cancelled: false,
    reviewFilter: 'all', // all | failed | unreviewed | high_ai
    reviewIdx: 0,
    reviewPlTab: 'blog',
  };

  // 自动清理超过 30 天的本地批次
  (function pruneOldBatches() {
    const cutoff = Date.now() - KEEP_DAYS * 86400 * 1000;
    const before = bState.batches.length;
    bState.batches = bState.batches.filter(b => (b.createdAt || Date.now()) >= cutoff);
    if (bState.batches.length !== before) saveJson(LS_BATCHES, bState.batches);
  })();

  function saveBatches() { saveJson(LS_BATCHES, bState.batches.slice(0, 30)); }
  function saveBatchCfg() { saveJson(LS_BATCH_CFG, bState.cfg); }
  function getActiveBatch() { return bState.batches.find(b => b.id === bState.activeBatchId) || null; }

  // ---------------- 工具函数：相似度、slug 去重、纯 JS ZIP 打包 ----------------
  function textBigrams(s) {
    const clean = String(s || '').replace(/[\s\p{P}]/gu, '').toLowerCase();
    const set = new Set();
    for (let i = 0; i < clean.length - 1; i++) set.add(clean.slice(i, i + 2));
    if (!set.size && clean) set.add(clean);
    return set;
  }
  function calcSimilarity(a, b) {
    const sa = textBigrams(a), sb = textBigrams(b);
    if (!sa.size || !sb.size) return 0;
    let inter = 0;
    sa.forEach(x => { if (sb.has(x)) inter++; });
    return inter / (sa.size + sb.size - inter);
  }
  function findSimilarFlags(items) {
    const flags = new Array(items.length).fill(false);
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (calcSimilarity(items[i].topic, items[j].topic) >= 0.45) {
          flags[i] = true; flags[j] = true;
        }
      }
    }
    return flags;
  }

  function makeUniqueSlug(title, usedSet) {
    const existing = new Set((state.info?.posts || []).map(p => p.slug));
    usedSet.forEach(s => existing.add(s));
    let base = (title || 'post').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    if (!base || /[\u4e00-\u9fa5]/.test(base)) {
      base = 'batch-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6);
    }
    let slug = base, n = 2;
    while (existing.has(slug)) { slug = `${base}-${n++}`; }
    usedSet.add(slug);
    return slug;
  }

  // 零依赖纯 JS ZIP (Store) 打包器，支持 UTF-8 中文路径
  function buildZipBlob(files) {
    const enc = new TextEncoder();
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[i] = c >>> 0;
    }
    const crc32 = (u8) => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };
    const localParts = [], centralParts = [];
    let offset = 0;
    files.forEach(({ path, content }) => {
      const nameBytes = enc.encode(path);
      const dataBytes = enc.encode(content);
      const crc = crc32(dataBytes);
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // store
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);
      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    });
    const cdSize = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  // ---------------- GitHub 单 Commit 多文件批量提交（仅触发 1 次部署） ----------------
  async function ghCommitMultipleFiles(fileEntries, commitMessage) {
    const c = window.GH_STATE?.cfg;
    if (!c?.token || !c?.owner || !c?.repo) throw new Error('请先在设置里配置 GitHub 令牌');
    const branch = c.branch || 'main';
    const headers = {
      Authorization: `Bearer ${c.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };
    const baseUrl = `https://api.github.com/repos/${c.owner}/${c.repo}`;
    const req = async (url, opt = {}) => {
      const r = await fetch(url, { ...opt, headers: { ...headers, ...(opt.headers || {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || `GitHub API 错误 (${r.status})`);
      return j;
    };

    // 1. 获取分支 HEAD commit 与 tree SHA
    const ref = await req(`${baseUrl}/git/ref/heads/${encodeURIComponent(branch)}`);
    const headSha = ref.object.sha;
    const headCommit = await req(`${baseUrl}/git/commits/${headSha}`);
    const baseTreeSha = headCommit.tree.sha;

    // 2. 为每个文件创建 blob
    const treeItems = [];
    for (const f of fileEntries) {
      const bytes = new TextEncoder().encode(f.content);
      let bin = '';
      bytes.forEach(b => { bin += String.fromCharCode(b); });
      const blob = await req(`${baseUrl}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: btoa(bin), encoding: 'base64' }),
      });
      treeItems.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    // 3. 创建新 tree & 新 commit & 移动分支引用（仅 1 次 commit！）
    const newTree = await req(`${baseUrl}/git/trees`, {
      method: 'POST',
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems }),
    });
    const newCommit = await req(`${baseUrl}/git/commits`, {
      method: 'POST',
      body: JSON.stringify({ message: commitMessage, tree: newTree.sha, parents: [headSha] }),
    });
    await req(`${baseUrl}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    });
    if (window.GH_STATE?.clearCache) window.GH_STATE.clearCache();
    return newCommit.sha;
  }

  // ---------------- 读取可用人格 / 框架 / 平台列表 ----------------
  function getPersonasList() {
    const built = [
      { id: 'builtin_laojianghu', emoji: '🧓', name: '老江湖' },
      { id: 'builtin_dushe', emoji: '🔪', name: '毒舌评论员' },
      { id: 'builtin_dajie', emoji: '🏠', name: '邻家大姐' },
      { id: 'builtin_ligong', emoji: '🧪', name: '理工冷静派' },
      { id: 'builtin_duanzi', emoji: '😄', name: '段子手' },
      { id: 'builtin_story', emoji: '📖', name: '讲故事的人' },
    ];
    const custom = loadJson('bp_personas_custom_v1', []);
    return [...built, ...custom];
  }
  function getFrameworksList() {
    const raw = window.BP_FRAMEWORK_PACKS?.raw?.frameworks || window.BP_FRAMEWORKS || [];
    return raw.map(f => ({ id: f.id, label: `${f.no || ''} ${f.name || f.id}`.trim() }));
  }
  function getPlatformsList() {
    const base = [
      { id: 'blog', name: '博客（现有）', emoji: '📝', cat: '图文长文' },
      { id: 'wechat', name: '微信公众号', emoji: '💬', cat: '图文长文' },
      { id: 'zhihu', name: '知乎', emoji: '🧠', cat: '图文长文' },
      { id: 'toutiao', name: '今日头条', emoji: '📰', cat: '图文长文' },
      { id: 'baijiahao', name: '百家号', emoji: '🔎', cat: '图文长文' },
      { id: 'jianshu', name: '简书', emoji: '✒️', cat: '图文长文' },
      { id: 'xiaohongshu', name: '小红书', emoji: '📕', cat: '图文种草/短帖' },
      { id: 'weibo', name: '微博', emoji: '🔥', cat: '图文种草/短帖' },
      { id: 'jike', name: '即刻', emoji: '💛', cat: '图文种草/短帖' },
      { id: 'douban', name: '豆瓣', emoji: '🌱', cat: '图文种草/短帖' },
      { id: 'moments', name: '朋友圈/私域', emoji: '🌟', cat: '图文种草/短帖' },
      { id: 'douyin', name: '抖音', emoji: '🎵', cat: '短视频口播' },
      { id: 'kuaishou', name: '快手', emoji: '⚡', cat: '短视频口播' },
      { id: 'channels', name: '视频号', emoji: '📹', cat: '短视频口播' },
      { id: 'bilibili_video', name: 'B站脚本', emoji: '📺', cat: '短视频口播' },
      { id: 'bilibili_article', name: 'B站专栏', emoji: '📘', cat: '其他' },
      { id: 'plaintext', name: '通用纯文本', emoji: '📄', cat: '其他' },
    ];
    const custom = loadJson('bp_platforms_custom_v1', {});
    const map = new Map(base.map(p => [p.id, { ...p, ...(custom[p.id] || {}) }]));
    Object.values(custom).forEach(p => { if (p?.id && !map.has(p.id)) map.set(p.id, p); });
    return [...map.values()];
  }

  function getRemainingQuota() {
    try {
      const m = state.aiModel || window.GH_STATE?.cfg?.aiModel || 'gemini-3.5-flash-lite';
      const u = window.BP_CORE?.aiUsage?.(m);
      if (u && typeof u.dayLeft === 'number') return u.dayLeft;
      const fm = state.ai?.models?.find(x => x.id === m);
      if (fm?.usage?.dayLeft != null) return fm.usage.dayLeft;
    } catch (_) {}
    return null;
  }

  // ---------------- 顶栏常驻进度胶囊 + 断点续跑提示 ----------------
  function updateTopProgressBar() {
    let pill = $('#batchTopProg');
    const hdr = $('header');
    if (!pill && hdr) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'batchTopProg';
      pill.className = 'badge batch-top-prog';
      pill.style.display = 'none';
      pill.onclick = () => openBatchModal('queue');
      const gitBadge = $('#gitBadge');
      if (gitBadge) hdr.insertBefore(pill, gitBadge);
      else hdr.appendChild(pill);
    }
    if (!pill) return;
    const b = getActiveBatch();
    if (!b) { pill.style.display = 'none'; return; }
    const total = b.items.length;
    const done = b.items.filter(x => x.status === 'done').length;
    const failed = b.items.filter(x => x.status === 'failed').length;
    const pending = b.items.filter(x => x.status === 'queued' || x.status === 'writing').length;
    if (bState.running && !bState.paused) {
      const etaMin = Math.max(1, Math.ceil(pending * 0.45));
      pill.style.display = '';
      pill.className = 'badge warn batch-top-prog';
      pill.textContent = `📚 批量 ${done}/${total} · 约剩 ${etaMin} 分`;
    } else if (bState.paused || (pending > 0 && done > 0)) {
      pill.style.display = '';
      pill.className = 'badge warn batch-top-prog';
      pill.textContent = `⏸ 批量已暂停 ${done}/${total}`;
    } else if (done > 0 && total > 0) {
      pill.style.display = '';
      pill.className = 'badge ok batch-top-prog';
      pill.textContent = `📚 批量完成 ${done}/${total}${failed ? ` (失败${failed})` : ''}`;
    } else {
      pill.style.display = 'none';
    }
  }

  // ---------------- 弹窗 DOM 构建 ----------------
  function ensureBatchDom() {
    if ($('#batchModal')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
<div class="modal" id="batchModal"><div class="box" style="max-width:1120px;width:96vw">
  <div class="hd">
    <span>📚 批量成文 · 一次生成 N 篇（默认全存草稿 · 单 Commit 批量发布）</span>
    <div class="sp"></div>
    <button type="button" id="btnBatchMin" title="最小化并在后台继续运行">🗕 后台运行</button>
    <button type="button" onclick="closeModal('batchModal')">关闭</button>
  </div>
  <div class="bd" style="display:grid;gap:12px;max-height:85vh;overflow:auto">
    <div class="pm-tabs" id="batchTabs">
      <button type="button" class="on" data-btab="setup">1. 配置来源与参数</button>
      <button type="button" data-btab="preview">2. 预览清单与额度</button>
      <button type="button" data-btab="queue">3. 生成队列与进度</button>
      <button type="button" data-btab="review">4. 审阅与批量发布</button>
      <button type="button" data-btab="history">🕒 批次历史</button>
    </div>

    <!-- Step 1: 配置来源与参数 -->
    <div class="b-pane" data-bpane="setup" style="display:grid;gap:12px">
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="topic-tag on" data-bmode="A">📋 模式 A：多选题（一行一篇 / 灵感库 / 热点）</button>
        <button type="button" class="topic-tag" data-bmode="C">🎭 模式 C：一题多人格 / 多框架对比</button>
        <button type="button" class="topic-tag" data-bmode="B">🔀 模式 B：一题拆 N 个不重复角度</button>
        <div class="sp"></div>
        <label style="margin:0;display:flex;align-items:center;gap:5px">单次上限<input id="bMaxCount" type="number" min="1" max="100" style="width:62px;padding:3px 6px" value="20">篇</label>
      </div>

      <!-- 模式 A -->
      <div id="bModeA" class="b-card">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:6px">
          <b>粘贴多个选题（一行一篇）</b>
          <button type="button" id="btnBImportIdeas">⭐ 从灵感库导入</button>
          <button type="button" id="btnBImportHot">🔥 导入当前热点/选题</button>
          <div class="sp"></div>
          <span class="hint" id="bModeACount">已输入 0 条</span>
        </div>
        <textarea id="bTopicsInput" rows="6" placeholder="每行一个选题，例如：&#10;为什么实体店越来越难留住回头客&#10;普通人做自媒体最容易踩的 3 个坑&#10;月薪八千如何攒下第一桶金"></textarea>
      </div>

      <!-- 模式 C -->
      <div id="bModeC" class="b-card" style="display:none">
        <div style="margin-bottom:8px">
          <label>核心选题（用不同人格/框架各写一篇，横向对比挑最好的）</label>
          <input id="bModeCTopic" placeholder="如：AI 时代普通人最值钱的能力是什么">
        </div>
        <div style="margin-bottom:8px">
          <label>勾选参与对比的人格（可多选）</label>
          <div class="topic-tags" id="bModeCPersonas"></div>
        </div>
        <div>
          <label>可选：同时叠加多选框架（不选则使用下方全局框架设置）</label>
          <div class="topic-tags" id="bModeCFrameworks"></div>
        </div>
      </div>

      <!-- 模式 B -->
      <div id="bModeB" class="b-card" style="display:none">
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <input id="bModeBTopic" style="flex:1;min-width:240px" placeholder="输入一个大话题，如：2026 年普通人副业避坑指南">
          <label style="margin:0;white-space:nowrap">拆角度数 N：</label>
          <input id="bModeBN" type="number" min="2" max="20" value="6" style="width:64px">
          <button type="button" class="pri" id="btnBSplitAngles">✨ AI 拆 N 个角度（耗 1 次额度）</button>
        </div>
        <label>拆出的角度清单（一行一个，可直接增删改）</label>
        <textarea id="bModeBAngles" rows="6" placeholder="点上方按钮让 AI 拆解，或手动输入多个角度…"></textarea>
      </div>

      <!-- 全局批量参数 -->
      <div class="b-card">
        <div class="pm-sec-title">批量参数（全局生效，预览清单中仍可逐篇覆盖）</div>
        <div class="fr-grid">
          <div class="c3"><label>文章分类</label><input id="bCat" value="随笔" placeholder="如 随笔 / 商业"></div>
          <div class="c3"><label>人格分配策略</label>
            <select id="bPersonaPolicy">
              <option value="fixed">固定当前人格</option>
              <option value="rotate">轮换内置+我的人格</option>
              <option value="random">随机分配人格</option>
              <option value="none">不使用特定人格</option>
            </select>
          </div>
          <div class="c3"><label>框架分配策略</label>
            <select id="bFramePolicy">
              <option value="none">不指定框架（自由发挥）</option>
              <option value="rotate">轮换十大框架</option>
              <option value="fixed">固定某个框架…</option>
            </select>
          </div>
          <div class="c3"><label>字数档位</label>
            <select id="bLength">
              <option value="800-1200字">精炼版 (800-1200字)</option>
              <option value="1200-2000字" selected>标准版 (1200-2000字)</option>
              <option value="2000-3000字">深度版 (2000-3000字)</option>
            </select>
          </div>
        </div>
        <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:8px">
          <select id="bFixedFrameSel" style="display:none;width:auto"></select>
          <label style="margin:0;display:flex;align-items:center;gap:5px;color:var(--text);cursor:pointer"><input type="checkbox" id="bGenMeta" checked style="width:auto"> 自动生成标题 / 摘要 / 标签（同一次调用，不额外耗额度）</label>
          <label style="margin:0;display:flex;align-items:center;gap:5px;color:var(--text);cursor:pointer"><input type="checkbox" id="bDeaiOn" checked style="width:auto"> 默认开启去 AI 味 + 多样性开头防重复</label>
        </div>
        <div style="margin-top:10px">
          <label>目标平台（多选：默认勾选博客；多选其他平台将同时生成对应平台版本）</label>
          <div class="topic-tags" id="bPlatformChecks"></div>
        </div>
      </div>

      <div class="row" style="justify-content:flex-end;gap:8px">
        <button type="button" class="pri" id="btnBBuildPreview">下一步：生成预览清单 →</button>
      </div>
    </div>

    <!-- Step 2: 预览清单 -->
    <div class="b-pane" data-bpane="preview" style="display:none;gap:10px">
      <div class="fp-bar" id="bPreviewSummary"></div>
      <div style="overflow:auto;max-height:46vh;border:1px solid var(--line);border-radius:10px">
        <table class="b-table">
          <thead><tr><th style="width:42px">#</th><th>题目 / 角度（可直接编辑）</th><th style="width:140px">人格</th><th style="width:150px">框架</th><th style="width:130px">平台</th><th style="width:110px">操作</th></tr></thead>
          <tbody id="bPreviewBody"></tbody>
        </table>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" id="btnBBackSetup">← 返回修改来源</button>
        <button type="button" id="btnBTruncateQuota" style="display:none" class="danger">✂ 自动截断到额度内</button>
        <div class="sp"></div>
        <button type="button" class="pri" id="btnBStartRun">🚀 确认并开始批量生成（默认进草稿）</button>
      </div>
    </div>

    <!-- Step 3: 生成队列与进度 -->
    <div class="b-pane" data-bpane="queue" style="display:none;gap:10px">
      <div class="fp-bar" id="bQueueSummary"></div>
      <div class="tts-prog-wrap"><div class="tts-prog-bar" id="bQueueProgBar"></div></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="pri" id="btnBPauseResume">⏸ 暂停</button>
        <button type="button" class="danger" id="btnBCancelRun">⏹ 取消剩余</button>
        <button type="button" id="btnBRetryFailed">↺ 重跑全部失败项</button>
        <div class="sp"></div>
        <button type="button" class="pri" id="btnBGoReview">进入审阅与发布 →</button>
      </div>
      <div id="bQueueList" style="display:grid;gap:6px;max-height:48vh;overflow:auto"></div>
    </div>

    <!-- Step 4: 集中审阅与批量发布 -->
    <div class="b-pane" data-bpane="review" style="display:none;gap:10px">
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="topic-tag on" data-bfilter="all">全部</button>
        <button type="button" class="topic-tag" data-bfilter="unreviewed">未审阅</button>
        <button type="button" class="topic-tag" data-bfilter="failed">仅看失败</button>
        <button type="button" class="topic-tag" data-bfilter="high_ai">AI味偏高(≥40)</button>
        <div class="sp"></div>
        <span class="hint">快捷键：A 通过 · R 重写 · J/K 切换</span>
      </div>
      <div class="s5-two" style="min-height:400px">
        <div class="s5-left" id="bReviewList"></div>
        <div class="s5-right" id="bReviewDetail"></div>
      </div>
      <div class="b-card" style="background:#f8faff">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <label style="margin:0;display:flex;align-items:center;gap:5px;color:var(--text);cursor:pointer"><input type="checkbox" id="bRevSelAll" style="width:auto"> 全选已完成</label>
          <button type="button" id="btnBBatchCat">🏷 批量改分类</button>
          <button type="button" id="btnBBatchDel" class="danger">🗑 批量删除</button>
          <button type="button" id="btnBBatchZip">📦 打包导出各平台 ZIP</button>
          <div class="sp"></div>
          <label style="margin:0;display:flex;align-items:center;gap:5px;color:var(--text);cursor:pointer" title="可选：自动按天顺延写入每篇发布日期"><input type="checkbox" id="bStaggerOn" style="width:auto"> 错峰发布</label>
          <input id="bStaggerStart" type="date" style="display:none;width:auto;padding:3px 6px">
          <input id="bStaggerPerDay" type="number" min="1" max="10" value="2" style="display:none;width:54px;padding:3px 6px" title="每天发布篇数">
          <button type="button" id="btnBBatchDraft" title="把勾选文章批量存入浏览器草稿/仓库草稿">💾 批量存草稿</button>
          <button type="button" class="pri" id="btnBBatchPublish" title="合并为 1 次 GitHub Commit，仅触发 1 次部署">🚀 批量发布（单 Commit）</button>
        </div>
      </div>
    </div>

    <!-- Step 5: 批次历史 -->
    <div class="b-pane" data-bpane="history" style="display:none;gap:8px">
      <div class="row" style="gap:8px">
        <span class="hint">本地保留最近 30 天内的全部批次（Token/Key 不写入批次数据）。</span>
        <div class="sp"></div>
        <button type="button" class="danger" id="btnBClearHistory">清空历史</button>
      </div>
      <div id="bHistoryList" style="display:grid;gap:8px"></div>
    </div>
  </div>
</div></div>`;
    document.body.appendChild(wrap);
    bindBatchEvents();
  }

  // ---------------- 界面渲染与切换 ----------------
  function switchBatchTab(tab) {
    $('#batchTabs')?.querySelectorAll('[data-btab]').forEach(b => b.classList.toggle('on', b.dataset.btab === tab));
    $('#batchModal')?.querySelectorAll('[data-bpane]').forEach(p => { p.style.display = p.dataset.bpane === tab ? 'grid' : 'none'; });
    if (tab === 'preview') renderPreviewTable();
    if (tab === 'queue') renderQueueView();
    if (tab === 'review') renderReviewView();
    if (tab === 'history') renderHistoryView();
  }

  function renderSetupControls() {
    $('#bMaxCount').value = bState.cfg.maxCount || 20;
    const personas = getPersonasList();
    $('#bModeCPersonas').innerHTML = personas.map(p =>
      `<label class="mp-chk"><input type="checkbox" class="bc-p-cb" value="${esc(p.id)}" ${p.id.startsWith('builtin_') ? 'checked' : ''} style="width:auto"> ${esc(p.emoji || '🎭')} ${esc(p.name)}</label>`
    ).join('');
    const frames = getFrameworksList();
    $('#bModeCFrameworks').innerHTML = frames.map(f =>
      `<label class="mp-chk"><input type="checkbox" class="bc-f-cb" value="${esc(f.id)}" style="width:auto"> ${esc(f.label)}</label>`
    ).join('');
    $('#bFixedFrameSel').innerHTML = frames.map(f => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join('');
    const plats = getPlatformsList();
    $('#bPlatformChecks').innerHTML = plats.map(p =>
      `<label class="mp-chk"><input type="checkbox" class="b-pl-cb" value="${esc(p.id)}" ${p.id === 'blog' ? 'checked' : ''} style="width:auto"> ${esc(p.emoji || '📱')} ${esc(p.name)}</label>`
    ).join('');
    updateModeACount();
  }

  function updateModeACount() {
    const lines = ($('#bTopicsInput')?.value || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if ($('#bModeACount')) $('#bModeACount').textContent = `已输入 ${lines.length} 条`;
  }

  function buildPreviewList() {
    const maxN = Math.max(1, Number($('#bMaxCount').value) || 20);
    bState.cfg.maxCount = maxN; saveBatchCfg();
    const cat = $('#bCat').value.trim() || '随笔';
    const pPolicy = $('#bPersonaPolicy').value;
    const fPolicy = $('#bFramePolicy').value;
    const fixedFrame = $('#bFixedFrameSel').value;
    const platforms = [...document.querySelectorAll('.b-pl-cb:checked')].map(x => x.value);
    if (!platforms.length) platforms.push('blog');
    const personas = getPersonasList();
    const frames = getFrameworksList();
    const curPersonaId = window.BP_PERSONA?.getCurPersona?.()?.id || 'builtin_laojianghu';

    const pickPersona = (idx) => {
      if (pPolicy === 'none') return 'none';
      if (pPolicy === 'fixed') return curPersonaId;
      if (pPolicy === 'rotate') return personas[idx % personas.length]?.id || curPersonaId;
      return personas[Math.floor(Math.random() * personas.length)]?.id || curPersonaId;
    };
    const pickFrame = (idx) => {
      if (fPolicy === 'none' || !frames.length) return '';
      if (fPolicy === 'fixed') return fixedFrame || frames[0].id;
      return frames[idx % frames.length].id;
    };

    const rawList = [];
    if (bState.mode === 'A') {
      const lines = ($('#bTopicsInput').value || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (!lines.length) return toast('请先输入至少 1 个选题（一行一篇）', 'err');
      lines.slice(0, maxN).forEach((t, i) => {
        rawList.push({ id: 'it_' + i + '_' + Date.now().toString(36), topic: t, personaId: pickPersona(i), frameworkId: pickFrame(i), platforms: [...platforms], cat });
      });
    } else if (bState.mode === 'C') {
      const topic = $('#bModeCTopic').value.trim();
      if (!topic) return toast('请输入核心选题', 'err');
      const pIds = [...document.querySelectorAll('.bc-p-cb:checked')].map(x => x.value);
      const fIds = [...document.querySelectorAll('.bc-f-cb:checked')].map(x => x.value);
      if (!pIds.length && !fIds.length) return toast('请至少勾选 1 个人格或 1 个框架', 'err');
      const ps = pIds.length ? pIds : [curPersonaId];
      const fs = fIds.length ? fIds : [fPolicy === 'fixed' ? fixedFrame : ''];
      let idx = 0;
      ps.forEach(pid => {
        fs.forEach(fid => {
          if (rawList.length < maxN) {
            rawList.push({ id: 'it_' + (idx++) + '_' + Date.now().toString(36), topic, personaId: pid, frameworkId: fid, platforms: [...platforms], cat });
          }
        });
      });
    } else if (bState.mode === 'B') {
      const angles = ($('#bModeBAngles').value || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
      if (!angles.length) return toast('请先点「AI 拆角度」或手动输入多个角度', 'err');
      angles.slice(0, maxN).forEach((t, i) => {
        rawList.push({ id: 'it_' + i + '_' + Date.now().toString(36), topic: t, personaId: pickPersona(i), frameworkId: pickFrame(i), platforms: [...platforms], cat });
      });
    }

    bState.draftItems = rawList;
    switchBatchTab('preview');
  }

  function renderPreviewTable() {
    const items = bState.draftItems;
    const personas = getPersonasList();
    const frames = getFrameworksList();
    const plats = getPlatformsList();
    const simFlags = findSimilarFlags(items);

    const extraPlPerItem = items.reduce((s, x) => s + Math.max(0, (x.platforms?.length || 1) - 1), 0);
    const estCalls = items.length + extraPlPerItem;
    const left = getRemainingQuota();
    const etaMin = Math.max(1, Math.ceil(estCalls * 0.45));
    const overQuota = left != null && estCalls > left;

    const sum = $('#bPreviewSummary');
    sum.className = 'fp-bar ' + (overQuota ? 'warn' : 'ok');
    sum.innerHTML = `总篇数：<b>${items.length}</b> 篇 · 预计调用：<b>${estCalls}</b> 次 · 今日剩余额度：<b>${left != null ? left + ' 次' : '未配置/不限'}</b> · 预计耗时：<b>约 ${etaMin} 分钟</b>${overQuota ? ' · <b style="color:#b91c1c">⚠ 超出今日剩余额度！</b>' : ''}`;
    $('#btnBTruncateQuota').style.display = overQuota ? '' : 'none';

    $('#bPreviewBody').innerHTML = items.map((it, i) => `
      <tr class="${simFlags[i] ? 'b-sim-warn' : ''}">
        <td>${i + 1}${simFlags[i] ? '<span title="与其他选题疑似重复，建议修改">⚠</span>' : ''}</td>
        <td><input data-bi="${i}" data-bk="topic" value="${esc(it.topic)}" style="width:100%;padding:4px 7px;font-size:12.5px"></td>
        <td><select data-bi="${i}" data-bk="personaId" style="width:100%;padding:4px 6px;font-size:12px">
          <option value="none" ${it.personaId === 'none' ? 'selected' : ''}>默认</option>
          ${personas.map(p => `<option value="${esc(p.id)}" ${it.personaId === p.id ? 'selected' : ''}>${esc(p.emoji || '')} ${esc(p.name)}</option>`).join('')}
        </select></td>
        <td><select data-bi="${i}" data-bk="frameworkId" style="width:100%;padding:4px 6px;font-size:12px">
          <option value="">不指定</option>
          ${frames.map(f => `<option value="${esc(f.id)}" ${it.frameworkId === f.id ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}
        </select></td>
        <td style="font-size:11.5px">${(it.platforms || ['blog']).map(id => plats.find(p => p.id === id)?.name || id).join('、')}</td>
        <td>
          <button type="button" data-bop="up" data-bi="${i}" style="padding:2px 6px">↑</button>
          <button type="button" data-bop="down" data-bi="${i}" style="padding:2px 6px">↓</button>
          <button type="button" class="danger" data-bop="del" data-bi="${i}" style="padding:2px 6px">×</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="6" class="empty">清单为空，请返回添加选题</td></tr>';

    $('#bPreviewBody').querySelectorAll('[data-bk]').forEach(el => {
      el.onchange = () => { items[+el.dataset.bi][el.dataset.bk] = el.value; if (el.dataset.bk === 'topic') renderPreviewTable(); };
    });
    $('#bPreviewBody').querySelectorAll('[data-bop]').forEach(btn => {
      btn.onclick = () => {
        const i = +btn.dataset.bi, op = btn.dataset.bop;
        if (op === 'del') items.splice(i, 1);
        if (op === 'up' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
        if (op === 'down' && i < items.length - 1) [items[i], items[i + 1]] = [items[i + 1], items[i]];
        renderPreviewTable();
      };
    });
  }

  // ---------------- 核心队列执行引擎（串行 + 退避重试 + 多样性 + 额度保护 + 断点续跑） ----------------
  async function generateSingleBatchItem(batch, item, prevOpeners) {
    const personas = getPersonasList();
    const frames = getFrameworksList();
    const plats = getPlatformsList();
    const pObj = personas.find(p => p.id === item.personaId);
    const fObj = frames.find(f => f.id === item.frameworkId);
    const primaryPlId = (item.platforms && item.platforms[0]) || 'blog';
    const plObj = plats.find(p => p.id === primaryPlId) || plats[0];

    const pDesc = pObj
      ? (pObj.rawPrompt ? `【写作人格 · ${pObj.name}】\n${pObj.rawPrompt}` : `【写作人格 · ${pObj.name}】${pObj.tagline || ''}；身份：${pObj.identity || ''}；语气：${pObj.tone || ''}`)
      : '';
    const fDesc = fObj ? `【写作框架】采用「${fObj.label}」的叙事结构与节奏。` : '';
    const diversityRule = prevOpeners.length
      ? `【多样性硬约束】前几篇已用过的开头如下，本篇绝对禁止使用相同或相似的开头句式：\n- ${prevOpeners.slice(-3).join('\n- ')}`
      : '';
    const deaiRule = batch.params.deaiOn
      ? '【去 AI 味】严禁出现「综上所述、总而言之、不可否认、值得一提的是、赋能、底层逻辑、不是…而是…」等 AI 套话，短段大白话，像真人在说话。'
      : '';

    const prompt = `请围绕以下选题写一篇完整文章（目标平台：${plObj?.name || '博客'}，目标字数：${batch.params.length || '1200-2000字'}，分类：${item.cat || batch.params.cat || '随笔'}）。

【选题/角度】${item.topic}
${pDesc}
${fDesc}
${deaiRule}
${diversityRule}

请严格按以下格式输出（不要输出额外解释）：
TITLE: <吸引人且贴合平台的文章标题>
DESC: <40-80字精炼摘要>
TAGS: <3-5个标签，用中文逗号分隔>
---BODY---
<完整正文 Markdown>`;

    const raw = await window.BP_CORE.callGemini(prompt, {
      model: state.aiModel,
      temperature: 0.88,
      _skipPersonaInject: true,
    });
    if (typeof refreshAiUsage === 'function') await refreshAiUsage();

    const txt = String(raw || '').trim();
    const mTitle = txt.match(/^TITLE:\s*(.+)$/m);
    const mDesc = txt.match(/^DESC:\s*(.+)$/m);
    const mTags = txt.match(/^TAGS:\s*(.+)$/m);
    const bodyIdx = txt.indexOf('---BODY---');
    const body = (bodyIdx >= 0 ? txt.slice(bodyIdx + 10) : txt).trim();
    const title = (mTitle ? mTitle[1].trim() : item.topic.slice(0, 32)).replace(/^["'《]|["'》]$/g, '');
    const desc = mDesc ? mDesc[1].trim() : body.replace(/[#*`>\-\n]+/g, ' ').trim().slice(0, 72);
    const tags = mTags ? mTags[1].split(/[、,，\s]+/).map(x => x.trim()).filter(Boolean).slice(0, 5) : [item.cat || '随笔'];

    const aiScore = window.BP_PERSONA?.analyzeAiFlavor ? window.BP_PERSONA.analyzeAiFlavor(body).score : 0;
    const prevVersion = item.result ? { ...item.result } : null;
    item.result = { title, desc, tags, body, aiScore, prevVersion };
    item.platformVersions = item.platformVersions || {};
    item.platformVersions[primaryPlId] = body;

    // 若勾选了多个额外平台，自动衍生各平台版本
    const extraPlIds = (item.platforms || []).slice(1);
    for (const plId of extraPlIds) {
      if (bState.cancelled) break;
      const targetPl = plats.find(p => p.id === plId);
      if (!targetPl) continue;
      const plPrompt = `请将下面这篇文章改写为「${targetPl.name}」的专属版本，保留核心观点与事实，完全符合该平台长度与排版风格，沿用同一人格。直接输出成品：\n\n标题：${title}\n正文：\n${body}`;
      const plText = await window.BP_CORE.callGemini(plPrompt, { model: state.aiModel, temperature: 0.85, _skipPersonaInject: true });
      if (typeof refreshAiUsage === 'function') await refreshAiUsage();
      item.platformVersions[plId] = String(plText || '').trim();
    }
  }

  async function runBatchQueue(batchId) {
    if (bState.running) return;
    bState.activeBatchId = batchId;
    const batch = getActiveBatch();
    if (!batch) return;
    if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;

    bState.running = true;
    bState.paused = false;
    bState.cancelled = false;
    batch.status = 'running';
    saveBatches();
    renderQueueView();
    updateTopProgressBar();

    const usedSlugs = new Set(batch.items.map(x => x.slug).filter(Boolean));
    const prevOpeners = batch.items
      .filter(x => x.status === 'done' && x.result?.body)
      .map(x => x.result.body.split(/[。！？\n]/)[0].trim().slice(0, 28))
      .filter(Boolean);

    try {
      for (const item of batch.items) {
        if (bState.cancelled) {
          if (item.status === 'queued') item.status = 'cancelled';
          continue;
        }
        if (item.status !== 'queued') continue;

        while (bState.paused && !bState.cancelled) {
          await new Promise(r => setTimeout(r, 400));
        }
        if (bState.cancelled) { item.status = 'cancelled'; continue; }

        // 每篇开始前检查额度，不足自动暂停并保留进度
        const left = getRemainingQuota();
        const need = Math.max(1, item.platforms?.length || 1);
        if (left != null && left < need) {
          bState.paused = true;
          batch.status = 'paused';
          saveBatches();
          renderQueueView();
          updateTopProgressBar();
          toast(`⚠ 剩余额度（${left}）不足以完成下一篇，已自动暂停并保留进度！`, 'err');
          break;
        }

        item.status = 'writing';
        item.error = '';
        saveBatches();
        renderQueueView();
        updateTopProgressBar();

        let ok = false;
        for (let attempt = 0; attempt <= 2; attempt++) {
          try {
            await generateSingleBatchItem(batch, item, prevOpeners);
            item.slug = item.slug || makeUniqueSlug(item.result.title, usedSlugs);
            item.status = 'done';
            item.reviewed = false;
            item.retries = attempt;
            const opener = item.result.body.split(/[。！？\n]/)[0].trim().slice(0, 28);
            if (opener) prevOpeners.push(opener);
            ok = true;
            break;
          } catch (e) {
            item.retries = attempt + 1;
            item.error = e.message || String(e);
            if (/429|限流|quota|rate/i.test(item.error) && attempt < 2) {
              const waitMs = 3000 * Math.pow(2, attempt);
              item.error = `触发限流，${waitMs / 1000}s 后自动重试…`;
              renderQueueView();
              await new Promise(r => setTimeout(r, waitMs));
            } else if (attempt < 2) {
              await new Promise(r => setTimeout(r, 1500));
            }
          }
        }
        if (!ok) item.status = 'failed';
        saveBatches();
        renderQueueView();
        updateTopProgressBar();
      }
    } finally {
      bState.running = false;
      if (!bState.paused) {
        const hasPending = batch.items.some(x => x.status === 'queued');
        batch.status = bState.cancelled ? 'cancelled' : (hasPending ? 'paused' : 'done');
      }
      saveBatches();
      renderQueueView();
      updateTopProgressBar();
      if (batch.status === 'done') {
        const okCnt = batch.items.filter(x => x.status === 'done').length;
        toast(`🎉 批量生成结束：成功 ${okCnt}/${batch.items.length} 篇（均在草稿审阅区）`, 'ok');
      }
    }
  }

  function renderQueueView() {
    const batch = getActiveBatch();
    if (!batch) {
      $('#bQueueSummary').textContent = '当前暂无运行中的批次，请先在步骤 1–2 创建批次。';
      $('#bQueueList').innerHTML = '';
      return;
    }
    const total = batch.items.length;
    const done = batch.items.filter(x => x.status === 'done').length;
    const failed = batch.items.filter(x => x.status === 'failed').length;
    const pct = total ? Math.round(((done + failed) / total) * 100) : 0;
    $('#bQueueProgBar').style.width = pct + '%';
    $('#bQueueSummary').innerHTML = `批次进度：<b>${done}/${total} 完成</b>${failed ? ` · <span style="color:#b91c1c">${failed} 失败</span>` : ''} · 状态：<b>${bState.running ? (bState.paused ? '已暂停' : '正在生成…') : batch.status}</b>`;
    $('#btnBPauseResume').textContent = bState.paused ? '▶ 继续生成' : (bState.running ? '⏸ 暂停' : '▶ 继续未完成');

    const statusBadge = { queued: '⏳ 排队', writing: '✍ 写作中…', done: '✅ 完成', failed: '❌ 失败', skipped: '⏭ 已跳过', cancelled: '⏹ 已取消' };
    $('#bQueueList').innerHTML = batch.items.map((it, i) => `
      <div class="b-q-row">
        <span style="min-width:26px;font-weight:700">#${i + 1}</span>
        <span class="b-st ${it.status}">${statusBadge[it.status] || it.status}</span>
        <div style="flex:1;min-width:0">
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.result?.title || it.topic)}</div>
          ${it.error ? `<div class="hint" style="color:#b91c1c">${esc(it.error)}</div>` : (it.result ? `<div class="hint">${it.result.body.length} 字 · AI味 ${it.result.aiScore}</div>` : '')}
        </div>
        <div class="row" style="gap:4px">
          ${it.status === 'queued' ? `<button type="button" data-qact="skip" data-qi="${i}" style="padding:2px 7px;font-size:12px">跳过</button>` : ''}
          ${(it.status === 'failed' || it.status === 'cancelled' || it.status === 'skipped') ? `<button type="button" data-qact="retry" data-qi="${i}" style="padding:2px 7px;font-size:12px">重试</button>` : ''}
          ${it.status === 'done' ? `<button type="button" data-qact="rewrite" data-qi="${i}" style="padding:2px 7px;font-size:12px">再写一版</button><button type="button" data-qact="view" data-qi="${i}" style="padding:2px 7px;font-size:12px">审阅</button>` : ''}
        </div>
      </div>`).join('');

    $('#bQueueList').querySelectorAll('[data-qact]').forEach(btn => {
      btn.onclick = () => {
        const i = +btn.dataset.qi, act = btn.dataset.qact;
        const it = batch.items[i];
        if (!it) return;
        if (act === 'skip') { it.status = 'skipped'; saveBatches(); renderQueueView(); }
        if (act === 'retry' || act === 'rewrite') {
          it.status = 'queued'; it.error = ''; saveBatches(); renderQueueView();
          if (!bState.running) runBatchQueue(batch.id);
        }
        if (act === 'view') { bState.reviewIdx = i; switchBatchTab('review'); }
      };
    });
  }

  // ---------------- 集中审阅与批量操作 ----------------
  function getFilteredReviewItems(batch) {
    return batch.items.map((it, idx) => ({ it, idx })).filter(({ it }) => {
      if (bState.reviewFilter === 'failed') return it.status === 'failed';
      if (bState.reviewFilter === 'unreviewed') return it.status === 'done' && !it.reviewed;
      if (bState.reviewFilter === 'high_ai') return it.status === 'done' && (it.result?.aiScore || 0) >= 40;
      return true;
    });
  }

  function renderReviewView() {
    const batch = getActiveBatch();
    if (!batch) {
      $('#bReviewList').innerHTML = '<div class="empty">暂无批次可审阅</div>';
      $('#bReviewDetail').innerHTML = '';
      return;
    }
    const list = getFilteredReviewItems(batch);
    $('#bReviewList').innerHTML = list.map(({ it, idx }) => {
      const miss = it.result && (!it.result.title || !it.result.desc || !(it.result.tags?.length));
      return `
        <div class="b-rev-item ${idx === bState.reviewIdx ? 'on' : ''}" data-ri="${idx}">
          <div class="row" style="gap:6px;align-items:center">
            <input type="checkbox" class="b-rev-cb" data-ri="${idx}" ${it.checked ? 'checked' : ''} style="width:auto" onclick="event.stopPropagation()">
            <b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${idx + 1}. ${esc(it.result?.title || it.topic)}</b>
            ${it.reviewed ? '<span style="color:#15803d;font-size:11px">✓已审</span>' : ''}
          </div>
          <div class="hint" style="margin-top:3px">
            ${it.status === 'done' ? `${it.result.body.length}字 · AI味 ${it.result.aiScore}${miss ? ' · ⚠缺元信息' : ''}` : `状态：${it.status}`}
          </div>
        </div>`;
    }).join('') || '<div class="empty">当前筛选下无条目</div>';

    $('#bReviewList').querySelectorAll('.b-rev-item').forEach(el => {
      el.onclick = () => { bState.reviewIdx = +el.dataset.ri; renderReviewView(); };
    });
    $('#bReviewList').querySelectorAll('.b-rev-cb').forEach(cb => {
      cb.onchange = () => { batch.items[+cb.dataset.ri].checked = cb.checked; saveBatches(); };
    });

    const cur = batch.items[bState.reviewIdx];
    if (!cur || !cur.result) {
      $('#bReviewDetail').innerHTML = '<div class="empty">左侧选择一篇已完成的文章开始审阅</div>';
      return;
    }
    const plats = getPlatformsList();
    const plKeys = Object.keys(cur.platformVersions || { blog: cur.result.body });
    if (!plKeys.includes(bState.reviewPlTab)) bState.reviewPlTab = plKeys[0];

    $('#bReviewDetail').innerHTML = `
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button type="button" class="pri" id="btnBRevApprove">✓ 通过 (A)</button>
        <button type="button" id="btnBRevRewrite">↺ 再写一版 (R)</button>
        ${cur.result.prevVersion ? `<button type="button" id="btnBRevRestore">↶ 恢复上一版</button>` : ''}
        <button type="button" id="btnBRevLoadEditor">📥 送入主编辑器</button>
        <div class="sp"></div>
        <span class="deai-pill ${(cur.result.aiScore || 0) <= 30 ? 'good' : 'mid'}">AI 味 ${cur.result.aiScore || 0}</span>
      </div>
      <div class="pm-tabs" id="bRevPlTabs">
        ${plKeys.map(k => `<button type="button" class="${k === bState.reviewPlTab ? 'on' : ''}" data-rpl="${esc(k)}">${esc(plats.find(p => p.id === k)?.name || k)}</button>`).join('')}
      </div>
      <div class="fr-grid">
        <div class="c8"><label>标题</label><input id="bRevTitle" value="${esc(cur.result.title)}"></div>
        <div class="c4"><label>分类</label><input id="bRevCat" value="${esc(cur.cat || batch.params.cat || '随笔')}"></div>
        <div class="c6"><label>摘要</label><input id="bRevDesc" value="${esc(cur.result.desc || '')}"></div>
        <div class="c6"><label>标签（逗号分隔）</label><input id="bRevTags" value="${esc((cur.result.tags || []).join('，'))}"></div>
      </div>
      <textarea id="bRevBody" rows="11" style="width:100%;font:13.5px/1.75 Consolas,'Microsoft YaHei',monospace">${esc(cur.platformVersions[bState.reviewPlTab] || cur.result.body)}</textarea>
    `;

    $('#bRevPlTabs').querySelectorAll('[data-rpl]').forEach(b => {
      b.onclick = () => { bState.reviewPlTab = b.dataset.rpl; renderReviewView(); };
    });
    const syncEdit = () => {
      cur.result.title = $('#bRevTitle').value.trim();
      cur.cat = $('#bRevCat').value.trim() || '随笔';
      cur.result.desc = $('#bRevDesc').value.trim();
      cur.result.tags = $('#bRevTags').value.split(/[、,，]+/).map(x => x.trim()).filter(Boolean);
      const bodyVal = $('#bRevBody').value;
      cur.platformVersions[bState.reviewPlTab] = bodyVal;
      if (bState.reviewPlTab === plKeys[0]) cur.result.body = bodyVal;
      saveBatches();
    };
    ['#bRevTitle', '#bRevCat', '#bRevDesc', '#bRevTags', '#bRevBody'].forEach(s => $(s)?.addEventListener('input', syncEdit));
    $('#btnBRevApprove').onclick = () => { cur.reviewed = true; cur.checked = true; saveBatches(); if (bState.reviewIdx < batch.items.length - 1) bState.reviewIdx++; renderReviewView(); toast('已标记通过并勾选', 'ok'); };
    $('#btnBRevRewrite').onclick = () => { cur.status = 'queued'; saveBatches(); switchBatchTab('queue'); if (!bState.running) runBatchQueue(batch.id); };
    if ($('#btnBRevRestore')) {
      $('#btnBRevRestore').onclick = () => {
        const pv = cur.result.prevVersion;
        if (!pv) return;
        cur.result = { ...pv, prevVersion: { ...cur.result, prevVersion: null } };
        cur.platformVersions[plKeys[0]] = cur.result.body;
        saveBatches(); renderReviewView(); toast('已恢复上一版', 'ok');
      };
    }
    $('#btnBRevLoadEditor').onclick = () => {
      if (typeof showWork === 'function') showWork();
      $('#title').value = cur.result.title;
      $('#slug').value = cur.slug || '';
      $('#desc').value = cur.result.desc || '';
      $('#body').value = cur.result.body;
      state.cats = [cur.cat || '随笔'];
      state.tags = [...(cur.result.tags || [])];
      if (typeof renderCats === 'function') renderCats();
      if (typeof renderTags === 'function') renderTags();
      if (typeof markDirty === 'function') markDirty();
      if (typeof updatePreview === 'function') updatePreview();
      closeModal('batchModal');
      toast('已送入主编辑器', 'ok');
    };
  }

  function renderHistoryView() {
    $('#bHistoryList').innerHTML = bState.batches.length ? bState.batches.map(b => {
      const done = b.items.filter(x => x.status === 'done').length;
      const fail = b.items.filter(x => x.status === 'failed').length;
      return `
        <div class="b-q-row">
          <div style="flex:1">
            <b>${new Date(b.createdAt).toLocaleString('zh-CN')} · 模式 ${b.mode} · 共 ${b.items.length} 篇</b>
            <div class="hint">成功 ${done} · 失败 ${fail} · 状态：${b.status}</div>
          </div>
          <button type="button" data-bhact="open" data-bhid="${esc(b.id)}">打开审阅</button>
          ${fail > 0 ? `<button type="button" data-bhact="retry" data-bhid="${esc(b.id)}">重跑失败项</button>` : ''}
          <button type="button" class="danger" data-bhact="del" data-bhid="${esc(b.id)}">删除</button>
        </div>`;
    }).join('') : '<div class="empty">暂无批次历史</div>';

    $('#bHistoryList').querySelectorAll('[data-bhact]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.bhid, act = btn.dataset.bhact;
        if (act === 'del') { bState.batches = bState.batches.filter(x => x.id !== id); saveBatches(); renderHistoryView(); return; }
        bState.activeBatchId = id;
        const b = getActiveBatch();
        if (act === 'open') { bState.reviewIdx = 0; switchBatchTab('review'); }
        if (act === 'retry' && b) {
          b.items.forEach(x => { if (x.status === 'failed') x.status = 'queued'; });
          saveBatches(); switchBatchTab('queue'); runBatchQueue(b.id);
        }
      };
    });
  }

  // ---------------- 事件绑定 ----------------
  function bindBatchEvents() {
    $('#batchTabs').querySelectorAll('[data-btab]').forEach(b => b.onclick = () => switchBatchTab(b.dataset.btab));
    $('#btnBatchMin').onclick = () => { closeModal('batchModal'); updateTopProgressBar(); toast('批量任务保持在后台运行，可点击顶栏进度胶囊随时打开', ''); };

    // 模式切换
    $('#batchModal').querySelectorAll('[data-bmode]').forEach(btn => {
      btn.onclick = () => {
        bState.mode = btn.dataset.bmode;
        $('#batchModal').querySelectorAll('[data-bmode]').forEach(x => x.classList.toggle('on', x === btn));
        $('#bModeA').style.display = bState.mode === 'A' ? '' : 'none';
        $('#bModeC').style.display = bState.mode === 'C' ? '' : 'none';
        $('#bModeB').style.display = bState.mode === 'B' ? '' : 'none';
      };
    });
    $('#bTopicsInput').addEventListener('input', updateModeACount);
    $('#bFramePolicy').onchange = () => { $('#bFixedFrameSel').style.display = $('#bFramePolicy').value === 'fixed' ? '' : 'none'; };

    // 模式 A 快捷导入
    $('#btnBImportIdeas').onclick = () => {
      const ideas = loadJson('bp_idea_bank_v1', []);
      if (!ideas.length) return toast('灵感库为空，先去收藏几条选题吧', 'err');
      const lines = ideas.map(x => x.title).filter(Boolean);
      const cur = $('#bTopicsInput').value.trim();
      $('#bTopicsInput').value = (cur ? cur + '\n' : '') + lines.join('\n');
      updateModeACount();
      toast(`已从灵感库导入 ${lines.length} 条选题`, 'ok');
    };
    $('#btnBImportHot').onclick = () => {
      const cards = [...document.querySelectorAll('#hotList .hot-card .hot-t, #topicList .topic-card')].map(el => el.textContent.trim()).filter(Boolean);
      if (!cards.length) return toast('当前热点/选题列表暂无条目，先去搜一批热点或出选题', 'err');
      const cur = $('#bTopicsInput').value.trim();
      $('#bTopicsInput').value = (cur ? cur + '\n' : '') + cards.slice(0, 20).join('\n');
      updateModeACount();
      toast(`已导入 ${Math.min(20, cards.length)} 条热点/选题`, 'ok');
    };

    // 模式 B：AI 拆 N 个互不重复角度
    $('#btnBSplitAngles').onclick = async () => {
      const topic = $('#bModeBTopic').value.trim();
      const n = Math.max(2, Math.min(20, Number($('#bModeBN').value) || 6));
      if (!topic) return toast('请先输入一个大话题', 'err');
      if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
      await withBusy($('#btnBSplitAngles'), async () => {
        try {
          const prompt = `请围绕话题「${topic}」拆出 ${n} 个**互不重复、各有独特切入点**的爆款写作角度/选题。每行只输出一个角度标题，不要编号，不要多余解释。`;
          const raw = await window.BP_CORE.callGemini(prompt, { model: state.aiModel, temperature: 0.9, _skipPersonaInject: true });
          if (typeof refreshAiUsage === 'function') await refreshAiUsage();
          const lines = String(raw || '').split(/\r?\n/).map(s => s.replace(/^\d+[\.\、\)\s]+/, '').trim()).filter(Boolean);
          $('#bModeBAngles').value = lines.slice(0, n).join('\n');
          toast(`已拆出 ${Math.min(n, lines.length)} 个独立角度，可自由修改`, 'ok');
        } catch (e) { toast('拆角度失败：' + e.message, 'err'); }
      });
    };

    // 预览清单与启动
    $('#btnBBuildPreview').onclick = buildPreviewList;
    $('#btnBBackSetup').onclick = () => switchBatchTab('setup');
    $('#btnBTruncateQuota').onclick = () => {
      const left = getRemainingQuota();
      if (left == null) return;
      let calls = 0;
      const kept = [];
      for (const it of bState.draftItems) {
        const need = Math.max(1, it.platforms?.length || 1);
        if (calls + need <= left) { kept.push(it); calls += need; }
      }
      bState.draftItems = kept;
      renderPreviewTable();
      toast(`已自动截断至 ${kept.length} 篇（预计 ${calls} 次调用）`, 'ok');
    };
    $('#btnBStartRun').onclick = () => {
      if (!bState.draftItems.length) return toast('预览清单为空', 'err');
      const batch = {
        id: 'batch_' + Date.now().toString(36),
        createdAt: Date.now(),
        mode: bState.mode,
        status: 'queued',
        params: {
          cat: $('#bCat').value.trim() || '随笔',
          length: $('#bLength').value,
          genMeta: $('#bGenMeta').checked,
          deaiOn: $('#bDeaiOn').checked,
        },
        items: bState.draftItems.map(it => ({
          ...it, status: 'queued', retries: 0, checked: true, reviewed: false, result: null, platformVersions: {}, error: '',
        })),
      };
      bState.batches.unshift(batch);
      bState.activeBatchId = batch.id;
      saveBatches();
      switchBatchTab('queue');
      runBatchQueue(batch.id);
    };

    // 队列控制
    $('#btnBPauseResume').onclick = () => {
      const b = getActiveBatch();
      if (!b) return;
      if (bState.running) {
        bState.paused = !bState.paused;
        renderQueueView(); updateTopProgressBar();
        toast(bState.paused ? '已暂停，当前篇完成后停下' : '已继续生成', '');
      } else {
        runBatchQueue(b.id);
      }
    };
    $('#btnBCancelRun').onclick = () => {
      if (!confirm('确定取消队列中尚未生成的条目吗？（已生成的文章不会丢失）')) return;
      bState.cancelled = true; bState.paused = false;
      renderQueueView(); updateTopProgressBar();
    };
    $('#btnBRetryFailed').onclick = () => {
      const b = getActiveBatch();
      if (!b) return;
      let cnt = 0;
      b.items.forEach(x => { if (x.status === 'failed') { x.status = 'queued'; x.error = ''; cnt++; } });
      if (!cnt) return toast('当前没有失败条目', '');
      saveBatches(); renderQueueView();
      if (!bState.running) runBatchQueue(b.id);
    };
    $('#btnBGoReview').onclick = () => switchBatchTab('review');

    // 审阅筛选与批量操作
    $('#batchModal').querySelectorAll('[data-bfilter]').forEach(btn => {
      btn.onclick = () => {
        bState.reviewFilter = btn.dataset.bfilter;
        $('#batchModal').querySelectorAll('[data-bfilter]').forEach(x => x.classList.toggle('on', x === btn));
        renderReviewView();
      };
    });
    $('#bRevSelAll').onchange = () => {
      const b = getActiveBatch(); if (!b) return;
      const ck = $('#bRevSelAll').checked;
      b.items.forEach(x => { if (x.status === 'done') x.checked = ck; });
      saveBatches(); renderReviewView();
    };
    $('#bStaggerOn').onchange = () => {
      const on = $('#bStaggerOn').checked;
      $('#bStaggerStart').style.display = on ? '' : 'none';
      $('#bStaggerPerDay').style.display = on ? '' : 'none';
      if (on && !$('#bStaggerStart').value) $('#bStaggerStart').value = new Date().toISOString().slice(0, 10);
    };
    $('#btnBBatchCat').onclick = () => {
      const b = getActiveBatch(); if (!b) return;
      const c = prompt('将勾选文章的分类统一改为：', b.params.cat || '随笔');
      if (!c || !c.trim()) return;
      b.items.forEach(x => { if (x.checked) x.cat = c.trim(); });
      saveBatches(); renderReviewView(); toast('已批量修改分类', 'ok');
    };
    $('#btnBBatchDel').onclick = () => {
      const b = getActiveBatch(); if (!b) return;
      const n = b.items.filter(x => x.checked).length;
      if (!n || !confirm(`确定删除勾选的 ${n} 篇文章吗？`)) return;
      b.items = b.items.filter(x => !x.checked);
      bState.reviewIdx = 0; saveBatches(); renderReviewView(); toast(`已删除 ${n} 篇`, 'ok');
    };

    // 打包导出各平台 ZIP
    $('#btnBBatchZip').onclick = () => {
      const b = getActiveBatch(); if (!b) return;
      const picked = b.items.filter(x => x.checked && x.status === 'done' && x.result);
      if (!picked.length) return toast('请先勾选至少 1 篇已完成文章', 'err');
      const plats = getPlatformsList();
      const files = [];
      picked.forEach((it, idx) => {
        const safeName = (it.result.title || `post-${idx + 1}`).replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
        Object.entries(it.platformVersions || { blog: it.result.body }).forEach(([plId, txt]) => {
          const plName = (plats.find(p => p.id === plId)?.name || plId).replace(/[\\/:*?"<>|]/g, '_');
          files.push({ path: `${plName}/${String(idx + 1).padStart(2, '0')}-${safeName}.md`, content: `# ${it.result.title}\n\n${txt}\n` });
        });
      });
      const blob = buildZipBlob(files);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `batch-platforms-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      toast(`✅ 已打包导出 ${files.length} 个文件（按平台分文件夹）`, 'ok');
    };

    // 批量存草稿（全部进 source/_drafts/，单 Commit）
    const doBatchCommit = async (isPublish, btn) => {
      const b = getActiveBatch(); if (!b) return;
      const picked = b.items.filter(x => x.checked && x.status === 'done' && x.result);
      if (!picked.length) return toast('请先勾选至少 1 篇已完成文章', 'err');
      if (isPublish && !confirm(`即将把勾选的 ${picked.length} 篇文章合并为 1 次 GitHub Commit 批量发布到网站（仅触发 1 次部署），确定发布吗？`)) return;

      const stagger = $('#bStaggerOn').checked;
      const startDate = $('#bStaggerStart').value ? new Date($('#bStaggerStart').value + 'T09:00:00') : new Date();
      const perDay = Math.max(1, Number($('#bStaggerPerDay').value) || 2);
      const usedSlugs = new Set();

      const entries = picked.map((it, idx) => {
        const slug = it.slug || makeUniqueSlug(it.result.title, usedSlugs);
        it.slug = slug;
        const d = stagger ? new Date(startDate.getTime() + Math.floor(idx / perDay) * 86400000 + (idx % perDay) * 3600000) : new Date(Date.now() + idx * 1000);
        const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        const meta = {
          title: it.result.title,
          date: dateStr,
          tags: it.result.tags || [],
          categories: [it.cat || b.params.cat || '随笔'],
          description: it.result.desc || '',
        };
        const md = window.BP_CORE?.buildPost ? window.BP_CORE.buildPost(meta, it.result.body) : `---\ntitle: ${JSON.stringify(meta.title)}\ndate: ${dateStr}\n---\n\n${it.result.body}\n`;
        const folder = isPublish ? 'source/_posts' : 'source/_drafts';
        return { path: `${folder}/${slug}.md`, content: md };
      });

      await withBusy(btn, async () => {
        try {
          const sha = await ghCommitMultipleFiles(entries, `${isPublish ? 'feat(posts): batch publish' : 'chore(drafts): batch save'} ${entries.length} articles`);
          saveBatches();
          toast(`✅ 已通过单次 Commit (${sha.slice(0, 7)}) ${isPublish ? '批量发布' : '批量存入草稿'} ${entries.length} 篇文章！`, 'ok');
          if (typeof loadInfo === 'function') loadInfo();
          if (isPublish && typeof watchDeploy === 'function') watchDeploy();
        } catch (e) {
          toast((isPublish ? '批量发布' : '批量存草稿') + '失败：' + e.message, 'err');
        }
      });
    };

    $('#btnBBatchDraft').onclick = () => doBatchCommit(false, $('#btnBBatchDraft'));
    $('#btnBBatchPublish').onclick = () => doBatchCommit(true, $('#btnBBatchPublish'));
    $('#btnBClearHistory').onclick = () => {
      if (!confirm('清空所有本地批次历史记录吗？')) return;
      bState.batches = []; bState.activeBatchId = null; saveBatches(); renderHistoryView(); updateTopProgressBar();
    };

    // 审阅快捷键（焦点不在输入框且弹窗在审阅 tab 时生效）
    document.addEventListener('keydown', e => {
      if (!$('#batchModal')?.classList.contains('show')) return;
      if ($('[data-bpane="review"]')?.style.display === 'none') return;
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      const b = getActiveBatch(); if (!b) return;
      const k = e.key.toLowerCase();
      if (k === 'a') { e.preventDefault(); $('#btnBRevApprove')?.click(); }
      else if (k === 'r') { e.preventDefault(); $('#btnBRevRewrite')?.click(); }
      else if (k === 'j') { e.preventDefault(); if (bState.reviewIdx < b.items.length - 1) { bState.reviewIdx++; renderReviewView(); } }
      else if (k === 'k') { e.preventDefault(); if (bState.reviewIdx > 0) { bState.reviewIdx--; renderReviewView(); } }
    });
  }

  function openBatchModal(tab = 'setup') {
    ensureBatchDom();
    renderSetupControls();
    switchBatchTab(tab);
    openModal('batchModal');
  }

  // ---------------- 挂载入口与断点续跑检测 ----------------
  function mountBatchUi() {
    ensureBatchDom();
    // 写作台头部增加「📚 批量」切换按钮
    const wbHead = $('#workbenchPanel .wb-head');
    if (wbHead && !$('#btnWbBatchSwitch')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnWbBatchSwitch';
      btn.textContent = '📚 批量';
      btn.title = '切换到批量成文模式（一次生成 N 篇）';
      btn.onclick = () => openBatchModal(bState.running ? 'queue' : 'setup');
      const sp = wbHead.querySelector('.sp');
      if (sp) wbHead.insertBefore(btn, sp);
      else wbHead.appendChild(btn);
    }

    // 检查是否有未完成的断点批次
    const unfinished = bState.batches.find(b => b.items?.some(x => x.status === 'queued' || x.status === 'writing'));
    if (unfinished) {
      unfinished.items.forEach(x => { if (x.status === 'writing') x.status = 'queued'; });
      bState.activeBatchId = unfinished.id;
      saveBatches();
      updateTopProgressBar();
    }
  }

  window.BP_BATCH = { openBatchModal, updateTopProgressBar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountBatchUi);
  else setTimeout(mountBatchUi, 0);
})();
