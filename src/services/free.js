// 11 个免密钥免费翻译服务（Group 0）
// 全部采用纯标准 Web / ES2022 语法，无 Node 内置模块，无 eval / new Function。

import * as coreCrypto from "../core/crypto.js";
import * as coreLanguages from "../core/languages.js";
import * as coreText from "../core/text.js";

const MODULE_CACHE = new Map();

// Morz 桌面端 Rust reqwest 默认不带 User-Agent，部分免费网页接口（如微软 Edge 翻译）对空 UA 返回 HTTP 400
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";

const DEFAULT_CNKI_REGEX = "(查看名企职位.+?https://dict\\.cnki\\.net[a-zA-Z./]+\\.html?)";
const CNKI_AES_KEY = "4e87183cfd3a45fe";
const CNKI_TOKEN_TTL_MS = 300_000;

const ICIBA_SIGN_PREFIX = "6key_web_new_fanyi6dVjYLFyzfkFkk";
const ICIBA_SIGN_AES_KEY = "L4fBtD5fLC9FQw22";
const ICIBA_DECRYPT_AES_KEY = "aahc3TfyfCEmER33";

const HAICI_APPID_TTL_MS = 3_600_000;

function getHelpers(env) {
  return {
    http: env?.http,
    crypto: env?.crypto || coreCrypto,
    languages: env?.languages || coreLanguages,
    text: env?.text || coreText,
    cacheMap: env?.cacheMap instanceof Map ? env.cacheMap : MODULE_CACHE,
  };
}

function assertHttpUrl(raw, label = "URL") {
  const s = String(raw || "").trim();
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

function isAbortError(err, signal) {
  if (signal?.aborted) return true;
  if (!err) return false;
  return err.name === "AbortError" || err.code === "ABORT_ERR";
}

function isPermissionDenied(err) {
  if (!err) return false;
  if (err.code === "PERMISSION_DENIED") return true;
  const msg = String(err.message || "");
  return /permission\s*denied|user\s*denied|用户拒绝|拒绝授权/i.test(msg);
}

function isTransientError(err) {
  if (!err || isPermissionDenied(err)) return false;
  if (typeof err.status === "number") {
    return err.status >= 500 && err.status < 600;
  }
  if (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT") return true;
  const msg = String(err.message || "");
  return /network|timeout|fetch failed|econnreset|socket|5\d\d/i.test(msg);
}

function sleep(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

function makeHttpError(status, body, fallback) {
  const detail = String(body || "").slice(0, 200).replace(/\s+/g, " ").trim();
  const err = new Error(detail ? `HTTP ${status}: ${detail}` : fallback || `HTTP ${status}`);
  err.status = status;
  err.body = body;
  return err;
}

function withBrowserHeaders(headers) {
  const merged = headers && typeof headers === "object" ? { ...headers } : {};
  const hasUa = Object.keys(merged).some((k) => k.toLowerCase() === "user-agent");
  if (!hasUa) {
    merged["User-Agent"] = BROWSER_USER_AGENT;
  }
  return merged;
}

async function fetchJson(http, url, opts = {}) {
  const reqOpts = { ...opts, headers: withBrowserHeaders(opts.headers) };
  const res = typeof http.requestJson === "function"
    ? await http.requestJson(url, reqOpts)
    : await http.request(url, reqOpts);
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
  const reqOpts = { ...opts, headers: withBrowserHeaders(opts.headers) };
  const res = await http.request(url, reqOpts);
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
  if (lower === "zh" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh-hans" || lower === "zh-chs") return "zh-Hans";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant" || lower === "zh-cht") return "zh-Hant";
  return c;
}

function primarySubtag(code) {
  return String(code || "").split(/[-_]/)[0].toLowerCase();
}

function splitChunks(textHelper, str, maxLen) {
  const s = String(str ?? "");
  if (!s) return [];
  if (typeof textHelper?.chunkText === "function") {
    const chunks = textHelper.chunkText(s, maxLen);
    return Array.isArray(chunks) && chunks.length > 0 ? chunks : [s];
  }
  if (s.length <= maxLen) return [s];
  const out = [];
  for (let i = 0; i < s.length; i += maxLen) {
    out.push(s.slice(i, i + maxLen));
  }
  return out;
}

function isCjkTarget(code) {
  const p = primarySubtag(code);
  return p === "zh" || p === "ja" || p === "ko" || p === "th" || p === "yue" || p === "wyw";
}

function joinTranslatedChunks(parts, targetCode) {
  if (parts.length <= 1) return parts[0] || "";
  if (isCjkTarget(targetCode)) {
    return parts.join("");
  }
  let acc = parts[0] || "";
  for (let i = 1; i < parts.length; i++) {
    const next = parts[i] || "";
    if (!next) continue;
    if (!acc || /\s$/.test(acc) || /^[\s,.;:!?)\]]/.test(next)) {
      acc += next;
    } else {
      acc += " " + next;
    }
  }
  return acc;
}

function applySafeRegex(textHelper, input, pattern, replacement = "") {
  if (!pattern) return input;
  if (typeof textHelper?.safeRegexReplace === "function") {
    return textHelper.safeRegexReplace(input, pattern, replacement);
  }
  try {
    return String(input).replace(new RegExp(pattern, "g"), replacement);
  } catch {
    return input;
  }
}

// ───────────────────────────── 1. Bing 免费翻译 ─────────────────────────────

function mapBingLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (role === "from" && (!norm || norm === "auto")) return "";
  if (norm === "zh-Hans") return "zh-Hans";
  if (norm === "zh-Hant") return "zh-Hant";
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("bing", norm, role);
    if (typeof mapped === "string") {
      if (role === "from" && mapped.toLowerCase() === "auto") return "";
      return mapped;
    }
  }
  return norm || (role === "from" ? "" : "zh-Hans");
}

function parseBingBatchResponse(data, expectedLen) {
  if (!Array.isArray(data) || data.length < expectedLen) {
    throw new Error("Bing: unexpected translation response structure");
  }
  const texts = [];
  let detectedFrom;
  for (let i = 0; i < expectedLen; i++) {
    const entry = data[i];
    const tr = entry && Array.isArray(entry.translations) ? entry.translations[0] : null;
    if (!tr || typeof tr.text !== "string") {
      throw new Error(`Bing: missing translations[0].text at index ${i}`);
    }
    texts.push(tr.text);
    if (!detectedFrom && entry.detectedLanguage && typeof entry.detectedLanguage.language === "string") {
      detectedFrom = entry.detectedLanguage.language;
    }
  }
  return { texts, detectedFrom };
}

async function bingTranslateBatch(http, batch, from, to, signal) {
  const url =
    `https://edge.microsoft.com/translate/translatetext?from=${encodeURIComponent(from)}` +
    `&to=${encodeURIComponent(to)}&isEnterpriseClient=false`;
  const { data } = await fetchJson(http, url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": BROWSER_USER_AGENT,
    },
    body: JSON.stringify(batch),
    signal,
  });
  return parseBingBatchResponse(data, batch.length);
}

async function translateBing(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const from = mapBingLang(languages, req.from, "from");
  const to = mapBingLang(languages, req.to, "to");
  if (!to) throw new Error("Bing: target language is required");

  const MAX_CHARS = 45000;
  const MAX_ITEMS = 1000;

  // 支持批量多句数组 req.texts
  if (Array.isArray(req.texts) && req.texts.length > 0) {
    const results = new Array(req.texts.length).fill("");
    let detectedFrom;

    let currentBatch = [];
    let currentIndices = [];
    let currentChars = 0;

    const flushBatch = async () => {
      if (currentBatch.length === 0) return;
      const res = await bingTranslateBatch(http, currentBatch, from, to, req.signal);
      for (let i = 0; i < currentIndices.length; i++) {
        results[currentIndices[i]] = res.texts[i];
      }
      if (!detectedFrom && res.detectedFrom) detectedFrom = res.detectedFrom;
      currentBatch = [];
      currentIndices = [];
      currentChars = 0;
    };

    for (let i = 0; i < req.texts.length; i++) {
      const item = String(req.texts[i] ?? "");
      if (!item) {
        results[i] = "";
        continue;
      }
      if (item.length > MAX_CHARS) {
        await flushBatch();
        const chunks = splitChunks(textHelper, item, MAX_CHARS);
        const translatedChunks = [];
        for (const c of chunks) {
          const r = await bingTranslateBatch(http, [c], from, to, req.signal);
          translatedChunks.push(r.texts[0]);
          if (!detectedFrom && r.detectedFrom) detectedFrom = r.detectedFrom;
        }
        results[i] = translatedChunks.join("");
        continue;
      }
      if (currentBatch.length >= MAX_ITEMS || currentChars + item.length > MAX_CHARS) {
        await flushBatch();
      }
      currentBatch.push(item);
      currentIndices.push(i);
      currentChars += item.length;
    }
    await flushBatch();

    return {
      text: results.join("\n"),
      texts: results,
      ...(detectedFrom ? { detectedFrom } : {}),
    };
  }

  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const chunks = splitChunks(textHelper, raw, MAX_CHARS);
  const translated = [];
  let detectedFrom;
  for (const chunk of chunks) {
    const r = await bingTranslateBatch(http, [chunk], from, to, req.signal);
    translated.push(r.texts[0]);
    if (!detectedFrom && r.detectedFrom) detectedFrom = r.detectedFrom;
  }
  return {
    text: translated.join(""),
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ───────────────────────── 2 & 3. Google / Google(API) ──────────────────────

function mapGoogleLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh-CN";
  if (norm === "zh-Hans") return "zh-CN";
  if (norm === "zh-Hant") return "zh-TW";
  const lower = norm.toLowerCase();
  if (lower === "pt-br") return "pt";
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("google", norm, role);
    if (mapped) return mapped;
  }
  return norm;
}

function parseGoogleSingleResponse(data) {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("Google: unexpected response format");
  }
  // 标准 translate_a/single 格式：data[0] 为 [[translatedSeg, sourceSeg, ...], ...]
  if (Array.isArray(data[0]) && (data[0].length === 0 || Array.isArray(data[0][0]))) {
    let text = "";
    for (const seg of data[0]) {
      if (Array.isArray(seg) && typeof seg[0] === "string") {
        text += seg[0];
      }
    }
    const detectedFrom = typeof data[2] === "string" && data[2] ? data[2] : undefined;
    return { text, detectedFrom };
  }
  // 兼容反代返回 translate_a/t 格式：["seg1", "seg2"] 或 [["seg1", "en"], ["seg2", "en"]]
  if (typeof data[0] === "string") {
    return { text: data.filter((x) => typeof x === "string").join("") };
  }
  if (Array.isArray(data[0]) && typeof data[0][0] === "string") {
    const text = data.map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : "")).join("");
    const detectedFrom = typeof data[0][1] === "string" ? data[0][1] : undefined;
    return { text, detectedFrom };
  }
  throw new Error("Google: unrecognized translation payload");
}

function createGoogleTranslator(defaultBase, endpointKey) {
  return async function translateGoogle(req, env) {
    const { http, crypto, languages, text: textHelper } = getHelpers(env);
    const raw = String(req.text ?? "");
    if (!raw) return { text: "" };

    const endpointFromSettings = endpointKey ? String(req.settings?.[endpointKey] ?? "").trim() : "";
    const customBase = endpointFromSettings || String(req.secret || "").trim();
    const baseUrl = customBase
      ? assertHttpUrl(customBase, "Google proxy base URL").replace(/\/+$/, "")
      : defaultBase;

    const from = mapGoogleLang(languages, req.from, "from");
    const to = mapGoogleLang(languages, req.to, "to");
    const chunks = splitChunks(textHelper, raw, 1800);

    const out = [];
    let detectedFrom;
    for (const chunk of chunks) {
      const tk = typeof crypto?.googleTk === "function" ? crypto.googleTk(chunk) : "";
      const params = [
        "client=gtx",
        `sl=${encodeURIComponent(from)}`,
        `tl=${encodeURIComponent(to)}`,
        "hl=en",
        "dt=at",
        "dt=bd",
        "dt=ex",
        "dt=ld",
        "dt=md",
        "dt=qca",
        "dt=rw",
        "dt=rm",
        "dt=ss",
        "dt=t",
        "source=bh",
        "ssel=0",
        "tsel=0",
        "kc=1",
        ...(tk ? [`tk=${encodeURIComponent(tk)}`] : []),
        `q=${encodeURIComponent(chunk)}`,
      ].join("&");
      const url = `${baseUrl}/translate_a/single?${params}`;
      const { data } = await fetchJson(http, url, {
        method: "GET",
        headers: { "User-Agent": BROWSER_USER_AGENT },
        signal: req.signal,
      });
      const parsed = parseGoogleSingleResponse(data);
      out.push(parsed.text);
      if (!detectedFrom && parsed.detectedFrom) detectedFrom = parsed.detectedFrom;
    }

    return {
      text: out.join(""),
      ...(detectedFrom ? { detectedFrom } : {}),
    };
  };
}

// ─────────────────────────── 4. 火山网页翻译 ────────────────────────────────

function mapHuoshanWebLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh";
  if (norm === "zh-Hant") {
    if (role === "to") return null;
    return "zh";
  }
  if (norm === "zh-Hans") return "zh";
  return primarySubtag(norm);
}

async function translateHuoshanWeb(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const normTo = normalizeCode(languages, req.to);
  if (normTo === "zh-Hant") {
    throw new Error(
      "火山网页翻译暂不支持输出繁体中文（zh-Hant），请切换至必应 / Google 等服务或配置备用服务。" +
      " (Volcengine Web does not support Traditional Chinese zh-Hant output; please switch service or configure a fallback.)"
    );
  }

  const from = mapHuoshanWebLang(languages, req.from, "from");
  const to = mapHuoshanWebLang(languages, req.to, "to");
  if (!to) {
    throw new Error(`Volcengine Web: unsupported target language "${req.to}"`);
  }

  const endpoint = "https://translate.volcengine.com/crx/translate/v1/";
  const chunks = splitChunks(textHelper, raw, 4500);
  const out = [];
  let detectedFrom;

  for (const chunk of chunks) {
    let lastErr;
    let parsed;
    // 仅对 5xx / 网络瞬断重试最多 2 次（共 3 次尝试）
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const { data } = await fetchJson(http, endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": BROWSER_USER_AGENT,
          },
          body: JSON.stringify({
            source_language: from,
            target_language: to,
            text: chunk,
          }),
          signal: req.signal,
        });
        if (data?.base_resp && data.base_resp.status_code && Number(data.base_resp.status_code) !== 0) {
          const err = new Error(data.base_resp.status_message || `Volcengine Web error ${data.base_resp.status_code}`);
          err.status = Number(data.base_resp.status_code);
          throw err;
        }
        if (typeof data?.translation !== "string") {
          throw new Error("Volcengine Web: missing translation field");
        }
        // 不再把 dst === src 误判为失败（专有名词、代码、数字、同语种均合法）
        parsed = {
          text: data.translation,
          detectedFrom: typeof data.detected_language === "string" ? data.detected_language : undefined,
        };
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2 && !isAbortError(err, req.signal) && isTransientError(err)) {
          await sleep(300 * (attempt + 1), req.signal);
          continue;
        }
        throw err;
      }
    }
    if (!parsed) throw lastErr;
    out.push(parsed.text);
    if (!detectedFrom && parsed.detectedFrom) detectedFrom = parsed.detectedFrom;
  }

  return {
    text: out.join(""),
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ───────────────────────────── 5. 有道免费 ──────────────────────────────────

function mapYoudaoFreeLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh-CHS";
  if (norm === "zh-Hans") return "zh-CHS";
  if (norm === "zh-Hant") return "zh-CHT";
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("youdao", norm, role);
    if (mapped) return mapped;
  }
  return primarySubtag(norm);
}

async function translateYoudaoFree(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const from = mapYoudaoFreeLang(languages, req.from, "from");
  const to = mapYoudaoFreeLang(languages, req.to, "to");
  const chunks = splitChunks(textHelper, raw, 4000);
  const out = [];
  let detectedFrom;

  for (const chunk of chunks) {
    const body = new URLSearchParams({ from, to, q: chunk }).toString();
    const { data } = await fetchJson(http, "https://aidemo.youdao.com/trans", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": BROWSER_USER_AGENT,
      },
      body,
      signal: req.signal,
    });
    if (data?.errorCode && String(data.errorCode) !== "0") {
      throw new Error(`Youdao free error: ${data.errorCode}`);
    }
    if (!Array.isArray(data?.translation) || data.translation.length === 0) {
      throw new Error("Youdao free: empty translation result");
    }
    out.push(data.translation.join("\n"));
    if (!detectedFrom && typeof data.l === "string" && data.l.includes("2")) {
      detectedFrom = data.l.split("2")[0].toLowerCase();
    }
  }

  return {
    text: out.join("\n"),
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ───────────────────────────── 6. CNKI 学术翻译 ─────────────────────────────

async function getCnkiToken(http, cacheMap, signal, forceRefresh = false) {
  const key = "cnki:token";
  if (!forceRefresh) {
    const cached = cacheMap.get(key);
    if (cached && cached.token && Date.now() < cached.expiresAt) {
      return cached.token;
    }
  }
  const { data } = await fetchJson(http, "https://dict.cnki.net/fyzs-front-api/getToken", {
    method: "GET",
    headers: { "User-Agent": BROWSER_USER_AGENT },
    signal,
  });
  const token = typeof data?.data === "string" ? data.data : (typeof data?.token === "string" ? data.token : "");
  if (!token) {
    throw new Error(data?.message || "CNKI: failed to acquire token");
  }
  cacheMap.set(key, { token, expiresAt: Date.now() + CNKI_TOKEN_TTL_MS });
  return token;
}

async function translateCnki(req, env) {
  const { http, crypto, text: textHelper, cacheMap } = getHelpers(env);
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const useSplit = settings.cnkiUseSplit !== false;
  const cnkiRegex = typeof settings.cnkiRegex === "string" ? settings.cnkiRegex : DEFAULT_CNKI_REGEX;
  const delaySec = Number(settings.cnkiSplitSecond ?? 0);
  const chunks = useSplit ? splitChunks(textHelper, raw, 750) : [raw];

  let token = await getCnkiToken(http, cacheMap, req.signal, false);
  const out = [];

  for (let i = 0; i < chunks.length; i++) {
    if (i > 0 && delaySec > 0) {
      await sleep(delaySec * 1000, req.signal);
    }
    const encrypted = await crypto.aes128EcbEncryptBase64(chunks[i], CNKI_AES_KEY, true);

    let data;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchJson(http, "https://dict.cnki.net/fyzs-front-api/translate/literaltranslation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Token: token,
          "User-Agent": BROWSER_USER_AGENT,
        },
        body: JSON.stringify({ words: encrypted, translateType: null }),
        signal: req.signal,
      });
      data = res.data;

      if (data?.data?.isInputVerificationCode || /验证码|captcha/i.test(String(data?.message || ""))) {
        throw new Error(
          "CNKI 触发人机验证码限制，请在浏览器访问 https://dict.cnki.net/index 完成验证后重试。" +
          " (CNKI requires captcha verification at https://dict.cnki.net/index)"
        );
      }
      // token 过期则清缓存重取一次
      if (attempt === 0 && (Number(data?.code) === 401 || /token/i.test(String(data?.message || "")))) {
        cacheMap.delete("cnki:token");
        token = await getCnkiToken(http, cacheMap, req.signal, true);
        continue;
      }
      break;
    }

    if (data?.code !== undefined && Number(data.code) !== 200) {
      throw new Error(data?.message || `CNKI error ${data.code}`);
    }
    const piece = data?.data?.mResult ?? data?.data?.result ?? data?.mResult;
    if (typeof piece !== "string") {
      throw new Error("CNKI: missing mResult in response");
    }
    const cleaned = applySafeRegex(textHelper, piece, cnkiRegex, "").trim();
    out.push(cleaned);
  }

  return { text: out.join("") };
}

// ───────────────────────────── 7. 金山词霸 iCIBA ────────────────────────────

function mapIcibaLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh";
  if (norm === "zh-Hans" || norm === "zh-Hant") return "zh";
  return primarySubtag(norm);
}

async function translateIciba(req, env) {
  const { http, crypto, languages, text: textHelper } = getHelpers(env);
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const from = mapIcibaLang(languages, req.from, "from");
  const to = mapIcibaLang(languages, req.to, "to");
  const chunks = splitChunks(textHelper, raw, 2800);
  const out = [];

  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    const md5Part = crypto.md5(ICIBA_SIGN_PREFIX + trimmed).slice(0, 16);
    const sign = await crypto.aes128EcbEncryptBase64(md5Part, ICIBA_SIGN_AES_KEY, false);
    const url =
      "https://ifanyi.iciba.com/index.php?c=trans&m=fy&client=6&auth_user=key_web_new_fanyi" +
      `&sign=${encodeURIComponent(sign)}`;
    const body = new URLSearchParams({ from, to, q: trimmed }).toString();

    let lastErr;
    let chunkOut = null;
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const { data } = await fetchJson(http, url, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": BROWSER_USER_AGENT,
          },
          body,
          signal: req.signal,
        });
        let contentObj = null;
        if (typeof data?.content === "string") {
          const decrypted = await crypto.aes128EcbDecryptBase64(data.content, ICIBA_DECRYPT_AES_KEY);
          contentObj = JSON.parse(decrypted);
        } else if (data?.content && typeof data.content === "object") {
          contentObj = data.content;
        }
        if (contentObj) {
          if (typeof contentObj.out === "string") {
            chunkOut = contentObj.out.trim();
          } else if (Array.isArray(contentObj.word_mean)) {
            chunkOut = contentObj.word_mean.join("\n").trim();
          }
        }
        if (chunkOut === null) {
          throw new Error(data?.message || "iCIBA: failed to decode translation content");
        }
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2 && !isAbortError(err, req.signal) && isTransientError(err)) {
          await sleep(300 * (attempt + 1), req.signal);
          continue;
        }
        throw err;
      }
    }
    if (chunkOut === null) throw lastErr;
    out.push(chunkOut);
  }

  return { text: joinTranslatedChunks(out, to) };
}

// ───────────────────────────── 8. 海词翻译 Haici ────────────────────────────

function extractHaiciAppId(body) {
  const s = String(body || "");
  try {
    const parsed = JSON.parse(s);
    if (typeof parsed?.appId === "string" && parsed.appId) return parsed.appId;
    if (typeof parsed?.appid === "string" && parsed.appid) return parsed.appid;
  } catch {
    // 多数返回为 JS 脚本片段
  }
  const patterns = [
    /appId\s*[:=]\s*["']([^"']+)["']/i,
    /appId=([^&"'\s]+)/i,
    /["'](T[A-Za-z0-9_*~-]{12,})["']/,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m[1]) return m[1];
  }
  return "";
}

async function getHaiciAppId(http, cacheMap, signal, forceRefresh = false) {
  const key = "haici:appId";
  if (!forceRefresh) {
    const cached = cacheMap.get(key);
    if (cached && cached.appId && Date.now() < cached.expiresAt) {
      return cached.appId;
    }
  }
  const { body } = await fetchText(http, "https://capi.dict.cn/fanyi.php", {
    method: "GET",
    headers: {
      Referer: "https://fanyi.dict.cn/",
      "User-Agent": BROWSER_USER_AGENT,
    },
    signal,
  });
  const appId = extractHaiciAppId(body);
  if (!appId) {
    throw new Error("Haici: failed to extract appId from capi.dict.cn/fanyi.php");
  }
  cacheMap.set(key, { appId, expiresAt: Date.now() + HAICI_APPID_TTL_MS });
  return appId;
}

function mapHaiciLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "" : "zh-CHS";
  if (norm === "zh-Hans") return "zh-CHS";
  if (norm === "zh-Hant") return "zh-CHT";
  return primarySubtag(norm);
}

async function translateHaici(req, env) {
  const { http, languages, text: textHelper, cacheMap } = getHelpers(env);
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const from = mapHaiciLang(languages, req.from, "from");
  const to = mapHaiciLang(languages, req.to, "to");
  const chunks = splitChunks(textHelper, raw, 4000);
  let appId = await getHaiciAppId(http, cacheMap, req.signal, false);

  const out = [];
  let detectedFrom;

  for (const chunk of chunks) {
    let data;
    for (let attempt = 0; attempt < 2; attempt++) {
      const url =
        `https://api.microsofttranslator.com/V2/Ajax.svc/TranslateArray?appId=${encodeURIComponent(appId)}` +
        `&texts=${encodeURIComponent(JSON.stringify([chunk]))}` +
        `&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      try {
        const res = await fetchText(http, url, {
          method: "GET",
          headers: { "User-Agent": BROWSER_USER_AGENT },
          signal: req.signal,
        });
        const clean = res.body.replace(/^\uFEFF/, "").trim();
        data = JSON.parse(clean);
        if (typeof data === "string" && /appId|expired|invalid/i.test(data) && attempt === 0) {
          cacheMap.delete("haici:appId");
          appId = await getHaiciAppId(http, cacheMap, req.signal, true);
          continue;
        }
        break;
      } catch (err) {
        if (attempt === 0 && !isAbortError(err, req.signal) && !isPermissionDenied(err)) {
          cacheMap.delete("haici:appId");
          appId = await getHaiciAppId(http, cacheMap, req.signal, true);
          continue;
        }
        throw err;
      }
    }

    if (Array.isArray(data) && data[0] && typeof data[0].TranslatedText === "string") {
      out.push(data[0].TranslatedText);
      if (!detectedFrom && typeof data[0].From === "string") detectedFrom = data[0].From;
    } else if (typeof data === "string") {
      throw new Error(`Haici error: ${data}`);
    } else {
      throw new Error("Haici: unexpected TranslateArray response");
    }
  }

  return {
    text: out.join(""),
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ───────────────────────────── 9. MyMemory ──────────────────────────────────

function mapMyMemoryLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? null : "zh-CN";
  if (norm === "zh-Hans") return "zh-CN";
  if (norm === "zh-Hant") return "zh-TW";
  if (typeof languages?.mapLang === "function") {
    const mapped = languages.mapLang("mymemory", norm, role);
    if (mapped) return mapped;
  }
  return norm;
}

async function translateMyMemory(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  let resolvedFrom = normalizeCode(languages, req.from);
  if (!resolvedFrom || resolvedFrom === "auto") {
    const guessed = typeof languages?.guessLanguage === "function" ? languages.guessLanguage(raw) : null;
    if (!guessed) {
      throw new Error(
        "MyMemory 不支持自动检测源语言，请在语言栏明确选择源语言。" +
        " (MyMemory requires an explicit source language.)"
      );
    }
    resolvedFrom = normalizeCode(languages, guessed);
  }

  const from = mapMyMemoryLang(languages, resolvedFrom, "from");
  const to = mapMyMemoryLang(languages, req.to, "to");
  if (!from || !to) {
    throw new Error(`MyMemory: unsupported language pair ${req.from} -> ${req.to}`);
  }

  // 源语言与目标语言一致时直接返回原文，避免 MyMemory 服务端返回 403 报错
  if (from.toLowerCase() === to.toLowerCase()) {
    return { text: raw, detectedFrom: resolvedFrom };
  }

  const email = String(settings.mymemoryEmail || settings["mymemory.userEmail"] || "").trim();
  const chunks = splitChunks(textHelper, raw, 450);
  const out = [];

  for (const chunk of chunks) {
    const params = new URLSearchParams({
      q: chunk,
      langpair: `${from}|${to}`,
    });
    if (email) params.set("de", email);

    const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
    const { data } = await fetchJson(http, url, {
      method: "GET",
      headers: { "User-Agent": BROWSER_USER_AGENT },
      signal: req.signal,
    });

    if (String(data?.responseStatus) !== "200") {
      const msg = data?.responseDetails || data?.responseData?.translatedText || `MyMemory error ${data?.responseStatus}`;
      throw new Error(String(msg));
    }
    if (data?.quotaFinished === true) {
      throw new Error("MyMemory: daily quota exceeded");
    }
    if (!data?.responseData || typeof data.responseData.translatedText !== "string") {
      throw new Error("MyMemory: missing responseData.translatedText");
    }
    out.push(data.responseData.translatedText);
  }

  return {
    text: joinTranslatedChunks(out, to),
    detectedFrom: resolvedFrom,
  };
}

// ─────────────────────────── 10. 腾讯 TranSmart ─────────────────────────────

function mapTransmartLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "zh";
  if (norm === "zh-Hans") return "zh";
  if (norm === "zh-Hant") return "zh-TW";
  return primarySubtag(norm);
}

async function translateTencentTransmart(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const from = mapTransmartLang(languages, req.from, "from");
  const to = mapTransmartLang(languages, req.to, "to");
  const chunks = splitChunks(textHelper, raw, 4000);
  const out = [];

  for (const chunk of chunks) {
    const textList = chunk.split("\n");
    const payload = {
      header: {
        fn: "auto_translation",
        client_key: "browser-chrome-110.0.0-Mac OS-df4bd4c5-a65d-44b2-a40f-42f34f3535f2-1677486696487",
      },
      type: "plain",
      model_category: "normal",
      source: {
        lang: from,
        text_list: textList,
      },
      target: {
        lang: to,
      },
    };
    const { data } = await fetchJson(http, "https://transmart.qq.com/api/imt", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Referer: "https://transmart.qq.com/zh-CN/index",
        "User-Agent": BROWSER_USER_AGENT,
      },
      body: JSON.stringify(payload),
      signal: req.signal,
    });

    if (data?.header?.ret_code && data.header.ret_code !== "succ") {
      throw new Error(data.header.ret_msg || `Tencent TranSmart error: ${data.header.ret_code}`);
    }
    if (!Array.isArray(data?.auto_translation)) {
      throw new Error("Tencent TranSmart: missing auto_translation field");
    }
    out.push(data.auto_translation.join("\n"));
  }

  return { text: out.join("") };
}

// ───────────────────────────── 11. DeepLX 免费 ──────────────────────────────

function mapDeeplxLang(languages, code, role) {
  const norm = normalizeCode(languages, code);
  if (!norm || norm === "auto") return role === "from" ? "auto" : "ZH";
  if (norm === "zh-Hans") return "ZH";
  if (norm === "zh-Hant") return role === "to" ? "ZH-HANT" : "ZH";
  return primarySubtag(norm).toUpperCase();
}

async function translateDeeplx(req, env) {
  const { http, languages, text: textHelper } = getHelpers(env);
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const baseEndpoint = assertHttpUrl(
    settings.deeplxEndpoint || settings["deeplx.endpoint"] || "https://www2.deepl.com/jsonrpc",
    "DeepLX endpoint"
  );
  const from = mapDeeplxLang(languages, req.from, "from");
  const to = mapDeeplxLang(languages, req.to, "to");
  const chunks = splitChunks(textHelper, raw, 4000);
  const out = [];
  let detectedFrom;

  for (const chunk of chunks) {
    const id = (Math.floor(Math.random() * 89999) + 10000) * 1000;
    const iCount = (chunk.match(/i/g) || []).length + 1;
    const now = Date.now();
    const timestamp = iCount === 1 ? now : now - (now % iCount) + iCount;

    const payload = {
      jsonrpc: "2.0",
      method: "LMT_handle_texts",
      id,
      params: {
        splitting: "newlines",
        lang: {
          source_lang_user_selected: from,
          target_lang: to,
        },
        texts: [{ text: chunk, requestAlternatives: 3 }],
        timestamp,
      },
    };

    let bodyStr = JSON.stringify(payload);
    if ((id + 5) % 29 === 0 || (id + 3) % 13 === 0) {
      bodyStr = bodyStr.replace('"method":"', '"method" : "');
    } else {
      bodyStr = bodyStr.replace('"method":"', '"method": "');
    }

    const sep = baseEndpoint.includes("?") ? "&" : "?";
    const url = `${baseEndpoint}${sep}client=chrome-extension,1.28.0&method=LMT_handle_texts`;
    const { data } = await fetchJson(http, url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": BROWSER_USER_AGENT,
      },
      body: bodyStr,
      signal: req.signal,
    });

    if (data?.error) {
      throw new Error(data.error.message || `DeepLX RPC error ${data.error.code || ""}`.trim());
    }
    const text = data?.result?.texts?.[0]?.text;
    if (typeof text !== "string") {
      throw new Error("DeepLX: missing result.texts[0].text");
    }
    if (/older version of DeepL/i.test(text)) {
      throw new Error(
        "DeepLX 公共免密接口已被服务端限制，请配置自定义 DeepLX 端点或改用 DeepLX(API)。" +
        " (DeepLX public endpoint returned an outdated-client notice.)"
      );
    }
    out.push(text);
    if (!detectedFrom && typeof data?.result?.lang === "string") {
      detectedFrom = data.result.lang.toLowerCase();
    }
  }

  return {
    text: out.join("\n"),
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ───────────────────────────── 导出 11 个免费服务 ───────────────────────────

export const FREE_SERVICES = [
  {
    id: "bing",
    type: "sentence",
    group: 0,
    nameZh: "必应",
    nameEn: "Bing",
    needsSecret: false,
    supportsBatch: true,
    translate: translateBing,
  },
  {
    id: "cnki",
    type: "sentence",
    group: 0,
    nameZh: "CNKI",
    nameEn: "CNKI",
    needsSecret: false,
    translate: translateCnki,
  },
  {
    id: "deeplx",
    type: "sentence",
    group: 0,
    nameZh: "DeepLX",
    nameEn: "DeepLX",
    needsSecret: false,
    translate: translateDeeplx,
  },
  {
    id: "google",
    type: "sentence",
    group: 0,
    nameZh: "Google",
    nameEn: "Google",
    needsSecret: false,
    secretPlaceholder: "可选：自定义反代 Base URL（如 https://proxy.example.com）",
    secretHelpZh: "可留空使用官方地址；如需反代，请填入包含 https:// 的 Base URL",
    secretHelpEn: "Leave empty for official Google Translate, or provide a custom proxy base URL.",
    translate: createGoogleTranslator("https://translate.google.com", "googleEndpoint"),
  },
  {
    id: "googleapi",
    type: "sentence",
    group: 0,
    nameZh: "Google(API)",
    nameEn: "Google(API)",
    needsSecret: false,
    secretPlaceholder: "可选：自定义反代 Base URL（如 https://proxy.example.com）",
    secretHelpZh: "可留空使用 translate.googleapis.com；或填入自定义反代 Base URL",
    secretHelpEn: "Leave empty for translate.googleapis.com, or provide a custom proxy base URL.",
    translate: createGoogleTranslator("https://translate.googleapis.com", "googleapiEndpoint"),
  },
  {
    id: "haici",
    type: "sentence",
    group: 0,
    nameZh: "海词",
    nameEn: "Haici",
    needsSecret: false,
    translate: translateHaici,
  },
  {
    id: "huoshanweb",
    type: "sentence",
    group: 0,
    nameZh: "火山网页翻译",
    nameEn: "Volcengine Web",
    needsSecret: false,
    translate: translateHuoshanWeb,
  },
  {
    id: "iciba",
    type: "sentence",
    group: 0,
    nameZh: "金山词霸",
    nameEn: "iCIBA",
    needsSecret: false,
    translate: translateIciba,
  },
  {
    id: "mymemory",
    type: "sentence",
    group: 0,
    nameZh: "MyMemory",
    nameEn: "MyMemory",
    needsSecret: false,
    translate: translateMyMemory,
  },
  {
    id: "tencenttransmart",
    type: "sentence",
    group: 0,
    nameZh: "腾讯TranSmart",
    nameEn: "Tencent Transmart",
    needsSecret: false,
    translate: translateTencentTransmart,
  },
  {
    id: "youdao",
    type: "sentence",
    group: 0,
    nameZh: "有道",
    nameEn: "Youdao",
    needsSecret: false,
    translate: translateYoudaoFree,
  },
];
