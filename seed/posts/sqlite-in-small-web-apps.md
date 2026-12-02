每次有人问「这个小项目用什么数据库」，答案列表里 SQLite 总是排在最后，像是某种妥协。但在单机部署、单写入者、读多写少的场景里，它其实是最强的那个选项。

## 先把 WAL 打开

SQLite 默认的回滚日志模式下，写操作会阻塞所有读操作。开 WAL 之后读写可以并行：

```js
const db = new Database('data/blog.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
```

三行里第二行最容易被忘。SQLite 的外键约束默认**关闭**，而大多数 ORM 不会替你打开它——于是 `ON DELETE CASCADE` 静默失效，你的 `post_tags` 表里留下一堆指向不存在文章的孤儿行。

## 预编译能省掉一半的 CPU

`better-sqlite3` 是同步 API。它不优雅，但它让语句缓存的语义变得清晰：

```js
const stmt = db.prepare('SELECT * FROM posts WHERE slug = ? AND status = ?');
const post = stmt.get(slug, 'published');
```

同步的代价是阻塞事件循环。但如果一条查询是 2ms 的索引查找，异步包装带来的调度开销反而更大。判断标准很简单：**单条查询是否超过 10ms**。超过就该考虑加索引或者分页，而不是换异步驱动。

## 用行值比较做「上一篇 / 下一篇」

大多数教程会让你查两次：先查当前文章的 `published_at`，再 `WHERE published_at > ?`。但同一秒发布的两篇文章会让翻页逻辑错乱。SQLite 3.15 之后支持行值比较：

```sql
SELECT title, slug FROM posts
WHERE status = 'published' AND (published_at, id) > (?, ?)
ORDER BY published_at ASC, id ASC
LIMIT 1;
```

把 `id` 作为次级排序键，就不会有并列。

## 全文搜索：FTS5 还是 LIKE？

我试过 FTS5，最后退回了 `LIKE`：

```sql
SELECT * FROM posts
WHERE status = 'published'
  AND (title LIKE ? OR excerpt LIKE ? OR content LIKE ?)
```

原因很实际——FTS5 对中文几乎不可用。它的默认分词器把整段连续汉字当作一个 token，搜「渲染」匹配不到「渲染管线」。要正确支持中文得接 jieba 之类的分词扩展，而 `better-sqlite3` 不允许加载动态扩展（除非重新编译）。

在文章数不到 500 篇时，`LIKE '%关键词%'` 的全表扫描也就几毫秒。**先用能用的方案，等到真的慢了再优化**。

## 备份就是复制一个文件

这可能是 SQLite 最被低估的优点：

```bash
sqlite3 data/blog.db ".backup backup-$(date +%F).db"
```

没有 dump、没有 restore、没有版本兼容问题。整个站点状态就是 `data/` 目录下的一个 `.db` 文件加一个 `uploads/` 文件夹，打包带走即可。

> 如果你的应用需要多台机器同时写，那么请用 Postgres，别硬撑。SQLite 的优势区间很明确：一台机器、一个进程、几百万行以内。

## 小结

- 单机 + 单写入者 → SQLite 是最优解，不是妥协
- 开 WAL、开外键、设 busy_timeout
- 排序键永远带上 `id` 兜底
- 中文搜索别迷信 FTS5
- 备份 = `cp`
