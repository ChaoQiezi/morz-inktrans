import { LANGS, normalizeLangCode } from "./languages.js";
import {
  SERVICE_LIST,
  SENTENCE_SERVICES,
  DICT_SERVICES,
  getServiceDisplayName,
} from "../services/index.js";
import { getServiceConsoleInfo, openExternalUrl } from "./service-links.js";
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

export const NOTE_INSERT_MODES = ["append", "blockquote", "callout", "replace", "custom"];

export const SELECTION_TRIGGER_MODES = ["auto", "icon", "modifier", "manual"];
export const TRIGGER_ICON_BEHAVIORS = ["hover", "click"];
export const TRIGGER_MODIFIERS = ["alt", "ctrl", "shift"];

export const LINE_HEIGHT_OPTIONS = ["1.2", "1.35", "1.5", "1.65", "1.8", "2.0"];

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

const TENCENT_REGIONS = [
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

const BAIDU_FIELD_DOMAINS = [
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

const YOUDAO_DOMAINS = [
  ["general", "通用 (general)", "General"],
  ["computers", "计算机 (computers)", "Computers"],
  ["medicine", "医学 (medicine)", "Medicine"],
  ["finance", "金融经济 (finance)", "Finance"],
  ["game", "游戏 (game)", "Gaming"],
];

const DEEPL_FORMALITIES = [
  ["default", "默认 (default)", "Default"],
  ["more", "正式 (more)", "More formal"],
  ["less", "口语 (less)", "Less formal"],
  ["prefer_more", "优先正式 (prefer_more)", "Prefer more formal"],
  ["prefer_less", "优先口语 (prefer_less)", "Prefer less formal"],
];

const THINKING_LEVELS = [
  ["default", "默认（不传参数）", "Default (omit)"],
  ["off", "关闭思考", "Off"],
  ["low", "低 (low)", "Low"],
  ["medium", "中 (medium)", "Medium"],
  ["high", "高 (high)", "High"],
];

// 基础静态服务兜底目录（仅在 SERVICE_LIST 尚未加载或被单测 mock 为空时使用）
const FALLBACK_SERVICE_CATALOG = [
  ["bing", "sentence", "必应", "Bing", 0],
  ["cnki", "sentence", "CNKI 学术", "CNKI", 0],
  ["deeplx", "sentence", "DeepLX", "DeepLX", 0],
  ["google", "sentence", "Google", "Google", 0],
  ["googleapi", "sentence", "Google (API)", "Google (API)", 0],
  ["haici", "sentence", "海词", "Haici", 0],
  ["huoshanweb", "sentence", "火山网页版", "Volcengine Web", 0],
  ["iciba", "sentence", "金山词霸", "iCIBA", 0],
  ["mymemory", "sentence", "MyMemory", "MyMemory", 0],
  ["tencenttransmart", "sentence", "腾讯 TranSmart", "Tencent Transmart", 0],
  ["youdao", "sentence", "有道免费", "Youdao Free", 0],
  ["deeplcustom", "sentence", "DeepLX (API)📍", "DeepLX (API)📍", 1],
  ["libretranslate", "sentence", "LibreTranslate📍", "LibreTranslate📍", 1],
  ["mtranserver", "sentence", "MTranServer📍", "MTranServer📍", 1],
  ["nllb", "sentence", "NLLB📍", "NLLB📍", 1],
  ["pot", "sentence", "Pot📍", "Pot📍", 1],
  ["aliyun", "sentence", "阿里云🗝️", "Aliyun🗝️", 2],
  ["azuregpt", "sentence", "AzureGPT🗝️", "AzureGPT🗝️", 2],
  ["baidu", "sentence", "百度🗝️", "Baidu🗝️", 2],
  ["baidufield", "sentence", "百度垂直领域🗝️", "Baidu Field🗝️", 2],
  ["caiyun", "sentence", "彩云小译🗝️", "Caiyun🗝️", 2],
  ["chatgpt", "sentence", "ChatGPT🗝️", "ChatGPT🗝️", 2],
  ["claude", "sentence", "Claude🗝️", "Claude🗝️", 2],
  ["deeplfree", "sentence", "DeepL (免费)🗝️", "DeepL (Free)🗝️", 2],
  ["deeplpro", "sentence", "DeepL (Pro)🗝️", "DeepL (Pro)🗝️", 2],
  ["gemini", "sentence", "Gemini🗝️", "Gemini🗝️", 2],
  ["huoshan", "sentence", "火山翻译 API🗝️", "Volcengine API🗝️", 2],
  ["microsoft", "sentence", "微软翻译🗝️", "Microsoft🗝️", 2],
  ["niutranspro", "sentence", "小牛翻译🗝️", "NiuTrans🗝️", 2],
  ["openl", "sentence", "OpenL🗝️", "OpenL🗝️", 2],
  ["qwenmt", "sentence", "Qwen-MT🗝️", "Qwen-MT🗝️", 2],
  ["tencent", "sentence", "腾讯云 TMT🗝️", "Tencent TMT🗝️", 2],
  ["wordstalk", "sentence", "WordsTalk 学术🗝️", "WordsTalk Academic🗝️", 2],
  ["xftrans", "sentence", "讯飞翻译🗝️", "iFlytek🗝️", 2],
  ["youdaozhiyun", "sentence", "有道智云🗝️", "Youdao Zhiyun🗝️", 2],
  ["youdaozhiyunllm", "sentence", "有道子曰大模型🗝️", "Youdao LLM🗝️", 2],
  ["customgpt1", "sentence", "自定义 GPT 1🗝️", "Custom GPT 1🗝️", 3],
  ["customgpt2", "sentence", "自定义 GPT 2🗝️", "Custom GPT 2🗝️", 3],
  ["customgpt3", "sentence", "自定义 GPT 3🗝️", "Custom GPT 3🗝️", 3],
  ["bingdict", "word", "必应词典🔊", "Bing Dict🔊", 0],
  ["cambridgedict", "word", "剑桥词典🔊", "Cambridge Dict🔊", 0],
  ["collinsdict", "word", "科林斯词典🔊", "Collins Dict🔊", 0],
  ["freedictionaryapi", "word", "Free Dictionary🔊", "Free Dictionary🔊", 0],
  ["gramotadict", "word", "Gramota.ru", "Gramota.ru", 0],
  ["haicidict", "word", "海词词典🔊", "Haici Dict🔊", 0],
  ["llmdict", "word", "LLM 智能词典🗝️", "LLM Dict🗝️", 2],
  ["webliodict", "word", "Weblio 词典", "Weblio Dict", 0],
  ["youdaodict", "word", "有道词典🔊", "Youdao Dict🔊", 0],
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

  // ── 高级 ──
  stripEmptyLines: false,
  disabledLanguages: "zh,zh-CN,zh-Hans,中文",
  resultRegex: "",
  splitChar: "🔤",
  extraServices: ["bing", "huoshanweb"],
  cacheSize: 300,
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
  out.fontSize = clampInt(out.fontSize, 10, 28, DEFAULT_SETTINGS.fontSize);
  out.lineHeight = normalizeLineHeight(out.lineHeight);
  out.cacheSize = clampInt(out.cacheSize, 0, 5000, DEFAULT_SETTINGS.cacheSize);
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
 * 避免 Morz 设置页表单把默认开启的 boolean 渲染为未勾选。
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

function getCatalogOptions(type, settings, i18n, isZh) {
  const list =
    type === "sentence"
      ? Array.isArray(SENTENCE_SERVICES) && SENTENCE_SERVICES.length
        ? SENTENCE_SERVICES
        : null
      : type === "word"
        ? Array.isArray(DICT_SERVICES) && DICT_SERVICES.length
          ? DICT_SERVICES
          : null
        : Array.isArray(SERVICE_LIST) && SERVICE_LIST.length
          ? SERVICE_LIST
          : null;

  if (list) {
    return list.map((svc) => {
      let label;
      try {
        label = typeof getServiceDisplayName === "function"
          ? getServiceDisplayName(svc, settings, i18n)
          : isZh
            ? svc.nameZh || svc.id
            : svc.nameEn || svc.id;
      } catch {
        label = isZh ? svc.nameZh || svc.id : svc.nameEn || svc.id;
      }
      return [svc.id, label];
    });
  }

  return FALLBACK_SERVICE_CATALOG.filter((item) => !type || item[1] === type).map(([id, , zh, en]) => {
    if (id.startsWith("customgpt") && settings) {
      const customName = String(settings[`${id}Name`] || "").trim();
      if (customName) return [id, `${customName}🗝️`];
    }
    return [id, isZh ? zh : en];
  });
}

function getLanguageOptions(withAuto, isZh, L) {
  const items = Array.isArray(LANGS) && LANGS.length
    ? LANGS.filter((lang) => lang && lang.code !== "auto").map((lang) => [
        lang.code,
        isZh ? lang.name || lang.enName || lang.code : lang.enName || lang.name || lang.code,
      ])
    : [
        ["zh-Hans", isZh ? "简体中文" : "Chinese (Simplified)"],
        ["zh-Hant", isZh ? "繁体中文" : "Chinese (Traditional)"],
        ["en", isZh ? "英语" : "English"],
        ["ja", isZh ? "日语" : "Japanese"],
        ["ko", isZh ? "韩语" : "Korean"],
        ["fr", isZh ? "法语" : "French"],
        ["de", isZh ? "德语" : "German"],
        ["es", isZh ? "西班牙语" : "Spanish"],
        ["ru", isZh ? "俄语" : "Russian"],
      ];
  return withAuto ? [["auto", L("lang.auto", "自动检测", "Auto detect")], ...items] : items;
}

/**
 * 构建完整 Morz SDK v1.19 设置表单 Schema：
 * 充分利用 9 种控件、showIf 动态显隐、help 提示、advanced 收纳与 button 实时动作。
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
  const liveSettings = (typeof actions.getSettings === "function" ? actions.getSettings() : null) || DEFAULT_SETTINGS;

  const sentenceOpts = getCatalogOptions("sentence", liveSettings, i18n, isZh);
  const dictOpts = getCatalogOptions("word", liveSettings, i18n, isZh);
  const allServiceOpts = getCatalogOptions(null, liveSettings, i18n, isZh);
  const srcLangOpts = getLanguageOptions(true, isZh, L);
  const dstLangOpts = getLanguageOptions(false, isZh, L);

  const thinkingOpts = THINKING_LEVELS.map(([v, zh, en]) => [v, isZh ? zh : en]);
  const promptPresetOpts = [
    ["academic", L("preset.academic", "学术论文翻译（默认）", "Academic translation (default)")],
    ["general", L("preset.general", "通用自然翻译", "General fluent")],
    ["literal", L("preset.literal", "忠实直译", "Literal")],
    ["polish", L("preset.polish", "学术润色翻译", "Academic polish")],
    ["custom", L("preset.custom", "使用下方自定义 Prompt", "Use custom prompt below")],
  ];

  const secretField = (id, labelZh, labelEn, placeholder, helpZh, helpEn, controlKey = "translateService") => ({
    key: `${SECRET_KEY_PREFIX}${id}`,
    label: L(`set.secret.${id}`, labelZh, labelEn),
    type: "password",
    secret: true,
    placeholder: placeholder || "",
    help: L(`set.secretHelp.${id}`, helpZh, helpEn),
    showIf: { key: controlKey, equals: id },
  });

  const buildLlmFields = (prefix, { endpointPlaceholder, modelPlaceholder, isAzure, isClaude, isGemini, isCustom }) => {
    const showIf = { key: "translateService", equals: prefix };
    const fields = [];
    if (isCustom) {
      fields.push(
        {
          key: `${prefix}Name`,
          label: L(`set.${prefix}Name`, "自定义显示名称", "Custom display name"),
          type: "text",
          placeholder: isZh ? "例如：DeepSeek / 本地 Ollama（≤20字）" : "e.g. DeepSeek / Local Ollama (<=20 chars)",
          help: L("set.customNameHelp", "用于在服务下拉与对比列中区分不同自定义模型（最多 20 字符）。", "Display name shown in selectors and comparison columns (max 20 chars)."),
          showIf,
        },
        {
          key: `${prefix}ApiFormat`,
          label: L(`set.${prefix}ApiFormat`, "API 协议格式", "API format"),
          type: "select",
          options: [
            ["openai", "OpenAI / Ollama"],
            ["anthropic", "Anthropic Messages"],
          ],
          help: L("set.apiFormatHelp", "支持 OpenAI Chat/Responses、Ollama /api/chat 或 Anthropic Messages 协议。", "Supports OpenAI Chat/Responses, Ollama /api/chat, or Anthropic Messages API."),
          showIf,
        }
      );
    }
    fields.push({
      key: `${prefix}Endpoint`,
      label: L(`set.${prefix}Endpoint`, "接口端点 (Endpoint)", "Endpoint URL"),
      type: "text",
      placeholder: endpointPlaceholder,
      help: isGemini
        ? L("set.geminiEndpointHelp", "包含模型名，例如 https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite", "Include model path, e.g. .../v1beta/models/gemini-2.5-flash-lite")
        : L("set.llmEndpointHelp", "可直接填 Base URL（自动补全路径）或完整接口 URL。", "Paste a base URL (auto-completed) or full API endpoint URL."),
      showIf,
    });
    if (!isGemini) {
      fields.push({
        key: `${prefix}Model`,
        label: isAzure
          ? L("set.azureModel", "部署名称 (Deployment)", "Deployment name")
          : L(`set.${prefix}Model`, "模型名称 (Model)", "Model"),
        type: "text",
        placeholder: modelPlaceholder,
        showIf,
      });
    }
    if (isAzure) {
      fields.push({
        key: "azuregptApiVersion",
        label: L("set.azureApiVersion", "API 版本 (api-version)", "API version"),
        type: "text",
        placeholder: "2024-06-01",
        showIf,
      });
    }
    fields.push({
      key: `${prefix}Temperature`,
      label: L(`set.${prefix}Temperature`, "采样温度 (Temperature)", "Temperature"),
      type: "text",
      placeholder: "0.3",
      help: L("set.tempHelp", "范围 0–2，翻译推荐 0.1–0.5；Claude 4.7+ 等不支持温度的模型会自动省略。", "Range 0-2; 0.1-0.5 recommended for translation."),
      showIf,
    });
    if (isClaude) {
      fields.push({
        key: "claudeMaxTokens",
        label: L("set.claudeMaxTokens", "最大输出 Token (max_tokens)", "Max output tokens"),
        type: "number",
        min: 256,
        max: 32768,
        showIf,
      });
    }
    fields.push(
      {
        key: `${prefix}ThinkingLevel`,
        label: L(`set.${prefix}ThinkingLevel`, "思考深度 (Thinking Level)", "Thinking level"),
        type: "select",
        options: thinkingOpts,
        help: L("set.thinkingHelp", "自动适配 OpenAI/OpenRouter/DeepSeek/DashScope/Claude/Gemini 思考参数；关闭可提速省 Token。", "Adapts reasoning parameters per provider; set Off for faster, cheaper translation."),
        showIf,
      },
      {
        key: `${prefix}PromptPreset`,
        label: L(`set.${prefix}PromptPreset`, "提示词预设 (Prompt)", "Prompt preset"),
        type: "select",
        options: promptPresetOpts,
        showIf,
      },
      {
        key: `${prefix}Prompt`,
        label: L(`set.${prefix}Prompt`, "自定义提示词 (Custom Prompt)", "Custom prompt"),
        type: "textarea",
        rows: 4,
        placeholder: LLM_PROMPT_PRESETS.academic,
        help: L("set.promptHelp", "选择「使用下方自定义 Prompt」或填写非空内容时生效；支持 ${langFrom}、${langTo}、${sourceText} 占位符。", "Supports ${langFrom}, ${langTo}, and ${sourceText} placeholders."),
        showIf,
      },
      {
        key: `${prefix}CustomParams`,
        label: L(`set.${prefix}CustomParams`, "自定义请求体参数 (JSON)", "Custom body params (JSON)"),
        type: "textarea",
        rows: 2,
        placeholder: '{"top_p": 0.9}',
        help: L("set.customParamsHelp", "附加到请求 JSON 的额外字段（受保护字段如 model/messages 不会被覆盖）。", "Extra JSON fields merged into request body."),
        showIf,
      },
      {
        key: `${prefix}CustomHeaders`,
        label: L(`set.${prefix}CustomHeaders`, "自定义请求头 (JSON)", "Custom headers (JSON)"),
        type: "textarea",
        rows: 2,
        placeholder: '{"X-Title": "Morz Translate"}',
        help: L("set.customHeadersHelp", "附加 HTTP 请求头（鉴权与 Content-Type 头受保护不会被覆盖）。", "Extra HTTP headers as a JSON object."),
        showIf,
      }
    );
    return fields;
  };

  const notify = (msg, kind = "info") => {
    notifyPlugin(ctx, msg, { kind, timeout: kind === "error" ? 6000 : 3500 });
  };

  const generalFields = [
    // ════════════════════════ 2. 通用交互 ════════════════════════
    {
      key: "autoTranslate",
      label: L("set.autoTranslate", "自动翻译选中内容", "Automatically translate selection"),
      type: "boolean",
      help: L("set.autoTranslateHelp", "关闭后，选中文本仅在弹窗/面板中显示「翻译」按钮，需手动点击触发。", "When off, selecting text only shows a manual Translate button."),
    },
    {
      key: "enablePopup",
      label: L("set.enablePopup", "划词时显示翻译弹窗", "Show pop-up on selection"),
      type: "boolean",
    },
    {
      key: "selectionTriggerMode",
      label: L("set.selectionTriggerMode", "划词触发方式", "Selection trigger mode"),
      type: "select",
      options: [
        ["auto", L("set.triggerAuto", "划词立即弹出（默认）", "Auto pop-up immediately")],
        ["icon", L("set.triggerIcon", "选区旁显示悬浮图标（悬停/点击触发）", "Floating icon beside selection (hover/click)")],
        ["modifier", L("set.triggerModifier", "按住/轻按修饰键才触发（防打扰）", "Modifier key trigger (non-intrusive)")],
        ["manual", L("set.triggerManual", "仅手动触发（快捷键 / 右键 / 命令）", "Manual only (hotkey / menu / command)")],
      ],
      help: L(
        "set.selectionTriggerModeHelp",
        "不希望每次划词都被弹窗打扰时，推荐使用「悬浮图标」或「修饰键触发」。",
        "Use Floating Icon or Modifier Key mode to avoid pop-ups interrupting normal editing."
      ),
      showIf: { key: "enablePopup", equals: "true" },
    },
    {
      key: "triggerIconBehavior",
      label: L("set.triggerIconBehavior", "悬浮图标激活方式", "Floating icon activation"),
      type: "select",
      options: [
        ["hover", L("set.triggerIconHover", "光标悬停即展开（也支持点击）", "Hover to open (click also works)")],
        ["click", L("set.triggerIconClick", "仅点击图标展开", "Click only")],
      ],
      help: L(
        "set.triggerIconBehaviorHelp",
        "选区右侧出现轻巧墨点图标，光标轻停 160ms 自动打开翻译小窗，避免误触。",
        "A compact badge appears beside your selection; brief hover (160ms) or click opens translation."
      ),
      showIf: { key: "selectionTriggerMode", equals: "icon" },
    },
    {
      key: "triggerModifier",
      label: L("set.triggerModifier", "划词触发修饰键", "Trigger modifier key"),
      type: "select",
      options: [
        ["alt", L("set.modAlt", "Alt / Option（推荐，不与多光标/复制冲突）", "Alt / Option (recommended, conflict-free)")],
        ["ctrl", L("set.modCtrl", "Ctrl / ⌘（划词松手按住或选后单敲，不干扰 Ctrl+C）", "Ctrl / Cmd (hold at release or tap alone)")],
        ["shift", L("set.modShift", "Shift（划词松手按住或选后单敲）", "Shift (hold at release or tap alone)")],
      ],
      help: L(
        "set.triggerModifierHelp",
        "支持两种零冲突用法：① 划选结束松手时按住该键；② 正常划选后单独轻按一下该键（组合键如 Ctrl+C 绝不误触）。",
        "Hold the modifier as you finish selecting, or select normally then tap the modifier key alone (combos like Ctrl+C are ignored)."
      ),
      showIf: { key: "selectionTriggerMode", equals: "modifier" },
    },
    {
      key: "hidePopupTextarea",
      label: L("set.hidePopupTextarea", "精简弹窗（隐藏译文区，仅留操作按钮）", "Compact pop-up (hide translation text area)"),
      type: "boolean",
      help: L("set.hidePopupTextareaHelp", "适合习惯在右侧栏查看译文、仅用弹窗触发朗读/加入笔记的用户。", "Useful if you prefer reading translations in the side panel."),
      showIf: { key: "enablePopup", equals: "true" },
    },
    {
      key: "enableDict",
      label: L("set.enableDict", "单词自动使用词典服务", "Use dictionary for single words"),
      type: "boolean",
      help: L("set.enableDictHelp", "选中单个单词时优先查词典（含音标/词性/例句），无结果时自动回退句子翻译。", "Routes single words to the dictionary service with automatic sentence fallback."),
    },
    {
      key: "dictProgressiveDisclosure",
      label: L("set.dictProgressiveDisclosure", "词典弹窗层层递进展示（先看核心释义）", "Progressive dictionary cards (summary first)"),
      type: "boolean",
      help: L(
        "set.dictProgressiveDisclosureHelp",
        "开启后查词默认仅展示音标与核心释义，保持小巧不遮挡正文；点击底部胶囊按需逐层展开词形、同义词、短语与例句。",
        "Shows phonetics and core meanings first to keep pop-ups compact; expand forms, synonyms, phrases, and examples on demand."
      ),
      showIf: { key: "enableDict", equals: "true" },
    },
    {
      key: "showPlayBtn",
      label: L("set.showPlayBtn", "显示发音与朗读按钮 🔊", "Show pronunciation & TTS buttons 🔊"),
      type: "boolean",
    },
    {
      key: "autoPlay",
      label: L("set.autoPlay", "查词时自动播放首个发音", "Auto-play pronunciation on dictionary lookup"),
      type: "boolean",
      showIf: { key: "showPlayBtn", equals: "true" },
    },
    {
      key: "enableNote",
      label: L("set.enableNote", "启用「加入笔记」动作", "Enable \"Add to note\" action"),
      type: "boolean",
    },
    {
      key: "noteInsertMode",
      label: L("set.noteInsertMode", "加入笔记插入模式", "Note insertion mode"),
      type: "select",
      options: [
        ["append", L("note.append", "追加译文", "Append")],
        ["blockquote", L("note.blockquote", "引用块 (> )", "Blockquote")],
        ["callout", L("note.callout", "折叠标注 (Callout)", "Callout")],
        ["replace", L("note.replace", "替换原文", "Replace")],
        ["custom", L("note.custom", "自定义模板", "Custom")],
      ],
      help: L("set.noteInsertModeHelp", "所有写入前都会校验当前文档与选区，避免跨文档误写；阅读模式与 PDF/附件下自动禁用写入。", "Validates active document and selection before writing."),
      showIf: { key: "enableNote", equals: "true" },
    },
    {
      key: "noteTemplate",
      label: L("set.noteTemplate", "自定义插入模板", "Custom note template"),
      type: "textarea",
      rows: 3,
      placeholder: "\n> {{result}}\n",
      help: L("set.noteTemplateHelp", "可用变量：{{raw}}、{{result}}、{{service}}、{{splitChar}}。", "Available placeholders: {{raw}}, {{result}}, {{service}}, {{splitChar}}."),
      showIf: { key: "noteInsertMode", equals: "custom" },
    },
    {
      key: "protectMarkdown",
      label: L("set.protectMarkdown", "保护 Markdown 语法与 LaTeX 公式", "Protect Markdown syntax & LaTeX formulas"),
      type: "boolean",
      help: L("set.protectMarkdownHelp", "翻译前用占位符保护行内代码、$...$/$$...$$ 公式、链接 URL 与双链，译后精确还原。", "Preserves inline code, LaTeX math, links, and wikilinks during translation."),
    },
    {
      key: "mergeLineBreaks",
      label: L("set.mergeLineBreaks", "自动合并 PDF 句中硬换行", "Auto-join soft line breaks from PDFs"),
      type: "boolean",
      help: L("set.mergeLineBreaksHelp", "自动合并从 PDF/TXT 选中文本中残留的句中换行并修复断词连字符（保留段落空行、列表、标题与代码块）。", "Joins stray single line breaks and fixes hyphenation while preserving paragraphs, lists, headings, and code blocks."),
    },
    {
      key: "enablePdfAdapter",
      label: L("set.enablePdfAdapter", "PDF / TXT / 表格专项划词与智能清洗", "PDF / TXT / Table selection & PDF text optimizer"),
      type: "boolean",
      help: L(
        "set.enablePdfAdapterHelp",
        "启用后在 PDF、TXT、DOCX、HTML 附件与 Markdown 表格中均可划词翻译，并自动修复 PDF 双栏错行、连字拆分（ﬁ/ﬂ）、孤立页码与中英文断词。",
        "Enables selection translation inside PDF, TXT, DOCX, HTML, and Markdown tables with automatic PDF layout & ligature cleanup."
      ),
    },
    {
      key: "concatKey",
      label: L("set.concatKey", "划词时按住 Ctrl/⌘ 临时拼接", "Hold Ctrl/⌘ while selecting to concatenate"),
      type: "boolean",
      help: L("set.concatKeyHelp", "按住修饰键划选跨段文本时自动并入当前任务并智能拼接中英文空格。", "Appends new selections to the current translation task."),
    },
    {
      key: "attachDocContext",
      label: L("set.attachDocContext", "向 LLM 附带当前文档标题与上下文", "Attach current document context to LLM"),
      type: "boolean",
      help: L("set.attachDocContextHelp", "仅发送当前文档标题与选区附近摘要，提高专业术语一致性。", "Sends document title and nearby excerpt to LLM engines for better terminology."),
    },
    {
      key: "llmStream",
      label: L("set.llmStream", "LLM 流式逐字输出", "Stream LLM translations"),
      type: "boolean",
      help: L("set.llmStreamHelp", "优先使用 SSE 流式输出并 60ms 节流刷新；遇到 CORS 限制时自动无感降级为非流式。", "Streams tokens via SSE with automatic non-streaming fallback on CORS issues."),
    },
    {
      key: "hideUnconfiguredServices",
      label: L("set.hideUnconfiguredServices", "快捷选择器隐藏未配置密钥的服务", "Hide unconfigured keyed services in quick selectors"),
      type: "boolean",
    },
  ];

  const schema = [
    // ════════════════════════ 1. 翻译服务与密钥（最顶部，切换即就地展开密钥与参数） ════════════════════════
    {
      key: "translateService",
      label: L("set.translateService", "默认翻译服务", "Default translation service"),
      type: "select",
      options: sentenceOpts,
      help: L(
        "set.translateServiceHelp",
        "无徽标=免密钥；📍=需本地/自建服务；🗝️=需配置密钥。切换服务后，正下方将立即显示该服务的密钥与参数。",
        "No badge = free; 📍 = self-hosted; 🗝️ = API key required. Secret & parameters appear right below when selected."
      ),
    },

    // ── 各翻译服务专属密钥与参数（直接随 translateService 就地动态显隐）──
    // Google / Google API
    secretField("google", "Google 反代地址（可选）", "Google proxy URL (optional)", "https://your-proxy.example.com", "留空使用官方 translate.google.com；也可在此或下方填自建反代地址。", "Optional custom proxy base URL for Google Translate."),
    {
      key: "googleEndpoint",
      label: L("set.googleEndpoint", "Google 自定义镜像端点（可选）", "Google custom mirror endpoint"),
      type: "text",
      placeholder: "https://translate.google.com",
      showIf: { key: "translateService", equals: "google" },
    },
    secretField("googleapi", "Google(API) 反代地址（可选）", "Google(API) proxy URL (optional)", "https://your-proxy.example.com", "留空使用官方 translate.googleapis.com。", "Optional custom proxy base URL for Google(API)."),
    {
      key: "googleapiEndpoint",
      label: L("set.googleapiEndpoint", "Google(API) 自定义镜像端点（可选）", "Google(API) custom mirror endpoint"),
      type: "text",
      placeholder: "https://translate.googleapis.com",
      showIf: { key: "translateService", equals: "googleapi" },
    },

    // CNKI
    {
      key: "cnkiRegex",
      label: L("set.cnkiRegex", "CNKI 广告清理正则", "CNKI cleanup regex"),
      type: "text",
      placeholder: "(查看名企职位.+?https://dict\\.cnki\\.net[a-zA-Z./]+\\.html?)",
      showIf: { key: "translateService", equals: "cnki" },
    },
    {
      key: "cnkiUseSplit",
      label: L("set.cnkiUseSplit", "CNKI 长文本自动分块（≤800 字）", "Split long text for CNKI (<=800 chars)"),
      type: "boolean",
      showIf: { key: "translateService", equals: "cnki" },
    },

    // MyMemory
    {
      key: "mymemoryEmail",
      label: L("set.mymemoryEmail", "MyMemory 邮箱（免费提额至 50k/天）", "MyMemory email (raises quota to 50k/day)"),
      type: "text",
      placeholder: "you@example.com",
      showIf: { key: "translateService", equals: "mymemory" },
    },

    // DeepLX / Self-hosted
    {
      key: "deeplxEndpoint",
      label: L("set.deeplxEndpoint", "DeepLX JSON-RPC 端点", "DeepLX JSON-RPC endpoint"),
      type: "text",
      placeholder: "https://www2.deepl.com/jsonrpc",
      showIf: { key: "translateService", equals: "deeplx" },
    },
    secretField("deeplcustom", "DeepLX(API) Token（可选）", "DeepLX(API) token (optional)", "", "若自建 DeepLX 接口设置了访问令牌，在此填写。", "Optional access token for your self-hosted DeepLX endpoint."),
    {
      key: "deeplcustomEndpoint",
      label: L("set.deeplcustomEndpoint", "DeepLX(API) 接口地址", "DeepLX(API) endpoint"),
      type: "text",
      placeholder: "http://localhost:1188/translate",
      showIf: { key: "translateService", equals: "deeplcustom" },
    },
    secretField("libretranslate", "LibreTranslate API Key（可选）", "LibreTranslate API key (optional)", "", "本地免密部署可留空。", "Leave empty if your LibreTranslate instance requires no key."),
    {
      key: "libretranslateEndpoint",
      label: L("set.libretranslateEndpoint", "LibreTranslate 地址", "LibreTranslate endpoint"),
      type: "text",
      placeholder: "http://localhost:5000",
      showIf: { key: "translateService", equals: "libretranslate" },
    },
    secretField("mtranserver", "MTranServer Token（可选）", "MTranServer token (optional)", "", "若启动 MTranServer 时设置了 CORE_API_TOKEN，请填写。", "Optional authorization token for MTranServer."),
    {
      key: "mtranserverEndpoint",
      label: L("set.mtranserverEndpoint", "MTranServer 接口地址", "MTranServer endpoint"),
      type: "text",
      placeholder: "http://localhost:8989/translate",
      showIf: { key: "translateService", equals: "mtranserver" },
    },
    {
      key: "mtranserverV3",
      label: L("set.mtranserverV3", "使用 MTranServer v3+ 语言码 (zh-Hans / zh-Hant)", "Use MTranServer v3+ language codes"),
      type: "boolean",
      showIf: { key: "translateService", equals: "mtranserver" },
    },
    {
      key: "nllbMode",
      label: L("set.nllbMode", "NLLB 后端模式", "NLLB backend mode"),
      type: "select",
      options: [
        ["nllb-api", "nllb-api (GET)"],
        ["nllb-serve", "nllb-serve (POST)"],
      ],
      showIf: { key: "translateService", equals: "nllb" },
    },
    {
      key: "nllbApiEndpoint",
      label: L("set.nllbApiEndpoint", "nllb-api 地址", "nllb-api endpoint"),
      type: "text",
      placeholder: "http://localhost:7860",
      showIf: { key: "translateService", equals: "nllb" },
    },
    {
      key: "nllbServeEndpoint",
      label: L("set.nllbServeEndpoint", "nllb-serve 地址", "nllb-serve endpoint"),
      type: "text",
      placeholder: "http://localhost:6060",
      showIf: { key: "translateService", equals: "nllb" },
    },
    {
      key: "potPort",
      label: L("set.potPort", "Pot 本地监听端口", "Pot local port"),
      type: "number",
      min: 1,
      max: 65535,
      help: L("set.potPortHelp", "默认 60828，将文本推送至本地 Pot 桌面软件翻译。", "Default 60828; sends text to local Pot desktop app."),
      showIf: { key: "translateService", equals: "pot" },
    },

    // 有道智云
    secretField("youdaozhiyun", "有道智云密钥 (appKey#appSecret[#vocabId])", "Youdao Zhiyun secret (appKey#appSecret[#vocabId])", "appKey#appSecret", "用 # 分隔，可选第 3 段填入术语表 vocabId。", "Format: appKey#appSecret or appKey#appSecret#vocabId."),
    {
      key: "youdaozhiyunDomain",
      label: L("set.youdaozhiyunDomain", "有道智云翻译领域", "Youdao Zhiyun domain"),
      type: "select",
      options: YOUDAO_DOMAINS.map(([v, zh, en]) => [v, isZh ? zh : en]),
      showIf: { key: "translateService", equals: "youdaozhiyun" },
    },

    // 有道子曰大模型
    secretField("youdaozhiyunllm", "有道子曰密钥 (appKey#appSecret)", "Youdao LLM secret (appKey#appSecret)", "appKey#appSecret", "在有道智云控制台创建大模型翻译应用获取。", "Format: appKey#appSecret."),
    {
      key: "youdaozhiyunllmModel",
      label: L("set.youdaozhiyunllmModel", "子曰模型版本", "Youdao LLM model"),
      type: "select",
      options: [
        ["0", isZh ? "子曰 Pro-14B (0)" : "Pro-14B (0)"],
        ["3", isZh ? "子曰 Lite-1.5B (3)" : "Lite-1.5B (3)"],
      ],
      showIf: { key: "translateService", equals: "youdaozhiyunllm" },
    },
    {
      key: "youdaozhiyunllmEndpoint",
      label: L("set.youdaozhiyunllmEndpoint", "子曰接口端点", "Youdao LLM endpoint"),
      type: "text",
      placeholder: "https://openapi.youdao.com/proxy/http/llm-trans",
      showIf: { key: "translateService", equals: "youdaozhiyunllm" },
    },
    {
      key: "youdaozhiyunllmPrompt",
      label: L("set.youdaozhiyunllmPrompt", "子曰自定义指令（≤1200 字，可选）", "Youdao LLM prompt (optional, <=1200 chars)"),
      type: "textarea",
      rows: 3,
      showIf: { key: "translateService", equals: "youdaozhiyunllm" },
    },

    // 百度通用 & 垂直领域
    secretField("baidu", "百度翻译密钥 (appid#key[#action])", "Baidu secret (appid#key[#action])", "appid#key", "可选第 3 段填 1 开启术语干预。", "Format: appid#key or appid#key#1."),
    secretField("baidufield", "百度领域翻译密钥 (appid#key[#domain])", "Baidu Field secret (appid#key[#domain])", "appid#key#academic", "若省略第 3 段，自动使用下方所选领域。", "Format: appid#key or appid#key#domain."),
    {
      key: "baidufieldDomain",
      label: L("set.baidufieldDomain", "百度垂直领域", "Baidu vertical domain"),
      type: "select",
      options: BAIDU_FIELD_DOMAINS.map(([v, zh, en]) => [v, isZh ? zh : en]),
      showIf: { key: "translateService", equals: "baidufield" },
    },

    // 腾讯云 TMT
    secretField("tencent", "腾讯云密钥 (SecretId#SecretKey)", "Tencent secret (SecretId#SecretKey)", "AKID...#SecretKey", "支持 2–4 段 SecretId#SecretKey[#region][#projectId]。", "Format: SecretId#SecretKey[#region][#projectId]."),
    {
      key: "tencentRegion",
      label: L("set.tencentRegion", "腾讯云地域 (Region)", "Tencent region"),
      type: "select",
      options: TENCENT_REGIONS,
      showIf: { key: "translateService", equals: "tencent" },
    },
    {
      key: "tencentProjectId",
      label: L("set.tencentProjectId", "项目 ID (ProjectId)", "Project ID"),
      type: "text",
      placeholder: "0",
      showIf: { key: "translateService", equals: "tencent" },
    },
    {
      key: "tencentTermRepoIDList",
      label: L("set.tencentTermRepoIDList", "术语库 ID 列表（逗号分隔，可选）", "Terminology repo IDs (comma-separated)"),
      type: "text",
      placeholder: "repo-1,repo-2",
      showIf: { key: "translateService", equals: "tencent" },
    },
    {
      key: "tencentSentRepoIDList",
      label: L("set.tencentSentRepoIDList", "例句库 ID 列表（逗号分隔，可选）", "Sentence repo IDs (comma-separated)"),
      type: "text",
      placeholder: "sent-1,sent-2",
      showIf: { key: "translateService", equals: "tencent" },
    },

    // 阿里云 MT
    secretField("aliyun", "阿里云密钥 (AccessKeyId#AccessKeySecret[#endpoint])", "Aliyun secret (AccessKeyId#AccessKeySecret[#endpoint])", "LTAI...#Secret", "可选第 3 段指定地域端点如 https://mt.cn-hangzhou.aliyuncs.com/。", "Format: AccessKeyId#AccessKeySecret[#endpoint]."),
    {
      key: "aliyunAction",
      label: L("set.aliyunAction", "阿里云接口动作 (Action)", "Aliyun action"),
      type: "select",
      options: [
        ["TranslateGeneral", isZh ? "通用版 (TranslateGeneral)" : "General (TranslateGeneral)"],
        ["Translate", isZh ? "专业版 (Translate)" : "Pro (Translate)"],
        ["TranslateECommerce", isZh ? "电商版 (TranslateECommerce)" : "E-Commerce (TranslateECommerce)"],
      ],
      showIf: { key: "translateService", equals: "aliyun" },
    },
    {
      key: "aliyunScene",
      label: L("set.aliyunScene", "阿里云场景 (Scene)", "Aliyun scene"),
      type: "text",
      placeholder: "general",
      help: L("set.aliyunSceneHelp", "通用版填 general；专业版可填 title / description / medical / finance / social 等。", "Use general for standard tier; title/medical/finance etc. for Pro."),
      showIf: { key: "translateService", equals: "aliyun" },
    },

    // Qwen-MT
    secretField("qwenmt", "百炼 DashScope API Key", "DashScope API key", "sk-...", "阿里云百炼控制台获取的 API Key。", "API key from Alibaba Cloud Model Studio (DashScope)."),
    {
      key: "qwenmtEndpoint",
      label: L("set.qwenmtEndpoint", "Qwen-MT 兼容端点", "Qwen-MT endpoint"),
      type: "text",
      placeholder: "https://dashscope.aliyuncs.com/compatible-mode",
      showIf: { key: "translateService", equals: "qwenmt" },
    },
    {
      key: "qwenmtModel",
      label: L("set.qwenmtModel", "Qwen-MT 模型", "Qwen-MT model"),
      type: "text",
      placeholder: "qwen-mt-plus",
      showIf: { key: "translateService", equals: "qwenmt" },
    },
    {
      key: "qwenmtDomains",
      label: L("set.qwenmtDomains", "Qwen-MT 领域提示词（可选）", "Qwen-MT domain prompt (optional)"),
      type: "text",
      placeholder: isZh ? "例如：计算机科学与机器学习学术论文" : "e.g. Computer science & machine learning papers",
      showIf: { key: "translateService", equals: "qwenmt" },
    },

    // 彩云小译
    secretField("caiyun", "彩云小译 Token", "Caiyun token", "token", "在彩云科技开放平台获取个人 Token。", "Token from Caiyun AI open platform."),

    // 小牛翻译
    secretField("niutranspro", "小牛翻译 API Key (apikey 或 appId#apikey)", "NiuTrans key (apikey or appId#apikey)", "apikey", "v1 接口直接填 32 位 apikey；v2 接口填 appId#apikey。", "32-char apikey for v1, or appId#apikey for v2."),
    {
      key: "niutransEndpoint",
      label: L("set.niutransEndpoint", "小牛接口端点", "NiuTrans endpoint"),
      type: "text",
      placeholder: "https://api.niutrans.com/NiuTransServer/translation",
      showIf: { key: "translateService", equals: "niutranspro" },
    },
    {
      key: "niutransDictNo",
      label: L("set.niutransDictNo", "术语词典库 ID (dictNo，可选)", "Terminology dictNo (optional)"),
      type: "text",
      showIf: { key: "translateService", equals: "niutranspro" },
    },
    {
      key: "niutransMemoryNo",
      label: L("set.niutransMemoryNo", "翻译记忆库 ID (memoryNo，可选)", "Translation memoryNo (optional)"),
      type: "text",
      showIf: { key: "translateService", equals: "niutranspro" },
    },

    // 火山官方 API
    secretField("huoshan", "火山引擎密钥 (AccessKeyId#SecretAccessKey)", "Volcengine secret (AccessKeyId#SecretAccessKey)", "AKLT...#Secret", "在火山引擎控制台获取机器翻译 AK/SK。", "Format: AccessKeyId#SecretAccessKey."),

    // 讯飞双引擎
    secretField("xftrans", "讯飞密钥 (AppID#ApiSecret#ApiKey)", "iFlytek secret (AppID#ApiSecret#ApiKey)", "AppID#ApiSecret#ApiKey", "三段以 # 分隔，顺序为 AppID#ApiSecret#ApiKey。", "Three parts separated by #: AppID#ApiSecret#ApiKey."),
    {
      key: "xftransEngine",
      label: L("set.xftransEngine", "讯飞翻译引擎", "iFlytek engine"),
      type: "select",
      options: [
        ["xftrans", isZh ? "讯飞自研 (itrans)" : "iFlytek Native (itrans)"],
        ["niutrans", isZh ? "讯飞小牛 (ntrans)" : "iFlytek NiuTrans (ntrans)"],
      ],
      showIf: { key: "translateService", equals: "xftrans" },
    },

    // DeepL Free & Pro
    secretField("deeplfree", "DeepL Free 密钥 (authKey[#glossary_id])", "DeepL Free key (authKey[#glossary_id])", "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx", "免费计划密钥通常以 :fx 结尾，可选 #glossary_id。", "Auth key ending in :fx, optional #glossary_id."),
    secretField("deeplpro", "DeepL Pro 密钥 (authKey[#glossary_id])", "DeepL Pro key (authKey[#glossary_id])", "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx", "付费 Pro 密钥，可选 #glossary_id。", "Pro auth key, optional #glossary_id."),
    {
      key: "deeplProEndpoint",
      label: L("set.deeplProEndpoint", "DeepL Pro 接口端点", "DeepL Pro endpoint"),
      type: "text",
      placeholder: "https://api.deepl.com/v2/translate",
      showIf: { key: "translateService", equals: "deeplpro" },
    },
    {
      key: "deeplFormality",
      label: L("set.deeplFormality", "DeepL 正式度 (Formality)", "DeepL formality"),
      type: "select",
      options: DEEPL_FORMALITIES.map(([v, zh, en]) => [v, isZh ? zh : en]),
      showIf: { key: "translateService", equals: ["deeplfree", "deeplpro"] },
    },

    // Microsoft Translator
    secretField("microsoft", "微软翻译密钥 (key[#region])", "Microsoft key (key[#region])", "32-char-key#eastus", "若密钥未带 #region，可在下方单独填区域。", "Subscription key, optionally #region."),
    {
      key: "microsoftRegion",
      label: L("set.microsoftRegion", "微软资源区域 (Region，全局资源可留空)", "Microsoft region (optional)"),
      type: "text",
      placeholder: "eastus",
      showIf: { key: "translateService", equals: "microsoft" },
    },

    // WordsTalk & OpenL
    secretField("wordstalk", "WordsTalk API Key", "WordsTalk API key", "key", "学术翻译专用服务，禁用自动重试以防重复扣费。", "Academic translation key; auto-retry disabled to protect quota."),
    secretField("openl", "OpenL 密钥 (service1,service2#apikey)", "OpenL secret (service1,service2#apikey)", "deepl,google#apikey", "逗号分隔子引擎，# 后接 OpenL API Key。", "Format: service1,service2#apikey."),

    // LLM 家族：ChatGPT / AzureGPT / Claude / Gemini / CustomGPT 1-3
    secretField("chatgpt", "OpenAI / ChatGPT API Key", "OpenAI API key", "sk-...", "用于 ChatGPT 槽位，也可填入兼容 OpenAI 协议的中转 Key。", "API key for OpenAI or compatible gateway."),
    ...buildLlmFields("chatgpt", {
      endpointPlaceholder: "https://api.openai.com/v1/chat/completions",
      modelPlaceholder: "gpt-4o-mini",
    }),

    secretField("azuregpt", "Azure OpenAI API Key", "Azure OpenAI API key", "api-key", "使用 api-key 请求头鉴权。", "Azure OpenAI subscription key."),
    ...buildLlmFields("azuregpt", {
      endpointPlaceholder: "https://your-resource.openai.azure.com",
      modelPlaceholder: "gpt-4o-deployment",
      isAzure: true,
    }),

    secretField("claude", "Anthropic Claude API Key", "Anthropic API key", "sk-ant-...", "原生 Anthropic Messages API 鉴权。", "API key for Anthropic Claude."),
    ...buildLlmFields("claude", {
      endpointPlaceholder: "https://api.anthropic.com/v1/messages",
      modelPlaceholder: "claude-3-7-sonnet-20250219",
      isClaude: true,
    }),

    secretField("gemini", "Google Gemini API Key", "Gemini API key", "AIza...", "Google AI Studio 获取的 Gemini API Key。", "API key from Google AI Studio."),
    ...buildLlmFields("gemini", {
      endpointPlaceholder: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite",
      modelPlaceholder: "",
      isGemini: true,
    }),

    secretField("customgpt1", "自定义 GPT 1 API Key（本地 Ollama 可留空）", "Custom GPT 1 API key (optional for Ollama)", "sk-...", "适用于 DeepSeek / OpenRouter / 硅基流动 / 火山方舟 / Ollama 等。", "Supports DeepSeek, OpenRouter, Ollama, or any OpenAI/Anthropic gateway."),
    ...buildLlmFields("customgpt1", {
      endpointPlaceholder: "https://api.deepseek.com/v1",
      modelPlaceholder: "deepseek-chat",
      isCustom: true,
    }),

    secretField("customgpt2", "自定义 GPT 2 API Key（本地 Ollama 可留空）", "Custom GPT 2 API key (optional for Ollama)", "sk-...", "独立第二套自定义 LLM 槽位，便于独立窗口多模型对比。", "Second independent custom LLM slot."),
    ...buildLlmFields("customgpt2", {
      endpointPlaceholder: "https://openrouter.ai/api/v1",
      modelPlaceholder: "anthropic/claude-3.5-sonnet",
      isCustom: true,
    }),

    secretField("customgpt3", "自定义 GPT 3 API Key（本地 Ollama 可留空）", "Custom GPT 3 API key (optional for Ollama)", "", "推荐用于本地 Ollama（如 http://localhost:11434/api/chat）。", "Third independent custom LLM slot (great for local Ollama)."),
    ...buildLlmFields("customgpt3", {
      endpointPlaceholder: "http://localhost:11434/api/chat",
      modelPlaceholder: "qwen2.5:7b",
      isCustom: true,
    }),

    // ── 一键直达当前服务 API 申请 / 官网控制台 ──
    {
      key: "openServiceConsole",
      label: L("set.openServiceConsole", "API 申请与控制台", "API console & key portal"),
      type: "button",
      value: L("btn.openServiceConsole", "打开当前服务申请页 / 控制台 ↗", "Open API Console ↗"),
      help: L(
        "set.openServiceConsoleHelp",
        "直接跳转上方所选翻译服务的官方密钥申请页或控制台；若所选为免密钥服务，无需申请即可直接使用。",
        "Opens the official API key portal or console for the selected translation service."
      ),
      action: async (values) => {
        const targetId = values?.translateService || liveSettings.translateService;
        const merged = { ...liveSettings, ...(values || {}) };
        const info = getServiceConsoleInfo(targetId, merged);
        if (!info?.url) {
          notify(
            L(
              "msg.serviceNoKeyNeeded",
              "当前所选服务为免密钥内置引擎，无需申请 API Key 即可直接使用。",
              "The selected service requires no API key and works out of the box."
            ),
            "info"
          );
          return;
        }
        openExternalUrl(info.url, { ctx, notify });
        notify(
          isZh
            ? `已打开：${info.labelZh}（${info.url}）`
            : `Opened: ${info.labelEn} (${info.url})`,
          "success"
        );
      },
    },

    // ── 立即测试当前所选默认翻译服务 ──
    {
      key: "testCurrentService",
      label: L("set.testCurrentService", "连通性测试", "Connection test"),
      type: "button",
      value: L("btn.testService", "测试当前默认服务", "Test active service"),
      busyText: L("btn.testing", "测试中…", "Testing…"),
      help: L("set.testCurrentServiceHelp", "使用当前表单中填写的密钥与参数，立即测试上方选中的默认翻译服务。", "Tests the selected default translation service using live form values."),
      action: async (values) => {
        const targetId = values?.translateService || liveSettings.translateService;
        if (typeof actions.testService !== "function") {
          notify(L("err.noTestAction", "测试功能尚未就绪", "Test handler is not available"), "error");
          return;
        }
        try {
          const res = await actions.testService(targetId, values);
          if (res?.ok) {
            notify(
              L("msg.testOk", `测试成功 (${res.elapsedMs}ms)：${res.sample || "OK"}`, `Success (${res.elapsedMs}ms): ${res.sample || "OK"}`),
              "success"
            );
          } else {
            notify(
              L("msg.testFail", `测试失败 (${res?.elapsedMs ?? 0}ms)：${res?.error || "未知错误"}`, `Failed (${res?.elapsedMs ?? 0}ms): ${res?.error || "Unknown error"}`),
              "error"
            );
          }
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },

    // ── 语言与词典服务 ──
    {
      key: "sourceLanguage",
      label: L("set.sourceLanguage", "默认源语言", "Source language"),
      type: "select",
      options: srcLangOpts,
    },
    {
      key: "targetLanguage",
      label: L("set.targetLanguage", "默认目标语言", "Target language"),
      type: "select",
      options: dstLangOpts,
    },
    {
      key: "secondTargetLanguage",
      label: L("set.secondTargetLanguage", "第二目标语言（同语自动互译）", "Secondary target (auto-reverse)"),
      type: "select",
      options: [
        ["", L("lang.none", "关闭（不自动切换）", "Off (do not auto-switch)")],
        ...dstLangOpts,
      ],
      help: L("set.secondTargetLanguageHelp", "当源语言为自动检测且检测到原文与默认目标语言相同时（如默认译中文却选中了中文），自动改译为此语言。", "When source is auto-detect and matches the target language, automatically translate into this secondary language instead."),
    },
    {
      key: "dictService",
      label: L("set.dictService", "默认词典服务", "Default dictionary service"),
      type: "select",
      options: dictOpts,
      help: L("set.dictServiceHelp", "桌面端默认有道词典，Web 端默认 Free Dictionary（带 CORS）；选择 LLM 智能词典时下方立即展开引擎配置。", "Defaults to Youdao on desktop and Free Dictionary on Web."),
    },
    {
      key: "llmdictService",
      label: L("set.llmdictService", "LLM 词典底层引擎", "LLM dictionary backing engine"),
      type: "select",
      options: [
        ["", isZh ? "自动选用已配置的 LLM 引擎" : "Auto-pick configured LLM"],
        ["chatgpt", "ChatGPT"],
        ["azuregpt", "AzureGPT"],
        ["claude", "Claude"],
        ["gemini", "Gemini"],
        ["customgpt1", liveSettings.customgpt1Name || "Custom GPT 1"],
        ["customgpt2", liveSettings.customgpt2Name || "Custom GPT 2"],
        ["customgpt3", liveSettings.customgpt3Name || "Custom GPT 3"],
      ],
      help: L("set.llmdictServiceHelp", "复用对应 LLM 引擎的端点与模型生成结构化词典卡片（支持任意语种与上下文释义）。", "Reuses the selected LLM engine to generate structured dictionary cards."),
      showIf: { key: "dictService", equals: "llmdict" },
    },
    secretField(
      "llmdict",
      "LLM 词典独立密钥（可选，留空复用上方引擎密钥）",
      "LLM Dict key override (optional)",
      "",
      "留空时自动复用所选底层 LLM 引擎的密钥。",
      "Leave empty to reuse the selected LLM engine's key.",
      "dictService"
    ),

    // ── 批量密钥与自定义 GPT 管理 ──
    {
      key: "openKeyManager",
      label: L("set.openKeyManager", "管理全部服务密钥", "Manage all service keys"),
      type: "button",
      value: L("btn.openKeyManager", "配置/批量管理其他服务密钥", "Manage All Service Keys"),
      help: L("set.openKeyManagerHelp", "无需切换默认服务，即可可视化配置或用 JSON 批量管理备用服务与多引擎对比窗口的密钥（安全写入系统钥匙串）。", "Configure keys for any fallback or comparison service visually or via JSON without changing your default engine."),
      action: async () => {
        try {
          await actions.openKeyManager?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    {
      key: "openCustomGptRenamer",
      label: L("set.openCustomGptRenamer", "自定义 GPT 名称", "Custom GPT names"),
      type: "button",
      value: L("btn.openCustomGptRenamer", "重命名自定义 GPT 1–3", "Rename Custom GPT 1–3"),
      action: async () => {
        try {
          await actions.openCustomGptRenamer?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },

    ...generalFields,

    // ════════════════════════ 3. 界面 ════════════════════════
    {
      key: "fontSize",
      label: L("set.fontSize", "译文字号 (px)", "Translation font size (px)"),
      type: "number",
      min: 10,
      max: 28,
    },
    {
      key: "lineHeight",
      label: L("set.lineHeight", "译文行高", "Translation line height"),
      type: "select",
      options: LINE_HEIGHT_OPTIONS.map((v) => [v, v]),
    },
    {
      key: "reverseOrder",
      label: L("set.reverseOrder", "侧栏面板中译文在上、原文在下", "Show translation above source in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarRaw",
      label: L("set.showSidebarRaw", "侧栏显示原文框", "Show source text box in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarEngine",
      label: L("set.showSidebarEngine", "侧栏显示翻译服务栏", "Show service selector in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarLanguage",
      label: L("set.showSidebarLanguage", "侧栏显示语言切换栏", "Show language selectors in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarSettings",
      label: L("set.showSidebarSettings", "侧栏显示自动翻译快捷选项", "Show quick auto-translate toggles in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarConcat",
      label: L("set.showSidebarConcat", "侧栏显示拼接模式行", "Show concat mode controls in side panel"),
      type: "boolean",
    },
    {
      key: "showSidebarCopy",
      label: L("set.showSidebarCopy", "侧栏显示快捷复制行", "Show quick copy buttons in side panel"),
      type: "boolean",
    },
    {
      key: "keepPopupSize",
      label: L("set.keepPopupSize", "记住拖拽调整后的弹窗尺寸", "Remember resized pop-up dimensions"),
      type: "boolean",
      help: L("set.keepPopupSizeHelp", "仅在手动拖拽右下角手柄后保存尺寸并持久化，不会误锁短词弹窗大小。", "Only saves dimensions after manually dragging the resize handle."),
    },

    // ════════════════════════ 4. 高级 ════════════════════════
    {
      key: "fallbackServices",
      label: L("set.fallbackServices", "备用翻译服务链", "Fallback services"),
      type: "multiselect",
      options: sentenceOpts,
      help: L("set.fallbackHelp", "主服务失败时按顺序回退尝试；未配密钥的服务会自动短路跳过，拒绝授权不会触发回退。", "Tried in order when the primary service fails."),
      advanced: true,
    },
    {
      key: "disabledServices",
      label: L("set.disabledServices", "停用的服务", "Disabled services"),
      type: "multiselect",
      options: allServiceOpts,
      help: L("set.disabledServicesHelp", "勾选的服务将从快捷下拉菜单中隐藏，也不会在备用链中触发。", "Hidden from quick selectors and skipped in fallback chains."),
      advanced: true,
    },
    {
      key: "stripEmptyLines",
      label: L("set.stripEmptyLines", "清除译文空行与 <think> 思考标签", "Strip empty lines and <think> tags"),
      type: "boolean",
      advanced: true,
    },
    {
      key: "disabledLanguages",
      label: L("set.disabledLanguages", "自动翻译跳过的源语言", "Disable auto-translate for source languages"),
      type: "text",
      placeholder: "zh,zh-CN,zh-Hans,中文",
      help: L("set.disabledHelp", "逗号分隔，支持语言码或中英文名称匹配；仅对自动划词生效，手动翻译始终执行。", "Comma-separated codes or names. Applies to auto-translate only."),
      advanced: true,
    },
    {
      key: "resultRegex",
      label: L("set.resultRegex", "译文清理正则表达式", "Result cleanup regex"),
      type: "text",
      placeholder: "\\[.*?\\]",
      help: L("set.regexHelp", "全局移除匹配的冗余片段，留空禁用；内置安全长度与语法保护防止卡死。", "Global regex stripped from results. Leave empty to disable."),
      advanced: true,
    },
    {
      key: "splitChar",
      label: L("set.splitChar", "原文/译文分隔标记", "Source/translation delimiter"),
      type: "text",
      placeholder: "🔤",
      help: L("set.splitCharHelp", "用于去套娃清洗已包含旧译文的选区文本，以及自定义笔记模板变量 {{splitChar}}。", "Strips nested old translations wrapped by this delimiter."),
      advanced: true,
    },
    {
      key: "extraServices",
      label: L("set.extraServices", "独立对比窗口默认并发服务", "Default services for standalone comparison view"),
      type: "multiselect",
      options: sentenceOpts,
      advanced: true,
    },
    {
      key: "cacheSize",
      label: L("set.cacheSize", "持久缓存最大条数", "Persistent cache size"),
      type: "number",
      min: 0,
      max: 5000,
      advanced: true,
    },
    {
      key: "historySize",
      label: L("set.historySize", "翻译历史最大条数", "Translation history limit"),
      type: "number",
      min: 0,
      max: 500,
      advanced: true,
    },
    {
      key: "hotkeyTranslate",
      label: L("set.hotkeyTranslate", "快捷键：翻译当前选区", "Hotkey: Translate selection"),
      type: "text",
      placeholder: "Alt-Shift-t",
      help: L("set.hotkeyHelp", "留空不绑定。支持 Mod/Ctrl/Alt/Shift 组合（如 Alt-Shift-t），自动通过宿主 matchesShortcut 检测冲突。", "Leave empty to disable. Example: Alt-Shift-t. Automatically checks host shortcut conflicts."),
      advanced: true,
    },
    {
      key: "hotkeyPanel",
      label: L("set.hotkeyPanel", "快捷键：打开翻译侧栏", "Hotkey: Open translate panel"),
      type: "text",
      placeholder: "Alt-Shift-p",
      advanced: true,
    },
    {
      key: "hotkeyStandalone",
      label: L("set.hotkeyStandalone", "快捷键：打开多引擎对比窗口", "Hotkey: Open multi-engine comparison"),
      type: "text",
      placeholder: "Alt-Shift-w",
      advanced: true,
    },
    {
      key: "clearCacheAndHistory",
      label: L("set.clearCacheAndHistory", "缓存与历史维护", "Cache & history maintenance"),
      type: "button",
      value: L("btn.clearCacheAndHistory", "清空全部缓存与翻译历史", "Clear all cache & history"),
      busyText: L("btn.clearing", "清空中…", "Clearing…"),
      advanced: true,
      action: async () => {
        try {
          await actions.clearCacheAndHistory?.();
          notify(L("msg.cleared", "已清空翻译缓存与历史记录", "Translation cache and history cleared"), "success");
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
        "查看免密钥开箱用法、PDF/表格/TXT 划词技巧、悬浮图标与修饰键防打扰模式及常见问题。",
        "View free-engine quick start, PDF/table/TXT tips, lightweight trigger modes, and FAQ."
      ),
      action: async () => {
        try {
          await actions.openHelp?.();
        } catch (err) {
          notify(String(err?.message || err), "error");
        }
      },
    },
    {
      key: "openSettingsCenter",
      label: L("set.openSettingsCenter", "墨译独立设置窗口", "InkTrans Settings Center"),
      type: "button",
      value: L("btn.openSettingsCenter", "打开分标签设置窗口（支持应用 / 关窗提醒）", "Open Tabbed Settings (Apply & Unsaved Guard)"),
      help: L(
        "set.openSettingsCenterHelp",
        "提供分标签视图、各引擎一键跳转控制台、点击「应用」不关窗与未保存改动关窗确认。",
        "Opens InkTrans's tabbed settings window with Apply-without-closing, unsaved-changes guard, and inline API console links."
      ),
      action: async () => {
        try {
          await actions.openSettingsCenter?.();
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
  ];

  for (const field of schema) {
    if (
      field &&
      field.type !== "button" &&
      !field.secret &&
      field.value === undefined &&
      Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, field.key)
    ) {
      field.value = Array.isArray(DEFAULT_SETTINGS[field.key])
        ? [...DEFAULT_SETTINGS[field.key]]
        : DEFAULT_SETTINGS[field.key];
    }
  }

  return schema;
}
