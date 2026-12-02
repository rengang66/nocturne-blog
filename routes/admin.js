'use strict';

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const db = require('../lib/db');
const md = require('../lib/markdown');

const router = express.Router();

/* -------------------------------------------------------------- 登录限流 */

const attempts = new Map();
const MAX_ATTEMPTS = 6;
const WINDOW_MS = 10 * 60 * 1000;

function throttled(ip) {
  const rec = attempts.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) {
    attempts.delete(ip);
    return false;
  }
  return rec.count >= MAX_ATTEMPTS;
}

function noteFailure(ip) {
  const rec = attempts.get(ip) || { count: 0, resetAt: Date.now() + WINDOW_MS };
  rec.count += 1;
  attempts.set(ip, rec);
}

/* --------------------------------------------------------------- 鉴权守卫 */

function requireAuth(req, res, next) {
  if (req.session) return next();
  if (req.method === 'GET') {
    return res.redirect(`/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  return res.status(401).send('未登录');
}

function checkCsrf(req, res, next) {
  if (!req.session) return next();
  const sent = req.body && (req.body._csrf || req.get('x-csrf-token'));
  if (!sent || sent !== req.session.csrf_token) {
    return res.status(403).send('表单已过期，请刷新页面后重试（CSRF token mismatch）');
  }
  next();
}

function safeNext(target) {
  const t = String(target || '');
  if (!t.startsWith('/') || t.startsWith('//')) return '/admin';
  return t;
}

/* ------------------------------------------------------------------ 登录 */

router.get('/login', (req, res) => {
  if (req.session) return res.redirect('/admin');
  res.render('admin/login', {
    pageTitle: '登录',
    layout: 'admin',
    next: safeNext(req.query.next),
    error: req.query.error === '1' ? '用户名或密码不正确。' : '',
    locked: req.query.locked === '1',
  });
});

router.post('/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (throttled(ip)) {
    return res.redirect('/admin/login?locked=1');
  }

  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const user = db.getUserByUsername(username);

  if (!user || !db.verifyPassword(password, user.password_hash)) {
    noteFailure(ip);
    return res.redirect('/admin/login?error=1');
  }

  attempts.delete(ip);
  const { token, expires } = db.createSession(user.id);
  res.cookie('nb_sid', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    expires,
    path: '/',
  });
  res.redirect(safeNext(req.body.next));
});

router.post('/logout', requireAuth, checkCsrf, (req, res) => {
  db.destroySession(req.sessionToken);
  res.clearCookie('nb_sid', { path: '/' });
  res.redirect('/admin/login');
});

/* ---------------------------------------------------------------- 仪表盘 */

router.get('/', requireAuth, (req, res) => {
  const posts = db.listAllPosts();
  res.render('admin/dashboard', {
    pageTitle: '文章管理',
    stats: db.stats(),
    posts,
    ok: req.query.ok || '',
  });
});

/* ------------------------------------------------------------ 新建 / 编辑 */

router.get('/posts/new', requireAuth, (req, res) => {
  res.render('admin/editor', {
    pageTitle: '写新文章',
    layout: 'admin',
    post: null,
    tagText: '',
    error: '',
  });
});

router.get('/posts/:id/edit', requireAuth, (req, res, next) => {
  const post = db.getPostById(Number(req.params.id));
  if (!post) return next();
  res.render('admin/editor', {
    pageTitle: '编辑文章',
    layout: 'admin',
    post,
    tagText: post.tags.map((t) => t.name).join(', '),
    error: '',
  });
});

function readPostForm(body) {
  const content = String(body.content || '');
  return {
    title: String(body.title || '').trim(),
    slug: String(body.slug || '').trim(),
    excerpt: String(body.excerpt || '').trim() || md.autoExcerpt(content, 140),
    content,
    cover: String(body.cover || '').trim(),
    status: body.status === 'published' ? 'published' : 'draft',
    featured: body.featured === 'on' || body.featured === '1',
    reading_min: md.readingMinutes(content),
    tags: String(body.tags || '')
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean),
  };
}

router.post('/posts', requireAuth, checkCsrf, (req, res) => {
  const data = readPostForm(req.body);
  if (!data.title) {
    return res.status(400).render('admin/editor', {
      pageTitle: '写新文章',
      layout: 'admin',
      post: { ...data, id: null },
      tagText: data.tags.join(', '),
      error: '标题不能为空。',
    });
  }
  const post = db.createPost(data);
  res.redirect(`/admin?ok=${encodeURIComponent(`已创建《${post.title}》`)}`);
});

router.post('/posts/:id', requireAuth, checkCsrf, function (req, res, next) {
  const id = Number(req.params.id);
  const current = db.getPostById(id);
  if (!current) return next();

  const data = readPostForm(req.body);
  if (!data.title) {
    return res.status(400).render('admin/editor', {
      pageTitle: '编辑文章',
      layout: 'admin',
      post: { ...current, ...data },
      tagText: data.tags.join(', '),
      error: '标题不能为空。',
    });
  }
  db.updatePost(id, data);
  res.redirect(`/admin?ok=${encodeURIComponent(`已保存《${data.title}》`)}`);
});

router.post('/posts/:id/delete', requireAuth, checkCsrf, (req, res) => {
  const post = db.getPostById(Number(req.params.id));
  if (post) db.deletePost(post.id);
  res.redirect(`/admin?ok=${encodeURIComponent(`已删除《${post ? post.title : '文章'}》`)}`);
});

/* -------------------------------------------------------------- 实时预览 */

router.post('/preview', requireAuth, checkCsrf, (req, res) => {
  const { html } = md.render(String(req.body.content || ''));
  res.json({ ok: true, html });
});

/* ---------------------------------------------------------------- 上传 */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const ok = /^image\/(png|jpe?g|gif|webp|avif|svg\+xml)$/i.test(file.mimetype);
    cb(ok ? null : new Error('仅支持 png / jpg / gif / webp / avif / svg 图片'), ok);
  },
});

const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
};

router.post('/upload', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: '没有收到文件' });

  const now = new Date();
  const sub = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dir = path.join(db.UPLOAD_DIR, sub);
  fs.mkdirSync(dir, { recursive: true });

  const ext = EXT_BY_MIME[req.file.mimetype] || path.extname(req.file.originalname) || '.bin';
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(dir, name), req.file.buffer);

  res.json({ ok: true, url: `/uploads/${sub}/${name}` });
});

/* ---------------------------------------------------------------- 账号 */

router.get('/account', requireAuth, (req, res) => {
  const user = db.getUserById(req.session.user_id);
  res.render('admin/account', {
    pageTitle: '账号设置',
    layout: 'admin',
    user,
    ok: req.query.ok || '',
    err: req.query.err || '',
  });
});

router.post('/account/password', requireAuth, checkCsrf, (req, res) => {
  const user = db.getUserById(req.session.user_id);
  const current = String(req.body.current || '');
  const next = String(req.body.password || '');
  const confirm = String(req.body.confirm || '');

  if (!db.verifyPassword(current, user.password_hash)) {
    return res.redirect('/admin/account?err=' + encodeURIComponent('当前密码不正确'));
  }
  if (next.length < 8) {
    return res.redirect('/admin/account?err=' + encodeURIComponent('新密码至少 8 位'));
  }
  if (next !== confirm) {
    return res.redirect('/admin/account?err=' + encodeURIComponent('两次输入的新密码不一致'));
  }

  db.updatePassword(user.id, next);
  res.clearCookie('nb_sid', { path: '/' });
  res.redirect('/admin/login?changed=1');
});

router.post('/account/profile', requireAuth, checkCsrf, (req, res) => {
  db.db
    .prepare('UPDATE users SET display_name = ?, bio = ? WHERE id = ?')
    .run(String(req.body.display_name || '站长').slice(0, 40), String(req.body.bio || '').slice(0, 200), req.session.user_id);
  res.redirect('/admin/account?ok=' + encodeURIComponent('资料已更新'));
});

/* ------------------------------------------------------------ 站点设置 */

router.get('/settings', requireAuth, (req, res) => {
  res.render('admin/settings', {
    pageTitle: '站点设置',
    layout: 'admin',
    aboutContent: db.getSetting('about_content', ''),
    ok: req.query.ok || '',
  });
});

router.post('/settings/site', requireAuth, checkCsrf, (req, res) => {
  const fields = [
    'site_title',
    'site_subtitle',
    'site_description',
    'site_keywords',
    'author_name',
    'author_bio',
    'author_email',
    'author_github',
  ];
  for (const key of fields) {
    if (typeof req.body[key] === 'string') db.setSetting(key, req.body[key].slice(0, 400));
  }
  res.redirect('/admin/settings?ok=' + encodeURIComponent('站点信息已保存'));
});

router.post('/settings/about', requireAuth, checkCsrf, (req, res) => {
  db.setSetting('about_content', String(req.body.about_content || '').slice(0, 60000));
  res.redirect('/admin/settings?ok=' + encodeURIComponent('关于页面已保存'));
});

/* 上传等接口的错误统一返回 JSON，避免前端拿到整页 HTML */
router.use((err, req, res, next) => {
  if (!err) return next();
  console.warn('[admin]', err.message);
  if (req.path === '/upload' || req.xhr || (req.get('accept') || '').includes('json')) {
    return res.status(400).json({ ok: false, error: err.message || '请求失败' });
  }
  res.status(400).send(err.message || '请求失败');
});

module.exports = router;
