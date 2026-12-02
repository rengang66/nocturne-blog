# NOCTURNE — 深色科技风个人技术博客

一个「开箱即用」的个人博客系统：服务端渲染、SQLite 本地存储、后台可写文章、Markdown 渲染、标签分类、登录认证。无前端构建步骤，`npm start` 即可运行。

![tech](https://img.shields.io/badge/Node.js-18%2B-35e0d6) ![db](https://img.shields.io/badge/SQLite-WAL-7c5cff)

## 功能

| 模块 | 说明 |
| --- | --- |
| 文章列表 | 首页「置顶精读 + 最新文章」双区，分页 |
| 文章详情 | Markdown 渲染、代码高亮 + 一键复制、自动目录、阅读进度条、上下篇、相关阅读 |
| 标签分类 | 标签云、标签页、按热度排序的标签索引 |
| 归档 | 按年份分组的全部文章 |
| 关于页面 | 后台用 Markdown 编辑，支持代码块与表格 |
| 搜索 | 标题 / 摘要 / 正文全文匹配 |
| RSS | `/feed.xml` 输出 RSS 2.0 |
| 登录认证 | 单管理员账号，scrypt 哈希 + 服务端会话 + HttpOnly Cookie + CSRF 校验 + 登录限流 |
| 后台 | 文章增删改、草稿/发布、置顶、标签、封面、图片上传、实时预览、Ctrl+S 保存 |
| 站点设置 | 站点标题/描述/作者信息/关于页面均可在后台修改 |
| 存储 | 文章与设置存 `data/blog.db`（SQLite），图片与附件存 `data/uploads/` |

## 快速开始

```bash
npm install
npm start          # 默认 http://localhost:3000
```

首次启动会自动写入示例文章、封面图与管理员账号。

### 默认账号

```
用户名：admin
密码：  nocturne2026
```

> 登录后请到 **后台 → 账号 → 修改密码** 立即更换。也可用环境变量覆盖初始值：
> `ADMIN_USERNAME=xxx ADMIN_PASSWORD=yyy npm start`

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口（同时绑定 `0.0.0.0`） |
| `NODE_ENV` | — | 设为 `production` 时静态资源启用长缓存 |
| `DATA_DIR` | `./data` | 数据库与上传目录位置 |
| `ADMIN_USERNAME` | `admin` | 首次启动创建的管理员账号 |
| `ADMIN_PASSWORD` | `nocturne2026` | 首次启动创建的管理员密码 |

## 目录结构

```
server.js              应用入口：中间件、视图变量、路由挂载、错误处理
lib/db.js              SQLite 连接、建表、全部数据访问函数、密码与会话
lib/markdown.js        markdown-it 配置、代码高亮外壳、标题锚点与目录提取
routes/public.js       首页 / 文章 / 归档 / 标签 / 搜索 / 关于 / RSS
routes/admin.js        登录、文章 CRUD、上传、预览、账号、站点设置
views/                 EJS 模板（partials 公共片段，admin 后台页面）
public/css/style.css   全站样式（手写，含设计令牌与 hljs 主题）
public/js/main.js      前台交互：复制、阅读进度、目录高亮、移动端导航
public/js/editor.js    后台编辑器：工具栏、图片上传、实时预览、快捷键
seed/posts/*.md        示例文章正文（首次启动写入数据库）
data/blog.db           数据库（首次启动自动创建）
data/uploads/          上传的图片与附件
scripts/seed.js        幂等种子脚本（npm run seed）
scripts/smoke.js       端到端冒烟测试（node scripts/smoke.js）
```

## 数据与备份

整个站点状态只有两处：

```bash
data/blog.db      # 文章、标签、设置、账号、会话
data/uploads/     # 图片与附件
```

备份就是复制这两个路径：

```bash
sqlite3 data/blog.db ".backup backup-$(date +%F).db"   # 或用 cp（先停服务）
cp -r data/uploads uploads-backup
```

## 安全说明

- 密码使用 `scrypt`（Node 内置 crypto）加盐哈希，非明文、非 MD5
- 会话 token 为 32 字节随机数，存服务端 `sessions` 表，Cookie 带 `HttpOnly` + `SameSite=Lax`
- 所有写操作校验 CSRF token；登录失败 6 次锁定 10 分钟
- Markdown 渲染关闭原始 HTML（`html: false`），避免文章内容注入脚本
- 上传仅允许图片 MIME，单文件上限 8MB，文件名随机化

## 许可

MIT
