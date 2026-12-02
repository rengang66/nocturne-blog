'use strict';

const express = require('express');
const db = require('../lib/db');
const md = require('../lib/markdown');

const router = express.Router();
const PAGE_SIZE = 6;

/* -------------------------------------------------------------------- 首页 */

router.get('/', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const featured = db.listFeatured();
  const excludeId = featured ? featured.id : 0;

  const total = db.countPublished({ excludeId });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const posts = db.listPublished({
    limit: PAGE_SIZE,
    offset: (current - 1) * PAGE_SIZE,
    excludeId,
  });

  res.render('index', {
    pageTitle: '',
    description: res.locals.site.site_description,
    featured,
    posts,
    page: current,
    totalPages,
    total,
    stats: db.stats(),
    tags: db.listTagsWithCounts().slice(0, 8),
  });
});

/* ------------------------------------------------------------------ 文章 */

router.get('/post/:slug', (req, res, next) => {
  const post = db.getPostBySlug(req.params.slug);
  if (!post) return next();

  db.bumpViews(post.id);
  const { html, toc } = md.render(post.content);
  const { prev, next: nextPost } = db.adjacentPosts(post);

  res.render('post', {
    pageTitle: post.title,
    description: post.excerpt,
    ogImage: post.cover,
    post,
    html,
    toc: toc.filter((t) => t.level === 2),
    prev,
    next: nextPost,
    related: db.relatedPosts(post, 3),
  });
});

/* ------------------------------------------------------------------ 归档 */

router.get('/archive', (req, res) => {
  const posts = db.listPublished({ limit: 500 });
  const groups = [];
  for (const post of posts) {
    const year = new Date(post.published_at).getFullYear();
    let group = groups.find((g) => g.year === year);
    if (!group) {
      group = { year, posts: [] };
      groups.push(group);
    }
    group.posts.push(post);
  }
  res.render('archive', {
    pageTitle: '归档',
    description: '按时间排列的全部文章。',
    groups,
    total: posts.length,
  });
});

/* ------------------------------------------------------------------ 标签 */

router.get('/tags', (req, res) => {
  const tags = db.listTagsWithCounts();
  const max = tags.reduce((m, t) => Math.max(m, t.count), 1);
  res.render('tags', {
    pageTitle: '标签',
    description: '所有文章标签。',
    tags,
    max,
    totalPosts: db.stats().posts,
  });
});

router.get('/tags/:slug', (req, res) => {
  const tag = db.getTagBySlug(req.params.slug);
  if (!tag) {
    return res.status(404).render('404', {
      pageTitle: '标签不存在',
      description: '这个标签下还没有文章。',
    });
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = db.countPublished({ tagSlug: tag.slug });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const posts = db.listPublished({
    limit: PAGE_SIZE,
    offset: (current - 1) * PAGE_SIZE,
    tagSlug: tag.slug,
  });

  res.render('tag', {
    pageTitle: `标签 · ${tag.name}`,
    description: `标签 ${tag.name} 下的全部文章。`,
    tag,
    posts,
    total,
    page: current,
    totalPages,
    paginationBase: `/tags/${tag.slug}`,
  });
});

/* ------------------------------------------------------------------ 搜索 */

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const posts = q ? db.listPublished({ limit: 40, q }) : [];
  res.render('search', {
    pageTitle: q ? `搜索 · ${q}` : '搜索',
    description: q ? `搜索「${q}」的结果。` : '搜索全部文章。',
    q,
    posts,
    total: posts.length,
  });
});

/* ------------------------------------------------------------------ 关于 */

router.get('/about', (req, res) => {
  const content = db.getSetting('about_content', '');
  const { html } = md.render(content);
  res.render('about', {
    pageTitle: '关于',
    description: res.locals.site.author_bio,
    html,
    stats: db.stats(),
    tags: db.listTagsWithCounts(),
  });
});

/* -------------------------------------------------------------------- RSS */

router.get('/feed.xml', (req, res) => {
  const site = res.locals.site;
  const base = `${req.protocol}://${req.get('host')}`;
  const posts = db.listPublished({ limit: 30 });
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const items = posts
    .map(
      (p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${base}/post/${p.slug}</link>
      <guid isPermaLink="true">${base}/post/${p.slug}</guid>
      <pubDate>${new Date(p.published_at).toUTCString()}</pubDate>
      <description>${esc(p.excerpt)}</description>
    </item>`
    )
    .join('\n');

  res.type('application/rss+xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${esc(site.site_title)}</title>
    <link>${base}/</link>
    <description>${esc(site.site_description)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>`);
});

module.exports = router;
