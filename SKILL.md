---
name: optometrist-vibe-hud
description: Universal Optometrist-style calibration skill for web visual design, page layout & information architecture, product copy & tone, and game feel prototypes. Forbids abstract text interrogation for subjective/aesthetic/feel decisions; instead attaches a temporary interactive Vibe HUD / PageOptometrist (archetype presets + A/B compare + live knobs + diagnostic switches) so the user can see/feel, pick in 5 seconds, and export a high-entropy refactor spec back to the Agent.
---

# Universal Optometrist Protocol（通用内心意图验光仪协议 v3）

Use this skill whenever the user gives **subjective, aesthetic, structural, tonal, or "feel" feedback** during web development, product UI/UX, copywriting, or interactive prototyping—such as:
- **网页视觉与流派**："这个页面太土 / 有 AI 味 / 像廉价模板 / 不够高级 / 太花哨 / 看着太压抑"
- **布局与信息架构**："太挤了喘不过气 / 太散抓不到重点 / 首屏浪费 / 信息过载"
- **产品文案与语气**："文案太官腔 / 像营销号太浮夸 / 太冰冷像报错 / 太啰嗦"
- **游戏手感与交互动效**："跳跃不够脆 / 有点飘 / 像踩冰 / 打击感不够爽 / 节奏太拖"

**Prime Directive**: **NEVER interrogate the user in text about numbers, hex codes, spacing ratios, or jargon they cannot visualize.** Humans are terrible at specifying `density: 0.95x`, `borderAlpha: 15%`, or `gravity: 2400`, and brilliant at judging live presets & A/B toggles in 3 seconds.

---

## Workflow: 4-Step Universal Optometrist Loop

### Step 1 — Pick the Domain Pack & Translate Feel-Words (`packs/*.json`)
Consult the unified v3.0.0 domain packs in `packs/` instead of dumping 20 knobs at once:
1. **`packs/web-design.json`**（主打 · 任意网页视觉与流派）：6 套 WCAG AA (>= 4.5:1) 流派预设 + 6 旋钮（`density`/`radius`/`fontSize`/`borderAlpha`/`shadowStrength`/`splitRatio`）+ 4 反向排查开关（`hideDecor`/`softBorders`/`flatSharp`/`singleColumn`）。
2. **`packs/layout-ia.json`**（页面布局与信息架构）：4 套结构流派 + 4 旋钮（`maxWidth`/`sidebarRatio`/`sectionGap`/`cardColumns`）+ 4 开关（`stickySide`/`collapseSecondary`/`singleFlow`/`compactHeader`）。
3. **`packs/copy-tone.json`**（产品文案与交互语气）：4 套带真实微文案样本的语气包 + 3 旋钮（`brevity`/`directness`/`warmth`）+ 3 开关（`noExclamation`/`noJargon`/`actionFirst`）。
4. **`packs/game-feel.json`**（游戏手感与打击感）：4 套手感气质包 + 6 旋钮 + 4 开关（含土狼跳与预输入缓冲）。

### Step 2 — Attach Live Optometrist Instead of Text Q&A
- **For any live Web App / Landing Page / Dashboard**: attach `sdk/vibe-hud.js` + `sdk/page-optometrist.js` (gated by `?vibe=1` via `onlyWhenQuery` or `data-vibe-auto`). `PageOptometrist` automatically detects/maps CSS variables, injects CSP-safe `adoptedStyleSheets`, reshapes the real page live, and restores everything cleanly on `destroy()`.
- **For Layout / Copy / Game Feel / Custom Prototype**: mount `VibeHUD.mount(...)` with:
  1. **Archetype Presets** (`<= 6` for web visual packs, `<= 4` for single-dimension packs) so the user judges holistic direction first.
  2. **High-Impact Sliders**（单维度 3–5 个，复合视觉/手感沙盒最多 6 个）。
  3. **Diagnostic Switches（反向排查开关）**（`<= 4` 个）— turn your top hypotheses for *"总觉得哪里怪怪的"* into ON/OFF toggles so the user tests by elimination.
  4. **A/B 瞬时对比 + 一键重置** — guide the user to freeze a candidate with **「定格 A」**, tweak B, and flip **「A/B 切换」**（“这个清楚，还是刚才那个清楚？”）.

### Step 3 — Hand Off in 1 Sentence
Do not write a wall of explanation. Simply tell the user:
> "我先按 `[推荐预设]` 跑起来了，访问 `?vibe=1`（或点右上角验光仪）可以直接切换流派、用 **定格 A / A/B 切换** 盲测、关掉你不喜欢的元素；顺眼后点 **锁定并复制给 Agent** 把改版指令单贴回给我。"

### Step 4 — Lock, Apply & Strip Cleanly
Once the user pastes back the locked Spec (especially `PageOptometrist`'s refactor spec containing diff, vetoed elements, `theme`/`layout`/`toggles`/`varMap` JSON):
1. Hardcode the chosen `theme` / `layout` / `values` / `toggles` cleanly into the project's real CSS variables, layout rules, copy tables, or config constants, honoring every vetoed element.
2. Keep production UI zero-pollution: remove temporary mounts, or gate optional live calibration strictly behind `?vibe=1` (CSP-safe external script + `adoptedStyleSheets`, zero inline `<script>`).
3. Record locked preferences in `VIBE.md` (if present) so later turns never regress them.

---

## `onlyWhenQuery` & CSP-Safe Production Gating

接入正式项目或共享分支时，**严禁默认无条件弹出 HUD，也严禁放宽 CSP**：
- 使用 `onlyWhenQuery: true`（匹配 `?vibe` / `?vibe=1` / `?vibe=true`，排除 `0` / `false`）或按需懒加载入口脚本（如 `vibe-boot.js`）。
- `vibe-hud.js` v2.1 与 `page-optometrist.js` 均优先通过 `new CSSStyleSheet()` + `adoptedStyleSheets` 注入样式，兼容严格 `script-src 'self'; style-src 'self'` CSP 策略，且严格零 `innerHTML` / `outerHTML` / `insertAdjacentHTML`。
- 退出时 `destroy()` 必须彻底移除宿主节点、作用域样式表、状态属性，并把 `document.documentElement.style` 上的内联变量原样还原。

---

## 非 Web 验光退路表（Non-Web Fallbacks）

当目标项目不是 Web 前端时，沿用同一“预设包 + 少量旋钮 + A/B 对比 + 导出精确参数”协议：

| 场景 / 栈 | 轻量验光载体 | 预设与 A/B 做法 | 锁死回写方式 |
| :--- | :--- | :--- | :--- |
| **设计稿 / 移动端原型** | Storybook / Figma Variants / Flutter Dev overlay | 3–6 套 Token 主题包 + 密度/圆角/字号开关 + A/B 瞬时切换 | 导出 Token JSON 覆写 ThemeData / StyleSheet |
| **Python / 数据可视化** | Jupyter `ipywidgets` / Gradio / Matplotlib `Slider` | 3–4 套配色与密度风格包 + 一键切换「当前图 vs 定格 A」 | 输出可复制 Python `dict` / JSON 配置块 |
| **CLI / TUI** | 终端交互预览循环（ANSI / Rich / Bubble Tea） | 数字键 `1–4` 切排版/主题预设，`a` 键在 A/B 快照间切换 | 按 `Enter` 打印最终 `JSON` / `TOML` 配置 |
| **Unity / Godot** | ScriptableObject / Resource + 运行时 IMGUI 调试条 | 2–4 个手感预设 + 热键切 A/B 槽位 + 实时物理滑块 | 一键复制 JSON 或直接覆写 `.tres` / `.asset` |

---

## 何时不该上 HUD（4 条红线）

遇到以下 4 类情况，**禁止强行套用验光 HUD**，直接干脆交付即可：
1. **纯后端 / 算法 / 数据逻辑任务**：如 SQL 迁移、接口鉴权、并发队列、解析器等无感官主观维度的工作。
2. **已有明确硬性指标**：用户或设计稿已给出精确 Figma Token、合规色值、明确物理公式或性能 SLA，不需要再“试感觉”。
3. **一次性微小改动**：改一个错别字、修一个显而易见的布局错位或小 Bug，搭 HUD 的成本远大于直接改完。
4. **用户明确拒绝面板**：用户已明说“别给我调参面板，按行业默认直接定稿”时，直接给出高水准默认实现。

---

## Rules of Restraint（克制上限）

- **旋钮上限**：单维度验光 **3–5 个**旋钮；复合视觉/手感沙盒 **最多 6 个**旋钮。
- **预设上限**：通用视觉流派 **最多 6 套**（全部满足 WCAG AA >= 4.5:1），单维度验光 **`<= 4` 套**。
- **反向排查开关上限**：**`<= 4` 个**高区分度 ON/OFF 开关。
- **零侵入原则**：Shadow DOM 隔离 + 阻断按键/指针冒泡 + CSP-Safe `adoptedStyleSheets` + `destroy()` 无痕还原。
