'use strict';

// 若文章 front-matter 配有 audio 字段（例如 audio: /audio/first-light.mp3），
// 在 Hexo 构建时向文章正文顶部注入隐藏元数据标记，供前端 read-aloud.js 识别并自动切换为真人语音播放器。
hexo.extend.filter.register('after_post_render', function (data) {
  if (data && data.audio) {
    const esc = s => String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const src = esc(data.audio);
    const voice = esc(data.audio_voice || '');
    data.content = `<div id="xd-post-audio" data-src="${src}" data-voice="${voice}" hidden></div>\n` + data.content;
  }
  return data;
});
