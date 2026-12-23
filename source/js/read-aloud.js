/* 星星点灯 · 读者朗读
 * 纯浏览器内置语音（Web Speech API），不调用任何付费接口、不上传文字、无需维护。
 * 支持：中文自然音色优先、情感档位、按标点动态停顿、问句/感叹语调、跟随高亮、Pjax 兼容。
 */
(function () {
  'use strict';

  var SUPPORT = ('speechSynthesis' in window) && !!window.SpeechSynthesisUtterance;

  var STORE_KEY = 'xd-read-aloud-prefs-v1';
  var MOODS = {
    gentle:  { label: '温柔舒缓', rate: 0.90, pitch: 0.97, pause: 1.35 },
    natural: { label: '自然叙述', rate: 1.00, pitch: 1.00, pause: 1.00 },
    lively:  { label: '明快有力', rate: 1.10, pitch: 1.04, pause: 0.78 }
  };
  var SKIP = 'script,style,noscript,pre,code,svg,iframe,canvas,table,form,button,' +
    '.post-copyright,.post-toc,.share,.reward,.donate,.tag,.pagination,.comment,' +
    '.copy-code,.highlight-wrap,.article-copyright,[aria-hidden="true"]';

  var prefs = loadPrefs();
  var voices = [];
  var ui = null;
  var session = null;
  var timer = 0;
  var watchdog = 0;
  var mountedContent = null;
  var mountTimer = 0;

  function safeCancel() {
    if (!SUPPORT) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  function loadPrefs() {
    var d = { mood: 'gentle', rate: 1, voiceURI: '', follow: true };
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (var k in d) if (s[k] !== undefined) d[k] = s[k];
    } catch (e) {}
    if (!MOODS[d.mood]) d.mood = 'gentle';
    d.rate = Math.min(1.4, Math.max(0.7, Number(d.rate) || 1));
    return d;
  }

  function savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function injectStyle() {
    if (document.getElementById('xd-ra-style')) return;
    var css = [
      '#xd-ra{position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:10001;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}',
      '#xd-ra .xd-fab{width:48px;height:48px;border:0;border-radius:50%;background:#3b6fe0;color:#fff;font-size:20px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.24);display:flex;align-items:center;justify-content:center;transition:transform .2s,box-shadow .2s}',
      '#xd-ra .xd-fab:hover{transform:translateY(-2px);box-shadow:0 9px 24px rgba(59,111,224,.42)}',
      '#xd-ra .xd-fab.playing{animation:xdPulse 1.8s ease-in-out infinite}',
      '@keyframes xdPulse{0%,100%{box-shadow:0 0 0 0 rgba(59,111,224,.5)}50%{box-shadow:0 0 0 10px rgba(59,111,224,0)}}',
      '#xd-ra .xd-panel{position:absolute;right:0;bottom:60px;width:280px;padding:14px 15px 12px;border-radius:14px;background:rgba(28,32,42,.94);color:#f2f5fb;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 14px 40px rgba(0,0,0,.34);border:1px solid rgba(255,255,255,.12);font-size:13px}',
      '#xd-ra .xd-panel[hidden]{display:none}',
      '#xd-ra .xd-head{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:14px;margin-bottom:10px}',
      '#xd-ra .xd-close{border:0;background:transparent;color:#aab4c8;font-size:19px;line-height:1;cursor:pointer;padding:0 2px}',
      '#xd-ra .xd-btns{display:flex;gap:8px;margin-bottom:10px}',
      '#xd-ra .xd-btn{flex:1;border:0;border-radius:8px;padding:8px 10px;background:#3b6fe0;color:#fff;font-size:13px;cursor:pointer;transition:background .2s}',
      '#xd-ra .xd-btn:hover{background:#4f82f0}',
      '#xd-ra .xd-btn.sec{flex:0 0 52px;background:rgba(255,255,255,.12);color:#dce4f2}',
      '#xd-ra .xd-btn.sec:hover{background:rgba(255,255,255,.2)}',
      '#xd-ra .xd-btn:disabled{opacity:.45;cursor:not-allowed}',
      '#xd-ra .xd-bar-wrap{height:4px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden;margin-bottom:6px}',
      '#xd-ra .xd-bar{height:100%;width:0;background:#6fa0ff;border-radius:3px;transition:width .25s}',
      '#xd-ra .xd-meta{color:#a9b5cb;font-size:11px;margin-bottom:10px;min-height:15px}',
      '#xd-ra .xd-field{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0}',
      '#xd-ra .xd-field>span{color:#cdd6e6;white-space:nowrap;font-size:12px}',
      '#xd-ra select{flex:1;min-width:0;background:rgba(255,255,255,.09);color:#f2f5fb;border:1px solid rgba(255,255,255,.14);border-radius:7px;padding:5px 6px;font-size:12px;outline:none}',
      '#xd-ra select option{background:#1c202a;color:#f2f5fb}',
      '#xd-ra input[type=range]{flex:1;min-width:0;accent-color:#6fa0ff}',
      '#xd-ra .xd-rval{color:#cdd6e6;font-size:11px;width:34px;text-align:right}',
      '#xd-ra .xd-check{display:flex;align-items:center;gap:6px;color:#cdd6e6;font-size:12px;margin-top:8px;cursor:pointer}',
      '#xd-ra .xd-check input{accent-color:#3b6fe0}',
      '#xd-ra .xd-tip{margin-top:9px;padding-top:8px;border-top:1px solid rgba(255,255,255,.1);color:#8e9bb3;font-size:11px;line-height:1.5}',
      '.xd-ra-active{background:rgba(59,111,224,.13)!important;border-radius:6px;box-shadow:0 0 0 6px rgba(59,111,224,.13)!important;transition:background .25s,box-shadow .25s}',
      'html.dark-mode .xd-ra-active,.dark-mode .xd-ra-active{background:rgba(111,160,255,.18)!important;box-shadow:0 0 0 6px rgba(111,160,255,.18)!important}',
      '@media (max-width:600px){#xd-ra{right:calc(12px + env(safe-area-inset-right,0px));bottom:calc(12px + env(safe-area-inset-bottom,0px))}#xd-ra .xd-fab{width:52px;height:52px;font-size:22px}#xd-ra .xd-panel{right:0;bottom:64px;width:min(300px,calc(100vw - 24px));max-height:calc(100vh - 110px);overflow-y:auto;-webkit-overflow-scrolling:touch}}'
    ].join('');
    var st = document.createElement('style');
    st.id = 'xd-ra-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function pickVoices() {
    if (!SUPPORT) return;
    voices = window.speechSynthesis.getVoices() || [];
    if (!ui) return;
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
    if (voices.every(function (v) { return !/^zh|cmn/i.test(v.lang || ''); })) {
      ui.tip.textContent = '浏览器已支持朗读；若中文发音不准，建议用 Edge / Chrome 或在系统里安装中文语音。完全免费。';
    }
  }

  function voiceScore(v) {
    var name = String(v.name || '');
    var lang = String(v.lang || '');
    var s = 0;
    if (/^zh[-_]|cmn/i.test(lang)) s += 100;
    else if (/^zh/i.test(name)) s += 60;
    else return -50;
    if (/zh[-_]CN|zh[-_]Hans|cmn[-_]Hans/i.test(lang)) s += 30;
    if (/natural|neural|online/i.test(name)) s += 45;
    if (/xiaoxiao|晓晓|yunxi|云希|yaoyao|悠悠|yunjian|云健|Google 普通话|Google 国语|Tingting|Mei-Jia/i.test(name)) s += 30;
    if (/desktop|本地/i.test(name)) s -= 12;
    if (/Hong Kong|香港|TW|台湾|粤|cantonese/i.test(name + ' ' + lang)) s -= 15;
    return s;
  }

  function chosenVoice() {
    if (prefs.voiceURI) {
      var v = voices.filter(function (x) { return x.voiceURI === prefs.voiceURI; })[0];
      if (v) return v;
    }
    var best = voices.slice().sort(function (a, b) { return voiceScore(b) - voiceScore(a); })[0];
    return best && voiceScore(best) > 0 ? best : null;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function findContent() {
    var sels = ['#article .post-content', '#post-content', '.post-content', 'article .content', '#article'];
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (el && (el.innerText || el.textContent || '').trim().length > 20) return el;
    }
    return null;
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/[\u2726\u272A\u2605\u2606\uFE0F]/g, '')
      .replace(/[ \t\r\n]+/g, ' ')
      .replace(/\s*([，。！？；：、）】》”’])/g, '$1')
      .trim();
  }

  function splitSentences(text) {
    var parts = text.match(/[^。！？!?；;…]+(?:[。！？!?；;…]+["'”’）)]*|$)/g) || [text];
    var out = [];
    parts.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      // 长句按逗号再切，避免单次朗读过长、节奏发闷
      if (p.length > 48) {
        var subs = p.match(/[^，,]+(?:[，,]+|$)/g) || [p];
        var buf = '';
        subs.forEach(function (s) {
          if (buf && (buf + s).length > 42) { out.push(buf.trim()); buf = s; }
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
        if (el.matches(SKIP)) continue;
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
        } else if (/^(p|div|section|article|pre)$/.test(tag)) {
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
        var tail = 240;
        if (/[？?]$/.test(s)) tail = 340;
        else if (/[！!]$/.test(s)) tail = 320;
        else if (/…$/.test(s)) tail = 400;
        else if (/[，,、：:]$/.test(s)) tail = 130;
        if (b.kind === 'heading') tail = 540;
        else if (b.kind === 'quote') tail = Math.round(tail * 1.25);
        else if (si === sents.length - 1) tail += 190;
        if (isLast) tail = 0;
        queue.push({
          text: s, el: b.el, kind: b.kind, tail: tail,
          rateMul: b.kind === 'quote' ? 0.90 : (b.kind === 'heading' ? 0.95 : 1),
          pitchMul: /[？?]$/.test(s) ? 1.05 : (/[！!]$/.test(s) ? 1.03 : 1)
        });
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

  function updateUI(state, meta) {
    if (!ui) return;
    var active = state === 'playing' || state === 'paused';
    ui.fab.classList.toggle('playing', state === 'playing');
    ui.fab.textContent = active ? '🔊' : '🔈';
    ui.play.textContent = state === 'playing' ? '⏸ 暂停' : (state === 'paused' ? '▶ 继续' : '▶ 开始朗读');
    ui.stop.disabled = !active;
    if (meta !== undefined) ui.meta.textContent = meta;
    var pct = session && session.total ? Math.round((session.index / session.total) * 100) : 0;
    ui.bar.style.width = (active || state === 'done' ? pct : 0) + '%';
  }

  function stopSession(silent) {
    clearTimeout(timer); timer = 0;
    clearTimeout(watchdog); watchdog = 0;
    if (session) session.state = 'idle';
    safeCancel();
    clearHighlight();
    updateUI('idle', silent ? '已停止' : '点「开始朗读」，慢慢听');
  }

  function speakCurrent(isRetry) {
    if (!session || session.state !== 'playing') return;
    var item = session.queue[session.index];
    var mood = MOODS[prefs.mood] || MOODS.gentle;
    var u = new SpeechSynthesisUtterance(item.text);
    var v = chosenVoice();
    if (v) { u.voice = v; u.lang = v.lang || 'zh-CN'; }
    else u.lang = 'zh-CN';
    u.rate = Math.min(2, Math.max(0.5, prefs.rate * mood.rate * item.rateMul));
    u.pitch = Math.min(2, Math.max(0.5, mood.pitch * item.pitchMul));
    u.volume = 1;
    var started = false, ended = false;
    highlight(item.el);
    updateUI('playing', '正在朗读 · 第 ' + (session.index + 1) + ' / ' + session.total + ' 句');
    u.onstart = function () { started = true; clearTimeout(watchdog); watchdog = 0; };
    u.onend = function () {
      ended = true; clearTimeout(watchdog); watchdog = 0;
      if (!session || session.state !== 'playing') return;
      session.index++;
      session.retries = 0;
      var pct = Math.round((session.index / session.total) * 100);
      if (ui) ui.bar.style.width = pct + '%';
      var delay = Math.round(item.tail * mood.pause);
      if (delay > 0) {
        timer = setTimeout(function () { timer = 0; speakNext(); }, delay);
      } else speakNext();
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
      stopSession();
      ui.meta.textContent = '没读出声音？请检查手机静音键，或点右上角用 Safari / Chrome 打开';
    };
    // iOS Safari / 部分安卓内置浏览器会静默吞掉 speak（不触发 start/end/error），超时后重发一次
    if (!isRetry && session.retries < 1) {
      watchdog = setTimeout(function () {
        watchdog = 0;
        if (started || ended || !session || session.state !== 'playing') return;
        session.retries++;
        safeCancel();
        timer = setTimeout(function () { timer = 0; speakCurrent(true); }, 280);
      }, 1400);
    }
    try { window.speechSynthesis.speak(u); }
    catch (e) {
      clearTimeout(watchdog); watchdog = 0;
      stopSession();
      ui.meta.textContent = '当前浏览器不支持朗读，请用 Safari / Chrome 打开';
    }
  }

  function speakNext() {
    if (!session || session.state !== 'playing') return;
    if (session.index >= session.queue.length) {
      session.state = 'idle';
      clearHighlight();
      updateUI('done', '朗读完毕 ✨');
      return;
    }
    speakCurrent(false);
  }

  function startSession() {
    if (!SUPPORT) {
      ui.meta.textContent = '此浏览器不支持朗读，请点右上角用 Safari / Chrome 打开';
      return;
    }
    pickVoices();
    var content = findContent();
    if (!content) { ui.meta.textContent = '这页没有可朗读的正文'; return; }
    if (mountedContent && mountedContent !== content) stopSession(true);
    mountedContent = content;
    var queue = collectQueue(content);
    if (!queue.length) { ui.meta.textContent = '没有可朗读的文字'; return; }
    clearTimeout(timer); timer = 0;
    clearTimeout(watchdog); watchdog = 0;
    var busy = window.speechSynthesis.speaking || window.speechSynthesis.pending || window.speechSynthesis.paused;
    session = { queue: queue, total: queue.length, index: 0, state: 'playing', retries: 0 };
    updateUI('playing', '正在朗读 · 第 1 / ' + queue.length + ' 句');
    if (busy) {
      // iOS Safari 在 cancel() 后需要留出间隔再 speak，否则语音队列会被吞掉
      safeCancel();
      timer = setTimeout(function () { timer = 0; speakNext(); }, 260);
    } else {
      speakNext(); // 同步落在用户点击手势内，满足 iOS 自动播放限制
    }
  }

  function playOrPause() {
    if (!session || session.state === 'idle' || session.state === 'done') { startSession(); return; }
    if (session.state === 'playing') {
      session.state = 'paused';
      clearTimeout(timer); timer = 0;
      clearTimeout(watchdog); watchdog = 0;
      safeCancel(); // 不用 pause/resume，iOS 上更容易恢复
      updateUI('paused', '已暂停');
    } else {
      session.state = 'playing';
      session.retries = 0;
      updateUI('playing', '继续朗读');
      timer = setTimeout(function () { timer = 0; speakNext(); }, 240);
    }
  }

  function buildUI() {
    injectStyle();
    var box = document.createElement('div');
    box.id = 'xd-ra';
    box.innerHTML =
      '<button class="xd-fab" type="button" title="朗读本文" aria-label="朗读本文">🔈</button>' +
      '<div class="xd-panel" hidden>' +
        '<div class="xd-head"><span>🔊 朗读本文</span><button class="xd-close" type="button" aria-label="收起">×</button></div>' +
        '<div class="xd-btns"><button class="xd-btn xd-play" type="button">▶ 开始朗读</button><button class="xd-btn sec xd-stop" type="button" disabled>■</button></div>' +
        '<div class="xd-bar-wrap"><div class="xd-bar"></div></div>' +
        '<div class="xd-meta">点「开始朗读」，慢慢听</div>' +
        '<div class="xd-field"><span>情感</span><select class="xd-mood">' +
          '<option value="gentle">温柔舒缓</option><option value="natural">自然叙述</option><option value="lively">明快有力</option>' +
        '</select></div>' +
        '<div class="xd-field"><span>语速</span><input class="xd-rate" type="range" min="0.7" max="1.4" step="0.05"><span class="xd-rval">1.00x</span></div>' +
        '<div class="xd-field"><span>音色</span><select class="xd-voice"></select></div>' +
        '<label class="xd-check"><input class="xd-follow" type="checkbox" checked> 跟随高亮当前句</label>' +
        '<div class="xd-tip">浏览器自带语音，免费免维护 · 文字不上传<br>手机没声音请检查静音键，或用 Safari / Chrome 打开</div>' +
      '</div>';
    document.body.appendChild(box);
    var q = function (c) { return box.querySelector(c); };
    ui = {
      box: box, fab: q('.xd-fab'), panel: q('.xd-panel'), close: q('.xd-close'),
      play: q('.xd-play'), stop: q('.xd-stop'), bar: q('.xd-bar'), meta: q('.xd-meta'),
      mood: q('.xd-mood'), rate: q('.xd-rate'), rval: q('.xd-rval'),
      voice: q('.xd-voice'), follow: q('.xd-follow'), tip: q('.xd-tip')
    };
    ui.mood.value = prefs.mood;
    ui.rate.value = prefs.rate;
    ui.rval.textContent = Number(prefs.rate).toFixed(2) + 'x';
    ui.follow.checked = !!prefs.follow;

    ui.fab.addEventListener('click', function () {
      ui.panel.hidden = !ui.panel.hidden;
      if (!ui.panel.hidden) pickVoices(); // iOS 上语音列表可能延迟加载
    });
    ui.close.addEventListener('click', function () { ui.panel.hidden = true; });
    ui.play.addEventListener('click', playOrPause);
    ui.stop.addEventListener('click', function () { stopSession(); });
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
    pickVoices();
  }

  function mount() {
    clearTimeout(mountTimer);
    mountTimer = setTimeout(function () {
      stopSession(true);
      if (ui && ui.box) ui.box.remove();
      ui = null;
      if (!findContent()) return; // 仅在文章页显示
      buildUI();
    }, 120);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  document.addEventListener('pjax:success', mount);
  if (SUPPORT) {
    window.addEventListener('load', pickVoices);
    if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', pickVoices);
    else window.speechSynthesis.onvoiceschanged = pickVoices;
    window.addEventListener('beforeunload', safeCancel);
  }
})();
