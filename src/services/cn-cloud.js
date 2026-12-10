// 国内云与需密钥翻译服务（11 个）：
// 1. youdaozhiyun (有道智云文本翻译)
// 2. youdaozhiyunllm (有道子曰大模型翻译)
// 3. baidu (百度通用翻译)
// 4. baidufield (百度垂直领域翻译)
// 5. tencent (腾讯云机器翻译 TMT v3 TC3-HMAC-SHA256)
// 6. aliyun (阿里云机器翻译 RPC 1.0 HMAC-SHA1)
// 7. qwenmt (阿里云百炼 Qwen-MT)
// 8. caiyun (彩云小译)
// 9. niutranspro (小牛翻译开放平台 v1 / v2)
// 10. huoshan (火山引擎机器翻译官方 API HMAC-SHA256)
// 11. xftrans (讯飞机器翻译：自研 its / 讯飞小牛 ots)

const TEXT_ENCODER = new TextEncoder();

// ───────────────────────────── 通用辅助工具 ─────────────────────────────

function rfc3986(str) {
  return encodeURIComponent(String(str ?? "")).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}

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

function byteLengthUtf8(str) {
  return TEXT_ENCODER.encode(String(str ?? "")).length;
}

function fallbackChunkText(text, maxLen, { byBytes = false } = {}) {
  const s = String(text ?? "");
  if (!Number.isFinite(maxLen) || maxLen <= 0) return [s];
  const measure = byBytes ? byteLengthUtf8 : (v) => v.length;
  if (measure(s) <= maxLen) return [s];

  const chunks = [];
  let start = 0;
  while (start < s.length) {
    if (measure(s.slice(start)) <= maxLen) {
      chunks.push(s.slice(start));
      break;
    }
    let end;
    if (!byBytes) {
      end = Math.min(start + maxLen, s.length);
    } else {
      let lo = start + 1;
      let hi = Math.min(start + maxLen, s.length);
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (byteLengthUtf8(s.slice(start, mid)) <= maxLen) lo = mid;
        else hi = mid - 1;
      }
      end = lo;
    }
    // 避免切断 UTF-16 代理对
    if (end > start && end < s.length) {
      const code = s.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    }
    if (end <= start) end = Math.min(start + 1, s.length);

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

function splitIntoChunks(text, maxLen, env, opts = {}) {
  if (typeof env?.text?.chunkText === "function") {
    const res = env.text.chunkText(text, maxLen, opts);
    if (Array.isArray(res) && res.length > 0) return res;
  }
  return fallbackChunkText(text, maxLen, opts);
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

function bytesToHexLocal(bytes) {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function bytesToBase64Local(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return TEXT_ENCODER.encode(String(data ?? ""));
}

async function resolveCrypto(crypto) {
  if (crypto) return crypto;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Crypto utilities not available in environment");
  }
  const hmacRaw = async (alg, key, data) => {
    const cryptoKey = await subtle.importKey(
      "raw",
      toUint8Array(key),
      { name: "HMAC", hash: { name: alg } },
      false,
      ["sign"],
    );
    const sig = await subtle.sign("HMAC", cryptoKey, toUint8Array(data));
    return new Uint8Array(sig);
  };
  return {
    async sha256Hex(str) {
      const digest = await subtle.digest("SHA-256", toUint8Array(str));
      return bytesToHexLocal(new Uint8Array(digest));
    },
    async sha256Base64(str) {
      const digest = await subtle.digest("SHA-256", toUint8Array(str));
      return bytesToBase64Local(new Uint8Array(digest));
    },
    async hmacSha256Raw(key, data) {
      return hmacRaw("SHA-256", key, data);
    },
    async hmacSha256Hex(key, data) {
      return bytesToHexLocal(await hmacRaw("SHA-256", key, data));
    },
    async hmacSha256Base64(key, data) {
      return bytesToBase64Local(await hmacRaw("SHA-256", key, data));
    },
    async hmacSha1Base64(key, data) {
      return bytesToBase64Local(await hmacRaw("SHA-1", key, data));
    },
    utf8ToBase64(str) {
      return bytesToBase64Local(toUint8Array(str));
    },
    rfc3986Encode: rfc3986,
    uuidV4() {
      if (typeof globalThis.crypto?.randomUUID === "function") {
        return globalThis.crypto.randomUUID();
      }
      const arr = new Uint8Array(16);
      globalThis.crypto.getRandomValues(arr);
      arr[6] = (arr[6] & 0x0f) | 0x40;
      arr[8] = (arr[8] & 0x3f) | 0x80;
      const h = bytesToHexLocal(arr);
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
    randomSalt(len = 16) {
      const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
      const arr = new Uint8Array(len);
      globalThis.crypto.getRandomValues(arr);
      let out = "";
      for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
      return out;
    },
  };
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
      if (parsed && typeof err?.status === "number") {
        return { status: err.status, ok: false, data: parsed, body: err.body, headers: {}, error: err };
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

async function sendRawRequest(http, url, opts) {
  if (!http) throw new Error("HTTP client not available");
  if (typeof http.request === "function") {
    const res = await http.request(url, opts);
    const status = typeof res?.status === "number" ? res.status : res?.ok === false ? 500 : 200;
    const ok = typeof res?.ok === "boolean" ? res.ok : status >= 200 && status < 300;
    return { status, ok, body: typeof res?.body === "string" ? res.body : "", headers: res?.headers ?? {} };
  }
  if (typeof http.requestJson === "function") {
    const res = await http.requestJson(url, opts);
    const status = typeof res?.status === "number" ? res.status : res?.ok === false ? 500 : 200;
    const ok = typeof res?.ok === "boolean" ? res.ok : status >= 200 && status < 300;
    const body = typeof res?.body === "string" ? res.body : res?.data !== undefined ? JSON.stringify(res.data) : "";
    return { status, ok, body, headers: res?.headers ?? {} };
  }
  throw new Error("HTTP client must implement request");
}

function shortBodySnippet(body) {
  return String(body ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
}

function isZhHans(lower) {
  return lower === "zh" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh-hans" || lower === "zh-chs" || lower === "cn";
}

function isZhHant(lower) {
  return lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant" || lower === "zh-cht" || lower === "cht";
}

function queryEnvMapLang(env, serviceId, code, role) {
  if (typeof env?.languages?.mapLang !== "function") return undefined;
  return env.languages.mapLang(serviceId, code, role);
}

// ───────────────────────────── 1. 有道智云 ─────────────────────────────

export const YOUDAO_ERROR_CODES = {
  "101": "缺少必填参数 (Missing required parameter)",
  "102": "不支持的语言类型 (Unsupported language)",
  "103": "翻译文本过长，超过 5000 字符上限 (Text too long, max 5000 chars)",
  "104": "不支持的 API 类型 (Unsupported API type)",
  "105": "不支持的签名类型 (Unsupported signType)",
  "106": "不支持的响应类型 (Unsupported response type)",
  "107": "不支持的传输加密类型 (Unsupported encryption type)",
  "108": "应用 ID (appKey) 无效，请检查有道智云配置 (Invalid appKey)",
  "110": "无相关服务的有效实例，请在有道智云控制台绑定文本翻译服务 (No valid service bound to appKey)",
  "111": "开发者账号无效 (Invalid developer account)",
  "112": "请求服务无效 (Invalid service request)",
  "113": "待翻译文本不能为空 (Empty input text)",
  "202": "签名校验失败，请检查 appKey 与 appSecret 是否匹配 (Signature verification failed)",
  "203": "访问 IP 不在可访问 IP 白名单中 (IP address not allowed)",
  "206": "时间戳无效，请校准本机系统时间 (Invalid curtime timestamp, check system clock)",
  "207": "重放请求，请重试 (Replay request detected)",
  "301": "辞典查询失败 (Dictionary query failed)",
  "302": "翻译查询失败 (Translation failed)",
  "303": "有道服务端异常，请稍后重试 (Server error)",
  "401": "账户已欠费，请前往有道智云充值 (Insufficient balance / account overdue)",
  "411": "访问频率受限，请稍后再试 (Rate limit exceeded)",
  "412": "长请求过于频繁，请稍后再试 (Long request rate limit exceeded)",
};

export const YOUDAO_DOMAINS = ["general", "computers", "medicine", "finance", "game"];

export function youdaoTruncate(q) {
  const s = String(q ?? "");
  if (s.length <= 20) return s;
  return `${s.slice(0, 10)}${s.length}${s.slice(s.length - 10)}`;
}

export async function signYoudaoV3({ appKey, appSecret, input, salt, curtime }, crypto) {
  const c = await resolveCrypto(crypto);
  const raw = `${appKey}${youdaoTruncate(input)}${salt}${curtime}${appSecret}`;
  return await c.sha256Hex(raw);
}

export function mapYoudaoLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh-CHS";
  if (isZhHant(lower)) return "zh-CHT";
  if (lower === "yue") return "yue";
  const base = lower.split("-")[0];
  if (base === "en") return "en";
  return base || null;
}

function formatYoudaoError(code, fallbackMsg = "", prefix = "有道智云") {
  const key = String(code ?? "");
  const mapped = YOUDAO_ERROR_CODES[key];
  if (mapped) return `${prefix}错误 [${key}]: ${mapped}`;
  return `${prefix}错误 [${key || "unknown"}]${fallbackMsg ? `: ${fallbackMsg}` : ""}`;
}

export const youdaozhiyunService = {
  id: "youdaozhiyun",
  type: "sentence",
  group: 2,
  nameZh: "有道智云",
  nameEn: "Youdao Zhiyun",
  needsSecret: true,
  secretPlaceholder: "appKey#appSecret[#vocabId]",
  secretHelpZh: "格式：appKey#appSecret（可选附加第 3 段术语表 ID：appKey#appSecret#vocabId）",
  secretHelpEn: "Format: appKey#appSecret (optional glossary: appKey#appSecret#vocabId)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 appKey#appSecret 或 appKey#appSecret#vocabId" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "youdaozhiyun");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`有道智云密钥无效：${check.reason}`);
    const [appKey, appSecret, vocabId] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "youdaozhiyun", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`有道智云不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "youdaozhiyun", req.to, "to");
    if (envTo === null) throw new Error(`有道智云不支持目标语言: ${req.to}`);

    const from = mapYoudaoLang(envFrom ?? req.from ?? "auto", "from");
    const to = mapYoudaoLang(envTo ?? req.to, "to");
    if (!to) throw new Error(`有道智云不支持目标语言: ${req.to}`);

    const domainRaw = String(req.settings?.youdaozhiyunDomain ?? "general").trim();
    const domain = YOUDAO_DOMAINS.includes(domainRaw) ? domainRaw : "general";

    const c = await resolveCrypto(env?.crypto);
    const chunks = splitIntoChunks(text, 4500, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const salt = typeof c.uuidV4 === "function" ? c.uuidV4() : c.randomSalt(16);
      const curtime = String(Math.round(Date.now() / 1000));
      const sign = await signYoudaoV3({ appKey, appSecret, input: chunk, salt, curtime }, c);

      const form = {
        q: chunk,
        from,
        to,
        appKey,
        salt,
        sign,
        signType: "v3",
        curtime,
        domain,
      };
      if (vocabId) form.vocabId = vocabId;

      const res = await sendJsonRequest(env?.http, "https://openapi.youdao.com/api", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: encodeForm(form),
        signal: req.signal,
      });

      const data = res.data;
      if (data && data.errorCode !== undefined && String(data.errorCode) !== "0") {
        throw new Error(formatYoudaoError(data.errorCode, data.msg || data.message));
      }
      if (!res.ok) {
        throw new Error(`有道智云 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (!data || !Array.isArray(data.translation) || data.translation.length === 0) {
        throw new Error("有道智云返回数据为空 (Empty translation response)");
      }
      translatedChunks.push(data.translation.join("\n"));
      if (!detectedFrom && typeof data.l === "string" && data.l.includes("2")) {
        detectedFrom = data.l.split("2")[0];
      }
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 2. 有道子曰大模型 ─────────────────────────────

export const YOUDAO_LLM_DEFAULT_ENDPOINT = "https://openapi.youdao.com/proxy/http/llm-trans";
export const YOUDAO_LLM_LEGACY_ENDPOINT = "https://openapi.youdao.com/llm_trans";

function extractYoudaoLlmObject(obj) {
  if (!obj || typeof obj !== "object") return { error: null, full: null, incre: null, detectedFrom: undefined };
  if (obj.errorCode !== undefined && String(obj.errorCode) !== "0") {
    return { error: formatYoudaoError(obj.errorCode, obj.msg || obj.message, "有道子曰"), full: null, incre: null };
  }
  if (obj.code !== undefined && String(obj.code) !== "0") {
    const codeStr = String(obj.code);
    const errText = YOUDAO_ERROR_CODES[codeStr]
      ? formatYoudaoError(codeStr, obj.message || obj.msg, "有道子曰")
      : `有道子曰错误 [${codeStr}]: ${obj.message || obj.msg || ""}`.trim();
    return { error: errText, full: null, incre: null };
  }
  if (obj.successful === false) {
    return { error: `有道子曰错误: ${obj.message || obj.msg || "request failed"}`, full: null, incre: null };
  }

  const full = obj.data?.transFull ?? obj.transFull ?? null;
  const incre = obj.data?.transIncre ?? obj.transIncre ?? null;
  const detectedFrom = obj.data?.langType ?? obj.langType;
  return {
    error: null,
    full: typeof full === "string" ? full : null,
    incre: typeof incre === "string" ? incre : null,
    detectedFrom: typeof detectedFrom === "string" && detectedFrom ? detectedFrom : undefined,
  };
}

export function parseYoudaoLlmResponse(rawBody) {
  const raw = String(rawBody ?? "").trim();
  if (!raw) throw new Error("有道子曰返回空响应 (Empty response)");

  // 1) 纯 JSON 响应
  if (raw.startsWith("{")) {
    const parsed = tryParseJson(raw);
    if (parsed) {
      const info = extractYoudaoLlmObject(parsed);
      if (info.error) throw new Error(info.error);
      if (info.full !== null) return { text: info.full, detectedFrom: info.detectedFrom };
      if (info.incre !== null) return { text: info.incre, detectedFrom: info.detectedFrom };
      throw new Error("有道子曰返回 JSON 中缺少译文字段 (Missing transFull/transIncre)");
    }
  }

  // 2) SSE 事件流响应（兼容 event:message / event:error 与 data: JSON 行）
  const lines = raw.split(/\r?\n/);
  let currentEvent = "";
  let lastFull = null;
  const increParts = [];
  let detectedFrom;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      currentEvent = "";
      continue;
    }
    if (line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim().toLowerCase();
      continue;
    }
    if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      const obj = tryParseJson(payload);
      if (!obj) {
        if (currentEvent === "error") {
          throw new Error(`有道子曰错误: ${payload}`);
        }
        continue;
      }
      const info = extractYoudaoLlmObject(obj);
      if (info.error) throw new Error(info.error);
      if (currentEvent === "error") {
        throw new Error(`有道子曰错误: ${obj.message || obj.msg || payload}`);
      }
      if (info.detectedFrom) detectedFrom = info.detectedFrom;
      if (info.full !== null) lastFull = info.full;
      else if (info.incre !== null) increParts.push(info.incre);
    }
  }

  if (lastFull !== null) return { text: lastFull, detectedFrom };
  if (increParts.length > 0) return { text: increParts.join(""), detectedFrom };
  throw new Error(`有道子曰响应解析失败: ${shortBodySnippet(raw)}`);
}

function assertYoudaoLlmHttpResponse(res) {
  if (res.ok) return;
  const trimmed = String(res.body ?? "").trim();
  const snippet = shortBodySnippet(trimmed);
  if (!trimmed) {
    const err = new Error(`有道子曰 HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const parsedJson = trimmed.startsWith("{") ? tryParseJson(trimmed) : null;
  if (parsedJson) {
    const info = extractYoudaoLlmObject(parsedJson);
    if (info.error) {
      const err = new Error(info.error);
      err.status = res.status;
      throw err;
    }
    const err = new Error(
      snippet ? `有道子曰 HTTP ${res.status}: ${snippet}` : `有道子曰 HTTP ${res.status}`,
    );
    err.status = res.status;
    throw err;
  }
  const looksLikeSse = /^(?:event:|data:)/m.test(trimmed);
  if (!looksLikeSse) {
    const err = new Error(
      snippet ? `有道子曰 HTTP ${res.status}: ${snippet}` : `有道子曰 HTTP ${res.status}`,
    );
    err.status = res.status;
    throw err;
  }
  try {
    parseYoudaoLlmResponse(trimmed);
  } catch (parseErr) {
    if (parseErr && /有道子曰错误/.test(String(parseErr.message || ""))) {
      parseErr.status = res.status;
      throw parseErr;
    }
    const err = new Error(
      snippet ? `有道子曰 HTTP ${res.status}: ${snippet}` : `有道子曰 HTTP ${res.status}`,
    );
    err.status = res.status;
    throw err;
  }
  const err = new Error(
    snippet ? `有道子曰 HTTP ${res.status}: ${snippet}` : `有道子曰 HTTP ${res.status}`,
  );
  err.status = res.status;
  throw err;
}

export const youdaozhiyunllmService = {
  id: "youdaozhiyunllm",
  type: "sentence",
  group: 2,
  nameZh: "有道子曰",
  nameEn: "Youdao LLM",
  needsSecret: true,
  supportsStream: true,
  secretPlaceholder: "appKey#appSecret",
  secretHelpZh: "格式：appKey#appSecret（可选第 3 段术语表 ID：appKey#appSecret#vocabId）",
  secretHelpEn: "Format: appKey#appSecret (optional: appKey#appSecret#vocabId)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 appKey#appSecret" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "youdaozhiyunllm");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`有道子曰密钥无效：${check.reason}`);
    const [appKey, appSecret, vocabId] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "youdaozhiyunllm", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`有道子曰不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "youdaozhiyunllm", req.to, "to");
    if (envTo === null) throw new Error(`有道子曰不支持目标语言: ${req.to}`);

    const from = mapYoudaoLang(envFrom ?? req.from ?? "auto", "from");
    const to = mapYoudaoLang(envTo ?? req.to, "to");
    if (!to) throw new Error(`有道子曰不支持目标语言: ${req.to}`);

    const endpointRaw = String(req.settings?.youdaozhiyunllmEndpoint ?? "").trim() || YOUDAO_LLM_DEFAULT_ENDPOINT;
    const endpoint = validateHttpUrl(endpointRaw, "有道子曰端点");

    const rawHandleOption = String(
      req.settings?.youdaozhiyunllmHandleOption || req.settings?.youdaozhiyunllmModel || "0",
    ).trim();
    const handleOption = rawHandleOption === "3" ? "3" : "0";

    const rawPrompt = String(req.settings?.youdaozhiyunllmPrompt ?? "").trim();
    const prompt = rawPrompt.length > 1200 ? rawPrompt.slice(0, 1200) : rawPrompt;

    const c = await resolveCrypto(env?.crypto);
    const chunks = splitIntoChunks(text, 4500, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const salt = typeof c.uuidV4 === "function" ? c.uuidV4() : c.randomSalt(16);
      const curtime = String(Math.round(Date.now() / 1000));
      const sign = await signYoudaoV3({ appKey, appSecret, input: chunk, salt, curtime }, c);

      const form = {
        i: chunk,
        from,
        to,
        appKey,
        salt,
        curtime,
        sign,
        signType: "v3",
        handleOption,
        streamType: "full",
      };
      if (prompt) form.prompt = prompt;
      if (vocabId) form.vocabId = vocabId;

      const reqOpts = {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "text/event-stream, application/json",
        },
        body: encodeForm(form),
        signal: req.signal,
      };

      let rawBody = "";
      if (typeof req.onStream === "function" && typeof env?.http?.streamFetch === "function") {
        let sseBuf = "";
        let latestStreamText = "";
        let increAcc = "";
        try {
          rawBody = await env.http.streamFetch(endpoint, reqOpts, (delta) => {
            sseBuf += delta;
            const parts = sseBuf.split(/\r?\n/);
            sseBuf = parts.pop() ?? "";
            for (const line of parts) {
              const t = line.trim();
              if (!t.startsWith("data:")) continue;
              const payload = t.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              const obj = tryParseJson(payload);
              if (!obj) continue;
              const info = extractYoudaoLlmObject(obj);
              if (info.full !== null) {
                latestStreamText = info.full;
                req.onStream(latestStreamText);
              } else if (info.incre !== null) {
                increAcc += info.incre;
                latestStreamText = increAcc;
                req.onStream(latestStreamText);
              }
            }
          });
        } catch (err) {
          if (err?.code !== "STREAM_FALLBACK") throw err;
          const res = await sendRawRequest(env.http, endpoint, reqOpts);
          assertYoudaoLlmHttpResponse(res);
          rawBody = res.body;
        }
      } else {
        const res = await sendRawRequest(env?.http, endpoint, reqOpts);
        assertYoudaoLlmHttpResponse(res);
        rawBody = res.body;
      }

      const parsed = parseYoudaoLlmResponse(rawBody);
      translatedChunks.push(parsed.text);
      if (!detectedFrom && parsed.detectedFrom) detectedFrom = parsed.detectedFrom;
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 3 & 4. 百度通用 & 垂直领域 ─────────────────────────────

export const BAIDU_LANG_MAP = {
  auto: "auto",
  zh: "zh",
  "zh-cn": "zh",
  "zh-sg": "zh",
  "zh-hans": "zh",
  "zh-tw": "cht",
  "zh-hk": "cht",
  "zh-mo": "cht",
  "zh-hant": "cht",
  cht: "cht",
  yue: "yue",
  wyw: "wyw",
  en: "en",
  "en-us": "en",
  "en-gb": "en",
  ja: "jp",
  jp: "jp",
  ko: "kor",
  kor: "kor",
  fr: "fra",
  fra: "fra",
  de: "de",
  es: "spa",
  spa: "spa",
  ru: "ru",
  pt: "pt",
  "pt-pt": "pt",
  "pt-br": "pt",
  pot: "pot",
  it: "it",
  nl: "nl",
  ar: "ara",
  ara: "ara",
  th: "th",
  vi: "vie",
  vie: "vie",
  id: "id",
  tr: "tr",
  pl: "pl",
  uk: "ukr",
  ukr: "ukr",
  hi: "hi",
  sv: "swe",
  swe: "swe",
  da: "dan",
  dan: "dan",
  fi: "fin",
  fin: "fin",
  cs: "cs",
  el: "el",
  he: "heb",
  iw: "heb",
  heb: "heb",
  hu: "hu",
  ro: "rom",
  rom: "rom",
  sl: "slo",
  slo: "slo",
  ms: "may",
  may: "may",
  bg: "bul",
  bul: "bul",
  et: "est",
  est: "est",
  sk: "sk",
  no: "nob",
  nb: "nob",
  nob: "nob",
  nn: "nno",
  nno: "nno",
  sr: "srp",
  srp: "srp",
  hr: "hrv",
  hrv: "hrv",
  fa: "per",
  per: "per",
  bn: "ben",
  ben: "ben",
  ta: "tam",
  tam: "tam",
  te: "tel",
  tel: "tel",
  ur: "urd",
  urd: "urd",
  la: "lat",
  lat: "lat",
  eo: "epo",
  epo: "epo",
};

export const BAIDU_ERROR_CODES = {
  "52001": "请求超时，请重试 (Request timeout)",
  "52002": "百度翻译系统错误，请稍后重试 (System error)",
  "52003": "未授权用户，请检查 appid 是否正确或是否已开通对应服务 (Unauthorized appid)",
  "54000": "必填参数为空，请检查请求参数 (Missing required parameter)",
  "54001": "签名错误，请检查 appid 与密钥是否正确 (Invalid MD5 signature)",
  "54003": "访问频率受限，请降低调用频率或升级套餐 (Rate limit exceeded)",
  "54004": "账户余额不足，请前往百度翻译开放平台充值 (Insufficient account balance)",
  "54005": "长文本请求过于频繁，请降低发送频率 (Long query requests too frequent)",
  "58000": "客户端 IP 非法，请检查控制台 IP 白名单配置 (Client IP not allowed)",
  "58001": "译文语言方向不支持，请检查目标语种或套餐权限 (Unsupported target language)",
  "58002": "服务当前已关闭，请在百度翻译开放平台控制台开启 (Service is currently closed)",
  "58003": "当前 IP 已被封禁 (IP banned)",
  "90107": "认证未通过或未生效 (Authentication not active)",
};

export const BAIDU_FIELD_DOMAINS = [
  "it",
  "finance",
  "machinery",
  "senimed",
  "novel",
  "academic",
  "aerospace",
  "wiki",
  "news",
  "law",
  "contract",
];

export function mapBaiduLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (Object.prototype.hasOwnProperty.call(BAIDU_LANG_MAP, lower)) {
    return BAIDU_LANG_MAP[lower];
  }
  if (!lower.startsWith("zh-") && lower.includes("-")) {
    const base = lower.split("-")[0];
    if (Object.prototype.hasOwnProperty.call(BAIDU_LANG_MAP, base)) {
      return BAIDU_LANG_MAP[base];
    }
  }
  return null;
}

export function signBaidu({ appid, q, salt, key }, crypto) {
  if (typeof crypto?.md5 !== "function") {
    throw new Error("MD5 crypto implementation is required for Baidu translation");
  }
  return crypto.md5(`${appid}${q}${salt}${key}`);
}

export function signBaiduField({ appid, q, salt, domain, key }, crypto) {
  if (typeof crypto?.md5 !== "function") {
    throw new Error("MD5 crypto implementation is required for Baidu Field translation");
  }
  return crypto.md5(`${appid}${q}${salt}${domain}${key}`);
}

function formatBaiduError(code, msg = "", label = "百度翻译") {
  const key = String(code ?? "");
  const mapped = BAIDU_ERROR_CODES[key];
  if (mapped) return `${label}错误 [${key}]: ${mapped}`;
  return `${label}错误 [${key || "unknown"}]${msg ? `: ${msg}` : ""}`;
}

function resolveBaiduLangStrict(env, serviceId, code, role, label) {
  const envMapped = queryEnvMapLang(env, serviceId, code, role);
  if (envMapped === null) {
    throw new Error(`${label}不支持该语言: ${code} (Unsupported language: ${code})`);
  }
  const mapped = mapBaiduLang(envMapped ?? code, role);
  if (mapped === null) {
    throw new Error(`${label}不支持该语言: ${code} (Unsupported language: ${code})`);
  }
  return mapped;
}

export const baiduService = {
  id: "baidu",
  type: "sentence",
  group: 2,
  nameZh: "百度翻译",
  nameEn: "Baidu",
  needsSecret: true,
  secretPlaceholder: "appid#key[#action]",
  secretHelpZh: "格式：appid#key（可选第 3 段 action=1 启用自定义术语干预：appid#key#1）",
  secretHelpEn: "Format: appid#key (optional: appid#key#1 to enable custom glossary)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 appid#key 或 appid#key#action" };
    }
    if (parts.length === 3 && parts[2] && parts[2] !== "0" && parts[2] !== "1") {
      return { valid: false, reason: "第 3 段 action 仅支持 0 或 1" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "baidu");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`百度翻译密钥无效：${check.reason}`);
    const [appid, key, action] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const from = resolveBaiduLangStrict(env, "baidu", req.from || "auto", "from", "百度翻译");
    const to = resolveBaiduLangStrict(env, "baidu", req.to, "to", "百度翻译");

    const c = env?.crypto;
    if (typeof c?.md5 !== "function") {
      throw new Error("百度翻译需要 env.crypto.md5 支持");
    }

    const chunks = splitIntoChunks(text, 5500, env, { byBytes: true });
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const salt =
        typeof c.randomSalt === "function"
          ? c.randomSalt(16)
          : String(Date.now()) + String(Math.floor(Math.random() * 1e6));
      const sign = signBaidu({ appid, q: chunk, salt, key }, c);

      const form = { q: chunk, from, to, appid, salt, sign };
      if (action === "1") {
        form.action = "1";
      }

      const res = await sendJsonRequest(env?.http, "https://fanyi-api.baidu.com/api/trans/vip/translate", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: encodeForm(form),
        signal: req.signal,
      });

      const data = res.data;
      if (data?.error_code && String(data.error_code) !== "52000") {
        throw new Error(formatBaiduError(data.error_code, data.error_msg));
      }
      if (!res.ok) {
        throw new Error(`百度翻译 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (!data || !Array.isArray(data.trans_result) || data.trans_result.length === 0) {
        throw new Error("百度翻译返回结果为空 (Empty trans_result)");
      }
      translatedChunks.push(data.trans_result.map((item) => String(item?.dst ?? "")).join("\n"));
      if (!detectedFrom && typeof data.from === "string") detectedFrom = data.from;
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

export const baidufieldService = {
  id: "baidufield",
  type: "sentence",
  group: 2,
  nameZh: "百度垂直领域",
  nameEn: "Baidu Field",
  needsSecret: true,
  secretPlaceholder: "appid#key#domain",
  secretHelpZh: `格式：appid#key#domain（或在设置中选定领域后填 appid#key）。支持领域：${BAIDU_FIELD_DOMAINS.join("/")}`,
  secretHelpEn: `Format: appid#key#domain (or appid#key with domain in settings). Domains: ${BAIDU_FIELD_DOMAINS.join("/")}`,
  validateSecret(secret, settings) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 appid#key#domain（或配置领域后填 appid#key）" };
    }
    const domain = parts[2] || String(settings?.baidufieldDomain ?? "").trim();
    if (!domain) {
      return { valid: false, reason: `缺少垂直领域 domain，可选：${BAIDU_FIELD_DOMAINS.join(", ")}` };
    }
    if (!BAIDU_FIELD_DOMAINS.includes(domain)) {
      return { valid: false, reason: `无效的领域 "${domain}"，可选：${BAIDU_FIELD_DOMAINS.join(", ")}` };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "baidufield");
    const check = this.validateSecret(secret, req.settings);
    if (!check.valid) throw new Error(`百度垂直领域密钥无效：${check.reason}`);
    const parts = splitSecret(secret);
    const appid = parts[0];
    const key = parts[1];
    const domain = parts[2] || String(req.settings?.baidufieldDomain ?? "").trim();

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const from = resolveBaiduLangStrict(env, "baidufield", req.from || "auto", "from", "百度垂直领域");
    const to = resolveBaiduLangStrict(env, "baidufield", req.to, "to", "百度垂直领域");

    const c = env?.crypto;
    if (typeof c?.md5 !== "function") {
      throw new Error("百度垂直领域翻译需要 env.crypto.md5 支持");
    }

    const chunks = splitIntoChunks(text, 5500, env, { byBytes: true });
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const salt =
        typeof c.randomSalt === "function"
          ? c.randomSalt(16)
          : String(Date.now()) + String(Math.floor(Math.random() * 1e6));
      const sign = signBaiduField({ appid, q: chunk, salt, domain, key }, c);

      const res = await sendJsonRequest(env?.http, "https://fanyi-api.baidu.com/api/trans/vip/fieldtranslate", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: encodeForm({ q: chunk, from, to, appid, salt, domain, sign }),
        signal: req.signal,
      });

      const data = res.data;
      if (data?.error_code && String(data.error_code) !== "52000") {
        throw new Error(formatBaiduError(data.error_code, data.error_msg, "百度垂直领域"));
      }
      if (!res.ok) {
        throw new Error(`百度垂直领域 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (!data || !Array.isArray(data.trans_result) || data.trans_result.length === 0) {
        throw new Error("百度垂直领域返回结果为空 (Empty trans_result)");
      }
      translatedChunks.push(data.trans_result.map((item) => String(item?.dst ?? "")).join("\n"));
      if (!detectedFrom && typeof data.from === "string") detectedFrom = data.from;
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 5. 腾讯云机器翻译 TMT (TC3-HMAC-SHA256) ─────────────────────────────

export const TENCENT_REGIONS = [
  "ap-bangkok",
  "ap-beijing",
  "ap-chengdu",
  "ap-chongqing",
  "ap-guangzhou",
  "ap-hongkong",
  "ap-seoul",
  "ap-shanghai",
  "ap-shanghai-fsi",
  "ap-shenzhen-fsi",
  "ap-singapore",
  "ap-tokyo",
  "eu-frankfurt",
  "na-ashburn",
  "na-siliconvalley",
];

export function mapTencentLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "zh-TW";
  return lower.split("-")[0] || null;
}

export function isTencentSourceLangError(errorCode, errorMessage = "") {
  const code = String(errorCode ?? "");
  if (
    code === "UnsupportedOperation.UnsupportedSourceLanguage" ||
    code === "UnsupportedOperation.UnsupportedLanguage" ||
    code === "UnsupportedLanguage"
  ) {
    return true;
  }
  if (code === "InvalidParameterValue") {
    const msg = String(errorMessage ?? "");
    if (!msg || /不支持|unsupported|source|语种|language/i.test(msg)) {
      return true;
    }
  }
  return false;
}

export async function signTencentTC3(
  {
    secretId,
    secretKey,
    payload,
    timestamp,
    service = "tmt",
    host = "tmt.tencentcloudapi.com",
    action = "TextTranslate",
    version = "2018-03-21",
    region = "ap-shanghai",
    contentType = "application/json; charset=utf-8",
    includeActionHeader = true,
  },
  crypto,
) {
  const c = await resolveCrypto(crypto);
  const ts = Number.isFinite(timestamp) ? Math.floor(timestamp) : Math.floor(Date.now() / 1000);
  const date = new Date(ts * 1000).toISOString().slice(0, 10);
  const payloadStr = typeof payload === "string" ? payload : JSON.stringify(payload);
  const hashedPayload = await c.sha256Hex(payloadStr);

  const canonicalHeaders = includeActionHeader
    ? `content-type:${contentType.toLowerCase()}\nhost:${host.toLowerCase()}\nx-tc-action:${action.toLowerCase()}\n`
    : `content-type:${contentType.toLowerCase()}\nhost:${host.toLowerCase()}\n`;
  const signedHeaders = includeActionHeader ? "content-type;host;x-tc-action" : "content-type;host";

  const canonicalRequest = [
    "POST",
    "/",
    "",
    canonicalHeaders,
    signedHeaders,
    hashedPayload,
  ].join("\n");

  const algorithm = "TC3-HMAC-SHA256";
  const credentialScope = `${date}/${service}/tc3_request`;
  const hashedCanonicalRequest = await c.sha256Hex(canonicalRequest);
  const stringToSign = [algorithm, String(ts), credentialScope, hashedCanonicalRequest].join("\n");

  const kDate = await c.hmacSha256Raw(`TC3${secretKey}`, date);
  const kService = await c.hmacSha256Raw(kDate, service);
  const kSigning = await c.hmacSha256Raw(kService, "tc3_request");
  const signature = await c.hmacSha256Hex(kSigning, stringToSign);

  const authorization = `${algorithm} Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers = {
    "Content-Type": contentType,
    Host: host,
    "X-TC-Action": action,
    "X-TC-Version": version,
    "X-TC-Timestamp": String(ts),
    "X-TC-Region": region,
    Authorization: authorization,
  };

  return {
    authorization,
    signature,
    date,
    timestamp: ts,
    credentialScope,
    canonicalRequest,
    stringToSign,
    headers,
    body: payloadStr,
  };
}

function parseRepoIdList(val) {
  if (Array.isArray(val)) return val.map((x) => String(x ?? "").trim()).filter(Boolean);
  if (typeof val === "string") {
    return val
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  return [];
}

export const tencentService = {
  id: "tencent",
  type: "sentence",
  group: 2,
  nameZh: "腾讯云翻译",
  nameEn: "Tencent TMT",
  needsSecret: true,
  secretPlaceholder: "secretId#secretKey[#region][#projectId]",
  secretHelpZh: "格式：secretId#secretKey（可选附加 #region#projectId，默认 ap-shanghai 与 0）",
  secretHelpEn: "Format: secretId#secretKey (optional: #region#projectId, defaults to ap-shanghai / 0)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 4 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 secretId#secretKey[#region][#projectId]" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "tencent");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`腾讯云翻译密钥无效：${check.reason}`);
    const [secretId, secretKey, secretRegion, secretProjectId] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "tencent", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`腾讯云翻译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "tencent", req.to, "to");
    if (envTo === null) throw new Error(`腾讯云翻译不支持目标语言: ${req.to}`);

    let currentSource = mapTencentLang(envFrom ?? req.from ?? "auto", "from");
    const target = mapTencentLang(envTo ?? req.to, "to");
    if (!target) throw new Error(`腾讯云翻译不支持目标语言: ${req.to}`);

    const region = secretRegion || String(req.settings?.tencentRegion ?? "").trim() || "ap-shanghai";
    const projectIdNum = Number.parseInt(
      secretProjectId || String(req.settings?.tencentProjectId ?? "0").trim() || "0",
      10,
    );
    const projectId = Number.isFinite(projectIdNum) && projectIdNum >= 0 ? projectIdNum : 0;

    const termRepos = parseRepoIdList(req.settings?.tencentTermRepoId || req.settings?.tencentTermRepoIDList);
    const sentRepos = parseRepoIdList(req.settings?.tencentSentRepoId || req.settings?.tencentSentRepoIDList);

    const c = await resolveCrypto(env?.crypto);
    const chunks = splitIntoChunks(text, 5000, env);
    const translatedChunks = [];
    let detectedFrom;

    const invokeChunk = async (chunk, sourceLang) => {
      const payloadObj = {
        SourceText: chunk,
        Source: sourceLang,
        Target: target,
        ProjectId: projectId,
      };
      if (termRepos.length > 0) payloadObj.TermRepoIDList = termRepos;
      if (sentRepos.length > 0) payloadObj.SentRepoIDList = sentRepos;

      const signed = await signTencentTC3(
        {
          secretId,
          secretKey,
          payload: payloadObj,
          service: "tmt",
          host: "tmt.tencentcloudapi.com",
          action: "TextTranslate",
          version: "2018-03-21",
          region,
        },
        c,
      );

      const res = await sendJsonRequest(env?.http, "https://tmt.tencentcloudapi.com/", {
        method: "POST",
        headers: signed.headers,
        body: signed.body,
        signal: req.signal,
      });

      const resp = res.data?.Response ?? res.data;
      if (resp?.Error) {
        const err = new Error(`腾讯云翻译错误 [${resp.Error.Code}]: ${resp.Error.Message || ""}`);
        err.tencentCode = resp.Error.Code;
        err.tencentMessage = resp.Error.Message || "";
        throw err;
      }
      if (!res.ok) {
        throw new Error(`腾讯云翻译 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (typeof resp?.TargetText !== "string") {
        throw new Error("腾讯云翻译返回数据缺少 TargetText");
      }
      return { text: resp.TargetText, source: resp.Source };
    };

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      let out;
      try {
        out = await invokeChunk(chunk, currentSource);
      } catch (err) {
        if (currentSource !== "auto" && isTencentSourceLangError(err?.tencentCode, err?.tencentMessage)) {
          currentSource = "auto";
          out = await invokeChunk(chunk, "auto");
        } else {
          throw err;
        }
      }
      translatedChunks.push(out.text);
      if (!detectedFrom && typeof out.source === "string") detectedFrom = out.source;
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 6. 阿里云机器翻译 (RPC 1.0 HMAC-SHA1) ─────────────────────────────

export const ALIYUN_ACTIONS = ["TranslateGeneral", "Translate", "TranslateECommerce"];

export function mapAliyunLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "zh-tw";
  if (lower === "yue") return "yue";
  return lower.split("-")[0] || null;
}

export async function signAliyunRpc({ accessKeyId, accessKeySecret, params, method = "POST" }, crypto) {
  const c = await resolveCrypto(crypto);
  const enc = typeof c.rfc3986Encode === "function" ? c.rfc3986Encode : rfc3986;

  const allParams = { ...params };
  if (accessKeyId && !allParams.AccessKeyId) {
    allParams.AccessKeyId = accessKeyId;
  }
  delete allParams.Signature;

  const sortedKeys = Object.keys(allParams).sort();
  const canonicalQuery = sortedKeys
    .filter((k) => allParams[k] !== undefined && allParams[k] !== null)
    .map((k) => `${enc(k)}=${enc(String(allParams[k]))}`)
    .join("&");

  const stringToSign = `${method.toUpperCase()}&%2F&${enc(canonicalQuery)}`;
  const signature = await c.hmacSha1Base64(`${accessKeySecret}&`, stringToSign);
  const signedBody = `${canonicalQuery}&Signature=${enc(signature)}`;

  return { canonicalQuery, stringToSign, signature, signedBody };
}

function normalizeAliyunEndpoint(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "https://mt.aliyuncs.com/";
  const candidate = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  return validateHttpUrl(candidate, "阿里云端点");
}

export const aliyunService = {
  id: "aliyun",
  type: "sentence",
  group: 2,
  nameZh: "阿里云翻译",
  nameEn: "Aliyun MT",
  needsSecret: true,
  secretPlaceholder: "accessKeyId#accessKeySecret[#endpoint]",
  secretHelpZh: "格式：accessKeyId#accessKeySecret（可选第 3 段自定义地域端点，如 #https://mt.cn-hangzhou.aliyuncs.com/）",
  secretHelpEn: "Format: accessKeyId#accessKeySecret (optional 3rd segment: #endpoint)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length < 2 || parts.length > 3 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 accessKeyId#accessKeySecret 或 accessKeyId#accessKeySecret#endpoint" };
    }
    if (parts[2]) {
      try {
        normalizeAliyunEndpoint(parts[2]);
      } catch (err) {
        return { valid: false, reason: err.message };
      }
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "aliyun");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`阿里云翻译密钥无效：${check.reason}`);
    const [accessKeyId, accessKeySecret, secretEndpoint] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "aliyun", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`阿里云翻译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "aliyun", req.to, "to");
    if (envTo === null) throw new Error(`阿里云翻译不支持目标语言: ${req.to}`);

    const sourceLang = mapAliyunLang(envFrom ?? req.from ?? "auto", "from");
    const targetLang = mapAliyunLang(envTo ?? req.to, "to");
    if (!targetLang) throw new Error(`阿里云翻译不支持目标语言: ${req.to}`);

    const endpoint = normalizeAliyunEndpoint(secretEndpoint || req.settings?.aliyunEndpoint);
    const actionRaw = String(req.settings?.aliyunAction ?? "TranslateGeneral").trim();
    const action = ALIYUN_ACTIONS.includes(actionRaw) ? actionRaw : "TranslateGeneral";
    const scene = String(req.settings?.aliyunScene ?? "general").trim() || "general";

    const c = await resolveCrypto(env?.crypto);
    const chunks = splitIntoChunks(text, 4500, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
      const nonce = typeof c.uuidV4 === "function" ? c.uuidV4() : c.randomSalt(16);

      const params = {
        AccessKeyId: accessKeyId,
        Action: action,
        Format: "JSON",
        FormatType: "text",
        Scene: scene,
        SignatureMethod: "HMAC-SHA1",
        SignatureNonce: nonce,
        SignatureVersion: "1.0",
        SourceLanguage: sourceLang,
        SourceText: chunk,
        TargetLanguage: targetLang,
        Timestamp: timestamp,
        Version: "2018-10-12",
      };

      const { signedBody } = await signAliyunRpc({ accessKeyId, accessKeySecret, params, method: "POST" }, c);

      const res = await sendJsonRequest(env?.http, endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: signedBody,
        signal: req.signal,
      });

      const data = res.data;
      if (data && data.Code !== undefined && String(data.Code) !== "200") {
        throw new Error(`阿里云翻译错误 [${data.Code}]: ${data.Message || ""}`);
      }
      if (!res.ok) {
        throw new Error(`阿里云翻译 HTTP ${res.status}: ${data?.Message || shortBodySnippet(res.body)}`);
      }
      if (typeof data?.Data?.Translated !== "string") {
        throw new Error("阿里云翻译返回数据缺少 Data.Translated");
      }
      translatedChunks.push(data.Data.Translated);
      if (!detectedFrom && typeof data.Data.DetectedLanguage === "string") {
        detectedFrom = data.Data.DetectedLanguage;
      }
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 7. 阿里云百炼 Qwen-MT ─────────────────────────────

export const QWENMT_DEFAULT_ENDPOINT = "https://dashscope.aliyuncs.com/compatible-mode";

export const QWENMT_LANG_MAP = {
  auto: "auto",
  zh: "Chinese",
  "zh-cn": "Chinese",
  "zh-sg": "Chinese",
  "zh-hans": "Chinese",
  "zh-tw": "Traditional Chinese",
  "zh-hk": "Traditional Chinese",
  "zh-mo": "Traditional Chinese",
  "zh-hant": "Traditional Chinese",
  yue: "Cantonese",
  en: "English",
  "en-us": "English",
  "en-gb": "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  de: "German",
  es: "Spanish",
  ru: "Russian",
  pt: "Portuguese",
  "pt-br": "Portuguese",
  "pt-pt": "Portuguese",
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
  iw: "Hebrew",
  hu: "Hungarian",
  ro: "Romanian",
  ms: "Malay",
  no: "Norwegian",
  nb: "Norwegian",
  sk: "Slovak",
  sl: "Slovenian",
  bg: "Bulgarian",
  hr: "Croatian",
  sr: "Serbian",
  fa: "Persian",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  ur: "Urdu",
};

export function mapQwenMtLang(code, role = "to", env) {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (Object.prototype.hasOwnProperty.call(QWENMT_LANG_MAP, lower)) {
    return QWENMT_LANG_MAP[lower];
  }
  if (!lower.startsWith("zh-") && lower.includes("-")) {
    const base = lower.split("-")[0];
    if (Object.prototype.hasOwnProperty.call(QWENMT_LANG_MAP, base)) {
      return QWENMT_LANG_MAP[base];
    }
  }
  if (typeof env?.languages?.getLangEnglishName === "function") {
    const name = env.languages.getLangEnglishName(s);
    if (name && name !== s) return name;
  }
  return s;
}

function normalizeQwenMtEndpoint(raw) {
  const base = String(raw ?? "").trim() || QWENMT_DEFAULT_ENDPOINT;
  const valid = validateHttpUrl(base, "Qwen-MT 端点").replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(valid)) return valid;
  if (/\/v1$/i.test(valid)) return `${valid}/chat/completions`;
  return `${valid}/v1/chat/completions`;
}

export const qwenmtService = {
  id: "qwenmt",
  type: "sentence",
  group: 2,
  nameZh: "通义千问 Qwen-MT",
  nameEn: "Qwen-MT",
  needsSecret: true,
  secretPlaceholder: "sk-...",
  secretHelpZh: "填写阿里云百炼 DashScope API Key（支持配置模型 qwen-mt-plus / qwen-mt-turbo 及领域提示）",
  secretHelpEn: "Alibaba Cloud DashScope API Key (default model: qwen-mt-plus)",
  validateSecret(secret) {
    const key = String(secret ?? "").trim();
    if (!key) return { valid: false, reason: "请输入 DashScope API Key" };
    return { valid: true };
  },
  async translate(req, env) {
    const apiKey = getSecret(req, "qwenmt");
    const check = this.validateSecret(apiKey);
    if (!check.valid) throw new Error(`Qwen-MT 密钥无效：${check.reason}`);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "qwenmt", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`Qwen-MT 不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "qwenmt", req.to, "to");
    if (envTo === null) throw new Error(`Qwen-MT 不支持目标语言: ${req.to}`);

    const sourceLang = mapQwenMtLang(envFrom ?? req.from ?? "auto", "from", env);
    const targetLang = mapQwenMtLang(envTo ?? req.to, "to", env);
    if (!targetLang) throw new Error(`Qwen-MT 不支持目标语言: ${req.to}`);

    const endpoint = normalizeQwenMtEndpoint(req.settings?.qwenmtEndPoint || req.settings?.qwenmtEndpoint);
    const model = String(req.settings?.qwenmtModel ?? "qwen-mt-plus").trim() || "qwen-mt-plus";
    const domains = String(req.settings?.qwenmtDomains ?? "").trim();

    const translationOptions = {
      source_lang: sourceLang,
      target_lang: targetLang,
    };
    if (domains) translationOptions.domains = domains;

    const res = await sendJsonRequest(env?.http, endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: text }],
        translation_options: translationOptions,
      }),
      signal: req.signal,
    });

    const data = res.data;
    if (data?.error) {
      const msg = data.error.message || data.error.code || JSON.stringify(data.error);
      throw new Error(`Qwen-MT 错误: ${msg}`);
    }
    if (!res.ok) {
      throw new Error(`Qwen-MT HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new Error("Qwen-MT 返回数据缺少 choices[0].message.content");
    }
    return { text: content.replace(/^\n+/, "") };
  },
};

// ───────────────────────────── 8. 彩云小译 ─────────────────────────────

const CAIYUN_ZH_TARGETS = new Set(["zh", "zh-Hant"]);
const CAIYUN_CORE_LANGS = new Set(["zh", "zh-Hant", "en", "ja", "ko"]);
const CAIYUN_TO_ZH_ONLY = new Set(["de", "es", "fr", "it", "pt", "ru", "tr", "vi"]);

export function mapCaiyunLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "zh-Hant";
  const base = lower.split("-")[0];
  if (CAIYUN_CORE_LANGS.has(base) || CAIYUN_TO_ZH_ONLY.has(base)) return base;
  return null;
}

export function isCaiyunDirectionSupported(from, to) {
  if (!from || !to) return false;
  if (from === "auto") return CAIYUN_CORE_LANGS.has(to);
  if (from === to) return true;
  if (CAIYUN_ZH_TARGETS.has(from) && CAIYUN_CORE_LANGS.has(to)) return true;
  if (CAIYUN_CORE_LANGS.has(from) && CAIYUN_ZH_TARGETS.has(to)) return true;
  if (CAIYUN_TO_ZH_ONLY.has(from) && CAIYUN_ZH_TARGETS.has(to)) return true;
  return false;
}

export const caiyunService = {
  id: "caiyun",
  type: "sentence",
  group: 2,
  nameZh: "彩云小译",
  nameEn: "Caiyun",
  needsSecret: true,
  supportsBatch: true,
  secretPlaceholder: "token",
  secretHelpZh: "填写彩云小译开放平台 Token（无需手动加 token 前缀）",
  secretHelpEn: "Caiyun Interpreter API token",
  validateSecret(secret) {
    const token = String(secret ?? "").trim().replace(/^token\s+/i, "");
    if (!token) return { valid: false, reason: "请输入彩云小译 API Token" };
    return { valid: true };
  },
  async translate(req, env) {
    const rawSecret = getSecret(req, "caiyun");
    const check = this.validateSecret(rawSecret);
    if (!check.valid) throw new Error(`彩云小译密钥无效：${check.reason}`);
    const token = rawSecret.replace(/^token\s+/i, "").trim();

    const isBatch = Array.isArray(req.texts) && req.texts.length > 0;
    const text = String(req.text ?? "");
    if (!isBatch && !text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "caiyun", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`彩云小译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "caiyun", req.to, "to");
    if (envTo === null) throw new Error(`彩云小译不支持目标语言: ${req.to}`);

    const from = mapCaiyunLang(envFrom ?? req.from ?? "auto", "from");
    const to = mapCaiyunLang(envTo ?? req.to, "to");
    if (!from || !to || !isCaiyunDirectionSupported(from, to)) {
      throw new Error(
        `彩云小译不支持翻译方向 ${req.from || "auto"} → ${req.to}（仅支持中↔英/日/韩/繁，以及德/西/法/意/葡/俄/土/越→中）`,
      );
    }

    const transType = `${from}2${to}`;
    const detect = transType.startsWith("auto");
    const c = await resolveCrypto(env?.crypto);
    const requestId = typeof c.uuidV4 === "function" ? c.uuidV4() : `morz_${Date.now()}`;

    const sourceList = isBatch ? req.texts.map((x) => String(x ?? "")) : [text];

    const res = await sendJsonRequest(env?.http, "https://api.interpreter.caiyunai.com/v1/translator", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Authorization": `token ${token}`,
      },
      body: JSON.stringify({
        source: sourceList,
        trans_type: transType,
        request_id: requestId,
        detect,
      }),
      signal: req.signal,
    });

    const data = res.data;
    if (!res.ok) {
      throw new Error(`彩云小译 HTTP ${res.status}: ${data?.message || shortBodySnippet(res.body)}`);
    }
    if (!data || !Array.isArray(data.target) || data.target.length === 0) {
      throw new Error(`彩云小译错误: ${data?.message || "返回缺少 target 数组"}`);
    }

    const targets = data.target.map((item) => String(item ?? ""));
    return {
      text: isBatch ? targets.join("\n") : targets[0],
      texts: isBatch ? targets : undefined,
    };
  },
};

// ───────────────────────────── 9. 小牛翻译 (开放平台 v1 & v2) ─────────────────────────────

export const NIUTRANS_V1_ENDPOINT = "https://api.niutrans.com/NiuTransServer/translation";
export const NIUTRANS_V2_ENDPOINT = "https://api.niutrans.com/v2/text/translate";

export function mapNiuTransLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "cht";
  if (lower === "yue") return "yue";
  return lower.split("-")[0] || null;
}

export function signNiuTransV2(params, apikey, crypto) {
  if (typeof crypto?.md5 !== "function") {
    throw new Error("MD5 crypto implementation is required for NiuTrans v2");
  }
  const merged = { ...params, apikey };
  delete merged.authStr;

  const keys = Object.keys(merged)
    .filter((k) => merged[k] !== undefined && merged[k] !== null && String(merged[k]) !== "")
    .sort();

  const paramStr = keys.map((k) => `${k}=${merged[k]}`).join("&");
  const authStr = crypto.md5(paramStr);
  return { paramStr, authStr };
}

export const niutransproService = {
  id: "niutranspro",
  type: "sentence",
  group: 2,
  nameZh: "小牛翻译",
  nameEn: "NiuTrans",
  needsSecret: true,
  secretPlaceholder: "apikey 或 appId#apikey",
  secretHelpZh: "单段 apikey 自动走开放平台 v1；两段 appId#apikey 自动走开放平台 v2 (MD5 authStr 鉴权)",
  secretHelpEn: "Single apikey uses Open Platform v1; appId#apikey uses Open Platform v2 (MD5 authStr)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length === 1 && parts[0]) return { valid: true };
    if (parts.length === 2 && parts[0] && parts[1]) return { valid: true };
    return { valid: false, reason: "格式应为 apikey (v1) 或 appId#apikey (v2)" };
  },
  async translate(req, env) {
    const secret = getSecret(req, "niutranspro");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`小牛翻译密钥无效：${check.reason}`);
    const parts = splitSecret(secret);
    const isV2 = parts.length === 2;
    const appId = isV2 ? parts[0] : "";
    const apikey = isV2 ? parts[1] : parts[0];

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "niutranspro", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`小牛翻译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "niutranspro", req.to, "to");
    if (envTo === null) throw new Error(`小牛翻译不支持目标语言: ${req.to}`);

    const from = mapNiuTransLang(envFrom ?? req.from ?? "auto", "from");
    const to = mapNiuTransLang(envTo ?? req.to, "to");
    if (!to) throw new Error(`小牛翻译不支持目标语言: ${req.to}`);

    const customEndpoint = String(req.settings?.niutransEndpoint || req.settings?.niutransproEndpoint || "").trim();
    const isDefaultV1Url = customEndpoint.replace(/\/+$/, "") === NIUTRANS_V1_ENDPOINT;
    const endpoint =
      customEndpoint && !(isV2 && isDefaultV1Url)
        ? validateHttpUrl(customEndpoint, "小牛翻译端点")
        : isV2
          ? NIUTRANS_V2_ENDPOINT
          : NIUTRANS_V1_ENDPOINT;

    const dictNo = String(req.settings?.niutransDictNo || req.settings?.niutransproDictNo || "").trim();
    const memoryNo = String(req.settings?.niutransMemoryNo || req.settings?.niutransproMemoryNo || "").trim();

    if (isV2 && typeof env?.crypto?.md5 !== "function") {
      throw new Error("小牛翻译 v2 需要 env.crypto.md5 支持");
    }

    const chunks = splitIntoChunks(text, 4500, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      let bodyObj;
      if (isV2) {
        const params = {
          from,
          to,
          appId,
          timestamp: String(Date.now()),
          srcText: chunk,
        };
        if (dictNo) params.dictNo = dictNo;
        if (memoryNo) params.memoryNo = memoryNo;
        const { authStr } = signNiuTransV2(params, apikey, env.crypto);
        bodyObj = { ...params, authStr };
      } else {
        bodyObj = {
          from,
          to,
          apikey,
          src_text: chunk,
        };
        if (dictNo) bodyObj.dictNo = dictNo;
        if (memoryNo) bodyObj.memoryNo = memoryNo;
      }

      const res = await sendJsonRequest(env?.http, endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyObj),
        signal: req.signal,
      });

      const data = res.data;
      const errCode = data?.error_code ?? data?.errorCode;
      if (errCode !== undefined && errCode !== null && String(errCode) !== "0" && String(errCode) !== "200") {
        const errMsg = data?.error_msg ?? data?.errorMsg ?? data?.message ?? "";
        throw new Error(`小牛翻译错误 [${errCode}]: ${errMsg}`);
      }
      if (!res.ok) {
        throw new Error(`小牛翻译 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      const translated = data?.tgtText ?? data?.tgt_text ?? data?.data?.tgtText ?? data?.data?.tgt_text;
      if (typeof translated !== "string") {
        throw new Error("小牛翻译返回数据缺少译文字段 (Missing tgt_text/tgtText)");
      }
      translatedChunks.push(translated);
      const src = data?.from ?? data?.data?.from;
      if (!detectedFrom && typeof src === "string" && src) detectedFrom = src;
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 10. 火山引擎官方 API (HMAC-SHA256) ─────────────────────────────

export function mapHuoshanLang(code, role = "to") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "" : null;
  if (isZhHans(lower)) return "zh";
  if (isZhHant(lower)) return "zh-Hant";
  return lower.split("-")[0] || null;
}

function canonicalizeVolcQuery(query, enc) {
  if (!query) return "";
  const pairs = [];
  if (typeof query === "string") {
    for (const part of query.replace(/^\?/, "").split("&")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      const k = eq >= 0 ? decodeURIComponent(part.slice(0, eq)) : decodeURIComponent(part);
      const v = eq >= 0 ? decodeURIComponent(part.slice(eq + 1)) : "";
      pairs.push([enc(k), enc(v)]);
    }
  } else if (typeof query === "object") {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue;
      pairs.push([enc(k), enc(String(v))]);
    }
  }
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return pairs.map(([k, v]) => `${k}=${v}`).join("&");
}

export async function signVolcengine(
  {
    accessKeyId,
    accessKeySecret,
    method = "POST",
    host = "translate.volcengineapi.com",
    path = "/",
    query = "Action=TranslateText&Version=2020-06-01",
    body,
    region = "cn-north-1",
    service = "translate",
    contentType = "application/json",
    xDate,
  },
  crypto,
) {
  const c = await resolveCrypto(crypto);
  const enc = typeof c.rfc3986Encode === "function" ? c.rfc3986Encode : rfc3986;

  const dateFull = xDate || new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const shortDate = dateFull.slice(0, 8);
  const bodyStr = typeof body === "string" ? body : JSON.stringify(body ?? {});
  const xContentSha256 = await c.sha256Hex(bodyStr);
  const canonicalQuery = canonicalizeVolcQuery(query, enc);

  const canonicalHeaders =
    `content-type:${contentType.toLowerCase()}\n` +
    `host:${host.toLowerCase()}\n` +
    `x-content-sha256:${xContentSha256}\n` +
    `x-date:${dateFull}\n`;
  const signedHeaders = "content-type;host;x-content-sha256;x-date";

  const canonicalRequest = [
    method.toUpperCase(),
    path,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    xContentSha256,
  ].join("\n");

  const credentialScope = `${shortDate}/${region}/${service}/request`;
  const hashedCanonicalRequest = await c.sha256Hex(canonicalRequest);
  const stringToSign = ["HMAC-SHA256", dateFull, credentialScope, hashedCanonicalRequest].join("\n");

  // 火山引擎 SK 直接参与派生，不加 AWS4 前缀
  const kDate = await c.hmacSha256Raw(accessKeySecret, shortDate);
  const kRegion = await c.hmacSha256Raw(kDate, region);
  const kService = await c.hmacSha256Raw(kRegion, service);
  const kSigning = await c.hmacSha256Raw(kService, "request");
  const signature = await c.hmacSha256Hex(kSigning, stringToSign);

  const authorization = `HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers = {
    "Content-Type": contentType,
    Host: host,
    "X-Date": dateFull,
    "X-Content-Sha256": xContentSha256,
    Authorization: authorization,
  };

  return {
    authorization,
    signature,
    xDate: dateFull,
    shortDate,
    xContentSha256,
    credentialScope,
    canonicalRequest,
    stringToSign,
    headers,
    body: bodyStr,
  };
}

export const huoshanService = {
  id: "huoshan",
  type: "sentence",
  group: 2,
  nameZh: "火山翻译 (API)",
  nameEn: "Volcengine API",
  needsSecret: true,
  supportsBatch: true,
  secretPlaceholder: "accessKeyId#accessKeySecret",
  secretHelpZh: "格式：accessKeyId#accessKeySecret（火山引擎 IAM AccessKey）",
  secretHelpEn: "Format: accessKeyId#accessKeySecret (Volcengine IAM AccessKey)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return { valid: false, reason: "格式应为 accessKeyId#accessKeySecret" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "huoshan");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`火山引擎翻译密钥无效：${check.reason}`);
    const [accessKeyId, accessKeySecret] = splitSecret(secret);

    const isBatch = Array.isArray(req.texts) && req.texts.length > 0;
    const text = String(req.text ?? "");
    if (!isBatch && !text.trim()) return { text: "" };

    const envFrom = queryEnvMapLang(env, "huoshan", req.from || "auto", "from");
    if (envFrom === null) throw new Error(`火山引擎翻译不支持源语言: ${req.from}`);
    const envTo = queryEnvMapLang(env, "huoshan", req.to, "to");
    if (envTo === null) throw new Error(`火山引擎翻译不支持目标语言: ${req.to}`);

    const sourceLang = mapHuoshanLang(envFrom ?? req.from ?? "auto", "from");
    const targetLang = mapHuoshanLang(envTo ?? req.to, "to");
    if (!targetLang) throw new Error(`火山引擎翻译不支持目标语言: ${req.to}`);

    const c = await resolveCrypto(env?.crypto);
    const region = String(req.settings?.huoshanRegion ?? "cn-north-1").trim() || "cn-north-1";
    const endpoint = "https://translate.volcengineapi.com/?Action=TranslateText&Version=2020-06-01";

    const invokeList = async (textList) => {
      assertNotAborted(req.signal);
      const bodyObj = {
        TargetLanguage: targetLang,
        TextList: textList,
      };
      if (sourceLang) bodyObj.SourceLanguage = sourceLang;

      const signed = await signVolcengine(
        {
          accessKeyId,
          accessKeySecret,
          method: "POST",
          host: "translate.volcengineapi.com",
          path: "/",
          query: "Action=TranslateText&Version=2020-06-01",
          body: bodyObj,
          region,
          service: "translate",
        },
        c,
      );

      const res = await sendJsonRequest(env?.http, endpoint, {
        method: "POST",
        headers: signed.headers,
        body: signed.body,
        signal: req.signal,
      });

      const data = res.data;
      const metaErr = data?.ResponseMetadata?.Error;
      if (metaErr) {
        throw new Error(`火山引擎翻译错误 [${metaErr.Code || metaErr.CodeN || res.status}]: ${metaErr.Message || ""}`);
      }
      if (!res.ok) {
        throw new Error(`火山引擎翻译 HTTP ${res.status}: ${shortBodySnippet(res.body)}`);
      }
      if (!Array.isArray(data?.TranslationList) || data.TranslationList.length === 0) {
        throw new Error("火山引擎翻译返回数据缺少 TranslationList");
      }
      return data.TranslationList;
    };

    if (isBatch) {
      const items = req.texts.map((x) => String(x ?? ""));
      const results = [];
      let detectedFrom;
      let batch = [];
      let batchLen = 0;

      const flush = async () => {
        if (!batch.length) return;
        const list = await invokeList(batch);
        for (const entry of list) {
          results.push(String(entry?.Translation ?? ""));
          if (!detectedFrom && entry?.DetectedSourceLanguage) {
            detectedFrom = entry.DetectedSourceLanguage;
          }
        }
        batch = [];
        batchLen = 0;
      };

      for (const item of items) {
        if (batch.length >= 16 || (batch.length > 0 && batchLen + item.length > 4500)) {
          await flush();
        }
        batch.push(item);
        batchLen += item.length;
      }
      await flush();
      return { text: results.join("\n"), texts: results, detectedFrom };
    }

    const chunks = splitIntoChunks(text, 4500, env);
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      const list = await invokeList([chunk]);
      translatedChunks.push(String(list[0]?.Translation ?? ""));
      if (!detectedFrom && list[0]?.DetectedSourceLanguage) {
        detectedFrom = list[0].DetectedSourceLanguage;
      }
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 11. 讯飞机器翻译 (自研 its / 讯飞小牛 ots) ─────────────────────────────

export function mapXftransLang(code, role = "to", engine = "xftrans") {
  const s = String(code ?? "").trim();
  if (!s) return role === "from" ? "auto" : null;
  const lower = s.toLowerCase();
  if (lower === "auto") return role === "from" ? "auto" : null;
  if (isZhHans(lower)) return "cn";
  if (isZhHant(lower)) {
    return engine === "niutrans" ? "cht" : null;
  }
  if (lower === "yue") return "yue";
  return lower.split("-")[0] || null;
}

export async function signXftrans({ apiKey, apiSecret, host, uri, body, date }, crypto) {
  const c = await resolveCrypto(crypto);
  const dateHeader = date || new Date().toUTCString();
  const bodyStr = typeof body === "string" ? body : JSON.stringify(body ?? {});
  const digest = `SHA-256=${await c.sha256Base64(bodyStr)}`;
  const signatureOrigin = `host: ${host}\ndate: ${dateHeader}\nPOST ${uri} HTTP/1.1\ndigest: ${digest}`;
  const signature = await c.hmacSha256Base64(apiSecret, signatureOrigin);
  const authorization = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line digest", signature="${signature}"`;

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json,version=1.0",
    Host: host,
    Date: dateHeader,
    Digest: digest,
    Authorization: authorization,
  };

  return { date: dateHeader, digest, signatureOrigin, signature, authorization, headers, body: bodyStr };
}

export const xftransService = {
  id: "xftrans",
  type: "sentence",
  group: 2,
  nameZh: "讯飞翻译",
  nameEn: "iFlytek",
  needsSecret: true,
  secretPlaceholder: "AppID#ApiSecret#ApiKey",
  secretHelpZh: "格式：AppID#ApiSecret#ApiKey（支持在设置中切换自研引擎 xftrans 或讯飞小牛 niutrans）",
  secretHelpEn: "Format: AppID#ApiSecret#ApiKey (engines: xftrans or niutrans)",
  validateSecret(secret) {
    const parts = splitSecret(secret);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      return { valid: false, reason: "格式应为 AppID#ApiSecret#ApiKey（3 段）" };
    }
    return { valid: true };
  },
  async translate(req, env) {
    const secret = getSecret(req, "xftrans");
    const check = this.validateSecret(secret);
    if (!check.valid) throw new Error(`讯飞翻译密钥无效：${check.reason}`);
    const [appId, apiSecret, apiKey] = splitSecret(secret);

    const text = String(req.text ?? "");
    if (!text.trim()) return { text: "" };

    const engine = String(req.settings?.xftransEngine ?? "xftrans").trim() === "niutrans" ? "niutrans" : "xftrans";
    const host = engine === "niutrans" ? "ntrans.xfyun.cn" : "itrans.xfyun.cn";
    const uri = engine === "niutrans" ? "/v2/ots" : "/v2/its";
    const endpoint = `https://${host}${uri}`;

    const envFrom = queryEnvMapLang(env, "xftrans", req.from || "auto", "from");
    const envTo = queryEnvMapLang(env, "xftrans", req.to, "to");
    // 注意：讯飞小牛支持繁体 cht，而自研引擎不支持繁体；若 env.languages 未区分双引擎，按当前引擎做精确映射
    const from = mapXftransLang(envFrom ?? req.from ?? "auto", "from", engine);
    const to = mapXftransLang(envTo ?? req.to, "to", engine);

    if (!from) {
      if (isZhHant(String(req.from ?? "").toLowerCase()) && engine === "xftrans") {
        throw new Error("讯飞自研引擎不支持繁体中文，请在设置中将讯飞引擎切换为「讯飞小牛 (niutrans)」");
      }
      throw new Error(`讯飞翻译不支持源语言: ${req.from}`);
    }
    if (!to) {
      if (isZhHant(String(req.to ?? "").toLowerCase()) && engine === "xftrans") {
        throw new Error("讯飞自研引擎不支持繁体中文，请在设置中将讯飞引擎切换为「讯飞小牛 (niutrans)」");
      }
      throw new Error(`讯飞翻译不支持目标语言: ${req.to}`);
    }

    const c = await resolveCrypto(env?.crypto);
    const toBase64 = typeof c.utf8ToBase64 === "function" ? c.utf8ToBase64 : (s) => bytesToBase64Local(toUint8Array(s));

    // 讯飞限制 Base64 后 ≤ 4096 字节（原始 UTF-8 约 3072 字节），按 2800 字节安全切块
    const chunks = splitIntoChunks(text, 2800, env, { byBytes: true });
    const translatedChunks = [];
    let detectedFrom;

    for (const chunk of chunks) {
      assertNotAborted(req.signal);
      const bodyObj = {
        common: { app_id: appId },
        business: { from, to },
        data: { text: toBase64(chunk) },
      };

      const signed = await signXftrans({ apiKey, apiSecret, host, uri, body: bodyObj }, c);

      const res = await sendJsonRequest(env?.http, endpoint, {
        method: "POST",
        headers: signed.headers,
        body: signed.body,
        signal: req.signal,
      });

      const data = res.data;
      if (data && data.code !== undefined && Number(data.code) !== 0) {
        throw new Error(`讯飞翻译错误 [${data.code}]: ${data.message || ""}`);
      }
      if (!res.ok) {
        throw new Error(`讯飞翻译 HTTP ${res.status}: ${data?.message || shortBodySnippet(res.body)}`);
      }
      const dst = data?.data?.result?.trans_result?.dst;
      if (typeof dst !== "string") {
        throw new Error("讯飞翻译返回数据缺少 data.result.trans_result.dst");
      }
      translatedChunks.push(dst);
      const detected = data?.data?.result?.from;
      if (!detectedFrom && typeof detected === "string" && detected) {
        detectedFrom = detected;
      }
    }

    return { text: joinChunkOutputs(chunks, translatedChunks), detectedFrom };
  },
};

// ───────────────────────────── 汇总导出 ─────────────────────────────

export const CN_CLOUD_SERVICES = [
  youdaozhiyunService,
  youdaozhiyunllmService,
  baiduService,
  baidufieldService,
  tencentService,
  aliyunService,
  qwenmtService,
  caiyunService,
  niutransproService,
  huoshanService,
  xftransService,
];
