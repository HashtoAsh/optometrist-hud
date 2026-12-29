# 项目 B 使用手册

项目 B 的想法很简单：平时让 AI 改页面样式、调布局、写按钮文案或者调游戏手感时，嘴上很难说清“再高级一点”“总觉得怪怪的”具体指什么。与其在聊天框里被 AI 反复追问，不如直接在页面右上角挂一个小面板，边点预设、边拉滑块、边看真实效果，调顺眼了把参数一键复制回去让 AI 写死。

下面按从简单到进阶的顺序讲怎么用。

---

## 一、先看一眼它长什么样（不用配任何环境）

直接用浏览器打开目录里的两个离线页面就行：

- `demos/ui-optometrist-playground.html`：顶部有三个标签，分别试网页配色与留白、页面布局分栏、按钮与报错提示的文案语气。
- `demos/game-feel-playground.html`：一个小方块跳跃和砍靶子的沙盒，用来试重力、下落倍率、顿帧和震屏的区别。

如果想在真实工具界面里看效果，可以打开配套的 [vibe-compiler（言译）](https://github.com/HashtoAsh/vibe-compiler)，点顶栏右上角的「调视觉」，或者按 `Alt+Shift+V`，面板就会直接浮在言译的真实界面上。

---

## 二、面板上的按钮都是干嘛的

打开面板后，基本就四块东西：

1. **气质包（预设按钮）**：先别急着拉滑块，把这几个大方向轮流点一遍，挑一个最接近感觉的当底子。
2. **微调旋钮**：挑好底子后，再微调圆角、留白、字号、主栏比例这些数值。
3. **反向排查开关**：当你觉得页面“说不上来哪怪”时，挨个开关这几项（比如隐藏多余副标、弱化边框、改成单栏），往往关掉某一个瞬间就顺眼了。
4. **定格 A / A/B 切换 / 重置**：
   - 调出一版还不错的效果时，点「定格 A」把它存成对照组。
   - 继续放开手脚往别的方向乱调，随时点「A/B 切换」在刚才那版和现在这版之间来回闪切，像配眼镜验光一样对比。
   - 调乱了点「重置」回到刚打开时的样子。

最后点底部的 **「锁定并复制给 Agent」**，剪贴板里会拿到一段包含改了什么、关掉了什么、以及完整参数 JSON 的文本，直接粘回 Cursor / Claude Code / Antigravity 对话框，AI 照着改就行。

---

## 三、怎么挂到你自己正在开发的网页里

### 做法 1：最省事的 1 行接入（推荐）

把 `sdk/vibe-hud.js` 和 `sdk/page-optometrist.js` 放到你项目的静态资源目录里，在 HTML 底部加上：

```html
<script src="/static/vibe-hud.js"></script>
<script
  src="/static/page-optometrist.js"
  data-vibe-auto
  data-vibe-query="vibe"
  data-vibe-target="我的项目名"
></script>
```

加上 `data-vibe-query="vibe"` 以后，平时正常访问页面什么都不会出现；只有当你在地址栏手动加上 `?vibe=1`（比如 `http://localhost:3000/?vibe=1`）时，右上角才会弹出调参面板。点面板里的「退出」会把注入的样式全部撤掉，页面恢复原样。

### 做法 2：配合自己项目的 CSS 变量（效果最准）

如果你的网页原本就用了 CSS 变量（像 `--bg`、`--accent` 这些），可以手写一段挂载代码，把面板里的旋钮精确映射到你自己的变量和容器类名上：

```js
const opt = PageOptometrist.mount({
  title: '页面视觉调参',
  target: 'my-dashboard',
  onlyWhenQuery: 'vibe',
  initialPreset: 'studio-dark',
  varMap: {
    bg: '--bg',
    surface: '--card-bg',
    text: '--text-main',
    muted: '--text-sub',
    accent: '--brand-color',
    accentText: '--brand-fg',
    radius: '--radius',
  },
  selectors: {
    container: '.main-container',
    panels: '.card',
    splitGrid: '.two-col-layout',
    stickySide: '.right-panel',
    decor: '.subtitle, .badge-hint',
    codeText: 'pre, code',
  },
  onClose() {
    // 面板关闭时的回调，不写也可以
  },
});
```

就算完全不传 `varMap` 和 `selectors`，`PageOptometrist` 也会自己扫一遍同源样式表里的 `:root` 变量并走通用样式覆盖，大多数页面直接挂上去就能动。

### 做法 3：自定义非视觉类的调参面板（直接用 `VibeHUD`）

如果你想调的不是配色，而是动画时长、图表密度、游戏物理或者文案风格，可以直接用底层的 `VibeHUD.mount()` 自己定义旋钮：

```js
VibeHUD.mount({
  title: '动效调参',
  target: 'ModalTransition',
  presets: [
    { id: 'snappy', label: '干脆利落', values: { duration: 140, scale: 0.98 } },
    { id: 'soft', label: '柔和慢入', values: { duration: 280, scale: 0.94 } },
  ],
  knobs: [
    { key: 'duration', label: '过渡时长', min: 80, max: 500, step: 20, value: 140, unit: 'ms' },
    { key: 'scale', label: '入场缩放', min: 0.85, max: 1.0, step: 0.01, value: 0.98 },
  ],
  toggles: [
    { key: 'backdropBlur', label: '背景毛玻璃', value: true },
  ],
  onChange(state) {
    document.documentElement.style.setProperty('--modal-ms', state.values.duration + 'ms');
  },
});
```

---

## 四、给 AI 装上 `SKILL.md` 怎么配合用

把 `SKILL.md` 复制到你 Agent 的 skills 目录里（或者在写前端/做原型时让 AI 先读一遍这个文件）。

装完之后，你再跟 AI 说“这个列表页总觉得太土了”“这个弹窗动效太肉”，AI 就不会甩你十个选择题，而是自己先把 `vibe-hud.js` 或 `page-optometrist.js` 临时挂进当前页面，让你在浏览器里花几秒钟点选，然后把复制出来的参数粘回去让它改正式代码并拆掉面板。

---

## 五、常见问题

**1. 会不会把我页面原本的 CSS 样式搞乱？**
面板本身渲染在 Shadow DOM 里，不会和你的页面样式互相污染；点「退出」时会还原挂载前记录的内联变量并移走注入的样式表。

**2. 我的本地服务开了严格的 CSP（`style-src 'self'`），能用吗？**
可以。样式优先通过 `adoptedStyleSheets` 挂载，不依赖内联 `<style>`，也不会要求放宽 CSP。如果通过 `<script>` 引入，记得别写内联 `<script>`，用上面的 `data-vibe-auto` 属性或者外链 JS 文件即可。

**3. 想加自己喜欢的配色流派或领域词典，改哪里？**
- 词典参考文件在 `packs/` 目录（`web-design.json`、`layout-ia.json`、`copy-tone.json`、`game-feel.json`）。
- 如果改了网页视觉预设，记得同步改 `sdk/page-optometrist.js` 里的 `DEFAULT_SPEC`，然后跑一遍 `node --test tests/vibe-hud.test.js`，测试会自动帮你核对两边是否一致以及配色对比度有没有掉下 4.5:1。
