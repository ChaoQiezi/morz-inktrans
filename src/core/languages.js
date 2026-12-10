// 语种表、BCP-47 归一化、RTL 判断、保守语言推断、48 服务全量语言码映射与禁用语言匹配
// 纯标准 Web / ES2022 ESM，无 Node 内置模块，无 eval / new Function。

export const LANGS = Object.freeze([
  Object.freeze({ code: "auto", name: "自动检测", enName: "Auto Detect" }),
  Object.freeze({ code: "zh-Hans", name: "简体中文", enName: "Simplified Chinese" }),
  Object.freeze({ code: "zh-Hant", name: "繁体中文", enName: "Traditional Chinese" }),
  Object.freeze({ code: "en", name: "英语", enName: "English" }),
  Object.freeze({ code: "en-US", name: "英语（美国）", enName: "English (US)" }),
  Object.freeze({ code: "en-GB", name: "英语（英国）", enName: "English (UK)" }),
  Object.freeze({ code: "ja", name: "日语", enName: "Japanese" }),
  Object.freeze({ code: "ko", name: "韩语", enName: "Korean" }),
  Object.freeze({ code: "fr", name: "法语", enName: "French" }),
  Object.freeze({ code: "de", name: "德语", enName: "German" }),
  Object.freeze({ code: "es", name: "西班牙语", enName: "Spanish" }),
  Object.freeze({ code: "ru", name: "俄语", enName: "Russian" }),
  Object.freeze({ code: "pt", name: "葡萄牙语", enName: "Portuguese" }),
  Object.freeze({ code: "pt-BR", name: "葡萄牙语（巴西）", enName: "Portuguese (Brazil)" }),
  Object.freeze({ code: "pt-PT", name: "葡萄牙语（葡萄牙）", enName: "Portuguese (Portugal)" }),
  Object.freeze({ code: "it", name: "意大利语", enName: "Italian" }),
  Object.freeze({ code: "nl", name: "荷兰语", enName: "Dutch" }),
  Object.freeze({ code: "ar", name: "阿拉伯语", enName: "Arabic", rtl: true }),
  Object.freeze({ code: "th", name: "泰语", enName: "Thai" }),
  Object.freeze({ code: "vi", name: "越南语", enName: "Vietnamese" }),
  Object.freeze({ code: "id", name: "印尼语", enName: "Indonesian" }),
  Object.freeze({ code: "tr", name: "土耳其语", enName: "Turkish" }),
  Object.freeze({ code: "pl", name: "波兰语", enName: "Polish" }),
  Object.freeze({ code: "uk", name: "乌克兰语", enName: "Ukrainian" }),
  Object.freeze({ code: "hi", name: "印地语", enName: "Hindi" }),
  Object.freeze({ code: "sv", name: "瑞典语", enName: "Swedish" }),
  Object.freeze({ code: "da", name: "丹麦语", enName: "Danish" }),
  Object.freeze({ code: "fi", name: "芬兰语", enName: "Finnish" }),
  Object.freeze({ code: "cs", name: "捷克语", enName: "Czech" }),
  Object.freeze({ code: "el", name: "希腊语", enName: "Greek" }),
  Object.freeze({ code: "he", name: "希伯来语", enName: "Hebrew", rtl: true }),
  Object.freeze({ code: "hu", name: "匈牙利语", enName: "Hungarian" }),
  Object.freeze({ code: "ro", name: "罗马尼亚语", enName: "Romanian" }),
  Object.freeze({ code: "sl", name: "斯洛文尼亚语", enName: "Slovenian" }),
  Object.freeze({ code: "ms", name: "马来语", enName: "Malay" }),
  Object.freeze({ code: "yue", name: "粤语", enName: "Cantonese" }),
  Object.freeze({ code: "wyw", name: "文言文", enName: "Classical Chinese" }),
]);

// 扩展语种名表（供 getLangName / getLangEnglishName / 禁用语言匹配补充覆盖）
const EXTRA_LANG_META = {
  bg: { name: "保加利亚语", enName: "Bulgarian" },
  et: { name: "爱沙尼亚语", enName: "Estonian" },
  sk: { name: "斯洛伐克语", enName: "Slovak" },
  no: { name: "挪威语", enName: "Norwegian" },
  nb: { name: "挪威语（书面）", enName: "Norwegian Bokmål" },
  nn: { name: "挪威语（新挪威语）", enName: "Norwegian Nynorsk" },
  lt: { name: "立陶宛语", enName: "Lithuanian" },
  lv: { name: "拉脱维亚语", enName: "Latvian" },
  hr: { name: "克罗地亚语", enName: "Croatian" },
  sr: { name: "塞尔维亚语", enName: "Serbian" },
  ca: { name: "加泰罗尼亚语", enName: "Catalan" },
  fa: { name: "波斯语", enName: "Persian", rtl: true },
  bn: { name: "孟加拉语", enName: "Bengali" },
  gu: { name: "古吉拉特语", enName: "Gujarati" },
  mr: { name: "马拉地语", enName: "Marathi" },
  ta: { name: "泰米尔语", enName: "Tamil" },
  te: { name: "泰卢固语", enName: "Telugu" },
  ur: { name: "乌尔都语", enName: "Urdu", rtl: true },
  la: { name: "拉丁语", enName: "Latin" },
  eo: { name: "世界语", enName: "Esperanto" },
};

const LANG_BY_CODE = new Map();
for (const entry of LANGS) {
  LANG_BY_CODE.set(entry.code, entry);
  LANG_BY_CODE.set(entry.code.toLowerCase(), entry);
}
for (const [code, meta] of Object.entries(EXTRA_LANG_META)) {
  const entry = { code, ...meta };
  LANG_BY_CODE.set(code, entry);
  LANG_BY_CODE.set(code.toLowerCase(), entry);
}

const RTL_PRIMARY_CODES = new Set([
  "ar",
  "arc",
  "ckb",
  "dv",
  "fa",
  "he",
  "iw",
  "nqo",
  "ps",
  "sd",
  "syr",
  "ug",
  "ur",
  "yi",
]);

const FLORES_CODE_RE = /^[a-z]{3}_[A-Z][a-z]{3}$/;

// 别名 -> 规范 BCP-47 码
const EXACT_ALIAS_MAP = {
  auto: "auto",
  "auto-detect": "auto",
  autodetect: "auto",
  detect: "auto",
  自动: "auto",
  自动检测: "auto",

  // 简体中文
  zh: "zh-Hans",
  "zh-cn": "zh-Hans",
  "zh-sg": "zh-Hans",
  "zh-hans": "zh-Hans",
  "zh-hans-cn": "zh-Hans",
  "zh-hans-sg": "zh-Hans",
  "zh-chs": "zh-Hans",
  chs: "zh-Hans",
  cn: "zh-Hans",
  zho: "zh-Hans",
  "zho-hans": "zh-Hans",
  chinese: "zh-Hans",
  "simplified chinese": "zh-Hans",
  "chinese (simplified)": "zh-Hans",
  中文: "zh-Hans",
  简体中文: "zh-Hans",
  简体: "zh-Hans",
  汉语: "zh-Hans",
  普通话: "zh-Hans",

  // 繁体中文
  "zh-tw": "zh-Hant",
  "zh-hk": "zh-Hant",
  "zh-mo": "zh-Hant",
  "zh-hant": "zh-Hant",
  "zh-hant-tw": "zh-Hant",
  "zh-hant-hk": "zh-Hant",
  "zh-hant-mo": "zh-Hant",
  "zh-cht": "zh-Hant",
  cht: "zh-Hant",
  zt: "zh-Hant",
  "zho-hant": "zh-Hant",
  "traditional chinese": "zh-Hant",
  "chinese (traditional)": "zh-Hant",
  繁体中文: "zh-Hant",
  繁體中文: "zh-Hant",
  繁体: "zh-Hant",
  繁體: "zh-Hant",
  正体中文: "zh-Hant",

  // 粤语 / 文言文
  yue: "yue",
  "zh-yue": "yue",
  "yue-hant": "yue",
  "yue-hans": "yue",
  cantonese: "yue",
  粤语: "yue",
  粵語: "yue",
  wyw: "wyw",
  lzh: "wyw",
  "zh-classical": "wyw",
  "classical chinese": "wyw",
  文言文: "wyw",

  // 英语
  en: "en",
  eng: "en",
  english: "en",
  英语: "en",
  英文: "en",
  "en-us": "en-US",
  "english (us)": "en-US",
  "american english": "en-US",
  "英语（美国）": "en-US",
  美式英语: "en-US",
  "en-gb": "en-GB",
  "en-uk": "en-GB",
  "english (uk)": "en-GB",
  "british english": "en-GB",
  "英语（英国）": "en-GB",
  英式英语: "en-GB",

  // 葡萄牙语
  pt: "pt",
  por: "pt",
  portuguese: "pt",
  葡萄牙语: "pt",
  葡语: "pt",
  "pt-br": "pt-BR",
  pot: "pt-BR",
  "portuguese (brazil)": "pt-BR",
  "brazilian portuguese": "pt-BR",
  "葡萄牙语（巴西）": "pt-BR",
  巴西葡萄牙语: "pt-BR",
  "pt-pt": "pt-PT",
  "portuguese (portugal)": "pt-PT",
  "european portuguese": "pt-PT",
  "葡萄牙语（葡萄牙）": "pt-PT",

  // 其它主流语种（含百度专有码 / ISO 639-2 / 中英文名）
  ja: "ja",
  jp: "ja",
  jpn: "ja",
  japanese: "ja",
  日语: "ja",
  日文: "ja",

  ko: "ko",
  kor: "ko",
  korean: "ko",
  韩语: "ko",
  韩文: "ko",
  朝鲜语: "ko",

  fr: "fr",
  fra: "fr",
  fre: "fr",
  french: "fr",
  法语: "fr",
  法文: "fr",

  de: "de",
  deu: "de",
  ger: "de",
  german: "de",
  德语: "de",
  德文: "de",

  es: "es",
  spa: "es",
  spanish: "es",
  西班牙语: "es",
  西语: "es",

  ru: "ru",
  rus: "ru",
  russian: "ru",
  俄语: "ru",
  俄文: "ru",

  it: "it",
  ita: "it",
  italian: "it",
  意大利语: "it",
  意语: "it",

  nl: "nl",
  nld: "nl",
  dut: "nl",
  dutch: "nl",
  荷兰语: "nl",

  ar: "ar",
  ara: "ar",
  arb: "ar",
  arabic: "ar",
  阿拉伯语: "ar",

  th: "th",
  tha: "th",
  thai: "th",
  泰语: "th",

  vi: "vi",
  vie: "vi",
  vietnamese: "vi",
  越南语: "vi",

  id: "id",
  ind: "id",
  in: "id",
  indonesian: "id",
  印尼语: "id",
  印度尼西亚语: "id",

  tr: "tr",
  tur: "tr",
  turkish: "tr",
  土耳其语: "tr",

  pl: "pl",
  pol: "pl",
  polish: "pl",
  波兰语: "pl",

  uk: "uk",
  ukr: "uk",
  ukrainian: "uk",
  乌克兰语: "uk",

  hi: "hi",
  hin: "hi",
  hindi: "hi",
  印地语: "hi",

  sv: "sv",
  swe: "sv",
  swedish: "sv",
  瑞典语: "sv",

  da: "da",
  dan: "da",
  danish: "da",
  丹麦语: "da",

  fi: "fi",
  fin: "fi",
  finnish: "fi",
  芬兰语: "fi",

  cs: "cs",
  ces: "cs",
  cze: "cs",
  czech: "cs",
  捷克语: "cs",

  el: "el",
  ell: "el",
  gre: "el",
  greek: "el",
  希腊语: "el",

  he: "he",
  heb: "he",
  iw: "he",
  hebrew: "he",
  希伯来语: "he",

  hu: "hu",
  hun: "hu",
  hungarian: "hu",
  匈牙利语: "hu",

  ro: "ro",
  rom: "ro",
  ron: "ro",
  rum: "ro",
  romanian: "ro",
  罗马尼亚语: "ro",

  sl: "sl",
  slo: "sl",
  slv: "sl",
  slovenian: "sl",
  斯洛文尼亚语: "sl",

  ms: "ms",
  may: "ms",
  msa: "ms",
  zsm: "ms",
  malay: "ms",
  malaysian: "ms",
  马来语: "ms",

  // 扩展语种
  bg: "bg",
  bul: "bg",
  bulgarian: "bg",
  保加利亚语: "bg",
  et: "et",
  est: "et",
  estonian: "et",
  爱沙尼亚语: "et",
  sk: "sk",
  slk: "sk",
  slovak: "sk",
  斯洛伐克语: "sk",
  no: "no",
  nor: "no",
  norwegian: "no",
  挪威语: "no",
  nb: "nb",
  nob: "nb",
  nn: "nn",
  nno: "nn",
  lt: "lt",
  lit: "lt",
  lv: "lv",
  lav: "lv",
  lvs: "lv",
  hr: "hr",
  hrv: "hr",
  croatian: "hr",
  sr: "sr",
  srp: "sr",
  serbian: "sr",
  ca: "ca",
  cat: "ca",
  catalan: "ca",
  fa: "fa",
  per: "fa",
  fas: "fa",
  pes: "fa",
  persian: "fa",
  farsi: "fa",
  波斯语: "fa",
  bn: "bn",
  ben: "bn",
  bengali: "bn",
  gu: "gu",
  guj: "gu",
  mr: "mr",
  mar: "mr",
  ta: "ta",
  tam: "ta",
  tamil: "ta",
  te: "te",
  tel: "te",
  telugu: "te",
  ur: "ur",
  urd: "ur",
  urdu: "ur",
  乌尔都语: "ur",
  la: "la",
  lat: "la",
  latin: "la",
  eo: "eo",
  epo: "eo",
  esperanto: "eo",
};

// 单一区域收敛的主语言集合（如 ja-JP -> ja、fr-FR -> fr；保留 en-US/en-GB/pt-BR/pt-PT/zh-Hans/zh-Hant 变体）
const COLLAPSE_REGION_BASES = new Set([
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "ru",
  "it",
  "nl",
  "ar",
  "th",
  "vi",
  "id",
  "tr",
  "pl",
  "uk",
  "hi",
  "sv",
  "da",
  "fi",
  "cs",
  "el",
  "he",
  "hu",
  "ro",
  "sl",
  "ms",
  "bg",
  "et",
  "sk",
  "no",
  "nb",
  "nn",
  "lt",
  "lv",
  "hr",
  "sr",
  "ca",
  "fa",
  "bn",
  "gu",
  "mr",
  "ta",
  "te",
  "ur",
]);

function primarySubtag(code) {
  return String(code ?? "").trim().split(/[-_]/)[0].toLowerCase();
}

function formatBcp47Fallback(hyphenated) {
  const parts = hyphenated.split("-").filter(Boolean);
  if (parts.length === 0) return "";
  return parts
    .map((part, idx) => {
      if (idx === 0) return part.toLowerCase();
      if (part.length === 4) return part[0].toUpperCase() + part.slice(1).toLowerCase();
      if (part.length === 2) return part.toUpperCase();
      return part.toLowerCase();
    })
    .join("-");
}

/**
 * 将各种语种代码/别名规范化为项目统一的 BCP-47 码。
 * 例如："zh-CN" -> "zh-Hans"，"zh-TW" -> "zh-Hant"，"en-US" -> "en-US"，"jp" -> "ja"。
 * 若输入本身已是 FLORES-200 码（如 "eng_Latn"），原样保留。
 */
export function normalizeLangCode(code) {
  if (code == null) return "";
  const trimmed = String(code).trim();
  if (!trimmed) return "";

  // FLORES-200 码原样保留（供 NLLB 直通）
  if (FLORES_CODE_RE.test(trimmed)) {
    return trimmed;
  }

  const normalizedSep = trimmed.replace(/_/g, "-").replace(/\s+/g, " ");
  const lower = normalizedSep.toLowerCase();

  if (Object.prototype.hasOwnProperty.call(EXACT_ALIAS_MAP, lower)) {
    return EXACT_ALIAS_MAP[lower];
  }

  // 处理带地区/文字子标签的中文
  if (lower.startsWith("zh-")) {
    if (/(?:^|-)(?:hant|tw|hk|mo|cht)(?:-|$)/.test(lower)) return "zh-Hant";
    if (/(?:^|-)(?:yue)(?:-|$)/.test(lower)) return "yue";
    if (/(?:^|-)(?:hans|cn|sg|chs)(?:-|$)/.test(lower)) return "zh-Hans";
    return "zh-Hans";
  }

  // 含连字符的标准 BCP-47 标签
  if (lower.includes("-")) {
    const parts = lower.split("-").filter(Boolean);
    const base = EXACT_ALIAS_MAP[parts[0]] || parts[0];
    if (base === "en") {
      const region = parts[1];
      if (region === "us") return "en-US";
      if (region === "gb" || region === "uk") return "en-GB";
      return formatBcp47Fallback(normalizedSep);
    }
    if (base === "pt") {
      const region = parts[1];
      if (region === "br") return "pt-BR";
      if (region === "pt") return "pt-PT";
      return formatBcp47Fallback(normalizedSep);
    }
    if (COLLAPSE_REGION_BASES.has(base)) {
      return base;
    }
    return formatBcp47Fallback(normalizedSep);
  }

  return trimmed;
}

/**
 * 判断语种是否为从右到左（RTL）排版语种。
 */
export function isRtlLang(code) {
  if (!code) return false;
  const norm = normalizeLangCode(code);
  if (!norm || norm === "auto") return false;
  const meta = LANG_BY_CODE.get(norm) || LANG_BY_CODE.get(norm.toLowerCase());
  if (meta && typeof meta.rtl === "boolean") return meta.rtl;
  if (/(?:^|-)(?:arab|hebr|syrc|thaa|nkoo)(?:-|$)/i.test(norm)) return true;
  const base = primarySubtag(norm);
  return RTL_PRIMARY_CODES.has(base);
}

/**
 * 获取语种的本地化显示名称（默认中文，非 zh UI 返回英文名）。
 */
export function getLangName(code, uiLang = "zh") {
  if (code == null) return "";
  const raw = String(code).trim();
  if (!raw) return "";
  const norm = normalizeLangCode(raw);
  const isZh = String(uiLang ?? "zh").toLowerCase().startsWith("zh");

  const meta =
    LANG_BY_CODE.get(norm) ||
    LANG_BY_CODE.get(norm.toLowerCase()) ||
    LANG_BY_CODE.get(primarySubtag(norm));
  if (meta) {
    return isZh ? meta.name : meta.enName;
  }
  return raw;
}

/**
 * 获取语种英文全称（供 LLM Prompt / Qwen-MT 等使用）。
 */
export function getLangEnglishName(code) {
  return getLangName(code, "en");
}

// ───────────────────────── 跨服务语言码映射表 ─────────────────────────

const BAIDU_LANG_MAP = {
  "zh-Hans": "zh",
  "zh-Hant": "cht",
  yue: "yue",
  wyw: "wyw",
  en: "en",
  "en-US": "en",
  "en-GB": "en",
  ja: "jp",
  ko: "kor",
  fr: "fra",
  de: "de",
  es: "spa",
  ru: "ru",
  pt: "pt",
  "pt-PT": "pt",
  "pt-BR": "pot",
  it: "it",
  nl: "nl",
  ar: "ara",
  th: "th",
  vi: "vie",
  id: "id",
  tr: "tr",
  pl: "pl",
  uk: "ukr",
  hi: "hi",
  sv: "swe",
  da: "dan",
  fi: "fin",
  cs: "cs",
  el: "el",
  he: "heb",
  hu: "hu",
  ro: "rom",
  sl: "slo",
  ms: "may",
  bg: "bul",
  et: "est",
  sk: "sk",
  no: "nob",
  nb: "nob",
  nn: "nno",
  sr: "srp",
  hr: "hrv",
  fa: "per",
  bn: "ben",
  ta: "tam",
  te: "tel",
  ur: "urd",
  la: "lat",
  eo: "epo",
};

const TENCENT_SUPPORTED = new Set([
  "zh",
  "zh-TW",
  "en",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "ru",
  "pt",
  "it",
  "ar",
  "th",
  "vi",
  "id",
  "tr",
  "hi",
  "ms",
]);

const CAIYUN_CORE_LANGS = new Set(["zh", "zh-Hant", "en", "ja", "ko"]);
const CAIYUN_SOURCE_ONLY_LANGS = new Set(["de", "es", "fr", "it", "pt", "ru", "tr", "vi"]);

const DEEPL_SOURCE_LANGS = new Set([
  "AR", "BG", "CS", "DA", "DE", "EL", "EN", "ES", "ET", "FI", "FR", "HE", "HU",
  "ID", "IT", "JA", "KO", "LT", "LV", "NB", "NL", "PL", "PT", "RO", "RU", "SK",
  "SL", "SV", "TH", "TR", "UK", "VI", "ZH",
]);

const DEEPL_TARGET_LANGS = new Set([
  "AR", "BG", "CS", "DA", "DE", "EL", "EN-GB", "EN-US", "ES", "ET", "FI", "FR",
  "HE", "HU", "ID", "IT", "JA", "KO", "LT", "LV", "NB", "NL", "PL", "PT-BR",
  "PT-PT", "RO", "RU", "SK", "SL", "SV", "TH", "TR", "UK", "VI", "ZH-HANS", "ZH-HANT",
]);

const QWENMT_LANG_MAP = {
  "zh-Hans": "Chinese",
  "zh-Hant": "Traditional Chinese",
  yue: "Cantonese",
  en: "English",
  "en-US": "English",
  "en-GB": "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  de: "German",
  es: "Spanish",
  ru: "Russian",
  pt: "Portuguese",
  "pt-BR": "Portuguese",
  "pt-PT": "Portuguese",
  it: "Italian",
  nl: "Dutch",
  ar: "Arabic",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  tr: "Turkish",
  pl: "Polish",
  uk: "Ukrainian",
  hi: "Hindi",
  sv: "Swedish",
  da: "Danish",
  fi: "Finnish",
  cs: "Czech",
  el: "Greek",
  he: "Hebrew",
  hu: "Hungarian",
  ro: "Romanian",
  sl: "Slovenian",
  ms: "Malay",
  no: "Norwegian",
  nb: "Norwegian",
  sk: "Slovak",
  bg: "Bulgarian",
  et: "Estonian",
  hr: "Croatian",
  sr: "Serbian",
  fa: "Persian",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  ur: "Urdu",
};

const FLORES_200_MAP = {
  "zh-Hans": "zho_Hans",
  "zh-Hant": "zho_Hant",
  yue: "yue_Hant",
  en: "eng_Latn",
  "en-US": "eng_Latn",
  "en-GB": "eng_Latn",
  ja: "jpn_Jpan",
  ko: "kor_Hang",
  fr: "fra_Latn",
  de: "deu_Latn",
  es: "spa_Latn",
  ru: "rus_Cyrl",
  pt: "por_Latn",
  "pt-BR": "por_Latn",
  "pt-PT": "por_Latn",
  it: "ita_Latn",
  nl: "nld_Latn",
  ar: "arb_Arab",
  th: "tha_Thai",
  vi: "vie_Latn",
  id: "ind_Latn",
  tr: "tur_Latn",
  pl: "pol_Latn",
  uk: "ukr_Cyrl",
  hi: "hin_Deva",
  sv: "swe_Latn",
  da: "dan_Latn",
  fi: "fin_Latn",
  no: "nob_Latn",
  nb: "nob_Latn",
  nn: "nno_Latn",
  cs: "ces_Latn",
  el: "ell_Grek",
  he: "heb_Hebr",
  hu: "hun_Latn",
  ro: "ron_Latn",
  sk: "slk_Latn",
  sl: "slv_Latn",
  bg: "bul_Cyrl",
  et: "est_Latn",
  lt: "lit_Latn",
  lv: "lvs_Latn",
  ms: "zsm_Latn",
  fa: "pes_Arab",
  bn: "ben_Beng",
  ta: "tam_Taml",
  te: "tel_Telu",
  ur: "urd_Arab",
  ca: "cat_Latn",
  hr: "hrv_Latn",
  sr: "srp_Cyrl",
};

// 剑桥词典全部 32 语种目标 slug（仅支持英语词头）
const CAMBRIDGE_DICT_MAP = {
  en: "english",
  "en-US": "english",
  "en-GB": "english",
  "zh-Hans": "english-chinese-simplified",
  "zh-Hant": "english-chinese-traditional",
  ja: "english-japanese",
  ko: "english-korean",
  fr: "english-french",
  de: "english-german",
  es: "english-spanish",
  ru: "english-russian",
  pt: "english-portuguese",
  "pt-BR": "english-portuguese",
  "pt-PT": "english-portuguese",
  it: "english-italian",
  nl: "english-dutch",
  ar: "english-arabic",
  th: "english-thai",
  vi: "english-vietnamese",
  id: "english-indonesian",
  tr: "english-turkish",
  pl: "english-polish",
  uk: "english-ukrainian",
  sv: "english-swedish",
  da: "english-danish",
  no: "english-norwegian",
  nb: "english-norwegian",
  cs: "english-czech",
  ms: "english-malaysian",
  ca: "english-catalan",
  hi: "english-hindi",
  bn: "english-bengali",
  gu: "english-gujarati",
  mr: "english-marathi",
  ta: "english-tamil",
  te: "english-telugu",
  ur: "english-urdu",
};

function mapDeepLCore(norm, role, { autoFrom = "", hansTo = "ZH-HANS" } = {}) {
  if (!norm || norm === "auto") return role === "from" ? autoFrom : null;
  if (norm === "wyw" || norm === "yue") return null;
  const base = primarySubtag(norm);

  if (role === "from") {
    if (norm === "zh-Hans" || norm === "zh-Hant" || base === "zh") return "ZH";
    if (base === "en") return "EN";
    if (base === "pt") return "PT";
    if (base === "no" || base === "nb") return "NB";
    const upper = base.toUpperCase();
    return DEEPL_SOURCE_LANGS.has(upper) ? upper : null;
  }

  if (norm === "zh-Hans") return hansTo;
  if (norm === "zh-Hant") return "ZH-HANT";
  if (norm === "en" || norm === "en-US") return "EN-US";
  if (norm === "en-GB") return "EN-GB";
  if (base === "en") return "EN-US";
  if (norm === "pt-BR") return "PT-BR";
  if (norm === "pt" || norm === "pt-PT") return "PT-PT";
  if (base === "pt") return "PT-PT";
  if (base === "no" || base === "nb") return "NB";
  const upperNorm = norm.toUpperCase();
  if (DEEPL_TARGET_LANGS.has(upperNorm)) return upperNorm;
  const upperBase = base.toUpperCase();
  return DEEPL_TARGET_LANGS.has(upperBase) ? upperBase : null;
}

/**
 * 跨服务语言码映射，准确覆盖全部 48 个服务 ID（含部分变体别名）。
 * @param {string} serviceId 服务 ID
 * @param {string} code 源/目标语种代码
 * @param {"from"|"to"} [role="to"] 映射角色
 * @param {object} [opts] 可选服务子选项（如 `{ engine: "niutrans" }`、`{ v3: true }`）
 * @returns {string | null} 对应服务官方代码；不支持该语种或角色时返回 `null`
 */
export function mapLang(serviceId, code, role = "to", opts = undefined) {
  const sid = String(serviceId ?? "").trim().toLowerCase();
  const isFrom = role === "from";
  const norm = normalizeLangCode(code);
  if (!sid) return norm || null;

  const base = primarySubtag(norm);

  switch (sid) {
    // ── 有道系列：有道智云 / 有道子曰大模型 / 有道免费 ──
    case "youdao":
    case "youdaozhiyun":
    case "youdaozhiyunllm": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh-CHS";
      if (norm === "zh-Hant") return "zh-CHT";
      if (norm === "yue") return "yue";
      if (base === "en") return "en";
      return base || null;
    }

    // ── 百度通用 / 百度垂直领域（全量专有码）──
    case "baidu":
    case "baidufield": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (Object.prototype.hasOwnProperty.call(BAIDU_LANG_MAP, norm)) {
        return BAIDU_LANG_MAP[norm];
      }
      if (Object.prototype.hasOwnProperty.call(BAIDU_LANG_MAP, base)) {
        return BAIDU_LANG_MAP[base];
      }
      return null;
    }

    // ── 腾讯云 TMT ──
    case "tencent": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zh-TW";
      return TENCENT_SUPPORTED.has(base) ? base : null;
    }

    // ── 腾讯 TranSmart ──
    case "tencenttransmart": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw" || norm === "yue") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zh-TW";
      return base || null;
    }

    // ── 阿里云 MT ──
    case "aliyun": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zh-tw";
      if (norm === "yue") return "yue";
      return base || null;
    }

    // ── 阿里云百炼 Qwen-MT（英文全称）──
    case "qwenmt": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (Object.prototype.hasOwnProperty.call(QWENMT_LANG_MAP, norm)) {
        return QWENMT_LANG_MAP[norm];
      }
      if (Object.prototype.hasOwnProperty.call(QWENMT_LANG_MAP, base)) {
        return QWENMT_LANG_MAP[base];
      }
      return null;
    }

    // ── 彩云小译 ──
    case "caiyun": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      let mapped = null;
      if (norm === "zh-Hans") mapped = "zh";
      else if (norm === "zh-Hant") mapped = "zh-Hant";
      else if (CAIYUN_CORE_LANGS.has(base) || CAIYUN_SOURCE_ONLY_LANGS.has(base)) mapped = base;
      if (!mapped) return null;
      if (!isFrom && !CAIYUN_CORE_LANGS.has(mapped)) return null;
      return mapped;
    }

    // ── 小牛翻译开放平台 ──
    case "niutranspro":
    case "niutrans": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "cht";
      if (norm === "yue") return "yue";
      return base || null;
    }

    // ── 火山引擎官方 API ──
    case "huoshan": {
      if (!norm || norm === "auto") return isFrom ? "" : null;
      if (norm === "yue") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zh-Hant";
      if (norm === "wyw") return "lzh";
      return base || null;
    }

    // ── 火山网页版（裸码，不支持输出繁体）──
    case "huoshanweb": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw" || norm === "yue") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return isFrom ? "zh" : null;
      return base || null;
    }

    // ── 讯飞自研（cn，不支持繁体）/ 讯飞小牛（cn / cht）──
    case "xftrans":
    case "xftrans-niutrans":
    case "xftrans_niutrans":
    case "xftrans:niutrans":
    case "xfniutrans": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      const isNiuEngine =
        sid !== "xftrans" ||
        opts?.engine === "niutrans" ||
        opts?.xftransEngine === "niutrans";
      if (norm === "zh-Hans") return "cn";
      if (norm === "zh-Hant") return isNiuEngine ? "cht" : null;
      if (norm === "yue") return "yue";
      return base || null;
    }

    // ── DeepL 官方 Free / Pro ──
    case "deeplfree":
    case "deeplpro":
    case "deepl": {
      return mapDeepLCore(norm, role, { autoFrom: "", hansTo: "ZH-HANS" });
    }

    // ── DeepLX 免费 / DeepLX(API) ──
    case "deeplx": {
      return mapDeepLCore(norm, role, { autoFrom: "auto", hansTo: "ZH" });
    }
    case "deeplcustom": {
      return mapDeepLCore(norm, role, { autoFrom: "AUTO", hansTo: "ZH" });
    }

    // ── Bing 免费 / 微软 Azure Translator v3 ──
    case "bing":
    case "microsoft": {
      if (!norm || norm === "auto") return isFrom ? "" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh-Hans";
      if (norm === "zh-Hant") return "zh-Hant";
      if (norm === "yue") return "yue";
      if (norm === "pt-PT") return "pt-pt";
      if (norm === "pt-BR" || norm === "pt") return "pt";
      if (base === "no") return "nb";
      return base || null;
    }

    // ── Google / Google(API)（from 与 to 均映射 zh-Hans->zh-CN, zh-Hant->zh-TW）──
    case "google":
    case "googleapi": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh-CN";
      if (norm === "zh-Hant") return "zh-TW";
      if (norm === "pt-BR" || norm === "pt-PT" || norm === "pt") return "pt";
      if (norm === "yue") return "yue";
      return base || null;
    }

    // ── MyMemory（不支持 auto；from 与 to 均映射 zh-Hans->zh-CN, zh-Hant->zh-TW）──
    case "mymemory": {
      if (!norm || norm === "auto") return null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh-CN";
      if (norm === "zh-Hant") return "zh-TW";
      if (norm === "en-US" || norm === "en-GB" || norm === "pt-BR" || norm === "pt-PT") {
        return norm;
      }
      return base || null;
    }

    // ── CNKI 学术翻译（仅中英互译）──
    case "cnki": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
      if (base === "en") return "en";
      return null;
    }

    // ── 金山词霸 iCIBA ──
    case "iciba": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw" || norm === "yue") return null;
      if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
      return base || null;
    }

    // ── 海词翻译（封装 Microsoft V2 Ajax）──
    case "haici": {
      if (!norm || norm === "auto") return isFrom ? "" : null;
      if (norm === "wyw" || norm === "yue") return null;
      if (norm === "zh-Hans") return "zh-CHS";
      if (norm === "zh-Hant") return "zh-CHT";
      return base || null;
    }

    // ── LibreTranslate ──
    case "libretranslate": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw" || norm === "yue") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zt";
      return base || null;
    }

    // ── MTranServer v2（zh）/ v3（zh-Hans / zh-Hant）──
    case "mtranserver":
    case "mtranserver-v2":
    case "mtranserver_v2":
    case "mtranserver:v2":
    case "mtranserverv2":
    case "mtranserver-v3":
    case "mtranserver_v3":
    case "mtranserver:v3":
    case "mtranserverv3": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      const isV3 =
        sid.includes("v3") ||
        Boolean(opts?.v3 ?? opts?.mtranserverV3 ?? opts?.version === "v3");
      if (norm === "zh-Hans") return isV3 ? "zh-Hans" : "zh";
      if (norm === "zh-Hant") return isV3 ? "zh-Hant" : "zh";
      return base || null;
    }

    // ── NLLB（FLORES-200，不支持 auto）──
    case "nllb": {
      if (!norm || norm === "auto") return null;
      if (FLORES_CODE_RE.test(norm)) return norm;
      if (Object.prototype.hasOwnProperty.call(FLORES_200_MAP, norm)) {
        return FLORES_200_MAP[norm];
      }
      if (Object.prototype.hasOwnProperty.call(FLORES_200_MAP, base)) {
        return FLORES_200_MAP[base];
      }
      return null;
    }

    // ── Pot 本地桌面触发 ──
    case "pot": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      return norm;
    }

    // ── WordsTalk（自动判断中英方向）──
    case "wordstalk": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
      if (base === "en") return "en";
      return base || null;
    }

    // ── OpenL 多引擎聚合 ──
    case "openl": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "wyw") return null;
      if (norm === "zh-Hans") return "zh";
      if (norm === "zh-Hant") return "zh-TW";
      return base || null;
    }

    // ── 7 个 LLM 引擎 + LLM 智能词典（自然语言全称）──
    case "chatgpt":
    case "azuregpt":
    case "claude":
    case "gemini":
    case "customgpt1":
    case "customgpt2":
    case "customgpt3":
    case "llmdict": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      return getLangEnglishName(norm) || norm;
    }

    // ── 8 个传统词典服务 ──
    case "cambridgedict": {
      if (isFrom) {
        if (!norm || norm === "auto" || base === "en") return "en";
        return null;
      }
      if (!norm || norm === "auto") return null;
      return CAMBRIDGE_DICT_MAP[norm] || CAMBRIDGE_DICT_MAP[base] || null;
    }

    case "youdaodict": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
      if (base === "en" || base === "ja" || base === "ko" || base === "fr") return base;
      return null;
    }

    case "bingdict": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans") return "zh-Hans";
      if (norm === "zh-Hant") return "zh-Hant";
      if (base === "en") return "en";
      return null;
    }

    case "collinsdict": {
      if (isFrom) {
        if (!norm || norm === "auto" || base === "en") return "en";
        return null;
      }
      if (norm === "zh-Hans" || norm === "zh-Hant") return "english-chinese";
      if (base === "en") return "english";
      return null;
    }

    case "haicidict": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
      if (base === "en") return "en";
      return null;
    }

    case "freedictionaryapi": {
      if (isFrom) {
        if (!norm || norm === "auto" || base === "en") return "en";
        return null;
      }
      return base === "en" ? "en" : null;
    }

    case "webliodict": {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      if (base === "en") return "en";
      if (base === "ja") return "ja";
      return null;
    }

    case "gramotadict": {
      if (isFrom) {
        if (!norm || norm === "auto" || base === "ru") return "ru";
        return null;
      }
      return base === "ru" ? "ru" : null;
    }

    default: {
      if (!norm || norm === "auto") return isFrom ? "auto" : null;
      return norm;
    }
  }
}

// ───────────────────────── 保守语言推断 guessLanguage ─────────────────────────

// 严格互斥的繁简高频差异字表（用于保守区分 zh-Hant 与 zh-Hans）
const TRAD_ONLY_RE =
  /[體國學經會實說這為們與對點時後從來動開關發現問義無應將還讓給進過種樣書語譯電網際軟資訊處環選擇檢測臺灣裏號葉廣當畫車馬鳥魚風飛龍齊齡齒龜萬專業嚴豐臨麗舉麼儀價優儲兒黨蘭興養獸內冊寫軍農決況凍淨準涼減幾憑擊劉則創刪別劑劍劇辦務勵勸匯區協單賣衛卻廠壓厭厲廁縣參雙變敘疊嘆聽啟吳員響喚圍園圓圖團聖場塊堅報塗墳壞壟壯壽夠夢夥夾奪奮獎奧婦媽孫寧寶審寬寵尋導爾塵嘗層屬岡島峽嶺嶽歲豈嵐幣師帳帶幫幹莊慶廬庫龐廢異棄張強彈歸錄復徵徹憶懷懸戀戲戶掙掛採揮損搖攝擺攜擴擾攔攤據擠擬擱擲敗敵數齋斷東條楊極構槍楓榮樂樓標樞樹機橫檔櫃權歐欽歡歷殘殺毀畢氣漢湯溝溫滄滅滌滬滯滲滿潔潛潤澤濟濕濤濫濱灘煙煩熱燈燒營燦燭爐爭愛爺牆牽犧狀獨狹獅獄獲獻產畝疇療監蓋盤盧眾睜瞞矚矯礦碼磚磯確礙礎禮禱禍禦禪離稱穀積穎穩窮窯竄窩窺競筆築籌簡簽籃籠類糧雜紀約紅級紙紛細終組結絕絡統絲絹綁維綱緊緒線緝練編緩緬緯縮縱總績織繕繞繪繳繼續羅罰罷罵羈習聯聲聰職肅脅脈脫脹腦腳臉騰臘舊館艦艱豔節蓮蔥蔣蕭薩藥蘇蘋虛虧蟲蝦螢蟬蟻蠅蠟蠱術補裝製複褲襲見觀規視覽覺親計訂認討訓議記講許論設訪證評識訴診詞試詩誠話誕詢該詳誤請諸諾讀課調誰諦謎謝謹譜護譽貝貞負財貢貧貨販貪貫責貴買貸費貼貿賀賈賊賑賓賜賞賠賢賤賦質賬賭賴賺購賽贊贈贏趕趙趨跡踐踴蹤躍躋軌軒轉輪轟輕載較輔輛輩輝輯輸轄轍辭運達違遙遜遞遠適遲遷遺遼邁邊邏郵鄉鄰鄭鄧醬釀釋針釘釣鈣鈍鈔鐘鋼錢錦錫錯鍋鍵鎮鏈銷鎖鎧鐵鑄鑑門閃閉閒悶閏間閘閣閥閱闊闌闡闢陰陳陸陽階隊際隨隱險隻雞難雲霧靂靈靜韓韻頁頂頃項順須頑顧頓頒頌預領頗頸頻顆題額顏願顛顯飄飢飯飲飾飽飼餅餘駐駕駿騎騙騷驅驗驚驛髮鬆鬧鬱魯鮮鯨鳴鳳鴉鴨鴻鵝鶴鷹麥麵黃]/g;

const SIMP_ONLY_RE =
  /[体国学经会实说这为们与对点时后从来动开关发现问义无应将还让给进过种样书语译电网际软资讯处环选择检测台湾里号叶广当画车马鸟鱼风飞龙齐龄齿龟万专业严丰临丽举么仪价优储儿党兰兴养兽内册写军农决况冻净准凉减几凭击刘则创删别剂剑剧办务励劝汇区协单卖卫却厂压厌厉厕县参双变叙叠叹听启吴员响唤围园圆图团圣场块坚报涂坟坏垄断壮寿够梦伙夹夺奋奖奥妇妈孙宁宝审宽宠寻导尔尘尝层属冈岛峡岭岳岁岂岚币师帐带帮干庄庆庐库庞废异弃张强弹归录复征彻忆怀悬恋戏户挣挂采挥损摇摄摆携扩扰拦摊据挤拟搁掷败敌数斋断东条杨极构枪枫荣乐楼标枢树机横档柜权欧钦欢历残杀毁毕气汉汤沟温沧灭涤沪滞渗满洁潜润泽济湿涛滥滨滩烟烦热灯烧营灿烛炉争爱爷墙牵牺状独狭狮狱获献产亩畴疗监盖盘卢众睁瞒瞩矫矿码砖矶确碍础礼祷祸御禅离称谷积颖稳穷窑窜窝窥竞笔筑筹简签篮笼类粮杂纪约红级纸纷细终组结绝络统丝绢绑维纲紧绪线缉练编缓缅纬缩纵总绩织缮绕绘缴继续罗罚罢骂羁习联声聪职肃胁脉脱胀脑脚脸腾腊旧馆舰艰艳节莲葱蒋萧萨药苏苹虚亏虫虾萤蝉蚁蝇蜡蛊术补装制裤袭见观规视览觉亲计订认讨训议记讲许论设访证评识诉诊词试诗诚话诞询该详误请诸诺读课调谁谛谜谢谨谱护誉贝贞负财贡贫货贩贪贯责贵买贷费贴贸贺贾贼赈宾赐赏赔贤贱赋质账赌赖赚购赛赞赠赢赶赵趋迹践踊踪跃跻轨轩转轮轰轻载较辅辆辈辉辑输辖辙辞运达违遥逊递远适迟迁遗辽迈边逻邮乡邻郑邓酱酿释针钉钓钙钝钞钟钢钱锦锡错锅键镇链销锁铠铁铸鉴门闪闭闲闷闰间闸阁阀阅阔阑阐辟阴陈陆阳阶队际随隐险只鸡难云雾雳灵静韩韵页顶顷项顺须顽顾顿颁颂预领颇颈频颗题额颜愿颠显飘饥饭饮饰饱饲饼余驻驾骏骑骗骚驱验惊驿松闹郁鲁鲜鲸鸣凤鸦鸭鸿鹅鹤鹰麦面黄]/g;

// 拉丁语系高频特征词与权重（保守识别：避免无证据的拉丁串一律猜成 en）
const LATIN_WORD_WEIGHTS = {
  en: {
    the: 2.5, and: 1.8, is: 1.5, are: 1.8, was: 2, were: 2, been: 2, being: 2,
    have: 2, has: 2, had: 2, does: 2, did: 2, will: 2, would: 2.2, could: 2.2,
    should: 2.2, shall: 2, might: 2, must: 1.8, this: 2, that: 2, these: 2.2,
    those: 2.2, with: 2, from: 2, into: 2, about: 2, above: 2, below: 2,
    between: 2, through: 2.2, during: 2, before: 2, after: 2, under: 2, over: 1.8,
    again: 2, further: 2, then: 2, once: 1.8, here: 1.8, there: 2, when: 2,
    where: 2, why: 2, how: 2, both: 2, each: 2, few: 2, more: 1.8, most: 1.8,
    other: 2, some: 2, such: 2, only: 2, own: 1.8, same: 1.8, than: 2, too: 1.8,
    very: 2, just: 1.8, because: 2.2, while: 2, which: 2.2, what: 2, who: 2,
    their: 2.2, they: 2.2, them: 2, your: 2, you: 1.8, our: 2, we: 1.5, she: 2,
    her: 1.8, his: 1.8, him: 1.8, its: 2, not: 1.8, but: 1.8, for: 1.4, of: 1.4,
    to: 1.0, in: 0.7, on: 0.8, at: 0.9, by: 1.2, an: 1.2, as: 0.8, or: 1.0,
    if: 1.2, can: 1.5, hello: 2.5, world: 1.8, please: 2.2, thank: 2.2, thanks: 2.2,
    however: 2.5, therefore: 2.5, although: 2.5, whereas: 2.5, provides: 2,
    using: 2, based: 1.8, results: 1.8, study: 1.8, paper: 1.6, method: 1.8,
    quick: 1.8, brown: 1.8, jumps: 1.8, lazy: 1.8, test: 1.2, sentence: 2,
    language: 2, translation: 2, text: 1.2, english: 2.5,
  },
  fr: {
    le: 1.8, la: 0.8, les: 2, des: 2, une: 2.2, un: 0.8, est: 1.8, sont: 2.2,
    dans: 2.5, pour: 2.5, avec: 2.5, sur: 2, pas: 2, plus: 1.8, mais: 2.5,
    qui: 1.5, que: 1.0, aux: 2.5, cette: 2.5, cet: 2.5, ces: 2.2, nous: 2.5,
    vous: 2.5, ils: 2.5, elles: 2.5, être: 3, avoir: 2.5, faire: 2.2, très: 3,
    aussi: 2.5, comme: 2.2, tout: 2.2, tous: 2.2, sans: 2.2, sous: 2.2,
    entre: 1.0, dont: 2.5, où: 3, leur: 2.5, leurs: 2.5, peut: 2.5, deux: 2.5,
    après: 3, avant: 2.2, encore: 2.5, ainsi: 2.5, alors: 2.5, donc: 2.5,
    chez: 2.5, depuis: 2.5, pendant: 2.5, toujours: 2.5, chaque: 2.5, moins: 2.5,
    autres: 2.5, autre: 2.2, bonjour: 3, merci: 3, français: 3.5, française: 3.5,
    comment: 2.2, allez: 2.5, aujourd: 3, hui: 2.5, monde: 2.5, texte: 2.2,
    traduction: 2.5, langue: 2.5, voici: 2.5, voilà: 3,
  },
  de: {
    der: 2.2, die: 2, das: 2.5, und: 2.5, ist: 2.5, nicht: 2.5, ein: 2.2,
    eine: 2.5, einen: 2.5, einem: 2.5, einer: 2.5, eines: 2.5, mit: 2.2,
    für: 3, von: 2.2, auf: 2.5, den: 1.8, dem: 2.2, des: 1.2, sich: 2.5,
    auch: 2.5, werden: 2.5, wird: 2.5, oder: 2.5, aber: 2.5, über: 3, durch: 2.5,
    nach: 2.5, bei: 2.2, aus: 2.2, wie: 2.5, sind: 2.5, war: 1.8, haben: 2.5,
    hat: 1.8, kann: 2.5, dass: 3, sehr: 2.5, mehr: 2.5, zum: 2.5, zur: 2.5,
    diese: 2.5, dieser: 2.5, dieses: 2.5, zwischen: 2.8, während: 3, können: 3,
    müssen: 3, guten: 2.5, morgen: 2, danke: 3, hallo: 2.5, deutsch: 3,
    deutsche: 3, wissenschaft: 3, forschung: 3, sprache: 3, übersetzung: 3.5,
    wichtiger: 2.5, beitrag: 2.5, modernen: 2,
  },
  es: {
    el: 1.6, los: 2.2, las: 2.2, del: 1.5, una: 1.0, unos: 2.5, unas: 2.5,
    por: 1.2, para: 1.2, con: 1.2, sin: 2.2, sobre: 1.5, entre: 1.0, pero: 2.5,
    porque: 1.5, como: 1.2, más: 2.8, muy: 2.5, también: 3, todo: 1.5, todos: 1.5,
    toda: 1.5, todas: 1.5, esta: 1.5, este: 1.5, estos: 2.5, estas: 2.5, esto: 2.5,
    eso: 2.5, ese: 2.2, esa: 2.2, son: 1.5, fue: 2.5, ser: 1.2, estar: 1.5,
    está: 2.0, están: 2.8, tiene: 2.5, tienen: 2.5, hacer: 2.5, puede: 2.5,
    pueden: 2.5, desde: 1.5, hasta: 2.5, donde: 2.5, cuando: 2.5, quien: 2.5,
    cual: 2.5, según: 3, hacia: 2.5, aunque: 2.5, mientras: 2.5, después: 3,
    antes: 1.5, siempre: 2.5, nunca: 2.2, hola: 3, gracias: 3, español: 3.5,
    española: 3.5, buenos: 2.5, días: 3, cómo: 3, estás: 3, prueba: 2.5,
    traducción: 3, idioma: 2.2, qué: 2.8, y: 1.5,
  },
  pt: {
    não: 3.5, nao: 2.8, uma: 2.5, umas: 2.8, uns: 2.5, dos: 2.2, das: 1.2,
    nos: 1.8, nas: 2.2, pelo: 2.5, pela: 2.5, pelos: 2.5, pelas: 2.5, com: 2.5,
    sem: 2.5, para: 1.2, por: 1.2, mais: 1.5, muito: 2.8, também: 3.5, tambem: 2.5,
    como: 1.2, mas: 2.2, porque: 1.5, quando: 2.2, onde: 2.5, quem: 2.8,
    qual: 2.0, quais: 2.8, isso: 2.8, isto: 2.8, esse: 2.2, essa: 2.2, este: 1.5,
    esta: 1.5, estes: 2.2, estas: 2.2, são: 3.5, sao: 2.5, foi: 2.8, ser: 1.2,
    estar: 1.5, está: 2.0, estão: 3.5, tem: 2.5, têm: 3.5, fazer: 2.8, pode: 2.8,
    podem: 2.8, entre: 1.0, sobre: 1.5, desde: 1.5, até: 3, ainda: 2.8,
    depois: 2.8, antes: 1.5, sempre: 2.0, agora: 2.8, tudo: 2.8, todos: 1.5,
    todas: 1.5, você: 3.5, voce: 2.8, eles: 2.8, elas: 2.8, seu: 2.5, sua: 2.2,
    seus: 2.8, suas: 2.8, olá: 3.5, obrigado: 3.5, obrigada: 3.5, português: 3.5,
    portuguesa: 3.5, bom: 2.5, dia: 1.8, bem: 2.5, tradução: 3.5, língua: 3,
    ao: 2.2, aos: 2.5, ou: 1.8, em: 2.2, os: 1.8, as: 0.8, do: 1.5, da: 1.2,
    no: 1.0, na: 1.5, um: 2.2, é: 2.2,
  },
  it: {
    il: 2.0, lo: 1.5, gli: 2.8, della: 2.8, dello: 2.8, delle: 2.8, degli: 2.8,
    dei: 2.5, nel: 2.5, nella: 2.8, nello: 2.8, nelle: 2.8, negli: 2.8, nei: 2.5,
    sul: 2.5, sulla: 2.8, sulle: 2.8, sui: 2.5, dal: 2.5, dalla: 2.8, dalle: 2.8,
    dai: 2.5, al: 1.5, alla: 2.5, alle: 2.5, agli: 2.8, che: 2.5, non: 2.0,
    per: 2.0, con: 1.2, sono: 2.5, è: 2.2, essere: 2.8, avere: 2.8, questo: 2.8,
    questa: 2.8, questi: 2.8, queste: 2.8, quello: 2.8, quella: 2.8, anche: 2.8,
    come: 2.2, più: 3.2, molto: 2.8, tutto: 2.8, tutti: 2.8, tutte: 2.8,
    perché: 3.2, perche: 2.8, quando: 2.0, dove: 2.8, cosa: 2.5, può: 3.2,
    possono: 2.8, fare: 2.5, stato: 2.5, stata: 2.5, stati: 2.5, dopo: 2.8,
    prima: 2.2, sempre: 2.0, ancora: 2.8, quindi: 2.8, mentre: 2.8, oppure: 2.8,
    senza: 2.8, tra: 2.5, fra: 2.5, verso: 2.5, ciao: 3.5, grazie: 3.5,
    italiano: 3.5, italiana: 3.5, buongiorno: 3.5, stai: 2.8, testo: 2.8,
    traduzione: 3, lingua: 2.5, una: 1.0, uno: 2.0, di: 1.8, da: 1.2, in: 0.7,
    su: 1.5, ma: 2.0, se: 1.2, ci: 1.8, vi: 1.5, si: 1.2,
  },
  nl: {
    het: 2.5, een: 2.5, van: 2.5, dat: 2.2, niet: 2.8, zijn: 2.8, voor: 2.8,
    met: 2.2, ook: 2.8, maar: 2.8, worden: 2.8, deze: 2.8, naar: 2.8, bij: 2.8,
    uit: 2.5, heeft: 2.8, kan: 2.0, door: 2.5, aan: 2.5, omdat: 2.8, nederlands: 3.5,
  },
  tr: {
    ve: 1.5, bir: 2.5, bu: 2.2, için: 3.2, ile: 2.2, olan: 2.5, olarak: 2.8,
    daha: 2.8, çok: 3.2, gibi: 2.8, türkçe: 3.5, merhaba: 3.5, teşekkür: 3.5,
  },
  pl: {
    jest: 2.8, nie: 2.0, się: 3.2, oraz: 2.8, przez: 2.8, dla: 2.5, jako: 2.5,
    który: 3.2, może: 3.2, polski: 3.5, cześć: 3.5, dziękuję: 3.5,
  },
  sv: {
    och: 2.8, att: 2.5, det: 2.2, som: 2.2, för: 3.0, med: 2.2, inte: 2.8,
    har: 2.2, till: 2.5, är: 3.0, från: 3.2, kan: 2.0, men: 2.0, ett: 2.5,
    den: 1.5, på: 3.0, svenska: 3.5,
  },
};

function isNonLinguisticTechnical(trimmed) {
  if (!trimmed) return true;
  // 纯 URL / 邮箱 / DOI / arXiv / UUID / 十六进制哈希 / 文件路径 / 纯数字与符号
  if (/^(?:https?:\/\/|ftp:\/\/|mailto:|www\.)\S+$/i.test(trimmed)) return true;
  if (/^(?:doi:\s*)?10\.\d{4,9}\/\S+$/i.test(trimmed)) return true;
  if (/^arxiv:\d{4}\.\d+(?:v\d+)?$/i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) return true;
  if (/^(?:0x)?[0-9a-f]{16,}$/i.test(trimmed)) return true;
  // Windows 路径（C:\... 或 C:/... 或 \\server\...）或 Unix 路径（/usr/bin/...、./foo/bar）
  if (/^[a-zA-Z]:[\\/][^\r\n]*$/.test(trimmed)) return true;
  if (/^\\\\[^\\\s]+\\[^\r\n]*$/.test(trimmed)) return true;
  if (/^(?:\.{1,2}\/|\/)(?:[\w.@-]+\/)+[\w.@-]*$/.test(trimmed)) return true;
  // 纯数字、标点、数学符号、版本号
  if (/^[\d\s.,+\-*/=<>()[\]{}:;!?@#$%^&|~`"'\\/_vV]+$/.test(trimmed)) return true;
  // 纯全大写短缩写（如 API, HTTP, JSON, PDF, CUDA）
  if (/^[A-Z0-9_-]{1,12}$/.test(trimmed)) return true;
  // 单一代码标识符（snake_case / camelCase / foo.bar）
  if (!/\s/.test(trimmed) && (/[a-z][A-Z]/.test(trimmed) || /_/.test(trimmed) || /\w+\.\w+/.test(trimmed))) {
    return true;
  }
  return false;
}

/**
 * 保守推断文本语言：过滤短串、URL、DOI、文件路径、纯数字及无明显语言特征的拉丁串。
 * 无法高置信判定时返回 `null`，绝不把所有拉丁语一律猜成 `"en"`。
 */
export function guessLanguage(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 2) return null;
  if (isNonLinguisticTechnical(trimmed)) return null;

  // 剥离夹杂的 URL / DOI / 邮箱 / 文件路径后再分析语言特征
  const cleaned = trimmed
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/(?:doi:\s*)?10\.\d{4,9}\/\S+/gi, " ")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, " ")
    .replace(/[a-zA-Z]:[\\/]\S+/g, " ")
    .replace(/(?:^|\s)(?:\.{1,2}\/|\/)(?:[\w.@-]+\/)+[\w.@-]*/g, " ")
    .trim();

  if (!cleaned || cleaned.length < 2) return null;

  // 1. 统计各文字系统字符数
  const kanaCount = (cleaned.match(/[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/g) || []).length;
  const hangulCount = (cleaned.match(/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g) || []).length;
  const hanCount = (cleaned.match(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g) || []).length;
  const cyrillicCount = (cleaned.match(/[\u0400-\u04FF]/g) || []).length;
  const arabicCount = (cleaned.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
  const hebrewCount = (cleaned.match(/[\u0590-\u05FF]/g) || []).length;
  const thaiCount = (cleaned.match(/[\u0E00-\u0E7F]/g) || []).length;
  const devanagariCount = (cleaned.match(/[\u0900-\u097F]/g) || []).length;
  const greekCount = (cleaned.match(/[\u0370-\u03FF\u1F00-\u1FFF]/g) || []).length;
  const latinCount = (cleaned.match(/[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g) || []).length;

  const totalLetters =
    kanaCount +
    hangulCount +
    hanCount +
    cyrillicCount +
    arabicCount +
    hebrewCount +
    thaiCount +
    devanagariCount +
    greekCount +
    latinCount;

  if (totalLetters < 2) return null;

  // 2. 非拉丁高区分度文字系统优先判定
  if (kanaCount >= 2 || (kanaCount >= 1 && kanaCount + hanCount >= 2 && kanaCount + hanCount >= latinCount)) {
    return "ja";
  }
  if (hangulCount >= 2 && hangulCount >= latinCount * 0.5) {
    return "ko";
  }
  if (hanCount >= 2 && hanCount / totalLetters >= 0.25) {
    const tradMatches = (cleaned.match(TRAD_ONLY_RE) || []).length;
    const simpMatches = (cleaned.match(SIMP_ONLY_RE) || []).length;
    if (tradMatches > simpMatches && tradMatches >= 1) {
      return "zh-Hant";
    }
    return "zh-Hans";
  }
  if (cyrillicCount >= 3 && cyrillicCount / totalLetters >= 0.4) {
    const ukChars = (cleaned.match(/[іїєґІЇЄҐ]/g) || []).length;
    const ruChars = (cleaned.match(/[ыэъёЫЭЪЁ]/g) || []).length;
    if (ukChars > 0 && ukChars >= ruChars) return "uk";
    return "ru";
  }
  if (arabicCount >= 3 && arabicCount / totalLetters >= 0.4) {
    return "ar";
  }
  if (hebrewCount >= 2 && hebrewCount / totalLetters >= 0.4) {
    return "he";
  }
  if (thaiCount >= 3 && thaiCount / totalLetters >= 0.4) {
    return "th";
  }
  if (devanagariCount >= 3 && devanagariCount / totalLetters >= 0.4) {
    return "hi";
  }
  if (greekCount >= 3 && greekCount / totalLetters >= 0.4) {
    return "el";
  }

  // 3. 越南语（特有叠加变音符号 + đ/ơ/ư/ă）
  if (latinCount >= 3) {
    const viChars = (cleaned.match(/[\u1EA0-\u1EF9đĐơƠưƯăĂ]/g) || []).length;
    if (viChars >= 2) return "vi";
    if (viChars >= 1 && /\b(?:của|và|không|là|trong|được|người|một|những|này|cho|với|xin|chào|tiếng|việt)\b/i.test(cleaned)) {
      return "vi";
    }
  }

  // 4. 拉丁语系保守识别（需要明确特征词或专属变音符号，绝不默认回退为 en）
  if (latinCount < 4) return null;

  const scores = {
    en: 0,
    fr: 0,
    de: 0,
    es: 0,
    pt: 0,
    it: 0,
    nl: 0,
    tr: 0,
    pl: 0,
    sv: 0,
  };

  // 专属字符/标点线索
  if (/ß/.test(cleaned)) scores.de += 4;
  const deUmlauts = (cleaned.match(/[äöüÄÖÜ]/g) || []).length;
  if (deUmlauts > 0) scores.de += Math.min(deUmlauts * 1.2, 4);

  const esExclusive = (cleaned.match(/[ñÑ¿¡]/g) || []).length;
  if (esExclusive > 0) scores.es += esExclusive * 3.5;

  const ptExclusive = (cleaned.match(/[ãõÃÕ]/g) || []).length;
  if (ptExclusive > 0) scores.pt += ptExclusive * 3.5;

  const frExclusive = (cleaned.match(/[œæŒÆêëîïûùÊËÎÏÛÙ]/g) || []).length;
  if (frExclusive > 0) scores.fr += Math.min(frExclusive * 1.5, 4.5);
  if (/ç/i.test(cleaned)) {
    scores.fr += 1.2;
    scores.pt += 1.2;
    scores.tr += 1.2;
  }

  const trExclusive = (cleaned.match(/[ğĞşŞıİ]/g) || []).length;
  if (trExclusive > 0) scores.tr += trExclusive * 3.5;

  const plExclusive = (cleaned.match(/[ąćęłńśźżĄĆĘŁŃŚŹŻ]/g) || []).length;
  if (plExclusive > 0) scores.pl += plExclusive * 3.5;

  const svExclusive = (cleaned.match(/[åÅ]/g) || []).length;
  if (svExclusive > 0) scores.sv += svExclusive * 2.5;

  // 省音缩合词线索
  const frElisions = (cleaned.match(/\b(?:l'|d'|qu'|n'|s'|c'|j'|m'|t'|aujourd'hui)/gi) || []).length;
  if (frElisions > 0) scores.fr += frElisions * 2.2;

  const itElisions = (cleaned.match(/\b(?:dell'|nell'|sull'|all'|dall'|un'|c'è)/gi) || []).length;
  if (itElisions > 0) scores.it += itElisions * 2.5;

  const enContractions = (cleaned.match(/\b[a-z]+(?:n't|'re|'ve|'ll|'m)\b/gi) || []).length;
  if (enContractions > 0) scores.en += enContractions * 2.5;

  // 分词统计各语种停用词/特征词得分
  const words = cleaned
    .toLowerCase()
    .match(/[a-z\u00C0-\u024F\u1E00-\u1EFF]+/g);
  if (!words || words.length === 0) return null;

  for (const w of words) {
    for (const [lang, dict] of Object.entries(LATIN_WORD_WEIGHTS)) {
      if (Object.prototype.hasOwnProperty.call(dict, w)) {
        scores[lang] += dict[w];
      }
    }
  }

  let bestLang = null;
  let bestScore = 0;
  let secondScore = 0;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestLang = lang;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // 保守阈值：需达到足够置信度且领先次高分，否则返回 null
  if (!bestLang || bestScore < 2.2) return null;
  if (secondScore > 0 && bestScore - secondScore < 0.8) return null;

  // 对于仅有 1 个短词且无非 ASCII 特征的拉丁串，需更高得分避免把专有名词/随机词误判
  if (words.length === 1 && bestScore < 2.8) return null;

  return bestLang;
}

// ───────────────────────── 禁用语言匹配 matchesDisabledLang ─────────────────────────

// 表示整个主语种家族的宽泛令牌（如 "zh"、"中文"、"en"、"英语"），可匹配对应所有区域/书写变体
const GENERIC_FAMILY_TOKEN_TO_PRIMARY = {
  zh: "zh",
  zho: "zh",
  中文: "zh",
  汉语: "zh",
  chinese: "zh",
  en: "en",
  eng: "en",
  英语: "en",
  英文: "en",
  english: "en",
  pt: "pt",
  por: "pt",
  葡萄牙语: "pt",
  葡语: "pt",
  portuguese: "pt",
};

function parseDisabledTokens(disabledStr) {
  if (!disabledStr) return [];
  if (Array.isArray(disabledStr)) {
    return disabledStr.map((x) => String(x ?? "").trim()).filter(Boolean);
  }
  return String(disabledStr)
    .split(/[,;，；、\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * 判断语言（代码或名称）是否命中用户配置的禁用自动翻译语言列表。
 * 同时支持规范码（zh-Hans）、兼容码（zh-CN/zh-CHS/jp）、主语种前缀（zh/en）及中英文语言名称（中文/简体中文/English）。
 */
export function matchesDisabledLang(langOrCode, disabledStr) {
  if (!langOrCode || !disabledStr) return false;
  const rawTarget = String(langOrCode).trim();
  if (!rawTarget) return false;

  const tokens = parseDisabledTokens(disabledStr);
  if (tokens.length === 0) return false;

  const targetLower = rawTarget.toLowerCase();
  const targetNorm = normalizeLangCode(rawTarget);
  const targetNormLower = targetNorm.toLowerCase();
  const targetPrimary = primarySubtag(targetNorm || rawTarget);
  const targetZhName = getLangName(targetNorm || rawTarget, "zh").toLowerCase();
  const targetEnName = getLangEnglishName(targetNorm || rawTarget).toLowerCase();
  const targetIsGenericFamily = Object.prototype.hasOwnProperty.call(
    GENERIC_FAMILY_TOKEN_TO_PRIMARY,
    targetLower
  );

  for (const token of tokens) {
    const tokenLower = token.toLowerCase();
    if (!tokenLower) continue;

    // 1. 直接字面相等或名称相等
    if (
      tokenLower === targetLower ||
      tokenLower === targetNormLower ||
      (targetZhName && tokenLower === targetZhName) ||
      (targetEnName && tokenLower === targetEnName)
    ) {
      return true;
    }

    // 2. 禁用项为宽泛主语种家族（如 "zh" / "中文" / "chinese" / "en" / "英语" / "pt"）
    if (Object.prototype.hasOwnProperty.call(GENERIC_FAMILY_TOKEN_TO_PRIMARY, tokenLower)) {
      if (GENERIC_FAMILY_TOKEN_TO_PRIMARY[tokenLower] === targetPrimary) {
        return true;
      }
      continue;
    }

    // 3. 规范化比对（如禁用 "zh-CN"/"简体中文"/"Simplified Chinese" 命中 "zh-Hans"；禁用 "jp"/"日语" 命中 "ja"）
    const tokenNorm = normalizeLangCode(token);
    const tokenNormLower = tokenNorm.toLowerCase();
    if (tokenNormLower && tokenNormLower === targetNormLower) {
      return true;
    }

    // 4. 禁用项是无子标签的通用主语种码（如 "fr"、"ja"），匹配其所有子标签形式（如 "fr-CA"）
    if (tokenNorm && !tokenNorm.includes("-") && tokenNormLower === targetPrimary) {
      return true;
    }

    // 5. 待检目标本身是宽泛主语种家族名（如 "中文" / "zh"）时，匹配同主语种下的默认规范项
    if (targetIsGenericFamily && primarySubtag(tokenNorm) === targetPrimary) {
      return true;
    }
  }

  return false;
}
