// 48 个翻译与词典服务总注册表（39 翻译 + 9 词典）
// 分组排序（Group 0→1→2→3 组内字母序）、徽标显示（📍/🗝️/🔊）、自定义 GPT 重命名、
// 密钥读取与校验、服务过滤与统一执行入口。
// 纯标准 Web / ES2022 语法，无 Node 内置模块，无 eval / new Function。

import * as coreCrypto from "../core/crypto.js";
import * as coreLanguages from "../core/languages.js";
import * as coreText from "../core/text.js";

import { FREE_SERVICES } from "./free.js";
import { SELFHOSTED_SERVICES } from "./selfhosted.js";
import { CN_CLOUD_SERVICES } from "./cn-cloud.js";
import { GLOBAL_CLOUD_SERVICES } from "./global-cloud.js";
import {
  LLM_SERVICES,
  normalizeLlmEndpoint,
  splitLlmPrompt,
  buildThinkingParams,
  parseLlmResponse,
  DEFAULT_LLM_PROMPT,
  LLM_PROMPT_PRESETS,
} from "./llm.js";
import { DICT_SERVICES as RAW_DICT_SERVICES, resolveLlmDictService } from "./dictionaries.js";

const SECRET_KEY_PREFIX = "secret_";

const LEGACY_SECRET_KEYS = {
  deeplfree: "deeplKey",
  deeplpro: "deeplKey",
  microsoft: "microsoftKey",
  chatgpt: "openaiKey",
  baidu: "baiduKey",
};

const LLM_SERVICE_IDS = [
  "chatgpt",
  "azuregpt",
  "claude",
  "gemini",
  "customgpt1",
  "customgpt2",
  "customgpt3",
];

function resolveGroup(svc) {
  if (typeof svc.group === "number") return svc.group;
  if (svc.type === "word") return 0;
  if (String(svc.id || "").startsWith("custom")) return 3;
  if (svc.requireExternalConfig) return 1;
  if (svc.needsSecret || typeof svc.validateSecret === "function") return 2;
  return 0;
}

function normalizeServiceDef(svc) {
  return {
    ...svc,
    group: resolveGroup(svc),
  };
}

function sortSentenceServices(list) {
  return [...list]
    .map(normalizeServiceDef)
    .sort((a, b) => {
      if (a.group !== b.group) return a.group - b.group;
      return a.id.localeCompare(b.id);
    });
}

function sortDictServices(list) {
  return [...list]
    .map(normalizeServiceDef)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const SENTENCE_SERVICES = sortSentenceServices([
  ...FREE_SERVICES,
  ...SELFHOSTED_SERVICES,
  ...CN_CLOUD_SERVICES,
  ...GLOBAL_CLOUD_SERVICES,
  ...LLM_SERVICES,
]);

export const DICT_SERVICES = sortDictServices(RAW_DICT_SERVICES);

export const SERVICE_LIST = [...SENTENCE_SERVICES, ...DICT_SERVICES];

export const SERVICES = new Map(SERVICE_LIST.map((svc) => [svc.id, svc]));

export function getService(id) {
  if (typeof id !== "string") return undefined;
  return SERVICES.get(id);
}

export function getSecretForService(serviceId, settings) {
  if (!serviceId || !settings || typeof settings !== "object") return "";

  // 1. 标准契约键：secret_<serviceId>
  const primary = settings[`${SECRET_KEY_PREFIX}${serviceId}`];
  if (typeof primary === "string" && primary.trim()) {
    return primary.trim();
  }

  // 2. 兼容嵌套 secrets 对象
  if (settings.secrets && typeof settings.secrets === "object") {
    const nested = settings.secrets[serviceId];
    if (typeof nested === "string" && nested.trim()) return nested.trim();
  }

  // 3. 兼容 Zotero 风格 secretObj（对象或 JSON 字符串）
  if (settings.secretObj) {
    let obj = settings.secretObj;
    if (typeof obj === "string") {
      try {
        obj = JSON.parse(obj);
      } catch {
        obj = null;
      }
    }
    if (obj && typeof obj === "object" && typeof obj[serviceId] === "string" && obj[serviceId].trim()) {
      return obj[serviceId].trim();
    }
  }

  // 4. 兼容 v1.0 遗留密钥字段
  const legacyKey = LEGACY_SECRET_KEYS[serviceId];
  if (legacyKey && typeof settings[legacyKey] === "string" && settings[legacyKey].trim()) {
    return settings[legacyKey].trim();
  }

  return "";
}

export function validateServiceSecret(serviceId, secret, settings = {}) {
  const svc = getService(serviceId);
  if (!svc) {
    return { valid: false, reason: `Unknown service: ${serviceId}` };
  }
  const s = String(secret ?? "").trim();

  if (typeof svc.validateSecret === "function") {
    const res = svc.validateSecret(s, settings);
    if (typeof res === "boolean") {
      return { valid: res, ...(res ? {} : { reason: "Invalid API key format" }) };
    }
    if (res && typeof res === "object") {
      const valid = Boolean(res.valid ?? res.status);
      return { valid, ...(res.reason ? { reason: res.reason } : {}) };
    }
  }

  if (svc.needsSecret) {
    if (!s) return { valid: false, reason: "API key is required" };
    return { valid: true };
  }

  return { valid: true };
}

function getCustomGptEndpointFromSettings(serviceId, settings) {
  if (!settings || typeof settings !== "object") return "";
  const capId = serviceId.replace(/^customgpt/, "customGPT");
  const candidates = [
    settings[`${serviceId}Endpoint`],
    settings[`${serviceId}_endpoint`],
    settings[`${serviceId}.endpoint`],
    settings[`${capId}Endpoint`],
    settings[`${capId}EndPoint`],
    settings[`${capId}.endPoint`],
    settings[serviceId]?.endpoint,
    settings[serviceId]?.endPoint,
    settings[capId]?.endpoint,
    settings[capId]?.endPoint,
  ];
  for (const v of candidates) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

export function isServiceConfigured(serviceOrId, settings = {}) {
  const svc = typeof serviceOrId === "string" ? getService(serviceOrId) : serviceOrId;
  if (!svc) return false;

  // 自定义 GPT 槽位（Group 3）：配置了端点（本地 Ollama 可无密钥）或密钥即视为已配置
  if (svc.group === 3 || svc.id.startsWith("customgpt")) {
    const endpoint = getCustomGptEndpointFromSettings(svc.id, settings);
    const secret = getSecretForService(svc.id, settings);
    return Boolean(endpoint || secret);
  }

  // LLM 智能词典：配置独立密钥 secret_llmdict，或至少有一个底层 LLM 服务已配置即可用
  if (svc.id === "llmdict") {
    if (getSecretForService("llmdict", settings)) return true;
    return LLM_SERVICE_IDS.some((id) => isServiceConfigured(id, settings));
  }

  // DeepLX(API) 无默认端点，需用户显式配置端点
  if (svc.id === "deeplcustom") {
    const ep = String(settings?.deeplcustomEndpoint || settings?.["deeplcustom.endpoint"] || "").trim();
    return Boolean(ep);
  }

  // 需密钥服务（Group 2）
  if (svc.needsSecret || svc.group === 2) {
    const secret = getSecretForService(svc.id, settings);
    if (!secret) return false;
    return validateServiceSecret(svc.id, secret, settings).valid;
  }

  // Group 0 免费服务 & 其余带默认本地端口的 Group 1 自建服务
  return true;
}

export function isServiceDisabled(serviceOrId, settings = {}) {
  const id = typeof serviceOrId === "string" ? serviceOrId : serviceOrId?.id;
  if (!id) return true;
  const disabled = settings?.disabledServices;
  if (!disabled) return false;
  if (Array.isArray(disabled)) {
    return disabled.includes(id);
  }
  if (typeof disabled === "string") {
    const tokens = disabled
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return tokens.includes(id);
  }
  return false;
}

function getCustomDisplayName(serviceId, settings) {
  if (!settings || typeof settings !== "object") return "";
  const candidates = [
    settings[`rename_${serviceId}`],
    settings[`customName_${serviceId}`],
    settings[`${serviceId}Name`],
    settings[`renameServices.${serviceId}`],
    settings.renameServices?.[serviceId],
    settings.customServiceNames?.[serviceId],
  ];
  for (const v of candidates) {
    if (typeof v === "string" && v.trim()) {
      return v.trim().slice(0, 20);
    }
  }
  return "";
}

function detectUiIsZh(i18n) {
  if (!i18n) return true;
  if (typeof i18n === "string") {
    return i18n.toLowerCase().startsWith("zh");
  }
  if (typeof i18n.isZh === "function") {
    return Boolean(i18n.isZh());
  }
  if (typeof i18n.lang === "function") {
    return String(i18n.lang() || "").toLowerCase().startsWith("zh");
  }
  return true;
}

export function getServiceDisplayName(serviceOrId, settings = {}, i18n = null) {
  const svc = typeof serviceOrId === "string" ? getService(serviceOrId) : serviceOrId;
  if (!svc) return String(serviceOrId || "");

  const isZh = detectUiIsZh(i18n);
  const customRename = getCustomDisplayName(svc.id, settings);
  const baseName = customRename || (isZh ? svc.nameZh || svc.nameEn || svc.id : svc.nameEn || svc.nameZh || svc.id);

  let badge = "";
  if (svc.type === "word") {
    if (svc.hasAudio && !baseName.includes("🔊")) badge = "🔊";
  } else if (svc.requireExternalConfig || svc.group === 1) {
    if (!baseName.includes("📍")) badge = "📍";
  } else if (svc.needsSecret || svc.group === 2 || svc.group === 3) {
    if (!baseName.includes("🗝️")) badge = "🗝️";
  }

  return `${baseName}${badge}`;
}

export function getSelectableServices(
  type,
  settings = {},
  { includeUnconfigured = false, includeDisabled = false } = {}
) {
  const source =
    type === "word"
      ? DICT_SERVICES
      : type === "sentence"
        ? SENTENCE_SERVICES
        : SERVICE_LIST;

  return source.filter((svc) => {
    if (!includeDisabled && isServiceDisabled(svc, settings)) return false;
    if (!includeUnconfigured && !isServiceConfigured(svc, settings)) return false;
    return true;
  });
}

export async function executeService(serviceId, req = {}, env = {}) {
  const svc = getService(serviceId);
  if (!svc) {
    throw new Error(`Unknown translation service: ${serviceId}`);
  }

  const settings = req.settings && typeof req.settings === "object" ? req.settings : {};
  const secret =
    req.secret !== undefined && req.secret !== null && String(req.secret).length > 0
      ? String(req.secret)
      : getSecretForService(serviceId, settings);

  // 未配置或格式错误的密钥在前置短路，避免浪费无效网络请求
  if (svc.needsSecret) {
    const validation = validateServiceSecret(serviceId, secret, settings);
    if (!validation.valid) {
      throw new Error(`[${svc.id}] ${validation.reason || "API key is missing or invalid"}`);
    }
  }

  const serviceReq = {
    ...req,
    secret,
    settings,
  };

  const serviceEnv = {
    crypto: coreCrypto,
    languages: coreLanguages,
    text: coreText,
    ...env,
    callService:
      typeof env?.callService === "function"
        ? env.callService
        : (subId, subReq) => executeService(subId, subReq, env),
  };

  return await svc.translate(serviceReq, serviceEnv);
}

export {
  FREE_SERVICES,
  SELFHOSTED_SERVICES,
  CN_CLOUD_SERVICES,
  GLOBAL_CLOUD_SERVICES,
  LLM_SERVICES,
  normalizeLlmEndpoint,
  splitLlmPrompt,
  buildThinkingParams,
  parseLlmResponse,
  DEFAULT_LLM_PROMPT,
  LLM_PROMPT_PRESETS,
  resolveLlmDictService,
};
