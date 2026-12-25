/* 星星点灯 · 读者听文章（双模：预生成真人语音 MP3 优先 + 浏览器朗读回退）
 * 1. 若文章已配预生成 MP3（由 scripts/inject-audio.js 注入 #xd-post-audio），自动切换为真人播客播放器：
 *    支持进度拖拽、±15秒快退快进、倍速调节、断点续播、手机锁屏 MediaSession 控台，微信/iOS/安卓秒播。
 * 2. 若文章未配 MP3，则无缝回退到浏览器自带语音（已修复旧版 48 字碎切与变调发怪问题）。
 */
(function () {
  'use strict';

  var SUPPORT_TTS = ('speechSynthesis' in window) && !!window.SpeechSynthesisUtterance;
  var STORE_KEY = 'xd-read-aloud-prefs-v2';
  var POS_KEY = 'xd-read-aloud-pos-v1';

  var MOODS = {
    gentle:  { label: '温柔舒缓', rate: 0.94, pitch: 1.00, pause: 1.20 },
    natural: { label: '自然叙述', rate: 1.00, pitch: 1.00, pause: 1.00 },
    lively:  { label: '明快有力', rate: 1.08, pitch: 1.00, pause: 0.82 }
  };
  var SKIP = 'script,style,noscript,pre,code,svg,iframe,canvas,table,form,button,' +
    '#xd-post-audio,.post-copyright,.post-toc,.share,.reward,.donate,.tag,.pagination,.comment,' +
    '.copy-code,.highlight-wrap,.article-copyright,[aria-hidden="true"]';

  var prefs = loadPrefs();
  var voices = [];
  var ui = null;
  var session = null;
  var audioEl = null;
  var audioInfo = null; // { src, voice }
  var mode = 'tts';     // 'audio' | 'tts'
  var timer = 0;
  var watchdog = 0;
  var mountedContent = null;
  var mountTimer = 0;
  var posSaveTick = 0;

  function safeCancel() {
    if (!SUPPORT_TTS) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  function loadPrefs() {
    var d = { mood: 'natural', rate: 1, voiceURI: '', follow: true, audioSpeed: 1 };
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (var k in d) if (s[k] !== undefined) d[k] = s[k];
    } catch (e) {}
    if (!MOODS[d.mood]) d.mood = 'natural';
    d.rate = Math.min(1.4, Math.max(0.7, Number(d.rate) || 1));
    d.audioSpeed = Math.min(1.8, Math.max(0.7, Number(d.audioSpeed) || 1));
    return d;
  }

  function savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function loadAudioPos(src) {
    try {
      var map = JSON.parse(localStorage.getItem(POS_KEY) || '{}');
      var t = Number(map[src]);
      return Number.isFinite(t) && t > 2 ? t : 0;
    } catch (e) { return 0; }
  }

  function saveAudioPos(src, sec) {
    if (!src) return;
    try {
      var map = JSON.parse(localStorage.getItem(POS_KEY) || '{}');
      if (sec <= 2) delete map[src];
      else map[src] = Math.floor(sec);
      var keys = Object.keys(map);
      if (keys.length > 40) delete map[keys[0]];
      localStorage.setItem(POS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function injectStyle() {
    if (document.getElementById('xd-ra-style')) return;
    var css = [
      '#xd-ra{position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:10001;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '#xd-ra .xd-fab{width:48px;height:48px;border:0;border-radius:50%;background:#3b6fe0;color:#fff;font-size:20px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.24);display:flex;align-items:center;justify-content:center;transition:transform .2s,box-shadow .2s}',
      '#xd-ra .xd-fab.is-audio{background:linear-gradient(135deg,#3b6fe0,#1fa463)}',
      '#xd-ra .xd-fab:hover{transform:translateY(-2px);box-shadow:0 9px 24px rgba(59,111,224,.42)}',
      '#xd-ra .xd-fab.playing{animation:xdPulse 1.8s ease-in-out infinite}',
      '@keyframes xdPulse{0%,100%{box-shadow:0 0 0 0 rgba(59,111,224,.5)}50%{box-shadow:0 0 0 10px rgba(59,111,224,0)}}',
      '#xd-ra .xd-panel{position:absolute;right:0;bottom:60px;width:292px;padding:14px 15px 12px;border-radius:14px;background:rgba(28,32,42,.95);color:#f2f5fb;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 14px 40px rgba(0,0,0,.34);border:1px solid rgba(255,255,255,.12);font-size:13px}',
      '#xd-ra .xd-panel[hidden]{display:none}',
      '#xd-ra .xd-head{display:flex;align-items:center;justify-content:space-between;gap:6px;font-weight:600;font-size:14px;margin-bottom:10px}',
      '#xd-ra .xd-head-l{display:flex;align-items:center;gap:6px;min-width:0}',
      '#xd-ra .xd-vtag{font-size:10.5px;font-weight:500;padding:1px 7px;border-radius:999px;background:rgba(31,164,99,.24);color:#86efac;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:140px}',
      '#xd-ra .xd-close{border:0;background:transparent;color:#aab4c8;font-size:19px;line-height:1;cursor:pointer;padding:0 2px}',
      '#xd-ra .xd-btns{display:flex;gap:7px;margin-bottom:10px}',
      '#xd-ra .xd-btn{flex:1;border:0;border-radius:8px;padding:8px 10px;background:#3b6fe0;color:#fff;font-size:13px;cursor:pointer;transition:background .2s;white-space:nowrap}',
      '#xd-ra .xd-btn:hover{background:#4f82f0}',
      '#xd-ra .xd-btn.sec{flex:0 0 46px;padding:8px 4px;background:rgba(255,255,255,.12);color:#dce4f2;font-size:12px}',
      '#xd-ra .xd-btn.sec:hover{background:rgba(255,255,255,.2)}',
      '#xd-ra .xd-btn:disabled{opacity:.45;cursor:not-allowed}',
      '#xd-ra .xd-bar-wrap{height:4px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden;margin-bottom:6px}',
      '#xd-ra .xd-bar{height:100%;width:0;background:#6fa0ff;border-radius:3px;transition:width .25s}',
      '#xd-ra .xd-seek-wrap{display:grid;gap:4px;margin-bottom:8px}',
      '#xd-ra .xd-seek{width:100%;accent-color:#6fa0ff;cursor:pointer;margin:0}',
      '#xd-ra .xd-times{display:flex;justify-content:space-between;font-size:11px;color:#a9b5cb;font-variant-numeric:tabular-nums}',
      '#xd-ra .xd-meta{color:#a9b5cb;font-size:11.5px;margin-bottom:9px;min-height:15px}',
      '#xd-ra .xd-field{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0}',
      '#xd-ra .xd-field>span{color:#cdd6e6;white-space:nowrap;font-size:12px}',
      '#xd-ra select{flex:1;min-width:0;background:rgba(255,255,255,.09);color:#f2f5fb;border:1px solid rgba(255,255,255,.14);border-radius:7px;padding:5px 6px;font-size:12px;outline:none}',
      '#xd-ra select option{background:#1c202a;color:#f2f5fb}',
      '#xd-ra input[type=range]{flex:1;min-width:0;accent-color:#6fa0ff}',
      '#xd-ra .xd-rval{color:#cdd6e6;font-size:11px;width:34px;text-align:right}',
      '#xd-ra .xd-check{display:flex;align-items:center;gap:6px;color:#cdd6e6;font-size:12px;margin-top:8px;cursor:pointer}',
      '#xd-ra .xd-check input{accent-color:#3b6fe0}',
      '#xd-ra .xd-speeds{display:flex;gap:5px;flex:1}',
      '#xd-ra .xd-spd{flex:1;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.07);color:#cdd6e6;border-radius:6px;padding:4px 0;font-size:11.5px;cursor:pointer}',
      '#xd-ra .xd-spd.on{background:#3b6fe0;border-color:#6fa0ff;color:#fff;font-weight:600}',
      '#xd-ra .xd-tip{margin-top:9px;padding-top:8px;border-top:1px solid rgba(255,255,255,.1);color:#8e9bb3;font-size:11px;line-height:1.5;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '#xd-ra .xd-link{border:0;background:transparent;color:#8cb4ff;font-size:11px;cursor:pointer;padding:0;text-decoration:underline}',
      '.xd-ra-active{background:rgba(59,111,224,.13)!important;border-radius:6px;box-shadow:0 0 0 6px rgba(59,111,224,.13)!important;transition:background .25s,box-shadow .25s}',
      'html.dark-mode .xd-ra-active,.dark-mode .xd-ra-active{background:rgba(111,160,255,.18)!important;box-shadow:0 0 0 6px rgba(111,160,255,.18)!important}',
      '@media (max-width:600px){#xd-ra{right:calc(12px + env(safe-area-inset-right,0px));bottom:calc(12px + env(safe-area-inset-bottom,0px))}#xd-ra .xd-fab{width:52px;height:52px;font-size:22px}#xd-ra .xd-panel{right:0;bottom:64px;width:min(304px,calc(100vw - 24px));max-height:calc(100vh - 110px);overflow-y:auto;-webkit-overflow-scrolling:touch}}'
    ].join('');
    var st = document.createElement('style');
    st.id = 'xd-ra-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function findContent() {
    var sels = ['#article-container', '#article .post-content', '#post-content', '.post-content', 'article .content', '#article'];
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (el && (el.innerText || el.textContent || '').trim().length > 20) return el;
    }
    return null;
  }

  function findPostAudio() {
    var marker = document.getElementById('xd-post-audio');
    if (marker && marker.dataset && marker.dataset.src) {
      return { src: marker.dataset.src.trim(), voice: (marker.dataset.voice || '').trim() };
    }
    return null;
  }

  function findPostTitle() {
    var el = document.querySelector('#post-info .post-title, h1.post-title, article h1, h1');
    return (el && (el.innerText || el.textContent) || document.title || '星星点灯').trim();
  }

  // ==================== 模式一：预生成 MP3 真人语音播客 ====================
  function destroyAudio() {
    if (!audioEl) return;
    try {
      if (audioInfo && audioInfo.src && audioEl.currentTime > 2 && audioEl.duration && audioEl.currentTime < audioEl.duration - 3) {
        saveAudioPos(audioInfo.src, audioEl.currentTime);
      }
      audioEl.pause();
      audioEl.removeAttribute('src');
      audioEl.load();
    } catch (e) {}
    audioEl = null;
  }

  function setupMediaSession() {
    if (!('mediaSession' in navigator) || !audioEl) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: findPostTitle(),
        artist: (audioInfo && audioInfo.voice) ? ('星星点灯 · ' + audioInfo.voice) : '星星点灯',
        album: '星星点灯 · 语音随笔'
      });
      navigator.mediaSession.setActionHandler('play', function () { if (audioEl) audioEl.play().catch(function () {}); });
      navigator.mediaSession.setActionHandler('pause', function () { if (audioEl) audioEl.pause(); });
      navigator.mediaSession.setActionHandler('seekbackward', function () { seekAudio(-15); });
      navigator.mediaSession.setActionHandler('seekforward', function () { seekAudio(15); });
    } catch (e) {}
  }

  function syncAudioUI() {
    if (!ui || mode !== 'audio') return;
    var playing = !!(audioEl && !audioEl.paused && !audioEl.ended);
    ui.fab.classList.toggle('playing', playing);
    ui.play.textContent = playing ? '⏸ 暂停' : ((audioEl && audioEl.currentTime > 1 && !audioEl.ended) ? '▶ 继续听' : '▶ 开始听本文');
    var cur = audioEl ? audioEl.currentTime : 0;
    var dur = audioEl && Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
    ui.curTime.textContent = fmtTime(cur);
    ui.durTime.textContent = dur > 0 ? fmtTime(dur) : '--:--';
    if (dur > 0 && !ui.seeking) {
      ui.seek.max = Math.floor(dur);
      ui.seek.value = Math.floor(cur);
    }
  }

  function seekAudio(delta) {
    if (!audioEl || !Number.isFinite(audioEl.duration)) return;
    audioEl.currentTime = Math.max(0, Math.min(audioEl.duration, audioEl.currentTime + delta));
    syncAudioUI();
  }

  function initAudioElement() {
    if (audioEl || !audioInfo || !audioInfo.src) return;
    audioEl = new Audio();
    audioEl.preload = 'metadata';
    audioEl.playbackRate = prefs.audioSpeed || 1;
    audioEl.src = audioInfo.src;
    var savedPos = loadAudioPos(audioInfo.src);
    var restored = false;

    audioEl.addEventListener('loadedmetadata', function () {
      if (!restored && savedPos > 2 && Number.isFinite(audioEl.duration) && savedPos < audioEl.duration - 5) {
        audioEl.currentTime = savedPos;
        restored = true;
        if (ui) ui.meta.textContent = '已恢复上次进度 ' + fmtTime(savedPos);
      }
      syncAudioUI();
    });
    audioEl.addEventListener('play', function () {
      if (ui) ui.meta.textContent = '正在播放真人语音…';
      setupMediaSession();
      syncAudioUI();
    });
    audioEl.addEventListener('pause', function () {
      if (audioInfo && audioEl.currentTime > 2 && audioEl.duration && audioEl.currentTime < audioEl.duration - 3) {
        saveAudioPos(audioInfo.src, audioEl.currentTime);
      }
      if (ui && !audioEl.ended) ui.meta.textContent = '已暂停';
      syncAudioUI();
    });
    audioEl.addEventListener('timeupdate', function () {
      syncAudioUI();
      var now = Date.now();
      if (now - posSaveTick > 4000 && audioInfo) {
        posSaveTick = now;
        saveAudioPos(audioInfo.src, audioEl.currentTime);
      }
    });
    audioEl.addEventListener('ended', function () {
      if (audioInfo) saveAudioPos(audioInfo.src, 0);
      if (ui) ui.meta.textContent = '播放完毕 ✨';
      syncAudioUI();
    });
    audioEl.addEventListener('error', function () {
      if (ui) ui.meta.textContent = '音频加载失败，可点下方切换浏览器文字朗读';
      syncAudioUI();
    });
  }

  function toggleAudioPlay() {
    initAudioElement();
    if (!audioEl) return;
    if (audioEl.paused || audioEl.ended) {
      audioEl.playbackRate = prefs.audioSpeed || 1;
      ui.meta.textContent = '正在缓冲音频…';
      var p = audioEl.play();
      if (p && p.catch) {
        p.catch(function () {
          if (ui) ui.meta.textContent = '无法自动播放，请再点一次或检查手机静音键';
        });
      }
    } else {
      audioEl.pause();
    }
  }

  // ==================== 模式二：优化后的浏览器文字朗读（兜底） ====================
  function voiceScore(v) {
    var name = String(v.name || '');
    var lang = String(v.lang || '');
    var s = 0;
    if (/^zh[-_]|cmn/i.test(lang)) s += 100;
    else if (/^zh/i.test(name)) s += 60;
    else return -50;
    if (/zh[-_]CN|zh[-_]Hans|cmn[-_]Hans/i.test(lang)) s += 30;
    if (/natural|neural|online/i.test(name)) s += 55;
    if (/xiaoxiao|晓晓|yunxi|云希|yunyang|云扬|yunjian|云健|xiaoyi|晓伊|Tingting|Mei-Jia/i.test(name)) s += 35;
    if (/Google 普通话|Google 国语/i.test(name)) s += 15;
    if (/desktop|本地/i.test(name)) s -= 15;
    if (/Hong Kong|香港|TW|台湾|粤|cantonese/i.test(name + ' ' + lang)) s -= 15;
    return s;
  }

  function pickVoices() {
    if (!SUPPORT_TTS) return;
    voices = window.speechSynthesis.getVoices() || [];
    if (!ui || mode !== 'tts' || !ui.voice) return;
    var sel = ui.voice;
    var html = '<option value="">自动（最佳中文音色）</option>';
    var sorted = voices.slice().sort(function (a, b) { return voiceScore(b) - voiceScore(a); });
    sorted.forEach(function (v) {
      var label = v.name + (v.lang ? ' (' + v.lang + ')' : '');
      html += '<option value="' + encodeURIComponent(v.voiceURI) + '">' + escapeHtml(label) + '</option>';
    });
    var cur = sel.value;
    sel.innerHTML = html;
    sel.value = prefs.voiceURI && voices.some(function (v) { return v.voiceURI === prefs.voiceURI; })
      ? encodeURIComponent(prefs.voiceURI) : '';
    if (!sel.value && cur) sel.value = cur;
  }

  function chosenVoice() {
    if (prefs.voiceURI) {
      var v = voices.filter(function (x) { return x.voiceURI === prefs.voiceURI; })[0];
      if (v) return v;
    }
    var best = voices.slice().sort(function (a, b) { return voiceScore(b) - voiceScore(a); })[0];
    return best && voiceScore(best) > 0 ? best : null;
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/[\u2726\u272A\u2605\u2606\uFE0F]/g, '')
      .replace(/[ \t\r\n]+/g, ' ')
      .replace(/\s*([，。！？；：、）】》”’])/g, '$1')
      .trim();
  }

  function splitSentences(text) {
    // 按完整句号/问号/感叹号分句，仅在超过 140 字的极长句才按逗号切，避免碎切卡顿
    var parts = text.match(/[^。！？!?；;…]+(?:[。！？!?；;…]+["'”’）)]*|$)/g) || [text];
    var out = [];
    parts.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      if (p.length > 140) {
        var subs = p.match(/[^，,]+(?:[，,]+|$)/g) || [p];
        var buf = '';
        subs.forEach(function (s) {
          if (buf && (buf + s).length > 110) { out.push(buf.trim()); buf = s; }
          else buf += s;
        });
        if (buf.trim()) out.push(buf.trim());
      } else out.push(p);
    });
    return out.filter(function (s) { return /[\u4e00-\u9fffA-Za-z0-9]/.test(s); });
  }

  function collectQueue(contentEl) {
    var queue = [];
    var blocks = [];
    function walk(node) {
      var children = node.children || [];
      for (var i = 0; i < children.length; i++) {
        var el = children[i];
        if (el.matches && el.matches(SKIP)) continue;
        var tag = el.tagName.toLowerCase();
        var txt = cleanText(el.innerText || el.textContent);
        if (!txt) continue;
        if (/^h[1-6]$/.test(tag)) blocks.push({ el: el, text: txt, kind: 'heading' });
        else if (tag === 'blockquote') blocks.push({ el: el, text: txt, kind: 'quote' });
        else if (tag === 'ul' || tag === 'ol') {
          var lis = el.querySelectorAll('li');
          for (var j = 0; j < lis.length; j++) {
            var lt = cleanText(lis[j].innerText || lis[j].textContent);
            if (lt) blocks.push({ el: lis[j], text: lt, kind: 'item' });
          }
        } else if (/^(p|div|section|article)$/.test(tag)) {
          if (el.querySelector('p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote')) walk(el);
          else blocks.push({ el: el, text: txt, kind: 'para' });
        }
      }
    }
    walk(contentEl);

    blocks.forEach(function (b, bi) {
      var sents = splitSentences(b.text);
      var last = bi === blocks.length - 1;
      sents.forEach(function (s, si) {
        var isLast = last && si === sents.length - 1;
        var tail = 180;
        if (b.kind === 'heading') tail = 420;
        else if (si === sents.length - 1) tail = 280;
        if (isLast) tail = 0;
        queue.push({ text: s, el: b.el, kind: b.kind, tail: tail });
      });
    });
    return queue;
  }

  function clearHighlight() {
    document.querySelectorAll('.xd-ra-active').forEach(function (el) { el.classList.remove('xd-ra-active'); });
  }

  function highlight(el) {
    if (!prefs.follow || !el) return;
    clearHighlight();
    el.classList.add('xd-ra-active');
    var r = el.getBoundingClientRect();
    if (r.top < 70 || r.bottom > window.innerHeight - 90) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function updateTtsUI(state, meta) {
    if (!ui || mode !== 'tts') return;
    var active = state === 'playing' || state === 'paused';
    ui.fab.classList.toggle('playing', state === 'playing');
    ui.fab.textContent = active ? '🔊' : '🔈';
    ui.play.textContent = state === 'playing' ? '⏸ 暂停' : (state === 'paused' ? '▶ 继续' : '▶ 开始朗读');
    ui.stop.disabled = !active;
    if (meta !== undefined) ui.meta.textContent = meta;
    var pct = session && session.total ? Math.round((session.index / session.total) * 100) : 0;
    ui.bar.style.width = (active || state === 'done' ? pct : 0) + '%';
  }

  function stopTtsSession(silent) {
    clearTimeout(timer); timer = 0;
    clearTimeout(watchdog); watchdog = 0;
    if (session) session.state = 'idle';
    safeCancel();
    clearHighlight();
    if (mode === 'tts') updateTtsUI('idle', silent ? '已停止' : '点「开始朗读」，慢慢听');
  }

  function speakCurrent(isRetry) {
    if (!session || session.state !== 'playing') return;
    var item = session.queue[session.index];
    var mood = MOODS[prefs.mood] || MOODS.natural;
    var u = new SpeechSynthesisUtterance(item.text);
    var v = chosenVoice();
    if (v) { u.voice = v; u.lang = v.lang || 'zh-CN'; }
    else u.lang = 'zh-CN';
    // 保持原始音高 1.0，避免系统语音变调发怪
    u.rate = Math.min(1.8, Math.max(0.6, prefs.rate * mood.rate));
    u.pitch = 1.0;
    u.volume = 1;
    var started = false, ended = false;
    highlight(item.el);
    updateTtsUI('playing', '正在朗读 · 第 ' + (session.index + 1) + ' / ' + session.total + ' 句');
    u.onstart = function () { started = true; clearTimeout(watchdog); watchdog = 0; };
    u.onend = function () {
      ended = true; clearTimeout(watchdog); watchdog = 0;
      if (!session || session.state !== 'playing') return;
      session.index++;
      session.retries = 0;
      var pct = Math.round((session.index / session.total) * 100);
      if (ui && ui.bar) ui.bar.style.width = pct + '%';
      var delay = Math.round(item.tail * mood.pause);
      if (delay > 0) timer = setTimeout(function () { timer = 0; speakNext(); }, delay);
      else speakNext();
    };
    u.onerror = function (ev) {
      ended = true; clearTimeout(watchdog); watchdog = 0;
      if (!session || session.state !== 'playing') return;
      if (ev && (ev.error === 'interrupted' || ev.error === 'canceled')) return;
      if (!isRetry && session.retries < 1) {
        session.retries++;
        safeCancel();
        timer = setTimeout(function () { timer = 0; speakCurrent(true); }, 280);
        return;
      }
      stopTtsSession();
      if (ui) ui.meta.textContent = '没读出声音？请检查手机静音键，或用 Safari / Chrome 打开';
    };
    if (!isRetry && session.retries < 1) {
      watchdog = setTimeout(function () {
        watchdog = 0;
        if (started || ended || !session || session.state !== 'playing') return;
        session.retries++;
        safeCancel();
        timer = setTimeout(function () { timer = 0; speakCurrent(true); }, 280);
      }, 1500);
    }
    try { window.speechSynthesis.speak(u); }
    catch (e) {
      clearTimeout(watchdog); watchdog = 0;
      stopTtsSession();
      if (ui) ui.meta.textContent = '当前浏览器不支持朗读，请用 Safari / Chrome 打开';
    }
  }

  function speakNext() {
    if (!session || session.state !== 'playing') return;
    if (session.index >= session.queue.length) {
      session.state = 'idle';
      clearHighlight();
      updateTtsUI('done', '朗读完毕 ✨');
      return;
    }
    speakCurrent(false);
  }

  function startTtsSession() {
    if (!SUPPORT_TTS) {
      ui.meta.textContent = '此浏览器不支持朗读，请点右上角用 Safari / Chrome 打开';
      return;
    }
    pickVoices();
    var content = findContent();
    if (!content) { ui.meta.textContent = '这页没有可朗读的正文'; return; }
    if (mountedContent && mountedContent !== content) stopTtsSession(true);
    mountedContent = content;
    var queue = collectQueue(content);
    if (!queue.length) { ui.meta.textContent = '没有可朗读的文字'; return; }
    clearTimeout(timer); timer = 0;
    clearTimeout(watchdog); watchdog = 0;
    var busy = window.speechSynthesis.speaking || window.speechSynthesis.pending || window.speechSynthesis.paused;
    session = { queue: queue, total: queue.length, index: 0, state: 'playing', retries: 0 };
    updateTtsUI('playing', '正在朗读 · 第 1 / ' + queue.length + ' 句');
    if (busy) {
      safeCancel();
      timer = setTimeout(function () { timer = 0; speakNext(); }, 260);
    } else speakNext();
  }

  function playOrPauseTts() {
    if (!session || session.state === 'idle' || session.state === 'done') { startTtsSession(); return; }
    if (session.state === 'playing') {
      session.state = 'paused';
      clearTimeout(timer); timer = 0;
      clearTimeout(watchdog); watchdog = 0;
      safeCancel();
      updateTtsUI('paused', '已暂停');
    } else {
      session.state = 'playing';
      session.retries = 0;
      updateTtsUI('playing', '继续朗读');
      timer = setTimeout(function () { timer = 0; speakNext(); }, 240);
    }
  }

  // ==================== UI 构建与模式切换 ====================
  function buildUI(targetMode, openPanel) {
    injectStyle();
    stopTtsSession(true);
    destroyAudio();
    if (ui && ui.box) ui.box.remove();
    ui = null;
    mode = targetMode;

    var box = document.createElement('div');
    box.id = 'xd-ra';

    if (mode === 'audio' && audioInfo) {
      var vTag = audioInfo.voice ? '<span class="xd-vtag">' + escapeHtml(audioInfo.voice) + '</span>' : '<span class="xd-vtag">真人语音</span>';
      var speeds = [0.8, 1, 1.15, 1.25, 1.5];
      var spdHtml = speeds.map(function (sp) {
        return '<button type="button" class="xd-spd' + (Math.abs(prefs.audioSpeed - sp) < 0.02 ? ' on' : '') + '" data-spd="' + sp + '">' + sp + 'x</button>';
      }).join('');
      box.innerHTML =
        '<button class="xd-fab is-audio" type="button" title="听本文（真人语音）" aria-label="听本文">🎧</button>' +
        '<div class="xd-panel"' + (openPanel ? '' : ' hidden') + '>' +
          '<div class="xd-head"><div class="xd-head-l"><span>🎧 听本文</span>' + vTag + '</div><button class="xd-close" type="button" aria-label="收起">×</button></div>' +
          '<div class="xd-btns">' +
            '<button class="xd-btn sec xd-rew" type="button" title="后退 15 秒">-15s</button>' +
            '<button class="xd-btn xd-play" type="button">▶ 开始听本文</button>' +
            '<button class="xd-btn sec xd-fwd" type="button" title="前进 15 秒">+15s</button>' +
          '</div>' +
          '<div class="xd-seek-wrap">' +
            '<input class="xd-seek" type="range" min="0" max="100" value="0" step="1">' +
            '<div class="xd-times"><span class="xd-cur">00:00</span><span class="xd-dur">--:--</span></div>' +
          '</div>' +
          '<div class="xd-meta">点「开始听本文」，戴上耳机慢慢听</div>' +
          '<div class="xd-field"><span>倍速</span><div class="xd-speeds">' + spdHtml + '</div></div>' +
          '<div class="xd-tip"><span>预生成高清语音 · 自动记进度</span><button type="button" class="xd-link xd-switch">改用文字朗读</button></div>' +
        '</div>';
      document.body.appendChild(box);
      var q = function (c) { return box.querySelector(c); };
      ui = {
        box: box, fab: q('.xd-fab'), panel: q('.xd-panel'), close: q('.xd-close'),
        play: q('.xd-play'), rew: q('.xd-rew'), fwd: q('.xd-fwd'),
        seek: q('.xd-seek'), curTime: q('.xd-cur'), durTime: q('.xd-dur'),
        meta: q('.xd-meta'), seeking: false
      };
      ui.fab.addEventListener('click', function () {
        ui.panel.hidden = !ui.panel.hidden;
        if (!ui.panel.hidden) initAudioElement();
      });
      ui.close.addEventListener('click', function () { ui.panel.hidden = true; });
      ui.play.addEventListener('click', toggleAudioPlay);
      ui.rew.addEventListener('click', function () { initAudioElement(); seekAudio(-15); });
      ui.fwd.addEventListener('click', function () { initAudioElement(); seekAudio(15); });
      ui.seek.addEventListener('input', function () {
        ui.seeking = true;
        ui.curTime.textContent = fmtTime(Number(ui.seek.value));
      });
      ui.seek.addEventListener('change', function () {
        ui.seeking = false;
        initAudioElement();
        if (audioEl) audioEl.currentTime = Number(ui.seek.value) || 0;
        syncAudioUI();
      });
      box.querySelectorAll('.xd-spd').forEach(function (b) {
        b.addEventListener('click', function () {
          var sp = Number(b.dataset.spd) || 1;
          prefs.audioSpeed = sp; savePrefs();
          if (audioEl) audioEl.playbackRate = sp;
          box.querySelectorAll('.xd-spd').forEach(function (x) { x.classList.toggle('on', x === b); });
        });
      });
      q('.xd-switch').addEventListener('click', function () { buildUI('tts', true); });
      return;
    }

    // 兜底：浏览器文字朗读模式
    var backBtn = audioInfo ? '<button type="button" class="xd-link xd-switch">切回真人语音</button>' : '';
    box.innerHTML =
      '<button class="xd-fab" type="button" title="朗读本文" aria-label="朗读本文">🔈</button>' +
      '<div class="xd-panel"' + (openPanel ? '' : ' hidden') + '>' +
        '<div class="xd-head"><span>🔊 朗读本文</span><button class="xd-close" type="button" aria-label="收起">×</button></div>' +
        '<div class="xd-btns"><button class="xd-btn xd-play" type="button">▶ 开始朗读</button><button class="xd-btn sec xd-stop" type="button" disabled>■</button></div>' +
        '<div class="xd-bar-wrap"><div class="xd-bar"></div></div>' +
        '<div class="xd-meta">点「开始朗读」，慢慢听</div>' +
        '<div class="xd-field"><span>节奏</span><select class="xd-mood">' +
          '<option value="gentle">舒缓从容</option><option value="natural">自然叙述</option><option value="lively">明快节奏</option>' +
        '</select></div>' +
        '<div class="xd-field"><span>语速</span><input class="xd-rate" type="range" min="0.7" max="1.4" step="0.05"><span class="xd-rval">1.00x</span></div>' +
        '<div class="xd-field"><span>音色</span><select class="xd-voice"></select></div>' +
        '<label class="xd-check"><input class="xd-follow" type="checkbox" checked> 跟随高亮当前句</label>' +
        '<div class="xd-tip"><span>浏览器自带语音 · 免费免维护</span>' + backBtn + '</div>' +
      '</div>';
    document.body.appendChild(box);
    var qt = function (c) { return box.querySelector(c); };
    ui = {
      box: box, fab: qt('.xd-fab'), panel: qt('.xd-panel'), close: qt('.xd-close'),
      play: qt('.xd-play'), stop: qt('.xd-stop'), bar: qt('.xd-bar'), meta: qt('.xd-meta'),
      mood: qt('.xd-mood'), rate: qt('.xd-rate'), rval: qt('.xd-rval'),
      voice: qt('.xd-voice'), follow: qt('.xd-follow'), tip: qt('.xd-tip')
    };
    ui.mood.value = prefs.mood;
    ui.rate.value = prefs.rate;
    ui.rval.textContent = Number(prefs.rate).toFixed(2) + 'x';
    ui.follow.checked = !!prefs.follow;

    ui.fab.addEventListener('click', function () {
      ui.panel.hidden = !ui.panel.hidden;
      if (!ui.panel.hidden) pickVoices();
    });
    ui.close.addEventListener('click', function () { ui.panel.hidden = true; });
    ui.play.addEventListener('click', playOrPauseTts);
    ui.stop.addEventListener('click', function () { stopTtsSession(); });
    ui.mood.addEventListener('change', function () {
      prefs.mood = ui.mood.value; savePrefs();
      if (session && session.state === 'playing') ui.meta.textContent = '下一句起生效：' + MOODS[prefs.mood].label;
    });
    ui.rate.addEventListener('input', function () {
      prefs.rate = Number(ui.rate.value);
      ui.rval.textContent = prefs.rate.toFixed(2) + 'x';
      savePrefs();
    });
    ui.voice.addEventListener('change', function () {
      prefs.voiceURI = ui.voice.value ? decodeURIComponent(ui.voice.value) : '';
      savePrefs();
      if (session && session.state === 'playing') ui.meta.textContent = '下一句起换用新音色';
    });
    ui.follow.addEventListener('change', function () {
      prefs.follow = ui.follow.checked; savePrefs();
      if (!prefs.follow) clearHighlight();
    });
    if (audioInfo && qt('.xd-switch')) {
      qt('.xd-switch').addEventListener('click', function () { buildUI('audio', true); });
    }
    pickVoices();
  }

  function mount() {
    clearTimeout(mountTimer);
    mountTimer = setTimeout(function () {
      stopTtsSession(true);
      destroyAudio();
      if (ui && ui.box) ui.box.remove();
      ui = null;
      audioInfo = null;
      if (!findContent()) return;
      audioInfo = findPostAudio();
      buildUI(audioInfo ? 'audio' : 'tts', false);
    }, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  document.addEventListener('pjax:success', mount);
  if (SUPPORT_TTS) {
    window.addEventListener('load', pickVoices);
    if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', pickVoices);
    else window.speechSynthesis.onvoiceschanged = pickVoices;
    window.addEventListener('beforeunload', function () { safeCancel(); destroyAudio(); });
  } else {
    window.addEventListener('beforeunload', destroyAudio);
  }
})();
