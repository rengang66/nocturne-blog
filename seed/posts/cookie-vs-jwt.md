做后台登录的时候，我第一反应是用 JWT：无状态、可水平扩展、教程遍地。写完第三版之后，我把整块代码删了，改成了最原始的 Cookie + 服务端会话表。

这篇文章记录我为什么反悔。

## JWT 无状态的代价

JWT 的全部卖点在于「服务端不存东西」。但任何一个真实的登录系统都需要：

1. **退出登录立即生效**——JWT 做不到，除非你维护一个吊销列表
2. **改密码后让其他设备下线**——同上
3. **封禁某个账号**——同上

只要你实现了上面任意一条，你就开始在服务端存状态了。区别是：你存的是一个自己设计的、没有索引的、容易写错的吊销表，而不是一张 `sessions` 表。

```js
// 我曾经写过的「吊销列表」，本质是磁盘上的 session 表，但慢十倍
const revoked = new Set(JSON.parse(fs.readFileSync('.revoked.json', 'utf8')));
```

## 会话表长什么样

单管理员博客的会话层，两张表就够：

```sql
CREATE TABLE sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
```

登录时生成 32 字节随机数，`scrypt` 校验密码：

```js
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const [, salt, hash] = stored.split('$');
  const test = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
```

`timingSafeEqual` 这一行是必须的。普通的 `===` 会在第一个不同字节处提前返回，攻击者可以通过响应时间逐字节猜出哈希。

## Cookie 的三个属性

```js
res.cookie('sid', token, {
  httpOnly: true,      // JS 读不到，XSS 拿不走
  sameSite: 'lax',     // 跨站 POST 不带 cookie，挡住大部分 CSRF
  maxAge: 14 * 864e5,
  path: '/',
});
```

`httpOnly` 是核心。localStorage 里的 token 只要页面上有一个 `innerHTML` 注入点就能被打包带走；而 `httpOnly` cookie 连 `document.cookie` 都读不到。

## 还要不要 CSRF token？

`sameSite: 'lax'` 已经挡住了表单跨站提交。但我还是加了一层，因为管理后台的接口很危险——一篇误删的文章不会自己回来。

```js
// 每个会话一个 csrf token，随表单提交
app.use((req, res, next) => {
  if (req.session && req.method === 'POST') {
    const sent = req.body._csrf || req.get('x-csrf-token');
    if (sent !== req.session.csrf_token) return res.status(403).send('CSRF token mismatch');
  }
  next();
});
```

> 纵深防御不是偏执。在安全问题上，一层防护失效的概率永远不等于零。

## 什么时候该用 JWT

公平地说，JWT 有它的位置：

| 场景 | 推荐 |
| --- | --- |
| 服务间调用、API 网关鉴权 | JWT |
| 需要跨域、跨服务共享身份 | JWT |
| 单站点登录、有后台管理 | Cookie + 会话表 |
| 移动端 App | Bearer token（本质也是会话） |

判断的关键不是「有没有状态」，而是**谁需要读这个身份**。如果只有你自己的服务端需要，那 Cookie 表最省事。

## 结尾

我删掉的那 300 行 JWT 代码，最后变成了 60 行会话管理。它不那么「现代」，但它能在凌晨三点让我看懂自己在做什么。
