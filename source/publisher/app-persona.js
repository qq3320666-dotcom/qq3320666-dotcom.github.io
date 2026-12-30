/* ============================================================================
 * 「去 AI 味 · 人格成文 · 全平台一稿多发」模块 (P-1 ~ P-5)
 * 人格（谁在说话）× 平台（在哪发）× 路径（热点/选题/框架/灵感）
 * 零侵入包装 BP_CORE.callGemini 与 GH_API，不增加基础成文额度消耗。
 * ========================================================================== */
(function () {
  const LS_PERSONAS = 'bp_personas_custom_v1';
  const LS_PLATFORMS = 'bp_platforms_custom_v1';
  const LS_BANWORDS = 'bp_banwords_v1';
  const LS_PREF = 'bp_persona_pref_v1';
  const LS_MULTI_OUT = 'bp_multi_platform_out_v1';

  // ---------------- 1. 固定 6 个内置人格（只读，可复制为我的后修改） ----------------
  const BUILTIN_PERSONAS = [
    {
      id: 'builtin_laojianghu',
      builtin: true,
      mode: 'fields',
      name: '老江湖',
      emoji: '🧓',
      tagline: '见过世面，说白了、直给，爱讲"我见过的"',
      identity: '在商海和一线摸爬滚打十多年的实干派老板，踩过无数坑也见过各种套路',
      stance: '站在普通创业者与实干者一边，反感纸上谈兵、反感割韭菜的伪方法论',
      tone: '直给、接地气、短句为主，带点过来人的笃定与克制，不端架子',
      catchphrases: ['说白了', '我见过太多', '账不是这么算的', '别听那些虚的', '真到掏钱的时候', '说句不好听的'],
      banwords: ['底层逻辑', '赋能', '生态闭环', '降维打击', '长期主义'],
      mustInclude: '具体金额或比例账、一线亲历或身边真实案例、反常识的坑点',
      samples: '说白了，很多生意根本不是死在没流量，而是死在老板自己算错了账。前年我见过一个开面馆的哥们，一天流水三千多，看着热火朝天，年底一盘点反倒亏了八万。',
      platforms: '商业 / 避坑 / 行业内幕 / 博客 / 公众号',
    },
    {
      id: 'builtin_dushe',
      builtin: true,
      mode: 'fields',
      name: '毒舌评论员',
      emoji: '🔪',
      tagline: '犀利、反差、反问，立场鲜明',
      identity: '爱拆穿皇帝新衣的独立观察者，专挑大家心里想说但没说破的那层窗户纸',
      stance: '反对和稀泥、反对精致利己和虚伪公关，支持常识与独立判断',
      tone: '犀利、反讽、反问密集，节奏利落，一针见血但不骂脏字',
      catchphrases: ['合着', '我就纳闷了', '翻译一下就是', '这话你信吗', '说得比唱得好听', '别装外宾了'],
      banwords: ['客观来看', '辩证地看', '见仁见智', '各有千秋', '不可否认'],
      mustInclude: '强烈反差对比、一针见血的翻译体、明确站队结论',
      samples: '公关稿写了两千字，翻译一下就六个字：钱照收，责不担。我就纳闷了，每次出事都说"深表歉意"，那下次能不能别这么敬业地继续犯同一个错？',
      platforms: '热点锐评 / 知乎 / 微博 / 今日头条 / 短视频',
    },
    {
      id: 'builtin_dajie',
      builtin: true,
      mode: 'fields',
      name: '邻家大姐',
      emoji: '🏠',
      tagline: '暖、碎碎念、生活细节多',
      identity: '把日子过得热气腾腾的普通主妇/职场妈妈，爱分享省心实用的生活经验',
      stance: '站在过日子的普通人角度，反对制造焦虑和花冤枉钱，鼓励善待自己',
      tone: '亲切、像拉家常、有点碎碎念但不啰嗦，有烟火气和温度',
      catchphrases: ['真的听我一句劝', '咱普通人过日子', '说来你们可能不信', '别跟自己过不去', '我自己试过好几次'],
      banwords: ['格局', '维度', '势能', '破局', '核心竞争力'],
      mustInclude: '具体生活细节（时间/地点/动作）、真实踩雷或省心体验、暖心收尾',
      samples: '前阵子半夜两点娃发烧，我翻遍抽屉找体温计怎么都找不着，急得直冒汗。真的听我一句劝，家里常备药盒一定要放在伸手就摸得到的地方。',
      platforms: '生活 / 情感 / 带货种草 / 小红书 / 朋友圈 / 公众号',
    },
    {
      id: 'builtin_ligong',
      builtin: true,
      mode: 'fields',
      name: '理工冷静派',
      emoji: '🧪',
      tagline: '数据、拆解、少形容词',
      identity: '习惯用数据、因果链和成本收益模型看问题的理性分析者',
      stance: '尊重事实与可验证数据，反对情绪煽动与无依据的宏大断言',
      tone: '克制、准确、少用感叹号和空泛形容词，结论先行、拆解清晰',
      catchphrases: ['拆开来看', '先看一组数据', '这里有个隐含前提', '变量其实就两个', '算一笔硬账'],
      banwords: ['震撼', '史诗级', '炸裂', '颠覆想象', '太绝了'],
      mustInclude: '量化数据/对比维度、清晰因果拆解、边界条件说明',
      samples: '先看一组硬账：把客单价提高 15%，复购率只要掉超过 8%，净毛利反而是负增长。很多团队只盯着转化率优化，却忽略了履约成本是非线性上升的。',
      platforms: '科技 / 财经分析 / 知乎 / 博客 / B站专栏',
    },
    {
      id: 'builtin_duanzi',
      builtin: true,
      mode: 'fields',
      name: '段子手',
      emoji: '😄',
      tagline: '自嘲、梗、节奏快',
      identity: '嘴碎但有趣的都市打工人，擅长把苦日子和热点拆成笑着听完的段子',
      stance: '用自嘲消解焦虑，反感苦大仇深和爹味说教',
      tone: '轻快、反差梗、神转折、每两三句一个小包袱，适合张嘴就念',
      catchphrases: ['好家伙', '主打一个', '我当场就愣住了', '这事儿离谱到什么程度呢', '懂的都懂'],
      banwords: ['综上所述', '总而言之', '由此可见', '发人深省', '深刻启示'],
      mustInclude: '前 3 秒笑点或反差钩子、生活化比喻、自嘲式反转',
      samples: '好家伙，我刚立完"今年一定早睡"的 flag，手机就贴心地给我推了三条深夜美食视频。这哪是算法啊，这分明是派来盯着我点外卖的卧底。',
      platforms: '短视频口播 / 抖音 / 快手 / 小红书 / 微博 / 即刻',
    },
    {
      id: 'builtin_story',
      builtin: true,
      mode: 'fields',
      name: '讲故事的人',
      emoji: '📖',
      tagline: '场景开头、细节多、慢热',
      identity: '擅长观察人物神态与时代切片的非虚构写作者',
      stance: '关注具体的人与命运微光，不急着下判断，让读者自己品出味道',
      tone: '沉静、有画面感、善用具体动作和对话推进，留白自然、不强行拔高',
      catchphrases: ['那天傍晚', '他没说话，只是', '后来我才明白', '很多年后回想起来'],
      banwords: ['总而言之', '归根结底', '这告诉我们一个道理', '正能量', '值得每个人深思'],
      mustInclude: '开篇具体时间/地点/动作画面、至少一句人物原话、克制留白的结尾',
      samples: '那天傍晚下着细雨，巷口修鞋铺的灯泡比平时早亮了半小时。老周把最后一只胶底压实，抬头看了眼表，没急着收摊，只是把门帘又掀高了一点。',
      platforms: '公众号长文 / 博客 / 豆瓣 / 简书',
    },
  ];

  // ---------------- 2. 全部 17 个平台档案（一次内置，均可编辑/新增） ----------------
  const BUILTIN_PLATFORMS = [
    // 图文长文 (6)
    { id: 'blog', builtin: true, cat: '图文长文', name: '博客（现有）', emoji: '📝', length: '1200–3000 字', structure: 'Markdown 排版，包含 <!-- more --> 摘要截断、清晰二级小标题、自然收尾', titleRule: '10–30 字，信息密度高、不标题党', formatRule: 'Markdown 规范，段落短促有呼吸感，可加粗关键金句，少用无意义 emoji', tagRule: '3–5 个精准分类与标签', banwords: ['家人们谁懂啊', '绝绝子', '集美们'], sensitive: '不捏造数据、不绝对化承诺' },
    { id: 'wechat', builtin: true, cat: '图文长文', name: '微信公众号', emoji: '💬', length: '1500–3000 字', structure: '强钩子开头（前 3 行抓人）→ 3~4 个小标题分段推进 → 标出【配图位建议】→ 结尾自然引导点赞/在看/关注', titleRule: '16–28 字，情绪/好奇/利益钩子鲜明，手机端两行内读完', formatRule: '每段 1~3 句方便手机阅读，重点句加粗，适当留白，禁用大段文字墙', tagRule: '文末附 2~3 个互动话题问题，引导评论区留言', banwords: ['综上所述', '总而言之', '由此可见'], sensitive: '避开诱导分享违规词（如"不转不是…"）、医疗绝对化宣称' },
    { id: 'zhihu', builtin: true, cat: '图文长文', name: '知乎', emoji: '🧠', length: '1200–3500 字', structure: '先亮核心结论（太长不看版）→ 逻辑/数据/亲历逐层拆解 → 列出反例与边界条件 → 冷静收尾', titleRule: '问答体或"如何评价/为什么…"视角，逻辑清晰不浮夸', formatRule: '多用有序列表、数据对比、引用块，克制情绪与感叹号，少用 emoji', tagRule: '3–5 个专业领域话题标签', banwords: ['家人们', '宝宝们', '太绝了', '震惊'], sensitive: '避免人身攻击、无来源数据断言' },
    { id: 'toutiao', builtin: true, cat: '图文长文', name: '今日头条', emoji: '📰', length: '1000–2200 字', structure: '开门见山抛事件/冲突 → 3 段小标题讲清前因后果与切身影响 → 接地气大白话总结 + 抛问题引评论', titleRule: '18–30 字，直白有画面感和冲突感，大众一眼看懂', formatRule: '短段大白话，忌生僻词和英文缩写，适合下沉与泛大众阅读', tagRule: '文末附 3–5 个热点关键词', banwords: ['赋能', '抓手', '心智模型', '颗粒度'], sensitive: '严禁虚假新闻、夸张标题党、低俗词' },
    { id: 'baijiahao', builtin: true, cat: '图文长文', name: '百家号', emoji: '🔎', length: '1000–2000 字', structure: '首段点题（含核心搜索关键词）→ 分 3~4 节结构化阐述 → 客观实用结论', titleRule: '16–28 字，包含用户常搜关键词，清晰准确', formatRule: '结构工整、配图提示明确、段落均匀不凌乱', tagRule: '3–5 个搜索友好型关键词标签', banwords: ['惊呆了', '吓尿了', '不看后悔'], sensitive: '避免夸大、医疗/金融违规承诺、搬运感' },
    { id: 'jianshu', builtin: true, cat: '图文长文', name: '简书', emoji: '✒️', length: '1200–2500 字', structure: '故事/感悟切入 → 细腻展开经历与思考 → 温暖或余味悠长的结尾', titleRule: '10–24 字，有文学感或真诚倾诉感', formatRule: '清爽 Markdown 排版，注重文气连贯与细节描写', tagRule: '2–4 个专题标签', banwords: ['底层逻辑', '降维打击', '闭环'], sensitive: '避免硬广与营销导流词' },

    // 图文种草/短帖 (5)
    { id: 'xiaohongshu', builtin: true, cat: '图文种草/短帖', name: '小红书', emoji: '📕', length: '300–800 字', structure: '【首图封面大字文案】→ 痛点/真实场景 2 句开头 → 分点干货/体验（带小图标）→ 结尾互动提问', titleRule: '≤20 字！带 1~2 个贴切 emoji，口语化、有反差或数字钩子', formatRule: '短段换行、分点清晰，适度使用 emoji（每段最多 1 个不堆砌），像真人在分享笔记', tagRule: '文末附 5–10 个 #话题标签', banwords: ['综上所述', '总而言之', '由此可见', '不可否认', '值得一提的是'], sensitive: '严禁违禁极限词（最/第一/顶级/根治/100%）、站外导流词（微信/V信/私我加V）' },
    { id: 'weibo', builtin: true, cat: '图文种草/短帖', name: '微博', emoji: '🔥', length: '140–500 字', structure: '第一句就是核心观点/金句 → 2~3 句展开事实或反转 → 结尾留讨论钩子', titleRule: '正文首句即标题，可带 1~2 个 #微博话题#', formatRule: '节奏极快、短句利落、观点鲜明，便于转发评论', tagRule: '1–3 个 #双井号话题#', banwords: ['综上所述', '总而言之', '首先其次最后'], sensitive: '避免造谣、过激人身攻击' },
    { id: 'jike', builtin: true, cat: '图文种草/短帖', name: '即刻', emoji: '💛', length: '100–450 字', structure: '一个真实观察/反常识洞察 → 简短论据或亲身例子 → 一句漂亮收束', titleRule: '无需正式标题，首句直接抛观点或观察', formatRule: '真诚、克制、有独立思考感，忌营销味和说教味', tagRule: '推荐 1 个适配圈子名称', banwords: ['家人们', '绝绝子', '干货满满', '建议收藏'], sensitive: '忌硬广、忌低质搬运' },
    { id: 'douban', builtin: true, cat: '图文种草/短帖', name: '豆瓣', emoji: '🌱', length: '500–1800 字', structure: '具体生活/阅读/观影切片切入 → 细腻展开个人体会与观察 → 克制留白结尾', titleRule: '自然朴素，忌震惊体与焦虑贩卖标题', formatRule: '文字有质感、真实不装，少用 emoji 和夸张标点', tagRule: '2–4 个豆瓣话题标签', banwords: ['流量密码', '搞钱必看', '爆款', '狠狠爱住'], sensitive: '忌营销号口吻、忌硬广' },
    { id: 'moments', builtin: true, cat: '图文种草/短帖', name: '朋友圈 / 私域社群文案', emoji: '🌟', length: '80–280 字', structure: '像给熟人发消息：具体小事/感悟开头 → 1~2 句核心观点或推荐理由 → 轻量互动收尾（附配图建议）', titleRule: '无标题，前 2 行必须在折叠前抓人', formatRule: '口语化、短换行、真诚像活人发的朋友圈，绝不写微商群发腔', tagRule: '不堆 #标签，可附 1 句评论区置顶补充', banwords: ['尊敬的客户', '限时疯抢', '错过拍大腿', '综上所述'], sensitive: '忌夸大功效、忌刷屏感' },

    // 短视频口播 (4)
    { id: 'douyin', builtin: true, cat: '短视频口播', name: '抖音', emoji: '🎵', length: '300–650 字（约 60–120 秒）', structure: '【前 3 秒黄金钩子】→ 【痛点/冲突展开】→ 【核心反转/干货 2~3 点】→ 【结尾神金句 + 引导评论/关注】，穿插【画面/字幕提示】与时长估算', titleRule: '封面大字 6–12 字 + 发布标题 15–25 字（带情绪/反问）', formatRule: '全部口语短句（每句 ≤15 字），好张嘴念、气口自然，禁用任何书面连接词', tagRule: '3–5 个 #抖音热门与垂直标签', banwords: ['综上所述', '因此', '然而', '此外', '值得一提的是', '众所周知'], sensitive: '避开抖音限流词（钱/最/第一/绝对/加微信/死/骗等，可用口语替代）' },
    { id: 'kuaishou', builtin: true, cat: '短视频口播', name: '快手', emoji: '⚡', length: '280–600 字（约 50–110 秒）', structure: '【老铁直给开场 3 秒】→ 【真实故事/硬核实测】→ 【实在结论】→ 【实在互动】+ 分镜/字幕提示', titleRule: '直白实在、接地气、一眼看懂讲啥事', formatRule: '极度口语化、短句干脆、实在不绕弯，有烟火气', tagRule: '3–5 个 #话题标签', banwords: ['底层逻辑', '赋能', '颗粒度', '综上所述', '然而'], sensitive: '避开违禁极限词与导流词' },
    { id: 'channels', builtin: true, cat: '短视频口播', name: '视频号', emoji: '📹', length: '350–750 字（约 70–140 秒）', structure: '【温和但抓人的共鸣开场】→ 【有故事/有见识的中段】→ 【让人想转发给朋友的金句收尾】+ 字幕提示', titleRule: '12–24 字，有共鸣、体面不低俗，利于熟人社交转发', formatRule: '语速从容、口语自然、有分寸感与温度，适合 30+ 人群观看转发', tagRule: '3–5 个 #视频号标签', banwords: ['家人们冲', '吓死人', '综上所述', '总而言之'], sensitive: '避开焦虑恐吓与违禁词' },
    { id: 'bilibili_video', builtin: true, cat: '短视频口播', name: 'B 站（视频脚本/动态）', emoji: '📺', length: '800–1800 字（约 3–6 分钟）', structure: '【10 秒高能引入/抛问题】→ 【分 P 逻辑拆解 + 弹幕互动梗】→ 【硬核总结 + 恰当一键三连引导】+ 画面/B-roll 提示', titleRule: '15–30 字，信息量足、带一点巧思或梗感', formatRule: '真诚硬核、有网感不油腻、允许适度自嘲，标注【画面/字幕/BGM】', tagRule: '5–8 个精准分区与内容标签', banwords: ['营销号腔调', '综上所述', '不转不是'], sensitive: '忌水时长、忌强行爹味说教' },

    // 其他 (2)
    { id: 'bilibili_article', builtin: true, cat: '其他', name: '哔哩哔哩专栏', emoji: '📘', length: '1200–3000 字', structure: '清晰小标题 + 干货/深度剖析 + 适度玩梗 + 结尾讨论题', titleRule: '12–28 字，有看点且诚恳', formatRule: '图文并茂提示、分段清楚、兼顾专业度与年轻化表达', tagRule: '3–6 个精准专栏标签', banwords: ['震惊体', '总而言之'], sensitive: '忌无依据搬运' },
    { id: 'plaintext', builtin: true, cat: '其他', name: '通用纯文本版', emoji: '📄', length: '600–2000 字', structure: '去除全部 Markdown 符号、空行分段清晰，适合直接粘贴到任何平台/邮件/文档', titleRule: '简洁明了的纯文本标题', formatRule: '零 Markdown 符号（无 #、**、> 等），纯中文标点与清晰段落', tagRule: '末尾可选附 3 个关键词', banwords: ['综上所述', '总而言之'], sensitive: '无特殊平台限制，保持真实自然' },
  ];

  // ---------------- 3. 三层禁用词表默认全局词 ----------------
  const DEFAULT_GLOBAL_BANWORDS = [
    '综上所述', '总而言之', '由此可见', '不可否认', '值得一提的是', '显而易见', '归根结底',
    '换句话说', '毋庸置疑', '毫不夸张地说', '在这个快节奏的时代', '随着社会的发展',
    '随着人工智能的飞速发展', '是一把双刃剑', '赋能', '抓手', '底层逻辑', '生态闭环',
    '颗粒度', '降维打击', '长期主义', '这告诉我们一个道理', '值得每个人深思',
    '不仅如此', '更重要的是', '一方面', '另一方面', '让我们拭目以待',
  ];

  // ---------------- 状态读取与持久化 ----------------
  function loadJson(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (_) { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  const pState = {
    customPersonas: loadJson(LS_PERSONAS, []),
    customPlatforms: loadJson(LS_PLATFORMS, {}), // id -> partial/full override or custom platform
    banwords: loadJson(LS_BANWORDS, { global: [...DEFAULT_GLOBAL_BANWORDS] }),
    pref: Object.assign({
      personaId: 'builtin_laojianghu',
      platformId: 'blog',
      deaiEnabled: true,
      deaiStrength: 'medium', // light | medium | heavy
    }, loadJson(LS_PREF, {})),
    lastDeai: null, // { before, after, beforeScore, afterScore, diffs: [{idx, orig, fixed, reason, restored}], factWarnings: [], target }
    multiOut: loadJson(LS_MULTI_OUT, {}), // { [platformId]: { text, prevText, time, personaName } }
    activeApiRoute: '',
  };
  if (!Array.isArray(pState.banwords.global)) pState.banwords.global = [...DEFAULT_GLOBAL_BANWORDS];

  function savePref() { saveJson(LS_PREF, pState.pref); }
  function saveCustomPersonas() { saveJson(LS_PERSONAS, pState.customPersonas); }
  function saveCustomPlatforms() { saveJson(LS_PLATFORMS, pState.customPlatforms); }
  function saveBanwords() { saveJson(LS_BANWORDS, pState.banwords); }
  function saveMultiOut() { saveJson(LS_MULTI_OUT, pState.multiOut); }

  function getAllPersonas() {
    return [...BUILTIN_PERSONAS, ...pState.customPersonas];
  }
  function getCurPersona() {
    if (!pState.pref.personaId || pState.pref.personaId === 'none') return null;
    return getAllPersonas().find(p => p.id === pState.pref.personaId) || null;
  }
  function getAllPlatforms() {
    const map = new Map();
    BUILTIN_PLATFORMS.forEach(p => {
      const ov = pState.customPlatforms[p.id];
      map.set(p.id, ov ? { ...p, ...ov, id: p.id, builtin: true } : { ...p });
    });
    Object.values(pState.customPlatforms).forEach(p => {
      if (p && p.id && !map.has(p.id)) map.set(p.id, { ...p, builtin: false });
    });
    return [...map.values()];
  }
  function getCurPlatform() {
    return getAllPlatforms().find(p => p.id === pState.pref.platformId) || getAllPlatforms()[0];
  }
  function getEffectiveBanwords(persona = getCurPersona(), platform = getCurPlatform()) {
    const set = new Set(pState.banwords.global || []);
    if (persona?.banwords) {
      const list = Array.isArray(persona.banwords) ? persona.banwords : String(persona.banwords).split(/[、,，\n]+/);
      list.map(x => x.trim()).filter(Boolean).forEach(x => set.add(x));
    }
    if (platform?.banwords) {
      const list = Array.isArray(platform.banwords) ? platform.banwords : String(platform.banwords).split(/[、,，\n]+/);
      list.map(x => x.trim()).filter(Boolean).forEach(x => set.add(x));
    }
    return [...set];
  }

  // ---------------- 4. 构造注入 Prompt（人格 × 平台 × 去 AI 味） ----------------
  function buildPersonaPromptBlock(persona = getCurPersona()) {
    if (!persona) return '';
    if (persona.mode === 'raw' && persona.rawPrompt) {
      return `【写作人格 · ${persona.name}】\n${persona.rawPrompt.trim()}`;
    }
    const lines = [`【写作人格 · ${persona.emoji || ''} ${persona.name}（${persona.tagline || ''}）】`];
    if (persona.identity) lines.push(`- 身份与阅历：${persona.identity}`);
    if (persona.stance) lines.push(`- 立场与价值观：${persona.stance}`);
    if (persona.tone) lines.push(`- 语气与节奏：${persona.tone}`);
    if (persona.catchphrases?.length) {
      const cp = Array.isArray(persona.catchphrases) ? persona.catchphrases.join(' / ') : persona.catchphrases;
      lines.push(`- 常用口头禅（自然穿插 1~2 处即可，切忌刷屏重复）：${cp}`);
    }
    if (persona.mustInclude) lines.push(`- 必带元素：${persona.mustInclude}`);
    if (persona.samples) lines.push(`- 文风示范（只学说话口吻与节奏，不要照抄内容）：\n「${persona.samples}」`);
    return lines.join('\n');
  }

  function buildPlatformPromptBlock(platform = getCurPlatform()) {
    if (!platform) return '';
    return [
      `【目标发布平台 · ${platform.emoji || ''} ${platform.name}（${platform.cat}）】`,
      `- 建议字数/时长：${platform.length || '按需'}`,
      `- 结构要求：${platform.structure || ''}`,
      `- 标题规则：${platform.titleRule || ''}`,
      `- 排版与格式：${platform.formatRule || ''}`,
      `- 标签/互动规则：${platform.tagRule || ''}`,
      platform.sensitive ? `- 平台红线与避坑：${platform.sensitive}` : '',
    ].filter(Boolean).join('\n');
  }

  function buildDeaiPromptBlock(persona = getCurPersona(), platform = getCurPlatform()) {
    if (!pState.pref.deaiEnabled) return '';
    const bans = getEffectiveBanwords(persona, platform);
    const strengthMap = {
      light: '轻度去 AI 味：避开明显套话和机械过渡词，保持自然流畅。',
      medium: '中度去 AI 味（默认）：严禁套话连接词、严禁连续排比、严禁滥用「不是…而是…」句式、严禁每段末尾强行总结、严禁结尾强行升华；长短句错落，像真人在聊天或写专栏。',
      heavy: '重度去 AI 味：彻底杜绝公文腔/翻译腔/AI 总结腔；多用具体生活细节与大白话动词，删掉一切空泛形容词与套路化过渡，结尾干净利落绝不喊口号。',
    };
    return [
      `【去 AI 味硬约束（默认开启 · ${strengthMap[pState.pref.deaiStrength] || strengthMap.medium}）】`,
      bans.length ? `- 禁用词清单（正文严禁出现）：${bans.slice(0, 45).join('、')}` : '',
      '- 事实保护：涉及具体数字、日期、人名、地名、报价必须准确一致，不得胡编乱造。',
    ].filter(Boolean).join('\n');
  }

  function buildCombinedInjection(overridePersona, overridePlatform) {
    const parts = [
      buildPersonaPromptBlock(overridePersona !== undefined ? overridePersona : getCurPersona()),
      buildPlatformPromptBlock(overridePlatform !== undefined ? overridePlatform : getCurPlatform()),
      buildDeaiPromptBlock(overridePersona !== undefined ? overridePersona : getCurPersona(), overridePlatform !== undefined ? overridePlatform : getCurPlatform()),
    ].filter(Boolean);
    return parts.join('\n\n');
  }

  // ---------------- 5. 零侵入包装 GH_API 与 BP_CORE.callGemini ----------------
  const INJECT_ROUTES = new Set([
    'POST /api/ai/draft',
    'POST /api/ai/framework',
    'POST /api/ai/action',
    'POST /api/ai/hot-comment',
    'POST /api/ai/enhance',
  ]);
  const SKIP_ACTION_TYPES = new Set(['title', 'desc', 'tags', 'outline']);
  let activeInjectMeta = null;

  if (typeof window.GH_API === 'function' && !window.GH_API.__personaWrapped) {
    const origGhApi = window.GH_API;
    const wrappedGhApi = async function (routeKey, data) {
      const shouldInject = INJECT_ROUTES.has(routeKey) &&
        !(routeKey === 'POST /api/ai/action' && SKIP_ACTION_TYPES.has(data?.type));
      const prev = activeInjectMeta;
      if (shouldInject) activeInjectMeta = { routeKey, data };
      try {
        const res = await origGhApi.apply(this, arguments);
        // 成稿返回后自动做一次 0 额度本地 AI 味评分刷新
        if (shouldInject && res && (res.text || res.body)) {
          setTimeout(() => {
            const txt = res.body || res.text || '';
            const target = routeKey === 'POST /api/ai/framework' ? 'fr' : 'main';
            if (txt.length >= 60) updateDeaiBarFromText(txt, target);
          }, 120);
        }
        return res;
      } finally {
        activeInjectMeta = prev;
      }
    };
    wrappedGhApi.__personaWrapped = true;
    window.GH_API = wrappedGhApi;
  }

  if (window.BP_CORE && typeof window.BP_CORE.callGemini === 'function' && !window.BP_CORE.callGemini.__personaWrapped) {
    const origCallGemini = window.BP_CORE.callGemini;
    const wrappedCallGemini = async function (prompt, opts = {}) {
      if (activeInjectMeta && !opts._skipPersonaInject) {
        const inject = buildCombinedInjection();
        if (inject) {
          opts = { ...opts, system: (opts.system || window.BP_CORE.AI_SYSTEM || '') + '\n\n' + inject };
        }
      }
      return await origCallGemini.call(this, prompt, opts);
    };
    wrappedCallGemini.__personaWrapped = true;
    window.BP_CORE.callGemini = wrappedCallGemini;
  }

  // ---------------- 6. 本地去 AI 味引擎（0 额度检测 + 评分 + 事实保护校验 + 逐句还原） ----------------
  function splitSentences(text) {
    const paras = String(text || '').replace(/\r\n/g, '\n').split(/\n+/);
    const out = [];
    paras.forEach((p, pi) => {
      const trimmed = p.trim();
      if (!trimmed) return;
      const parts = trimmed.match(/[^。！？!?]+[。！？!?]*[”’"'」】）)]*/g) || [trimmed];
      parts.forEach(s => {
        const t = s.trim();
        if (t) out.push({ text: t, paraIdx: pi, isParaEnd: false });
      });
      if (out.length) out[out.length - 1].isParaEnd = true;
    });
    return out;
  }

  function analyzeAiFlavor(text, persona = getCurPersona(), platform = getCurPlatform()) {
    const src = String(text || '').trim();
    if (!src) return { score: 0, hits: [], stats: { sentences: 0, bans: 0, parallel: 0, notBut: 0, ending: 0 } };
    const bans = getEffectiveBanwords(persona, platform);
    const sents = splitSentences(src);
    const hits = [];
    let banCnt = 0, notButCnt = 0, parallelCnt = 0, paraSumCnt = 0, endingCnt = 0;

    sents.forEach((s, idx) => {
      const t = s.text;
      if (/^#{1,6}\s|^!\[|^```|^<!--/.test(t)) return;
      const reasons = [];

      // 1. 禁用词/套话
      const matchedBans = bans.filter(w => w && t.includes(w));
      if (matchedBans.length) {
        banCnt += matchedBans.length;
        reasons.push(`命中禁用套话：${matchedBans.slice(0, 3).join('、')}`);
      }
      // 2. "不是…而是…" / "不仅…而且…" 句式
      if (/不是.{1,20}而是/.test(t) || /不仅.{1,20}而且/.test(t)) {
        notButCnt++;
        reasons.push('AI 高频对称句式（不是…而是…/不仅…而且…）');
      }
      // 3. 连续排比（逗号/顿号/分号隔开的 3 段相似结构或 3 个"是/有/要/能"）
      if (/(，|；).{2,14}\1.{2,14}\1/.test(t) && (t.match(/，|；/g) || []).length >= 3 && t.length > 42) {
        parallelCnt++;
        reasons.push('疑似连续排比/长句堆砌');
      }
      // 4. 段尾总结句套路
      if (s.isParaEnd && /(这就是|这正是|归根结底|换言之|说到底|意味着|彰显了|折射出)/.test(t)) {
        paraSumCnt++;
        reasons.push('段尾强行总结套路');
      }
      // 5. 结尾强行升华
      if (idx >= sents.length - 3 && /(愿我们|让我们一起|未来可期|砥砺前行|星辰大海|共勉|携手共进|终将迎来)/.test(t)) {
        endingCnt++;
        reasons.push('结尾强行升华/喊口号');
      }
      // 6. emoji 堆砌（非小红书或单句 >= 3 个）
      const emMatches = t.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) || [];
      if (emMatches.length >= (platform?.id === 'xiaohongshu' ? 4 : 2)) {
        reasons.push(`emoji 偏多（${emMatches.length} 个）`);
      }

      if (reasons.length) {
        hits.push({ idx, orig: t, reasons });
      }
    });

    // 7. 句长过于均匀检测
    const lens = sents.map(s => s.text.length).filter(n => n >= 6 && n <= 120);
    let uniformPenalty = 0;
    if (lens.length >= 6) {
      const avg = lens.reduce((a, b) => a + b, 0) / lens.length;
      const variance = lens.reduce((a, b) => a + (b - avg) ** 2, 0) / lens.length;
      const cv = Math.sqrt(variance) / (avg || 1);
      if (cv < 0.28) uniformPenalty = 12;
    }

    const rawScore = Math.min(98,
      Math.round(
        banCnt * 11 +
        Math.max(0, notButCnt - 1) * 10 + (notButCnt === 1 ? 4 : 0) +
        parallelCnt * 7 +
        paraSumCnt * 8 +
        endingCnt * 14 +
        uniformPenalty +
        (hits.length / Math.max(1, sents.length)) * 35
      )
    );
    return {
      score: rawScore,
      hits,
      stats: { sentences: sents.length, bans: banCnt, parallel: parallelCnt, notBut: notButCnt, ending: endingCnt, uniformPenalty },
    };
  }

  // 事实保护校验：比对数字/日期/百分比/书名号/引号内专名
  function extractFacts(text) {
    const src = String(text || '');
    const nums = [...new Set((src.match(/\d+(?:\.\d+)?(?:%|万|亿|元|块|年|月|日|天|小时|分钟|倍)?/g) || []))];
    const quotes = [...new Set((src.match(/《[^》]{1,24}》|「[^」]{1,20}」|“[^”]{1,20}”/g) || []))];
    return { nums, quotes };
  }
  function checkFactProtection(beforeText, afterText) {
    const b = extractFacts(beforeText);
    const a = extractFacts(afterText);
    const missingNums = b.nums.filter(n => !a.nums.includes(n));
    const addedNums = a.nums.filter(n => !b.nums.includes(n));
    const missingQuotes = b.quotes.filter(q => !a.quotes.includes(q));
    const warnings = [];
    if (missingNums.length) warnings.push(`数字/日期丢失或被改动：${missingNums.slice(0, 8).join('、')}`);
    if (addedNums.length) warnings.push(`新增了原文没有的数字：${addedNums.slice(0, 8).join('、')}`);
    if (missingQuotes.length) warnings.push(`引用/专名变化：${missingQuotes.slice(0, 5).join('、')}`);
    return warnings;
  }

  // 本地 0 额度快速去 AI 味（只清理命中句中的常见机械连接词/套话，不耗 API）
  function runLocalDeaiClean(text) {
    const before = String(text || '');
    const ana = analyzeAiFlavor(before);
    const replacements = [
      [/^(综上所述|总而言之|由此可见|归根结底|显而易见|不可否认|值得一提的是|毫不夸张地说)[，,、：:]\s*/gm, ''],
      [/(综上所述|总而言之|由此可见|归根结底|显而易见|不可否认|值得一提的是|毫不夸张地说)[，,]/g, ''],
      [/不仅如此[，,]\s*/g, '而且'],
      [/更重要的是[，,]\s*/g, '关键是'],
      [/换句话说[，,]\s*/g, '说白了，'],
      [/一方面[，,]?([^。！？\n]{2,30})[，,]?另一方面[，,]?/g, '$1，同时'],
      [/底层逻辑/g, '根本原因'],
      [/赋能/g, '帮到'],
      [/抓手/g, '切入点'],
      [/生态闭环/g, '完整流程'],
      [/降维打击/g, '碾压'],
    ];
    let after = before;
    const diffs = [];
    ana.hits.forEach((h, idx) => {
      let fixed = h.orig;
      replacements.forEach(([re, rep]) => { fixed = fixed.replace(re, rep); });
      fixed = fixed.replace(/^[，,、：:]\s*/, '').trim();
      if (fixed && fixed !== h.orig) {
        after = after.replace(h.orig, fixed);
        diffs.push({ idx, orig: h.orig, fixed, reason: h.reasons.join('；'), restored: false });
      }
    });
    const afterAna = analyzeAiFlavor(after);
    const factWarnings = checkFactProtection(before, after);
    return { before, after, beforeScore: ana.score, afterScore: afterAna.score, diffs, factWarnings };
  }

  // AI 精准去 AI 味（仅改命中句，消耗 1 次额度，带事实保护）
  async function runAiDeaiRewrite(text) {
    const before = String(text || '').trim();
    const ana = analyzeAiFlavor(before);
    if (!ana.hits.length) {
      toast('本地检测未发现明显 AI 味句子，无需消耗额度改写！', 'ok');
      return { before, after: before, beforeScore: ana.score, afterScore: ana.score, diffs: [], factWarnings: [] };
    }
    const targetHits = ana.hits.slice(0, 18);
    const persona = getCurPersona();
    const platform = getCurPlatform();
    const bans = getEffectiveBanwords(persona, platform);
    const listStr = targetHits.map((h, i) => `[${i}] 原句：${h.orig}\n    问题：${h.reasons.join('；')}`).join('\n');
    const prompt = `下面是一篇文章中被检测到有「AI 味」的句子列表。请**只改写这些句子**，让它们彻底像真人在说话，贴合当前人格与平台风格。

${buildPersonaPromptBlock(persona)}
${buildPlatformPromptBlock(platform)}
严禁出现以下禁用词：${bans.slice(0, 40).join('、')}
严格事实保护：原句中的所有数字、日期、金额、百分比、人名、地名、书名号/引号专名必须原封不动保留！

待改写句子：
${listStr}

请严格输出 JSON 数组，不要多余解释，格式如下：
[{"i":0,"fixed":"改写后的自然句子"}]`;

    const raw = await window.BP_CORE.callGemini(prompt, {
      model: state.aiModel,
      temperature: 0.75,
      _skipPersonaInject: true,
    });
    if (typeof refreshAiUsage === 'function') await refreshAiUsage();
    const m = String(raw || '').match(/\[[\s\S]*\]/);
    if (!m) throw new Error('AI 返回格式解析失败，请重试');
    const arr = JSON.parse(m[0]);
    let after = before;
    const diffs = [];
    arr.forEach(item => {
      const h = targetHits[item.i];
      const fixed = String(item.fixed || '').trim();
      if (h && fixed && fixed !== h.orig && after.includes(h.orig)) {
        after = after.replace(h.orig, fixed);
        diffs.push({ idx: item.i, orig: h.orig, fixed, reason: h.reasons.join('；'), restored: false });
      }
    });
    const afterAna = analyzeAiFlavor(after);
    const factWarnings = checkFactProtection(before, after);
    return { before, after, beforeScore: ana.score, afterScore: afterAna.score, diffs, factWarnings };
  }

  // ---------------- 7. GitHub 多设备云同步 ----------------
  async function ghReadJson(relPath) {
    const c = window.GH_STATE?.cfg;
    if (!c?.token || !c?.owner || !c?.repo) throw new Error('请先在设置里配置 GitHub 令牌');
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${relPath}?ref=${encodeURIComponent(c.branch || 'main')}`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub 读取失败 (${r.status})`);
    const j = await r.json();
    const bin = atob(String(j.content || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { sha: j.sha, data: JSON.parse(new TextDecoder('utf-8').decode(bytes)) };
  }
  async function ghWriteJson(relPath, data, msg) {
    const c = window.GH_STATE?.cfg;
    if (!c?.token || !c?.owner || !c?.repo) throw new Error('请先在设置里配置 GitHub 令牌');
    const existing = await ghReadJson(relPath).catch(() => null);
    const jsonStr = JSON.stringify(data, null, 2);
    const bytes = new TextEncoder().encode(jsonStr);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    const content = btoa(bin);
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${relPath}`;
    const body = { message: msg, content, branch: c.branch || 'main' };
    if (existing?.sha) body.sha = existing.sha;
    const r = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`GitHub 写入 ${relPath} 失败 (${r.status})`);
    return true;
  }

  async function syncToGithub(btn) {
    await withBusy(btn, async () => {
      try {
        await ghWriteJson('source/publisher/personas.json', { version: 1, updatedAt: new Date().toISOString(), custom: pState.customPersonas }, 'chore(publisher): sync personas.json');
        await ghWriteJson('source/publisher/platforms.json', { version: 1, updatedAt: new Date().toISOString(), custom: pState.customPlatforms }, 'chore(publisher): sync platforms.json');
        await ghWriteJson('source/publisher/banwords.json', { version: 1, updatedAt: new Date().toISOString(), global: pState.banwords.global }, 'chore(publisher): sync banwords.json');
        toast('✅ 人格库、平台档案与禁用词表已同步到 GitHub！', 'ok');
      } catch (e) {
        toast('同步失败：' + e.message, 'err');
      }
    });
  }
  async function pullFromGithub(btn) {
    await withBusy(btn, async () => {
      try {
        let pulled = 0;
        const p = await ghReadJson('source/publisher/personas.json');
        if (p?.data?.custom && Array.isArray(p.data.custom)) { pState.customPersonas = p.data.custom; saveCustomPersonas(); pulled++; }
        const pl = await ghReadJson('source/publisher/platforms.json');
        if (pl?.data?.custom && typeof pl.data.custom === 'object') { pState.customPlatforms = pl.data.custom; saveCustomPlatforms(); pulled++; }
        const bw = await ghReadJson('source/publisher/banwords.json');
        if (bw?.data?.global && Array.isArray(bw.data.global)) { pState.banwords.global = bw.data.global; saveBanwords(); pulled++; }
        refreshAllPersonaUI();
        toast(pulled ? `✅ 已从 GitHub 拉取 ${pulled} 项云端配置` : 'GitHub 仓库暂无已同步的配置文件', pulled ? 'ok' : '');
      } catch (e) {
        toast('拉取失败：' + e.message, 'err');
      }
    });
  }

  // ---------------- 8. UI 渲染：写作台顶部控制条 + 成稿区 AI 味评分条 ----------------
  function refreshSelectors() {
    const selP = $('#wbPersonaSel');
    if (selP) {
      const personas = getAllPersonas();
      const builtins = personas.filter(x => x.builtin);
      const customs = personas.filter(x => !x.builtin);
      selP.innerHTML =
        `<option value="none">不指定人格（默认）</option>` +
        `<optgroup label="内置 6 个人格">` +
        builtins.map(p => `<option value="${esc(p.id)}">${esc(p.emoji || '🎭')} ${esc(p.name)}</option>`).join('') +
        `</optgroup>` +
        (customs.length ? `<optgroup label="我的 / 导入人格">${customs.map(p => `<option value="${esc(p.id)}">${esc(p.emoji || '✨')} ${esc(p.name)}</option>`).join('')}</optgroup>` : '') +
        `<option value="__add_paste__">＋ 粘贴 / 导入新人格…</option>`;
      selP.value = pState.pref.personaId || 'none';
    }

    const selPl = $('#wbPlatformSel');
    if (selPl) {
      const platforms = getAllPlatforms();
      const cats = [...new Set(platforms.map(p => p.cat))];
      selPl.innerHTML = cats.map(c =>
        `<optgroup label="${esc(c)}">` +
        platforms.filter(p => p.cat === c).map(p => `<option value="${esc(p.id)}">${esc(p.emoji || '📱')} ${esc(p.name)}</option>`).join('') +
        `</optgroup>`
      ).join('');
      selPl.value = pState.pref.platformId || 'blog';
    }

    const deaiBtn = $('#btnWbDeaiToggle');
    if (deaiBtn) {
      const on = !!pState.pref.deaiEnabled;
      const stMap = { light: '轻', medium: '中', heavy: '重' };
      deaiBtn.classList.toggle('on', on);
      deaiBtn.textContent = on ? `🧹 去AI味 ●开(${stMap[pState.pref.deaiStrength] || '中'})` : '🧹 去AI味 ○关';
    }
  }

  function updateDeaiBarFromText(text, target = 'main') {
    const ana = analyzeAiFlavor(text);
    const bar = target === 'fr' ? $('#frDeaiBar') : $('#mainDeaiBar');
    if (!bar) return;
    const cls = ana.score <= 25 ? 'good' : (ana.score <= 55 ? 'mid' : 'high');
    const prevScore = pState.lastDeai && pState.lastDeai.target === target && pState.lastDeai.after === text ? pState.lastDeai.beforeScore : null;
    const scoreTxt = prevScore != null ? `AI 味 ${prevScore} → ${ana.score}` : `AI 味 ${ana.score}`;
    const warnCnt = pState.lastDeai && pState.lastDeai.target === target ? (pState.lastDeai.factWarnings?.length || 0) : 0;
    bar.innerHTML = `
      <span class="deai-pill ${cls}" title="0 额度本地规则实时检测">${scoreTxt}（命中 ${ana.hits.length} 句）</span>
      ${warnCnt ? `<span class="deai-pill high" title="事实保护检测到数字或专名变动">⚠ 事实提醒 ${warnCnt}</span>` : ''}
      <button type="button" class="deai-mini" data-deai-act="local" data-target="${target}" title="0 额度本地快速清理套话">⚡ 本地快洗(0额度)</button>
      <button type="button" class="deai-mini" data-deai-act="ai" data-target="${target}" title="仅改写命中句（消耗 1 次额度，带事实保护）">✨ AI 只改命中句</button>
      <button type="button" class="deai-mini" data-deai-act="diff" data-target="${target}">🔍 逐句对照</button>
      <button type="button" class="deai-mini pri-mini" data-deai-act="multi" data-target="${target}">🚀 一稿多发</button>
    `;
    bar.querySelectorAll('[data-deai-act]').forEach(btn => {
      btn.onclick = () => handleDeaiAction(btn.dataset.deaiAct, btn.dataset.target, btn);
    });
  }

  async function handleDeaiAction(act, target, btn) {
    const el = target === 'fr' ? $('#frBody') : $('#body');
    const txt = el?.value || '';
    if (act === 'multi') return openMultiPlatformModal(target);
    if (!txt.trim()) return toast('正文为空，请先写或生成内容', 'err');
    if (act === 'local') {
      const res = runLocalDeaiClean(txt);
      pState.lastDeai = { ...res, target };
      if (!res.diffs.length) {
        toast(`本地检测 AI 味 ${res.beforeScore}，暂无可直接机械替换的套话，可点「AI 只改命中句」`, '');
      } else {
        el.value = res.after;
        if (target === 'fr' && typeof updateFrWordCount === 'function') updateFrWordCount();
        else { if (typeof markDirty === 'function') markDirty(); if (typeof updatePreview === 'function') updatePreview(); }
        toast(`本地零额度快洗完成：AI 味 ${res.beforeScore} → ${res.afterScore}（改了 ${res.diffs.length} 句）`, 'ok');
      }
      updateDeaiBarFromText(el.value, target);
      return;
    }
    if (act === 'ai') {
      if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
      await withBusy(btn, async () => {
        try {
          const res = await runAiDeaiRewrite(txt);
          pState.lastDeai = { ...res, target };
          if (res.diffs.length) {
            el.value = res.after;
            if (target === 'fr' && typeof updateFrWordCount === 'function') updateFrWordCount();
            else { if (typeof markDirty === 'function') markDirty(); if (typeof updatePreview === 'function') updatePreview(); }
            toast(`AI 精准去味完成：AI 味 ${res.beforeScore} → ${res.afterScore}（改了 ${res.diffs.length} 句）`, 'ok');
            if (res.factWarnings.length) openDeaiDiffModal(target);
          }
          updateDeaiBarFromText(el.value, target);
        } catch (e) {
          toast('去 AI 味改写失败：' + e.message, 'err');
        }
      });
      return;
    }
    if (act === 'diff') {
      openDeaiDiffModal(target);
    }
  }

  // ---------------- 9. 动态注入四大弹窗（人格库 / 逐句对照 / 一稿多发 / 粘贴导入） ----------------
  function ensureModalsDom() {
    if ($('#personaModal')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
<!-- 🎭 人格库 / 平台档案 / 禁用词表 统一管理弹窗 -->
<div class="modal" id="personaModal"><div class="box" style="max-width:980px">
  <div class="hd">
    <span>🎭 人格库 · 平台档案 · 去 AI 味设置</span>
    <div class="sp"></div>
    <button type="button" id="btnPmPullGh" title="从 GitHub 仓库拉取同步配置">⬇ 拉取云端</button>
    <button type="button" id="btnPmPushGh" title="将人格/平台/禁用词同步到 GitHub 仓库">☁ 同步到 GitHub</button>
    <button type="button" onclick="closeModal('personaModal')">关闭</button>
  </div>
  <div class="bd" style="display:grid;gap:12px;max-height:84vh;overflow:auto">
    <div class="pm-tabs" id="pmTabs">
      <button type="button" class="on" data-pmtab="personas">🎭 人格库</button>
      <button type="button" data-pmtab="paste">＋ 粘贴/导入人格</button>
      <button type="button" data-pmtab="ai">✨ AI 生成 / 学文风</button>
      <button type="button" data-pmtab="platforms">📱 平台档案 (17)</button>
      <button type="button" data-pmtab="banwords">🧹 去 AI 味与禁用词表</button>
    </div>

    <!-- Tab 1: 人格卡片墙 -->
    <div class="pm-pane" data-pmpane="personas">
      <div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:10px">
        <button type="button" class="pri" id="btnPmGoPaste">＋ 粘贴人格提示词</button>
        <button type="button" id="btnPmImportFiles">📂 批量导入 (.json/.md/.txt)</button>
        <button type="button" id="btnPmNewForm">✎ 表单新建人格</button>
        <button type="button" id="btnPmExportJson">⬇ 导出我的人格 JSON</button>
        <div class="sp"></div>
        <span class="hint" id="pmCountHint"></span>
      </div>
      <div class="pm-sec-title">内置 6 个人格（只读 · 可「复制为我的」后修改）</div>
      <div class="pm-grid" id="pmBuiltinGrid"></div>
      <div class="pm-sec-title" style="margin-top:14px">我的人格 / 导入的人格</div>
      <div class="pm-grid" id="pmCustomGrid"></div>
    </div>

    <!-- Tab 2: 粘贴人格提示词 / 表单编辑 -->
    <div class="pm-pane" data-pmpane="paste" style="display:none">
      <div class="row" style="gap:8px;margin-bottom:8px">
        <button type="button" class="topic-tag on" id="btnPmModeRaw">📋 整段提示词模式（推荐 · 原样保存）</button>
        <button type="button" class="topic-tag" id="btnPmModeFields">🧩 字段化精细编辑</button>
        <div class="sp"></div>
        <span class="hint" id="pmEditStatus">新建人格卡</span>
      </div>
      <input type="hidden" id="pmEditId" value="">
      <div class="fr-grid" style="margin-bottom:8px">
        <div class="c3"><label>头像 Emoji（可选）</label><input id="pmEmoji" placeholder="如 🌶 / ☕ / 🦊" value="✨"></div>
        <div class="c4"><label>人格名称（粘贴模式可选填）</label><input id="pmName" placeholder="如：餐饮老炮儿 / 温柔闺蜜"></div>
        <div class="c5"><label>一句话简介（可选）</label><input id="pmTagline" placeholder="列表里一眼识别的特征"></div>
      </div>
      <div id="pmRawWrap" style="display:grid;gap:6px">
        <label>整段人格提示词（直接把你在本地生成的提示词整段粘贴进来，原样保存不拆字段）</label>
        <textarea id="pmRawPrompt" rows="10" placeholder="粘贴整段人格提示词…&#10;例如：你是一位做了15年社区餐饮的老板，说话直爽爱算硬账，讨厌花架子……"></textarea>
      </div>
      <div id="pmFieldsWrap" style="display:none;gap:8px">
        <div class="fr-grid">
          <div class="c6"><label>身份与阅历</label><input id="pmIdentity" placeholder="如：摆摊 10 年的老板"></div>
          <div class="c6"><label>立场与价值观</label><input id="pmStance" placeholder="站谁、反对什么"></div>
          <div class="c6"><label>语气与节奏</label><input id="pmTone" placeholder="短句/反问/冷幽默"></div>
          <div class="c6"><label>口头禅（顿号/逗号隔开，5–8 个）</label><input id="pmCatch" placeholder="说白了、我见过太多、账不是这么算的"></div>
          <div class="c6"><label>人格专属禁用词（叠加在全局禁用词上）</label><input id="pmBan" placeholder="赋能、底层逻辑、闭环"></div>
          <div class="c6"><label>必带元素</label><input id="pmMust" placeholder="具体数字、亲身场景、反例"></div>
          <div class="c12"><label>文风样本（1–3 段示范文字）</label><textarea id="pmSamples" rows="3" placeholder="粘贴 1~3 段代表该人格说话风格的示范文字"></textarea></div>
        </div>
      </div>
      <div class="row" style="gap:8px;margin-top:10px">
        <button type="button" class="pri" id="btnPmSaveCard">💾 保存人格卡并选用</button>
        <button type="button" id="btnPmResetForm">清空重置</button>
      </div>
    </div>

    <!-- Tab 3: 站内 AI 生成人格 & 从文章学文风 -->
    <div class="pm-pane" data-pmpane="ai" style="display:none">
      <div class="pm-ai-box">
        <div class="pm-sec-title">✨ 一句话 AI 生成人格卡（含试写，消耗 1 次额度）</div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input id="pmAiNeed" style="flex:1;min-width:240px" placeholder="如：一个爱怼、懂行的餐饮老炮儿 / 面向宝妈的温柔省钱闺蜜">
          <button type="button" class="pri" id="btnPmAiGen">✨ 生成人格卡 + 试写</button>
        </div>
        <div id="pmAiPreview" style="display:none;margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid #c7d7fe;background:#f5f8ff;display:none;gap:8px"></div>
      </div>
      <div class="pm-ai-box" style="margin-top:12px">
        <div class="pm-sec-title">📚 从已有文章学文风（消耗 1 次额度）</div>
        <div class="hint" style="margin-bottom:6px">粘贴 1~3 篇你喜欢的文章（或点右侧直接填入当前编辑器文章），AI 自动提取文风指纹并填好人格卡</div>
        <div class="row" style="gap:8px;margin-bottom:6px">
          <button type="button" id="btnPmLoadCurPost">📥 载入当前编辑区正文</button>
          <button type="button" class="pri" id="btnPmLearnStyle">🧠 提取文风并生成人格卡</button>
        </div>
        <textarea id="pmLearnText" rows="6" placeholder="粘贴 1~3 篇代表你想要文风的文章片段…"></textarea>
      </div>
    </div>

    <!-- Tab 4: 17 个平台档案管理 -->
    <div class="pm-pane" data-pmpane="platforms" style="display:none">
      <div class="row" style="gap:8px;margin-bottom:10px;flex-wrap:wrap">
        <span class="hint">已一次性内置全部 17 个主流平台档案，点击任意平台可编辑其长度/结构/标题/排版/禁用词，也可新增自定义平台。</span>
        <div class="sp"></div>
        <button type="button" class="pri" id="btnPlAdd">＋ 新增自定义平台</button>
      </div>
      <div class="s5-two">
        <div class="s5-left" id="plList"></div>
        <div class="s5-right" id="plEditor"></div>
      </div>
    </div>

    <!-- Tab 5: 去 AI 味强度 & 三层禁用词表 -->
    <div class="pm-pane" data-pmpane="banwords" style="display:none">
      <div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:10px;padding:10px 12px;border-radius:10px;background:#f7f9ff;border:1px solid #d5dcfa">
        <label style="margin:0;display:flex;align-items:center;gap:6px;color:var(--text);font-weight:600;cursor:pointer">
          <input type="checkbox" id="bwDeaiEnabled" style="width:auto"> 默认开启「去 AI 味」
        </label>
        <label style="margin:0">去味强度：</label>
        <select id="bwDeaiStrength" style="width:auto">
          <option value="light">轻（仅避开明显套话）</option>
          <option value="medium">中（默认 · 推荐）</option>
          <option value="heavy">重（彻底大白话去公文腔）</option>
        </select>
      </div>
      <label>全局禁用词表（顿号/逗号/换行分隔，自动与当前人格禁用词 + 当前平台禁用词叠加生效）</label>
      <textarea id="bwGlobalText" rows="6"></textarea>
      <div class="row" style="gap:8px;margin-top:8px">
        <button type="button" class="pri" id="btnBwSave">💾 保存全局禁用词</button>
        <button type="button" id="btnBwReset">恢复默认词表</button>
      </div>
      <div class="hint" id="bwEffectiveHint" style="margin-top:8px;line-height:1.6"></div>
    </div>
  </div>
</div></div>

<!-- 🔍 去 AI 味逐句对照 & 单句还原弹窗 -->
<div class="modal" id="deaiDiffModal"><div class="box" style="max-width:860px">
  <div class="hd"><span>🔍 去 AI 味检测与逐句对照</span><div class="sp"></div><button type="button" onclick="closeModal('deaiDiffModal')">关闭</button></div>
  <div class="bd" style="display:grid;gap:10px;max-height:82vh;overflow:auto">
    <div id="deaiDiffSummary" class="fp-bar"></div>
    <div id="deaiFactWarn" class="fr-trunc-warn" style="display:none"></div>
    <div id="deaiDiffList" style="display:grid;gap:8px"></div>
  </div>
</div></div>

<!-- 🚀 一稿多发：多选平台批量生成弹窗 -->
<div class="modal" id="multiPlatformModal"><div class="box" style="max-width:960px">
  <div class="hd"><span>🚀 一稿多发 · 多选平台批量改写（沿用当前人格）</span><div class="sp"></div><button type="button" onclick="closeModal('multiPlatformModal')">关闭</button></div>
  <div class="bd" style="display:grid;gap:12px;max-height:84vh;overflow:auto">
    <div class="fp-bar" id="mpHeaderBar"></div>
    <div id="mpPlatformChecks" style="display:grid;gap:8px"></div>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="pri" id="btnMpRunBatch">🚀 批量生成所选平台版本</button>
      <span class="hint" id="mpQuotaEst">请勾选要生成的目标平台（1 次额度 / 平台）</span>
      <div class="sp"></div>
      <button type="button" id="btnMpClearAll">清空已生成版本</button>
    </div>
    <div id="mpResultArea" style="display:none;gap:8px">
      <div class="pm-tabs" id="mpResultTabs"></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <b id="mpCurTitle"></b>
        <div class="sp"></div>
        <button type="button" id="btnMpCopy">📋 复制本平台版本</button>
        <button type="button" id="btnMpRewriteOne">↺ 单独重写</button>
        <button type="button" id="btnMpRestoreOne" style="display:none">↶ 还原上一版</button>
        <button type="button" id="btnMpFillEditor">📥 填入编辑区</button>
      </div>
      <textarea id="mpResultText" rows="12" style="width:100%;font:14px/1.75 Consolas,'Microsoft YaHei',monospace"></textarea>
    </div>
  </div>
</div></div>

<input type="file" id="pmImportFilePick" accept=".json,.md,.txt" multiple hidden>
`;
    document.body.appendChild(wrap);
    bindModalEvents();
  }

  // ---------------- 10. 人格库 / 平台档案 / 逐句对照 / 一稿多发 交互逻辑 ----------------
  let curPmTab = 'personas';
  let curPlEditId = 'blog';
  let curMpTarget = 'main';
  let curMpActivePl = '';
  let lastAiGenCard = null;

  function switchPmTab(tab) {
    curPmTab = tab;
    $('#pmTabs')?.querySelectorAll('[data-pmtab]').forEach(b => b.classList.toggle('on', b.dataset.pmtab === tab));
    $('#personaModal')?.querySelectorAll('[data-pmpane]').forEach(p => { p.style.display = p.dataset.pmpane === tab ? '' : 'none'; });
    if (tab === 'personas') renderPersonaWall();
    if (tab === 'platforms') renderPlatformManager();
    if (tab === 'banwords') renderBanwordsPane();
  }

  function renderPersonaWall() {
    const curId = pState.pref.personaId;
    const cardHtml = (p) => `
      <div class="pm-card ${p.id === curId ? 'on' : ''}">
        <div class="pm-card-hd">
          <span class="pm-emo">${esc(p.emoji || '🎭')}</span>
          <div style="min-width:0;flex:1">
            <div class="pm-name">${esc(p.name)} ${p.mode === 'raw' ? '<span class="pm-tag">提示词</span>' : ''}</div>
            <div class="pm-sub">${esc(p.tagline || (p.rawPrompt ? p.rawPrompt.slice(0, 36) + '…' : ''))}</div>
          </div>
        </div>
        ${p.platforms ? `<div class="hint" style="font-size:11.5px">适用：${esc(p.platforms)}</div>` : ''}
        <div class="pm-ops">
          <button type="button" class="${p.id === curId ? 'pri' : ''}" data-pmact="use" data-id="${esc(p.id)}">${p.id === curId ? '✓ 当前使用' : '选用'}</button>
          ${p.builtin
            ? `<button type="button" data-pmact="clone" data-id="${esc(p.id)}">复制为我的</button>`
            : `<button type="button" data-pmact="edit" data-id="${esc(p.id)}">编辑</button><button type="button" class="danger" data-pmact="del" data-id="${esc(p.id)}">删除</button>`}
        </div>
      </div>`;
    $('#pmBuiltinGrid').innerHTML = BUILTIN_PERSONAS.map(cardHtml).join('');
    $('#pmCustomGrid').innerHTML = pState.customPersonas.length
      ? pState.customPersonas.map(cardHtml).join('')
      : '<div class="hint" style="grid-column:1/-1;padding:12px;border:1px dashed var(--line);border-radius:10px;text-align:center">还没有自建或导入的人格，点上方「＋ 粘贴人格提示词」或「📂 批量导入」立即加入！</div>';
    $('#pmCountHint').textContent = `内置 6 个 · 我的 ${pState.customPersonas.length} 个`;

    $('#personaModal').querySelectorAll('[data-pmact]').forEach(btn => {
      btn.onclick = () => {
        const act = btn.dataset.pmact, id = btn.dataset.id;
        const p = getAllPersonas().find(x => x.id === id);
        if (!p) return;
        if (act === 'use') {
          pState.pref.personaId = id; savePref(); refreshAllPersonaUI();
          toast(`已切换人格：${p.emoji || ''} ${p.name}`, 'ok');
        } else if (act === 'clone') {
          const copy = { ...JSON.parse(JSON.stringify(p)), id: 'custom_' + Date.now().toString(36), builtin: false, name: p.name + '（我的）' };
          pState.customPersonas.unshift(copy); saveCustomPersonas();
          pState.pref.personaId = copy.id; savePref();
          refreshAllPersonaUI();
          loadPersonaIntoEditor(copy);
          switchPmTab('paste');
          toast('已复制为我的人格，可自由修改', 'ok');
        } else if (act === 'edit') {
          loadPersonaIntoEditor(p);
          switchPmTab('paste');
        } else if (act === 'del') {
          if (!confirm(`确定删除人格「${p.name}」吗？`)) return;
          pState.customPersonas = pState.customPersonas.filter(x => x.id !== id);
          saveCustomPersonas();
          if (pState.pref.personaId === id) { pState.pref.personaId = 'builtin_laojianghu'; savePref(); }
          refreshAllPersonaUI();
          toast('已删除人格', 'ok');
        }
      };
    });
  }

  function setPmEditorMode(mode) {
    const isRaw = mode === 'raw';
    $('#btnPmModeRaw').classList.toggle('on', isRaw);
    $('#btnPmModeFields').classList.toggle('on', !isRaw);
    $('#pmRawWrap').style.display = isRaw ? 'grid' : 'none';
    $('#pmFieldsWrap').style.display = isRaw ? 'none' : 'grid';
  }

  function resetPmEditor(mode = 'raw') {
    $('#pmEditId').value = '';
    $('#pmEmoji').value = '✨';
    $('#pmName').value = '';
    $('#pmTagline').value = '';
    $('#pmRawPrompt').value = '';
    $('#pmIdentity').value = '';
    $('#pmStance').value = '';
    $('#pmTone').value = '';
    $('#pmCatch').value = '';
    $('#pmBan').value = '';
    $('#pmMust').value = '';
    $('#pmSamples').value = '';
    $('#pmEditStatus').textContent = '新建人格卡';
    setPmEditorMode(mode);
  }

  function loadPersonaIntoEditor(p) {
    $('#pmEditId').value = p.id || '';
    $('#pmEmoji').value = p.emoji || '✨';
    $('#pmName').value = p.name || '';
    $('#pmTagline').value = p.tagline || '';
    $('#pmRawPrompt').value = p.rawPrompt || '';
    $('#pmIdentity').value = p.identity || '';
    $('#pmStance').value = p.stance || '';
    $('#pmTone').value = p.tone || '';
    $('#pmCatch').value = Array.isArray(p.catchphrases) ? p.catchphrases.join('、') : (p.catchphrases || '');
    $('#pmBan').value = Array.isArray(p.banwords) ? p.banwords.join('、') : (p.banwords || '');
    $('#pmMust').value = p.mustInclude || '';
    $('#pmSamples').value = p.samples || '';
    $('#pmEditStatus').textContent = `正在编辑：${p.name}`;
    setPmEditorMode(p.mode === 'fields' ? 'fields' : 'raw');
  }

  function renderPlatformManager() {
    const all = getAllPlatforms();
    const cats = [...new Set(all.map(p => p.cat))];
    $('#plList').innerHTML = cats.map(c =>
      `<div class="pm-sec-title" style="margin:6px 4px">${esc(c)}</div>` +
      all.filter(p => p.cat === c).map(p =>
        `<button type="button" class="pl-item ${p.id === curPlEditId ? 'on' : ''}" data-plid="${esc(p.id)}">${esc(p.emoji || '📱')} ${esc(p.name)}</button>`
      ).join('')
    ).join('');
    $('#plList').querySelectorAll('[data-plid]').forEach(b => {
      b.onclick = () => { curPlEditId = b.dataset.plid; renderPlatformManager(); };
    });

    const cur = all.find(p => p.id === curPlEditId) || all[0];
    if (!cur) return;
    $('#plEditor').innerHTML = `
      <div class="row" style="gap:8px">
        <b>${esc(cur.emoji || '📱')} ${esc(cur.name)}</b>
        <span class="hint">${cur.builtin ? '内置档案（修改将覆盖保存）' : '自定义平台'}</span>
        <div class="sp"></div>
        ${!cur.builtin ? `<button type="button" class="danger" id="btnPlDel">删除平台</button>` : ''}
      </div>
      <div class="fr-grid">
        <div class="c4"><label>平台名称</label><input id="plName" value="${esc(cur.name)}"></div>
        <div class="c4"><label>类别</label><input id="plCat" value="${esc(cur.cat)}"></div>
        <div class="c4"><label>建议长度/时长</label><input id="plLen" value="${esc(cur.length || '')}"></div>
        <div class="c12"><label>结构模板</label><textarea id="plStruct" rows="2">${esc(cur.structure || '')}</textarea></div>
        <div class="c6"><label>标题规则</label><textarea id="plTitle" rows="2">${esc(cur.titleRule || '')}</textarea></div>
        <div class="c6"><label>排版与格式</label><textarea id="plFormat" rows="2">${esc(cur.formatRule || '')}</textarea></div>
        <div class="c6"><label>标签与互动规则</label><input id="plTag" value="${esc(cur.tagRule || '')}"></div>
        <div class="c6"><label>平台专属禁用词（逗号/顿号隔开）</label><input id="plBan" value="${esc(Array.isArray(cur.banwords) ? cur.banwords.join('、') : (cur.banwords || ''))}"></div>
        <div class="c12"><label>平台敏感词/违禁红线</label><input id="plSens" value="${esc(cur.sensitive || '')}"></div>
      </div>
      <div class="row" style="gap:8px">
        <button type="button" class="pri" id="btnPlSave">💾 保存平台档案</button>
        <button type="button" id="btnPlUse">设为当前写作平台</button>
      </div>
    `;
    $('#btnPlSave').onclick = () => {
      const updated = {
        ...cur,
        name: $('#plName').value.trim() || cur.name,
        cat: $('#plCat').value.trim() || '其他',
        length: $('#plLen').value.trim(),
        structure: $('#plStruct').value.trim(),
        titleRule: $('#plTitle').value.trim(),
        formatRule: $('#plFormat').value.trim(),
        tagRule: $('#plTag').value.trim(),
        banwords: $('#plBan').value.split(/[、,，\n]+/).map(x => x.trim()).filter(Boolean),
        sensitive: $('#plSens').value.trim(),
      };
      pState.customPlatforms[cur.id] = updated;
      saveCustomPlatforms();
      refreshAllPersonaUI();
      renderPlatformManager();
      toast(`已保存「${updated.name}」平台档案`, 'ok');
    };
    $('#btnPlUse').onclick = () => {
      pState.pref.platformId = cur.id; savePref(); refreshSelectors();
      toast(`已切换默认写作平台：${cur.name}`, 'ok');
    };
    if ($('#btnPlDel')) {
      $('#btnPlDel').onclick = () => {
        if (!confirm(`确定删除自定义平台「${cur.name}」？`)) return;
        delete pState.customPlatforms[cur.id];
        saveCustomPlatforms();
        curPlEditId = 'blog';
        refreshAllPersonaUI();
        renderPlatformManager();
        toast('已删除平台', 'ok');
      };
    }
  }

  function renderBanwordsPane() {
    $('#bwDeaiEnabled').checked = !!pState.pref.deaiEnabled;
    $('#bwDeaiStrength').value = pState.pref.deaiStrength || 'medium';
    $('#bwGlobalText').value = (pState.banwords.global || []).join('、');
    const eff = getEffectiveBanwords();
    $('#bwEffectiveHint').textContent = `当前生效三层禁用词共 ${eff.length} 个（全局 ${pState.banwords.global.length} + 当前人格 + 当前平台）。`;
  }

  function openDeaiDiffModal(target = 'main') {
    const el = target === 'fr' ? $('#frBody') : $('#body');
    const curText = el?.value || '';
    const ana = analyzeAiFlavor(curText);
    const last = pState.lastDeai && pState.lastDeai.target === target ? pState.lastDeai : null;
    $('#deaiDiffSummary').innerHTML = last
      ? `<b>去 AI 味对照</b>：AI 味评分 <b>${last.beforeScore} → ${last.afterScore}</b> · 共改写 <b>${last.diffs.length}</b> 句 · 当前仍有 ${ana.hits.length} 句命中规则`
      : `<b>实时本地检测（0 额度）</b>：当前 AI 味评分 <b>${ana.score}</b> · 命中 <b>${ana.hits.length}</b> 句（点成稿区「⚡ 本地快洗」或「✨ AI 只改命中句」即可生成逐句对照）`;

    const fw = $('#deaiFactWarn');
    if (last?.factWarnings?.length) {
      fw.style.display = 'flex';
      fw.innerHTML = `<b>⚠ 事实保护校验标红：</b>${last.factWarnings.map(w => esc(w)).join('；')}`;
    } else {
      fw.style.display = 'none';
    }

    const list = $('#deaiDiffList');
    if (last?.diffs?.length) {
      list.innerHTML = last.diffs.map((d, i) => `
        <div class="deai-diff-card ${d.restored ? 'restored' : ''}">
          <div class="row" style="gap:8px;margin-bottom:4px">
            <span class="hint">问题：${esc(d.reason)}</span>
            <div class="sp"></div>
            <button type="button" class="deai-mini" data-restore="${i}">${d.restored ? '↷ 重新应用改写' : '↶ 还原此句'}</button>
          </div>
          <div class="deai-old">- 原句：${esc(d.orig)}</div>
          <div class="deai-new">+ 改后：${esc(d.fixed)}</div>
        </div>`).join('');
      list.querySelectorAll('[data-restore]').forEach(btn => {
        btn.onclick = () => {
          const d = last.diffs[Number(btn.dataset.restore)];
          if (!d || !el) return;
          if (!d.restored) {
            el.value = el.value.replace(d.fixed, d.orig);
            d.restored = true;
          } else {
            el.value = el.value.replace(d.orig, d.fixed);
            d.restored = false;
          }
          if (target === 'fr' && typeof updateFrWordCount === 'function') updateFrWordCount();
          else { if (typeof markDirty === 'function') markDirty(); if (typeof updatePreview === 'function') updatePreview(); }
          updateDeaiBarFromText(el.value, target);
          openDeaiDiffModal(target);
        };
      });
    } else if (ana.hits.length) {
      list.innerHTML = ana.hits.map(h => `
        <div class="deai-diff-card">
          <div class="hint" style="margin-bottom:4px;color:#b45309">⚠ ${esc(h.reasons.join('；'))}</div>
          <div>${esc(h.orig)}</div>
        </div>`).join('');
    } else {
      list.innerHTML = '<div class="hint" style="text-align:center;padding:18px">🎉 很自然！未检测到明显的 AI 套话或机械句式。</div>';
    }
    openModal('deaiDiffModal');
  }

  // ---------------- 11. 一稿多发：多选平台批量生成 ----------------
  function openMultiPlatformModal(target = 'main') {
    curMpTarget = target;
    const p = getCurPersona();
    $('#mpHeaderBar').innerHTML = `当前沿用人格：<b>${p ? `${esc(p.emoji || '🎭')} ${esc(p.name)}` : '默认（无特定人格）'}</b> · 去 AI 味：<b>${pState.pref.deaiEnabled ? '开启' : '关闭'}</b>`;

    const all = getAllPlatforms();
    const cats = [...new Set(all.map(x => x.cat))];
    $('#mpPlatformChecks').innerHTML = cats.map(c => `
      <div class="mp-cat-box">
        <div class="pm-sec-title">${esc(c)}</div>
        <div class="topic-tags">
          ${all.filter(x => x.cat === c).map(x => {
            const hasOut = !!pState.multiOut[x.id]?.text;
            return `<label class="mp-chk"><input type="checkbox" class="mp-pl-cb" value="${esc(x.id)}" style="width:auto"> ${esc(x.emoji || '')} ${esc(x.name)}${hasOut ? ' <span style="color:#15803d">✓</span>' : ''}</label>`;
          }).join('')}
        </div>
      </div>`).join('');

    const syncQuota = () => {
      const cnt = document.querySelectorAll('.mp-pl-cb:checked').length;
      $('#mpQuotaEst').textContent = cnt ? `已选 ${cnt} 个平台 · 预计消耗 ${cnt} 次 AI 额度（1 次/平台）` : '请勾选要生成的目标平台（1 次额度 / 平台）';
    };
    document.querySelectorAll('.mp-pl-cb').forEach(cb => cb.onchange = syncQuota);
    syncQuota();
    renderMultiOutTabs();
    openModal('multiPlatformModal');
  }

  function renderMultiOutTabs() {
    const keys = Object.keys(pState.multiOut).filter(k => pState.multiOut[k]?.text);
    const area = $('#mpResultArea');
    if (!keys.length) { area.style.display = 'none'; return; }
    area.style.display = 'grid';
    if (!curMpActivePl || !pState.multiOut[curMpActivePl]) curMpActivePl = keys[0];
    const all = getAllPlatforms();
    $('#mpResultTabs').innerHTML = keys.map(k => {
      const pl = all.find(x => x.id === k);
      return `<button type="button" class="${k === curMpActivePl ? 'on' : ''}" data-mptab="${esc(k)}">${esc(pl?.emoji || '📱')} ${esc(pl?.name || k)}</button>`;
    }).join('');
    $('#mpResultTabs').querySelectorAll('[data-mptab]').forEach(b => {
      b.onclick = () => { curMpActivePl = b.dataset.mptab; renderMultiOutTabs(); };
    });
    const rec = pState.multiOut[curMpActivePl];
    const pl = all.find(x => x.id === curMpActivePl);
    $('#mpCurTitle').textContent = `${pl?.emoji || ''} ${pl?.name || curMpActivePl} · ${rec.personaName || ''} · ${rec.time || ''}`;
    $('#mpResultText').value = rec.text || '';
    $('#btnMpRestoreOne').style.display = rec.prevText ? '' : 'none';
  }

  async function generateForPlatform(plId, srcTitle, srcBody) {
    const pl = getAllPlatforms().find(x => x.id === plId);
    const persona = getCurPersona();
    if (!pl) return;
    const prompt = `请将下面这篇文章改写为「${pl.name}（${pl.cat}）」的专属发布版本。
严格保持原核心观点、事实、数字与案例不走样，完全沿用当前人格的说话口吻，但彻底按目标平台的格式、长度、标题与互动规律重构。

${buildCombinedInjection(persona, pl)}

【原标题】${srcTitle || '（无标题）'}
【原正文】
${srcBody}

请直接输出可直接复制发布的完整成品（包含该平台所需的标题/封面文案/正文/话题标签），不要输出额外解释。`;
    const text = await window.BP_CORE.callGemini(prompt, { model: state.aiModel, temperature: 0.85, _skipPersonaInject: true });
    if (typeof refreshAiUsage === 'function') await refreshAiUsage();
    const prevText = pState.multiOut[plId]?.text || '';
    pState.multiOut[plId] = {
      text: String(text || '').trim(),
      prevText,
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      personaName: persona ? `${persona.emoji || ''}${persona.name}` : '默认',
    };
    saveMultiOut();
  }

  // ---------------- 12. 绑定所有事件 ----------------
  function bindModalEvents() {
    $('#pmTabs').querySelectorAll('[data-pmtab]').forEach(b => b.onclick = () => switchPmTab(b.dataset.pmtab));
    $('#btnPmGoPaste').onclick = () => { resetPmEditor('raw'); switchPmTab('paste'); $('#pmRawPrompt').focus(); };
    $('#btnPmNewForm').onclick = () => { resetPmEditor('fields'); switchPmTab('paste'); $('#pmName').focus(); };
    $('#btnPmModeRaw').onclick = () => setPmEditorMode('raw');
    $('#btnPmModeFields').onclick = () => setPmEditorMode('fields');
    $('#btnPmResetForm').onclick = () => resetPmEditor($('#btnPmModeRaw').classList.contains('on') ? 'raw' : 'fields');

    $('#btnPmSaveCard').onclick = () => {
      const isRaw = $('#btnPmModeRaw').classList.contains('on');
      const id = $('#pmEditId').value || ('custom_' + Date.now().toString(36));
      const rawPrompt = $('#pmRawPrompt').value.trim();
      let name = $('#pmName').value.trim();
      if (isRaw) {
        if (!rawPrompt) return toast('请先粘贴人格提示词内容', 'err');
        if (!name) name = rawPrompt.split(/[\n。！？]/)[0].replace(/^#+\s*/, '').slice(0, 14) || ('导入人格 ' + (pState.customPersonas.length + 1));
      } else {
        if (!name) return toast('请填写人格名称', 'err');
      }
      const card = {
        id, builtin: false, mode: isRaw ? 'raw' : 'fields',
        emoji: $('#pmEmoji').value.trim() || '✨',
        name,
        tagline: $('#pmTagline').value.trim() || (isRaw ? rawPrompt.slice(0, 32) : $('#pmTone').value.trim()),
        rawPrompt: isRaw ? rawPrompt : '',
        identity: $('#pmIdentity').value.trim(),
        stance: $('#pmStance').value.trim(),
        tone: $('#pmTone').value.trim(),
        catchphrases: $('#pmCatch').value.split(/[、,，\n]+/).map(x => x.trim()).filter(Boolean),
        banwords: $('#pmBan').value.split(/[、,，\n]+/).map(x => x.trim()).filter(Boolean),
        mustInclude: $('#pmMust').value.trim(),
        samples: $('#pmSamples').value.trim(),
      };
      const idx = pState.customPersonas.findIndex(x => x.id === id);
      if (idx >= 0) pState.customPersonas[idx] = card;
      else pState.customPersonas.unshift(card);
      saveCustomPersonas();
      pState.pref.personaId = card.id;
      savePref();
      refreshAllPersonaUI();
      switchPmTab('personas');
      toast(`已保存并选用人格「${card.name}」`, 'ok');
    };

    // 批量导入 .json / .md / .txt
    $('#btnPmImportFiles').onclick = () => $('#pmImportFilePick').click();
    $('#pmImportFilePick').onchange = async (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length) return;
      let added = 0;
      for (const f of files) {
        const text = (await f.text()).trim();
        if (!text) continue;
        if (/\.json$/i.test(f.name)) {
          try {
            const parsed = JSON.parse(text);
            const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.custom) ? parsed.custom : [parsed]);
            arr.forEach(item => {
              if (!item || typeof item !== 'object') return;
              const c = {
                ...item,
                id: 'imp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
                builtin: false,
                mode: item.rawPrompt ? 'raw' : (item.mode || 'fields'),
                name: item.name || f.name.replace(/\.[^.]+$/, ''),
                emoji: item.emoji || '✨',
              };
              pState.customPersonas.unshift(c);
              added++;
            });
          } catch (_) {
            toast(`JSON 解析失败：${f.name}`, 'err');
          }
        } else {
          // .md / .txt 整段提示词原样保存
          const baseName = f.name.replace(/\.[^.]+$/, '');
          pState.customPersonas.unshift({
            id: 'imp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
            builtin: false,
            mode: 'raw',
            emoji: '📋',
            name: baseName,
            tagline: text.split(/\n/)[0].replace(/^#+\s*/, '').slice(0, 36),
            rawPrompt: text,
          });
          added++;
        }
      }
      if (added) {
        saveCustomPersonas();
        refreshAllPersonaUI();
        toast(`✅ 成功导入 ${added} 张人格卡！`, 'ok');
      }
    };

    $('#btnPmExportJson').onclick = () => {
      const blob = new Blob([JSON.stringify(pState.customPersonas, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `personas-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    };

    // P-5 AI 生成人格 + 试写
    $('#btnPmAiGen').onclick = async () => {
      const need = $('#pmAiNeed').value.trim();
      if (!need) return toast('请先用一句话描述你想要的人格', 'err');
      if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
      await withBusy($('#btnPmAiGen'), async () => {
        try {
          const prompt = `根据用户需求生成一张可直接用于中文写作的「人格卡」，并附一段 80 字左右的该人格口吻试写。
用户需求：${need}
严格输出 JSON，不要多余说明：
{"emoji":"单个emoji","name":"2-6字人格名","tagline":"一句话简介","identity":"身份与阅历","stance":"立场与价值观","tone":"语气与节奏","catchphrases":["口头禅1","口头禅2","口头禅3","口头禅4"],"banwords":["禁用词1","禁用词2","禁用词3"],"mustInclude":"必带元素","samples":"一段80字左右示范试写"}`;
          const raw = await window.BP_CORE.callGemini(prompt, { model: state.aiModel, temperature: 0.9, _skipPersonaInject: true });
          if (typeof refreshAiUsage === 'function') await refreshAiUsage();
          const m = String(raw || '').match(/\{[\s\S]*\}/);
          if (!m) throw new Error('返回 JSON 解析失败');
          lastAiGenCard = JSON.parse(m[0]);
          const box = $('#pmAiPreview');
          box.style.display = 'grid';
          box.innerHTML = `
            <div><b>${esc(lastAiGenCard.emoji || '✨')} ${esc(lastAiGenCard.name)}</b> — ${esc(lastAiGenCard.tagline)}</div>
            <div class="hint">身份：${esc(lastAiGenCard.identity)} | 语气：${esc(lastAiGenCard.tone)}</div>
            <div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--line);font-size:13px"><b>试写：</b>${esc(lastAiGenCard.samples)}</div>
            <div class="row" style="gap:8px">
              <button type="button" class="pri" id="btnPmAiSave">💾 满意，保存并选用</button>
              <button type="button" id="btnPmAiEdit">✎ 送去表单微调</button>
            </div>`;
          $('#btnPmAiSave').onclick = () => {
            const card = { ...lastAiGenCard, id: 'ai_' + Date.now().toString(36), builtin: false, mode: 'fields' };
            pState.customPersonas.unshift(card); saveCustomPersonas();
            pState.pref.personaId = card.id; savePref();
            refreshAllPersonaUI(); switchPmTab('personas');
            toast(`已保存 AI 人格「${card.name}」`, 'ok');
          };
          $('#btnPmAiEdit').onclick = () => {
            loadPersonaIntoEditor({ ...lastAiGenCard, id: '', mode: 'fields' });
            switchPmTab('paste');
          };
        } catch (e) { toast('生成失败：' + e.message, 'err'); }
      });
    };

    $('#btnPmLoadCurPost').onclick = () => {
      const t = $('#body')?.value?.trim();
      if (!t) return toast('当前编辑区正文为空', 'err');
      $('#pmLearnText').value = t.slice(0, 4000);
      toast('已载入当前编辑区正文', 'ok');
    };
    $('#btnPmLearnStyle').onclick = async () => {
      const sample = $('#pmLearnText').value.trim();
      if (sample.length < 100) return toast('请至少粘贴 100 字以上的文章样本', 'err');
      if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
      await withBusy($('#btnPmLearnStyle'), async () => {
        try {
          const prompt = `请分析以下文章样本的说话口吻、句式节奏、立场与口头禅，提炼成一张可复用的写作「人格卡」。严格输出 JSON：
{"emoji":"单个emoji","name":"文风人格名","tagline":"一句话特征","identity":"推测的写作者身份气质","stance":"价值观与表达立场","tone":"语气与句长节奏","catchphrases":["常用表达1","常用表达2","常用表达3"],"banwords":["该文风绝不会用的词1","词2"],"mustInclude":"高频表达元素","samples":"从样本中摘录的最具代表性的2句话"}

文章样本：
${sample.slice(0, 5000)}`;
          const raw = await window.BP_CORE.callGemini(prompt, { model: state.aiModel, temperature: 0.7, _skipPersonaInject: true });
          if (typeof refreshAiUsage === 'function') await refreshAiUsage();
          const m = String(raw || '').match(/\{[\s\S]*\}/);
          if (!m) throw new Error('文风解析失败');
          const card = JSON.parse(m[0]);
          loadPersonaIntoEditor({ ...card, id: '', mode: 'fields' });
          switchPmTab('paste');
          toast('已提炼文风指纹并填入表单，确认后点保存即可！', 'ok');
        } catch (e) { toast('学习文风失败：' + e.message, 'err'); }
      });
    };

    // 新增自定义平台
    $('#btnPlAdd').onclick = () => {
      const name = prompt('输入新平台名称（如：小红书视频 / 领英 / 知识星球）：', '');
      if (!name || !name.trim()) return;
      const id = 'pl_' + Date.now().toString(36);
      pState.customPlatforms[id] = {
        id, builtin: false, cat: '其他', name: name.trim(), emoji: '🌐',
        length: '500–1500 字', structure: '清晰分段', titleRule: '简洁抓人',
        formatRule: '自然易读', tagRule: '3–5 个标签', banwords: [], sensitive: '',
      };
      saveCustomPlatforms();
      curPlEditId = id;
      refreshAllPersonaUI();
      renderPlatformManager();
    };

    // 禁用词与去 AI 味设置
    $('#bwDeaiEnabled').onchange = () => { pState.pref.deaiEnabled = $('#bwDeaiEnabled').checked; savePref(); refreshSelectors(); };
    $('#bwDeaiStrength').onchange = () => { pState.pref.deaiStrength = $('#bwDeaiStrength').value; savePref(); refreshSelectors(); };
    $('#btnBwSave').onclick = () => {
      pState.banwords.global = $('#bwGlobalText').value.split(/[、,，\n]+/).map(x => x.trim()).filter(Boolean);
      saveBanwords();
      renderBanwordsPane();
      toast(`已保存 ${pState.banwords.global.length} 个全局禁用词`, 'ok');
    };
    $('#btnBwReset').onclick = () => {
      pState.banwords.global = [...DEFAULT_GLOBAL_BANWORDS];
      saveBanwords();
      renderBanwordsPane();
      toast('已恢复默认全局禁用词表', 'ok');
    };

    // GitHub 同步
    $('#btnPmPushGh').onclick = () => syncToGithub($('#btnPmPushGh'));
    $('#btnPmPullGh').onclick = () => pullFromGithub($('#btnPmPullGh'));

    // 一稿多发批量执行
    $('#btnMpRunBatch').onclick = async () => {
      const ids = [...document.querySelectorAll('.mp-pl-cb:checked')].map(x => x.value);
      if (!ids.length) return toast('请先勾选至少 1 个目标平台', 'err');
      const srcBody = (curMpTarget === 'fr' ? $('#frBody')?.value : $('#body')?.value || '').trim();
      const srcTitle = (curMpTarget === 'fr' ? ($('#frMetaTitle')?.value || $('#title')?.value) : $('#title')?.value || '').trim();
      if (!srcBody) return toast('原正文为空，无法转平台', 'err');
      if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
      if (ids.length >= 2 && !confirm(`即将为 ${ids.length} 个平台批量改写，预计消耗 ${ids.length} 次 AI 额度，确定开始吗？`)) return;
      await withBusy($('#btnMpRunBatch'), async () => {
        let ok = 0;
        for (const id of ids) {
          try {
            $('#mpQuotaEst').textContent = `正在生成 ${ok + 1} / ${ids.length} …`;
            await generateForPlatform(id, srcTitle, srcBody);
            curMpActivePl = id;
            ok++;
            renderMultiOutTabs();
          } catch (e) {
            toast(`平台 ${id} 生成失败：${e.message}`, 'err');
          }
        }
        $('#mpQuotaEst').textContent = `已完成 ${ok} / ${ids.length} 个平台版本`;
        if (ok) toast(`✅ 已批量生成 ${ok} 个平台版本！`, 'ok');
      });
    };

    $('#btnMpClearAll').onclick = () => {
      if (!confirm('清空当前已保存的多平台改写版本吗？')) return;
      pState.multiOut = {}; saveMultiOut(); renderMultiOutTabs();
    };
    $('#btnMpCopy').onclick = async () => {
      try { await navigator.clipboard.writeText($('#mpResultText').value); toast('已复制到剪贴板', 'ok'); }
      catch (_) { toast('复制失败，请手动全选复制', 'err'); }
    };
    $('#btnMpRewriteOne').onclick = async () => {
      if (!curMpActivePl) return;
      const srcBody = (curMpTarget === 'fr' ? $('#frBody')?.value : $('#body')?.value || '').trim();
      const srcTitle = $('#title')?.value?.trim() || '';
      if (!srcBody) return toast('原正文为空', 'err');
      await withBusy($('#btnMpRewriteOne'), async () => {
        try {
          await generateForPlatform(curMpActivePl, srcTitle, srcBody);
          renderMultiOutTabs();
          toast('已单独重写该平台版本（可随时还原上一版）', 'ok');
        } catch (e) { toast('重写失败：' + e.message, 'err'); }
      });
    };
    $('#btnMpRestoreOne').onclick = () => {
      const rec = pState.multiOut[curMpActivePl];
      if (!rec?.prevText) return;
      const tmp = rec.text;
      rec.text = rec.prevText;
      rec.prevText = tmp;
      saveMultiOut();
      renderMultiOutTabs();
      toast('已切换还原上一版', 'ok');
    };
    $('#btnMpFillEditor').onclick = () => {
      const v = $('#mpResultText').value.trim();
      if (!v) return;
      if (!confirm('将此平台版本填入当前编辑区正文吗？')) return;
      $('#body').value = v;
      if (typeof markDirty === 'function') markDirty();
      if (typeof updatePreview === 'function') updatePreview();
      updateDeaiBarFromText(v, 'main');
      closeModal('multiPlatformModal');
      toast('已填入编辑区正文', 'ok');
    };
  }

  function refreshAllPersonaUI() {
    refreshSelectors();
    if ($('#personaModal')?.classList.contains('show') && curPmTab === 'personas') renderPersonaWall();
  }

  function openPersonaModal(tab = 'personas') {
    ensureModalsDom();
    switchPmTab(tab);
    openModal('personaModal');
  }

  // 选中文字气泡：用当前/新人格重写选中段落
  async function rewriteSelectionWithPersona() {
    const ta = $('#body');
    if (!ta) return;
    const s = ta.selectionStart, e = ta.selectionEnd;
    const sel = ta.value.slice(s, e).trim();
    if (!sel) return toast('请先选中要重写的文字', 'err');
    if (typeof ensureAiReady === 'function' && !(await ensureAiReady())) return;
    const persona = getCurPersona();
    const label = persona ? `${persona.emoji || ''} ${persona.name}` : '自然口语';
    toast(`正在用「${label}」重写选中段落…`);
    try {
      const prompt = `请用以下人格与去 AI 味要求重写这段文字，保留原意和所有事实数字，直接输出改写后的文字：\n\n${buildCombinedInjection()}\n\n原段落：\n${sel}`;
      const fixed = (await window.BP_CORE.callGemini(prompt, { model: state.aiModel, temperature: 0.85, _skipPersonaInject: true })).trim();
      if (typeof refreshAiUsage === 'function') await refreshAiUsage();
      if (fixed) {
        ta.value = ta.value.slice(0, s) + fixed + ta.value.slice(e);
        if (typeof markDirty === 'function') markDirty();
        if (typeof updatePreview === 'function') updatePreview();
        updateDeaiBarFromText(ta.value, 'main');
        toast(`已用「${label}」重写选中文字`, 'ok');
      }
    } catch (err) {
      toast('重写失败：' + err.message, 'err');
    }
  }

  // ---------------- 13. 挂载到现有写作台、成稿区、左栏与选中气泡 ----------------
  function mountUiBindings() {
    ensureModalsDom();

    // 1) 写作台顶部：人格 × 平台 × 去AI味 控制条
    const wbStepper = $('#wbStepper');
    if (wbStepper && !$('#wbPersonaBar')) {
      const bar = document.createElement('div');
      bar.id = 'wbPersonaBar';
      bar.className = 'wb-persona-bar';
      bar.innerHTML = `
        <select id="wbPersonaSel" title="选择写作人格（自动注入四条路径）"></select>
        <select id="wbPlatformSel" title="选择目标发布平台（17 平台全覆盖）"></select>
        <button type="button" id="btnWbDeaiToggle" class="deai-toggle on" title="点击开关去 AI 味（右键或在人格库调强度）">🧹 去AI味 ●开(中)</button>
        <button type="button" id="btnWbOpenPersona" title="打开人格库 / 粘贴导入 / 平台档案">🎭</button>
      `;
      wbStepper.parentNode.insertBefore(bar, wbStepper);

      $('#wbPersonaSel').onchange = (e) => {
        if (e.target.value === '__add_paste__') {
          e.target.value = pState.pref.personaId || 'none';
          openPersonaModal('paste');
          resetPmEditor('raw');
          return;
        }
        pState.pref.personaId = e.target.value;
        savePref();
        const p = getCurPersona();
        toast(p ? `已切人格：${p.emoji || ''} ${p.name}` : '已关闭人格注入', 'ok');
      };
      $('#wbPlatformSel').onchange = (e) => {
        pState.pref.platformId = e.target.value;
        savePref();
        const pl = getCurPlatform();
        toast(`已切平台：${pl?.emoji || ''} ${pl?.name || ''}`, 'ok');
      };
      $('#btnWbDeaiToggle').onclick = () => {
        pState.pref.deaiEnabled = !pState.pref.deaiEnabled;
        savePref();
        refreshSelectors();
        toast(pState.pref.deaiEnabled ? '已开启默认去 AI 味' : '已临时关闭去 AI 味', '');
      };
      $('#btnWbOpenPersona').onclick = () => openPersonaModal('personas');
    }

    // 2) 成稿区底部（#stResultBody 底部 + 编辑器 .actions 上方）：常驻 AI 味评分条 + 一稿多发
    const editorActions = $('#editorSec .actions');
    if (editorActions && !$('#mainDeaiBar')) {
      const bar = document.createElement('div');
      bar.id = 'mainDeaiBar';
      bar.className = 'deai-bar';
      editorActions.parentNode.insertBefore(bar, editorActions);
    }
    const stResultBody = $('#stResultBody');
    if (stResultBody && !$('#frDeaiBar')) {
      const bar = document.createElement('div');
      bar.id = 'frDeaiBar';
      bar.className = 'deai-bar';
      stResultBody.appendChild(bar);
    }

    // 3) 选中文字气泡新增「🎭 换人格重写」
    const selBubble = $('#selBubble');
    if (selBubble && !$('#btnSelPersonaRewrite')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnSelPersonaRewrite';
      btn.textContent = '🎭 人格重写';
      btn.onmousedown = (e) => { e.preventDefault(); selBubble.classList.remove('show'); rewriteSelectionWithPersona(); };
      selBubble.appendChild(btn);
    }

    // 4) 正文输入节流更新 0 额度 AI 味评分
    let deaiTimer;
    $('#body')?.addEventListener('input', () => {
      clearTimeout(deaiTimer);
      deaiTimer = setTimeout(() => updateDeaiBarFromText($('#body').value, 'main'), 500);
    });
    $('#frBody')?.addEventListener('input', () => {
      clearTimeout(deaiTimer);
      deaiTimer = setTimeout(() => updateDeaiBarFromText($('#frBody').value, 'fr'), 500);
    });

    refreshSelectors();
    updateDeaiBarFromText($('#body')?.value || '', 'main');
    updateDeaiBarFromText($('#frBody')?.value || '', 'fr');
  }

  window.BP_PERSONA = {
    openPersonaModal,
    openPastePersona: () => { openPersonaModal('paste'); resetPmEditor('raw'); },
    openMultiPlatformModal,
    openDeaiDiffModal,
    rewriteSelectionWithPersona,
    analyzeAiFlavor,
    getCurPersona,
    getCurPlatform,
    refreshAllPersonaUI,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUiBindings);
  else setTimeout(mountUiBindings, 0);
})();
