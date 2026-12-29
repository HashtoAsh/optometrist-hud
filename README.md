# optometrist-hud（验光仪）

一个零依赖的页面浮动调参面板 + 配套 Agent Skill。

改前端界面、调布局、定按钮文案语气或者调游戏手感时，人很难凭空报出准确数值，但把几个方案摆眼前一秒就能看出哪个顺眼。这个工具把“配眼镜验光”的交互搬到浏览器里：直接挂在当前页面右上角，切流派、拨滑块、开关排查项、按 A/B 对比，调顺眼后点一下复制，把改了什么和否决了什么打包发回给 AI 落代码。

详细操作步骤、自定义旋钮和常见问题见 [**使用手册 (`USAGE.md`)**](USAGE.md)。

## 目录结构

```text
.
├─ USAGE.md                             完整使用手册
├─ SKILL.md                             教 Agent 遇到审美/手感类需求时用面板代替文字追问
├─ packs/                               四个领域的参考词典与预设
│  ├─ web-design.json                   网页配色、圆角、留白、字号与分栏比例
│  ├─ layout-ia.json                    页面布局与信息密度
│  ├─ copy-tone.json                    产品文案与报错提示语气
│  └─ game-feel.json                    2D 跳跃与打击感物理参数
├─ sdk/
│  ├─ vibe-hud.js                       底层浮动面板（Shadow DOM 隔离，不碰宿主样式）
│  └─ page-optometrist.js               通用网页视觉插件（自动探 CSS 变量，退出自动还原）
├─ demos/
│  ├─ ui-optometrist-playground.html    网页视觉 / 布局 / 文案三合一离线样例
│  └─ game-feel-playground.html         2D 跳跃与打击感离线样例
└─ tests/
   └─ vibe-hud.test.js                  Node 内置单测
```

## 最快的试玩方式

1. **直接看离线样例**：浏览器双击打开 [`demos/ui-optometrist-playground.html`](demos/ui-optometrist-playground.html) 或 [`demos/game-feel-playground.html`](demos/game-feel-playground.html)。
2. **在真实工具里试**：配套的 [vibe-compiler（言译）](https://github.com/HashtoAsh/vibe-compiler) 已内置了本面板，打开后点顶栏右上角「调视觉」或按 `Alt+Shift+V` 即可现场试效果。
3. **挂到自己的网页里**：把 `sdk/vibe-hud.js` 和 `sdk/page-optometrist.js` 放进你的静态目录，在页面里引入：

```html
<script src="/static/vibe-hud.js"></script>
<script
  src="/static/page-optometrist.js"
  data-vibe-auto
  data-vibe-query="vibe"
  data-vibe-target="MyWebApp"
></script>
```

平时正常打开页面不会弹任何东西，地址栏加上 `?vibe=1` 才会显示面板，点「退出」页面自动还原。完整参数配置和排查说明请看 [USAGE.md](USAGE.md)。

## 跑测试

```powershell
node --check sdk/vibe-hud.js
node --check sdk/page-optometrist.js
node --test tests/vibe-hud.test.js
```

## 相关项目

- [anti-grill-skill](https://github.com/HashtoAsh/anti-grill-skill)：给 Coding Agent 用的反审讯顺聊 Skill 与本地分流钩子
- [vibe-compiler](https://github.com/HashtoAsh/vibe-compiler)：纯本地离线口喷指令整理工作台

## 许可

[MITNC-1.1](LICENSE)（`LicenseRef-MITNC-1.1`）
