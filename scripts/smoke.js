'use strict';

/* 端到端冒烟测试：登录 → 建文章 → 读文章 → 上传图片 → 删除 */
const BASE = process.env.BASE || 'http://127.0.0.1:3100';

function getSetCookie(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  return raw.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
}

const out = (label, ok, extra = '') =>
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);

(async () => {
  // 1. 登录
  const loginRes = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'admin', password: 'nocturne2026', next: '/admin' }),
    redirect: 'manual',
  });
  const cookie = getSetCookie(loginRes);
  out('登录返回 302', loginRes.status === 302, `cookie=${cookie.slice(0, 12)}…`);

  // 2. 取 csrf
  const dash = await (await fetch(`${BASE}/admin`, { headers: { cookie } })).text();
  const csrf = (dash.match(/name="_csrf" value="([a-f0-9]+)"/) || [])[1];
  out('仪表盘含 CSRF token', Boolean(csrf));

  // 3. 建文章（中文）
  const title = '冒烟测试 · 中文标题与代码块';
  const body = new URLSearchParams({
    title,
    content: '## 小标题\n\n正文 **加粗** 与 `行内代码`。\n\n```js\nconsole.log("hi");\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |',
    tags: '测试, Node.js',
    status: 'published',
    _csrf: csrf,
  });
  const createRes = await fetch(`${BASE}/admin/posts`, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    redirect: 'manual',
  });
  out('创建文章返回 302', createRes.status === 302);

  // 4. 前台可见 + 中文正确
  const listing = await (await fetch(`${BASE}/`)).text();
  const hasTitle = listing.includes(title);
  out('首页出现新文章', hasTitle);

  const slugMatch = listing.match(/href="\/post\/([^"]+)"[^>]*>/);
  const detail = await (await fetch(`${BASE}/post/${encodeURIComponent('冒烟测试-中文标题与代码块')}`)).text();
  out('详情页渲染 h2 锚点', /<h2 id="[^"]+"/.test(detail));
  out('详情页含代码块外壳', detail.includes('class="code-block"'));
  out('详情页含表格', detail.includes('<table>'));
  out('详情页中文未乱码', detail.includes('小标题'));

  // 5. 上传图片
  const form = new FormData();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  form.append('file', new Blob([png], { type: 'image/png' }), 'dot.png');
  const upRes = await fetch(`${BASE}/admin/upload`, {
    method: 'POST',
    headers: { cookie, 'x-csrf-token': csrf },
    body: form,
  });
  const upJson = await upRes.json();
  out('上传图片成功', Boolean(upJson.ok), upJson.url || '');
  if (upJson.ok) {
    const imgRes = await fetch(`${BASE}${upJson.url}`);
    out('上传文件可访问', imgRes.status === 200, `bytes=${(await imgRes.arrayBuffer()).byteLength}`);
  }

  // 6. 未登录访问后台应跳转
  const anon = await fetch(`${BASE}/admin`, { redirect: 'manual' });
  out('未登录访问后台跳转登录', anon.status === 302 && String(anon.headers.get('location')).includes('/admin/login'));

  // 7. CSRF 缺失应拒绝
  const bad = await fetch(`${BASE}/admin/posts`, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ title: 'x' }),
  });
  out('缺少 CSRF 被拒绝', bad.status === 403);

  // 8. 清理：删除测试文章
  const db = require('../lib/db');
  const rows = db.db.prepare("SELECT id FROM posts WHERE title LIKE '%冒烟测试%' OR title LIKE '%临时用例%'").all();
  for (const row of rows) db.deletePost(row.id);
  console.log(`已清理 ${rows.length} 篇测试文章`);
})().catch((err) => {
  console.error('SMOKE ERROR', err);
  process.exit(1);
});
