'use strict';

const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js');

function slugifyHeading(text) {
  return String(text)
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'section';
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: false,
  highlight(str, lang) {
    const label = lang && hljs.getLanguage(lang) ? lang : 'text';
    let body;
    if (lang && hljs.getLanguage(lang)) {
      try {
        body = hljs.highlight(str, { language: lang, ignoreIllegals: true }).value;
      } catch {
        body = md.utils.escapeHtml(str);
      }
    } else {
      body = md.utils.escapeHtml(str);
    }
    return (
      `<div class="code-block" data-lang="${label}">` +
      `<div class="code-head"><span class="code-dots"><i></i><i></i><i></i></span>` +
      `<span class="code-lang">${label}</span>` +
      `<button class="code-copy" type="button" data-copy>复制</button></div>` +
      `<pre class="hljs"><code>${body}</code></pre></div>`
    );
  },
});

/* heading ids + table of contents */
md.core.ruler.push('toc_collector', (state) => {
  const tokens = state.tokens;
  const env = state.env;
  if (!env) return;
  env.toc = env.toc || [];
  const used = new Set();

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'heading_open') continue;
    const inline = tokens[i + 1];
    const text = inline && inline.type === 'inline' ? inline.content : '';
    let id = slugifyHeading(text);
    if (used.has(id)) {
      let n = 2;
      while (used.has(`${id}-${n}`)) n += 1;
      id = `${id}-${n}`;
    }
    used.add(id);
    token.attrSet('id', id);
    if (token.tag === 'h2' || token.tag === 'h3') {
      env.toc.push({ level: Number(token.tag.slice(1)), id, text: text.replace(/[*`_]/g, '') });
    }
  }
});

/* external links open in a new tab */
const defaultLinkOpen =
  md.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet('href') || '';
  if (/^https?:\/\//i.test(href)) {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
  }
  return defaultLinkOpen(tokens, idx, options, env, self);
};

function render(source) {
  const env = { toc: [] };
  const html = md.render(String(source || ''), env);
  return { html, toc: env.toc };
}

/** 去掉 markdown 标记，用于自动摘要 */
function plainText(source) {
  return String(source || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[>*_`~|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function autoExcerpt(source, max = 130) {
  const text = plainText(source);
  if (text.length <= max) return text;
  return `${text.slice(0, max).trim()}…`;
}

/** 中文按 ~380 字/分钟估算阅读时长 */
function readingMinutes(source) {
  const text = plainText(source);
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const words = text.replace(/[\u4e00-\u9fa5]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(cjk / 380 + words / 220));
}

module.exports = { render, plainText, autoExcerpt, readingMinutes };
