# Changelog

All notable changes to **墨译 · InkTrans** (`morz-translate`) are documented in this file.

This project follows incremental `2.x.y` semantic versioning (`2.x.0` for new features and UI upgrades, `2.x.y` for bug fixes; major version bumps require explicit owner approval). Plugin ID remains `"morz-translate"` across releases so OS keychain credentials migrate seamlessly.

---

## [2.2.1] - 2026-12-12

### Added
- **译文 LaTeX 公式与 Markdown 富渲染**：弹窗、侧栏与多引擎对比页统一升级为安全富渲染——行内 `$...$` 与块级 `$$...$$` 公式即时排版为清晰的分式、根号、上下标与希腊符号（并支持在 Morz 宿主中无缝增强为原生 MathJax SVG）；链接自动隐藏冗长 URL 仅展示清晰文字，双链与段落中嵌入的图片渲染为紧凑芯片，不再堆砌乱码源码，同时保持复制与写入笔记输出纯净标准 Markdown。
- **Markdown 选区语义守卫**：自动划词精准拦截点击图片（含 Morz 实时预览图片选中态 `.morz-image-selected`）、媒体嵌入、纯数学公式、代码块、纯 URL/路径与分隔符，杜绝点击图片误弹翻译窗。

### Improved
- **弹窗视口四边严格防溢出定位**：自动感知视口边界与底部状态栏高度，贴底选区自动翻转至上方、贴右自动右对齐；流式输出、结果加载或展开抽屉时实时复校并收紧最大高度，彻底消除底部或边缘被屏幕裁切的问题。
- **弹窗分档黄金行宽自适应**：按文本视觉长度与内容形态动态分档——短词/短句保持 304–360px 精致紧凑，长段落、逐句对照与块级公式平滑展宽至最高 680px 并控制长宽比，避免长段被拉成细长条、也避免短句显得空旷。

### Fixed
- 修复 `protectMarkdown` 对 `![|center|240](...)` 等 Morz 图片语法未整块原子保护以及裸 URL 可能被翻译引擎插入空格的问题。

---

## [2.2.0] - 2026-12-11

### Added
- **智能合并 PDF 句中硬换行**：复制英文论文段落时自动合并句中多余换行并修复断词连字符（如 `vege-\ntation` → `vegetation`），同时保留空行分段、标题、列表、引用、表格、代码块与数学公式块。
- **第二目标语言（同语自动互译）**：源语言为自动检测且原文与默认目标语言相同时（如默认译中文却选中了中文段落），自动改译为第二目标语言（默认英语），中英互译无需手动切换。
- **翻译历史一键导出 Markdown 笔记**：在侧栏翻译历史抽屉中一键将当前或筛选后的查词与句译记录导出为库内 Markdown 笔记（重名自动递增，不覆盖已有笔记）。

### Fixed
- 为全部网页词典及远程音频代理请求补齐现代 Edge `User-Agent`，避免 Morz 桌面端因空 UA 被部分词典或音频站点拒绝。

---

## [2.1.1] - 2026-12-11

### Fixed
- 修复多引擎对比页面顶栏按钮在窄宽下挤压折行的问题。
- 修复在设置页中打开赞助浮卡时被设置弹窗遮挡，以及切换收款方式 Tab 时错位的问题。
- 修复划词后滚轮浏览页面上下文时，翻译弹窗被误关的问题。
- 修复桌面端使用必应翻译时出现 HTTP 400 报错的问题。

### Changed
- 重构赞助页面布局与视觉样式，暗色主题下二维码也能清晰扫码。
- 重写 README 文档，并优化插件市场中的中文名称与简介展示。

---

## [2.1.0] - 2026-12-11

### Added
- **全新品牌与专属图标头像**：正式更名为 **墨译（InkTrans）**，新增宣纸「文」+ 朱砂印「A」专属图标（`icon.svg` / `icon.png`），同步打包进 `dist/` 并兼容 Morz「从仓库安装」与社区市场图标展示。
- **划词弹窗渐进式快捷菜单**：顶栏新增**一键直达插件设置 ⚙️** 与 **`⋯` 更多菜单**（统一收纳低频的引擎切换、原文抽屉、逐句对照、固定窗口、独立多引擎对比等操作）。
- **溢出渐隐视觉提示**：长译文内容区底部自动呈现柔和渐隐遮罩提示可滚动，随滚动至底部自动消隐。
- **纯本地赞助卡片**：新增微信赞赏、支付宝与 Ko-fi 赞助支持卡片，内置本地二维码资源，无任何外链追踪。
- **开源仓库与版本规范完备化**：补全 `LICENSE`（MIT）、`CHANGELOG.md`、`manifest.json` 仓库元数据（`ChaoQiezi/morz-inktrans`）及开源宣传版 `README.md`。

### Changed
- **划词弹窗极简三段式层层递进重构**：默认聚焦译文正文，收起低频引擎栏与原文编辑抽屉，保持阅读零打扰；高频操作（朗读、复制、加入笔记、一键设置）触手可及。
- **保持插件 ID 平滑继承**：刻意保留 `"id": "morz-translate"`，保障老用户在 Morz 配置及 Windows 凭据管理器 / macOS Keychain 中已存储的有道智云等 API 密钥无缝沿用，升级无需重填。
- **构建产物与审核校验升级**：`scripts/build.mjs` 自动将 `icon.svg`、`icon.png` 复制至 `dist/`，校验 `manifest.icon` 指向文件存在，并将纯净度白名单更新为 5 件套（`main.js`、`manifest.json`、`styles.css`、`icon.svg`、`icon.png`）。

### Verified
- **有道智云实机验证**：在真实 Morz 桌面端使用真实密钥完成有道智云（`youdaozhiyun`）端到端划词翻译、系统钥匙串持久化存储与重启继承验证。

---

## [2.0.0] - 2026-12-10

### Added
- **48 个内置翻译与词典服务**：扩展至 39 个句子翻译引擎（11 免密 + 5 自建📍 + 20 需密钥云端/大模型🗝️ + 3 自定义 LLM 槽位🗝️）+ 9 个词典引擎（含 6 个真人发音🔊与 1 个 LLM 智能词典），支持备用服务回退链、单服务停用与连通性测试。
- **模块化 ES2022 架构与 esbuild 打包链路**：重构为 `src/core/`、`src/services/`、`src/ui/`、`src/editor/` 模块化源码，输出纯净 CJS 产物 `dist/main.js` 与 `dist/styles.css`，集成 `npm run check` 静态红线审计（< 5 MB、零 `eval` / `new Function` / Node 内置 `require`）。
- **Markdown / LaTeX 语法保护**：译前以容错占位符保护代码块、行内代码、数学公式、Wikilink、链接 URL 与 HTML 标签，译后精确还原。
- **整篇文档翻译与文件树右键菜单**：支持输出「双语对照新文件」「纯译文副本」或「替换选区」，自动跳过 YAML Frontmatter 与围栏代码块并显示块级进度。
- **5 种安全笔记写入模式**：支持追加译文、引用块、折叠标注（Callout）、替换原文与自定义模板，写入前校验阅读模式、文档路径与文档版本。
- **QuickPick 快捷面板 & 密钥 JSON 批量管理**：集成 `ctx.ui.quickPick` 快捷切引擎/切语言/搜历史，提供密钥 JSON 批量校验/导入导出与自定义 GPT 槽位重命名浮卡。
- **离线单元测试与宿主契约模拟测试**：内置 60 项单元测试（`npm test`）与 146 项 jsdom 宿主契约/UI 模拟测试（`npm run test:host`），直接验证真实构建产物 `dist/main.js`。

### Changed
- **深度适配 Morz Native SDK v1.19**：划词弹窗与浮卡挂载于 `document.body`（`z-index: 65 / 80`）彻底免疫阅读模式单键键盘拦截；采用 `ctx.settings.defineSchema` 动态 `showIf` 与逐条 `secret: true` 系统钥匙串存储；插件内可配快捷键并通过 `ctx.ui.matchesShortcut` 自动避让冲突。
- **侧栏双模面板与多引擎独立视图增强**：侧栏支持译文富展示/编辑双模、可拖分隔条与历史抽屉；主区域独立对比视图接入原生 `ViewSpec.toolbar` 与列配置持久化。

---

## [1.0.0] - 2026-12-10

### Added
- 首个 Morz Native SDK (`sdk: 1`) 翻译插件可用版本。
- 实现核心划词弹窗、右侧栏翻译面板、主区域多引擎并排对比视图、词典查词与发音、逐句翻译、拼接模式、译文加入笔记、状态栏、编辑器右键菜单、命令面板与四组内联设置。
- 完整独立实现，交互形态参照 `zotero-pdf-translate`（未复制其 AGPL-3.0 代码）。
