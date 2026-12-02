'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'blog.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL DEFAULT '站长',
  bio           TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  slug         TEXT NOT NULL UNIQUE,
  excerpt      TEXT NOT NULL DEFAULT '',
  content      TEXT NOT NULL DEFAULT '',
  cover        TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'draft',
  featured     INTEGER NOT NULL DEFAULT 0,
  views        INTEGER NOT NULL DEFAULT 0,
  reading_min  INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  published_at TEXT
);

CREATE TABLE IF NOT EXISTS tags (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS post_tags (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id);
`);

/* ---------------------------------------------------------------- helpers */

const nowIso = () => new Date().toISOString();

function slugify(input, fallback = 'post') {
  const base = String(input || '')
    .toLowerCase()
    .replace(/['"’”]/g, '')
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return base || `${fallback}-${Date.now().toString(36)}`;
}

function uniqueSlug(desired, ignoreId = 0) {
  let slug = slugify(desired);
  const exists = db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?');
  if (!exists.get(slug, ignoreId)) return slug;
  let i = 2;
  while (exists.get(`${slug}-${i}`, ignoreId)) i += 1;
  return `${slug}-${i}`;
}

/* -------------------------------------------------------------- settings */

function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

/* ------------------------------------------------------------------ tags */

function syncPostTags(postId, tagNames) {
  const names = [...new Set(
    (tagNames || [])
      .map((t) => String(t).trim())
      .filter(Boolean)
  )].slice(0, 12);

  const findTag = db.prepare('SELECT id FROM tags WHERE name = ?');
  const insertTag = db.prepare('INSERT INTO tags (name, slug) VALUES (?, ?)');
  const link = db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)');

  db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(postId);
  for (const name of names) {
    let row = findTag.get(name);
    if (!row) {
      let slug = slugify(name, 'tag');
      if (db.prepare('SELECT 1 FROM tags WHERE slug = ?').get(slug)) {
        slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
      }
      const info = insertTag.run(name, slug);
      row = { id: info.lastInsertRowid };
    }
    link.run(postId, row.id);
  }
  db.prepare(
    'DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM post_tags)'
  ).run();
}

function tagsOfPost(postId) {
  return db
    .prepare(
      `SELECT t.* FROM tags t JOIN post_tags pt ON pt.tag_id = t.id
       WHERE pt.post_id = ? ORDER BY t.name`
    )
    .all(postId);
}

/* ----------------------------------------------------------------- posts */

const POST_LIST_COLUMNS = `id, title, slug, excerpt, cover, status, featured,
  views, reading_min, created_at, updated_at, published_at`;

function decorate(post) {
  if (!post) return post;
  return { ...post, tags: tagsOfPost(post.id) };
}

function listPublished({ limit = 10, offset = 0, tagSlug = null, q = null, excludeId = 0 } = {}) {
  const where = [`p.status = 'published'`];
  const params = [];
  if (excludeId) {
    where.push('p.id != ?');
    params.push(excludeId);
  }
  if (tagSlug) {
    where.push('p.id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug = ?)');
    params.push(tagSlug);
  }
  if (q) {
    where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.content LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  const rows = db
    .prepare(
      `SELECT ${POST_LIST_COLUMNS.split(',').map((c) => 'p.' + c.trim()).join(', ')}
       FROM posts p WHERE ${where.join(' AND ')}
       ORDER BY p.published_at DESC, p.id DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  return rows.map(decorate);
}

function countPublished({ tagSlug = null, q = null, excludeId = 0 } = {}) {
  const where = [`p.status = 'published'`];
  const params = [];
  if (excludeId) {
    where.push('p.id != ?');
    params.push(excludeId);
  }
  if (tagSlug) {
    where.push('p.id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug = ?)');
    params.push(tagSlug);
  }
  if (q) {
    where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.content LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  return db
    .prepare(`SELECT COUNT(*) AS n FROM posts p WHERE ${where.join(' AND ')}`)
    .get(...params).n;
}

function getPostBySlug(slug, { includeDrafts = false } = {}) {
  const row = db
    .prepare(
      `SELECT * FROM posts WHERE slug = ? ${includeDrafts ? '' : "AND status = 'published'"}`
    )
    .get(slug);
  return decorate(row);
}

function getPostById(id) {
  return decorate(db.prepare('SELECT * FROM posts WHERE id = ?').get(id));
}

function listAllPosts() {
  return db
    .prepare(`SELECT ${POST_LIST_COLUMNS} FROM posts ORDER BY
      CASE status WHEN 'published' THEN 0 ELSE 1 END,
      COALESCE(published_at, updated_at) DESC`)
    .all()
    .map(decorate);
}

function listFeatured() {
  const row = db
    .prepare(
      `SELECT ${POST_LIST_COLUMNS} FROM posts
       WHERE status = 'published' AND featured = 1
       ORDER BY published_at DESC LIMIT 1`
    )
    .get();
  return decorate(row);
}

function adjacentPosts(post) {
  const prev = db
    .prepare(
      `SELECT title, slug FROM posts WHERE status='published'
       AND (published_at, id) < (?, ?) ORDER BY published_at DESC, id DESC LIMIT 1`
    )
    .get(post.published_at, post.id);
  const next = db
    .prepare(
      `SELECT title, slug FROM posts WHERE status='published'
       AND (published_at, id) > (?, ?) ORDER BY published_at ASC, id ASC LIMIT 1`
    )
    .get(post.published_at, post.id);
  return { prev, next };
}

function relatedPosts(post, limit = 3) {
  const rows = db
    .prepare(
      `SELECT DISTINCT ${POST_LIST_COLUMNS.split(',').map((c) => 'p.' + c.trim()).join(', ')}
       FROM posts p
       JOIN post_tags pt ON pt.post_id = p.id
       WHERE p.status = 'published' AND p.id != ?
         AND pt.tag_id IN (SELECT tag_id FROM post_tags WHERE post_id = ?)
       ORDER BY p.published_at DESC LIMIT ?`
    )
    .all(post.id, post.id, limit);
  return rows.map(decorate);
}

function createPost(data) {
  const ts = nowIso();
  const slug = uniqueSlug(data.slug || data.title);
  const info = db
    .prepare(
      `INSERT INTO posts (title, slug, excerpt, content, cover, status, featured,
        reading_min, created_at, updated_at, published_at)
       VALUES (@title, @slug, @excerpt, @content, @cover, @status, @featured,
        @reading_min, @created_at, @updated_at, @published_at)`
    )
    .run({
      title: data.title,
      slug,
      excerpt: data.excerpt || '',
      content: data.content || '',
      cover: data.cover || '',
      status: data.status === 'published' ? 'published' : 'draft',
      featured: data.featured ? 1 : 0,
      reading_min: data.reading_min || 1,
      created_at: ts,
      updated_at: ts,
      published_at: data.status === 'published' ? ts : null,
    });
  const id = info.lastInsertRowid;
  syncPostTags(id, data.tags);
  if (data.featured) {
    db.prepare('UPDATE posts SET featured = 0 WHERE id != ?').run(id);
  }
  return getPostById(id);
}

function updatePost(id, data) {
  const current = getPostById(id);
  if (!current) return null;
  const slug = uniqueSlug(data.slug || data.title, id);
  const publishedAt =
    data.status === 'published' ? current.published_at || nowIso() : null;
  db.prepare(
    `UPDATE posts SET title=@title, slug=@slug, excerpt=@excerpt, content=@content,
      cover=@cover, status=@status, featured=@featured, reading_min=@reading_min,
      updated_at=@updated_at, published_at=@published_at WHERE id=@id`
  ).run({
    id,
    title: data.title,
    slug,
    excerpt: data.excerpt || '',
    content: data.content || '',
    cover: data.cover || '',
    status: data.status === 'published' ? 'published' : 'draft',
    featured: data.featured ? 1 : 0,
    reading_min: data.reading_min || 1,
    updated_at: nowIso(),
    published_at: publishedAt,
  });
  syncPostTags(id, data.tags);
  if (data.featured) {
    db.prepare('UPDATE posts SET featured = 0 WHERE id != ?').run(id);
  }
  return getPostById(id);
}

function deletePost(id) {
  db.prepare('DELETE FROM posts WHERE id = ?').run(id);
  db.prepare('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM post_tags)').run();
}

function bumpViews(id) {
  db.prepare('UPDATE posts SET views = views + 1 WHERE id = ?').run(id);
}

/* ------------------------------------------------------------------ tags */

function listTagsWithCounts() {
  return db
    .prepare(
      `SELECT t.*, COUNT(p.id) AS count
       FROM tags t
       JOIN post_tags pt ON pt.tag_id = t.id
       JOIN posts p ON p.id = pt.post_id AND p.status = 'published'
       GROUP BY t.id HAVING count > 0 ORDER BY count DESC, t.name`
    )
    .all();
}

function getTagBySlug(slug) {
  return db.prepare('SELECT * FROM tags WHERE slug = ?').get(slug);
}

/* ---------------------------------------------------------------- stats */

function stats() {
  const posts = db.prepare("SELECT COUNT(*) n FROM posts WHERE status='published'").get().n;
  const drafts = db.prepare("SELECT COUNT(*) n FROM posts WHERE status='draft'").get().n;
  const words = db.prepare("SELECT COALESCE(SUM(reading_min),0) n FROM posts WHERE status='published'").get().n;
  const views = db.prepare('SELECT COALESCE(SUM(views),0) n FROM posts').get().n;
  const tags = listTagsWithCounts().length;
  const latest = db.prepare("SELECT MAX(published_at) t FROM posts WHERE status='published'").get().t;
  return { posts, drafts, words, views, tags, latest };
}

/* ----------------------------------------------------------------- auth */

const SESSION_DAYS = 14;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const test = crypto.scryptSync(password, salt, 64);
    const known = Buffer.from(hash, 'hex');
    return test.length === known.length && crypto.timingSafeEqual(test, known);
  } catch {
    return false;
  }
}

function getUserByUsername(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const csrf = crypto.randomBytes(24).toString('hex');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_DAYS * 864e5);
  db.prepare(
    'INSERT INTO sessions (token, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(token, userId, csrf, created.toISOString(), expires.toISOString());
  return { token, csrf, expires };
}

function getSession(token) {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT s.*, u.username, u.display_name FROM sessions s
       JOIN users u ON u.id = s.user_id WHERE s.token = ?`
    )
    .get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}

function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function purgeSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso());
}

function updatePassword(userId, password) {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

module.exports = {
  db,
  DATA_DIR,
  UPLOAD_DIR,
  slugify,
  nowIso,
  getSetting,
  setSetting,
  listPublished,
  countPublished,
  getPostBySlug,
  getPostById,
  listAllPosts,
  listFeatured,
  adjacentPosts,
  relatedPosts,
  createPost,
  updatePost,
  deletePost,
  bumpViews,
  listTagsWithCounts,
  getTagBySlug,
  syncPostTags,
  stats,
  hashPassword,
  verifyPassword,
  getUserByUsername,
  getUserById,
  createSession,
  getSession,
  destroySession,
  purgeSessions,
  updatePassword,
};
