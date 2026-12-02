深色界面不难做，难的是让它**有质感**——不是一片死黑，而是有层次的、像有光从某处渗进来的那种暗。

这套博客的视觉，我调了两周。下面是我用到的全部技巧。

## 底色不要用纯黑

`#000` 会把所有阴影吃掉。我用的是一组带蓝调的黑：

```css
:root {
  --bg:        #080a0f;  /* 页面底 */
  --bg-elev:   #0e1219;  /* 卡片 */
  --border:    #1e2633;  /* 描边 */
  --text:      #e7eef7;  /* 正文 */
  --text-2:    #9aa8ba;  /* 次要 */
  --accent:    #35e0d6;  /* 青 */
  --accent-2:  #7c5cff;  /* 紫 */
}
```

规律是：**背景亮度每升一级，色相往蓝偏一点点**。这样叠加起来不会脏。

## 光晕：一个 radial-gradient 就够

页面顶部的那层「极光」，其实就是三个径向渐变：

```css
body::before {
  content: '';
  position: fixed;
  inset: -20% -10% auto -10%;
  height: 70vh;
  background:
    radial-gradient(45% 55% at 18% 0%, rgba(53, 224, 214, .16), transparent 70%),
    radial-gradient(40% 50% at 78% 8%, rgba(124, 92, 255, .14), transparent 70%);
  filter: blur(20px);
  pointer-events: none;
}
```

关键在于 `filter: blur(20px)` 和 `opacity` 的克制。渐变本身边缘太「干净」，模糊之后才有雾气感。

## 噪点：让大面积纯色不再单调

深色背景最容易暴露的问题是大面积色块显得廉价。加一层噪点纹理立刻解决：

```css
.grain {
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: .035;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
```

`feTurbulence` 是浏览器原生的噪声生成器，不需要任何图片资源。`opacity` 别超过 0.05，否则会像屏幕脏了。

## 网格：给空间一个坐标系

技术博客需要一点「工程感」。一层极淡的网格线就能做到：

```css
.grid-overlay {
  background-image:
    linear-gradient(to right, rgba(255,255,255,.028) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255,255,255,.028) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(70% 60% at 50% 0%, #000 30%, transparent 100%);
}
```

最后那句 `mask-image` 是点睛之笔：网格向下淡出，不会铺满整个页面。

## 描边与内发光

深色卡片直接加 `box-shadow` 会看起来像浮在空中的塑料片。正确的做法是**一层内阴影充当顶部高光**：

```css
.card {
  background: linear-gradient(180deg, #12161f, #0d1117);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .04);
  transition: border-color .25s, transform .25s, box-shadow .25s;
}

.card:hover {
  border-color: rgba(53, 224, 214, .38);
  transform: translateY(-3px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, .06),
    0 18px 40px -20px rgba(53, 224, 214, .35);
}
```

`inset 0 1px 0` 模拟的是「光从上方来」。这一行几乎能让任何暗色组件瞬间变高级。

## 字体：等宽字体是氛围的一半

技术博客里，`JetBrains Mono` / `SF Mono` / `Consolas` 的出场频率应该和正文一样高。标签、日期、阅读时长、代码，全部用等宽——它天然带着「终端」的气质。

```css
--font-mono: "JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
```

再配上 `letter-spacing: .08em` 的小号大写标签，就是那股味道。

## 一份检查清单

- 背景不用纯黑，用带蓝调的近黑
- 一大片渐变必须加 blur
- 全局噪点 opacity 控制在 3%~5%
- 卡片必须有 `inset 0 1px 0` 高光
- 每级亮度提升都往蓝色偏一点点
- 正文行高 1.8 起步，中文 1.9 更舒服

> 深色界面的本质是「用更少的光制造更多的层次」。亮色界面靠阴影区分层级，深色界面只能靠**微小的亮度差**。

调这套视觉的时候，我反复用同一句话检验自己：把这个元素放到纯黑上看，它还有边界吗？
