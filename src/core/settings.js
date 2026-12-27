import { normalizeLangCode } from "./languages.js";
import { notifyPlugin } from "../ui/overlay.js";

export const SECRET_KEY_PREFIX = "secret_";

/**
 * 全部需要密钥或支持可选密钥/反代的服务 ID（按分组稳定排列）
 * 每个键以独立 `secret_<id>` 写入 Morz keyring-rs，避免 Windows 凭据 2560 字节上限。
 */
export const SECRET_SERVICE_IDS = [
  // 可选密钥 / 反代 URL（免密组 & 外部配置组）
  "google",
  "googleapi",
  "deeplcustom",
  "libretranslate",
  "mtranserver",
  // 国内云服务（需密钥）
  "aliyun",
  "baidu",
  "baidufield",
  "caiyun",
  "huoshan",
  "niutranspro",
  "qwenmt",
  "tencent",
  "xftrans",
  "youdaozhiyun",
  "youdaozhiyunllm",
  // 国际云服务（需密钥）
  "deeplfree",
  "deeplpro",
  "microsoft",
  "openl",
  "wordstalk",
  // LLM 引擎家族
  "chatgpt",
  "azuregpt",
  "claude",
  "gemini",
  "customgpt1",
  "customgpt2",
  "customgpt3",
  // LLM 智能词典（可选独立密钥，留空复用指定 LLM）
  "llmdict",
];

export const SECRET_KEYS = SECRET_SERVICE_IDS.map((id) => `${SECRET_KEY_PREFIX}${id}`);

const SECRET_LABELS = {
  google: ["Google 反代地址", "Google Proxy URL"],
  googleapi: ["Google (API) 反代地址", "Google (API) Proxy URL"],
  deeplcustom: ["DeepLX (API) Token", "DeepLX (API) Token"],
  libretranslate: ["LibreTranslate API Key", "LibreTranslate API Key"],
  mtranserver: ["MTranServer Token", "MTranServer Token"],
  aliyun: ["阿里云翻译密钥", "Aliyun Translate Key"],
  baidu: ["百度翻译密钥", "Baidu Translate Key"],
  baidufield: ["百度领域翻译密钥", "Baidu Field Translate Key"],
  caiyun: ["彩云小译 Token", "Caiyun AI Token"],
  huoshan: ["火山翻译密钥", "Volcengine Translate Key"],
  niutranspro: ["小牛翻译 API Key", "NiuTrans API Key"],
  qwenmt: ["百炼 Qwen-MT API Key", "DashScope Qwen-MT Key"],
  tencent: ["腾讯云 TMT 密钥", "Tencent Cloud TMT Key"],
  xftrans: ["讯飞翻译密钥", "iFlytek Translate Key"],
  youdaozhiyun: ["有道智云密钥", "Youdao Zhiyun Key"],
  youdaozhiyunllm: ["有道子曰大模型密钥", "Youdao LLM Key"],
  deeplfree: ["DeepL Free 密钥", "DeepL Free Key"],
  deeplpro: ["DeepL Pro 密钥", "DeepL Pro Key"],
  microsoft: ["微软翻译密钥", "Microsoft Translator Key"],
  openl: ["OpenL 密钥", "OpenL API Key"],
  wordstalk: ["WordsTalk API Key", "WordsTalk API Key"],
  chatgpt: ["OpenAI / ChatGPT API Key", "OpenAI / ChatGPT API Key"],
  azuregpt: ["Azure OpenAI API Key", "Azure OpenAI API Key"],
  claude: ["Anthropic Claude API Key", "Anthropic Claude API Key"],
  gemini: ["Google Gemini API Key", "Google Gemini API Key"],
  customgpt1: ["自定义 GPT 1 API Key", "Custom GPT 1 API Key"],
  customgpt2: ["自定义 GPT 2 API Key", "Custom GPT 2 API Key"],
  customgpt3: ["自定义 GPT 3 API Key", "Custom GPT 3 API Key"],
  llmdict: ["LLM 词典独立密钥", "LLM Dictionary Key"],
};

export const NOTE_INSERT_MODES = ["append", "blockquote", "callout", "replace", "custom"];

export const SELECTION_TRIGGER_MODES = ["auto", "icon", "modifier", "manual"];
export const TRIGGER_ICON_BEHAVIORS = ["hover", "click"];
export const TRIGGER_MODIFIERS = ["alt", "ctrl", "shift"];

export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 28;
export const MAX_CACHE_SIZE = 20000;
export const LINE_HEIGHT_OPTIONS = ["1.2", "1.35", "1.5", "1.65", "1.8", "2.0"];

export const CACHE_TTL_OPTIONS = [
  ["7", "7 天（短期）", "7 days (short-term)"],
  ["30", "30 天（月度）", "30 days (monthly)"],
  ["90", "90 天（推荐 · 滑动续期）", "90 days (recommended · sliding)"],
  ["180", "180 天（半年）", "180 days (6 months)"],
  ["365", "365 天（年度）", "365 days (1 year)"],
  ["0", "永久保留（仅受容量上限控制）", "Forever (size-capped only)"],
];

export const LLM_PROMPT_PRESETS = {
  academic:
    "As an academic expert with specialized knowledge in various fields, please provide a proficient and precise translation from ${langFrom} to ${langTo} of the academic text enclosed in 🔤. Preserve technical terminology, mathematical notation, Markdown formatting, and scholarly tone accurately. The text is as follows: 🔤 ${sourceText} 🔤 Please provide only the translated result without any additional explanation and remove 🔤.",
  general:
    "Translate the following text from ${langFrom} to ${langTo} in a natural, fluent, and idiomatic style while preserving the original meaning and formatting. The text is as follows: 🔤 ${sourceText} 🔤 Output only the translated result without any additional explanation and remove 🔤.",
  literal:
    "Provide a faithful, close, literal translation from ${langFrom} to ${langTo} of the text below, preserving sentence structure, technical terms, and formatting as closely as possible. The text is as follows: 🔤 ${sourceText} 🔤 Output only the translated result without any additional explanation and remove 🔤.",
  polish:
    "Translate and polish the following text from ${langFrom} to ${langTo} into publication-ready, idiomatic academic prose with improved clarity, conciseness, and flow while keeping the exact meaning intact. The text is as follows: 🔤 ${sourceText} 🔤 Output only the polished translation without any additional explanation and remove 🔤.",
  custom: "",
};

export const TENCENT_REGIONS = [
  ["ap-shanghai", "上海 (ap-shanghai)"],
  ["ap-beijing", "北京 (ap-beijing)"],
  ["ap-guangzhou", "广州 (ap-guangzhou)"],
  ["ap-chengdu", "成都 (ap-chengdu)"],
  ["ap-chongqing", "重庆 (ap-chongqing)"],
  ["ap-hongkong", "中国香港 (ap-hongkong)"],
  ["ap-shanghai-fsi", "上海金融 (ap-shanghai-fsi)"],
  ["ap-shenzhen-fsi", "深圳金融 (ap-shenzhen-fsi)"],
  ["ap-singapore", "新加坡 (ap-singapore)"],
  ["ap-tokyo", "东京 (ap-tokyo)"],
  ["ap-seoul", "首尔 (ap-seoul)"],
  ["ap-bangkok", "曼谷 (ap-bangkok)"],
  ["eu-frankfurt", "法兰克福 (eu-frankfurt)"],
  ["na-ashburn", "弗吉尼亚 (na-ashburn)"],
  ["na-siliconvalley", "硅谷 (na-siliconvalley)"],
];

export const BAIDU_FIELD_DOMAINS = [
  ["academic", "学术论文 (academic)", "Academic"],
  ["it", "信息技术 (it)", "IT / Computing"],
  ["finance", "金融财经 (finance)", "Finance"],
  ["senimed", "生物医药 (senimed)", "Biomedicine"],
  ["machinery", "机械制造 (machinery)", "Machinery"],
  ["aerospace", "航空航天 (aerospace)", "Aerospace"],
  ["law", "法律法规 (law)", "Law"],
  ["contract", "合同文本 (contract)", "Contract"],
  ["news", "新闻资讯 (news)", "News"],
  ["wiki", "人文社科 (wiki)", "Humanities"],
  ["novel", "网络文学 (novel)", "Fiction"],
];

export const YOUDAO_DOMAINS = [
  ["general", "通用 (general)", "General"],
  ["computers", "计算机 (computers)", "Computers"],
  ["medicine", "医学 (medicine)", "Medicine"],
  ["finance", "金融经济 (finance)", "Finance"],
  ["game", "游戏 (game)", "Gaming"],
];

export const DEEPL_FORMALITIES = [
  ["default", "默认 (default)", "Default"],
  ["more", "正式 (more)", "More formal"],
  ["less", "口语 (less)", "Less formal"],
  ["prefer_more", "优先正式 (prefer_more)", "Prefer more formal"],
  ["prefer_less", "优先口语 (prefer_less)", "Prefer less formal"],
];

export const THINKING_LEVELS = [
  ["default", "默认（不传参数）", "Default (omit)"],
  ["off", "关闭思考", "Off"],
  ["low", "低 (low)", "Low"],
  ["medium", "中 (medium)", "Medium"],
  ["high", "高 (high)", "High"],
];

const DEFAULT_SECRET_MAP = Object.fromEntries(SECRET_KEYS.map((k) => [k, ""]));

export const DEFAULT_SETTINGS = Object.freeze({
  // ── 通用 ──
  autoTranslate: true,
  enablePopup: true,
  selectionTriggerMode: "auto",
  triggerIconBehavior: "hover",
  triggerModifier: "alt",
  hidePopupTextarea: false,
  enableDict: true,
  dictProgressiveDisclosure: true,
  showPlayBtn: true,
  autoPlay: false,
  enableNote: true,
  noteInsertMode: "append",
  noteTemplate: "\n> {{result}}\n",
  protectMarkdown: true,
  mergeLineBreaks: true,
  enablePdfAdapter: true,
  concatKey: true,
  attachDocContext: false,
  llmStream: true,
  sponsorReminder: true,

  // ── 服务 ──
  translateService: "bing",
  dictService: "youdaodict",
  sourceLanguage: "auto",
  targetLanguage: "zh-Hans",
  secondTargetLanguage: "en",
  fallbackServices: ["huoshanweb", "googleapi", "mymemory"],
  disabledServices: [],
  hideUnconfiguredServices: true,
  configService: "chatgpt",

  // ── 服务专属参数 ──
  // Google 反代
  googleEndpoint: "",
  googleapiEndpoint: "",
  // CNKI
  cnkiRegex: "(查看名企职位.+?https://dict\\.cnki\\.net[a-zA-Z./]+\\.html?)",
  cnkiUseSplit: true,
  // MyMemory
  mymemoryEmail: "",
  // DeepLX / Self-hosted
  deeplxEndpoint: "https://www2.deepl.com/jsonrpc",
  deeplcustomEndpoint: "",
  libretranslateEndpoint: "http://localhost:5000",
  mtranserverEndpoint: "http://localhost:8989/translate",
  mtranserverV3: false,
  nllbMode: "nllb-api",
  nllbApiEndpoint: "http://localhost:7860",
  nllbServeEndpoint: "http://localhost:6060",
  potPort: 60828,
  // 国内云
  youdaozhiyunDomain: "general",
  youdaozhiyunllmModel: "0",
  youdaozhiyunllmEndpoint: "https://openapi.youdao.com/proxy/http/llm-trans",
  youdaozhiyunllmPrompt: "",
  baidufieldDomain: "academic",
  tencentRegion: "ap-shanghai",
  tencentProjectId: "0",
  tencentTermRepoIDList: "",
  tencentSentRepoIDList: "",
  aliyunAction: "TranslateGeneral",
  aliyunScene: "general",
  qwenmtEndpoint: "https://dashscope.aliyuncs.com/compatible-mode",
  qwenmtModel: "qwen-mt-plus",
  qwenmtDomains: "",
  niutransEndpoint: "https://api.niutrans.com/NiuTransServer/translation",
  niutransDictNo: "",
  niutransMemoryNo: "",
  xftransEngine: "xftrans",
  // 国际云
  deeplFormality: "default",
  deeplProEndpoint: "https://api.deepl.com/v2/translate",
  microsoftRegion: "",
  // ChatGPT
  chatgptEndpoint: "https://api.openai.com/v1/chat/completions",
  chatgptModel: "gpt-4o-mini",
  chatgptTemperature: "0.3",
  chatgptThinkingLevel: "default",
  chatgptPromptPreset: "academic",
  chatgptPrompt: "",
  chatgptCustomParams: "",
  chatgptCustomHeaders: "",
  // AzureGPT
  azuregptEndpoint: "",
  azuregptModel: "",
  azuregptApiVersion: "2024-06-01",
  azuregptTemperature: "0.3",
  azuregptThinkingLevel: "default",
  azuregptPromptPreset: "academic",
  azuregptPrompt: "",
  azuregptCustomParams: "",
  azuregptCustomHeaders: "",
  // Claude
  claudeEndpoint: "https://api.anthropic.com/v1/messages",
  claudeModel: "claude-3-7-sonnet-20250219",
  claudeTemperature: "0.3",
  claudeMaxTokens: 4096,
  claudeThinkingLevel: "default",
  claudePromptPreset: "academic",
  claudePrompt: "",
  claudeCustomParams: "",
  claudeCustomHeaders: "",
  // Gemini
  geminiEndpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite",
  geminiTemperature: "0.3",
  geminiThinkingLevel: "default",
  geminiPromptPreset: "academic",
  geminiPrompt: "",
  geminiCustomParams: "",
  geminiCustomHeaders: "",
  // CustomGPT 1-3
  customgpt1Name: "",
  customgpt1ApiFormat: "openai",
  customgpt1Endpoint: "",
  customgpt1Model: "",
  customgpt1Temperature: "0.3",
  customgpt1ThinkingLevel: "default",
  customgpt1PromptPreset: "academic",
  customgpt1Prompt: "",
  customgpt1CustomParams: "",
  customgpt1CustomHeaders: "",

  customgpt2Name: "",
  customgpt2ApiFormat: "openai",
  customgpt2Endpoint: "",
  customgpt2Model: "",
  customgpt2Temperature: "0.3",
  customgpt2ThinkingLevel: "default",
  customgpt2PromptPreset: "academic",
  customgpt2Prompt: "",
  customgpt2CustomParams: "",
  customgpt2CustomHeaders: "",

  customgpt3Name: "",
  customgpt3ApiFormat: "openai",
  customgpt3Endpoint: "",
  customgpt3Model: "",
  customgpt3Temperature: "0.3",
  customgpt3ThinkingLevel: "default",
  customgpt3PromptPreset: "academic",
  customgpt3Prompt: "",
  customgpt3CustomParams: "",
  customgpt3CustomHeaders: "",
  // LLM Dict
  llmdictService: "",

  // ── 界面 ──
  fontSize: 13,
  lineHeight: "1.5",
  reverseOrder: false,
  showSidebarRaw: true,
  showSidebarEngine: true,
  showSidebarLanguage: true,
  showSidebarSettings: true,
  showSidebarConcat: true,
  showSidebarCopy: true,
  keepPopupSize: false,

  // ── 缓存与高级 ──
  stripEmptyLines: false,
  disabledLanguages: "zh,zh-CN,zh-Hans,中文",
  resultRegex: "",
  splitChar: "🔤",
  extraServices: ["bing", "huoshanweb"],
  cacheSize: 2000,
  cacheTtlDays: 90,
  historySize: 200,
  hotkeyTranslate: "",
  hotkeyPanel: "",
  hotkeyStandalone: "",

  // ── 全部密钥字段 ──
  ...DEFAULT_SECRET_MAP,
});

/**
 * 检测运行宿主为 Morz 桌面版（Tauri / WebView2）还是 Web 版
 */
export function detectIsDesktop(ctx) {
  if (ctx && typeof ctx.isDesktop === "boolean") return ctx.isDesktop;
  if (ctx && typeof ctx.platform === "string") {
    const p = ctx.platform.toLowerCase();
    if (p === "desktop" || p === "tauri" || p === "windows" || p === "macos" || p === "linux") return true;
    if (p === "web" || p === "pwa" || p === "mobile" || p === "android" || p === "ios") return false;
  }
  if (typeof globalThis.window !== "undefined") {
    const win = globalThis.window;
    if (win.__TAURI__ || win.__TAURI_INTERNALS__ || win.__TAURI_IPC__) return true;
    const loc = win.location;
    if (loc) {
      if (loc.protocol === "tauri:" || loc.hostname === "tauri.localhost") return true;
      if (loc.protocol === "http:" || loc.protocol === "https:") return false;
    }
  }
  try {
    if (ctx && "tools" in ctx && ctx.tools !== undefined) return true;
  } catch {
    // 严格权限检查宿主可能对未声明权限的 ctx.tools getter 抛错，安全忽略
  }
  return true;
}

function resolveUiLang(ctx) {
  try {
    const lang = ctx?.i18n?.language?.();
    if (typeof lang === "string" && lang.trim()) return lang.trim().toLowerCase();
  } catch {
    // 忽略宿主 i18n 访问异常
  }
  if (typeof navigator !== "undefined" && typeof navigator.language === "string") {
    return navigator.language.toLowerCase();
  }
  return "zh";
}

function computeContextualDefaults(ctx) {
  const isDesktop = detectIsDesktop(ctx);
  const uiLang = resolveUiLang(ctx);
  const isZh = uiLang.startsWith("zh");
  return {
    ...DEFAULT_SETTINGS,
    dictService: isDesktop ? "youdaodict" : "freedictionaryapi",
    targetLanguage: isZh ? "zh-Hans" : "en",
    secondTargetLanguage: isZh ? "en" : "zh-Hans",
    disabledLanguages: isZh ? "zh,zh-CN,zh-Hans,中文" : "",
    fallbackServices: [...DEFAULT_SETTINGS.fallbackServices],
    disabledServices: [...DEFAULT_SETTINGS.disabledServices],
    extraServices: [...DEFAULT_SETTINGS.extraServices],
  };
}

function toStringList(value, fallback = []) {
  if (Array.isArray(value)) {
    const seen = new Set();
    const out = [];
    for (const item of value) {
      const s = String(item ?? "").trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out;
  }
  if (typeof value === "string") {
    const seen = new Set();
    const out = [];
    for (const part of value.split(/[,;，；\s]+/)) {
      const s = part.trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out;
  }
  return [...fallback];
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeLineHeight(val) {
  const s = String(val ?? "").trim();
  if (LINE_HEIGHT_OPTIONS.includes(s)) return s;
  const n = Number(s);
  if (Number.isFinite(n) && n >= 1 && n <= 3) {
    return String(Math.round(n * 100) / 100);
  }
  return DEFAULT_SETTINGS.lineHeight;
}

function normalizeTemp(val, fallback = "0.3") {
  const s = String(val ?? "").trim();
  if (!s) return fallback;
  const n = Number(s);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(0, Math.min(2, n));
  return String(Math.round(clamped * 100) / 100);
}

function safeNormalizeLang(code, fallback) {
  const raw = String(code ?? "").trim();
  if (!raw) return fallback;
  if (raw.toLowerCase() === "auto") return "auto";
  try {
    const norm = typeof normalizeLangCode === "function" ? normalizeLangCode(raw) : raw;
    return norm || fallback;
  } catch {
    return raw || fallback;
  }
}

function applyLegacyMigration(src, target) {
  if (!src || typeof src !== "object") return;
  // v1.0 密钥迁移
  if (!target.secret_deeplfree && !target.secret_deeplpro && typeof src.deeplKey === "string" && src.deeplKey.trim()) {
    const k = src.deeplKey.trim();
    if (k.endsWith(":fx") || (typeof src.deeplEndpoint === "string" && src.deeplEndpoint.includes("api-free"))) {
      target.secret_deeplfree = k;
    } else {
      target.secret_deeplpro = k;
    }
  }
  if (typeof src.deeplEndpoint === "string" && src.deeplEndpoint.trim() && !src.deeplProEndpoint) {
    const ep = src.deeplEndpoint.trim();
    if (!ep.includes("api-free.deepl.com")) {
      target.deeplProEndpoint = ep.endsWith("/v2/translate") ? ep : `${ep.replace(/\/+$/, "")}/v2/translate`;
    }
  }
  if (!target.secret_microsoft && typeof src.microsoftKey === "string" && src.microsoftKey.trim()) {
    const mk = src.microsoftKey.trim();
    const mr = typeof src.microsoftRegion === "string" ? src.microsoftRegion.trim() : "";
    target.secret_microsoft = mr && !mk.includes("#") ? `${mk}#${mr}` : mk;
  }
  if (!target.secret_chatgpt && typeof src.openaiKey === "string" && src.openaiKey.trim()) {
    target.secret_chatgpt = src.openaiKey.trim();
  }
  if (!src.chatgptEndpoint && typeof src.openaiEndpoint === "string" && src.openaiEndpoint.trim()) {
    target.chatgptEndpoint = src.openaiEndpoint.trim();
  }
  if (!src.chatgptModel && typeof src.openaiModel === "string" && src.openaiModel.trim()) {
    target.chatgptModel = src.openaiModel.trim();
  }
  if (!src.chatgptPrompt && typeof src.openaiPrompt === "string" && src.openaiPrompt.trim()) {
    target.chatgptPrompt = src.openaiPrompt.trim();
    target.chatgptPromptPreset = "custom";
  }
  if (!target.secret_baidu && typeof src.baiduKey === "string" && src.baiduKey.trim()) {
    target.secret_baidu = src.baiduKey.trim();
  }
  // v1.0 行为项迁移
  if (src.noteInsertMode === undefined && src.noteReplaceRaw === true) {
    target.noteInsertMode = "replace";
  }
  if (src.hideUnconfiguredServices === undefined && typeof src.showUnconfigured === "boolean") {
    target.hideUnconfiguredServices = !src.showUnconfigured;
  }
}

/**
 * 归一化原始配置对象：补全智能默认值、迁移 v1.0 字段、强类型清洗与边界夹紧。
 */
export function normalizeSettings(raw, ctx) {
  const src = raw && typeof raw === "object" ? raw : {};
  const base = computeContextualDefaults(ctx);
  const out = { ...base };

  // 复制合法键
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (src[key] !== undefined && src[key] !== null) {
      out[key] = src[key];
    }
  }
  // 兼容额外的 secret_* 动态键
  for (const [key, val] of Object.entries(src)) {
    if (key.startsWith(SECRET_KEY_PREFIX) && val !== undefined && val !== null) {
      out[key] = String(val).trim();
    }
  }

  applyLegacyMigration(src, out);

  // Boolean 字段强归一
  const boolKeys = [
    "autoTranslate",
    "enablePopup",
    "hidePopupTextarea",
    "enableDict",
    "dictProgressiveDisclosure",
    "showPlayBtn",
    "autoPlay",
    "enableNote",
    "protectMarkdown",
    "mergeLineBreaks",
    "enablePdfAdapter",
    "concatKey",
    "attachDocContext",
    "llmStream",
    "sponsorReminder",
    "hideUnconfiguredServices",
    "cnkiUseSplit",
    "mtranserverV3",
    "reverseOrder",
    "showSidebarRaw",
    "showSidebarEngine",
    "showSidebarLanguage",
    "showSidebarSettings",
    "showSidebarConcat",
    "showSidebarCopy",
    "keepPopupSize",
    "stripEmptyLines",
  ];
  for (const k of boolKeys) {
    out[k] = Boolean(out[k]);
  }

  // 数值与枚举清洗
  out.fontSize = clampInt(out.fontSize, MIN_FONT_SIZE, MAX_FONT_SIZE, DEFAULT_SETTINGS.fontSize);
  out.lineHeight = normalizeLineHeight(out.lineHeight);
  out.cacheSize = clampInt(out.cacheSize, 0, MAX_CACHE_SIZE, DEFAULT_SETTINGS.cacheSize);
  out.cacheTtlDays = clampInt(out.cacheTtlDays, 0, 3650, DEFAULT_SETTINGS.cacheTtlDays);
  out.historySize = clampInt(out.historySize, 0, 500, DEFAULT_SETTINGS.historySize);
  out.potPort = clampInt(out.potPort, 1, 65535, DEFAULT_SETTINGS.potPort);
  out.claudeMaxTokens = clampInt(out.claudeMaxTokens, 256, 32768, DEFAULT_SETTINGS.claudeMaxTokens);

  if (!NOTE_INSERT_MODES.includes(out.noteInsertMode)) {
    out.noteInsertMode = DEFAULT_SETTINGS.noteInsertMode;
  }
  if (!SELECTION_TRIGGER_MODES.includes(out.selectionTriggerMode)) {
    out.selectionTriggerMode = DEFAULT_SETTINGS.selectionTriggerMode;
  }
  if (!TRIGGER_ICON_BEHAVIORS.includes(out.triggerIconBehavior)) {
    out.triggerIconBehavior = DEFAULT_SETTINGS.triggerIconBehavior;
  }
  if (!TRIGGER_MODIFIERS.includes(out.triggerModifier)) {
    out.triggerModifier = DEFAULT_SETTINGS.triggerModifier;
  }

  out.sourceLanguage = safeNormalizeLang(out.sourceLanguage, "auto");
  const normTarget = safeNormalizeLang(out.targetLanguage, base.targetLanguage);
  out.targetLanguage = normTarget === "auto" ? base.targetLanguage : normTarget;
  const rawSecond = String(src.secondTargetLanguage !== undefined ? src.secondTargetLanguage : base.secondTargetLanguage ?? "").trim();
  if (!rawSecond) {
    out.secondTargetLanguage = "";
  } else {
    const normSecond = safeNormalizeLang(rawSecond, "");
    out.secondTargetLanguage = normSecond === "auto" ? "" : normSecond;
  }

  out.translateService = String(out.translateService || base.translateService).trim() || base.translateService;
  out.dictService = String(out.dictService || base.dictService).trim() || base.dictService;
  out.configService = String(out.configService || DEFAULT_SETTINGS.configService).trim() || DEFAULT_SETTINGS.configService;

  out.fallbackServices = toStringList(
    src.fallbackServices !== undefined ? src.fallbackServices : base.fallbackServices,
    base.fallbackServices
  );
  out.disabledServices = toStringList(
    src.disabledServices !== undefined ? src.disabledServices : base.disabledServices,
    base.disabledServices
  );
  out.extraServices = toStringList(
    src.extraServices !== undefined ? src.extraServices : base.extraServices,
    base.extraServices
  );

  // LLM 温度与自定义名称限制
  for (const prefix of ["chatgpt", "azuregpt", "claude", "gemini", "customgpt1", "customgpt2", "customgpt3"]) {
    const tk = `${prefix}Temperature`;
    if (tk in out) out[tk] = normalizeTemp(out[tk], DEFAULT_SETTINGS[tk]);
  }
  for (const n of [1, 2, 3]) {
    const nk = `customgpt${n}Name`;
    out[nk] = String(out[nk] ?? "").trim().slice(0, 20);
    const fk = `customgpt${n}ApiFormat`;
    if (out[fk] !== "openai" && out[fk] !== "anthropic") {
      out[fk] = "openai";
    }
  }

  // 字符串字段清洗
  const trimKeys = [
    "googleEndpoint",
    "googleapiEndpoint",
    "mymemoryEmail",
    "deeplxEndpoint",
    "deeplcustomEndpoint",
    "libretranslateEndpoint",
    "mtranserverEndpoint",
    "nllbApiEndpoint",
    "nllbServeEndpoint",
    "youdaozhiyunllmEndpoint",
    "tencentProjectId",
    "tencentTermRepoIDList",
    "tencentSentRepoIDList",
    "aliyunScene",
    "qwenmtEndpoint",
    "qwenmtModel",
    "qwenmtDomains",
    "niutransEndpoint",
    "niutransDictNo",
    "niutransMemoryNo",
    "deeplProEndpoint",
    "microsoftRegion",
    "chatgptEndpoint",
    "chatgptModel",
    "azuregptEndpoint",
    "azuregptModel",
    "azuregptApiVersion",
    "claudeEndpoint",
    "claudeModel",
    "geminiEndpoint",
    "customgpt1Endpoint",
    "customgpt1Model",
    "customgpt2Endpoint",
    "customgpt2Model",
    "customgpt3Endpoint",
    "customgpt3Model",
    "disabledLanguages",
    "resultRegex",
    "hotkeyTranslate",
    "hotkeyPanel",
    "hotkeyStandalone",
  ];
  for (const k of trimKeys) {
    out[k] = String(out[k] ?? "").trim();
  }
  out.noteTemplate = String(out.noteTemplate ?? DEFAULT_SETTINGS.noteTemplate);
  out.splitChar = String(out.splitChar ?? DEFAULT_SETTINGS.splitChar);
  out.cnkiRegex = String(out.cnkiRegex ?? DEFAULT_SETTINGS.cnkiRegex);

  // 所有密钥保证为 trimmed string
  for (const sk of SECRET_KEYS) {
    out[sk] = String(out[sk] ?? "").trim();
  }

  return out;
}

/**
 * 导出全部已配置的密钥为可读 JSON（供密钥批量管理弹窗使用）
 */
export function exportSecretsJson(settings) {
  const src = settings && typeof settings === "object" ? settings : {};
  const exported = {};
  const keys = new Set(SECRET_KEYS);
  for (const k of Object.keys(src)) {
    if (k.startsWith(SECRET_KEY_PREFIX)) keys.add(k);
  }
  for (const key of keys) {
    const val = String(src[key] ?? "").trim();
    if (val) {
      const serviceId = key.slice(SECRET_KEY_PREFIX.length);
      exported[serviceId] = val;
    }
  }
  return JSON.stringify(exported, null, 2);
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * 解析用户粘贴的密钥 JSON，返回 `{ secret_<id>: string }` 补丁对象。
 * 支持键名为 `<serviceId>` 或 `secret_<serviceId>`；空串/null 代表清除对应密钥。
 */
export function parseSecretsJson(jsonStr) {
  if (typeof jsonStr !== "string" || !jsonStr.trim()) {
    throw new Error("Secrets JSON must be a non-empty JSON object");
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err?.message || String(err)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Secrets JSON must be a plain object mapping service ID to secret");
  }
  const patch = Object.create(null);
  for (const [rawKey, rawVal] of Object.entries(parsed)) {
    const trimmedKey = String(rawKey || "").trim();
    if (!trimmedKey || FORBIDDEN_KEYS.has(trimmedKey)) continue;
    const serviceId = trimmedKey.startsWith(SECRET_KEY_PREFIX)
      ? trimmedKey.slice(SECRET_KEY_PREFIX.length)
      : trimmedKey;
    if (!serviceId || FORBIDDEN_KEYS.has(serviceId) || !/^[a-z0-9][a-z0-9_-]*$/i.test(serviceId)) {
      throw new Error(`Invalid service ID in secrets JSON: "${rawKey}"`);
    }
    if (rawVal !== null && rawVal !== undefined && typeof rawVal !== "string") {
      throw new Error(`Secret value for "${serviceId}" must be a string`);
    }
    patch[`${SECRET_KEY_PREFIX}${serviceId}`] = rawVal == null ? "" : rawVal.trim();
  }
  return { ...patch };
}

/**
 * 首次加载时把缺失的非密钥智能默认值写回 ctx.settings，
 * 避免读取配置时缺失默认布尔开关。
 */
export async function hydrateDefaultSettings(ctx) {
  let stored = {};
  try {
    stored = (await ctx?.settings?.get?.()) || {};
  } catch {
    stored = {};
  }
  const normalized = normalizeSettings(stored, ctx);

  if (ctx?.settings?.set) {
    const missingPatch = {};
    let hasChanges = false;
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      if (key.startsWith(SECRET_KEY_PREFIX)) {
        // 仅在发生 v1.0 密钥迁移且新密钥尚为空时回写，不主动写入空串触发 keyring_delete
        if (!stored[key] && normalized[key]) {
          missingPatch[key] = normalized[key];
          hasChanges = true;
        }
        continue;
      }
      if (stored[key] === undefined) {
        missingPatch[key] = normalized[key];
        hasChanges = true;
      }
    }
    if (hasChanges) {
      try {
        await ctx.settings.set(missingPatch);
      } catch {
        // 写失败不影响内存归一化结果
      }
    }
  }
  return normalized;
}

export const HIDDEN_KEYRING_SENTINEL = "__mzt_keyring_registry__";

/**
 * 构建极简 Morz 原生插件设置页 Schema：
 * 1. Morz「设置 → 插件 → 墨译」页仅展示 4 个统一入口按钮（直达分标签设置中心 / 密钥管理 / 帮助 / 支持），
 *    彻底消除与墨译新版设置中心重复的旧版单列表单；
 * 2. 同时向 Morz SDK 登记全部 29 个 `type: "password", secret: true` 字段（通过 showIf 隐身，零表单冗余），
 *    保证 `ctx.settings.get/set` 始终把 API 密钥安全路由至系统钥匙串（Windows 凭据管理器 / macOS Keychain），
 *    老用户已保存的密钥无缝继承、永不明文落盘或误同步。
 */
export function buildSettingsSchema(ctx, i18n, actions = {}) {
  const isZh = typeof i18n?.isZh === "function" ? i18n.isZh() : resolveUiLang(ctx).startsWith("zh");
  const L = (key, zh, en) => {
    try {
      const v = i18n?.t?.(key);
      if (v && v !== key) return v;
    } catch {
      // 忽略并走内置双语兜底
    }
    return isZh ? zh : en;
  };
  const notify = (msg, kind = "info") => {
    notifyPlugin(ctx, msg, { kind, timeout: kind === "error" ? 6000 : 3500 });
  };

  // 29 项系统钥匙串密钥声明（必须保留在 defineSchema 中供 Morz 识别密钥路由，但在宿主单列页中通过 showIf 彻底隐藏）
  const hiddenSecretFields = SECRET_SERVICE_IDS.map((id) => {
    const pair = SECRET_LABELS[id];
    const label = pair ? (isZh ? pair[0] : pair[1]) : `${id} API Key`;
    return {
      key: `${SECRET_KEY_PREFIX}${id}`,
      label,
      type: "password",
      secret: true,
      showIf: { key: "openSettingsCenter", equals: HIDDEN_KEYRING_SENTINEL },
    };
  });

  return [
    {
      key: "openSettingsCenter",
      label: L("set.openSettingsCenter", "墨译 · 统一设置中心", "InkTrans Settings Center"),
      type: "button",
      value: L("btn.openSettingsCenter", "打开墨译设置中心 ⚙️", "Open InkTrans Settings ⚙️"),
      help: L(
        "set.openSettingsCenterHelp",
        "全部配置（48 引擎与密钥、防打扰划词触发、长效缓存管理、外观字号与快捷键）均已整合至墨译分标签设置中心，支持「应用」不关窗与未保存改动提醒。",
        "All settings (48 engines & keys, selection triggers, long-term cache, UI & shortcuts) are unified in InkTrans's tabbed Settings Center with Apply-without-closing and unsaved-changes protection."
      ),
      action: async () => {
        try {
          await (actions.openSettingsCenter || actions.openSettings || actions.onOpenSettings)?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    {
      key: "openKeyManager",
      label: L("set.openKeyManager", "服务密钥管理", "Service API Keys"),
      type: "button",
      value: L("btn.openKeyManager", "批量管理全部服务密钥", "Manage All Service Keys"),
      help: L(
        "set.openKeyManagerHelp",
        "可视化配置或通过 JSON 批量导入/导出多引擎密钥，所有密钥均由 Morz 系统钥匙串加密保存，不参与云端同步。",
        "Visually edit or batch import/export keys as JSON. All keys are stored securely in the OS keychain and never synced."
      ),
      action: async () => {
        try {
          await actions.openKeyManager?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    {
      key: "openHelp",
      label: L("set.openHelp", "新手指南与帮助", "Help & Quick Start"),
      type: "button",
      value: L("btn.openHelp", "打开使用帮助与新手指南", "Open User Guide & Help"),
      help: L(
        "set.openHelpHelp",
        "查看免密钥开箱用法、PDF/表格/TXT 划词技巧、悬浮图标与修饰键防打扰模式、Ctrl+滚轮调字号与常见问题。",
        "View free-engine quick start, PDF/table/TXT tips, trigger modes, Ctrl+Wheel font zoom, and FAQ."
      ),
      action: async () => {
        try {
          await (actions.openHelp || actions.onOpenHelp)?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    {
      key: "supportAuthor",
      label: L("set.supportAuthor", "支持墨译 (InkTrans)", "Support InkTrans"),
      type: "button",
      value: L("btn.supportAuthor", "支持与赞助 ☕", "Support & Sponsor ☕"),
      help: L(
        "set.supportAuthorHelp",
        "墨译完全免费开源、纯本地运行且无广告，欢迎请作者喝杯咖啡或给项目点个 Star。",
        "InkTrans is free, open-source, local-only, and ad-free. Buy the author a coffee or star the repo."
      ),
      action: async () => {
        try {
          await (actions.openSupport || actions.onOpenSupport)?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    ...hiddenSecretFields,
  ];
}
