// 国际需密钥翻译服务（5 个）：
// 1. deeplfree (DeepL Free Plan)
// 2. deeplpro (DeepL Pro Plan / 第三方 dp 路由 / 自定义端点)
// 3. microsoft (微软 Azure Translator v3)
// 4. wordstalk (WordsTalk 学术翻译，禁自动重试)
// 5. openl (OpenL 多引擎聚合翻译)

// ───────────────────────────── 通用辅助工具 ─────────────────────────────

function encodeForm(params) {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
}

function validateHttpUrl(raw, label = "Endpoint") {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error(`${label} 不能为空 (${label} is required)`);
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw new Error(`${label} 格式无效: ${s} (Invalid URL)`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${label} 仅支持 http/https 协议 (Unsupported protocol: ${parsed.protocol})`);
  }
  return parsed.toString();
}

function getSecret(req, serviceId) {
  const direct = typeof req?.secret === "string" ? req.secret : "";
  if (direct.trim()) return direct.trim();
  const fromSettings = req?.settings?.[`secret_${serviceId}`];
  return typeof fromSettings === "string" ? fromSettings.trim() : "";
}

function splitSecret(secret) {
  return String(secret ?? "")
    .trim()
    .split("#")
    .map((part) => part.trim());
}

function assertNotAborted(signal) {
  if (signal?.aborted) {
    const err = new Error("Translation request aborted");
    err.name = "AbortError";
    throw err;
  }
}

function fallbackChunkText(text, maxLen) {
  const s = String(text ?? "");
  if (!Number.isFinite(maxLen) || maxLen <= 0 || s.length <= maxLen) return [s];
  const chunks = [];
  let start = 0;
  while (start < s.length) {
    if (s.length - start <= maxLen) {
      chunks.push(s.slice(start));
      break;
    }
    let end = start + maxLen;
    const code = s.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    const slice = s.slice(start, end);
    const minCut = Math.floor(slice.length * 0.5);
    let cut = -1;
    const paraIdx = slice.lastIndexOf("\n\n");
    if (paraIdx >= minCut) {
      cut = paraIdx + 2;
    } else {
      const nlIdx = slice.lastIndexOf("\n");
      if (nlIdx >= minCut) {
        cut = nlIdx + 1;
      } else {
        for (let i = slice.length - 1; i >= minCut; i--) {
          if (/[.?!…。？！]/.test(slice[i])) {
            cut = i + 1;
            break;
          }
        }
        if (cut < 0) {
          const spIdx = slice.lastIndexOf(" ");
          if (spIdx >= minCut) cut = spIdx + 1;
        }
      }
    }
    const pieceEnd = cut > 0 ? start + cut : end;
    chunks.push(s.slice(start, pieceEnd));
    start = pieceEnd;
  }
  return chunks.length ? chunks : [s];
}

function splitIntoChunks(text, maxLen, env) {
  if (typeof env?.text?.chunkText === "function") {
    const res = env.text.chunkText(text, maxLen, { byBytes: false });
    if (Array.isArray(res) && res.length > 0) return res;
  }
  return fallbackChunkText(text, maxLen);
}

function joinChunkOutputs(srcChunks, outChunks) {
  if (outChunks.length <= 1) return outChunks[0] ?? "";
  let combined = outChunks[0] ?? "";
  for (let i = 1; i < outChunks.length; i++) {
    const prevSrc = srcChunks[i - 1] ?? "";
    const curSrc = srcChunks[i] ?? "";
    const curOut = outChunks[i] ?? "";
    if (!curOut) continue;
    if (!combined) {
      combined = curOut;
      continue;
    }
    if (/\n\n$/.test(prevSrc) || /^\n\n/.test(curSrc)) {
      if (!/\n\n$/.test(combined) && !/^\n\n/.test(curOut)) {
        combined += /\n$/.test(combined) || /^\n/.test(curOut) ? "\n" : "\n\n";
      }
    } else if (/\n$/.test(prevSrc) || /^\n/.test(curSrc)) {
      if (!/\n$/.test(combined) && !/^\n/.test(curOut)) {
        combined += "\n";
      }
    } else if (/[A-Za-z0-9]$/.test(combined) && /^[A-Za-z0-9]/.test(curOut)) {
      combined += " ";
    }
    combined += curOut;
  }
  return combined;
}

function tryParseJson(body) {
  if (typeof body !== "string") return null;
  const trimmed = body.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

async function sendJsonRequest(http, url, opts) {
  if (!http) throw new Error("HTTP client not available");
  if (typeof http.requestJson === "function") {
    try {
      const res = await http.requestJson(url, opts);
      const data = res?.data !== undefined ? res.data : tryParseJson(res?.body);
      const status = typeof res?.status === "number" ? res.status : res?.ok === false ? 500 : 200;
      const ok = typeof res?.ok === "boolean" ? res.ok : status >= 200 && status < 300;
      return { status, ok, data, body: res?.body ?? "", headers: res?.headers ?? {} };
    } catch (err) {
      const parsed = tryParseJson(err?.body);
      if (typeof err?.status === "number") {
        return { status: err.status, ok: false, data: parsed, body: err.body ?? "", headers: {}, error: err };
      }
      throw err;
    }
  }
  if (typeof http.request === "function") {
    const res = await http.request(url, opts);
    const body = typeof res?.body === "string" ? res.body : "";
    const data = res?.data !== undefined ? res.data : tryParseJson(body);
    const status = typeof res?.status === "number" ? res.status : res?.ok === false ? 500 : 200;
    const ok = typeof res?.ok === "boolean" ? res.ok : status >= 200 && status < 300;
    return { status, ok, data, body, headers: res?.headers ?? {} };
  }
  throw new Error("HTTP client must implement requestJson or request");
}

function shortBodySnippet(body) {
  return String(body ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
}

function isZhHans(lower) {
  return lower === "zh" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh-hans" || lower === "zh-chs";
}

function isZhHant(lower) {
  return lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant" || lower === "zh-cht";
}

function queryEnvMapLang(env, serviceId, code, role) {
  if (typeof env?.languages?.mapLang !== "function") return undefined;
  return env.languages.mapLang(serviceId, code, role);
}

// ───────────────────────────── 1 & 2. DeepL Free / Pro ─────────────────────────────

export const DEEPL_FREE_ENDPOINT = "https://api-free.deepl.com/v2/translate";
export const DEEPL_PRO_ENDPOINT = "https://api.deepl.com/v2/translate";
export const DEEPL_PRO_DP_ENDPOINT = "https://api.deepl-pro.com/v2/translate";

export const DEEPL_FORMALITIES = ["default", "more", "less", "prefer_more", "prefer_less"];

export const DEEPL_SOURCE_LANGS = new Set([
  "AR", "BG", "CS", "DA", "DE", "EL", "EN", "ES", "ET", "FI", "FR", "HE", "HU",
  "ID", "IT", "JA", "KO", "LT", "LV", "NB", "NL", "PL", "PT", "RO", "RU", "SK",
  "SL", "SV", "TH", "TR", "UK", "VI", "ZH",
]);

export const DEEPL_TARGET_LANGS = new Set([
  "AR", "BG", "CS", "DA", "DE", "EL", "EN-GB", "EN-US", "ES", "ET", "FI", "FR",
  "HE", "HU", "ID", "IT", "JA", "KO", "LT", "LV", "NB", "NL", "PL", "PT-BR",
  "PT-PT", "RO", "RU", "SK", "SL", "SV", "TH", "TR", "UK", "VI", "ZH-HANS", "ZH-HANT",
]);

export function mapDeepLLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "" : null;

  if (role === "from") {
    if (isZhHans(lower) || isZhHant(lower)) return "ZH";
    if (lower === "en" || lower.startsWith("en-")) return "EN";
    if (lower === "pt" || lower.startsWith("pt-")) return "PT";
    if (lower === "no" || lower === "nb" || lower.startsWith("nb-")) return "NB";
    if (lower === "iw") return "HE";
    const base = lower.split("-")[0].toUpperCase();
    return DEEPL_SOURCE_LANGS.has(base) ? base : null;
  }

  // role === "to"
  if (isZhHans(lower)) return "ZH-HANS";
  if (isZhHant(lower)) return "ZH-HANT";
  if (lower === "en" || lower === "en-us") return "EN-US";
  if (lower === "en-gb") return "EN-GB";
  if (lower.startsWith("en-")) return "EN-US";
  if (lower === "pt-br") return "PT-BR";
  if (lower === "pt" || lower === "pt-pt") return "PT-PT";
  if (lower === "no" || lower === "nb" || lower.startsWith("nb-")) return "NB";
  if (lower === "iw") return "HE";
  const upper = lower.toUpperCase();
  if (DEEPL_TARGET_LANGS.has(upper)) return upper;
  const base = lower.split("-")[0].toUpperCase();
  if (base === "EN") return "EN-US";
  if (base === "PT") return "PT-PT";
  return DEEPL_TARGET_LANGS.has(base) ? base : null;
}

export function resolveDeepLProEndpoint(authKey, settings) {
  const custom = String(settings?.deeplProEndpoint ?? "").trim();
  if (custom) {
    const valid = validateHttpUrl(custom, "DeepL Pro 端点").replace(/\/+$/, "");
    const normalized = /\/translate$/i.test(valid)
      ? valid
      : /\/v2$/i.test(valid)
        ? `${valid}/translate`
        : `${valid}/v2/translate`;
    if (normalized !== DEEPL_PRO_ENDPOINT) {
      return normalized;
    }
  }
  if (String(authKey ?? "").trim().endsWith("dp")) {
    return DEEPL_PRO_DP_ENDPOINT;
  }
  return DEEPL_PRO_ENDPOINT;
}

function formatDeepLError(status, data, body, { isFree, authKey }) {
  const apiMsg = data?.message || shortBodySnippet(body);
  if (status === 403) {
    if (isFree && !authKey.endsWith(":fx")) {
      return `DeepL Free 鉴权失败 (HTTP 403)：当前密钥不以 ":fx" 结尾，可能是 DeepL Pro 密钥，请切换至 DeepL (Pro 订阅) 服务 (${apiMsg || "Forbidden"})`;
    }
    if (!isFree && authKey.endsWith(":fx")) {
      return `DeepL Pro 鉴权失败 (HTTP 403)：当前密钥以 ":fx" 结尾，属于 DeepL Free 免费密钥，请切换至 DeepL (免费订阅) 服务 (${apiMsg || "Forbidden"})`;
    }
    return `DeepL 鉴权失败 (HTTP 403)：请检查 API Key 是否有效 (${apiMsg || "Authorization failed"})`;
  }
  if (status === 456) {
    return `DeepL 配额已用尽 (HTTP 456)：本月免费/订阅额度已达上限 (${apiMsg || "Quota exceeded"})`;
  }
  if (status === 429) {
    return `DeepL 请求过于频繁 (HTTP 429)，请稍后重试 (${apiMsg || "Too many requests"})`;
  }
  return `DeepL HTTP ${status}${apiMsg ? `: ${apiMsg}` : ""}`;
}

async function translateDeepL({ serviceId, isFree, req, env }) {
  const secret = getSecret(req, serviceId);
  const parts = splitSecret(secret);
  const authKey = parts[0] || "";
  const glossaryId = parts[1] || "";

  if (!authKey || parts.length > 2) {
    throw new Error(`DeepL 密钥无效：格式应为 key 或 key#glossary_id`);
  }

  const isBatch = Array.isArray(req.texts) && req.texts.length > 0;
  const text = String(req.text ?? "");
  if (!isBatch && !text.trim()) return { text: "" };

  const envFrom = queryEnvMapLang(env, serviceId, req.from || "auto", "from");
  if (envFrom === null) throw new Error(`DeepL 不支持源语言: ${req.from}`);
  const envTo = queryEnvMapLang(env, serviceId, req.to, "to");
  if (envTo === null) throw new Error(`DeepL 不支持目标语言: ${req.to}`);

  let sourceLang = mapDeepLLang(envFrom ?? req.from ?? "auto", "from");
  const targetLang = mapDeepLLang(envTo ?? req.to, "to");
  if (sourceLang === null) throw new Error(`DeepL 不支持源语言: ${req.from}`);
  if (!targetLang) throw new Error(`DeepL 不支持目标语言: ${req.to}`);

  // DeepL 使用 glossary_id 时要求显式 source_lang；若为 auto 尝试启发式猜测
  if (glossaryId && !sourceLang && typeof env?.languages?.guessLanguage === "function") {
    const guessed = env.languages.guessLanguage(isBatch ? req.texts.join(" ") : text);
    if (guessed) {
      const mappedGuessed = mapDeepLLang(guessed, "from");
      if (mappedGuessed) sourceLang = mappedGuessed;
    }
  }

  let endpoint;
  if (isFree) {
    if (!authKey.endsWith(":fx") && req.settings?.deeplAutoSwitchPro === true) {
      endpoint = resolveDeepLProEndpoint(authKey, req.settings);
    } else {
      const customFree = String(req.settings?.deeplFreeEndpoint ?? "").trim();
      endpoint = customFree ? validateHttpUrl(customFree, "DeepL Free 端点") : DEEPL_FREE_ENDPOINT;
    }
  } else {
    endpoint = resolveDeepLProEndpoint(authKey, req.settings);
  }

  const formalityRaw = String(req.settings?.deeplFormality ?? "").trim();
  const formality =
    formalityRaw && formalityRaw !== "default" && DEEPL_FORMALITIES.includes(formalityRaw)
      ? formalityRaw
      : "";

  const invokeBatch = async (textArray) => {
    assertNotAborted(req.signal);
    const bodyObj = {
      text: textArray,
      target_lang: targetLang,
    };
    if (sourceLang) bodyObj.source_lang = sourceLang;
    if (glossaryId) bodyObj.glossary_id = glossaryId;
    if (formality) bodyObj.formality = formality;

    const res = await sendJsonRequest(env?.http, endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `DeepL-Auth-Key ${authKey}`,
      },
      body: JSON.stringify(bodyObj),
      signal: req.signal,
    });

    const data = res.data;
    if (!res.ok) {
      throw new Error(formatDeepLError(res.status, data, res.body, { isFree, authKey }));
    }
    if (!data || !Array.isArray(data.translations) || data.translations.length === 0) {
      throw new Error("DeepL 返回结果为空 (Empty translations array)");
    }
    if (typeof data.translations[0]?.text !== "string") {
      throw new Error("DeepL 返回结果格式异常 (Missing translations[0].text)");
    }
    return data.translations;
  };

  if (isBatch) {
    const items = req.texts.map((x) => String(x ?? ""));
    const results = [];
    let detectedFrom;
    let batch = [];
    let batchLen = 0;

    const flush = async () => {
      if (!batch.length) return;
      const list = await invokeBatch(batch);
      for (const item of list) {
        if (typeof item?.text !== "string") {
          throw new Error("DeepL 批量返回中存在空译文项");
        }
        results.push(item.text);
        if (!detectedFrom && item.detected_source_language) {
          detectedFrom = item.detected_source_language;
        }
      }
      batch = [];
      batchLen = 0;
    };

    for (const item of items) {
      if (batch.length >= 50 || (batch.length > 0 && batchLen + item.length > 30000)) {
        await flush();
      }
      batch.push(item);
      batchLen += item.length;
    }
    await flush();
    return { text: results.join("\n"), texts: results, detectedFrom };
  }

  const chunks = splitIntoChunks(text, 30000, env);
  const translatedChunks = [];
  let detectedFrom;

  for (const chunk of chunks) {
    const list = await invokeBatch([chunk]);
    translatedChunks.push(list[0].text);
    if (!detectedFrom && list[0].detected_source_language) {
      detectedFrom = list[0].detected_source_language;
    }
  }

  return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
}

export const deeplfreeService = {
  id: "deeplfree",
  type: "sentence",
  group: 2,
  nameZh: "DeepL (免费订阅)",
  nameEn: "DeepL (Free Plan)",
  needsSecret: true,
  supportsBatch: true,
  secretPlaceholder: "authKey:fx[#glossary_id]",
  secretHelpZh: "格式：key:fx（可选术语表：key:fx#glossary_id）。免费版密钥以 :fx 结尾；Pro 密钥请使用 DeepL (Pro 订阅)",
  secretHelpEn: "Format: key:fx (optional glossary: key:fx#glossary_id). Free keys end with :fx; use DeepL Pro for paid keys.",
  validateSecret(secret, settings) {
    const parts = splitSecret(secret);
    if (parts.length < 1 || parts.length > 2 || !parts[0]) {
      return { valid: false, reason: "格式应为 key:fx 或 key:fx#glossary_id" };
    }
    const authKey = parts[0];
    if (!authKey.endsWith(":fx") && settings?.deeplAutoSwitchPro !== true) {
      return {
        valid: false,
        reason: "DeepL 免费订阅密钥应以 :fx 结尾；请改选 DeepL Pro 服务，或使用以 :fx 结尾的 Free API Key",
      };
    }
    return { valid: true };
  },
  async translate(req, env) {
    return translateDeepL({ serviceId: "deeplfree", isFree: true, req, env });
  },
};

export const deeplproService = {
  id: "deeplpro",
  type: "sentence",
  group: 2,
  nameZh: "DeepL (Pro 订阅)",
  nameEn: "DeepL (Pro Plan)",
  needsSecret: true,
  supportsBatch: true,
  secretPlaceholder: "authKey[#glossary_id]",
  secretHelpZh: "格式：key（可选术语表：key#glossary_id）；dp 结尾密钥自动走 api.deepl-pro.com，亦可在设置中自定义端点",
  secretHelpEn: "Format: key (optional: key#glossary_id); keys ending with 'dp' route to api.deepl-pro.com.",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 1 || parts.length > 2 || !parts[0]) {
      return { valid: false, reason: "格式应为 key 或 key#glossary_id" };
    }
    if (parts[0].endsWith(":fx")) {
      return {
        valid: false,
        reason: "该密钥以 :fx 结尾，属于 DeepL 免费订阅密钥，请切换至 DeepL (免费订阅)",
      };
    }
    return { valid: true };
  },
  async translate(req, env) {
    return translateDeepL({ serviceId: "deeplpro", isFree: false, req, env });
  },
};

// ───────────────────────────── 3. 微软 Azure Translator v3 ─────────────────────────────

export function mapMicrosoftLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "" : null;
  if (isZhHans(lower)) return "zh-Hans";
  if (isZhHant(lower)) return "zh-Hant";
  if (lower === "yue") return "yue";
  if (lower === "pt-pt") return "pt-pt";
  if (lower === "pt-br") return "pt";
  if (lower === "no") return "nb";
  if (lower === "iw") return "he";
  return lower.split("-")[0] || null;
}

export const microsoftService = {
  id: "microsoft",
  type: "sentence",
  group: 2,
  nameZh: "微软翻译",
  nameEn: "Microsoft Translator",
  needsSecret: true,
  supportsBatch: true,
  secretPlaceholder: "subscriptionKey[#region]",
  secretHelpZh: "格式：key 或 key#region（区域为空或 global 时自动省略区域请求头）",
  secretHelpEn: "Format: key or key#region (region header is omitted when empty or 'global')",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 1 || parts.length > 2 || !parts[0] || /\s/.test(parts[0])) {
      return { valid: false, reason: "格式应为 key 或 key#region（密钥不能包含空白字符）" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "microsoft");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`微软翻译密钥无效：${check.reason}`);
    const [key, secretRegion] = splitSecret(secret);

    const isBatch = Array.isArray(req.texts) && req.texts.length > 0;
    const text = String(req.text ?? "");
    if (!isBatch && !text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "microsoft", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`微软翻译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "microsoft", req.to, "to");
    if (envTo === null) throw new Error(`微软翻译不支持目标语言: ${req.to}`);

    const from = mapMicrosoftLang(envFrom ?? req.from ?? "auto", "from");
    const to = mapMicrosoftLang(envTo ?? req.to, "to");
    if (!to) throw new Error(`微软翻译不支持目标语言: ${req.to}`);

    const queryObj = { "api-version": "3.0", to };
    if (from) queryObj.from = from;
    const url = `https://api.cognitive.microsofttranslator.com/translate?${encodeForm(queryObj)}`;

    const headers = {
      "Content-Type": "application/json; charset=UTF-8",
      "Ocp-Apim-Subscription-Key": key,
    };
    const region = String(secretRegion || req.settings?.microsoftRegion || "")
      .replace(/\s+/g, "")
      .toLowerCase();
    if (region && region !== "global") {
      headers["Ocp-Apim-Subscription-Region"] = region;
    }

    const invokeBatch = async (textArray) => {
      assertNotAborted(req.signal);
      const res = await sendJsonRequest(env?.http, url, {
        method: "POST",
        headers,
        body: JSON.stringify(textArray.map((t) => ({ Text: t }))),
        signal: req.signal,
      });

      const data = res.data;
      if (data?.error) {
        throw new Error(`微软翻译错误 [${data.error.code ?? res.status}]: ${data.error.message || ""}`);
      }
      if (!res.ok) {
        throw new Error(`微软翻译 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("微软翻译返回数据为空 (Empty response array)");
      }
      const firstTrans = data[0]?.translations;
      if (!Array.isArray(firstTrans) || firstTrans.length === 0 || typeof firstTrans[0]?.text !== "string") {
        throw new Error("微软翻译返回数据缺少 translations[0].text");
      }
      return data;
    };

    if (isBatch) {
      const items = req.texts.map((x) => String(x ?? ""));
      const results = [];
      let detectedFrom;
      let batch = [];
      let batchLen = 0;

      const flush = async () => {
        if (!batch.length) return;
        const list = await invokeBatch(batch);
        for (const entry of list) {
          const t = entry?.translations?.[0]?.text;
          if (typeof t !== "string") {
            throw new Error("微软翻译批量结果缺少 translations[0].text");
          }
          results.push(t);
          if (!detectedFrom && entry?.detectedLanguage?.language) {
            detectedFrom = entry.detectedLanguage.language;
          }
        }
        batch = [];
        batchLen = 0;
      };

      for (const item of items) {
        if (batch.length >= 100 || (batch.length > 0 && batchLen + item.length > 45000)) {
          await flush();
        }
        batch.push(item);
        batchLen += item.length;
      }
      await flush();
      return { text: results.join("\n"), texts: results, detectedFrom };
    }

    const chunks = splitIntoChunks(text, 45000, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      const list = await invokeBatch([chunk]);
      translatedChunks.push(list[0].translations[0].text);
      if (!detectedFrom && list[0]?.detectedLanguage?.language) {
        detectedFrom = list[0].detectedLanguage.language;
      }
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 4. WordsTalk 学术翻译 ─────────────────────────────

export const WORDSTALK_ENDPOINT = "https://wordstalk.ai/klee-api/v1/chat/completions";
export const WORDSTALK_MAX_UNITS = 5000;

export function countWordsTalkUnits(text) {
  return String(text ?? "").replace(/[\r\n]/g, "").length;
}

export const wordstalkService = {
  id: "wordstalk",
  type: "sentence",
  group: 2,
  nameZh: "WordsTalk 学术翻译",
  nameEn: "WordsTalk",
  needsSecret: true,
  noAutoRetry: true,
  secretPlaceholder: "Personal API Key",
  secretHelpZh: "填写 WordsTalk 个人 Key（单次上限 5000 UTF-16 码元，自动中英互译，已禁用自动重试防重复扣费）",
  secretHelpEn: "WordsTalk personal API key (max 5000 UTF-16 code units, auto-retry disabled to prevent double billing)",
  validateSecret(secret) {
    const key = String(secret ?? "").trim();
    if (!key || /\s/.test(key)) {
      return { valid: false, reason: "请输入有效的 WordsTalk 个人 Key（非空且不含空白字符）" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const key = getSecret(req, "wordstalk");
    const check = this.validateSecret(key);
    if (!check.valid) throw new Error(`WordsTalk 密钥无效：${check.reason}`);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const units = countWordsTalkUnits(text);
    if (units > WORDSTALK_MAX_UNITS) {
      throw new Error(
        `WordsTalk 单次翻译上限为 ${WORDSTALK_MAX_UNITS} 个 UTF-16 码元（当前 ${units}），请缩短文本后重试`,
      );
    }

    assertNotAborted(req.signal);
    const res = await sendJsonRequest(env?.http, WORDSTALK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "wordstalk",
        stream: false,
        messages: [{ role: "user", content: text }],
      }),
      signal: req.signal,
    });

    const data = res.data;
    if (data?.error) {
      const msg = data.error.message || data.error.code || JSON.stringify(data.error);
      throw new Error(`WordsTalk 错误: ${msg}`);
    }
    if (!res.ok) {
      throw new Error(`WordsTalk HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("WordsTalk 返回数据缺少 choices[0].message.content");
    }
    return { text: content.trim() };
  },
};

// ───────────────────────────── 5. OpenL 多引擎聚合翻译 ─────────────────────────────

export const OPENL_ENDPOINT = "https://api.openl.club/group/translate";

function mapOpenLLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "zh-TW";
  return lower.split("-")[0] || null;
}

export function formatOpenLResponse(data) {
  if (!data || typeof data !== "object") {
    throw new Error("OpenL 返回数据为空 (Empty response)");
  }
  if (data.status === false || data.error) {
    throw new Error(`OpenL 错误: ${data.msg || data.message || data.error || "request failed"}`);
  }
  if (typeof data.result === "string" && !data.results) {
    return data.result;
  }

  const container = data.results ?? data.data ?? data;
  const entries = [];

  if (Array.isArray(container)) {
    for (const item of container) {
      if (!item || typeof item !== "object") continue;
      const name = String(item.service || item.engine || item.name || "engine");
      const ok = item.status !== false && !item.error;
      const val = item.result ?? item.text ?? item.translation;
      if (ok && typeof val === "string" && val.trim()) {
        entries.push({ name, ok: true, text: val.trim() });
      } else {
        entries.push({ name, ok: false, error: String(item.msg || item.message || item.error || "empty") });
      }
    }
  } else if (container && typeof container === "object") {
    for (const [key, item] of Object.entries(container)) {
      if (key === "status" || key === "code" || key === "msg" || key === "message") continue;
      if (typeof item === "string") {
        if (item.trim()) entries.push({ name: key, ok: true, text: item.trim() });
      } else if (item && typeof item === "object") {
        const ok = item.status !== false && !item.error;
        const val = item.result ?? item.text ?? item.translation;
        if (ok && typeof val === "string" && val.trim()) {
          entries.push({ name: key, ok: true, text: val.trim() });
        } else {
          entries.push({ name: key, ok: false, error: String(item.msg || item.message || item.error || "empty") });
        }
      }
    }
  }

  if (entries.length === 0) {
    throw new Error("OpenL 返回中未包含任何引擎翻译结果");
  }
  const succeeded = entries.filter((e) => e.ok);
  if (succeeded.length === 0) {
    const reasons = entries.map((e) => `[${e.name}] ${e.error}`).join("; ");
    throw new Error(`OpenL 全部子引擎失败: ${reasons}`);
  }

  const lines = entries.map((e) => (e.ok ? `[${e.name}] ${e.text}` : `[${e.name}] (失败: ${e.error})`));
  const hasMultiline = entries.some((e) => e.ok && e.text.includes("\n"));
  return lines.join(hasMultiline ? "\n\n" : "\n");
}

export const openlService = {
  id: "openl",
  type: "sentence",
  group: 2,
  nameZh: "OpenL",
  nameEn: "OpenL",
  needsSecret: true,
  secretPlaceholder: "service1,service2#apikey",
  secretHelpZh: "格式：service1,service2#apikey（如 deepl,google#your_api_key）",
  secretHelpEn: "Format: service1,service2#apikey (e.g. deepl,google#your_api_key)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 service1,service2#apikey" };
    }
    const services = parts[0]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (services.length === 0) {
      return { valid: false, reason: "至少指定一个 OpenL 子服务名（如 deepl,google#apikey）" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "openl");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`OpenL 密钥无效：${check.reason}`);
    const [servicesPart, apikey] = splitSecret(secret);
    const services = servicesPart
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "openl", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`OpenL 不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "openl", req.to, "to");
    if (envTo === null) throw new Error(`OpenL 不支持目标语言: ${req.to}`);

    const sourceLang = mapOpenLLang(envFrom ?? req.from ?? "auto", "from");
    const targetLang = mapOpenLLang(envTo ?? req.to, "to");
    if (!targetLang) throw new Error(`OpenL 不支持目标语言: ${req.to}`);

    const customEndpoint = String(req.settings?.openlEndpoint ?? "").trim();
    const endpoint = customEndpoint ? validateHttpUrl(customEndpoint, "OpenL 端点") : OPENL_ENDPOINT;

    assertNotAborted(req.signal);
    const res = await sendJsonRequest(env?.http, endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey,
        services,
        text,
        source_lang: sourceLang,
        target_lang: targetLang,
      }),
      signal: req.signal,
    });

    const data = res.data;
    if (!res.ok) {
      throw new Error(`OpenL HTTP ${res.status}: ${data?.msg || data?.message || shortBodySnippet(res.body)}`);
    }

    return { text: formatOpenLResponse(data), raw: data };
  },
};

// ───────────────────────────── 汇总导出 ─────────────────────────────

export const GLOBAL_CLOUD_SERVICES = [
  deeplfreeService,
  deeplproService,
  microsoftService,
  wordstalkService,
  openlService,
];
