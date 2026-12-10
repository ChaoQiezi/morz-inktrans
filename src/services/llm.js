// 7 个 LLM 翻译引擎（ChatGPT / AzureGPT / Claude / Gemini / CustomGPT 1-3）
// 覆盖 4+1 协议：OpenAI Chat Completions、OpenAI Responses API、Anthropic Messages、Ollama 原生、Gemini 原生
// 支持多方言 thinkingLevel、Claude 4.7+/Mythos 温度省略、文档上下文注入、可选流式 + STREAM_FALLBACK 透明降级
// 纯标准 Web / ES2022 语法，无 Node 内置模块，无 eval / new Function。

import * as coreLanguages from "../core/languages.js";
import * as coreText from "../core/text.js";

export const LLM_PROMPT_PRESETS = {
  academic:
    "As an academic expert with specialized knowledge in various fields, please provide a proficient and precise translation from ${langFrom} to ${langTo} of the academic text enclosed in 🔤. Preserve technical terminology, mathematical notation, Markdown formatting, and scholarly tone accurately. The text is as follows: 🔤 ${sourceText} 🔤 Please provide only the translated result without any additional explanation and remove 🔤.",
  general:
    "Translate the following text from ${langFrom} to ${langTo} in a natural, fluent, and idiomatic style while preserving the original meaning and formatting. The text is as follows: 🔤 ${sourceText} 🔤 Output only the translated result without any additional explanation and remove 🔤.",
  literal:
    "Provide a faithful, close, literal translation from ${langFrom} to ${langTo} of the text below, preserving sentence structure, technical terms, and formatting as closely as possible. The text is as follows: 🔤 ${sourceText} 🔤 Output only the translated result without any additional explanation and remove 🔤.",
  polish:
    "Translate and polish the following text from ${langFrom} to ${langTo} into publication-ready, idiomatic academic prose with improved clarity, conciseness, and flow while keeping the exact meaning intact. The text is as follows: 🔤 ${sourceText} 🔤 Output only the polished translation without any additional explanation and remove 🔤.",
};

export const DEFAULT_LLM_PROMPT = LLM_PROMPT_PRESETS.academic;

const PROTECTED_BODY_KEYS = new Set([
  "model",
  "messages",
  "input",
  "system",
  "temperature",
  "stream",
  "reasoning",
  "reasoning_effort",
  "thinking",
  "enable_thinking",
  "thinking_budget",
]);

const PROTECTED_HEADER_KEYS = new Set([
  "content-type",
  "authorization",
  "api-key",
  "x-api-key",
  "anthropic-version",
  "x-goog-api-key",
]);

// ───────────────────────────── 工具函数 ─────────────────────────────────────

function stripThinkFallback(str) {
  return String(str ?? "").replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
}

function stripThink(str, textHelper) {
  if (typeof textHelper?.stripThinkingTags === "function") {
    return textHelper.stripThinkingTags(str);
  }
  return stripThinkFallback(str);
}

function parseJsonObjectMaybe(val) {
  if (!val) return {};
  if (typeof val === "object" && !Array.isArray(val)) return val;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      return {};
    }
  }
  return {};
}

function makeHttpError(status, body) {
  const detail = String(body || "").slice(0, 300).replace(/\s+/g, " ").trim();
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

function capitalize(str) {
  return str ? str[0].toUpperCase() + str.slice(1) : "";
}

function pickLlmSetting(settings, serviceId, field, fallback, globalKeys = []) {
  if (!settings || typeof settings !== "object") return fallback;
  const cap = capitalize(field);
  const altCap = field === "endpoint" ? "EndPoint" : cap;
  const camelServiceMap = {
    chatgpt: "chatGPT",
    azuregpt: "azureGPT",
    customgpt1: "customGPT1",
    customgpt2: "customGPT2",
    customgpt3: "customGPT3",
    claude: "claude",
    gemini: "gemini",
  };
  const camelId = camelServiceMap[serviceId] || serviceId;

  const candidates = [
    settings[`${serviceId}_${field}`],
    settings[`${serviceId}${cap}`],
    settings[`${serviceId}${altCap}`],
    settings[`${camelId}_${field}`],
    settings[`${camelId}${cap}`],
    settings[`${camelId}${altCap}`],
    settings[`${serviceId}.${field}`],
    settings[`${camelId}.${field}`],
    settings[`${camelId}.${field === "endpoint" ? "endPoint" : field}`],
    settings[serviceId]?.[field],
    settings[serviceId]?.[field === "endpoint" ? "endPoint" : field],
    settings[camelId]?.[field],
    settings[camelId]?.[field === "endpoint" ? "endPoint" : field],
  ];

  // chatgpt 兼容 v1.0 openai* 字段
  if (serviceId === "chatgpt") {
    candidates.push(settings[`openai${cap}`]);
  }

  for (const k of globalKeys) {
    candidates.push(settings[k]);
  }

  for (const v of candidates) {
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return fallback;
}

function pickLlmBool(settings, serviceId, field, fallback, globalKeys = []) {
  if (!settings || typeof settings !== "object") return fallback;
  const cap = capitalize(field);
  const candidates = [
    settings[`${serviceId}_${field}`],
    settings[`${serviceId}${cap}`],
    settings[`${serviceId}.${field}`],
    settings[serviceId]?.[field],
    ...globalKeys.map((k) => settings[k]),
  ];
  for (const v of candidates) {
    if (typeof v === "boolean") return v;
  }
  return fallback;
}

function resolveLangDisplayName(code, role, languages) {
  const raw = String(code || "").trim();
  if (!raw || raw.toLowerCase() === "auto") {
    return role === "from" ? "the source language" : "English";
  }
  const helper = languages || coreLanguages;
  const norm = typeof helper?.normalizeLangCode === "function" ? helper.normalizeLangCode(raw) : raw;
  // 若传入的是已知语言码，转换为自然语言英文全称；若本身已是自然语言名则原样保留
  const langsArr = Array.isArray(helper?.LANGS) ? helper.LANGS : [];
  const isKnownCode =
    langsArr.some((l) => l && (l.code === norm || l.code === raw || l.code?.toLowerCase() === raw.toLowerCase())) ||
    /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(raw);
  if (isKnownCode && typeof helper?.getLangEnglishName === "function") {
    const name = helper.getLangEnglishName(norm);
    if (name && name !== norm) return name;
  }
  const fallbackNames = {
    "zh-Hans": "Simplified Chinese",
    "zh-Hant": "Traditional Chinese",
    "zh-CN": "Simplified Chinese",
    "zh-TW": "Traditional Chinese",
    zh: "Chinese",
    en: "English",
    "en-US": "English",
    "en-GB": "British English",
    ja: "Japanese",
    ko: "Korean",
    fr: "French",
    de: "German",
    es: "Spanish",
    ru: "Russian",
    pt: "Portuguese",
    it: "Italian",
    ar: "Arabic",
  };
  return fallbackNames[norm] || fallbackNames[raw] || raw;
}

// ───────────────────── 1. normalizeLlmEndpoint ──────────────────────────────

/**
 * 规范化 LLM 端点：允许用户只填厂商 Base URL，自动补全资源路径；
 * 对已含完整路径（/chat/completions、/responses、/messages、/api/chat、含 ? 查询串或 Gemini :generateContent）保持原样。
 */
export function normalizeLlmEndpoint(endpoint, apiFormat = "openai") {
  const raw = String(endpoint || "").trim();
  if (!raw) return "";

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid LLM endpoint URL: ${raw}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`LLM endpoint must use http or https protocol: ${raw}`);
  }

  // 带查询参数（如 Azure ?api-version=...）直接保留
  if (parsed.search) return raw;

  const trimmed = raw.replace(/\/+$/, "");
  const pathLower = parsed.pathname.replace(/\/+$/, "").toLowerCase();

  // 已是完整资源路径
  if (
    pathLower.endsWith("/chat/completions") ||
    pathLower.endsWith("/responses") ||
    pathLower.endsWith("/messages") ||
    pathLower.endsWith("/api/chat") ||
    pathLower.endsWith("/api/generate") ||
    pathLower.includes(":generatecontent") ||
    pathLower.includes(":streamgeneratecontent")
  ) {
    return trimmed;
  }

  const format = String(apiFormat || "openai").toLowerCase();

  if (format === "anthropic") {
    if (pathLower.endsWith("/v1")) {
      return `${trimmed}/messages`;
    }
    if (pathLower.endsWith("/anthropic")) {
      return `${trimmed}/v1/messages`;
    }
    return `${trimmed}/v1/messages`;
  }

  if (format === "gemini") {
    return trimmed;
  }

  // OpenAI 兼容协议自动补全
  if (
    pathLower.endsWith("/v1") ||
    pathLower.endsWith("/v2") ||
    pathLower.endsWith("/v3") ||
    pathLower.endsWith("/v4") ||
    pathLower.endsWith("/openai") ||
    pathLower.endsWith("/v1beta/openai") ||
    pathLower.endsWith("/compatible-mode/v1")
  ) {
    return `${trimmed}/chat/completions`;
  }
  if (pathLower.endsWith("/compatible-mode")) {
    return `${trimmed}/v1/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

// ──────────────────────── 2. splitLlmPrompt ─────────────────────────────────

/**
 * 将 Prompt 模板拆分为 { system, user }：
 * - 使用 replaceAll 替换 ${langFrom} / ${langTo}（自然语言名）与 ${sourceText}
 * - 支持附带当前笔记上下文（attachDocContext + docContext.{title, excerpt}）
 */
export function splitLlmPrompt(template, vars = {}, languages = coreLanguages) {
  const tpl = String(template || DEFAULT_LLM_PROMPT);
  const rawFrom = vars.langFrom ?? vars.from ?? "auto";
  const rawTo = vars.langTo ?? vars.to ?? "zh-Hans";
  const sourceText = String(vars.sourceText ?? vars.text ?? "");
  const attachDocContext = Boolean(vars.attachDocContext ?? vars.attachPaperContext ?? false);
  const docContext = vars.docContext || null;

  const langFromName = resolveLangDisplayName(rawFrom, "from", languages);
  const langToName = resolveLangDisplayName(rawTo, "to", languages);

  let hydrated = tpl
    .replaceAll("${langFrom}", langFromName)
    .replaceAll("${langTo}", langToName)
    .replaceAll("{from}", langFromName)
    .replaceAll("{to}", langToName);

  let system;
  let user;

  const marker = hydrated.includes("${sourceText}")
    ? "${sourceText}"
    : hydrated.includes("{text}")
      ? "{text}"
      : null;

  if (marker) {
    const parts = hydrated.split(marker);
    system = parts
      .map((p) => p.trim())
      .filter(Boolean)
      .join("\n");
    user = sourceText;
  } else {
    system = hydrated.trim();
    user = sourceText;
  }

  if (attachDocContext && docContext && typeof docContext === "object") {
    const title = String(docContext.title || "").trim();
    const rawExcerpt = String(docContext.excerpt || docContext.abstract || "").trim();
    const excerpt = rawExcerpt.length > 2000 ? `${rawExcerpt.slice(0, 2000)}...` : rawExcerpt;
    if (title || excerpt) {
      const ctxLines = ["Context from the current note:"];
      if (title) ctxLines.push(`Note Title: ${title}`);
      if (excerpt) ctxLines.push(`Note Excerpt:\n${excerpt}`);
      system = system ? `${system}\n\n${ctxLines.join("\n")}` : ctxLines.join("\n");
    }
  }

  return { system, user };
}

// ────────────────────── 3. buildThinkingParams ──────────────────────────────

/**
 * 根据厂商端点 / 模型 / 协议方言生成 thinkingLevel 参数。
 * 支持两种调用形式：
 *   buildThinkingParams({ endpoint, model, thinkingLevel, apiFormat })
 *   buildThinkingParams(thinkingLevel, { endpoint, model, apiFormat })
 */
export function buildThinkingParams(arg1, arg2) {
  const opts =
    typeof arg1 === "string"
      ? { thinkingLevel: arg1, ...(arg2 && typeof arg2 === "object" ? arg2 : {}) }
      : (arg1 && typeof arg1 === "object" ? arg1 : {});

  const level = String(opts.thinkingLevel || "default").toLowerCase().trim();
  if (!level || level === "default") return {};
  if (level !== "off" && level !== "low" && level !== "medium" && level !== "high") {
    return {};
  }

  const endpoint = String(opts.endpoint || "").trim();
  const model = String(opts.model || "").trim();
  const modelLower = model.toLowerCase();
  const apiFormat = String(opts.apiFormat || "").toLowerCase();

  let host = "";
  let pathname = "";
  if (endpoint) {
    try {
      const u = new URL(endpoint);
      host = u.hostname.toLowerCase();
      pathname = u.pathname.toLowerCase();
    } catch {
      // 忽略无效 URL，回退至 apiFormat 判断
    }
  }

  const isResponses = apiFormat === "responses" || pathname.endsWith("/responses");

  // 1. Anthropic / Claude
  if (apiFormat === "anthropic" || host === "api.anthropic.com" || host.endsWith(".anthropic.com")) {
    if (level === "off") return { thinking: { type: "disabled" } };
    const budgetMap = { low: 2048, medium: 8192, high: 16384 };
    return { thinking: { type: "enabled", budget_tokens: budgetMap[level] } };
  }

  // 2. Gemini（区分 Gemini 3 与 Gemini 2.5 等）
  if (apiFormat === "gemini" || host === "generativelanguage.googleapis.com") {
    const isGemini3 = /(?:^|\/)gemini-3(?:[.-]|$)/i.test(modelLower) || /\/gemini-3(?:[.-]|$)/i.test(pathname);
    if (isGemini3) {
      return {
        thinkingConfig: {
          thinkingLevel: level === "off" ? "minimal" : level,
        },
      };
    }
    const budgetMap = { off: 0, low: 1024, medium: 8192, high: 24576 };
    return {
      thinkingConfig: {
        thinkingBudget: budgetMap[level],
      },
    };
  }

  // 3. OpenAI Responses API (/responses)
  if (isResponses) {
    const offEffort = /^gpt-5(?:\.0)?(?:$|[-_])/.test(modelLower) ? "minimal" : "none";
    return { reasoning: { effort: level === "off" ? offEffort : level } };
  }

  // 4. OpenAI / Azure OpenAI Chat Completions
  if (
    apiFormat === "azure" ||
    host === "api.openai.com" ||
    host.endsWith(".openai.com") ||
    host.endsWith(".openai.azure.com")
  ) {
    const offEffort = /^gpt-5(?:\.0)?(?:$|[-_])/.test(modelLower) ? "minimal" : "none";
    return { reasoning_effort: level === "off" ? offEffort : level };
  }

  // 5. OpenRouter
  if (host === "openrouter.ai" || host.endsWith(".openrouter.ai")) {
    if (level === "off") return { reasoning: { enabled: false } };
    return { reasoning: { effort: level } };
  }

  // 6. DeepSeek
  if (host === "deepseek.com" || host.endsWith(".deepseek.com")) {
    if (level === "off") return { thinking: { type: "disabled" } };
    const effortMap = { low: "low", medium: "high", high: "max" };
    return { thinking: { type: "enabled" }, reasoning_effort: effortMap[level] };
  }

  // 7. DashScope 通义千问
  if (host === "aliyuncs.com" || host.endsWith(".aliyuncs.com")) {
    if (level === "off") return { enable_thinking: false };
    const budgetMap = { low: 2048, medium: 8192, high: 16384 };
    return { enable_thinking: true, thinking_budget: budgetMap[level] };
  }

  // 8. 智谱 GLM / Kimi / 豆包（火山方舟）
  if (
    host === "bigmodel.cn" || host.endsWith(".bigmodel.cn") ||
    host === "z.ai" || host.endsWith(".z.ai") ||
    host === "moonshot.cn" || host.endsWith(".moonshot.cn") ||
    host === "kimi.com" || host.endsWith(".kimi.com") ||
    host === "kimi.ai" || host.endsWith(".kimi.ai") ||
    host === "volces.com" || host.endsWith(".volces.com") ||
    host === "volcengine.com" || host.endsWith(".volcengine.com")
  ) {
    return { thinking: { type: level === "off" ? "disabled" : "enabled" } };
  }

  // 9. 未知中转站/自定义网关：不注入思考字段，避免严格网关 400
  return {};
}

// ─────────────────────── 4. parseLlmResponse ────────────────────────────────

function extractContentBlocks(blocks) {
  if (!Array.isArray(blocks)) return "";
  const parts = [];
  for (const b of blocks) {
    if (typeof b === "string") {
      parts.push(b);
      continue;
    }
    if (!b || typeof b !== "object") continue;
    const type = String(b.type || "").toLowerCase();
    if (type === "thinking" || type === "redacted_thinking" || type === "reasoning") continue;
    if (typeof b.text === "string") parts.push(b.text);
    else if (typeof b.content === "string") parts.push(b.content);
  }
  return parts.join("");
}

/**
 * 统一解析 4+1 种 LLM 响应：
 * OpenAI Chat Completions / OpenAI Responses / Anthropic Messages / Ollama 原生 / Gemini 原生
 * 兼容 string / content blocks 数组 / reasoning_content 兜底；
 * 仅当 stripThink === true 时剥离 <think> 标签。
 */
export function parseLlmResponse(rawData, opts = {}) {
  const protocol = String(opts.protocol || "auto").toLowerCase();
  const stripThinkEnabled = Boolean(opts.stripThink);
  const textHelper = opts.textHelper || coreText;

  let data = rawData;
  if (typeof data === "string") {
    const trimmed = data.trim();
    if (!trimmed) throw new Error("LLM: empty response body");
    // 兼容 Ollama 非流式/多行 NDJSON 字符串
    if (trimmed.includes("\n") && trimmed.startsWith("{")) {
      const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 1) {
        let joined = "";
        let ok = true;
        for (const line of lines) {
          try {
            const obj = JSON.parse(line);
            if (typeof obj?.message?.content === "string") joined += obj.message.content;
            else if (typeof obj?.response === "string") joined += obj.response;
          } catch {
            ok = false;
            break;
          }
        }
        if (ok && joined) {
          const out = stripThinkEnabled ? stripThink(joined, textHelper) : joined;
          return out.trim();
        }
      }
    }
    data = JSON.parse(trimmed);
  }

  if (!data || typeof data !== "object") {
    throw new Error("LLM: invalid JSON response");
  }

  if (data.error) {
    const msg =
      typeof data.error === "string"
        ? data.error
        : data.error.message || data.error.type || JSON.stringify(data.error);
    throw new Error(`LLM error: ${msg}`);
  }

  let extracted = null;

  // 1. OpenAI Responses API
  if (protocol === "responses" || typeof data.output_text === "string" || Array.isArray(data.output)) {
    if (typeof data.output_text === "string" && data.output_text.length > 0) {
      extracted = data.output_text;
    } else if (Array.isArray(data.output)) {
      const parts = [];
      for (const item of data.output) {
        if (!item || typeof item !== "object") continue;
        if (item.type === "reasoning") continue;
        if (Array.isArray(item.content)) {
          for (const block of item.content) {
            if (!block || typeof block !== "object") continue;
            if (block.type === "output_text" || block.type === "text") {
              if (typeof block.text === "string") parts.push(block.text);
            }
          }
        } else if (typeof item.text === "string") {
          parts.push(item.text);
        }
      }
      if (parts.length > 0) extracted = parts.join("");
    }
  }

  // 2. Anthropic Messages API
  if (
    extracted === null &&
    (protocol === "anthropic" || data.type === "message" || (Array.isArray(data.content) && data.role === "assistant"))
  ) {
    if (Array.isArray(data.content)) {
      const text = extractContentBlocks(data.content);
      if (text) extracted = text;
    } else if (typeof data.content === "string") {
      extracted = data.content;
    }
  }

  // 3. Gemini 原生 API（严格过滤 part.thought === true）
  if (extracted === null && (protocol === "gemini" || Array.isArray(data.candidates))) {
    const candidate = Array.isArray(data.candidates) ? data.candidates[0] : null;
    const parts = candidate?.content?.parts;
    if (Array.isArray(parts)) {
      const out = parts
        .filter((p) => p && p.thought !== true && typeof p.text === "string")
        .map((p) => p.text)
        .join("");
      if (out) extracted = out;
    }
    if (extracted === null && data.promptFeedback?.blockReason) {
      throw new Error(`Gemini blocked response: ${data.promptFeedback.blockReason}`);
    }
  }

  // 4. OpenAI Chat Completions API（兼容 string / content blocks 数组 / reasoning_content 兜底）
  if (extracted === null && Array.isArray(data.choices) && data.choices.length > 0) {
    const choice = data.choices[0];
    const msg = choice?.message || choice?.delta || {};
    if (typeof msg.content === "string" && msg.content.length > 0) {
      extracted = msg.content;
    } else if (Array.isArray(msg.content)) {
      const fromBlocks = extractContentBlocks(msg.content);
      if (fromBlocks) extracted = fromBlocks;
    } else if (typeof choice?.text === "string" && choice.text.length > 0) {
      extracted = choice.text;
    }
    // 兜底 reasoning_content / reasoning（仅在正文为空时）
    if (extracted === null || !extracted.trim()) {
      const reasoning =
        typeof msg.reasoning_content === "string"
          ? msg.reasoning_content
          : typeof msg.reasoning === "string"
            ? msg.reasoning
            : "";
      if (reasoning.trim()) {
        extracted = reasoning;
      } else if (typeof msg.content === "string") {
        extracted = msg.content;
      }
    }
  }

  // 5. Ollama 原生 API（/api/chat -> data.message.content；/api/generate -> data.response）
  if (extracted === null && data.message && typeof data.message === "object") {
    if (typeof data.message.content === "string" && data.message.content.length > 0) {
      extracted = data.message.content;
    } else if (Array.isArray(data.message.content)) {
      const fromBlocks = extractContentBlocks(data.message.content);
      if (fromBlocks) extracted = fromBlocks;
    } else if (typeof data.message.thinking === "string" && data.message.thinking.trim()) {
      extracted = data.message.thinking;
    } else if (typeof data.message.content === "string") {
      extracted = data.message.content;
    }
  }

  if (extracted === null && typeof data.response === "string") {
    extracted = data.response;
  }

  if (extracted === null) {
    throw new Error("LLM: unexpected response structure");
  }

  const finalText = stripThinkEnabled ? stripThink(extracted, textHelper) : extracted;
  return finalText.trim();
}

// ───────────────────── Claude 4.7+ / Mythos 温度判断 ────────────────────────

function claudeModelSupportsTemperature(model) {
  const m = String(model || "").toLowerCase();
  if (!m) return true;
  if (m.includes("mythos")) return false;
  const match = m.match(/claude-(?:(?:opus|sonnet|haiku)-)?(\d+)(?:[.-](\d+))?/);
  if (match) {
    const major = Number(match[1]);
    const minor = match[2] !== undefined ? Number(match[2]) : 0;
    if (major > 4 || (major === 4 && minor >= 7)) return false;
  }
  return true;
}

// ────────────────────────── 流式解析器（SSE / NDJSON） ──────────────────────

function detectProtocolFromEndpoint(endpoint, apiFormat = "openai") {
  const fmt = String(apiFormat || "openai").toLowerCase();
  if (fmt === "anthropic") return "anthropic";
  if (fmt === "gemini") return "gemini";

  let pathLower = "";
  try {
    pathLower = new URL(endpoint).pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    pathLower = String(endpoint || "").toLowerCase();
  }
  if (pathLower.endsWith("/responses")) return "responses";
  if (pathLower.endsWith("/messages")) return "anthropic";
  if (pathLower.endsWith("/api/chat") || pathLower.endsWith("/api/generate")) return "ollama";
  if (pathLower.includes(":generatecontent") || pathLower.includes(":streamgeneratecontent")) return "gemini";
  return "openai";
}

function createStreamParser(protocol, { onDelta }) {
  let buffer = "";
  let accumulated = "";
  let completedFallback = "";

  const emit = (delta) => {
    if (!delta) return;
    accumulated += delta;
    onDelta(accumulated);
  };

  const handleSsePayload = (payload) => {
    const trimmed = payload.trim();
    if (!trimmed || trimmed === "[DONE]") return;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (obj?.error) {
      const msg = typeof obj.error === "string" ? obj.error : obj.error.message || JSON.stringify(obj.error);
      throw new Error(`LLM stream error: ${msg}`);
    }

    if (protocol === "responses") {
      if (obj.type === "response.output_text.delta" && typeof obj.delta === "string") {
        emit(obj.delta);
      } else if (obj.type === "response.completed" && obj.response) {
        try {
          completedFallback = parseLlmResponse(obj.response, { protocol: "responses" });
        } catch {
          // ignore
        }
      }
      return;
    }

    if (protocol === "anthropic") {
      if (obj.type === "content_block_delta" && obj.delta?.type === "text_delta" && typeof obj.delta.text === "string") {
        emit(obj.delta.text);
      }
      return;
    }

    if (protocol === "gemini") {
      const parts = obj?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        const delta = parts
          .filter((p) => p && p.thought !== true && typeof p.text === "string")
          .map((p) => p.text)
          .join("");
        if (delta) emit(delta);
      }
      return;
    }

    // OpenAI Chat Completions SSE
    const deltaObj = obj?.choices?.[0]?.delta;
    if (deltaObj) {
      if (typeof deltaObj.content === "string") {
        emit(deltaObj.content);
      } else if (Array.isArray(deltaObj.content)) {
        const text = extractContentBlocks(deltaObj.content);
        if (text) emit(text);
      }
    }
  };

  const handleNdjsonLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (obj?.error) {
      throw new Error(`Ollama stream error: ${String(obj.error)}`);
    }
    if (typeof obj?.message?.content === "string") {
      emit(obj.message.content);
    } else if (typeof obj?.response === "string") {
      emit(obj.response);
    }
  };

  const processLine = (line) => {
    if (protocol === "ollama") {
      handleNdjsonLine(line);
      return;
    }
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(":") || trimmed.startsWith("event:")) return;
    if (trimmed.startsWith("data:")) {
      handleSsePayload(trimmed.slice(5));
    }
  };

  return {
    push(chunk) {
      buffer += String(chunk ?? "");
      let nlIdx;
      while ((nlIdx = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        processLine(line);
      }
    },
    flush() {
      if (buffer.trim()) {
        processLine(buffer);
      }
      buffer = "";
      return accumulated || completedFallback;
    },
  };
}

function mergeCustomBody(body, customParams) {
  const extra = parseJsonObjectMaybe(customParams);
  for (const [k, v] of Object.entries(extra)) {
    if (PROTECTED_BODY_KEYS.has(k)) continue;
    body[k] = v;
  }
  return body;
}

function mergeCustomHeaders(headers, customHeaders) {
  const extra = parseJsonObjectMaybe(customHeaders);
  for (const [k, v] of Object.entries(extra)) {
    if (PROTECTED_HEADER_KEYS.has(k.toLowerCase())) continue;
    if (v !== undefined && v !== null) headers[k] = String(v);
  }
  return headers;
}

function resolvePromptTemplate(settings, serviceId, req) {
  if (typeof req.promptTemplate === "string" && req.promptTemplate.trim()) {
    return req.promptTemplate;
  }
  const perServicePrompt = pickLlmSetting(settings, serviceId, "prompt", "");
  if (typeof perServicePrompt === "string" && perServicePrompt.trim()) {
    return perServicePrompt;
  }
  const presetKey = String(
    pickLlmSetting(settings, serviceId, "promptPreset", "", ["llmPromptPreset"]) || ""
  ).trim().toLowerCase();
  if (presetKey && presetKey !== "custom" && LLM_PROMPT_PRESETS[presetKey]) {
    return LLM_PROMPT_PRESETS[presetKey];
  }
  const globalPrompt = settings.llmPrompt || settings.prompt;
  if (typeof globalPrompt === "string" && globalPrompt.trim()) {
    return globalPrompt;
  }
  return DEFAULT_LLM_PROMPT;
}

function resolveStreamPreference(settings, serviceId, req, http) {
  if (req.forceNonStream === true) return false;
  if (typeof req.onStream !== "function") return false;
  if (typeof http?.streamFetch !== "function") return false;
  return pickLlmBool(settings, serviceId, "stream", Boolean(settings.llmStream), ["llmStream"]);
}

function shouldStripThink(settings) {
  return Boolean(settings.stripEmptyLines || settings.stripThinkingTags);
}

// ───────────────────── 通用 OpenAI / Responses / Ollama / Anthropic 执行 ────

async function executeUnifiedLlm(req, env, config) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const textHelper = env?.text || coreText;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const {
    serviceId,
    endpoint,
    apiFormat = "openai",
    model,
    temperature,
    maxTokens = 4000,
    thinkingLevel = "default",
    customParams,
    customHeaders,
    isAzure = false,
  } = config;

  const secret = String(req.secret || "").trim();
  const protocol = detectProtocolFromEndpoint(endpoint, apiFormat);
  const attachDocContext = Boolean(settings.attachDocContext ?? settings.attachPaperContext ?? false);
  const stripThinkEnabled = shouldStripThink(settings);

  let system;
  let user;
  if (typeof req.systemPrompt === "string") {
    system = req.systemPrompt;
    user = raw;
  } else {
    const tpl = resolvePromptTemplate(settings, serviceId, req);
    const split = splitLlmPrompt(
      tpl,
      {
        langFrom: req.from,
        langTo: req.to,
        sourceText: raw,
        attachDocContext,
        docContext: req.docContext || null,
      },
      languages
    );
    system = split.system;
    user = split.user;
  }

  const thinkingParams = buildThinkingParams({
    endpoint,
    model,
    thinkingLevel,
    apiFormat: isAzure ? "azure" : protocol,
  });

  const buildRequestPayload = (stream) => {
    const headers = { "Content-Type": "application/json" };
    let body;

    if (protocol === "anthropic") {
      if (secret) headers["x-api-key"] = secret;
      headers["anthropic-version"] = "2023-06-01";
      let resolvedMaxTokens = Number(maxTokens) || 4000;
      if (thinkingParams.thinking?.type === "enabled" && Number(thinkingParams.thinking.budget_tokens) > 0) {
        resolvedMaxTokens = Math.max(resolvedMaxTokens, Number(thinkingParams.thinking.budget_tokens) + 1024);
      }
      body = {
        model,
        max_tokens: resolvedMaxTokens,
        ...(system ? { system } : {}),
        messages: [{ role: "user", content: user }],
        stream,
        ...thinkingParams,
      };
      // Claude 4.7+ / Mythos 或开启扩展思考时省略 temperature
      const thinkingEnabled = thinkingParams.thinking?.type === "enabled";
      if (
        !thinkingEnabled &&
        claudeModelSupportsTemperature(model) &&
        temperature !== undefined &&
        temperature !== null &&
        temperature !== "" &&
        Number.isFinite(Number(temperature))
      ) {
        body.temperature = Number(temperature);
      }
    } else if (protocol === "responses") {
      if (secret) {
        headers.Authorization = `Bearer ${secret}`;
        if (isAzure || /openai\.azure\.com/i.test(endpoint)) headers["api-key"] = secret;
      }
      const input = [];
      if (system) input.push({ role: "system", content: system });
      input.push({ role: "user", content: user });
      body = {
        ...(model ? { model } : {}),
        input,
        stream,
        ...thinkingParams,
      };
      if (temperature !== undefined && temperature !== null && temperature !== "" && Number.isFinite(Number(temperature))) {
        body.temperature = Number(temperature);
      }
    } else if (protocol === "ollama") {
      if (secret) headers.Authorization = `Bearer ${secret}`;
      const messages = [];
      if (system) messages.push({ role: "system", content: system });
      messages.push({ role: "user", content: user });
      body = {
        model,
        messages,
        stream,
      };
      if (temperature !== undefined && temperature !== null && temperature !== "" && Number.isFinite(Number(temperature))) {
        body.options = { temperature: Number(temperature) };
      }
    } else {
      // 标准 OpenAI Chat Completions（兼容 Azure / DeepSeek / OpenRouter / DashScope / GLM / Kimi / 豆包 / vLLM 等）
      if (secret) {
        headers.Authorization = `Bearer ${secret}`;
        if (isAzure || /openai\.azure\.com/i.test(endpoint)) {
          headers["api-key"] = secret;
        }
      }
      const messages = [];
      if (system) messages.push({ role: "system", content: system });
      messages.push({ role: "user", content: user });
      body = {
        ...(model ? { model } : {}),
        messages,
        stream,
        ...thinkingParams,
      };
      if (temperature !== undefined && temperature !== null && temperature !== "" && Number.isFinite(Number(temperature))) {
        body.temperature = Number(temperature);
      }
    }

    mergeCustomHeaders(headers, customHeaders);
    mergeCustomBody(body, customParams);
    return { headers, body };
  };

  const wantStream = resolveStreamPreference(settings, serviceId, req, http);

  if (wantStream) {
    const { headers, body } = buildRequestPayload(true);
    try {
      const parser = createStreamParser(protocol, {
        onDelta: (partial) => {
          const out = stripThinkEnabled ? stripThink(partial, textHelper) : partial;
          req.onStream(out);
        },
      });
      await http.streamFetch(
        endpoint,
        {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: req.signal,
        },
        (chunk) => parser.push(chunk)
      );
      const finalStreamText = parser.flush();
      const cleaned = stripThinkEnabled ? stripThink(finalStreamText, textHelper) : finalStreamText;
      return { text: cleaned.trim() };
    } catch (err) {
      if (err?.code !== "STREAM_FALLBACK") {
        throw err;
      }
      // 透明降级为非流式 requestJson
    }
  }

  const { headers, body } = buildRequestPayload(false);
  const { data } = await fetchJson(http, endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: req.signal,
  });

  const text = parseLlmResponse(data, {
    protocol,
    stripThink: stripThinkEnabled,
    textHelper,
  });
  return { text };
}

// ────────────────────────── Gemini 原生执行 ─────────────────────────────────

async function executeGemini(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const textHelper = env?.text || coreText;
  const settings = req.settings || {};
  const raw = String(req.text ?? "");
  if (!raw) return { text: "" };

  const secret = String(req.secret || "").trim();
  const rawEndpoint = String(
    pickLlmSetting(
      settings,
      "gemini",
      "endpoint",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite"
    )
  ).trim();
  const explicitModel = String(pickLlmSetting(settings, "gemini", "model", "")).trim();
  const thinkingLevel = pickLlmSetting(settings, "gemini", "thinkingLevel", "default", ["llmThinkingLevel"]);
  const temperature = pickLlmSetting(settings, "gemini", "temperature", "");
  const customParams = pickLlmSetting(settings, "gemini", "customParams", "");
  const customHeaders = pickLlmSetting(settings, "gemini", "customHeaders", "");

  let baseUrl = normalizeLlmEndpoint(rawEndpoint, "gemini")
    .replace(/:streamGenerateContent.*$/i, "")
    .replace(/:generateContent.*$/i, "")
    .replace(/\/+$/, "");

  if (explicitModel && !/\/models\/[^/]+$/i.test(baseUrl)) {
    baseUrl = baseUrl.includes("/v1")
      ? `${baseUrl}/models/${encodeURIComponent(explicitModel)}`
      : `${baseUrl}/v1beta/models/${encodeURIComponent(explicitModel)}`;
  }

  const modelFromUrl = (baseUrl.match(/\/models\/([^/:?]+)/i) || [])[1] || explicitModel || "gemini-2.5-flash-lite";
  const attachDocContext = Boolean(settings.attachDocContext ?? settings.attachPaperContext ?? false);
  const stripThinkEnabled = shouldStripThink(settings);

  let system;
  let user;
  if (typeof req.systemPrompt === "string") {
    system = req.systemPrompt;
    user = raw;
  } else {
    const tpl = resolvePromptTemplate(settings, "gemini", req);
    const split = splitLlmPrompt(
      tpl,
      {
        langFrom: req.from,
        langTo: req.to,
        sourceText: raw,
        attachDocContext,
        docContext: req.docContext || null,
      },
      languages
    );
    system = split.system;
    user = split.user;
  }

  const thinkingParams = buildThinkingParams({
    endpoint: baseUrl,
    model: modelFromUrl,
    thinkingLevel,
    apiFormat: "gemini",
  });

  const generationConfig = { ...thinkingParams };
  if (temperature !== undefined && temperature !== null && temperature !== "" && Number.isFinite(Number(temperature))) {
    generationConfig.temperature = Number(temperature);
  }

  const body = {
    contents: [{ role: "user", parts: [{ text: user }] }],
    ...(system ? { system_instruction: { parts: [{ text: system }] } } : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
  };
  mergeCustomBody(body, customParams);

  const headers = { "Content-Type": "application/json" };
  mergeCustomHeaders(headers, customHeaders);

  const keyParam = `key=${encodeURIComponent(secret)}`;
  const wantStream = resolveStreamPreference(settings, "gemini", req, http);

  if (wantStream) {
    const streamUrl = `${baseUrl}:streamGenerateContent?alt=sse&${keyParam}`;
    try {
      const parser = createStreamParser("gemini", {
        onDelta: (partial) => {
          const out = stripThinkEnabled ? stripThink(partial, textHelper) : partial;
          req.onStream(out);
        },
      });
      await http.streamFetch(
        streamUrl,
        {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: req.signal,
        },
        (chunk) => parser.push(chunk)
      );
      const finalText = parser.flush();
      const cleaned = stripThinkEnabled ? stripThink(finalText, textHelper) : finalText;
      return { text: cleaned.trim() };
    } catch (err) {
      if (err?.code !== "STREAM_FALLBACK") {
        throw err;
      }
      // 透明降级为非流式 :generateContent + JSON.parse
    }
  }

  const nonStreamUrl = `${baseUrl}:generateContent?${keyParam}`;
  const { data } = await fetchJson(http, nonStreamUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: req.signal,
  });

  const text = parseLlmResponse(data, {
    protocol: "gemini",
    stripThink: stripThinkEnabled,
    textHelper,
  });
  return { text };
}

// ────────────────────────── 7 个 LLM 服务定义 ───────────────────────────────

function validateNonEmptySecret(secret) {
  const s = String(secret || "").trim();
  if (!s) return { valid: false, reason: "API key is required" };
  if (/\s/.test(s)) return { valid: false, reason: "API key must not contain whitespace" };
  return { valid: true };
}

function createCustomGptService(slotNum) {
  const id = `customgpt${slotNum}`;
  return {
    id,
    type: "sentence",
    group: 3,
    nameZh: `自定义GPT${slotNum}`,
    nameEn: `Custom GPT ${slotNum}`,
    needsSecret: false,
    supportsStream: true,
    secretPlaceholder: "可选：API Key（本地 Ollama 可留空）",
    secretHelpZh: "填写自定义 OpenAI / Anthropic / Ollama / Responses API 的密钥（本地服务可留空）",
    secretHelpEn: "API key for custom OpenAI/Anthropic/Ollama/Responses endpoint (leave empty for local Ollama).",
    async translate(req, env) {
      const settings = req.settings || {};
      const apiFormat = String(pickLlmSetting(settings, id, "apiFormat", "openai")).trim().toLowerCase();
      const rawEndpoint = String(pickLlmSetting(settings, id, "endpoint", "")).trim();
      if (!rawEndpoint) {
        throw new Error(
          `请先为「自定义GPT${slotNum}」配置 API 端点。 (Please configure endpoint for Custom GPT ${slotNum}.)`
        );
      }

      if (apiFormat === "gemini") {
        const clonedReq = {
          ...req,
          settings: {
            ...settings,
            gemini_prompt: undefined,
            gemini_promptPreset: undefined,
            "gemini.prompt": undefined,
            "gemini.promptPreset": undefined,
            gemini: undefined,
            geminiEndpoint: rawEndpoint,
            geminiModel: pickLlmSetting(settings, id, "model", ""),
            geminiThinkingLevel: pickLlmSetting(settings, id, "thinkingLevel", "default", ["llmThinkingLevel"]),
            geminiTemperature: pickLlmSetting(settings, id, "temperature", ""),
            geminiPromptPreset: pickLlmSetting(settings, id, "promptPreset", "", ["llmPromptPreset"]),
            geminiPrompt: pickLlmSetting(settings, id, "prompt", ""),
            geminiCustomParams: pickLlmSetting(settings, id, "customParams", ""),
            geminiCustomHeaders: pickLlmSetting(settings, id, "customHeaders", ""),
          },
        };
        return executeGemini(clonedReq, env);
      }

      const endpoint = normalizeLlmEndpoint(rawEndpoint, apiFormat);
      const model = String(pickLlmSetting(settings, id, "model", "")).trim();
      const temperature = pickLlmSetting(settings, id, "temperature", "1.0");
      const maxTokens = pickLlmSetting(settings, id, "maxTokens", 4000);
      const thinkingLevel = pickLlmSetting(settings, id, "thinkingLevel", "default", ["llmThinkingLevel"]);
      const customParams = pickLlmSetting(settings, id, "customParams", "");
      const customHeaders = pickLlmSetting(settings, id, "customHeaders", "");

      return executeUnifiedLlm(req, env, {
        serviceId: id,
        endpoint,
        apiFormat,
        model,
        temperature,
        maxTokens,
        thinkingLevel,
        customParams,
        customHeaders,
      });
    },
  };
}

export const LLM_SERVICES = [
  {
    id: "azuregpt",
    type: "sentence",
    group: 2,
    nameZh: "AzureGPT",
    nameEn: "AzureGPT",
    needsSecret: true,
    supportsStream: true,
    secretPlaceholder: "Azure OpenAI API Key",
    secretHelpZh: "填写 Azure OpenAI 资源的 API Key，并在服务配置中填写端点与部署名称",
    secretHelpEn: "Azure OpenAI API key. Also configure your Azure endpoint and deployment name.",
    validateSecret: validateNonEmptySecret,
    async translate(req, env) {
      const settings = req.settings || {};
      const rawEndpoint = String(pickLlmSetting(settings, "azuregpt", "endpoint", "")).trim();
      const model = String(pickLlmSetting(settings, "azuregpt", "model", "")).trim();
      const apiVersion = String(pickLlmSetting(settings, "azuregpt", "apiVersion", "2024-02-01")).trim();
      const temperature = pickLlmSetting(settings, "azuregpt", "temperature", "1.0");
      const thinkingLevel = pickLlmSetting(settings, "azuregpt", "thinkingLevel", "default", ["llmThinkingLevel"]);
      const customParams = pickLlmSetting(settings, "azuregpt", "customParams", "");
      const customHeaders = pickLlmSetting(settings, "azuregpt", "customHeaders", "");

      if (!rawEndpoint) {
        throw new Error("请先配置 AzureGPT 端点（如 https://your-resource.openai.azure.com）。");
      }

      let endpoint;
      if (rawEndpoint.includes("/deployments/") || rawEndpoint.includes("?") || rawEndpoint.toLowerCase().endsWith("/responses")) {
        endpoint = normalizeLlmEndpoint(rawEndpoint, "openai");
      } else {
        const cleanBase = rawEndpoint.replace(/\/+$/, "");
        if (!model) {
          throw new Error("请配置 AzureGPT 部署名称（model/deployment）。");
        }
        endpoint = `${cleanBase}/openai/deployments/${encodeURIComponent(model)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;
      }

      return executeUnifiedLlm(req, env, {
        serviceId: "azuregpt",
        endpoint,
        apiFormat: "openai",
        model,
        temperature,
        thinkingLevel,
        customParams,
        customHeaders,
        isAzure: true,
      });
    },
  },
  {
    id: "chatgpt",
    type: "sentence",
    group: 2,
    nameZh: "ChatGPT",
    nameEn: "ChatGPT",
    needsSecret: true,
    supportsStream: true,
    secretPlaceholder: "sk-...",
    secretHelpZh: "填写 OpenAI API Key（或兼容接口密钥）",
    secretHelpEn: "OpenAI API key (sk-...) or compatible provider key.",
    validateSecret: validateNonEmptySecret,
    async translate(req, env) {
      const settings = req.settings || {};
      const rawEndpoint = String(
        pickLlmSetting(settings, "chatgpt", "endpoint", "https://api.openai.com/v1/chat/completions")
      ).trim();
      const endpoint = normalizeLlmEndpoint(rawEndpoint, "openai");
      const model = String(pickLlmSetting(settings, "chatgpt", "model", "gpt-4o-mini")).trim();
      const temperature = pickLlmSetting(settings, "chatgpt", "temperature", "1.0");
      const thinkingLevel = pickLlmSetting(settings, "chatgpt", "thinkingLevel", "default", ["llmThinkingLevel"]);
      const customParams = pickLlmSetting(settings, "chatgpt", "customParams", "");
      const customHeaders = pickLlmSetting(settings, "chatgpt", "customHeaders", "");

      return executeUnifiedLlm(req, env, {
        serviceId: "chatgpt",
        endpoint,
        apiFormat: "openai",
        model,
        temperature,
        thinkingLevel,
        customParams,
        customHeaders,
      });
    },
  },
  {
    id: "claude",
    type: "sentence",
    group: 2,
    nameZh: "Claude",
    nameEn: "Claude",
    needsSecret: true,
    supportsStream: true,
    secretPlaceholder: "sk-ant-...",
    secretHelpZh: "填写 Anthropic Claude API Key",
    secretHelpEn: "Anthropic API key (sk-ant-...).",
    validateSecret: validateNonEmptySecret,
    async translate(req, env) {
      const settings = req.settings || {};
      const rawEndpoint = String(
        pickLlmSetting(settings, "claude", "endpoint", "https://api.anthropic.com/v1/messages")
      ).trim();
      const endpoint = normalizeLlmEndpoint(rawEndpoint, "anthropic");
      const model = String(pickLlmSetting(settings, "claude", "model", "claude-3-7-sonnet-20250219")).trim();
      const temperature = pickLlmSetting(settings, "claude", "temperature", "0.3");
      const maxTokens = pickLlmSetting(settings, "claude", "maxTokens", 4000);
      const thinkingLevel = pickLlmSetting(settings, "claude", "thinkingLevel", "default", ["llmThinkingLevel"]);
      const customParams = pickLlmSetting(settings, "claude", "customParams", "");
      const customHeaders = pickLlmSetting(settings, "claude", "customHeaders", "");

      return executeUnifiedLlm(req, env, {
        serviceId: "claude",
        endpoint,
        apiFormat: "anthropic",
        model,
        temperature,
        maxTokens,
        thinkingLevel,
        customParams,
        customHeaders,
      });
    },
  },
  {
    id: "gemini",
    type: "sentence",
    group: 2,
    nameZh: "Gemini",
    nameEn: "Gemini",
    needsSecret: true,
    supportsStream: true,
    secretPlaceholder: "AIza...",
    secretHelpZh: "填写 Google AI Studio / Gemini API Key",
    secretHelpEn: "Google Gemini API key.",
    validateSecret: validateNonEmptySecret,
    translate: executeGemini,
  },
  createCustomGptService(1),
  createCustomGptService(2),
  createCustomGptService(3),
];
