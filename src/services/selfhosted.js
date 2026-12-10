// 5 个外置配置 / 自建翻译服务（Group 1，徽标 📍）
// 全部采用纯标准 Web / ES2022 语法，无 Node 内置模块，无 eval / new Function。

import * as coreLanguages from "../core/languages.js";

const FLORES_200_MAP = {
  "zh-Hans": "zho_Hans",
  "zh-Hant": "zho_Hant",
  zh: "zho_Hans",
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
  cs: "ces_Latn",
  el: "ell_Grek",
  he: "heb_Hebr",
  iw: "heb_Hebr",
  hu: "hun_Latn",
  ro: "ron_Latn",
  sk: "slk_Latn",
  sl: "slv_Latn",
  bg: "bul_Cyrl",
  ms: "zsm_Latn",
  fa: "pes_Arab",
  bn: "ben_Beng",
  ta: "tam_Taml",
  ur: "urd_Arab",
  ca: "cat_Latn",
  hr: "hrv_Latn",
  sr: "srp_Cyrl",
};

function assertHttpUrl(raw, label = "Endpoint") {
  const s = String(raw || "").trim();
  if (!s) {
    throw new Error(`${label} is not configured`);
  }
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw new Error(`${label} is not a valid URL: ${s}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label} must use http or https protocol`);
  }
  return parsed.toString();
}

function makeHttpError(status, body) {
  const detail = String(body || "").slice(0, 200).replace(/\s+/g, " ").trim();
  const err = new Error(detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`);
  err.status = status;
  err.body = body;
  return err;
}

async function fetchJson(http, url, opts = {}) {
  const res = typeof http.requestJson === "function"
    ? await http.requestJson(url, opts)
    : await http.request(url, opts);
  if (res.ok === false || (typeof res.status === "number" && (res.status < 200 || res.status >= 300))) {
    throw makeHttpError(res.status, res.body);
  }
  let data = res.data;
  if (data === undefined) {
    const clean = String(res.body ?? "").replace(/^\uFEFF/, "").trim();
    data = clean ? JSON.parse(clean) : null;
  }
  return { data, status: res.status, headers: res.headers || {}, body: res.body };
}

async function fetchText(http, url, opts = {}) {
  const res = await http.request(url, opts);
  if (res.ok === false || (typeof res.status === "number" && (res.status < 200 || res.status >= 300))) {
    throw makeHttpError(res.status, res.body);
  }
  return { body: String(res.body ?? ""), status: res.status, headers: res.headers || {} };
}

function normalizeCode(languages, code) {
  if (!code) return "";
  if (typeof languages?.normalizeLangCode === "function") {
    return languages.normalizeLangCode(code);
  }
  const c = String(code).trim();
  const lower = c.toLowerCase();
  if (lower === "auto") return "auto";
  if (lower === "zh" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh-hans") return "zh-Hans";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant") return "zh-Hant";
  return c;
}

function primarySubtag(code) {
  return String(code || "").split(/[-_]/)[0].toLowerCase();
}

// ─────────────────────────── 1. DeepLX(API) ─────────────────────────────────

function mapDeepLCustomLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "AUTO" : "ZH";
  if (norm === "zh-Hans") return "ZH";
  if (norm === "zh-Hant") return role === "to" ? "ZH-HANT" : "ZH";
  const upper = norm.toUpperCase();
  if (role === "to" && (upper === "EN-US" || upper === "EN-GB" || upper === "PT-BR" || upper === "PT-PT")) {
    return upper;
  }
  return primarySubtag(norm).toUpperCase();
}

async function translateDeeplCustom(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const rawEndpoint = String(
    settings.deeplcustomEndpoint || settings["deeplcustom.endpoint"] || ""
  ).trim();
  if (!rawEndpoint) {
    throw new Error(
      "请先配置 DeepLX(API) 服务地址（例如 http://localhost:1188/translate）。" +
      " (Please configure deeplcustomEndpoint first.)"
    );
  }
  const endpoint = assertHttpUrl(rawEndpoint, "DeepLX(API) endpoint");

  const sourceLang = mapDeepLCustomLang(languages, req.from, "from");
  const targetLang = mapDeepLCustomLang(languages, req.to, "to");

  const headers = { "Content-Type": "application/json" };
  const token = String(req.secret || "").trim();
  if (token) {
    headers.Authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;
  }

  const { data } = await fetchJson(http, endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      text: raw,
      source_lang: sourceLang,
      target_lang: targetLang,
    }),
    signal: req.signal,
  });

  if (data?.code !== undefined && Number(data.code) !== 200) {
    throw new Error(data.message || data.msg || `DeepLX(API) error ${data.code}`);
  }
  const out =
    typeof data?.data === "string"
      ? data.data
      : Array.isArray(data?.alternatives) && typeof data.alternatives[0] === "string"
        ? data.alternatives[0]
        : null;
  if (out === null) {
    throw new Error("DeepLX(API): missing data field in response");
  }
  return {
    text: out,
    ...(typeof data?.source_lang === "string" ? { detectedFrom: data.source_lang.toLowerCase() } : {}),
  };
}

// ─────────────────────────── 2. LibreTranslate ──────────────────────────────

function mapLibreTranslateLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh";
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("libretranslate", norm, role);
    if (mapped) return mapped;
  }
  if (norm === "zh-Hans") return "zh";
  if (norm === "zh-Hant") return "zt";
  return primarySubtag(norm);
}

async function translateLibreTranslate(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const baseRaw = String(
    settings.libretranslateEndpoint || settings["libretranslate.endpoint"] || "http://localhost:5000"
  ).trim().replace(/\/+$/, "");
  const url = assertHttpUrl(
    baseRaw.endsWith("/translate") ? baseRaw : `${baseRaw}/translate`,
    "LibreTranslate endpoint"
  );

  const source = mapLibreTranslateLang(languages, req.from, "from");
  const target = mapLibreTranslateLang(languages, req.to, "to");
  const payload = {
    q: raw,
    source,
    target,
    format: "text",
  };
  const apiKey = String(req.secret || "").trim();
  if (apiKey) payload.api_key = apiKey;

  const { data } = await fetchJson(http, url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: req.signal,
  });

  if (data?.error) {
    throw new Error(String(data.error));
  }
  if (typeof data?.translatedText !== "string") {
    throw new Error("LibreTranslate: missing translatedText in response");
  }
  return {
    text: data.translatedText,
    ...(data?.detectedLanguage?.language ? { detectedFrom: data.detectedLanguage.language } : {}),
  };
}

// ───────────────────────────── 3. MTranServer ───────────────────────────────

function mapMTranServerLang(languages, code, role, isV3) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : (isV3 ? "zh-Hans" : "zh");
  if (norm === "zh-Hans") return isV3 ? "zh-Hans" : "zh";
  if (norm === "zh-Hant") return isV3 ? "zh-Hant" : "zh";
  return primarySubtag(norm);
}

async function translateMTranServer(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const endpoint = assertHttpUrl(
    settings.mtranserverEndpoint || settings["mtranserver.endpoint"] || "http://localhost:8989/translate",
    "MTranServer endpoint"
  );
  const isV3 = Boolean(settings.mtranserverV3 ?? settings["mtranserver.versionlabel"] ?? false);
  const from = mapMTranServerLang(languages, req.from, "from", isV3);
  const to = mapMTranServerLang(languages, req.to, "to", isV3);

  const headers = { "Content-Type": "application/json" };
  const token = String(req.secret || "").trim();
  if (token) {
    headers.Authorization = token;
  }

  const { data } = await fetchJson(http, endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ text: raw, from, to }),
    signal: req.signal,
  });

  if (data?.error) {
    throw new Error(String(data.error));
  }
  if (typeof data?.result !== "string") {
    throw new Error("MTranServer: missing result in response");
  }
  return { text: data.result };
}

// ─────────────────────────────── 4. NLLB ────────────────────────────────────

function mapNllbLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return null;
  // 若已传入 FLORES-200 码（如 eng_Latn / zho_Hans）直接放行
  if (/^[a-z]{3}_[A-Z][a-z]{3}$/.test(norm)) return norm;
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("nllb", norm, role);
    if (mapped && /^[a-z]{3}_[A-Z][a-z]{3}$/.test(mapped)) return mapped;
  }
  return FLORES_200_MAP[norm] || FLORES_200_MAP[primarySubtag(norm)] || null;
}

async function translateNllb(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  let resolvedFrom = normalizeCode(languages, req.from);
  if (!resolvedFrom || resolvedFrom === "auto") {
    const guessed = typeof languages?.guessLanguage === "function" ? languages.guessLanguage(raw) : null;
    if (!guessed) {
      throw new Error(
        "NLLB 不支持自动检测源语言，请明确选择源语言。" +
        " (NLLB requires an explicit source language.)"
      );
    }
    resolvedFrom = normalizeCode(languages, guessed);
  }

  const srcLang = mapNllbLang(languages, resolvedFrom, "from");
  const tgtLang = mapNllbLang(languages, req.to, "to");
  if (!srcLang || !tgtLang) {
    throw new Error(`NLLB: unsupported FLORES-200 language mapping (${req.from} -> ${req.to})`);
  }

  const mode = String(
    settings.nllbModel || settings.nllbMode || settings["nllb.model"] || "nllb-api"
  ).trim().toLowerCase();

  if (mode === "nllb-serve") {
    const base = String(
      settings.nllbServeEndpoint || settings["nllb.serveendpoint"] || settings.nllbEndpoint || "http://localhost:6060"
    ).trim().replace(/\/+$/, "");
    const url = assertHttpUrl(
      base.endsWith("/translate") ? base : `${base}/translate`,
      "NLLB-Serve endpoint"
    );
    const { data } = await fetchJson(http, url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: [raw],
        src_lang: srcLang,
        tgt_lang: tgtLang,
      }),
      signal: req.signal,
    });
    const translated = Array.isArray(data?.translation)
      ? data.translation.join("\n")
      : typeof data?.translation === "string"
        ? data.translation
        : typeof data?.result === "string"
          ? data.result
          : null;
    if (translated === null) {
      throw new Error("NLLB-Serve: missing translation in response");
    }
    return { text: translated, detectedFrom: resolvedFrom };
  }

  // 默认 nllb-api
  const base = String(
    settings.nllbApiEndpoint || settings["nllb.apiendpoint"] || settings.nllbEndpoint || "http://localhost:7860"
  ).trim().replace(/\/+$/, "");
  const apiUrl = assertHttpUrl(
    base.includes("/api/v4/translator")
      ? `${base}?${new URLSearchParams({ text: raw, source: srcLang, target: tgtLang }).toString()}`
      : `${base}/api/v4/translator?${new URLSearchParams({ text: raw, source: srcLang, target: tgtLang }).toString()}`,
    "NLLB-API endpoint"
  );

  const { body } = await fetchText(http, apiUrl, { method: "GET", signal: req.signal });
  const trimmed = body.trim();
  if (!trimmed) {
    throw new Error("NLLB-API: empty response");
  }
  try {
    const data = JSON.parse(trimmed);
    const translated =
      typeof data === "string"
        ? data
        : typeof data?.result === "string"
          ? data.result
          : typeof data?.translation === "string"
            ? data.translation
            : Array.isArray(data?.translation)
              ? data.translation.join("\n")
              : null;
    if (translated !== null) {
      return { text: translated, detectedFrom: resolvedFrom };
    }
  } catch {
    // 某些 nllb-api 端点直接返回纯文本译文
  }
  return { text: trimmed, detectedFrom: resolvedFrom };
}

// ─────────────────────────────── 5. Pot ─────────────────────────────────────

async function translatePot(req, env) {
  const http = env.http;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const port = Number(settings.potPort ?? settings["pot.port"] ?? 60828);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Pot: invalid port "${settings.potPort}"`);
  }

  const reqOpts = {
    method: "POST",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: raw,
    signal: req.signal,
  };

  let res;
  try {
    res = await fetchText(http, `http://127.0.0.1:${port}/`, reqOpts);
  } catch (err) {
    if (err?.status === 404) {
      res = await fetchText(http, `http://127.0.0.1:${port}/translate`, reqOpts);
    } else {
      throw err;
    }
  }

  const trimmed = String(res.body ?? "").trim();
  // Pot 通常在其桌面弹窗展示译文，2xx 空响应体属于正常送达
  return {
    text: trimmed || "✓ 已发送到 Pot",
    raw: res.body,
  };
}

// ───────────────────────────── 导出 5 个自建服务 ────────────────────────────

export const SELFHOSTED_SERVICES = [
  {
    id: "deeplcustom",
    type: "sentence",
    group: 1,
    nameZh: "DeepLX(API)",
    nameEn: "DeepLX(API)",
    needsSecret: false,
    requireExternalConfig: true,
    secretPlaceholder: "可选：DeepLX Token",
    secretHelpZh: "如自建 DeepLX 启用了访问令牌可填于此，否则留空",
    secretHelpEn: "Optional Bearer token if your DeepLX server requires auth.",
    translate: translateDeeplCustom,
  },
  {
    id: "libretranslate",
    type: "sentence",
    group: 1,
    nameZh: "LibreTranslate",
    nameEn: "LibreTranslate",
    needsSecret: false,
    requireExternalConfig: true,
    secretPlaceholder: "可选：LibreTranslate API Key",
    secretHelpZh: "自建或公共 LibreTranslate 如需 API Key 可填于此",
    secretHelpEn: "Optional API key for LibreTranslate instances that require one.",
    translate: translateLibreTranslate,
  },
  {
    id: "mtranserver",
    type: "sentence",
    group: 1,
    nameZh: "MTranServer",
    nameEn: "MTranServer",
    needsSecret: false,
    requireExternalConfig: true,
    secretPlaceholder: "可选：MTranServer Token",
    secretHelpZh: "若 MTranServer 配置了 CORE_API_TOKEN 可填于此",
    secretHelpEn: "Optional authorization token for MTranServer.",
    translate: translateMTranServer,
  },
  {
    id: "nllb",
    type: "sentence",
    group: 1,
    nameZh: "NLLB",
    nameEn: "NLLB",
    needsSecret: false,
    requireExternalConfig: true,
    translate: translateNllb,
  },
  {
    id: "pot",
    type: "sentence",
    group: 1,
    nameZh: "Pot",
    nameEn: "Pot",
    needsSecret: false,
    requireExternalConfig: true,
    allowEmptyResult: true,
    translate: translatePot,
  },
];
