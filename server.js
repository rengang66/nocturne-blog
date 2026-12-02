'use strict';

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./lib/db');
const { seed } = require('./scripts/seed');

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

/* 首次启动时自动写入管理员、示例文章与封面 */
const seedResult = seed();

const app = express();
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);

app.use(express.urlencoded({ extended: true, limit: '4mb' }));
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());

app.use(
  '/assets',
  express.static(path.join(__dirname, 'public'), {
    maxAge: IS_PROD ? '7d' : 0,
    etag: true,
  })
);
app.use(
  '/uploads',
  express.static(db.UPLOAD_DIR, {
    maxAge: '30d',
    etag: true,
    fallthrough: true,
  })
);

/* ------------------------------------------------------------ view locals */

const SITE_KEYS = [
  'site_title',
  'site_subtitle',
  'site_description',
  'site_keywords',
  'author_name',
  'author_bio',
  'author_email',
  'author_github',
];

function siteSettings() {
  const out = {};
  for (const key of SITE_KEYS) out[key] = db.getSetting(key, '');
  return out;
}

const MONTHS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()} 年 ${MONTHS[d.getMonth()]} 月 ${d.getDate()} 日`;
}

function fmtShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

function numeric(n) {
  const v = Number(n) || 0;
  if (v >= 10000) return `${(v / 10000).toFixed(1)}w`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

app.use((req, res, next) => {
  const token = req.cookies ? req.cookies.nb_sid : null;
  const session = db.getSession(token);
  req.session = session;
  req.sessionToken = token;

  const site = siteSettings();
  res.locals.site = site;
  res.locals.user = session || null;
  res.locals.csrf = session ? session.csrf_token : '';
  res.locals.currentPath = req.path;
  res.locals.query = req.query;
  res.locals.h = { fmtDate, fmtShort, numeric };
  res.locals.nav = [
    { href: '/', label: '首页' },
    { href: '/archive', label: '归档' },
    { href: '/tags', label: '标签' },
    { href: '/about', label: '关于' },
  ];
  next();
});

/* ----------------------------------------------------------------- routes */

app.use('/', require('./routes/public'));
app.use('/admin', require('./routes/admin'));

/* ----------------------------------------------------------------- errors */

app.use((req, res) => {
  res.status(404).render('404', {
    pageTitle: '页面走丢了',
    description: '这个地址下没有内容。',
  });
});

app.use((err, req, res, next) => {
  console.error('[error]', err && err.stack ? err.stack : err);
  if (res.headersSent) return next(err);
  res.status(500).render('404', {
    pageTitle: '服务出了点问题',
    description: '服务器内部错误，请稍后重试。',
    errorMode: true,
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`NOCTURNE blog → http://localhost:${PORT}`);
  console.log(`管理员账号：${seedResult.username} / ${seedResult.password}`);
});
