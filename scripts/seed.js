'use strict';

/**
 * 初始化脚本（幂等）：
 *  - 首次运行时创建管理员账号、站点设置、示例文章与封面图
 *  - 已存在数据时不会覆盖任何内容
 * 也可手动执行：npm run seed
 */

const fs = require('fs');
const path = require('path');
const db = require('../lib/db');
const md = require('../lib/markdown');

const ROOT = path.join(__dirname, '..');
const POST_SRC_DIR = path.join(ROOT, 'seed', 'posts');
const COVER_DIR = path.join(db.UPLOAD_DIR, 'covers');

const ADMIN = {
  username: process.env.ADMIN_USERNAME || 'admin',
  password: process.env.ADMIN_PASSWORD || 'nocturne2026',
  displayName: 'Nox',
};

const POSTS = [
  {
    file: 'node-markdown-pipeline.md',
    title: '用 200 行代码搭一条自己的 Markdown 渲染管线',
    slug: 'node-markdown-pipeline',
    tags: ['Node.js', '工程实践', '前端'],
    featured: true,
    hue: 174,
    daysAgo: 3,
    views: 1842,
  },
  {
    file: 'sqlite-in-small-web-apps.md',
    title: 'SQLite 在小型 Web 应用里的正确打开方式',
    slug: 'sqlite-in-small-web-apps',
    tags: ['SQLite', '后端', '架构'],
    hue: 218,
    daysAgo: 12,
    views: 2964,
  },
  {
    file: 'cookie-vs-jwt.md',
    title: '从零写一遍会话层：为什么我最后回到了 Cookie',
    slug: 'cookie-vs-jwt',
    tags: ['安全', '后端', 'Node.js'],
    hue: 268,
    daysAgo: 21,
    views: 3105,
  },
  {
    file: 'css-grain-and-glow.md',
    title: '深色界面的质感：渐变、噪点与一点点光',
    slug: 'css-grain-and-glow',
    tags: ['CSS', '设计', '前端'],
    hue: 158,
    daysAgo: 34,
    views: 4210,
  },
  {
    file: 'local-first-difficulties.md',
    title: '本地优先应用的三个真难点',
    slug: 'local-first-difficulties',
    tags: ['架构', '前端'],
    hue: 292,
    daysAgo: 47,
    views: 1520,
  },
  {
    file: 'code-review-checklist.md',
    title: '写给自己的 Code Review 清单',
    slug: 'code-review-checklist',
    tags: ['工程实践'],
    hue: 199,
    daysAgo: 63,
    views: 2678,
  },
  {
    file: 'llm-as-compiler.md',
    title: '把大模型当编译器：一次提示词实验',
    slug: 'llm-as-compiler',
    tags: ['AI', '工程实践'],
    hue: 246,
    daysAgo: 88,
    views: 5312,
  },
  {
    file: 'performance-budget-100kb.md',
    title: '性能预算：让首屏控制在 100KB 以内',
    slug: 'performance-budget-100kb',
    tags: ['性能', '前端'],
    hue: 188,
    daysAgo: 112,
    views: 3387,
  },
  {
    file: 'state-tree.md',
    title: '用一棵树管理前端状态：放弃扁平 store 的第 90 天',
    slug: 'state-tree',
    tags: ['前端', '架构'],
    hue: 226,
    daysAgo: 139,
    views: 1988,
  },
  {
    file: 'rss-reader-draft.md',
    title: '给博客加一个 RSS 阅读器（草稿）',
    slug: 'rss-reader-draft',
    tags: ['前端', '工程实践'],
    hue: 210,
    status: 'draft',
    daysAgo: 1,
    views: 0,
  },
];

const ABOUT = `## 关于这个博客

这里是 **NOCTURNE**，一个用来记录工程细节的地方。

我叫 Nox，写后端也写前端，白天做产品，晚上拆轮子。我不太相信「一句话讲清楚」的技术文章——真正有价值的东西往往藏在那句「这里有个坑」后面。

### 我写什么

- **工程实践**：那些文档里不会写、只有踩过才知道的细节
- **架构取舍**：为什么选了 A 而不是 B，代价是什么
- **前端与视觉**：CSS、渲染管线、性能预算
- **AI 工具链**：把模型放进确定性系统里的方法

### 这个站点本身

| 项目 | 选择 |
| --- | --- |
| 服务端 | Node.js + Express |
| 模板 | EJS 服务端渲染 |
| 数据库 | SQLite（WAL 模式） |
| Markdown | markdown-it + highlight.js |
| 样式 | 手写 CSS，无框架 |
| 存储 | 文章与图片均落在本机 \`data/\` 目录 |

整站首屏约 61KB，没有构建步骤，克隆下来 \`npm start\` 就能跑。

### 联系方式

- Email：\`hello@nocturne.dev\`
- GitHub：[@nocturne](https://github.com)
- RSS：[/feed.xml](/feed.xml)

> 如果某篇文章帮你省下了一个下午，那就是我写它的理由。`;

/* --------------------------------------------------------------- covers */

function coverSvg({ title, hue, index }) {
  const h2 = (hue + 46) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="a" cx="22%" cy="16%" r="78%">
      <stop offset="0" stop-color="hsl(${hue} 92% 62%)" stop-opacity=".55"/>
      <stop offset="1" stop-color="hsl(${hue} 92% 62%)" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="b" cx="82%" cy="88%" r="72%">
      <stop offset="0" stop-color="hsl(${h2} 90% 66%)" stop-opacity=".42"/>
      <stop offset="1" stop-color="hsl(${h2} 90% 66%)" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="s" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 90% 70%)" stop-opacity=".9"/>
      <stop offset="1" stop-color="hsl(${h2} 90% 72%)" stop-opacity=".2"/>
    </linearGradient>
    <pattern id="g" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity=".055" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="#080b11"/>
  <rect width="1200" height="630" fill="url(#g)"/>
  <rect width="1200" height="630" fill="url(#a)"/>
  <rect width="1200" height="630" fill="url(#b)"/>
  <g fill="none" stroke="url(#s)" stroke-width="1.2" opacity=".55">
    <circle cx="${330 + (index % 4) * 140}" cy="${420 - (index % 3) * 40}" r="120"/>
    <circle cx="${330 + (index % 4) * 140}" cy="${420 - (index % 3) * 40}" r="190"/>
    <circle cx="${330 + (index % 4) * 140}" cy="${420 - (index % 3) * 40}" r="270"/>
  </g>
  <g opacity=".16" fill="#ffffff">
    <rect x="86" y="86" width="3" height="86"/>
    <rect x="86" y="86" width="86" height="3"/>
    <rect x="${1100}" y="${520}" width="3" height="86"/>
    <rect x="${1014}" y="${600}" width="86" height="3"/>
  </g>
  <text x="86" y="${560}" font-family="monospace" font-size="26" fill="#e7eef7" fill-opacity=".42" letter-spacing="8">NOCTURNE / NOTES</text>
</svg>
`;
}

function ensureCover(post, index) {
  fs.mkdirSync(COVER_DIR, { recursive: true });
  const name = `${post.slug}.svg`;
  const file = path.join(COVER_DIR, name);
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, coverSvg({ title: post.title, hue: post.hue, index }), 'utf8');
  }
  return `/uploads/covers/${name}`;
}

/* ----------------------------------------------------------------- seed */

function seed() {
  let created = 0;

  // 1. 管理员
  if (!db.getUserByUsername(ADMIN.username)) {
    db.db
      .prepare(
        'INSERT INTO users (username, password_hash, display_name, bio, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(
        ADMIN.username,
        db.hashPassword(ADMIN.password),
        ADMIN.displayName,
        '写后端也写前端，白天做产品，晚上拆轮子。',
        db.nowIso()
      );
  }

  // 2. 站点设置
  const defaults = {
    site_title: 'NOCTURNE',
    site_subtitle: '构建 · 拆解 · 记录',
    site_description: '一个记录工程细节的技术博客：Node.js、SQLite、前端渲染与那些文档里不会写的坑。',
    site_keywords: '技术博客,Node.js,SQLite,前端,架构,AI',
    author_name: ADMIN.displayName,
    author_bio: '写后端也写前端，白天做产品，晚上拆轮子。',
    author_email: 'hello@nocturne.dev',
    author_github: 'https://github.com',
    about_content: ABOUT,
  };
  for (const [key, value] of Object.entries(defaults)) {
    if (!db.getSetting(key, null)) db.setSetting(key, value);
  }

  // 3. 文章
  POSTS.forEach((item, index) => {
    if (db.getPostBySlug(item.slug, { includeDrafts: true })) return;

    const file = path.join(POST_SRC_DIR, item.file);
    const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const publishedAt = new Date(Date.now() - item.daysAgo * 864e5).toISOString();
    const status = item.status || 'published';

    const post = db.createPost({
      title: item.title,
      slug: item.slug,
      excerpt: md.autoExcerpt(content, 140),
      content,
      cover: ensureCover(item, index),
      status,
      featured: Boolean(item.featured),
      reading_min: md.readingMinutes(content),
      tags: item.tags,
    });

    db.db
      .prepare('UPDATE posts SET published_at = ?, created_at = ?, views = ? WHERE id = ?')
      .run(status === 'published' ? publishedAt : null, publishedAt, item.views || 0, post.id);
    created += 1;
  });

  db.purgeSessions();

  return { created, username: ADMIN.username, password: ADMIN.password };
}

if (require.main === module) {
  const r = seed();
  console.log(`seed ok — 新增 ${r.created} 篇文章；管理员 ${r.username} / ${r.password}`);
}

module.exports = { seed, ADMIN };
