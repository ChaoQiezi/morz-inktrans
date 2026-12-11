// 统一网络客户端：
// - 白名单命中 manifest.network 时走 Morz 宿主 ctx.http.request（桌面端经 Rust 代理绕过 CORS）
// - 自定义未白名单域名自动降级原生 fetch（带清晰 CORS / 白名单排错提示）
// - streamFetch 走原生 fetch + ReadableStream 读取 SSE/NDJSON，受阻抛出 HttpError(code="STREAM_FALLBACK")
// - fetchAudioBytes 经 request(responseType="bytes") 拉取音频字节（兼容 fetch 降级）
// 纯标准 Web / ES2022 ESM，无 Node 内置模块，无动态代码执行。

export class HttpError extends Error {
  constructor(message, { status = 0, code = "HTTP_ERROR", body = "", cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/**
 * 与 Morz 宿主 Uq 完全等价的 URL 通配模式匹配（split("*") 逐段匹配，首尾锚定）。
 */
export function matchNetworkPattern(pattern, url) {
  if (typeof pattern !== "string" || typeof url !== "string") return false;
  if (!pattern || !url) return false;

  const parts = pattern.split("*");
  if (parts.length === 1) {
    return url === pattern;
  }

  const first = parts[0];
  if (first && !url.startsWith(first)) return false;

  let pos = first.length;
  for (let i = 1; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (!seg) continue;
    const idx = url.indexOf(seg, pos);
    if (idx === -1) return false;
    pos = idx + seg.length;
  }

  const last = parts[parts.length - 1];
  if (last) {
    if (url.length - last.length < pos) return false;
    return url.endsWith(last);
  }
  return true;
}

const PERMISSION_DENIED_RE =
  /拒绝|取消|未授权|不允许访问|不在.*白名单|denied|rejected|not allowed|not in manifest|blocked by manifest|permission\s*denied|user\s*cancel/i;

/**
 * 判断错误是否由宿主网络授权拒绝/取消或 manifest.network 拦截导致。
 * 识别 err.code === "NET_DENIED" 及中英文拒绝/取消关键词；
 * 排除 AbortController 主动中止与远端 HTTP 4xx/5xx 响应。
 */
export function isPermissionDeniedError(err) {
  if (!err) return false;
  if (typeof err === "object") {
    if (err.code === "NET_DENIED" || err.code === "PERMISSION_DENIED") return true;
    if (err.name === "AbortError" || err.code === "ABORT_ERR") return false;
    if (typeof err.status === "number" && err.status >= 400) return false;
  }
  const msg = typeof err === "string" ? err : String(err.message ?? err.reason ?? "");
  if (!msg) return false;
  return PERMISSION_DENIED_RE.test(msg);
}

function makeAbortError(msg = "Request aborted") {
  const err = new Error(msg);
  err.name = "AbortError";
  err.code = "ABORT_ERR";
  return err;
}

function isAbortLike(err, signal) {
  return Boolean(signal?.aborted || err?.name === "AbortError" || err?.code === "ABORT_ERR");
}

function validateHttpUrl(raw) {
  const s = String(raw ?? "").trim();
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    throw new HttpError(`Invalid URL: ${s}`, { status: 0, code: "INVALID_URL" });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpError(`Unsupported URL protocol: ${parsed.protocol}`, {
      status: 0,
      code: "INVALID_URL",
    });
  }
  return parsed;
}

function normalizeHeaders(headers) {
  const out = {};
  if (!headers) return out;
  if (typeof headers.forEach === "function") {
    headers.forEach((value, key) => {
      out[String(key).toLowerCase()] = String(value);
    });
    return out;
  }
  if (typeof headers === "object") {
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && v !== null) {
        out[String(k).toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
      }
    }
  }
  return out;
}

function toUint8Array(value) {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return new Uint8Array(value);
  return null;
}

function detectAudioMime(headers, bytes, url) {
  const ct = String(headers?.["content-type"] || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (ct.startsWith("audio/") || ct === "application/ogg") {
    return ct;
  }

  // 通过文件魔数识别常见音频格式
  if (bytes && bytes.length >= 4) {
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
      return "audio/ogg";
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x41 &&
      bytes[10] === 0x56 &&
      bytes[11] === 0x45
    ) {
      return "audio/wav";
    }
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
      return "audio/flac";
    }
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      return "audio/mpeg";
    }
  }

  // 通过路径后缀推断
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (pathname.endsWith(".ogg") || pathname.endsWith(".oga")) return "audio/ogg";
    if (pathname.endsWith(".wav")) return "audio/wav";
    if (pathname.endsWith(".m4a") || pathname.endsWith(".mp4")) return "audio/mp4";
    if (pathname.endsWith(".webm")) return "audio/webm";
    if (pathname.endsWith(".aac")) return "audio/aac";
    if (pathname.endsWith(".flac")) return "audio/flac";
  } catch {
    // 忽略 URL 解析失败
  }

  return "audio/mpeg";
}

function looksLikeHtmlBytes(bytes) {
  if (!bytes || bytes.length < 5) return false;
  let s = "";
  const limit = Math.min(bytes.length, 64);
  for (let i = 0; i < limit; i++) {
    s += String.fromCharCode(bytes[i]);
  }
  return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(s);
}

function isZhHost(ctx) {
  try {
    const l = ctx?.i18n?.language?.();
    if (typeof l === "string" && l.trim()) return l.toLowerCase().startsWith("zh");
  } catch {
    // 忽略
  }
  return true;
}

function buildCorsFallbackMessage(host, detail, ctx) {
  const suffix = detail ? ` (${detail})` : "";
  if (isZhHost(ctx)) {
    return `请求自定义域名 ${host} 失败，可能被浏览器 CORS 拦截或服务不可达。请为服务端开启 CORS 响应头，或将该域名添加到插件 manifest.json 的 network 白名单后重载插件。${suffix}`;
  }
  return `Failed to reach custom host ${host} (blocked by CORS or unreachable). Enable CORS on the server or add the host to manifest.json "network" whitelist and reload.${suffix}`;
}

function linkAbortAndTimeout(signal, timeoutMs) {
  const hasTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0;
  if (!signal && !hasTimeout) {
    return { signal: undefined, isTimedOut: () => false, cleanup: () => {} };
  }
  if (signal && !hasTimeout) {
    return { signal, isTimedOut: () => false, cleanup: () => {} };
  }

  const ac = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    try {
      ac.abort();
    } catch {
      // 忽略
    }
  };
  if (signal) {
    if (signal.aborted) {
      onParentAbort();
    } else {
      signal.addEventListener("abort", onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    try {
      ac.abort();
    } catch {
      // 忽略
    }
  }, timeoutMs);

  const cleanup = () => {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onParentAbort);
    }
  };

  return {
    signal: ac.signal,
    isTimedOut: () => timedOut,
    cleanup,
  };
}

function raceWithAbort(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(makeAbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(makeAbortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

/**
 * 创建统一 HTTP 客户端。
 */
export function createHttpClient(ctx, opts = {}) {
  const patterns =
    opts && Object.prototype.hasOwnProperty.call(opts, "manifestNetwork")
      ? Array.isArray(opts.manifestNetwork)
        ? opts.manifestNetwork
        : []
      : Array.isArray(ctx?.manifest?.network)
        ? ctx.manifest.network
        : [];

  const canUseHostHttp = (url) => {
    if (typeof ctx?.http?.request !== "function") return false;
    if (patterns.length === 0) return false;
    const u = String(url ?? "").trim();
    if (!u) return false;
    return patterns.some((pat) => matchNetworkPattern(pat, u));
  };

  const request = async (url, reqOpts = {}) => {
    const parsed = validateHttpUrl(url);
    const targetUrl = parsed.toString();
    const method = String(reqOpts.method || "GET").toUpperCase();
    const responseType = reqOpts.responseType === "bytes" ? "bytes" : "text";
    const signal = reqOpts.signal;
    const timeoutMs = reqOpts.timeoutMs ?? reqOpts.timeout;

    if (signal?.aborted) {
      throw makeAbortError();
    }

    const hasBody =
      reqOpts.body !== undefined &&
      reqOpts.body !== null &&
      method !== "GET" &&
      method !== "HEAD";

    // 1. 命中 manifest.network 白名单 -> 走 Morz 宿主 ctx.http.request
    if (canUseHostHttp(targetUrl)) {
      const hostInit = { method };
      if (reqOpts.headers && Object.keys(reqOpts.headers).length > 0) {
        hostInit.headers = { ...reqOpts.headers };
      }
      if (hasBody) {
        hostInit.body = reqOpts.body;
      }
      if (responseType === "bytes") {
        hostInit.responseType = "bytes";
      }
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        hostInit.timeoutMs = timeoutMs;
      }

      let res;
      try {
        res = await raceWithAbort(Promise.resolve(ctx.http.request(targetUrl, hostInit)), signal);
      } catch (err) {
        if (isAbortLike(err, signal)) {
          throw makeAbortError();
        }
        if (isPermissionDeniedError(err)) {
          throw new HttpError(err?.message || "Network permission denied", {
            status: 0,
            code: "NET_DENIED",
            body: typeof err?.body === "string" ? err.body : "",
            cause: err,
          });
        }
        if (err instanceof HttpError) throw err;
        throw new HttpError(err?.message || String(err), {
          status: typeof err?.status === "number" ? err.status : 0,
          code: err?.code || "NETWORK_ERROR",
          body: typeof err?.body === "string" ? err.body : "",
          cause: err,
        });
      }

      const status = typeof res?.status === "number" ? res.status : 200;
      const ok = status >= 200 && status < 300;
      const headers = normalizeHeaders(res?.headers);

      if (responseType === "bytes") {
        let bytes = toUint8Array(res?.bytes) || toUint8Array(res?.body);
        if (!bytes && typeof res?.body === "string" && res.body && typeof TextEncoder !== "undefined") {
          bytes = new TextEncoder().encode(res.body);
        }
        return {
          status,
          ok,
          body: typeof res?.body === "string" ? res.body : "",
          bytes: bytes || new Uint8Array(0),
          headers,
          via: "host",
        };
      }

      const body =
        typeof res?.body === "string"
          ? res.body
          : res?.body == null
            ? ""
            : String(res.body);

      return { status, ok, body, headers, via: "host" };
    }

    // 2. 未匹配白名单的自定义域名 -> 原生 fetch 降级
    if (typeof globalThis.fetch !== "function") {
      throw new HttpError(
        buildCorsFallbackMessage(parsed.host, "fetch is unavailable in this runtime", ctx),
        { status: 0, code: "NET_UNAVAILABLE" }
      );
    }

    const linked = linkAbortAndTimeout(signal, timeoutMs);
    const fetchInit = { method };
    if (reqOpts.headers && Object.keys(reqOpts.headers).length > 0) {
      fetchInit.headers = { ...reqOpts.headers };
    }
    if (hasBody) {
      fetchInit.body = reqOpts.body;
    }
    if (linked.signal) {
      fetchInit.signal = linked.signal;
    }

    let resp;
    try {
      resp = await globalThis.fetch(targetUrl, fetchInit);
    } catch (err) {
      linked.cleanup();
      if (signal?.aborted) {
        throw makeAbortError();
      }
      if (linked.isTimedOut()) {
        throw new HttpError(`Request timed out (${timeoutMs}ms): ${parsed.host}`, {
          status: 0,
          code: "TIMEOUT",
          cause: err,
        });
      }
      if (isPermissionDeniedError(err)) {
        throw new HttpError(err?.message || "Network permission denied", {
          status: 0,
          code: "NET_DENIED",
          cause: err,
        });
      }
      throw new HttpError(buildCorsFallbackMessage(parsed.host, err?.message || String(err), ctx), {
        status: 0,
        code: "CORS_OR_NETWORK",
        cause: err,
      });
    }

    try {
      const status = typeof resp.status === "number" ? resp.status : 0;
      const ok = Boolean(resp.ok);
      const headers = normalizeHeaders(resp.headers);

      if (responseType === "bytes") {
        const buf = await resp.arrayBuffer();
        return {
          status,
          ok,
          body: "",
          bytes: new Uint8Array(buf),
          headers,
          via: "fetch",
        };
      }

      const body = await resp.text();
      return { status, ok, body, headers, via: "fetch" };
    } catch (err) {
      if (signal?.aborted) throw makeAbortError();
      if (linked.isTimedOut()) {
        throw new HttpError(`Request timed out (${timeoutMs}ms): ${parsed.host}`, {
          status: 0,
          code: "TIMEOUT",
          cause: err,
        });
      }
      throw new HttpError(err?.message || String(err), {
        status: resp?.status || 0,
        code: "NETWORK_ERROR",
        cause: err,
      });
    } finally {
      linked.cleanup();
    }
  };

  const requestJson = async (url, reqOpts = {}) => {
    const res = await request(url, { ...reqOpts, responseType: "text" });
    const clean = String(res.body ?? "").replace(/^\uFEFF/, "").trim();

    if (!clean) {
      return {
        status: res.status,
        ok: res.ok,
        data: null,
        body: res.body,
        headers: res.headers,
        via: res.via,
      };
    }

    try {
      const data = JSON.parse(clean);
      return {
        status: res.status,
        ok: res.ok,
        data,
        body: res.body,
        headers: res.headers,
        via: res.via,
      };
    } catch (err) {
      // 非 2xx 时保留原始响应以便调用方拼出 HTTP status 错误；2xx 非 JSON 则直接抛结构化错误
      if (!res.ok) {
        return {
          status: res.status,
          ok: false,
          data: null,
          body: res.body,
          headers: res.headers,
          via: res.via,
        };
      }
      throw new HttpError(
        `Invalid JSON response (HTTP ${res.status}): ${clean.slice(0, 160)}`,
        {
          status: res.status,
          code: "INVALID_JSON",
          body: res.body,
          cause: err,
        }
      );
    }
  };

  /**
   * 原生 fetch + ReadableStream 读取 SSE / NDJSON 流式响应。
   * 当环境不支持或遭遇 CORS/网络阻断时抛出 HttpError(code="STREAM_FALLBACK")，
   * 供调用方无缝回退到 ctx.http 非流式请求。
   */
  const streamFetch = async (url, reqOpts = {}, onChunk) => {
    const parsed = validateHttpUrl(url);
    const targetUrl = parsed.toString();
    const signal = reqOpts.signal;

    if (signal?.aborted) {
      throw makeAbortError();
    }

    if (typeof globalThis.fetch !== "function" || typeof TextDecoder === "undefined") {
      throw new HttpError("Streaming fetch is not supported in this environment", {
        status: 0,
        code: "STREAM_FALLBACK",
      });
    }

    const method = String(reqOpts.method || "POST").toUpperCase();
    const hasBody =
      reqOpts.body !== undefined &&
      reqOpts.body !== null &&
      method !== "GET" &&
      method !== "HEAD";
    const timeoutMs = reqOpts.timeoutMs ?? reqOpts.timeout;
    const linked = linkAbortAndTimeout(signal, timeoutMs);

    const fetchInit = { method };
    if (reqOpts.headers && Object.keys(reqOpts.headers).length > 0) {
      fetchInit.headers = { ...reqOpts.headers };
    }
    if (hasBody) {
      fetchInit.body = reqOpts.body;
    }
    if (linked.signal) {
      fetchInit.signal = linked.signal;
    }

    let resp;
    try {
      resp = await globalThis.fetch(targetUrl, fetchInit);
    } catch (err) {
      linked.cleanup();
      if (signal?.aborted) {
        throw makeAbortError();
      }
      // CORS / 网络受阻 -> 通知上层回退 ctx.http 非流式通道
      throw new HttpError(
        `Stream fetch failed (${parsed.host}): ${err?.message || String(err)}`,
        {
          status: 0,
          code: "STREAM_FALLBACK",
          cause: err,
        }
      );
    }

    if (resp.status === 0 || resp.type === "opaque") {
      linked.cleanup();
      throw new HttpError(`Opaque/CORS stream response from ${parsed.host}`, {
        status: 0,
        code: "STREAM_FALLBACK",
      });
    }

    if (!resp.ok) {
      let errBody = "";
      try {
        errBody = await resp.text();
      } catch {
        errBody = "";
      }
      linked.cleanup();
      const snippet = errBody.replace(/\s+/g, " ").trim().slice(0, 240);
      throw new HttpError(
        snippet ? `HTTP ${resp.status}: ${snippet}` : `HTTP ${resp.status}`,
        {
          status: resp.status,
          code: "HTTP_ERROR",
          body: errBody,
        }
      );
    }

    if (!resp.body || typeof resp.body.getReader !== "function") {
      linked.cleanup();
      throw new HttpError("ReadableStream reader unavailable", {
        status: resp.status,
        code: "STREAM_FALLBACK",
      });
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let fullText = "";

    try {
      while (true) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw makeAbortError();
        }
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const piece = decoder.decode(value, { stream: true });
          if (piece) {
            fullText += piece;
            if (typeof onChunk === "function") {
              onChunk(piece);
            }
          }
        }
      }
      const tail = decoder.decode();
      if (tail) {
        fullText += tail;
        if (typeof onChunk === "function") {
          onChunk(tail);
        }
      }
      return fullText;
    } catch (err) {
      if (isAbortLike(err, signal)) {
        throw makeAbortError();
      }
      if (!fullText) {
        throw new HttpError(`Stream read failed: ${err?.message || String(err)}`, {
          status: resp.status || 0,
          code: "STREAM_FALLBACK",
          cause: err,
        });
      }
      throw new HttpError(`Stream interrupted: ${err?.message || String(err)}`, {
        status: resp.status || 0,
        code: "STREAM_ERROR",
        body: fullText,
        cause: err,
      });
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // 忽略释放锁异常
      }
      linked.cleanup();
    }
  };

  /**
   * 拉取远程音频字节（经 request(responseType="bytes")，自动走宿主代理或 fetch 降级），
   * 供运行时转成 Blob URL 规避 CSP media-src 对 http: 的限制与 CORS 问题。
   */
  const fetchAudioBytes = async (url, reqOpts = {}) => {
    const headers = reqOpts.headers ? { ...reqOpts.headers } : {};
    const hasUa = Object.keys(headers).some((k) => k.toLowerCase() === "user-agent");
    if (!hasUa) {
      headers["User-Agent"] =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
    }
    const res = await request(url, {
      ...reqOpts,
      headers,
      method: "GET",
      responseType: "bytes",
    });

    if (!res.ok) {
      throw new HttpError(`Audio request failed (HTTP ${res.status})`, {
        status: res.status,
        code: "HTTP_ERROR",
        body: res.body,
      });
    }

    const bytes = res.bytes;
    if (!bytes || bytes.byteLength === 0) {
      throw new HttpError("Empty audio response", {
        status: res.status,
        code: "EMPTY_AUDIO",
      });
    }

    const ct = String(res.headers?.["content-type"] || "").toLowerCase();
    if (ct.includes("text/html") && looksLikeHtmlBytes(bytes)) {
      throw new HttpError("Audio endpoint returned HTML instead of audio", {
        status: res.status,
        code: "INVALID_AUDIO",
      });
    }

    const mime = detectAudioMime(res.headers, bytes, url);
    return { bytes, mime };
  };

  return {
    canUseHostHttp,
    request,
    requestJson,
    streamFetch,
    fetchAudioBytes,
  };
}
