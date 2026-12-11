<div align="center">

<img src="icon.png" alt="墨译 InkTrans" width="92" height="92" />

<h1>墨译 · InkTrans</h1>

<p><strong>专为 Morz（墨与纸）打造的划词翻译、专业词典与多引擎对照插件</strong></p>

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.2.0-C85A32?style=flat-square" alt="version 2.2.0" /></a>
  <img src="https://img.shields.io/badge/engines-39_翻译_+_9_词典-2D3748?style=flat-square" alt="48 engines" />
  <img src="https://img.shields.io/badge/Morz-桌面端_%26_Web-334155?style=flat-square" alt="Morz Desktop & Web" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4B5563?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#为什么选择墨译">核心亮点</a> ·
  <a href="#典型工作流">使用场景</a> ·
  <a href="#快速安装与配置">快速安装</a> ·
  <a href="#内置引擎与词典">48 款引擎</a> ·
  <a href="#隐私与安全">隐私与安全</a> ·
  <a href="#支持与赞助">支持项目</a>
</p>

<br />

<img src="assets/preview-popup.png" alt="墨译划词翻译弹窗与词典卡片预览" width="100%" />

<sub>左：编辑与阅读模式划词即译，滚轮查阅上下文不打断阅读 · 右：选中单词自动切换有声词典卡片</sub>

</div>

<br />

## 为什么选择墨译

在 Morz 里读英文论文、整理外文技术文档或撰写双语笔记时，翻译工具应该**随手即得、不遮挡视线、不破坏 Markdown 格式**。墨译围绕知识库阅读与写作的高频动线打磨，把 48 款翻译与词典引擎收纳进克制顺手的界面里。

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>划词即译，克制但不减功能</h3>
      <p>编辑与阅读模式选中即出译文；滚轮上下翻看上下文时弹窗稳在原地，不会意外消失。引擎切换与原文编辑默认收在顶栏折叠胶囊里，底栏保留高频纯图标动作与一键设置齿轮，界面清爽不抢正文焦点。</p>
    </td>
    <td width="50%" valign="top">
      <h3>专为学术论文与 Markdown 打磨</h3>
      <p>从 PDF 复制段落时，自动合并句中多余硬换行并修复英文断词连字符（如 <code>vege-\ntation</code> → <code>vegetation</code>）；翻译前无损保护代码块、行内代码、<code>$...$</code> / <code>$$...$$</code> 数学公式与 <code>[[双链]]</code>，译完原样归位。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>48 款引擎随选，支持自动互译与容错</h3>
      <p>内置 11 款开箱即用的免密引擎、5 款本地自建接口、23 款国内外云 API 与大模型以及 9 款专业词典。支持设置主引擎失败自动切备用链，也支持「第二目标语言」——默认译中文时选中中文可自动翻成英文，中英互译无需手动切换。</p>
    </td>
    <td width="50%" valign="top">
      <h3>多引擎同屏对照，结果沉淀进笔记</h3>
      <p>推敲关键表述时，可打开独立多引擎对比页并行调用多个引擎与大模型，直观看译法差异与响应耗时。满意的译文支持按追加、引用、Callout 等 5 种格式写回文档，翻译历史还可一键导出为库内 Markdown 笔记。</p>
    </td>
  </tr>
</table>

<br />

<div align="center">
  <img src="assets/preview-standalone.png" alt="墨译多引擎同屏对比预览" width="100%" />
  <sub>独立多引擎对比标签页：同一学术句子并行对比多个云翻译与大模型，原生保留 <code>$NDVI$</code> 等 LaTeX 公式</sub>
</div>

<br />

## 典型工作流

| 使用场景 | 操作方式 | 你会得到 |
| :--- | :--- | :--- |
| **沉浸阅读划词** | 在编辑或阅读模式选中句子；滚轮看上下文不关闭弹窗 | 极简浮窗呈现译文，双击译文即复制，点击 `⋯` 随时切换引擎或固定浮窗 |
| **学术术语精查** | 双击或划选单个英文 / 日文 / 俄文词 | 自动切换专业词典卡片，显示音标、英美真人发音、词形变化与双语例句 |
| **跨段拼接翻译** | 按住 `Ctrl` / `⌘` 连续划选多段，或开启拼接模式 | 多处分散文本自动合并成整段一起翻译，保留语境连贯性 |
| **PDF 粘贴去断行** | 直接粘贴或划选来自 PDF 的折行段落 | 自动修复句中硬换行与英文连字符断词，同时完好保留空行分段、列表与公式块 |
| **精读多引擎对照** | 从弹窗 `⋯` 或命令面板打开「独立多引擎对比页」 | 并排对比有道智云、必应、DeepL、DeepSeek 等多个引擎，择优一键写入笔记 |
| **整篇外文双语归档** | 在当前笔记或文件树右键 `.md` → 整篇翻译 | 生成逐段双语对照副本或纯译文副本，原文件保持完整不被覆盖 |
| **查词记录复盘** | 打开右侧翻译栏的历史抽屉 → 点击「导出笔记」 | 将全部或筛选后的翻译记录一键生成带日期的 Markdown 复盘笔记 |

<br />

## 快速安装与配置

### 安装插件

1. **推荐（通过 GitHub 仓库安装）**
   打开 Morz →「设置 → 第三方插件 → 从仓库安装」，填入仓库地址：
   ```text
   ChaoQiezi/morz-inktrans
   ```
   安装后启用即可，默认已配置免密翻译引擎，无需填写密钥即可立刻划词使用。（社区插件市场同步索引后，也可直接在市场内搜索「墨译」一键安装与更新。）

2. **离线包安装**
   前往 [Releases](https://github.com/ChaoQiezi/morz-inktrans/releases) 下载最新版本压缩包并解压，在 Morz「第三方插件」页面选择「从本地文件夹安装」。

> **首次联网提示**：调用需要 POST 请求的外部云服务或本地自建端口（如 Ollama、`localhost`）时，Morz 会弹出一次原生网络授权确认框，点击允许即可。

### 30 秒接入常用付费 API / 大模型

在弹窗、侧栏或对比页点击底栏齿轮图标（⚙️）即可直达墨译设置页。选择任意引擎后，对应的密钥输入框与「测试连通性」按钮会自动出现在正下方：

| 常用服务 | 密钥填写格式 | 适用场景 |
| :--- | :--- | :--- |
| **有道智云** | `appKey#appSecret` 或 `appKey#appSecret#vocabId` | 国内直连稳定，支持学术等领域与自定义术语库 |
| **百度翻译 / 垂直领域** | `appid#key` 或 `appid#key#domain` | 支持学术、医药、电子、金融等专业领域 |
| **腾讯云 / 阿里云** | `secretId#secretKey` / `accessKeyId#accessKeySecret` | 国内大厂云原生接口，响应快、额度充裕 |
| **DeepL (Free / Pro)** | `authKey:fx`（Free）或 `authKey`（Pro） | 欧洲语种与英文学术长句润色自然 |
| **DeepSeek / 硅基流动 / OpenRouter / Ollama** | 在「自定义 GPT 1 / 2 / 3」选对应预设填入 `sk-...`（本地 Ollama 密钥可留空） | 支持流式输出、自定义学术 Prompt 与上下文感知翻译 |

<br />

## 内置引擎与词典

插件内通过轻量徽标区分接入方式：无徽标为**免密即用**，`📍` 为**本地 / 自建服务**，`🗝️` 为**自有 API 密钥**，`🔊` 为**支持发音词典**。

| 类别 | 数量 | 代表服务 | 特点 |
| :--- | :---: | :--- | :--- |
| **免密翻译引擎** | 11 | 必应（默认）、火山网页、有道、CNKI 学术、Google、DeepLX、腾讯 TranSmart | 安装即用，零配置门槛，支持多引擎自动容错回退 |
| **国内云与国际 API** | 16 | 有道智云、有道子曰、百度（通用/垂直）、腾讯、阿里、Qwen-MT、火山、讯飞、彩云、小牛、DeepL、微软 Azure | 官方签名协议直连，支持术语表、领域模型与高并发稳定翻译 |
| **大模型与自定义槽位** | 7 | ChatGPT、AzureGPT、Claude、Gemini、自定义 GPT 1 / 2 / 3 | 兼容 OpenAI / Responses / Anthropic / Ollama 四协议，支持流式输出与思考参数 |
| **本地自建服务** | 5 | DeepLX (API)、LibreTranslate、MTranServer、NLLB、Pot | 数据完全留在局域网或本机，适合离线与高隐私需求 |
| **专业词典服务** | 9 | 有道词典、必应词典、剑桥词典、科林斯、海词、FreeDictionaryAPI、Weblio、Gramota、LLM 智能词典 | 单词自动切换词典模式，提供音标、词形、双语例句与朗读 |

<details>
<summary><strong>展开查看全部 48 款引擎与词典完整清单（含密钥格式）</strong></summary>

#### 1. 免密引擎（11 款）

| 服务 | 说明 |
| :--- | :--- |
| 必应（默认） | 免密批量翻译，保留段落换行 |
| 火山网页翻译 | 字节跳动免密网页接口，响应迅速 |
| 有道 | 有道免费接口 |
| CNKI 学术翻译 | 偏学术论文语境，长段自动切分 |
| Google | `translate.google.com`，支持自定义反代端点 |
| Google(API) | `translate.googleapis.com`，支持自定义反代端点 |
| DeepLX | DeepL Web 接口，端点可自定义 |
| 金山词霸 | 句子翻译接口（桌面端可用） |
| 海词 | 适合短语与短句 |
| MyMemory | 免费每日 5,000 字，填写邮箱后可提升至 50,000 字 |
| 腾讯 TranSmart | 腾讯交互翻译免费接口 |

#### 2. 国内云与国际 API（16 款）

| 服务 | 密钥格式 | 特性 |
| :--- | :--- | :--- |
| 有道智云 🗝️ | `appKey#appSecret[#vocabId]` | 支持领域选择与用户词表 |
| 有道子曰 🗝️ | `appKey#appSecret` | 大模型翻译，支持流式与自定义指令 |
| 百度翻译 🗝️ | `appid#key[#action]` | 支持术语库开关 |
| 百度垂直领域 🗝️ | `appid#key#domain` | 支持学术、医药、电子、金融等领域 |
| 腾讯云翻译 🗝️ | `secretId#secretKey[#region][#projectId]` | 支持地域、项目与术语库 |
| 阿里云翻译 🗝️ | `accessKeyId#accessKeySecret[#endpoint]` | 支持通用版与专业版 |
| 通义千问 Qwen-MT 🗝️ | `sk-...` | DashScope 接口，支持领域提示词 |
| 火山翻译 (API) 🗝️ | `accessKeyId#accessKeySecret` | 火山引擎官方批量接口 |
| 讯飞翻译 🗝️ | `AppID#ApiSecret#ApiKey` | 支持自研与小牛双引擎切换 |
| 彩云小译 🗝️ | `token` | 支持批量翻译 |
| 小牛翻译 🗝️ | `apikey` 或 `appId#apikey` | 支持术语词典、翻译记忆与自定义端点 |
| DeepL (Free) 🗝️ | `authKey:fx[#glossary_id]` | 支持正式度与术语表 |
| DeepL (Pro) 🗝️ | `authKey[#glossary_id]` | 支持自定义端点、正式度与术语表 |
| 微软翻译 🗝️ | `subscriptionKey[#region]` | Azure Cognitive Services 批量接口 |
| OpenL 🗝️ | `service1,service2#apikey` | OpenL 聚合翻译 |
| WordsTalk 🗝️ | `Personal API Key` | 侧重学术润色与专业翻译 |

#### 3. 大模型与本地自建（12 款）

| 服务 | 密钥 / 端点格式 | 特性 |
| :--- | :--- | :--- |
| ChatGPT 🗝️ | `sk-...` | 支持 Chat / Responses 接口、自定义 Prompt 与流式输出 |
| AzureGPT 🗝️ | `Azure OpenAI API Key` | 支持自定义端点、部署名与 `api-version` |
| Claude 🗝️ | `sk-ant-...` | 支持扩展思考与自定义 Prompt |
| Gemini 🗝️ | `AIza...` | 原生接口，支持流式输出与思考预算 |
| 自定义 GPT 1 / 2 / 3 🗝️ | 可选 API Key（Ollama 可留空） | 3 个独立槽位可改名，兼容 OpenAI / Anthropic / Ollama，内置 DeepSeek、OpenRouter、SiliconFlow、Moonshot、智谱、火山方舟预设 |
| DeepLX (API) 📍 | 自填端点（如 `http://localhost:1188/translate`），可选 Token | 对接自建 DeepLX |
| LibreTranslate 📍 | 默认 `http://localhost:5000`，可选 API Key | 开源自建翻译服务 |
| MTranServer 📍 | 默认 `http://localhost:8989/translate`，可选 Token | 支持 v3+ 语言码 |
| NLLB 📍 | `nllb-api` (`:7860`) / `nllb-serve` (`:6060`) | Meta NLLB 本地部署 |
| Pot 📍 | 默认 `http://127.0.0.1:60828` | 联动推送到本地 Pot 桌面端 |

#### 4. 专业词典（9 款）

| 词典 | 语种 | 发音 | 内容 |
| :--- | :--- | :---: | :--- |
| 有道词典 | 英 ↔ 中 | 🔊 | 音标、释义、词形变化、短语、双语例句与英美发音 |
| FreeDictionaryAPI | 英 → 英 | 🔊 | 英英释义、音标、同义词与发音 |
| 必应词典 | 英 → 中 | 🔊 | 音标、释义、词形变化与例句 |
| 剑桥词典 | 英 → 多语 | 🔊 | 英英及 30+ 双语词典与英美发音 |
| 科林斯词典 | 英 → 中 | 🔊 | 英汉双解与例句 |
| 海词词典 | 英 → 中 | 🔊 | 音标、基本释义与例句 |
| Weblio 词典 | 英 ↔ 日 | — | 英日双语释义与例句 |
| Gramota.ru | 俄语 | — | 俄语重音标注与释义 |
| LLM 智能词典 | 多语 | — | 复用已配置大模型生成结构化词典卡片，可附带当前句上下文 |

</details>

<br />

## 隐私与安全

墨译是为个人知识库与科研工作流设计的插件，在设计之初就把数据边界放在第一位：

- **API 密钥仅存本机系统钥匙串**：全部密钥均交由 Morz 宿主安全钥匙串保存（Windows 凭据管理器 / macOS Keychain），本地不落明文配置，也不会随普通设置同步外泄；导出配置 JSON 时自动剔除全部密钥。
- **请求直连所选服务商，无中间服务器**：你划选的文本与待译段落仅直接发送到你当前启用的翻译接口，插件不包含任何埋点统计、遥测上报或第三方中转。
- **纯净代码，透明可审**：零远程动态脚本加载、不读取无关系统文件，全部源码以 MIT 协议公开，也支持搭配 Ollama、LibreTranslate、MTranServer 等本地引擎实现完全离线翻译。

<br />

## 常用快捷入口

| 动作 | 入口 |
| :--- | :--- |
| 打开翻译侧栏 | 点击底部状态栏，或通过命令面板运行「打开翻译面板」 |
| 快速切换引擎 | 右键底部状态栏，或点击划词弹窗顶部「引擎 · 语种」胶囊 |
| 一键直达插件设置 | 点击弹窗、侧栏或对比页中的齿轮图标（⚙️） |
| 自定义全局快捷键 | 默认不抢占原生按键；可在「设置 → 墨译 → 高级」中自由绑定划词、侧栏与对比页快捷键 |
| 批量管理全部密钥 / 导入导出配置 | 在设置页点击「管理全部 API 密钥」或使用 JSON 导入导出，迁移设备一步到位 |

<br />

## 本地开发与构建

```bash
npm install
npm run build      # 构建 dist/ 并执行安全与清单校验
npm run test:all   # 运行全量单元测试与宿主环境模拟测试
```

<br />

## 支持与赞助

墨译完全免费开源，所有 48 款引擎、多引擎对照与整篇双语翻译均无任何功能限制或弹窗打扰。如果它帮你省下了读外文文献、写双语笔记的时间，欢迎点一颗 **Star**，或按心意请作者喝杯咖啡：

<div align="center">

<table>
  <tr>
    <td align="center">
      <img src="assets/wechat-reward.png" alt="微信赞赏" width="164" /><br />
      <sub>微信赞赏</sub>
    </td>
    <td align="center">
      <img src="assets/alipay-qr.png" alt="支付宝" width="164" /><br />
      <sub>支付宝</sub>
    </td>
  </tr>
</table>

<p>也支持通过 <a href="https://ko-fi.com/chaoqiezi">Ko-fi</a> 赞助 · 插件内侧栏与设置页同样提供离线赞赏卡片</p>

</div>

---

<sub>致谢：感谢 <a href="https://morz.app">Morz（墨与纸）</a> 提供优雅克制的知识库平台；交互与多引擎思路亦受到 <a href="https://github.com/windingwind/zotero-pdf-translate">zotero-pdf-translate</a> 的启发。本项目基于 <a href="LICENSE">MIT License</a> 开源。</sub>
