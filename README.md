<div align="center">

<img src="icon.png" alt="墨译 · InkTrans" width="108" height="108" />

<h1>墨译 · InkTrans</h1>

<p>
  <strong>为 <a href="https://morz.app/">Morz（墨与纸）</a> 打造的极简划词即译与全能文档翻译插件</strong><br />
  <sub>Distraction-free selection translation, 48 engines &amp; dictionaries, multi-engine comparison, and bilingual Markdown/LaTeX translation for Morz.</sub>
</p>

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.0-BA4724?style=flat-square" alt="Version 2.1.0" /></a>
  <a href="https://morz.app/docs/plugin-sdk"><img src="https://img.shields.io/badge/Morz_Native_SDK-v1-2C3E50?style=flat-square" alt="Morz Native SDK v1" /></a>
  <a href="#48-个内置翻译与词典服务"><img src="https://img.shields.io/badge/engines-48_(39_MT_%2B_9_Dict)-2563EB?style=flat-square" alt="48 Engines" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16A34A?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#核心亮点">核心亮点</a> ·
  <a href="#安装方式">安装方式</a> ·
  <a href="#48-个内置翻译与词典服务">48 个内置服务</a> ·
  <a href="#快捷入口与快捷键">快捷键与入口</a> ·
  <a href="#开发构建与测试">开发与测试</a> ·
  <a href="#支持与赞助">支持与赞助</a>
</p>

</div>

---

## 核心亮点

| 维度 | 特性说明 |
|---|---|
| **极简渐进式划词弹窗** | v2.1 全新三段式层层递进重构：默认聚焦译文正文，收起低频引擎栏与可编辑原文抽屉，长译文底部提供柔和溢出渐隐提示；顶栏常驻 **一键直达设置 ⚙️** 与 **`⋯` 更多菜单**（切引擎 / 展开原文 / 逐句对照 / Pin 固定 / 打开独立对比），阅读零打扰。 |
| **阅读模式全兼容** | 弹窗与管理浮卡独立挂载于 `document.body`（`z-index: 65 / 80`），免疫 Morz 阅读模式单键捕获拦截；支持标题栏拖拽、自由缩放尺寸记忆、Pin 固定、双击译文复制、`Ctrl/⌘ + Enter` 重译与流式逐字输出。 |
| **48 个内置引擎与词典** | 涵盖 **39 个翻译引擎**（含已在 Morz 实机验证通过的**有道智云**，以及百度/腾讯/阿里/火山/讯飞/DeepL/微软/OpenAI/Claude/Gemini/本地 Ollama）与 **9 个词典引擎**（6 个带真人发音🔊 + 1 个 LLM 智能词典），支持备用回退链与连通性一键测试。 |
| **Markdown / LaTeX 语法保护** | 译前以容错占位符自动保护围栏代码块、行内代码、`$...$` / `$$...$$` 数学公式、`[[wikilink]]`、链接 URL 与 HTML 标签，译后无损精准还原。 |
| **5 种安全笔记写入模式** | 支持「追加译文」「引用块 (`> `)」「折叠标注 (Callout)」「替换原文」「自定义模板（`{{raw}}`/`{{result}}`/`{{service}}`/`{{splitChar}}`）」，写入前严格校验阅读模式、文档路径与文档版本，杜绝跨文档误写。 |
| **整篇双语翻译** | 支持命令面板、编辑器右键及左侧文件树 `.md` 右键一键触发，输出「双语对照新文件」或「纯译文副本」，自动跳过 YAML Frontmatter 与代码块并显示块级进度。 |
| **侧栏双模面板 + 多引擎对比** | 右侧栏支持「富展示 / 编辑」双模切换、可拖分隔条与搜索历史抽屉；主区域独立视图基于原生 `ViewSpec.toolbar`，支持自由增删引擎列并发对比并一键采纳加入笔记。 |
| **系统钥匙串加密 + 平滑继承** | 所有 API 密钥逐条以 `secret: true` 写入系统钥匙串（Windows 凭据管理器 / macOS Keychain），零明文、零遥测、不云同步；保留 `id: "morz-translate"`，从旧版升级时已保存的密钥与配置无缝继承无需重填。 |

---

## 安装方式

> 运行环境：需要支持 Native SDK v1 的 [Morz（墨与纸）](https://morz.app/) 客户端（基于 Morz `0.3.15` / SDK v1.19 契约验证）。

### 方式一：Morz 内置「从仓库安装」（推荐 ⭐）

1. 打开 **Morz → 设置 → 第三方插件**，开启 **「启用第三方插件」**。
2. 点击 **「从仓库安装」**，直接输入：
   ```text
   ChaoQiezi/morz-inktrans
   ```
3. Morz 会自动拉取最新清单、代码、样式与 **墨译专属图标头像（`icon.svg` / `icon.png`）**；安装完成后在插件列表中启用 **「墨译（InkTrans）」** 即可。

### 方式二：从 GitHub Release 下载安装包

1. 前往本仓库 [Releases](https://github.com/ChaoQiezi/morz-inktrans/releases) 页面，下载最新版本的发布压缩包并解压（内含纯净 5 件套：`manifest.json`、`main.js`、`styles.css`、`icon.svg`、`icon.png`）。
2. 在 Morz 第三方插件页点击 **「从本地文件夹安装」**，选择解压后的文件夹并启用。

### 方式三：本地开发克隆并安装 `dist/`

```bash
git clone https://github.com/ChaoQiezi/morz-inktrans.git
cd morz-inktrans
npm install
npm run build
```

构建完成后，在 Morz 第三方插件页点击 **「从本地文件夹安装」**，选择生成的纯净目录 `dist/` 并启用。

> **网络权限提示**：首次调用公网 POST 接口（如有道智云、大模型 API）或本机自建服务端口时，请在 Morz 弹出的「插件网络访问」授权框中点击允许。

---

## 48 个内置翻译与词典服务

> **徽标说明**：无徽标 = 免密钥开箱可用；`📍` = 需本机或自建后端服务；`🗝️` = 需 API 密钥；`🔊` = 词典支持发音朗读。

### 1. 免密钥句子翻译（11 个）

| 服务 ID | 名称 | 说明 |
|---|---|---|
| `bing` | 必应（默认） | 免密批量接口，支持自动检测与换行保留（本机实测可用） |
| `cnki` | CNKI 学术翻译 | 支持广告正则清洗与长文本 ≤800 字自动分块（AES 协议） |
| `deeplx` | DeepLX | DeepL Web JSON-RPC 协议，端点可自定义（官方端点易限流，建议配自建） |
| `google` | Google | `translate.google.com`，支持反代 Base URL（直连受网络环境限制） |
| `googleapi` | Google(API) | `translate.googleapis.com`，支持反代 Base URL |
| `haici` | 海词 | 海词免费接口（偏词/短语场景） |
| `huoshanweb` | 火山网页翻译 | 免密接口，内置 5xx 自动重试 2 次；不支持繁体输出（本机实测可用） |
| `iciba` | 金山词霸 | `ifanyi.iciba.com` 句子翻译（AES/MD5 协议，仅桌面端免 CORS） |
| `mymemory` | MyMemory | 免费 5k 字/天（填邮箱提至 50k），单次 ≤500 字，需显式源语言（本机实测可用） |
| `tencenttransmart` | 腾讯 TranSmart | 腾讯交互翻译免费接口（连通性受线路影响） |
| `youdao` | 有道 | 有道智云免费演示接口 `aidemo.youdao.com` |

### 2. 外置 / 自建句子翻译 📍（5 个）

| 服务 ID | 名称 | 默认地址 / 密钥（可选） | 说明 |
|---|---|---|---|
| `deeplcustom` | DeepLX(API)📍 | 需自行填端点（如 `http://localhost:1188/translate`），可选 Token | 对接自建 DeepLX HTTP API |
| `libretranslate` | LibreTranslate📍 | `http://localhost:5000`，可选 API Key | 开源自建翻译引擎 |
| `mtranserver` | MTranServer📍 | `http://localhost:8989/translate`，可选 Token | 支持 v3+ 语言码切换 |
| `nllb` | NLLB📍 | `nllb-api` (`:7860`) / `nllb-serve` (`:6060`) | Meta NLLB 本地双模式 |
| `pot` | Pot📍 | `http://127.0.0.1:60828`（端口可配） | 推送至本地 Pot 桌面软件 |

### 3. 需密钥云端与大模型服务 🗝️（20 个）

> **接入与验证说明**：
> - ✅ **有道智云（`youdaozhiyun`）** 已在真实 Morz 桌面客户端完成真实密钥端到端划词翻译、系统钥匙串存储与重启继承实机验证。
> - ℹ️ 其余 19 个需密钥云端/大模型服务及 3 个自定义 LLM 槽位均严格依照各厂商官方文档与签名/协议规范实现（含纯 WebCrypto / 纯 JS MD5 签名、SSE 流式解析与 CORS 自动降级），暂未逐一使用真实付费账号做端到端实测；首次配置后建议使用设置页或密钥管理器中的 **「连通性测试」** 核验。

| 服务 ID | 名称 | 密钥格式 | 专属参数 / 协议亮点 |
|---|---|---|---|
| `youdaozhiyun` | **有道智云🗝️** ✅ | `appKey#appSecret[#vocabId]` | SHA-256 v3 签名，支持领域选择与术语表（**已在 Morz 实机验证通过**） |
| `youdaozhiyunllm` | 有道子曰🗝️ | `appKey#appSecret` | 子曰大模型翻译，支持 SSE 流式与自定义指令（≤1200 字） |
| `baidu` | 百度翻译🗝️ | `appid#key[#action]` | 纯 JS MD5 签名，支持自定义术语库开关 |
| `baidufield` | 百度垂直领域🗝️ | `appid#key#domain` | 支持学术/生物医药/电子科技/金融等垂直领域 |
| `tencent` | 腾讯云翻译🗝️ | `secretId#secretKey[#region][#projectId]` | TC3-HMAC-SHA256 v3 签名，支持地域、项目、术语库与例句库 |
| `aliyun` | 阿里云翻译🗝️ | `accessKeyId#accessKeySecret[#endpoint]` | HMAC-SHA1 RPC 签名，支持通用版与专业版场景 |
| `qwenmt` | 通义千问 Qwen-MT🗝️ | `sk-...` | DashScope 兼容模式，支持模型选择与领域提示词 |
| `huoshan` | 火山翻译 (API)🗝️ | `accessKeyId#accessKeySecret` | HMAC-SHA256 派生签名，支持批量翻译 |
| `xftrans` | 讯飞翻译🗝️ | `AppID#ApiSecret#ApiKey` | HMAC-SHA256 签名，支持自研 (`itrans`) 与小牛 (`ntrans`) 双引擎 |
| `caiyun` | 彩云小译🗝️ | `token` | 支持批量数组翻译 |
| `niutranspro` | 小牛翻译🗝️ | `apikey` 或 `appId#apikey` | 支持术语词典 `dictNo`、翻译记忆 `memoryNo` 与自定义端点 |
| `deeplfree` | DeepL (免费订阅)🗝️ | `authKey:fx[#glossary_id]` | 批量翻译、正式度 (Formality) 与术语表 |
| `deeplpro` | DeepL (Pro 订阅)🗝️ | `authKey[#glossary_id]` | 自动识别 `dp` 后缀端点，支持自定义端点、正式度与术语表 |
| `microsoft` | 微软翻译🗝️ | `subscriptionKey[#region]` | Azure Cognitive Services 批量接口，支持区域配置 |
| `openl` | OpenL🗝️ | `service1,service2#apikey` | OpenL 聚合翻译接口 |
| `wordstalk` | WordsTalk 学术翻译🗝️ | `Personal API Key` | 学术润色与翻译服务 |
| `chatgpt` | ChatGPT🗝️ | `sk-...` | OpenAI Chat / Responses 协议，支持预设/自定义 Prompt、思考档位与流式 |
| `azuregpt` | AzureGPT🗝️ | `Azure OpenAI API Key` | 支持 Azure 端点、部署名称与 `api-version` 配置 |
| `claude` | Claude🗝️ | `sk-ant-...` | Anthropic Messages 协议，支持扩展思考与 Claude 4.7+/Mythos 自动省略温度 |
| `gemini` | Gemini🗝️ | `AIza...` | Gemini 原生接口，支持思考预算/档位与 SSE 流式（过滤 `thought` 块） |

### 4. 自定义 LLM 槽位 🗝️（3 个）

| 服务 ID | 名称 | 密钥格式 | 说明 |
|---|---|---|---|
| `customgpt1` | 自定义GPT1🗝️ | 可选 API Key（本地 Ollama 可留空） | 支持自定义显示名、OpenAI Chat/Responses、Ollama `/api/chat`、Anthropic Messages、流式输出、自定义 JSON 参数与请求头；预声明 DeepSeek、OpenRouter、Groq、Moonshot、智谱、SiliconFlow、火山方舟、xAI、Mistral 等 20+ 常用网关白名单 |
| `customgpt2` | 自定义GPT2🗝️ | 同上 | 第二组独立自定义 LLM 槽位 |
| `customgpt3` | 自定义GPT3🗝️ | 同上 | 第三组独立自定义 LLM 槽位（推荐用于本地 Ollama） |

### 5. 词典服务（9 个）

| 服务 ID | 名称 | 发音 | 说明 |
|---|---|---|---|
| `youdaodict` | 有道词典 (en↔zh) | 🔊 | 桌面端默认词典：音标、词性、释义、词形变化、同义词、短语、双语例句与英/美发音（无 CORS 头，仅桌面端可用） |
| `freedictionaryapi` | FreeDictionaryAPI (en→en) | 🔊 | Web 端默认词典：带 CORS，提供英英释义、音标、同义词与发音 |
| `bingdict` | 必应词典 (en→zh) | 🔊 | 音标、释义、词形变化、双语例句与 MP3 发音 |
| `cambridgedict` | 剑桥词典 (en→多语) | 🔊 | 支持英英及 30+ 双语词典与英/美发音 |
| `collinsdict` | 科林斯词典 (en→zh) | 🔊 | 英汉双解、词性释义、例句与发音 |
| `haicidict` | 海词词典 (en→zh) | 🔊 | 音标、基本释义、词形变化、例句与发音 |
| `webliodict` | Weblio 词典 (en↔ja) | — | 英日双语释义、音标与例句 |
| `gramotadict` | Gramota.ru (ru) | — | 俄语重音标注与词典释义 |
| `llmdict` | LLM 智能词典 | — | 复用已配置的任意 LLM 引擎输出结构化多语词典卡片（支持附带当前笔记上下文） |

---

## 快捷入口与快捷键

| 入口 | 功能说明 |
|---|---|
| 编辑器 / 阅读模式划词 | 自动或手动弹出极简三段式卡片；支持按住 `Ctrl/⌘` 跨段拼接、顶栏一键设置 ⚙️、`⋯` 更多菜单、双击译文复制、`Ctrl/⌘ + Enter` 重译 |
| 底部状态栏（如 `有道智云 · 简体中文`） | 左键打开右侧翻译面板；右键弹出 QuickPick 快速切换翻译引擎 |
| 命令面板（搜「墨译」或「翻译」） | 提供完整命令集：翻译选中内容、逐句翻译、打开翻译侧栏、打开独立多引擎窗口、加入笔记、朗读、切换拼接模式、交换语言、切换翻译服务、切换目标语言、搜索翻译历史、翻译快捷操作、翻译当前文档、批量管理密钥、清空缓存 |
| 编辑器右键 → 插件 | 划词时显示「翻译选中内容 / 逐句翻译 / 加入笔记」；常规右键显示「打开翻译面板 / 翻译当前文档」 |
| 文件树 `.md` 右键 → 插件 | 翻译此文档（双语对照）/ 翻译此文档（译文副本），生成独立文件不破坏原稿 |
| 设置 → 插件 → 墨译 | 内联分组配置：通用、服务与密钥（随所选服务动态显隐字段）、界面与布局、高级（含快捷键、缓存维护与赞助支持） |

### 快捷键配置

为避免与系统或其它插件冲突，墨译默认不强行占用全局快捷键。你可以在 **Morz → 设置 → 插件 → 墨译 → 高级** 中按习惯绑定以下快捷键（触发前会自动通过 `ctx.ui.matchesShortcut` 避让宿主与其它插件已注册按键）：

- **翻译选中内容**（如 `Alt+T`）
- **打开/聚焦翻译侧栏**（如 `Alt+Shift+T`）
- **打开多引擎对比窗口**

---

## 开发、构建与测试

源码采用模块化 ES2022 ESM 组织在 `src/` 下（`core/`、`services/`、`ui/`、`editor/`、`assets/`），由 `esbuild` 打包为单文件 CJS 产物输出至纯净 `dist/` 目录（`manifest.json` + `main.js` + `styles.css` + `icon.svg` + `icon.png`），并自动同步 `main.js` 与 `styles.css` 至仓库根目录以兼容 Morz「从仓库安装」。

```bash
# 安装开发依赖（esbuild、jsdom；零运行时依赖）
npm install

# 打包纯净 dist/ 并同步根目录产物，同时执行 Morz 审核红线检查
npm run build

# 仅执行打包产物静态合规检查（体积 < 5 MB、零 eval / new Function / Node 内置 require、图标校验）
npm run check

# 运行离线单元测试（node --test）
npm test

# 运行 jsdom 宿主契约与 UI 交互模拟测试
npm run test:host

# 一次性执行构建、单元测试与宿主契约测试
npm run test:all
```

---

## 支持与赞助

墨译（InkTrans）是一款完全免费、纯本地运行的 MIT 开源插件。如果它在日常阅读、论文精读或双语写作中帮你省下了一点时间，欢迎点一颗 **Star ⭐**，或者请作者喝杯咖啡支持持续维护：

<div align="center">

<table>
  <tr>
    <td align="center">
      <img src="assets/wechat-reward.png" alt="微信赞赏" width="180" /><br />
      <sub><strong>微信赞赏</strong></sub>
    </td>
    <td align="center">
      <img src="assets/alipay-qr.png" alt="支付宝赞赏" width="180" /><br />
      <sub><strong>支付宝</strong></sub>
    </td>
  </tr>
</table>

<p>
  <a href="https://ko-fi.com/chaoqiezi">
    <img src="https://img.shields.io/badge/Support_on-Ko--fi-FF5E5B?style=flat-square&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
  </a>
</p>

<p><sub>赞助完全自愿，每一份鼓励与每一个 Issue / PR / Star 都同样珍贵，感谢支持！</sub></p>

</div>

---

## 已知边界与致谢声明

### 已知边界

1. **PDF / 附件预览无法直接划词**：Morz 桌面端与 Web 端的 PDF / 附件预览均基于原生 `<iframe>`，宿主暂无跨文档选区 API；插件已内置附件视图守卫，PDF 文本可复制后粘贴至右侧翻译面板或独立多引擎对比窗口翻译。
2. **部分需密钥服务待真实付费账号验证**：**有道智云**已在 Morz 桌面端完成真实密钥实机验证；其余 19 个需密钥云端/大模型服务及 3 个自定义 LLM 槽位按官方文档实现并通过离线单测，实际使用前建议通过插件内置「连通性测试」核验。部分免密网页接口（如 Google、DeepLX、腾讯 TranSmart）受用户本地网络环境影响。
3. **Web 端 CORS 限制**：无 CORS 响应头的服务（如有道词典、金山词霸、CNKI 等）以及未开启 CORS 的自定义端点在 Morz Web 端不可用，桌面端经由宿主 Rust 代理可正常访问；LLM 流式请求在遇 CORS 拦截时会自动无感回退至非流式请求。

### 开源许可与致谢

- 本项目以 [MIT License](LICENSE) 开源，Copyright © 2026 [ChaoQiezi](https://github.com/ChaoQiezi)。
- 交互形态与多引擎服务体系致敬 [zotero-pdf-translate](https://github.com/windingwind/zotero-pdf-translate)（AGPL-3.0）；**墨译（InkTrans）为从零编写的完全独立实现，未复制其任何 AGPL 代码**。
- 感谢 [Morz（墨与纸）](https://morz.app/) 提供的 Native SDK v1 开放插件生态。
