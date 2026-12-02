我给这个博客定了一个硬指标：**首屏传输不超过 100KB**。

不是 gzip 后的，是压缩后实际过网的字节数。结果是 61KB。下面是省下每一 KB 的地方。

## 先量一遍

打开 DevTools 的 Network，清空缓存刷新，看最底下那行 transferred。我最初的版本是 480KB，来源很清楚：

| 资源 | 大小 | 处理 |
| --- | --- | --- |
| Google Fonts（3 个字重） | 180KB | 删掉，改用系统字体栈 |
| highlight.js 全量 | 120KB | 只打包用到的 9 种语言 |
| 图标库 | 45KB | 换成内联 SVG |
| 框架运行时 | 90KB | 改成服务端渲染 |

四项加起来正好是全部问题的来源。

## 字体：系统栈其实很好

中文字体文件动辄几 MB，Web Font 对中文站点几乎是不现实的（除非用子集化）。我用了这样一套：

```css
--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
             "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
--font-mono: "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
```

等宽字体系统里通常已经有 Consolas 或 Menlo，视觉上足够。省下的 180KB 换来的差异，肉眼几乎看不出。

## 图标：内联 SVG，别引库

一个 RSS 图标 24×24：

```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
  <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/>
  <circle cx="5" cy="19" r="1.6" fill="currentColor" stroke="none"/>
</svg>
```

`currentColor` 让它自动跟随文字颜色，hover 变色不需要额外 CSS。整个站点的图标加起来不到 3KB。

## 服务端渲染省掉的不只是 KB

用 Express + EJS 直出 HTML，客户端的 JS 只剩 4KB：目录高亮、复制按钮、阅读进度条。没有 hydration，没有运行时，首屏不需要等 JS 执行。

代价是每次点击都走一次完整请求。但对一个博客来说，这反而是优点——浏览器的前进后退、分享链接、爬虫抓取，全都天然正确。

```js
// 首屏内容在 HTML 里，不靠客户端请求
res.render('post', { post, html, toc });
```

## 图片：延迟加载 + 明确尺寸

```html
<img src="/uploads/cover.webp" width="1200" height="630"
     loading="lazy" decoding="async" alt="封面">
```

`width` / `height` 必须写。没有它们，图片加载完成时页面会跳动（CLS），这个指标对阅读体验的伤害比加载慢更大。

## 缓存头

静态资源带内容指纹，可以设长缓存：

```js
app.use('/assets', express.static('public', {
  maxAge: '30d',
  immutable: true,
  etag: true,
}));
```

而 HTML 必须 `no-cache`，否则你改了文章读者看不到。

## 最终成绩

```text
HTML       14.2 KB
CSS         9.8 KB
JS          4.1 KB
字体            0 KB（系统栈）
图标          3.0 KB（内联）
封面图      30.0 KB（WebP, 延迟加载）
──────────────────────
合计        61.1 KB
```

首屏可交互时间从 1.8s 降到 0.6s（4G 模拟）。

> 性能优化最有效的动作永远是「不加载」，而不是「加载得更快」。

## 一条经验

每次想引入一个依赖之前，先问：**它值 30KB 吗？**

大多数时候答案是不值。而这个问题问过一百次之后，你的站点会变得非常快。
