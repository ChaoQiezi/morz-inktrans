// 各翻译与词典服务的官网控制台 / API 密钥申请地址映射与跨端安全外链打开工具
// 纯标准 Web / ES2022 ESM，零 Node 模块、零后台请求、零动态代码执行。

export const CUSTOM_GPT_PROVIDER_LINKS = [
  {
    id: "deepseek",
    match: /deepseek/i,
    nameZh: "DeepSeek 开放平台",
    nameEn: "DeepSeek Platform",
    url: "https://platform.deepseek.com/api_keys",
    endpoint: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    id: "siliconflow",
    match: /siliconflow/i,
    nameZh: "硅基流动 SiliconFlow",
    nameEn: "SiliconFlow",
    url: "https://cloud.siliconflow.cn/account/ak",
    endpoint: "https://api.siliconflow.cn/v1",
    model: "Qwen/Qwen2.5-7B-Instruct",
  },
  {
    id: "openrouter",
    match: /openrouter/i,
    nameZh: "OpenRouter",
    nameEn: "OpenRouter",
    url: "https://openrouter.ai/keys",
    endpoint: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
  },
  {
    id: "moonshot",
    match: /moonshot/i,
    nameZh: "月之暗面 Moonshot (Kimi)",
    nameEn: "Moonshot (Kimi)",
    url: "https://platform.moonshot.cn/console/api-keys",
    endpoint: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-8k",
  },
  {
    id: "zhipu",
    match: /bigmodel|zhipu|z\.ai/i,
    nameZh: "智谱开放平台 (GLM)",
    nameEn: "Zhipu AI (GLM)",
    url: "https://open.bigmodel.cn/usercenter/apikeys",
    endpoint: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash",
  },
  {
    id: "volcark",
    match: /ark\..*volces|volcengine/i,
    nameZh: "火山方舟 (豆包)",
    nameEn: "Volcengine Ark",
    url: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey",
    endpoint: "https://ark.cn-beijing.volces.com/api/v3",
    model: "",
  },
  {
    id: "groq",
    match: /groq/i,
    nameZh: "Groq Console",
    nameEn: "Groq Console",
    url: "https://console.groq.com/keys",
    endpoint: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
  },
  {
    id: "ollama",
    match: /localhost:11434|127\.0\.0\.1:11434|ollama/i,
    nameZh: "Ollama 本地部署",
    nameEn: "Ollama Local",
    url: "https://ollama.com/download",
    endpoint: "http://localhost:11434/api/chat",
    model: "qwen2.5:7b",
  },
];

export const SERVICE_CONSOLES = Object.freeze({
  // 国内云 API
  youdaozhiyun: {
    url: "https://ai.youdao.com/console/",
    labelZh: "有道智云控制台",
    labelEn: "Youdao AI Console",
    keyHintZh: "在「应用总览」创建文本翻译应用，获取应用 ID 与应用密钥（格式：appKey#appSecret）",
    keyHintEn: "Create a Text Translation app in Console to get appKey#appSecret",
  },
  youdaozhiyunllm: {
    url: "https://ai.youdao.com/console/",
    labelZh: "有道智云大模型控制台",
    labelEn: "Youdao LLM Console",
    keyHintZh: "在有道智云控制台开通「大模型翻译」并获取 appKey#appSecret",
    keyHintEn: "Enable LLM Translation in Youdao AI Console to get appKey#appSecret",
  },
  baidu: {
    url: "https://fanyi-api.baidu.com/manage/developer",
    labelZh: "百度翻译开放平台",
    labelEn: "Baidu Translate Console",
    keyHintZh: "在开发者信息页查看 APP ID 与密钥（格式：appid#key）",
    keyHintEn: "Copy APP ID and Secret Key from Developer Console (appid#key)",
  },
  baidufield: {
    url: "https://fanyi-api.baidu.com/manage/developer",
    labelZh: "百度垂直领域翻译控制台",
    labelEn: "Baidu Field Translate Console",
    keyHintZh: "开通垂直领域翻译服务后填写 appid#key（可选 #domain）",
    keyHintEn: "Enable Vertical Domain Translation and enter appid#key[#domain]",
  },
  tencent: {
    url: "https://console.cloud.tencent.com/tmt",
    labelZh: "腾讯云机器翻译控制台",
    labelEn: "Tencent Cloud TMT Console",
    keyHintZh: "开通机器翻译 TMT 后，在访问管理 API 密钥页获取 SecretId#SecretKey",
    keyHintEn: "Enable TMT and create SecretId#SecretKey in Tencent Cloud CAM",
    secondaryUrl: "https://console.cloud.tencent.com/cam/capi",
    secondaryLabelZh: "腾讯云 API 密钥管理",
    secondaryLabelEn: "Tencent API Keys",
  },
  aliyun: {
    url: "https://mt.console.aliyun.com/",
    labelZh: "阿里云机器翻译控制台",
    labelEn: "Alibaba Cloud MT Console",
    keyHintZh: "开通机器翻译后，在 RAM 控制台获取 AccessKeyId#AccessKeySecret",
    keyHintEn: "Enable Machine Translation and create AccessKeyId#AccessKeySecret",
    secondaryUrl: "https://ram.console.aliyun.com/manage/ak",
    secondaryLabelZh: "阿里云 AccessKey 管理",
    secondaryLabelEn: "Alibaba AccessKey Console",
  },
  qwenmt: {
    url: "https://bailian.console.aliyun.com/?apiKey=1",
    labelZh: "阿里云百炼 DashScope 控制台",
    labelEn: "Alibaba Model Studio (DashScope)",
    keyHintZh: "在百炼控制台右上角「API-KEY」页面创建 sk-... 密钥",
    keyHintEn: "Create a DashScope sk-... API key in Alibaba Cloud Model Studio",
  },
  huoshan: {
    url: "https://console.volcengine.com/translate",
    labelZh: "火山引擎机器翻译控制台",
    labelEn: "Volcengine Translate Console",
    keyHintZh: "开通机器翻译后，在密钥管理获取 AccessKeyId#SecretAccessKey",
    keyHintEn: "Enable Translate and copy AccessKeyId#SecretAccessKey",
    secondaryUrl: "https://console.volcengine.com/iam/keymanage/",
    secondaryLabelZh: "火山引擎 API 密钥",
    secondaryLabelEn: "Volcengine IAM Keys",
  },
  xftrans: {
    url: "https://console.xfyun.cn/services/its",
    labelZh: "讯飞开放平台机器翻译控制台",
    labelEn: "iFlytek Translate Console",
    keyHintZh: "创建应用并开通机器翻译，按 AppID#ApiSecret#ApiKey 顺序填写",
    keyHintEn: "Create an ITS app and enter AppID#ApiSecret#ApiKey",
  },
  caiyun: {
    url: "https://dashboard.caiyunapp.com/",
    labelZh: "彩云科技开放平台",
    labelEn: "Caiyun AI Dashboard",
    keyHintZh: "创建机器翻译应用获取个人 Token",
    keyHintEn: "Create a translation app to obtain your personal token",
  },
  niutranspro: {
    url: "https://niutrans.com/cloud/account_info/info",
    labelZh: "小牛翻译开放平台",
    labelEn: "NiuTrans Console",
    keyHintZh: "在控制台个人中心获取 API-KEY（v2 格式为 appId#apikey）",
    keyHintEn: "Copy your API key from Account Info (or appId#apikey for v2)",
  },

  // 国际云 API
  deeplfree: {
    url: "https://www.deepl.com/your-account/keys",
    labelZh: "DeepL API Free 密钥页",
    labelEn: "DeepL API Keys",
    keyHintZh: "在 DeepL 账户「API 密钥」获取以 :fx 结尾的免费计划密钥",
    keyHintEn: "Get your DeepL API Free key (ends with :fx) from Account Keys",
  },
  deeplpro: {
    url: "https://www.deepl.com/your-account/keys",
    labelZh: "DeepL API Pro 密钥页",
    labelEn: "DeepL Pro API Keys",
    keyHintZh: "在 DeepL 账户「API 密钥」获取 Pro 密钥",
    keyHintEn: "Get your DeepL Pro API key from Account Keys",
  },
  microsoft: {
    url: "https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation",
    labelZh: "Azure 翻译资源控制台",
    labelEn: "Azure Translator Portal",
    keyHintZh: "在 Azure 创建 Translator 资源，复制密钥与区域（key#region）",
    keyHintEn: "Create an Azure Translator resource and copy key#region",
  },
  openl: {
    url: "https://openl.club/api",
    labelZh: "OpenL API 控制台",
    labelEn: "OpenL API Portal",
    keyHintZh: "填写格式：service1,service2#apikey",
    keyHintEn: "Format: service1,service2#apikey",
  },
  wordstalk: {
    url: "https://wordstalk.ai/",
    labelZh: "WordsTalk 官网",
    labelEn: "WordsTalk Website",
    keyHintZh: "在账户中申请学术翻译 Personal API Key",
    keyHintEn: "Obtain your Personal API Key from WordsTalk",
  },

  // 大模型 API
  chatgpt: {
    url: "https://platform.openai.com/api-keys",
    labelZh: "OpenAI API Keys 控制台",
    labelEn: "OpenAI API Keys",
    keyHintZh: "创建 sk-... 密钥；如使用兼容中转，同时修改下方接口端点",
    keyHintEn: "Create an sk-... API key; customize endpoint below for proxies",
  },
  azuregpt: {
    url: "https://oai.azure.com/",
    labelZh: "Azure OpenAI Studio",
    labelEn: "Azure OpenAI Studio",
    keyHintZh: "在部署详情页复制 API Key、端点 URL 与部署名称",
    keyHintEn: "Copy API key, resource endpoint, and deployment name",
  },
  claude: {
    url: "https://console.anthropic.com/settings/keys",
    labelZh: "Anthropic Claude 控制台",
    labelEn: "Anthropic Console",
    keyHintZh: "在 Settings → API Keys 创建 sk-ant-... 密钥",
    keyHintEn: "Create an sk-ant-... API key in Settings → API Keys",
  },
  gemini: {
    url: "https://aistudio.google.com/apikey",
    labelZh: "Google AI Studio (Gemini)",
    labelEn: "Google AI Studio",
    keyHintZh: "一键免费生成 AIza... Gemini API Key",
    keyHintEn: "Create a Gemini AIza... API key in Google AI Studio",
  },
  customgpt1: {
    url: "https://platform.deepseek.com/api_keys",
    labelZh: "DeepSeek / 自定义模型控制台",
    labelEn: "DeepSeek / Custom LLM Console",
    keyHintZh: "支持 DeepSeek、硅基流动、OpenRouter、Kimi、智谱、火山方舟或本地 Ollama",
    keyHintEn: "Supports DeepSeek, SiliconFlow, OpenRouter, Moonshot, Zhipu, Ollama, etc.",
  },
  customgpt2: {
    url: "https://openrouter.ai/keys",
    labelZh: "OpenRouter / 自定义模型控制台",
    labelEn: "OpenRouter / Custom LLM Console",
    keyHintZh: "支持 OpenRouter、硅基流动等 OpenAI / Anthropic 兼容接口",
    keyHintEn: "Supports OpenRouter, SiliconFlow, and any OpenAI/Anthropic gateway",
  },
  customgpt3: {
    url: "https://ollama.com/download",
    labelZh: "Ollama 官网 / 本地部署",
    labelEn: "Ollama / Local LLM",
    keyHintZh: "本地 Ollama（http://localhost:11434/api/chat）无需填写密钥",
    keyHintEn: "Local Ollama (http://localhost:11434/api/chat) requires no API key",
  },
  llmdict: {
    url: "https://platform.deepseek.com/api_keys",
    labelZh: "配置大模型密钥（复用已配 LLM）",
    labelEn: "LLM Console (reuses configured LLM)",
    keyHintZh: "LLM 智能词典留空独立密钥时会自动复用已配置的 ChatGPT / DeepSeek / Claude / Gemini",
    keyHintEn: "Leave key blank to automatically reuse your configured LLM engine",
  },

  // 本地 / 自建 / 免密可选扩展
  deeplcustom: {
    url: "https://github.com/OwO-Network/DeepLX",
    labelZh: "DeepLX 自建项目主页",
    labelEn: "DeepLX Project (GitHub)",
    keyHintZh: "自建 DeepLX 服务说明与部署文档",
    keyHintEn: "Self-hosted DeepLX deployment documentation",
  },
  libretranslate: {
    url: "https://github.com/LibreTranslate/LibreTranslate",
    labelZh: "LibreTranslate 开源项目",
    labelEn: "LibreTranslate (GitHub)",
    keyHintZh: "开源离线自建翻译服务（默认 http://localhost:5000）",
    keyHintEn: "Open-source self-hosted translation server (default localhost:5000)",
  },
  mtranserver: {
    url: "https://github.com/xxnuo/MTranServer",
    labelZh: "MTranServer 开源项目",
    labelEn: "MTranServer (GitHub)",
    keyHintZh: "超轻量本地私有部署翻译服务（默认 http://localhost:8989/translate）",
    keyHintEn: "Lightweight private local translation server",
  },
  nllb: {
    url: "https://github.com/winstxnhdw/nllb-api",
    labelZh: "NLLB 本地 API 项目",
    labelEn: "NLLB API (GitHub)",
    keyHintZh: "Meta NLLB-200 离线神经网络翻译服务",
    keyHintEn: "Meta NLLB-200 self-hosted translation service",
  },
  pot: {
    url: "https://pot-app.com/",
    labelZh: "Pot 桌面端官网",
    labelEn: "Pot Desktop Website",
    keyHintZh: "需在本地安装并运行 Pot，并开启 HTTP 服务端口（默认 60828）",
    keyHintEn: "Requires Pot desktop app running with local HTTP server enabled",
  },
  mymemory: {
    url: "https://mymemory.translated.net/doc/usagelimits.php",
    labelZh: "MyMemory 配额说明",
    labelEn: "MyMemory Quota Docs",
    keyHintZh: "免费每日 5,000 字，填写任意有效邮箱即可免注册提升至 50,000 字/天",
    keyHintEn: "Free 5,000 chars/day; add any valid email for 50,000 chars/day",
  },
});

/**
 * 解析指定服务的官网 API 申请 / 控制台信息。
 * 对于 customgpt1/2/3 会根据当前已填 Endpoint / Name 智能匹配对应平台控制台。
 */
export function getServiceConsoleInfo(serviceId, settings = null) {
  const id = String(serviceId || "").trim();
  if (!id) return null;

  if (/^customgpt[123]$/.test(id) && settings && typeof settings === "object") {
    const ep = String(settings[`${id}Endpoint`] || "").trim();
    const nm = String(settings[`${id}Name`] || "").trim();
    const probe = `${ep} ${nm}`;
    if (probe.trim()) {
      for (const provider of CUSTOM_GPT_PROVIDER_LINKS) {
        if (provider.match.test(probe)) {
          return {
            url: provider.url,
            labelZh: `${provider.nameZh} 控制台`,
            labelEn: `${provider.nameEn} Console`,
            keyHintZh: `打开 ${provider.nameZh} 获取或管理 API Key`,
            keyHintEn: `Open ${provider.nameEn} to manage your API key`,
          };
        }
      }
    }
  }

  return SERVICE_CONSOLES[id] || null;
}

/**
 * 跨桌面端（Tauri/WebView2）与 Web 端安全打开外部网址。
 */
export function openExternalUrl(url, { ctx, notify } = {}) {
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;

  // 1. 优先创建模拟点击 <a target="_blank" rel="noopener noreferrer">，兼容 Morz 桌面端外链拦截与浏览器策略
  try {
    if (typeof document !== "undefined" && document.body) {
      const a = document.createElement("a");
      a.href = cleanUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.dataset.external = "true";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
  } catch {
    // 降级 window.open
  }

  try {
    if (typeof globalThis.window !== "undefined" && typeof globalThis.window.open === "function") {
      globalThis.window.open(cleanUrl, "_blank", "noopener,noreferrer");
      return true;
    }
  } catch {
    // 降级复制链接
  }

  try {
    if (typeof ctx?.ui?.copy === "function") {
      void Promise.resolve(ctx.ui.copy(cleanUrl)).catch(() => {});
    }
    const notifier = typeof notify === "function" ? notify : ctx?.ui?.notice;
    notifier?.(cleanUrl, { kind: "info", timeout: 4500 });
  } catch {
    // 忽略
  }
  return false;
}
