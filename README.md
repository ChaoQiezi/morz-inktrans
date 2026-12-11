<div align="center">

<img src="icon.png" alt="墨译 InkTrans" width="88" height="88" />

<h1>墨译 InkTrans</h1>

<p>Morz 的划词翻译与多引擎对照插件</p>

<p>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.1.1-BA4724?style=flat-square" alt="version 2.1.1" /></a>
  <a href="https://morz.app/docs/plugin-sdk"><img src="https://img.shields.io/badge/Morz_SDK-v1-334155?style=flat-square" alt="Morz SDK v1" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4B5563?style=flat-square" alt="MIT" /></a>
</p>

</div>

## 核心功能

### 划词即译

编辑或阅读模式下选中文字就会弹出译文。滚轮上下翻看上下文时，弹窗会稳在原地，不会跟着消失。引擎切换和原文编辑这类低频操作默认收在折叠层里，界面只留译文和几个小按钮，不挡阅读。双击译文就能复制，按住 `Ctrl` / `⌘` 还可以把几段话拼在一起翻。

### 多引擎对照与词典

自带 39 个翻译引擎和 9 个词典，免密接口、本地自建服务、国内云厂商和主流大模型都有。想推敲译法时，可以开一个独立标签页，把几个引擎并排对照着看。查单个词会自动切到词典，给出音标、词性和释义，带发音的词典可以直接听读音。

### 写进笔记不破坏格式

翻译前会先保护好代码块、行内代码、`$...$` / `$$...$$` 公式和 `[[双链]]`，译完再原样放回。需要留存译文时，支持按追加、引用、Callout 或替换写回原文旁；在当前文档或左侧文件树右键，还能把整篇 `.md` 直接生成一份双语对照副本。

### 随手调设置

划词弹窗、右侧栏和独立对比页都有 ⚙️ 按钮，点一下就能打开设置。切换翻译引擎后，对应的密钥输入框和连通测试就在正下方，不用到处翻。所有 API 密钥都保存在系统钥匙串里（Windows 凭据管理器 / macOS Keychain），本地不落明文，也不随云同步。

## 安装

1. 在 Morz 中打开「设置 → 第三方插件 → 从仓库安装」，填入 `ChaoQiezi/morz-inktrans` 安装后启用即可（社区索引同步后，也可以直接在插件市场里搜索安装）。
2. 或者从 [Releases](https://github.com/ChaoQiezi/morz-inktrans/releases) 下载压缩包并解压，在第三方插件页点击「从本地文件夹安装」。

首次调用需要 POST 的外部接口或本机自建端口时，在 Morz 弹出的网络授权提示里点击允许即可。

## 常用操作

| 场景 | 操作方式 |
|---|---|
| 划词翻译 | 在编辑或阅读模式下选中文本；弹窗内可双击复制、点 ⚙️ 打开设置，点 `⋯` 切引擎、展开原文或固定窗口 |
| 跨段拼接 | 按住 `Ctrl` / `⌘` 连续划词，或在命令面板开启拼接模式，多段文字合并后一起翻译 |
| 右侧栏 | 点击底部状态栏打开翻译侧栏，右键状态栏快速切换引擎 |
| 多引擎对比 | 从弹窗 `⋯` 菜单或命令面板打开独立对比标签页，自由增删引擎列并一键写入笔记 |
| 整篇双语 | 在当前文档或文件树右键 `.md` 文件，选择生成双语对照副本或纯译文副本 |
| 快捷键 | 插件默认不占用全局按键，可在「设置 → 插件 → 墨译 → 高级」里自行绑定划词、侧栏与对比页快捷键 |

## 支持的引擎与密钥格式

插件里的名称徽标含义：无徽标表示免密可用，`📍` 表示本地或自建服务，`🗝️` 表示需要填 API 密钥，`🔊` 表示词典支持发音。点开下方分组即可查看对应密钥格式。

<details>
<summary>免密引擎（11 个：必应、火山网页、有道、CNKI、Google、DeepLX 等）</summary>

| 服务 | 说明 |
|---|---|
| 必应（默认） | 免密批量翻译，保留换行 |
| 火山网页翻译 | 免密翻译，支持简体中文等常用语种 |
| 有道 | 有道免费演示接口 |
| CNKI 学术翻译 | 偏学术语境，长文本自动分段 |
| Google | `translate.google.com`，支持自定义反代地址 |
| Google(API) | `translate.googleapis.com`，支持自定义反代地址 |
| DeepLX | DeepL Web 接口，端点可自定义 |
| 金山词霸 | 句子翻译（桌面端可用） |
| 海词 | 免费接口，适合短语与短句 |
| MyMemory | 免费每日 5,000 字，填邮箱可提至 50,000 字 |
| 腾讯 TranSmart | 腾讯交互翻译免费接口 |

</details>

<details>
<summary>国内云与国际 API（16 个：有道智云、百度、腾讯、阿里、火山、讯飞、DeepL、微软等）</summary>

| 服务 | 密钥格式 | 备注 |
|---|---|---|
| 有道智云 🗝️ | `appKey#appSecret[#vocabId]` | 支持领域选择与术语表 |
| 有道子曰 🗝️ | `appKey#appSecret` | 大模型翻译，支持流式与自定义指令 |
| 百度翻译 🗝️ | `appid#key[#action]` | 支持术语库开关 |
| 百度垂直领域 🗝️ | `appid#key#domain` | 支持学术、医药、电子、金融等领域 |
| 腾讯云翻译 🗝️ | `secretId#secretKey[#region][#projectId]` | 支持地域、项目与术语库 |
| 阿里云翻译 🗝️ | `accessKeyId#accessKeySecret[#endpoint]` | 支持通用版与专业版 |
| 通义千问 Qwen-MT 🗝️ | `sk-...` | DashScope 接口，支持领域提示词 |
| 火山翻译 (API) 🗝️ | `accessKeyId#accessKeySecret` | 火山引擎官方批量接口 |
| 讯飞翻译 🗝️ | `AppID#ApiSecret#ApiKey` | 支持自研与小牛双引擎 |
| 彩云小译 🗝️ | `token` | 支持批量翻译 |
| 小牛翻译 🗝️ | `apikey` 或 `appId#apikey` | 支持术语词典、翻译记忆与自定义端点 |
| DeepL (Free) 🗝️ | `authKey:fx[#glossary_id]` | 支持正式度与术语表 |
| DeepL (Pro) 🗝️ | `authKey[#glossary_id]` | 支持自定义端点、正式度与术语表 |
| 微软翻译 🗝️ | `subscriptionKey[#region]` | Azure Cognitive Services 批量接口 |
| OpenL 🗝️ | `service1,service2#apikey` | OpenL 聚合翻译 |
| WordsTalk 🗝️ | `Personal API Key` | 偏学术润色与翻译 |

</details>

<details>
<summary>大模型与本地自建（12 个：ChatGPT、Claude、Gemini、自定义 GPT / Ollama、LibreTranslate 等）</summary>

| 服务 | 密钥 / 地址格式 | 备注 |
|---|---|---|
| ChatGPT 🗝️ | `sk-...` | 支持 Chat / Responses 接口、自定义 Prompt 与流式输出 |
| AzureGPT 🗝️ | `Azure OpenAI API Key` | 支持自定义端点、部署名与 `api-version` |
| Claude 🗝️ | `sk-ant-...` | 支持扩展思考与自定义 Prompt |
| Gemini 🗝️ | `AIza...` | 原生接口，支持流式输出与思考预算 |
| 自定义 GPT 1 / 2 / 3 🗝️ | 可选 API Key（本地 Ollama 可留空） | 3 个独立槽位，可改名，兼容 OpenAI、Anthropic 与 Ollama `/api/chat`，预置 DeepSeek、OpenRouter、SiliconFlow、Moonshot、智谱、火山方舟等常用网关 |
| DeepLX (API) 📍 | 自填端点（如 `http://localhost:1188/translate`），可选 Token | 对接自建 DeepLX |
| LibreTranslate 📍 | 默认 `http://localhost:5000`，可选 API Key | 开源自建翻译 |
| MTranServer 📍 | 默认 `http://localhost:8989/translate`，可选 Token | 支持 v3+ 语言码 |
| NLLB 📍 | `nllb-api` (`:7860`) / `nllb-serve` (`:6060`) | Meta NLLB 本地部署 |
| Pot 📍 | 默认 `http://127.0.0.1:60828` | 推送到本地 Pot 桌面端 |

</details>

<details>
<summary>词典（9 个：有道、必应、剑桥、科林斯、海词、FreeDictionaryAPI、LLM 词典等）</summary>

| 词典 | 语种 | 发音 | 说明 |
|---|---|---|---|
| 有道词典 | en ↔ zh | 🔊 | 音标、释义、词形变化、短语、双语例句与英美发音 |
| FreeDictionaryAPI | en → en | 🔊 | 英英释义、音标、同义词与发音 |
| 必应词典 | en → zh | 🔊 | 音标、释义、词形变化与例句 |
| 剑桥词典 | en → 多语 | 🔊 | 英英及 30+ 双语词典与英美发音 |
| 科林斯词典 | en → zh | 🔊 | 英汉双解与例句 |
| 海词词典 | en → zh | 🔊 | 音标、基本释义与例句 |
| Weblio 词典 | en ↔ ja | — | 英日双语释义与例句 |
| Gramota.ru | ru | — | 俄语重音标注与释义 |
| LLM 智能词典 | 多语 | — | 复用已配置的 LLM 生成结构化词典卡片，可附带当前上下文 |

</details>

## 本地开发

```bash
npm install
npm run build
npm test
```

## 支持与赞助

墨译完全免费开源。如果它平时帮你省了点事，欢迎点个 Star，或者请作者喝杯咖啡：

<div align="center">

<table>
  <tr>
    <td align="center">
      <img src="assets/wechat-reward.png" alt="微信赞赏" width="168" /><br />
      <sub>微信赞赏</sub>
    </td>
    <td align="center">
      <img src="assets/alipay-qr.png" alt="支付宝" width="168" /><br />
      <sub>支付宝</sub>
    </td>
  </tr>
</table>

<p>也可以通过 <a href="https://ko-fi.com/chaoqiezi">Ko-fi</a> 支持。</p>

</div>

---

交互与多引擎思路参考了 [zotero-pdf-translate](https://github.com/windingwind/zotero-pdf-translate)。本项目基于 [MIT License](LICENSE) 开源。
