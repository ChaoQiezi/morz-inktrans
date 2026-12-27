<div align="center">

<img src="icon.png" alt="墨译 InkTrans" width="92" height="92" />

<h1>墨译 · InkTrans</h1>

<p><strong>专为 Morz（墨与纸）打造的划词翻译、专业词典与多引擎对照插件</strong></p>

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.4.0-C85A32?style=flat-square" alt="version 2.4.0" /></a>
  <img src="https://img.shields.io/badge/engines-39_翻译_+_9_词典-2D3748?style=flat-square" alt="48 engines" />
  <img src="https://img.shields.io/badge/Morz-桌面端_%26_Web-334155?style=flat-square" alt="Morz Desktop & Web" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MITNC--1.0-B91C1C?style=flat-square" alt="MIT + NO CLAUDE License (MITNC-1.0)" /></a>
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
      <h3>划词即译，三种触发模式零打扰</h3>
      <p>支持「划词即译」「选区旁轻巧悬浮图标（光标悬停/点击展开）」「修饰键配合触发（按住或单敲 Alt/Ctrl/Shift，不干扰 Ctrl+C）」三种模式；编辑、阅读、Markdown 表格、PDF 与 TXT 均可划词。滚轮看上下文时弹窗稳在原地，弹窗内按住 <code>Ctrl + 滚轮</code> 可随时缩放译文字号。</p>
    </td>
    <td width="50%" valign="top">
      <h3>专为学术论文、PDF 与 Markdown 打磨</h3>
      <p>适配 Morz 内置 PDF 阅读器与 TXT 文件，自动处理 PDF 双栏错行、连字拆分（<code>ﬁ</code>/<code>ﬂ</code>/<code>coe ffi cient</code>）、软连字符、孤立页码、学术缩写（<code>et al.</code>/<code>Fig.</code>）与英文断词（<code>vege-\ntation</code> → <code>vegetation</code>）；译前无损保护公式与代码，译文实时渲染 LaTeX 与 Markdown。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>层层递进查词 + 48 款引擎开箱即用</h3>
      <p>单词查词默认以紧凑卡片呈现音标发音与核心释义，点击底部胶囊按需逐层展开词形、同义词、短语与例句。内置 11 款开箱即用的免密引擎（无需 API Key 即可翻句子与查词）、23 款云 API 与大模型（均内置官网申请页一键跳转）、5 款本地自建接口与 9 款专业词典。</p>
    </td>
    <td width="50%" valign="top">
      <h3>统一设置中心 + 长效省额度缓存</h3>
      <p>全量配置统一收纳于分标签设置中心，支持「应用（不关窗）」「保存」与未保存改动关闭提醒，内置各引擎 API 控制台一键直达与连通性测试；16 桶分片长效缓存（默认 2,000 条、最高 20,000 条、90 天滑动续期）优先保护付费 API 与高频词条，支持批量局部命中与 JSON 导入导出。</p>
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
| **沉浸阅读 / 防打扰划词** | 在正文、表格、PDF 或 TXT 中划词；或在设置中切为「悬浮图标」/「修饰键触发」；弹窗内 `Ctrl + 滚轮` 调字号 | 按习惯即译或悬停轻图标/敲修饰键才展窗，滚轮查阅上下文不关闭弹窗，随时缩放字号自动记忆 |
| **长效缓存省额度复用** | 反复阅读外文文献、逐句对照或二次翻修整篇文档；设置中心「缓存与高级」查看节省统计与 JSON 备份 | 90 天滑动续期（可设永久），付费引擎与高频词汇优先保留，已译段落/句子零延迟零消耗直接命中 |
| **层层递进学术查词** | 双击或划选单个英文 / 日文 / 俄文词 | 默认仅展示词头、音标发音与核心释义，点底部胶囊按需逐层展开词形、同义词、短语与例句 |
| **PDF / TXT 深度清洗翻译** | 直接在 Morz PDF 预览或 TXT 文件中划选段落 | 自动修复双栏交错、连字拆分（`ﬁ`/`ﬂ`）、断词连字符、孤立页码与句中硬换行后再翻译 |
| **跨段拼接翻译** | 按住 `Ctrl` / `⌘` 连续划选多段，或开启拼接模式 | 多处分散文本自动合并成整段一起翻译，保留语境连贯性 |
| **精读多引擎对照** | 从弹窗 `⋯` 或命令面板打开「独立多引擎对比页」 | 并排对比有道智云、必应、DeepL、DeepSeek 等多个引擎，择优一键写入笔记 |
| **整篇外文双语归档** | 在当前笔记或文件树右键 `.md` / `.txt` → 整篇翻译 | 生成逐段双语对照副本或纯译文副本，原文件保持完整不被覆盖 |
| **新手帮助与查词复盘** | 点击侧栏 `?` / 弹窗 `⋯` 查看新手帮助；侧栏历史抽屉点「导出笔记」 | 30 秒上手免密引擎与全部技巧，查词记录一键归档为库内 Markdown 笔记 |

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

> **新手提示**：安装即可直接免费使用内置 11 款免密钥引擎（默认必应），**不填密钥也能翻译句子与查单词**；如需更高质量或学术大模型，可按需配置以下任意服务。在插件设置中心选中服务后，顶部自带**「申请 / 控制台 ↗」直达按钮**与**「测试连通性」**按钮，点击「应用」即可不关窗即时生效。

| 常用服务 | 官方申请 / 控制台直达 | 密钥填写格式 | 适用场景 |
| :--- | :--- | :--- | :--- |
| **有道智云** | [打开有道智云控制台 ↗](https://ai.youdao.com/console/) | `appKey#appSecret` 或 `appKey#appSecret#vocabId` | 国内直连稳定，支持学术等领域与自定义术语库 |
| **百度翻译 / 垂直领域** | [打开百度翻译开放平台 ↗](https://fanyi-api.baidu.com/manage/developer) | `appid#key` 或 `appid#key#domain` | 支持学术、医药、电子、金融等专业领域 |
| **腾讯云 / 阿里云** | [腾讯云 TMT ↗](https://console.cloud.tencent.com/tmt)（[密钥 ↗](https://console.cloud.tencent.com/cam/capi)）· [阿里云 MT ↗](https://mt.console.aliyun.com/)（[AK ↗](https://ram.console.aliyun.com/manage/ak)） | `secretId#secretKey` / `accessKeyId#accessKeySecret` | 国内大厂云原生接口，响应快、额度充裕 |
| **通义千问 Qwen-MT** | [阿里云百炼 API-KEY ↗](https://bailian.console.aliyun.com/?apiKey=1) | `sk-...` | 阿里翻译大模型，支持领域提示词 |
| **DeepL (Free / Pro)** | [DeepL API 密钥页 ↗](https://www.deepl.com/your-account/keys) | `authKey:fx`（Free）或 `authKey`（Pro） | 欧洲语种与英文学术长句润色自然 |
| **主流大模型（GPT / Claude / Gemini）** | [OpenAI ↗](https://platform.openai.com/api-keys) · [Claude ↗](https://console.anthropic.com/settings/keys) · [Gemini ↗](https://aistudio.google.com/apikey) | `sk-...` / `sk-ant-...` / `AIza...` | 支持流式输出、学术精译 Prompt 与上下文感知 |
| **自定义 GPT（DeepSeek / 硅基流动 / Kimi / Ollama 等）** | [DeepSeek ↗](https://platform.deepseek.com/api_keys) · [硅基流动 ↗](https://cloud.siliconflow.cn/account/ak) · [OpenRouter ↗](https://openrouter.ai/keys) · [Kimi ↗](https://platform.moonshot.cn/console/api-keys) · [智谱 ↗](https://open.bigmodel.cn/usercenter/apikeys) · [Ollama ↗](https://ollama.com/download) | 在「自定义 GPT 1 / 2 / 3」点一键预设并填 `sk-...`（本地 Ollama 可留空） | 低成本高性价比或纯本地离线翻译 |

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

| 服务 | 申请 / 控制台 | 密钥格式 | 特性 |
| :--- | :--- | :--- | :--- |
| 有道智云 🗝️ | [控制台 ↗](https://ai.youdao.com/console/) | `appKey#appSecret[#vocabId]` | 支持领域选择与用户词表 |
| 有道子曰 🗝️ | [控制台 ↗](https://ai.youdao.com/console/) | `appKey#appSecret` | 大模型翻译，支持流式与自定义指令 |
| 百度翻译 🗝️ | [开放平台 ↗](https://fanyi-api.baidu.com/manage/developer) | `appid#key[#action]` | 支持术语库开关 |
| 百度垂直领域 🗝️ | [开放平台 ↗](https://fanyi-api.baidu.com/manage/developer) | `appid#key#domain` | 支持学术、医药、电子、金融等领域 |
| 腾讯云翻译 🗝️ | [TMT ↗](https://console.cloud.tencent.com/tmt) · [密钥 ↗](https://console.cloud.tencent.com/cam/capi) | `secretId#secretKey[#region][#projectId]` | 支持地域、项目与术语库 |
| 阿里云翻译 🗝️ | [MT ↗](https://mt.console.aliyun.com/) · [AK ↗](https://ram.console.aliyun.com/manage/ak) | `accessKeyId#accessKeySecret[#endpoint]` | 支持通用版与专业版 |
| 通义千问 Qwen-MT 🗝️ | [百炼控制台 ↗](https://bailian.console.aliyun.com/?apiKey=1) | `sk-...` | DashScope 接口，支持领域提示词 |
| 火山翻译 (API) 🗝️ | [控制台 ↗](https://console.volcengine.com/translate) · [密钥 ↗](https://console.volcengine.com/iam/keymanage/) | `accessKeyId#accessKeySecret` | 火山引擎官方批量接口 |
| 讯飞翻译 🗝️ | [开放平台 ↗](https://console.xfyun.cn/services/its) | `AppID#ApiSecret#ApiKey` | 支持自研与小牛双引擎切换 |
| 彩云小译 🗝️ | [开发者后台 ↗](https://dashboard.caiyunapp.com/) | `token` | 支持批量翻译 |
| 小牛翻译 🗝️ | [开放平台 ↗](https://niutrans.com/cloud/account_info/info) | `apikey` 或 `appId#apikey` | 支持术语词典、翻译记忆与自定义端点 |
| DeepL (Free) 🗝️ | [API Keys ↗](https://www.deepl.com/your-account/keys) | `authKey:fx[#glossary_id]` | 支持正式度与术语表 |
| DeepL (Pro) 🗝️ | [API Keys ↗](https://www.deepl.com/your-account/keys) | `authKey[#glossary_id]` | 支持自定义端点、正式度与术语表 |
| 微软翻译 🗝️ | [Azure Portal ↗](https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation) | `subscriptionKey[#region]` | Azure Cognitive Services 批量接口 |
| OpenL 🗝️ | [OpenL API ↗](https://openl.club/api) | `service1,service2#apikey` | OpenL 聚合翻译 |
| WordsTalk 🗝️ | [WordsTalk ↗](https://wordstalk.ai/) | `Personal API Key` | 侧重学术润色与专业翻译 |

#### 3. 大模型与本地自建（12 款）

| 服务 | 控制台 / 项目主页 | 密钥 / 端点格式 | 特性 |
| :--- | :--- | :--- | :--- |
| ChatGPT 🗝️ | [OpenAI Keys ↗](https://platform.openai.com/api-keys) | `sk-...` | 支持 Chat / Responses 接口、自定义 Prompt 与流式输出 |
| AzureGPT 🗝️ | [Azure OpenAI ↗](https://oai.azure.com/) | `Azure OpenAI API Key` | 支持自定义端点、部署名与 `api-version` |
| Claude 🗝️ | [Anthropic ↗](https://console.anthropic.com/settings/keys) | `sk-ant-...` | 支持扩展思考与自定义 Prompt |
| Gemini 🗝️ | [Google AI Studio ↗](https://aistudio.google.com/apikey) | `AIza...` | 原生接口，支持流式输出与思考预算 |
| 自定义 GPT 1 / 2 / 3 🗝️ | [DeepSeek ↗](https://platform.deepseek.com/api_keys) · [硅基流动 ↗](https://cloud.siliconflow.cn/account/ak) · [OpenRouter ↗](https://openrouter.ai/keys) · [Kimi ↗](https://platform.moonshot.cn/console/api-keys) · [智谱 ↗](https://open.bigmodel.cn/usercenter/apikeys) · [火山方舟 ↗](https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey) · [Ollama ↗](https://ollama.com/download) | 可选 API Key（Ollama 可留空） | 3 个独立槽位可改名，兼容 OpenAI / Anthropic / Ollama，支持一键预填常用平台 |
| DeepLX (API) 📍 | [DeepLX GitHub ↗](https://github.com/OwO-Network/DeepLX) | 自填端点（如 `http://localhost:1188/translate`），可选 Token | 对接自建 DeepLX |
| LibreTranslate 📍 | [LibreTranslate ↗](https://github.com/LibreTranslate/LibreTranslate) | 默认 `http://localhost:5000`，可选 API Key | 开源自建翻译服务 |
| MTranServer 📍 | [MTranServer ↗](https://github.com/xxnuo/MTranServer) | 默认 `http://localhost:8989/translate`，可选 Token | 支持 v3+ 语言码 |
| NLLB 📍 | [NLLB API ↗](https://github.com/winstxnhdw/nllb-api) | `nllb-api` (`:7860`) / `nllb-serve` (`:6060`) | Meta NLLB 本地部署 |
| Pot 📍 | [Pot 官网 ↗](https://pot-app.com/) | 默认 `http://127.0.0.1:60828` | 联动推送到本地 Pot 桌面端 |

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
- **纯净代码，透明可审**：零远程动态脚本加载、不读取无关系统文件，全部源码以 [MIT + NO CLAUDE (MITNC-1.0)](LICENSE) 协议公开，也支持搭配 Ollama、LibreTranslate、MTranServer 等本地引擎实现完全离线翻译。

<br />

## 常用快捷入口

| 动作 | 入口 |
| :--- | :--- |
| 打开翻译侧栏 | 点击底部状态栏，或通过命令面板运行「打开翻译面板」 |
| 查看新手帮助与功能指南 | 点击侧栏顶部 `?`、对比页 `?`、划词弹窗 `⋯` →「使用帮助」，或命令面板搜索「使用帮助」 |
| 快速切换引擎 | 右键底部状态栏，或点击划词弹窗顶部「引擎 · 语种」胶囊 |
| 打开墨译设置中心 | 点击弹窗、侧栏或对比页中的齿轮图标（⚙️），支持「应用不关窗」与未保存提醒 |
| 切换无打扰划词模式 | 在「设置中心 → 划词与触发」选择「悬浮图标（悬停/点击）」或「修饰键触发（Alt/Ctrl/Shift）」 |
| 批量管理全部密钥 / 导入导出配置 | 在设置页点击「管理全部服务密钥」或使用 JSON 导入导出，迁移设备一步到位 |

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

<sub>致谢：感谢 <a href="https://morz.app">Morz（墨与纸）</a> 提供优雅克制的知识库平台；交互与多引擎思路亦受到 <a href="https://github.com/windingwind/zotero-pdf-translate">zotero-pdf-translate</a> 的启发。本项目采用 <a href="LICENSE">MIT + NO CLAUDE License (MITNC-1.0)</a> 协议发布（除 Anthropic, PBC 及其关联方与 Claude 系列产品外，其余个人与组织均享有 MIT 同等权限）。</sub>
