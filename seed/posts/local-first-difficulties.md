「本地优先」（Local-first）是个很好听的词：数据存在用户设备上，离线可用，同步是附带能力。听起来只要把 IndexedDB 用对就行。

但真正做过之后，你会发现难点根本不在存储层。

## 难点一：冲突不是技术问题，是产品问题

两处修改同一段文字，谁赢？最后写入者赢（LWW）会静默丢掉别人的编辑；CRDT 能自动合并，但合并结果可能荒谬到不可用。

我曾经做过一个极简的尝试：把每篇笔记按段落切成块，每块独立打时间戳。合并时逐块比较。

```js
function merge(a, b) {
  const byId = new Map([...a.blocks, ...b.blocks].map((x) => [x.id, x]));
  return [...byId.values()]
    .sort((x, y) => (x.ts - y.ts) || x.id.localeCompare(y.id))
    .map(({ id, text, ts, deleted }) => ({ id, text, ts, deleted }));
}
```

问题立刻出现：如果用户 A 删除了第 3 段，用户 B 在第 3 段后面插入了新内容，B 的插入该保留吗？技术上可以，语义上很怪。

**冲突解决必须有产品定义**，代码只是执行。大多数「本地优先」项目死在这里，而不是死在没有 CRDT。

## 难点二：schema 迁移是不可逆的单程票

本地数据库跑在别人的设备上，你无法「停机维护」。

用户的浏览器里可能躺着三个版本之前的数据结构。你的迁移代码必须能处理：

- v1 → v3（跳版本）
- v3 → v2（用户回滚了前端版本，但数据已经被 v3 改过）
- 迁移中途断电（半个迁移）

```js
const migrations = [
  { to: 2, up: (db) => db.exec('ALTER TABLE notes ADD COLUMN pinned INTEGER DEFAULT 0') },
  { to: 3, up: (db) => db.exec('UPDATE notes SET pinned = 0 WHERE pinned IS NULL') },
];

async function migrate(db) {
  let { version } = await db.get('meta');
  for (const m of migrations) {
    if (m.to <= version) continue;
    await db.transaction(async (tx) => {
      m.up(tx);
      await tx.put('meta', { version: m.to });   // 版本号和变更同一事务
    });
    version = m.to;
  }
}
```

关键点是**版本号写入必须和结构变更在同一个事务里**。分开写，断电就会产生「改了结构但版本没变」的库，下次启动重复执行迁移然后报错。

## 难点三：同步需要一个你不知道存在的东西——服务端时钟

客户端的时间不可信。用户改系统时间、时区错乱、设备休眠后时间跳跃，都会让基于时间戳的合并失效。

所以同步协议里必须有一个服务端分配的单调递增序号（Lamport clock 或 HLC）：

```text
POST /sync
{ "since": 1042, "changes": [...] }

← { "cursor": 1077, "changes": [...] }
```

客户端只需要记住 `cursor`。所有排序、冲突判定都基于服务端序号，而不是 `Date.now()`。

> 一旦你开始依赖客户端时间做正确性判断，你就在依赖一个攻击者完全可控的输入。

## 那到底值不值得做

我的判断标准是：**离线是否真的是核心场景**。

| 场景 | 值得吗 |
| --- | --- |
| 笔记、待办、白板 | 值得，离线是刚需 |
| 后台管理系统 | 不值得，联网是默认前提 |
| 个人博客 | 不值得，读者的网络环境你无法控制但也不需要 |

个人博客这个项目，我最终选择了最朴素的方案：服务端 SQLite，页面直出。因为读者永远在线，而我永远只有一个人写。

本地优先是一种昂贵的正确性。它值得用在该用的地方。
