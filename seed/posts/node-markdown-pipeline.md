做博客这件事，我拖了三年。真正动手的那天，我发现最难的不是写文章，而是决定用什么渲染 Markdown。

市面上的选择多得荒谬：`marked`、`markdown-it`、`remark` 全家桶、`pulldown-cmark`、Pandoc……每一个都能把 `# 标题` 变成 `<h1>`。但我要的不止是「变成 HTML」，我需要：

- 代码块带语言标签和复制按钮
- 标题自动生成锚点，并且能抽出一份目录
- 所有外链自动加 `rel="noopener"`
- 允许我在渲染前后插入自己的 token 处理

这些需求，本质上是在要求一条**可介入的管线**。

## 三段式：读取、变换、输出

任何 Markdown 渲染器的内部都长这样：

```text
源文本 ──分词──▶ tokens ──规则──▶ tokens' ──渲染──▶ HTML
```

区别只在于它愿不愿意把中间那层 tokens 暴露给你。`markdown-it` 愿意，所以它成了我的选择：

```js
const md = new MarkdownIt({ html: false, linkify: true, typographer: true });

// 在 core 阶段插一条自己的规则：收集标题、生成锚点
md.core.ruler.push('toc_collector', (state) => {
  const { tokens } = state;
  state.env.toc = [];

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'heading_open') continue;
    const text = tokens[i + 1].content;
    const id = slugify(text);
    tokens[i].attrSet('id', id);
    state.env.toc.push({ level: +tokens[i].tag[1], id, text });
  }
});
```

注意 `state.env`：它在 `md.render(src, env)` 时被原样透传，是规则和调用方之间唯一的共享通道。我第一次写的时候把 toc 塞进模块级变量，结果两个请求并发时目录互相污染——这种 bug 在本地单线程测试里永远复现不了。

## 代码块为什么要自己接管

默认的 `highlight` 回调只返回高亮后的 `<code>` 内层。想要外壳（语言标签、复制按钮、macOS 风格圆点），就得把整个 `<pre>` 一起返回：

```js
highlight(str, lang) {
  const label = lang && hljs.getLanguage(lang) ? lang : 'text';
  const body = hljs.highlight(str, { language: label, ignoreIllegals: true }).value;

  return `<div class="code-block" data-lang="${label}">
    <div class="code-head">
      <span class="code-lang">${label}</span>
      <button class="code-copy" data-copy>复制</button>
    </div>
    <pre class="hljs"><code>${body}</code></pre>
  </div>`;
}
```

有个坑：`markdown-it` 会给返回值套一层 `<pre><code>`。当你自己返回 `<div>` 时，它检测到首字符不是 `<pre` 就跳过包裹，但**缩进换行会原样进入 HTML**，在某些编辑器里会看到莫名的空白行。所以我最终把模板压成了一行拼接。

## 一张对照表

| 方案 | 体积 | 可介入程度 | 适合场景 |
| --- | --- | --- | --- |
| marked | 40KB | 中 | 快速把 md 转 html |
| markdown-it | 90KB | 高 | 需要自定义 token |
| remark | 250KB+ | 极高 | 复杂的 md AST 变换 |
| 手写 | 5KB | 完全 | 只支持你自己写的语法 |

> 如果你只写三种语法（标题、段落、代码块），手写 200 行完全够用。但一旦开始要求表格、脚注、任务列表，你就需要 CommonMark 的一致性保证。

## 最后

我最终留下的是一份 60 行的 `markdown.js`，加上 40 行 CSS。它不快，但每当我看到一篇排版诡异的文章，我知道问题出在第几行。

自己写渲染管线的意义，不是省下一个依赖，而是让「排版」重新变成一件可以调试的事情。
