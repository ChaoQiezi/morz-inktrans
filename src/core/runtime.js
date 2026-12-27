import * as cryptoMod from "./crypto.js";
import * as languagesMod from "./languages.js";
import * as textMod from "./text.js";
import { isPermissionDeniedError } from "./http.js";
import {
  createTranslationCache,
  buildCacheKey,
  normalizeCacheText,
} from "./cache.js";
import {
  DEFAULT_SETTINGS,
  SECRET_KEY_PREFIX,
  normalizeSettings,
  hydrateDefaultSettings,
} from "./settings.js";
import * as defaultServicesMod from "../services/index.js";

const HISTORY_STORAGE_KEY = "translation_history";
const USAGE_STATS_STORAGE_KEY = "usage_stats";
const ONBOARDING_STORAGE_KEY = "onboarding_seen";
const SPONSOR_FIRST_COUNT = 35;
const SPONSOR_FIRST_DAYS = 3;
const SPONSOR_SNOOZE_DAYS = 30;
const SPONSOR_SNOOZE_EXTRA_COUNT = 60;
const SPONSOR_MAX_LIFETIME_PROMPTS = 2;
const MAX_QUEUE_LENGTH = 100;
const QUEUE_TRIM_COUNT = 33;
const STREAM_THROTTLE_MS = 60;
const PERSIST_DEBOUNCE_MS = 450;

function getLocalDayKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function createDefaultUsageStats(now = Date.now()) {
  return {
    firstUseAt: 0,
    activeDays: [],
    translationCount: 0,
    promptShownCount: 0,
    snoozeUntil: 0,
    nextPromptCount: SPONSOR_FIRST_COUNT,
    dismissedForever: false,
    lastUpdatedAt: now,
  };
}

function normalizeUsageStats(raw) {
  const base = createDefaultUsageStats(0);
  if (!raw || typeof raw !== "object") return base;
  const days = Array.isArray(raw.activeDays)
    ? [...new Set(raw.activeDays.map((d) => String(d || "").trim()).filter(Boolean))].slice(-60)
    : [];
  return {
    firstUseAt: Number.isFinite(Number(raw.firstUseAt)) && Number(raw.firstUseAt) > 0 ? Number(raw.firstUseAt) : 0,
    activeDays: days,
    translationCount: Math.max(0, Math.floor(Number(raw.translationCount) || 0)),
    promptShownCount: Math.max(0, Math.floor(Number(raw.promptShownCount) || 0)),
    snoozeUntil: Math.max(0, Number(raw.snoozeUntil) || 0),
    nextPromptCount: Math.max(SPONSOR_FIRST_COUNT, Math.floor(Number(raw.nextPromptCount) || SPONSOR_FIRST_COUNT)),
    dismissedForever: Boolean(raw.dismissedForever),
    lastUpdatedAt: Number(raw.lastUpdatedAt) || 0,
  };
}

function makeAbortError(msg = "Translation cancelled") {
  const err = new Error(msg);
  err.name = "AbortError";
  return err;
}

function isAbortError(err, signal) {
  return Boolean(signal?.aborted || err?.name === "AbortError" || err?.code === "ABORT_ERR");
}

function genId(prefix = "t") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function mapSpeechLang(code) {
  const c = String(code || "").trim();
  if (!c || c === "auto") return "";
  const lower = c.toLowerCase();
  if (lower === "zh-hans" || lower === "zh-cn" || lower === "zh") return "zh-CN";
  if (lower === "zh-hant" || lower === "zh-tw") return "zh-TW";
  if (lower === "zh-hk" || lower === "yue") return "zh-HK";
  return c;
}

function normalizeAudioUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) throw new Error("Empty audio URL");
  const normalized = raw.startsWith("//") ? `https:${raw}` : raw;
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Invalid audio URL: ${raw}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported audio URL protocol: ${parsed.protocol}`);
  }
  return parsed.toString();
}

function serviceConfigFingerprint(serviceId, cfg) {
  const parts = [
    cfg.stripEmptyLines ? "1" : "0",
    cfg.resultRegex || "",
    cfg.protectMarkdown ? "1" : "0",
  ];
  switch (serviceId) {
    case "google":
      parts.push(cfg.googleEndpoint || cfg.secret_google || "");
      break;
    case "googleapi":
      parts.push(cfg.googleapiEndpoint || cfg.secret_googleapi || "");
      break;
    case "cnki":
      parts.push(cfg.cnkiRegex || "", cfg.cnkiUseSplit ? "1" : "0");
      break;
    case "mymemory":
      parts.push(cfg.mymemoryEmail || "");
      break;
    case "deeplx":
      parts.push(cfg.deeplxEndpoint || "");
      break;
    case "deeplcustom":
      parts.push(cfg.deeplcustomEndpoint || "");
      break;
    case "libretranslate":
      parts.push(cfg.libretranslateEndpoint || "");
      break;
    case "mtranserver":
      parts.push(cfg.mtranserverEndpoint || "", cfg.mtranserverV3 ? "1" : "0");
      break;
    case "nllb":
      parts.push(cfg.nllbMode || "", cfg.nllbApiEndpoint || "", cfg.nllbServeEndpoint || "");
      break;
    case "youdaozhiyun":
      parts.push(cfg.youdaozhiyunDomain || "");
      break;
    case "youdaozhiyunllm":
      parts.push(cfg.youdaozhiyunllmModel || "", cfg.youdaozhiyunllmEndpoint || "", cfg.youdaozhiyunllmPrompt || "");
      break;
    case "baidufield":
      parts.push(cfg.baidufieldDomain || "");
      break;
    case "tencent":
      parts.push(cfg.tencentRegion || "", cfg.tencentProjectId || "", cfg.tencentTermRepoIDList || "", cfg.tencentSentRepoIDList || "");
      break;
    case "aliyun":
      parts.push(cfg.aliyunAction || "", cfg.aliyunScene || "");
      break;
    case "qwenmt":
      parts.push(cfg.qwenmtEndpoint || "", cfg.qwenmtModel || "", cfg.qwenmtDomains || "");
      break;
    case "niutranspro":
      parts.push(cfg.niutransEndpoint || "", cfg.niutransDictNo || "", cfg.niutransMemoryNo || "");
      break;
    case "xftrans":
      parts.push(cfg.xftransEngine || "");
      break;
    case "deeplfree":
    case "deeplpro":
      parts.push(cfg.deeplFormality || "", cfg.deeplProEndpoint || "");
      break;
    case "microsoft":
      parts.push(cfg.microsoftRegion || "");
      break;
    case "chatgpt":
    case "azuregpt":
    case "claude":
    case "gemini":
    case "customgpt1":
    case "customgpt2":
    case "customgpt3":
      parts.push(
        cfg[`${serviceId}Endpoint`] || "",
        cfg[`${serviceId}Model`] || "",
        cfg[`${serviceId}ApiFormat`] || "",
        cfg[`${serviceId}Temperature`] || "",
        cfg[`${serviceId}ThinkingLevel`] || "",
        cfg[`${serviceId}PromptPreset`] || "",
        cfg[`${serviceId}Prompt`] || "",
        cfg.attachDocContext ? "ctx1" : "ctx0"
      );
      break;
    case "llmdict": {
      const ownSecret =
        typeof defaultServicesMod.getSecretForService === "function"
          ? defaultServicesMod.getSecretForService("llmdict", cfg)
          : String(cfg.secret_llmdict || "").trim();
      const resolvedBackingId =
        typeof defaultServicesMod.resolveLlmDictService === "function"
          ? defaultServicesMod.resolveLlmDictService(cfg, ownSecret) || ""
          : String(cfg.llmdictService || "").trim();
      const targetId = resolvedBackingId || String(cfg.llmdictService || "").trim();
      const backingSecret = targetId
        ? typeof defaultServicesMod.getSecretForService === "function"
          ? defaultServicesMod.getSecretForService(targetId, cfg)
          : String(cfg[`${SECRET_KEY_PREFIX}${targetId}`] || "").trim()
        : "";
      parts.push(
        cfg.llmdictService || "",
        resolvedBackingId,
        targetId ? cfg[`${targetId}Endpoint`] || "" : "",
        targetId ? cfg[`${targetId}Model`] || "" : "",
        targetId ? cfg[`${targetId}ApiFormat`] || "" : "",
        targetId ? cfg[`${targetId}Temperature`] || "" : "",
        targetId ? cfg[`${targetId}ThinkingLevel`] || "" : "",
        ownSecret ? "own1" : "own0",
        backingSecret ? "bak1" : "bak0",
        cfg.attachDocContext ? "ctx1" : "ctx0"
      );
      break;
    }
    default:
      break;
  }
  return parts.join("|");
}

function resolveCacheFingerprint({ service, isDict, cfg }) {
  return isDict && service !== "llmdict" ? "dict" : serviceConfigFingerprint(service, cfg);
}

function awaitWithSignal(promise, signal, onCancel) {
  if (!signal) return promise;
  if (signal.aborted) {
    onCancel?.();
    return Promise.reject(makeAbortError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      onCancel?.();
      reject(makeAbortError());
    };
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

function applyStripResult(text, cfg) {
  const res = textMod.stripResult(text, {
    stripEmptyLines: Boolean(cfg.stripEmptyLines),
    resultRegex: cfg.resultRegex || "",
  });
  return typeof res === "string" ? res : String(res?.text ?? text ?? "");
}

function hasUsableDict(res) {
  if (!res) return false;
  const d = res.dict;
  if (d && typeof d === "object") {
    if (Array.isArray(d.meanings) && d.meanings.length > 0) return true;
    if (typeof d.summaryText === "string" && d.summaryText.trim()) return true;
    if (Array.isArray(d.phrases) && d.phrases.length > 0) return true;
    if (Array.isArray(d.examples) && d.examples.length > 0) return true;
  }
  return typeof res.text === "string" && Boolean(res.text.trim());
}

function buildDictSummary(res) {
  if (res?.dict?.summaryText && String(res.dict.summaryText).trim()) {
    return String(res.dict.summaryText).trim();
  }
  if (typeof res?.text === "string" && res.text.trim()) {
    return res.text.trim();
  }
  const meanings = res?.dict?.meanings;
  if (Array.isArray(meanings) && meanings.length) {
    return meanings
      .map((m) => {
        const defs = Array.isArray(m.defs)
          ? m.defs
          : Array.isArray(m.definitions)
            ? m.definitions.map((d) => (typeof d === "string" ? d : d?.text || ""))
            : [];
        return `${m.pos ? `${m.pos} ` : ""}${defs.filter(Boolean).join("；")}`.trim();
      })
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/**
 * 核心调度与运行时引擎（支持取消、节流流式、持久化缓存/历史、多引擎并发、整篇文档翻译与单轨音频）
 */
export function createRuntime({ ctx, http, services, i18n } = {}) {
  const svc = services || defaultServicesMod;
  const listeners = new Map();
  const serviceCacheMap = new Map();
  const inFlightRequests = new Map();
  const queue = [];
  let history = [];
  let settings = normalizeSettings({}, ctx);
  let currentTask = null;
  let concatMode = false;
  let standaloneActive = false;
  let hydrated = false;
  let storageLoaded = false;
  let disposed = false;

  // 调度并发控制
  let runSeq = 0;
  let readSeq = 0;
  let activeAbortController = null;
  const columnAbortControllers = new Map();
  const activeTimers = new Set();
  let historyPersistTimer = null;

  // 单轨音频管理
  let currentAudio = null;
  let currentBlobUrl = null;

  const isZh = () => {
    if (typeof i18n?.isZh === "function") return i18n.isZh();
    try {
      return String(ctx?.i18n?.language?.() || "zh").toLowerCase().startsWith("zh");
    } catch {
      return true;
    }
  };

  const L = (key, zh, en) => {
    try {
      const v = i18n?.t?.(key);
      if (v && v !== key) return v;
    } catch {
      // 忽略并走内置回退
    }
    return isZh() ? zh : en;
  };

  const scheduleTimer = (fn, delay) => {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, delay);
    activeTimers.add(id);
    return id;
  };

  const cancelTimer = (id) => {
    if (id != null) {
      clearTimeout(id);
      activeTimers.delete(id);
    }
  };

  const resolveServiceCostTier = (serviceId) => {
    const def = typeof svc.getService === "function" ? svc.getService(serviceId) : null;
    if (!def) return 0;
    if (def.needsSecret || def.group >= 2) return 2;
    if (def.requireExternalConfig || def.group === 1) return 1;
    return 0;
  };

  const translationCache = createTranslationCache({
    ctx,
    resolveTier: resolveServiceCostTier,
    normalizeLangCode: languagesMod.normalizeLangCode,
    guessLanguage: languagesMod.guessLanguage,
    scheduleTimer,
    cancelTimer,
  });

  // ── 事件总线 ──
  const on = (event, fn) => {
    if (typeof fn !== "function") return () => {};
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) listeners.delete(event);
    };
  };

  const emit = (event, payload) => {
    if (disposed) return;
    const set = listeners.get(event);
    if (set) {
      for (const fn of [...set]) {
        try {
          fn(payload);
        } catch {
          // 单个订阅者异常不影响其它界面
        }
      }
    }
    const anySet = listeners.get("*");
    if (anySet) {
      for (const fn of [...anySet]) {
        try {
          fn(event, payload);
        } catch {
          // 忽略通配订阅异常
        }
      }
    }
    try {
      if (typeof ctx?.events?.trigger === "function") {
        ctx.events.trigger(event, payload);
      } else if (typeof ctx?.events?.emit === "function") {
        ctx.events.emit(event, payload);
      }
    } catch {
      // 忽略宿主事件总线异常
    }
  };

  // ── 持久化存储（cache & history）──
  const persistHistoryNow = async () => {
    cancelTimer(historyPersistTimer);
    historyPersistTimer = null;
    if (!ctx?.storage?.set) return;
    try {
      await ctx.storage.set(HISTORY_STORAGE_KEY, history);
    } catch {
      // 持久化失败不影响主流程
    }
  };

  const schedulePersistHistory = () => {
    if (disposed || !ctx?.storage?.set) return;
    cancelTimer(historyPersistTimer);
    historyPersistTimer = scheduleTimer(() => {
      historyPersistTimer = null;
      void persistHistoryNow();
    }, PERSIST_DEBOUNCE_MS);
  };

  const syncCachePolicy = (cfgObj = settings) => {
    translationCache.configure({
      maxSize: cfgObj.cacheSize,
      ttlDays: cfgObj.cacheTtlDays,
    });
  };

  const pruneHistory = (maxSize = settings.historySize) => {
    const limit = Math.max(0, Number(maxSize) || 0);
    if (history.length > limit) {
      history = history.slice(0, limit);
    }
  };

  const loadPersistedDataOnce = async (cfgForInit = settings) => {
    if (storageLoaded || !ctx?.storage?.get) return;
    storageLoaded = true;
    try {
      await translationCache.load({
        maxSize: cfgForInit.cacheSize,
        ttlDays: cfgForInit.cacheTtlDays,
      });
    } catch {
      // 忽略损坏的缓存
    }
    try {
      const savedHistory = await ctx.storage.get(HISTORY_STORAGE_KEY);
      if (Array.isArray(savedHistory)) {
        history = savedHistory.filter((item) => item && typeof item === "object" && typeof item.raw === "string");
        pruneHistory(settings.historySize);
      }
    } catch {
      // 忽略损坏的历史
    }
    try {
      const savedUsage = await ctx.storage.get(USAGE_STATS_STORAGE_KEY);
      if (savedUsage && typeof savedUsage === "object") {
        usageStats = normalizeUsageStats(savedUsage);
      }
    } catch {
      // 忽略损坏的统计
    }
    try {
      const sup = await ctx.storage.get("supporter");
      if (sup === true) supporterFlag = true;
    } catch {
      // 忽略
    }
    try {
      const seen = await ctx.storage.get(ONBOARDING_STORAGE_KEY);
      onboardingSeen = Boolean(seen);
    } catch {
      // 忽略
    }
  };

  let usageStats = createDefaultUsageStats(0);
  let supporterFlag = false;
  let onboardingSeen = false;
  let sponsorNudgedThisSession = false;
  let usagePersistTimer = null;

  const persistUsageNow = async () => {
    cancelTimer(usagePersistTimer);
    usagePersistTimer = null;
    if (!ctx?.storage?.set) return;
    try {
      await ctx.storage.set(USAGE_STATS_STORAGE_KEY, usageStats);
    } catch {
      // 持久化失败不影响主流程
    }
  };

  const schedulePersistUsage = () => {
    if (disposed || !ctx?.storage?.set) return;
    cancelTimer(usagePersistTimer);
    usagePersistTimer = scheduleTimer(() => {
      usagePersistTimer = null;
      void persistUsageNow();
    }, PERSIST_DEBOUNCE_MS);
  };

  const setSupporterFlag = async (val = true) => {
    supporterFlag = Boolean(val);
    if (supporterFlag) {
      usageStats.dismissedForever = true;
      schedulePersistUsage();
    }
    try {
      await ctx?.storage?.set?.("supporter", supporterFlag);
    } catch {
      // 忽略
    }
  };

  const isOnboardingSeen = () => onboardingSeen;

  const markOnboardingSeen = async () => {
    onboardingSeen = true;
    try {
      await ctx?.storage?.set?.(ONBOARDING_STORAGE_KEY, true);
    } catch {
      // 忽略
    }
  };

  const getUsageStats = () => ({
    ...usageStats,
    activeDays: [...usageStats.activeDays],
    supporter: supporterFlag,
  });

  const checkSponsorPromptEligibility = (now = Date.now()) => {
    if (supporterFlag) return { eligible: false, reason: "supporter" };
    if (settings.sponsorReminder === false) return { eligible: false, reason: "disabled" };
    if (usageStats.dismissedForever) return { eligible: false, reason: "dismissed" };
    if (usageStats.promptShownCount >= SPONSOR_MAX_LIFETIME_PROMPTS) {
      return { eligible: false, reason: "max_shown" };
    }
    if (usageStats.snoozeUntil && now < usageStats.snoozeUntil) {
      return { eligible: false, reason: "snoozed" };
    }
    if (usageStats.translationCount < usageStats.nextPromptCount) {
      return { eligible: false, reason: "count_below_threshold" };
    }
    const elapsedDays = usageStats.firstUseAt > 0 ? (now - usageStats.firstUseAt) / 86400_000 : 0;
    const activeDayCount = usageStats.activeDays.length;
    if (activeDayCount < SPONSOR_FIRST_DAYS && elapsedDays < SPONSOR_FIRST_DAYS) {
      return { eligible: false, reason: "days_below_threshold" };
    }
    return {
      eligible: true,
      translationCount: usageStats.translationCount,
      activeDays: Math.max(activeDayCount, Math.floor(elapsedDays)),
    };
  };

  const markSponsorPromptAction = async (action, now = Date.now()) => {
    if (action === "shown") {
      sponsorNudgedThisSession = true;
      usageStats.promptShownCount = Math.min(SPONSOR_MAX_LIFETIME_PROMPTS, usageStats.promptShownCount + 1);
      // 即使未点任何按钮（或页面关闭），也默认至少休眠 30 天，绝不连续打扰
      usageStats.snoozeUntil = Math.max(usageStats.snoozeUntil, now + SPONSOR_SNOOZE_DAYS * 86400_000);
      usageStats.nextPromptCount = Math.max(
        usageStats.nextPromptCount,
        usageStats.translationCount + SPONSOR_SNOOZE_EXTRA_COUNT
      );
    } else if (action === "snooze") {
      sponsorNudgedThisSession = true;
      usageStats.snoozeUntil = now + SPONSOR_SNOOZE_DAYS * 86400_000;
      usageStats.nextPromptCount = usageStats.translationCount + SPONSOR_SNOOZE_EXTRA_COUNT;
    } else if (action === "dismiss") {
      sponsorNudgedThisSession = true;
      usageStats.dismissedForever = true;
    } else if (action === "support") {
      sponsorNudgedThisSession = true;
      usageStats.dismissedForever = true;
    }
    usageStats.lastUpdatedAt = now;
    await persistUsageNow();
  };

  const recordCompletedTranslation = (now = Date.now()) => {
    if (!usageStats.firstUseAt) {
      usageStats.firstUseAt = now;
    }
    usageStats.translationCount += 1;
    const dayKey = getLocalDayKey(now);
    if (!usageStats.activeDays.includes(dayKey)) {
      usageStats.activeDays.push(dayKey);
      if (usageStats.activeDays.length > 60) {
        usageStats.activeDays = usageStats.activeDays.slice(-60);
      }
    }
    usageStats.lastUpdatedAt = now;
    schedulePersistUsage();

    if (!sponsorNudgedThisSession) {
      const check = checkSponsorPromptEligibility(now);
      if (check.eligible) {
        sponsorNudgedThisSession = true;
        emit("sponsor:nudge", {
          translationCount: check.translationCount,
          activeDays: check.activeDays,
        });
      }
    }
  };

  const recordHistory = (task) => {
    if (!task || !task.raw || !task.result || settings.historySize <= 0) return;
    const item = {
      id: genId("h"),
      raw: task.raw,
      result: task.result,
      service: task.service,
      from: task.from,
      to: task.to,
      detectedFrom: task.detectedFrom || null,
      isDict: Boolean(task.dict),
      dict: task.dict || null,
      timestamp: Date.now(),
    };
    // 合并相邻完全相同的历史记录，置顶更新时间戳
    const dupIdx = history.findIndex(
      (h) => h.raw === item.raw && h.service === item.service && h.to === item.to
    );
    if (dupIdx !== -1) {
      history.splice(dupIdx, 1);
    }
    history.unshift(item);
    pruneHistory(settings.historySize);
    schedulePersistHistory();
    emit("history", history);
  };

  const clearCache = async (opts = {}) => {
    serviceCacheMap.clear();
    await translationCache.clear(opts);
    emit("cache", translationCache.getStats());
  };

  const getCacheStats = () => translationCache.getStats();

  const pruneExpiredCache = async () => {
    const res = await translationCache.pruneExpiredNow();
    emit("cache", translationCache.getStats());
    return res;
  };

  const exportCacheJson = () => translationCache.exportJson();

  const importCacheJson = async (jsonStr) => {
    const res = await translationCache.importJson(jsonStr);
    emit("cache", translationCache.getStats());
    return res;
  };

  const flushCacheNow = async () => {
    await translationCache.persistNow();
  };

  const clearHistory = async () => {
    history = [];
    await persistHistoryNow();
    emit("history", history);
  };

  const removeHistoryItem = async (id) => {
    const before = history.length;
    history = history.filter((item) => item.id !== id);
    if (history.length !== before) {
      await persistHistoryNow();
      emit("history", history);
    }
  };

  const searchHistory = (query) => {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [...history];
    return history.filter(
      (item) =>
        String(item.raw || "").toLowerCase().includes(q) ||
        String(item.result || "").toLowerCase().includes(q) ||
        String(item.service || "").toLowerCase().includes(q)
    );
  };

  // ── 设置读写 ──
  const readSettings = async () => {
    const seq = ++readSeq;
    const next = hydrated
      ? normalizeSettings((await ctx?.settings?.get?.()) || {}, ctx)
      : await hydrateDefaultSettings(ctx);
    hydrated = true;
    await loadPersistedDataOnce(next);
    if (seq !== readSeq || disposed) return settings;
    settings = next;
    syncCachePolicy(settings);
    pruneHistory(settings.historySize);
    emit("settings", settings);
    return settings;
  };

  const saveSettings = async (patch) => {
    if (!patch || typeof patch !== "object") return settings;
    const cleanPatch = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) cleanPatch[k] = v;
    }
    if (Object.keys(cleanPatch).length === 0) return settings;
    if (typeof ctx?.settings?.set === "function") {
      await ctx.settings.set(cleanPatch);
    }
    settings = normalizeSettings({ ...settings, ...cleanPatch }, ctx);
    syncCachePolicy(settings);
    pruneHistory(settings.historySize);
    emit("settings", settings);
    return settings;
  };

  // ── 服务调用环境构造 ──
  const createServiceEnv = (cfg, depth = 0) => {
    const env = {
      http,
      crypto: cryptoMod,
      languages: languagesMod,
      text: textMod,
      cacheMap: serviceCacheMap,
      callService: async (targetId, subReq) => {
        if (depth >= 3) {
          throw new Error("Maximum nested service call depth exceeded");
        }
        const secret =
          subReq?.secret !== undefined
            ? subReq.secret
            : typeof svc.getSecretForService === "function"
              ? svc.getSecretForService(targetId, cfg)
              : cfg[`${SECRET_KEY_PREFIX}${targetId}`] || "";
        return svc.executeService(
          targetId,
          { ...subReq, secret, settings: subReq?.settings || cfg },
          createServiceEnv(cfg, depth + 1)
        );
      },
    };
    return env;
  };

  const checkServiceConfigured = (serviceId, cfg) => {
    if (typeof svc.isServiceConfigured === "function") {
      return svc.isServiceConfigured(serviceId, cfg);
    }
    const def = typeof svc.getService === "function" ? svc.getService(serviceId) : null;
    if (!def?.needsSecret) return true;
    const sec = String(cfg[`${SECRET_KEY_PREFIX}${serviceId}`] || "").trim();
    return Boolean(sec);
  };

  const checkServiceDisabled = (serviceId, cfg) => {
    if (typeof svc.isServiceDisabled === "function") {
      return svc.isServiceDisabled(serviceId, cfg);
    }
    return Array.isArray(cfg.disabledServices) && cfg.disabledServices.includes(serviceId);
  };

  const isSourceDisabled = (raw, from, cfg) => {
    const disabledStr = String(cfg.disabledLanguages || "").trim();
    if (!disabledStr) return { disabled: false, guessed: null };
    if (from && from !== "auto") {
      return {
        disabled: languagesMod.matchesDisabledLang(from, disabledStr),
        guessed: from,
      };
    }
    const guessed = languagesMod.guessLanguage(raw);
    if (guessed && languagesMod.matchesDisabledLang(guessed, disabledStr)) {
      return { disabled: true, guessed };
    }
    return { disabled: false, guessed };
  };

  // ── 核心翻译管线 ──
  const translate = async (optsOrText, legacyOpts) => {
    const opts =
      typeof optsOrText === "string"
        ? { ...(legacyOpts || {}), text: optsOrText }
        : optsOrText || {};

    const cfg = opts.overrideSettings
      ? normalizeSettings({ ...settings, ...opts.overrideSettings }, ctx)
      : settings;

    const isBatch = Array.isArray(opts.texts) && opts.texts.length > 0;
    const sourceKind = String(opts.sourceKind || "markdown").toLowerCase();
    const rawNormalized = textMod.normalizeText(opts.text ?? "", { splitChar: cfg.splitChar });
    const shouldMergeBreaks =
      !isBatch &&
      (opts.mergeLineBreaks !== undefined ? Boolean(opts.mergeLineBreaks) : Boolean(cfg.mergeLineBreaks));
    const usePdfAdapter = cfg.enablePdfAdapter !== false;
    let raw = rawNormalized;
    if (!isBatch) {
      if (sourceKind === "pdf" && usePdfAdapter && typeof textMod.optimizePdfText === "function") {
        raw = textMod.optimizePdfText(rawNormalized);
      } else if (sourceKind === "txt" && usePdfAdapter && shouldMergeBreaks && typeof textMod.optimizePlainText === "function") {
        raw = textMod.optimizePlainText(rawNormalized);
      } else if (shouldMergeBreaks && typeof textMod.mergePdfLineBreaks === "function") {
        raw = textMod.mergePdfLineBreaks(rawNormalized);
      }
    }
    const rawTexts = isBatch
      ? opts.texts.map((item) => textMod.normalizeText(item ?? "", { splitChar: cfg.splitChar }))
      : null;

    const from = opts.from
      ? languagesMod.normalizeLangCode(opts.from)
      : languagesMod.normalizeLangCode(cfg.sourceLanguage || "auto");
    const rawTo = opts.to
      ? languagesMod.normalizeLangCode(opts.to)
      : languagesMod.normalizeLangCode(cfg.targetLanguage || "zh-Hans");
    let to = rawTo === "auto" ? cfg.targetLanguage || "zh-Hans" : rawTo;
    const primarySvcId = opts.service || cfg.translateService || DEFAULT_SETTINGS.translateService;

    if (!raw && (!rawTexts || rawTexts.every((t) => !t))) {
      return {
        status: "skipped",
        skipped: true,
        skipReason: "empty",
        text: "",
        texts: isBatch ? [] : undefined,
        dict: null,
        service: primarySvcId,
        requestedService: primarySvcId,
        from,
        to,
        detectedFrom: null,
        fallbackUsed: false,
        fromCache: false,
      };
    }

    // 自动划词模式：严格执行禁用语言检查（手动翻译 auto=false 绝不拦截）
    if (opts.auto === true) {
      const checkText = raw || (rawTexts ? rawTexts.join(" ") : "");
      const { disabled, guessed } = isSourceDisabled(checkText, from, cfg);
      if (disabled) {
        return {
          status: "skipped",
          skipped: true,
          skipReason: "disabled_language",
          text: "",
          texts: isBatch ? [] : undefined,
          dict: null,
          service: primarySvcId,
          requestedService: primarySvcId,
          from,
          to,
          detectedFrom: guessed || null,
          fallbackUsed: false,
          fromCache: false,
        };
      }
    }

    // 智能第二目标语言自动互译：源语言为 auto、未禁用且推断原文与目标语同主语种时自动翻转（如中↔英）
    if (from === "auto" && !opts.explicitTo && cfg.secondTargetLanguage) {
      const probeText = raw || (rawTexts ? rawTexts.join(" ") : "");
      const guessedSrc = languagesMod.guessLanguage(probeText);
      const guessedPrimary = guessedSrc ? String(guessedSrc).split("-")[0].toLowerCase() : "";
      const toPrimary = String(to || "").split("-")[0].toLowerCase();
      const secondPrimary = String(cfg.secondTargetLanguage || "").split("-")[0].toLowerCase();
      if (guessedPrimary && toPrimary && guessedPrimary === toPrimary && secondPrimary && secondPrimary !== toPrimary) {
        to = cfg.secondTargetLanguage;
      }
    }

    if (opts.signal?.aborted) {
      throw makeAbortError();
    }

    // 构造候选执行链：单词优先词典 -> 主翻译服务 -> 备用链
    const candidates = [];
    const seenIds = new Set();
    const primaryDef = typeof svc.getService === "function" ? svc.getService(primarySvcId) : null;
    const explicitDictOnly = Boolean(opts.dictOnly) || (Boolean(opts.service) && primaryDef?.type === "word");
    const singleWord =
      !isBatch && opts.allowDict !== false && cfg.enableDict
        ? textMod.extractSingleWord(raw)
        : null;

    if (explicitDictOnly || singleWord) {
      const dictId =
        opts.dictService ||
        (Boolean(opts.service) && primaryDef?.type === "word" ? primarySvcId : cfg.dictService);
      if (dictId && !seenIds.has(dictId)) {
        seenIds.add(dictId);
        candidates.push({
          id: dictId,
          isDict: true,
          word: singleWord || raw,
          explicit: Boolean(opts.dictService || explicitDictOnly),
        });
      }
    }

    if (!explicitDictOnly) {
      const sentenceChain = [primarySvcId];
      if (opts.allowFallback !== false) {
        for (const fb of cfg.fallbackServices || []) {
          if (fb && !sentenceChain.includes(fb)) sentenceChain.push(fb);
        }
      }
      for (const id of sentenceChain) {
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        const candDef = typeof svc.getService === "function" ? svc.getService(id) : null;
        candidates.push({
          id,
          isDict: candDef?.type === "word",
          word: candDef?.type === "word" ? (singleWord || raw) : undefined,
          explicit: id === primarySvcId && Boolean(opts.service),
        });
      }
    }

    const defaultProtectForSource =
      sourceKind === "pdf" || sourceKind === "txt" ? false : Boolean(cfg.protectMarkdown);
    const useProtect =
      opts.protectMarkdown !== undefined ? Boolean(opts.protectMarkdown) : defaultProtectForSource;
    const env = createServiceEnv(cfg);
    const errors = [];
    let skippedUnconfiguredCount = 0;

    for (const cand of candidates) {
      if (opts.signal?.aborted) {
        throw makeAbortError();
      }

      const def = typeof svc.getService === "function" ? svc.getService(cand.id) : null;
      if (typeof svc.getService === "function" && !def) {
        errors.push({ service: cand.id, message: `Unknown service: ${cand.id}` });
        continue;
      }

      // 停用检查（显式单服务强制调用时允许测试）
      if (!opts.forceUnconfigured && !cand.explicit && checkServiceDisabled(cand.id, cfg)) {
        continue;
      }

      // 未配置密钥前置短路，避免无意义 401/403 网络请求
      if (!opts.forceUnconfigured && !checkServiceConfigured(cand.id, cfg)) {
        skippedUnconfiguredCount++;
        errors.push({
          service: cand.id,
          message: L(
            "err.unconfigured",
            `服务「${cand.id}」尚未配置密钥，已自动跳过`,
            `Service "${cand.id}" requires an API key and was skipped`
          ),
        });
        continue;
      }

      // 长效缓存指纹与查询（支持单句、词典、以及批量数组按句局部命中）
      const cacheFp = resolveCacheFingerprint({
        service: cand.id,
        isDict: cand.isDict,
        cfg,
      });
      const cacheRaw = cand.isDict ? cand.word : raw;
      const canReadCache = !opts.noCache && cfg.cacheSize > 0;
      const canWriteCache = !opts.skipCacheWrite && cfg.cacheSize > 0;

      if (!isBatch && canReadCache) {
        const hit = translationCache.get({
          service: cand.id,
          isDict: cand.isDict,
          from,
          to,
          fp: cacheFp,
          raw: cacheRaw,
        });
        if (hit) {
          return {
            status: "done",
            skipped: false,
            text: hit.text || "",
            dict: hit.dict || null,
            service: cand.id,
            requestedService: primarySvcId,
            from,
            to,
            detectedFrom: hit.detectedFrom || null,
            fallbackUsed: !cand.isDict && cand.id !== primarySvcId,
            fromCache: true,
            cacheHitCount: hit.hitCount || 1,
            isDict: Boolean(hit.dict),
          };
        }
      }

      // 批量数组按句级缓存查表：全命中直接 0 请求返回；部分命中仅发送未命中句给 API！
      let batchCachedTexts = null;
      let batchMissIndices = null;
      let batchDetectedFrom = null;
      let batchCacheHits = 0;

      if (isBatch && !cand.isDict && rawTexts && canReadCache) {
        batchCachedTexts = new Array(rawTexts.length);
        batchMissIndices = [];
        for (let i = 0; i < rawTexts.length; i++) {
          const segRaw = rawTexts[i];
          if (!segRaw) {
            batchCachedTexts[i] = "";
            continue;
          }
          const segHit = translationCache.get({
            service: cand.id,
            isDict: false,
            from,
            to,
            fp: cacheFp,
            raw: segRaw,
          });
          if (segHit) {
            batchCachedTexts[i] = segHit.text || "";
            batchCacheHits++;
            if (!batchDetectedFrom && segHit.detectedFrom) {
              batchDetectedFrom = segHit.detectedFrom;
            }
          } else {
            batchMissIndices.push(i);
          }
        }
        if (batchMissIndices.length === 0) {
          return {
            status: "done",
            skipped: false,
            text: batchCachedTexts.join("\n"),
            texts: batchCachedTexts,
            dict: null,
            service: cand.id,
            requestedService: primarySvcId,
            from,
            to,
            detectedFrom: batchDetectedFrom,
            fallbackUsed: cand.id !== primarySvcId,
            fromCache: true,
            cacheHits: batchCacheHits,
            isDict: false,
          };
        }
      }

      // Markdown / LaTeX 语法保护（仅用于句子翻译，不用于单词词典）
      const activeBatchRawList =
        isBatch && !cand.isDict && rawTexts
          ? batchMissIndices
            ? batchMissIndices.map((idx) => rawTexts[idx])
            : rawTexts
          : null;

      let payloadText = cand.isDict ? cand.word : raw;
      let payloadTexts = activeBatchRawList;
      let singleTokens = null;
      let batchTokens = null;

      if (!cand.isDict && useProtect) {
        if (isBatch && activeBatchRawList) {
          batchTokens = [];
          payloadTexts = activeBatchRawList.map((seg) => {
            const p = textMod.protectMarkdown(seg);
            batchTokens.push(p.tokens);
            return p.text;
          });
          payloadText = payloadTexts.join("\n");
        } else {
          const p = textMod.protectMarkdown(raw);
          payloadText = p.text;
          singleTokens = p.tokens;
        }
      } else if (isBatch && !cand.isDict && activeBatchRawList) {
        payloadText = activeBatchRawList.join("\n");
      }

      const secret =
        typeof svc.getSecretForService === "function"
          ? svc.getSecretForService(cand.id, cfg)
          : String(cfg[`${SECRET_KEY_PREFIX}${cand.id}`] || "").trim();

      const wrappedOnStream =
        !cand.isDict && !isBatch && cfg.llmStream && typeof opts.onStream === "function"
          ? (partialText) => {
              if (opts.signal?.aborted) return;
              const restored = singleTokens
                ? textMod.restoreMarkdown(String(partialText ?? ""), singleTokens)
                : String(partialText ?? "");
              opts.onStream(restored);
            }
          : undefined;

      // 相同非流式在途请求并发合并（避免连点或双界面重复消耗 API）
      const canCoalesce =
        !isBatch &&
        !opts.noCache &&
        !opts.overrideSettings &&
        !wrappedOnStream &&
        !(cfg.attachDocContext && opts.docContext) &&
        cfg.cacheSize > 0;
      const inFlightKey = canCoalesce
        ? buildCacheKey({
            service: cand.id,
            isDict: cand.isDict,
            from,
            to,
            fp: cacheFp,
            normRaw: normalizeCacheText(cacheRaw),
          })
        : null;

      try {
        let res;
        if (inFlightKey && inFlightRequests.has(inFlightKey)) {
          const shared = inFlightRequests.get(inFlightKey);
          shared.waiters++;
          res = await awaitWithSignal(shared.promise, opts.signal, () => {
            shared.waiters--;
            if (shared.waiters <= 0) {
              try {
                shared.ac.abort();
              } catch {
                // ignore
              }
            }
          });
        } else if (inFlightKey) {
          const sharedAc = new AbortController();
          const sharedReq = {
            text: payloadText,
            texts: undefined,
            from,
            to,
            secret,
            settings: cfg,
            signal: sharedAc.signal,
            onStream: undefined,
            docContext: cfg.attachDocContext ? opts.docContext : undefined,
          };
          const sharedPromise = Promise.resolve().then(() => svc.executeService(cand.id, sharedReq, env));
          const shared = { promise: sharedPromise, ac: sharedAc, waiters: 1 };
          inFlightRequests.set(inFlightKey, shared);
          sharedPromise.finally(() => {
            if (inFlightRequests.get(inFlightKey) === shared) {
              inFlightRequests.delete(inFlightKey);
            }
          }).catch(() => {});
          res = await awaitWithSignal(sharedPromise, opts.signal, () => {
            shared.waiters--;
            if (shared.waiters <= 0) {
              try {
                shared.ac.abort();
              } catch {
                // ignore
              }
            }
          });
        } else {
          const req = {
            text: payloadText,
            texts: isBatch && !cand.isDict ? payloadTexts : undefined,
            from,
            to,
            secret,
            settings: cfg,
            signal: opts.signal,
            onStream: wrappedOnStream,
            docContext: cfg.attachDocContext ? opts.docContext : undefined,
          };
          res = await svc.executeService(cand.id, req, env);
        }

        if (opts.signal?.aborted) {
          throw makeAbortError();
        }

        if (cand.isDict) {
          // 词典无有效释义时无缝降级到句子翻译链
          if (!hasUsableDict(res)) {
            errors.push({
              service: cand.id,
              message: L("err.noDict", "词典未查到结果", "No dictionary entry found"),
            });
            continue;
          }
          const summary = buildDictSummary(res);
          const out = {
            status: "done",
            skipped: false,
            text: summary,
            dict: res.dict || null,
            service: cand.id,
            requestedService: primarySvcId,
            from,
            to,
            detectedFrom: res.detectedFrom || null,
            fallbackUsed: false,
            fromCache: false,
            isDict: Boolean(res.dict),
          };
          if (canWriteCache) {
            translationCache.set({
              service: cand.id,
              isDict: true,
              from,
              to,
              fp: cacheFp,
              raw: cacheRaw,
              text: out.text,
              dict: out.dict,
              detectedFrom: out.detectedFrom,
            });
          }
          return out;
        }

        // 句子翻译后处理
        let finalText = "";
        let finalTexts;
        if (isBatch && Array.isArray(res?.texts)) {
          const translatedSlice = res.texts.map((item, idx) => {
            const restored = batchTokens?.[idx]
              ? textMod.restoreMarkdown(String(item ?? ""), batchTokens[idx])
              : String(item ?? "");
            return applyStripResult(restored, cfg);
          });
          if (batchMissIndices && batchCachedTexts) {
            if (translatedSlice.length !== batchMissIndices.length) {
              throw new Error(L("err.batchMismatch", "批量翻译返回句数不匹配", "Batch translation count mismatch"));
            }
            for (let j = 0; j < batchMissIndices.length; j++) {
              const origIdx = batchMissIndices[j];
              batchCachedTexts[origIdx] = translatedSlice[j];
              if (canWriteCache && rawTexts[origIdx] && translatedSlice[j]) {
                translationCache.set({
                  service: cand.id,
                  isDict: false,
                  from,
                  to,
                  fp: cacheFp,
                  raw: rawTexts[origIdx],
                  text: translatedSlice[j],
                  dict: null,
                  detectedFrom: res?.detectedFrom || batchDetectedFrom || null,
                });
              }
            }
            finalTexts = batchCachedTexts;
          } else {
            finalTexts = translatedSlice;
            if (canWriteCache && rawTexts && finalTexts.length === rawTexts.length) {
              for (let i = 0; i < rawTexts.length; i++) {
                if (rawTexts[i] && finalTexts[i]) {
                  translationCache.set({
                    service: cand.id,
                    isDict: false,
                    from,
                    to,
                    fp: cacheFp,
                    raw: rawTexts[i],
                    text: finalTexts[i],
                    dict: null,
                    detectedFrom: res?.detectedFrom || null,
                  });
                }
              }
            }
          }
          finalText = finalTexts.join("\n");
        } else {
          if (isBatch && batchMissIndices && batchCachedTexts) {
            throw new Error(L("err.batchMismatch", "批量翻译未返回逐句数组", "Batch translation did not return texts array"));
          }
          const rawTranslated = String(res?.text ?? "");
          const restored = singleTokens
            ? textMod.restoreMarkdown(rawTranslated, singleTokens)
            : rawTranslated;
          finalText = applyStripResult(restored, cfg);
        }

        if (!isBatch && !finalText.trim() && def?.allowEmptyResult !== true) {
          throw new Error(L("err.empty", "译文为空", "Empty translation result"));
        }

        // 若为自动划词且服务端识别源语命中禁用语言，则返回 skipped
        if (
          opts.auto === true &&
          from === "auto" &&
          res?.detectedFrom &&
          cfg.disabledLanguages &&
          languagesMod.matchesDisabledLang(res.detectedFrom, cfg.disabledLanguages)
        ) {
          return {
            status: "skipped",
            skipped: true,
            skipReason: "disabled_language",
            text: "",
            texts: isBatch ? [] : undefined,
            dict: null,
            service: cand.id,
            requestedService: primarySvcId,
            from,
            to,
            detectedFrom: res.detectedFrom,
            fallbackUsed: false,
            fromCache: false,
          };
        }

        const out = {
          status: "done",
          skipped: false,
          text: finalText,
          texts: finalTexts,
          dict: null,
          service: cand.id,
          requestedService: primarySvcId,
          from,
          to,
          detectedFrom: res?.detectedFrom || batchDetectedFrom || null,
          fallbackUsed: cand.id !== primarySvcId,
          fromCache: false,
          cacheHits: isBatch ? batchCacheHits : 0,
          isDict: false,
        };

        if (!isBatch && canWriteCache) {
          translationCache.set({
            service: cand.id,
            isDict: false,
            from,
            to,
            fp: cacheFp,
            raw: cacheRaw,
            text: out.text,
            dict: null,
            detectedFrom: out.detectedFrom,
          });
        }
        return out;
      } catch (err) {
        if (isAbortError(err, opts.signal)) {
          throw makeAbortError();
        }
        // 用户拒绝网络授权：立即终止，绝不尝试任何备用服务！
        if (isPermissionDeniedError(err)) {
          throw err;
        }
        errors.push({
          service: cand.id,
          message: err?.message || String(err),
        });
      }
    }

    if (errors.length === 0) {
      throw new Error(L("err.noService", "没有可用的翻译服务，请检查停用列表或密钥配置", "No available translation service"));
    }
    if (skippedUnconfiguredCount === candidates.length) {
      throw new Error(
        L(
          "err.allUnconfigured",
          "所选翻译服务及备用服务均未配置密钥，请在插件设置中填写 API Key 或切换免密钥服务",
          "Selected service and fallbacks are missing API keys. Configure a key in settings or switch to a free service."
        )
      );
    }
    if (errors.length === 1) {
      throw new Error(errors[0].message);
    }
    const detail = errors.map((e) => `[${e.service}] ${e.message}`).join(" | ");
    throw new Error(detail);
  };

  // ── 音频与系统 TTS 管理 ──
  const stopAudio = () => {
    if (currentAudio) {
      try {
        currentAudio.pause();
        currentAudio.src = "";
      } catch {
        // 忽略音频停止异常
      }
      currentAudio = null;
    }
    if (currentBlobUrl) {
      try {
        URL.revokeObjectURL(currentBlobUrl);
      } catch {
        // 忽略 URL 释放异常
      }
      currentBlobUrl = null;
    }
    try {
      if (typeof globalThis.window !== "undefined" && globalThis.window.speechSynthesis) {
        globalThis.window.speechSynthesis.cancel();
      }
    } catch {
      // 忽略 TTS 取消异常
    }
  };

  const playAudio = async (url) => {
    const validUrl = normalizeAudioUrl(url);
    stopAudio();

    if (typeof globalThis.Audio === "undefined") {
      throw new Error(L("err.audioUnsupported", "当前环境不支持音频播放", "Audio playback is not supported in this environment"));
    }

    let playSrc = validUrl;
    let blobUrl = null;

    if (typeof http?.fetchAudioBytes === "function") {
      const { bytes, mime } = await http.fetchAudioBytes(validUrl);
      if (disposed) return;
      const blob = new Blob([bytes], { type: mime || "audio/mpeg" });
      blobUrl = URL.createObjectURL(blob);
      playSrc = blobUrl;
      currentBlobUrl = blobUrl;
    } else if (validUrl.startsWith("http://")) {
      throw new Error(L("err.httpAudioCsp", "安全策略限制直接播放 HTTP 音频，请通过音频代理加载", "HTTP audio requires bytes proxy due to CSP"));
    }

    const audio = new globalThis.Audio(playSrc);
    currentAudio = audio;

    const cleanup = () => {
      if (currentAudio === audio) currentAudio = null;
      if (blobUrl && currentBlobUrl === blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // 忽略释放异常
        }
        currentBlobUrl = null;
      }
    };

    audio.addEventListener?.("ended", cleanup, { once: true });
    audio.addEventListener?.("error", cleanup, { once: true });

    try {
      await audio.play();
    } catch (err) {
      cleanup();
      throw err;
    }
  };

  const speakText = (text, lang) => {
    const clean = String(text || "").trim();
    if (!clean) return Promise.resolve();
    stopAudio();

    const win = typeof globalThis.window !== "undefined" ? globalThis.window : null;
    if (!win?.speechSynthesis || typeof globalThis.SpeechSynthesisUtterance === "undefined") {
      return Promise.reject(
        new Error(L("err.ttsUnsupported", "当前环境不支持系统语音朗读", "Speech synthesis is not supported"))
      );
    }

    return new Promise((resolve, reject) => {
      try {
        const utter = new globalThis.SpeechSynthesisUtterance(clean);
        const mapped = mapSpeechLang(lang);
        if (mapped) utter.lang = mapped;
        utter.onend = () => resolve();
        utter.onerror = (ev) => {
          const code = ev?.error || "";
          if (code === "canceled" || code === "interrupted") {
            resolve();
          } else {
            reject(new Error(code || L("err.ttsFailed", "语音朗读失败", "Speech synthesis failed")));
          }
        };
        win.speechSynthesis.speak(utter);
      } catch (err) {
        reject(err);
      }
    });
  };

  const maybeAutoPlayDict = (task) => {
    if (!settings.showPlayBtn || !settings.autoPlay) return;
    const phonetics = task?.dict?.phonetics;
    if (!Array.isArray(phonetics)) return;
    const first = phonetics.find((p) => p && typeof p.audio === "string" && p.audio.trim());
    if (first?.audio) {
      void playAudio(first.audio).catch(() => {});
    }
  };

  // ── 取消活跃任务 ──
  const cancelActiveTask = () => {
    runSeq++;
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {
        // 忽略 abort 异常
      }
      activeAbortController = null;
    }
    for (const ac of columnAbortControllers.values()) {
      try {
        ac.abort();
      } catch {
        // 忽略
      }
    }
    columnAbortControllers.clear();

    if (currentTask && (currentTask.status === "loading" || currentTask.status === "streaming")) {
      currentTask.status = "cancelled";
      currentTask.finishedAt = Date.now();
      emit("task", currentTask);
    }
  };

  // ── 独立窗口单列翻译 ──
  const translateColumn = async (task, serviceId, opts = {}) => {
    if (!task || !task.raw || !serviceId) return null;
    if (!Array.isArray(task.extraTasks)) task.extraTasks = [];

    let sub =
      typeof opts.columnIndex === "number" && task.extraTasks[opts.columnIndex]
        ? task.extraTasks[opts.columnIndex]
        : task.extraTasks.find((s) => s.service === serviceId || s.requestedService === serviceId);

    if (!sub) {
      sub = {
        id: genId("sub"),
        service: serviceId,
        requestedService: serviceId,
        status: "idle",
        result: "",
        dict: null,
        detectedFrom: null,
        fromCache: false,
        fallbackUsed: false,
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      };
      task.extraTasks.push(sub);
    } else {
      sub.service = serviceId;
      sub.requestedService = serviceId;
    }

    // 取消同一列的前序未完成请求
    const prevColAc = columnAbortControllers.get(sub.id);
    if (prevColAc) {
      try {
        prevColAc.abort();
      } catch {
        // 忽略
      }
    }
    const colAc = new AbortController();
    columnAbortControllers.set(sub.id, colAc);

    // 若外部传入父级 signal，则联动中止
    const onParentAbort = () => colAc.abort();
    opts.signal?.addEventListener?.("abort", onParentAbort, { once: true });

    sub.status = "loading";
    sub.error = null;
    sub.result = "";
    sub.dict = null;
    sub.fromCache = false;
    sub.startedAt = Date.now();
    sub.finishedAt = null;
    emit("column", { task, sub });
    emit("task", task);

    let lastEmit = 0;
    let streamTimer = null;
    let pendingText = null;

    const flushColStream = () => {
      streamTimer = null;
      if (pendingText === null || colAc.signal.aborted || disposed) return;
      sub.status = "streaming";
      sub.result = pendingText;
      pendingText = null;
      lastEmit = Date.now();
      emit("column", { task, sub });
      emit("task", task);
    };

    const onStream = (partial) => {
      if (colAc.signal.aborted || disposed) return;
      pendingText = partial;
      const elapsed = Date.now() - lastEmit;
      if (elapsed >= STREAM_THROTTLE_MS) {
        cancelTimer(streamTimer);
        streamTimer = null;
        flushColStream();
      } else if (!streamTimer) {
        streamTimer = scheduleTimer(flushColStream, STREAM_THROTTLE_MS - elapsed);
      }
    };

    try {
      const r = await translate({
        text: task.raw,
        from: opts.from ?? task.from,
        to: opts.to ?? task.to,
        service: serviceId,
        sourceKind: task.sourceKind,
        auto: false,
        allowDict: opts.allowDict ?? false,
        allowFallback: false,
        noCache: Boolean(opts.noCache),
        docContext: task.docContext,
        signal: colAc.signal,
        onStream,
      });

      if (colAc.signal.aborted) {
        sub.status = "cancelled";
      } else if (r.skipped) {
        sub.status = "skipped";
        sub.result = "";
      } else {
        sub.status = "done";
        sub.result = r.text || "";
        sub.dict = r.dict || null;
        sub.service = r.service || serviceId;
        sub.detectedFrom = r.detectedFrom || null;
        sub.fromCache = Boolean(r.fromCache);
        sub.fallbackUsed = Boolean(r.fallbackUsed);
      }
    } catch (err) {
      if (isAbortError(err, colAc.signal)) {
        sub.status = "cancelled";
      } else {
        sub.status = "error";
        sub.error = err?.message || String(err);
      }
    } finally {
      cancelTimer(streamTimer);
      opts.signal?.removeEventListener?.("abort", onParentAbort);
      if (columnAbortControllers.get(sub.id) === colAc) {
        columnAbortControllers.delete(sub.id);
      }
      sub.finishedAt = Date.now();
      emit("column", { task, sub });
      emit("task", task);
    }

    return sub;
  };

  // ── 内部任务执行器 ──
  const executeTask = async (task, { noCache = false, runExtra = false, extraServices = null } = {}) => {
    const seq = ++runSeq;
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {
        // 忽略
      }
    }
    const ac = new AbortController();
    activeAbortController = ac;
    const signal = ac.signal;

    task.status = "loading";
    task.error = null;
    task.skipReason = null;
    task.partialErrors = [];
    task.finishedAt = null;
    emit("task", task);

    // 多引擎并发任务仅在显式传 runExtra === true 时触发（避免常规划词在独立窗口打开时白耗多列 API 额度）
    const extraList =
      runExtra === true
        ? Array.isArray(extraServices) && extraServices.length
          ? extraServices
          : settings.extraServices || []
        : [];
    let extraPromise = null;

    const launchExtrasIfNeeded = () => {
      if (!extraList.length || signal.aborted || seq !== runSeq || currentTask !== task) return;
      task.extraTasks = extraList.map((sid) => ({
        id: genId("sub"),
        service: sid,
        requestedService: sid,
        status: "loading",
        result: "",
        dict: null,
        detectedFrom: null,
        fromCache: false,
        fallbackUsed: false,
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      }));
      extraPromise = Promise.allSettled(
        extraList.map((sid, idx) =>
          translateColumn(task, sid, { columnIndex: idx, noCache, signal })
        )
      );
    };

    let lastStreamEmit = 0;
    let streamTimer = null;
    let pendingStreamText = null;

    const flushStream = () => {
      streamTimer = null;
      if (pendingStreamText === null || seq !== runSeq || currentTask !== task || signal.aborted) {
        return;
      }
      task.status = "streaming";
      task.result = pendingStreamText;
      pendingStreamText = null;
      lastStreamEmit = Date.now();
      emit("task", task);
    };

    const onStream = (partialText) => {
      if (seq !== runSeq || currentTask !== task || signal.aborted) return;
      pendingStreamText = partialText;
      const elapsed = Date.now() - lastStreamEmit;
      if (elapsed >= STREAM_THROTTLE_MS) {
        cancelTimer(streamTimer);
        streamTimer = null;
        flushStream();
      } else if (!streamTimer) {
        streamTimer = scheduleTimer(flushStream, STREAM_THROTTLE_MS - elapsed);
      }
    };

    try {
      // 自动划词前置禁用语言判定（避免启动无意义的逐句/并发任务）
      if (task.auto === true) {
        const { disabled, guessed } = isSourceDisabled(task.raw, task.from, settings);
        if (disabled) {
          task.status = "skipped";
          task.skipReason = "disabled_language";
          task.detectedFrom = guessed || null;
          task.finishedAt = Date.now();
          emit("task", task);
          return task;
        }
      }

      if (extraList.length) {
        launchExtrasIfNeeded();
      }

      if (task.bySentence) {
        const segments = textMod.splitSentences(task.raw);
        if (!segments.length) {
          task.status = "skipped";
          task.finishedAt = Date.now();
          emit("task", task);
          return task;
        }

        const primaryDef =
          typeof svc.getService === "function" ? svc.getService(task.requestedService) : null;
        let batchSucceeded = false;

        // 支持批量数组的服务（如 Bing）：一次请求完成全部句子，保留精确 sep
        if (
          primaryDef?.supportsBatch &&
          segments.length > 1 &&
          checkServiceConfigured(task.requestedService, settings) &&
          !checkServiceDisabled(task.requestedService, settings)
        ) {
          try {
            const batchRes = await translate({
              text: task.raw,
              texts: segments.map((s) => s.text),
              from: task.from,
              to: task.to,
              service: task.requestedService,
              auto: false,
              allowDict: false,
              noCache,
              docContext: task.docContext,
              signal,
            });
            if (seq !== runSeq || currentTask !== task || signal.aborted) return task;
            if (Array.isArray(batchRes.texts) && batchRes.texts.length === segments.length) {
              task.pairs = segments.map((seg, idx) => ({
                src: seg.text,
                dst: batchRes.texts[idx] ?? "",
                sep: seg.sep ?? "",
                status: "done",
              }));
              task.result = task.pairs.map((p) => (p.dst || "") + (p.sep || "")).join("");
              task.service = batchRes.service || task.requestedService;
              task.detectedFrom = batchRes.detectedFrom || null;
              task.fallbackUsed = Boolean(batchRes.fallbackUsed);
              task.fromCache = Boolean(batchRes.fromCache);
              task.cacheHitCount = batchRes.cacheHits || 0;
              task.status = "done";
              task.mode = "bySentence";
              batchSucceeded = true;
            }
          } catch (batchErr) {
            if (isAbortError(batchErr, signal) || isPermissionDeniedError(batchErr)) {
              throw batchErr;
            }
            // 批量失败则平滑回退到逐句模式，保证部分句子仍可产出译文
          }
        }

        if (!batchSucceeded) {
          task.pairs = segments.map((seg) => ({
            src: seg.text,
            dst: "",
            sep: seg.sep ?? "",
            status: "pending",
          }));
          let lastPairEmit = 0;
          const emitProgress = (force = false) => {
            if (seq !== runSeq || currentTask !== task || signal.aborted) return;
            const now = Date.now();
            if (force || now - lastPairEmit >= STREAM_THROTTLE_MS) {
              lastPairEmit = now;
              emit("task", task);
            }
          };

          let seqCacheHits = 0;
          for (let i = 0; i < segments.length; i++) {
            if (seq !== runSeq || currentTask !== task || signal.aborted) return task;
            const pair = task.pairs[i];
            pair.status = "loading";
            try {
              const r = await translate({
                text: pair.src,
                from: task.from,
                to: task.to,
                service: task.requestedService,
                auto: false,
                allowDict: false,
                noCache,
                docContext: task.docContext,
                signal,
              });
              if (seq !== runSeq || currentTask !== task || signal.aborted) return task;
              pair.dst = r.skipped ? "" : r.text || "";
              pair.status = "done";
              if (r.fromCache) seqCacheHits++;
              task.service = r.service || task.service;
              if (!task.detectedFrom && r.detectedFrom) task.detectedFrom = r.detectedFrom;
              if (r.fallbackUsed) task.fallbackUsed = true;
            } catch (err) {
              if (isAbortError(err, signal)) throw err;
              if (isPermissionDeniedError(err)) throw err;
              const msg = err?.message || String(err);
              pair.dst = "";
              pair.status = "error";
              pair.error = msg;
              task.partialErrors.push({ index: i, src: pair.src, error: msg });
            }
            emitProgress();
          }

          if (seq !== runSeq || currentTask !== task || signal.aborted) return task;
          task.result = task.pairs.map((p) => (p.dst || "") + (p.sep || "")).join("");
          task.mode = "bySentence";
          task.fromCache = segments.length > 0 && seqCacheHits === segments.length;
          task.cacheHitCount = seqCacheHits;
          const failedCount = task.partialErrors.length;
          if (failedCount === task.pairs.length) {
            task.status = "error";
            task.error =
              task.partialErrors[0]?.error ||
              L("err.allSentencesFailed", "全部句子翻译失败", "All sentences failed to translate");
          } else {
            task.status = "done";
            if (failedCount > 0) {
              const firstMsg = task.partialErrors[0]?.error || "";
              task.error = isZh()
                ? `${failedCount} 句翻译失败${firstMsg ? `：${firstMsg}` : ""}`
                : `${failedCount} sentence(s) failed${firstMsg ? `: ${firstMsg}` : ""}`;
            }
          }
        }
      } else {
        // 标准 / 单词词典模式
        const r = await translate({
          text: task.raw,
          from: task.from,
          to: task.to,
          service: task.requestedService,
          dictService: task.dictService,
          sourceKind: task.sourceKind,
          auto: task.auto,
          allowDict: task.allowDict,
          noCache,
          docContext: task.docContext,
          signal,
          onStream,
        });

        if (seq !== runSeq || currentTask !== task || signal.aborted) return task;

        if (r.skipped) {
          task.status = "skipped";
          task.skipReason = r.skipReason || "disabled_language";
          task.detectedFrom = r.detectedFrom || null;
          task.result = "";
          task.dict = null;
        } else {
          task.status = "done";
          task.result = r.text || "";
          task.dict = r.dict || null;
          task.service = r.service || task.requestedService;
          task.detectedFrom = r.detectedFrom || null;
          if (r.to) task.to = r.to;
          task.fallbackUsed = Boolean(r.fallbackUsed);
          task.fromCache = Boolean(r.fromCache);
          task.cacheHitCount = r.cacheHitCount || 0;
          task.mode = r.dict ? "dict" : "sentence";
        }
      }

      if (task.status === "done" && task.result) {
        recordHistory(task);
        recordCompletedTranslation();
        if (task.dict) {
          maybeAutoPlayDict(task);
        }
      }
    } catch (err) {
      if (seq !== runSeq || currentTask !== task) return task;
      if (isAbortError(err, signal)) {
        task.status = "cancelled";
      } else {
        task.status = "error";
        task.error = err?.message || String(err);
      }
    } finally {
      cancelTimer(streamTimer);
      if (activeAbortController === ac) {
        activeAbortController = null;
      }
      if (seq === runSeq && currentTask === task) {
        task.finishedAt = Date.now();
        emit("task", task);
      }
    }

    if (extraPromise) {
      await extraPromise;
    }
    return task;
  };

  // ── 创建/拼接任务入口 ──
  const startTask = async (optsOrText, legacyOpts) => {
    const o =
      typeof optsOrText === "string"
        ? { ...(legacyOpts || {}), text: optsOrText }
        : optsOrText || {};

    const originalRaw = String(o.text ?? "");
    const sourceKind = String(o.sourceKind || "markdown").toLowerCase();
    let raw = textMod.normalizeText(originalRaw, { splitChar: settings.splitChar });
    if (sourceKind === "pdf" && settings.enablePdfAdapter !== false && typeof textMod.optimizePdfText === "function") {
      raw = textMod.optimizePdfText(raw);
    } else if (sourceKind === "txt" && settings.enablePdfAdapter !== false && settings.mergeLineBreaks !== false && typeof textMod.optimizePlainText === "function") {
      raw = textMod.optimizePlainText(raw);
    }
    if (!raw) return null;

    const isAutoTrigger = Boolean(o.auto);
    const useConcat = Boolean(o.concat || concatMode);
    const shouldRun = o.waitOnly
      ? false
      : o.runNow !== undefined
        ? Boolean(o.runNow)
        : isAutoTrigger
          ? Boolean(settings.autoTranslate)
          : true;

    const from = o.from
      ? languagesMod.normalizeLangCode(o.from)
      : languagesMod.normalizeLangCode(settings.sourceLanguage || "auto");
    const to = o.to
      ? languagesMod.normalizeLangCode(o.to)
      : languagesMod.normalizeLangCode(settings.targetLanguage || "zh-Hans");
    const requestedService = o.service || settings.translateService;
    const bySentence = Boolean(o.bySentence ?? o.sentenceMode);

    let task;
    if (useConcat && currentTask && currentTask.raw) {
      // 拼接模式：先中止旧请求并递增 runSeq，防止旧响应覆写新文本！
      runSeq++;
      if (activeAbortController) {
        try {
          activeAbortController.abort();
        } catch {
          // 忽略
        }
        activeAbortController = null;
      }
      task = currentTask;
      task.raw = textMod.smartJoinConcat(task.raw, raw);
      task.originalRaw = textMod.smartJoinConcat(task.originalRaw || "", originalRaw);
      task.auto = isAutoTrigger;
      task.from = from;
      task.to = to;
      task.requestedService = requestedService;
      task.service = requestedService;
      task.bySentence = bySentence;
      task.mode = bySentence ? "bySentence" : "auto";
      task.allowDict = o.allowDict !== undefined ? Boolean(o.allowDict) : true;
      task.dictService = o.dictService || settings.dictService;
      task.status = "waiting";
      task.result = "";
      task.dict = null;
      task.pairs = null;
      task.partialErrors = [];
      task.detectedFrom = null;
      task.fallbackUsed = false;
      task.fromCache = false;
      task.error = null;
      task.skipReason = null;
      task.extraTasks = [];
      task.finishedAt = null;
      if (o.docContext) task.docContext = o.docContext;
      if (o.range) {
        if (task.range && task.range.docPath && task.range.docPath === o.range.docPath) {
          task.range = {
            ...o.range,
            from: Math.min(task.range.from, o.range.from),
            to: Math.max(task.range.to, o.range.to),
            isConcat: true,
          };
        } else {
          task.range = { ...o.range, isConcat: true };
        }
      }
    } else {
      // 新建任务前取消旧请求
      runSeq++;
      if (activeAbortController) {
        try {
          activeAbortController.abort();
        } catch {
          // 忽略
        }
        activeAbortController = null;
      }
      task = {
        id: genId("t"),
        raw,
        originalRaw,
        sourceKind,
        result: "",
        dict: null,
        pairs: null,
        partialErrors: [],
        mode: bySentence ? "bySentence" : "auto",
        bySentence,
        auto: isAutoTrigger,
        allowDict: o.allowDict !== undefined ? Boolean(o.allowDict) : true,
        from,
        to,
        detectedFrom: null,
        requestedService,
        service: requestedService,
        dictService: o.dictService || settings.dictService,
        fallbackUsed: false,
        fromCache: false,
        status: "waiting",
        error: null,
        skipReason: null,
        range: o.range ? { ...o.range } : null,
        docContext: o.docContext ? { ...o.docContext } : null,
        origin: o.origin || (isAutoTrigger ? "selection" : "command"),
        extraTasks: [],
        createdAt: Date.now(),
        finishedAt: null,
      };
      currentTask = task;
      queue.push(task);
      if (queue.length > MAX_QUEUE_LENGTH) {
        queue.splice(0, QUEUE_TRIM_COUNT);
      }
    }

    if (!shouldRun) {
      // 关闭自动翻译但选中禁用语言时，仍标记 skipped
      if (isAutoTrigger) {
        const { disabled, guessed } = isSourceDisabled(task.raw, task.from, settings);
        if (disabled) {
          task.status = "skipped";
          task.skipReason = "disabled_language";
          task.detectedFrom = guessed || null;
        }
      }
      emit("task", task);
      return task;
    }

    return executeTask(task, {
      noCache: Boolean(o.noCache),
      runExtra: o.runExtra === true,
      extraServices: o.extraServices || null,
    });
  };

  const retryTask = async (taskId, opts = {}) => {
    const target = taskId
      ? queue.find((t) => t.id === taskId) || (currentTask?.id === taskId ? currentTask : null)
      : currentTask;
    if (!target || !target.raw) return null;

    currentTask = target;
    target.auto = Boolean(opts.auto); // 手动重试默认绕过禁用语言限制
    if (opts.from !== undefined) target.from = languagesMod.normalizeLangCode(opts.from);
    if (opts.to !== undefined) target.to = languagesMod.normalizeLangCode(opts.to);
    if (opts.service !== undefined) {
      target.requestedService = opts.service;
      target.service = opts.service;
    }
    if (opts.dictService !== undefined) target.dictService = opts.dictService;
    if (opts.bySentence !== undefined) {
      target.bySentence = Boolean(opts.bySentence);
      target.mode = target.bySentence ? "bySentence" : "auto";
    }
    if (opts.allowDict !== undefined) target.allowDict = Boolean(opts.allowDict);
    if (opts.text !== undefined) {
      const norm = textMod.normalizeText(opts.text, { splitChar: settings.splitChar });
      if (norm) target.raw = norm;
    }

    return executeTask(target, {
      noCache: opts.noCache !== undefined ? Boolean(opts.noCache) : true,
      runExtra: opts.runExtra === true,
      extraServices: opts.extraServices || null,
    });
  };

  // ── 整篇 Markdown 文档翻译 ──
  const translateDocument = async ({
    content,
    from,
    to,
    service,
    mode = "bilingual",
    onProgress,
    signal,
  } = {}) => {
    const source = String(content ?? "");
    if (!source.trim()) {
      return { output: source, translatedBlocks: 0, failedBlocks: 0, cacheHits: 0 };
    }

    const blocks = textMod.parseMarkdownBlocks(source);
    const hasEmbeddedNewlines =
      blocks.length > 1 && blocks.slice(0, -1).some((b) => typeof b.raw === "string" && b.raw.endsWith("\n"));

    const translatableTotal = blocks.filter(
      (b) => (b.type === "heading" || b.type === "text") && String(b.body ?? b.raw ?? "").trim()
    ).length;

    let completed = 0;
    let translatedBlocks = 0;
    let failedBlocks = 0;
    let cacheHits = 0;
    const isPureMode = mode === "replace" || mode === "translated" || mode === "pure";
    const outputParts = [];

    const emitProgress = () => {
      try {
        onProgress?.({
          completed,
          total: translatableTotal,
          translatedBlocks,
          failedBlocks,
          cacheHits,
          percent: translatableTotal > 0 ? Math.round((completed / translatableTotal) * 100) : 100,
        });
      } catch {
        // 进度回调异常不影响翻译继续
      }
    };

    emitProgress();

    for (const block of blocks) {
      if (signal?.aborted) {
        throw makeAbortError();
      }
      if (block.type === "frontmatter" || block.type === "code" || block.type === "blank") {
        outputParts.push(block.raw);
        continue;
      }

      const trailMatch = hasEmbeddedNewlines ? block.raw.match(/(\r?\n)+$/) : null;
      const trail = trailMatch ? trailMatch[0] : "";
      const coreRaw = trail ? block.raw.slice(0, -trail.length) : block.raw;
      const bodyText = String(block.body !== undefined ? block.body : coreRaw).trim();

      if (!bodyText) {
        outputParts.push(block.raw);
        continue;
      }

      try {
        const res = await translate({
          text: bodyText,
          from,
          to,
          service,
          auto: false,
          allowDict: false,
          protectMarkdown: true,
          signal,
        });

        const translated = String(res?.text ?? "").trim();
        completed++;
        if (res?.fromCache) {
          cacheHits++;
        }
        if (translated) {
          translatedBlocks++;
          if (isPureMode) {
            if (block.type === "heading" && block.prefix) {
              outputParts.push(`${block.prefix}${translated}${trail}`);
            } else {
              outputParts.push(`${translated}${trail}`);
            }
          } else {
            // 双语对照模式：保留原文块 + 下方引用译文块（标题下用引用块不破坏目录锚点）
            const quoted = translated
              .split(/\r?\n/)
              .map((line) => (line.trim() ? `> ${line}` : ">"))
              .join("\n");
            outputParts.push(`${coreRaw}\n\n${quoted}${trail}`);
          }
        } else {
          outputParts.push(block.raw);
        }
      } catch (err) {
        if (isAbortError(err, signal) || isPermissionDeniedError(err)) {
          throw err;
        }
        completed++;
        failedBlocks++;
        // 单块失败保留原文，绝不丢弃用户内容
        outputParts.push(block.raw);
      }

      emitProgress();
    }

    const output = hasEmbeddedNewlines ? outputParts.join("") : outputParts.join("\n");
    return { output, translatedBlocks, failedBlocks, cacheHits };
  };

  // ── 服务连通性测试 ──
  const testService = async (serviceId, overrideSettings) => {
    const t0 = Date.now();
    const id = String(serviceId || "").trim();
    if (!id) {
      return { ok: false, elapsedMs: 0, error: L("err.noServiceId", "未指定测试服务", "No service selected") };
    }
    const def = typeof svc.getService === "function" ? svc.getService(id) : null;
    if (typeof svc.getService === "function" && !def) {
      return { ok: false, elapsedMs: 0, error: `Unknown service: ${id}` };
    }

    const mergedCfg = normalizeSettings({ ...settings, ...(overrideSettings || {}) }, ctx);
    const secret =
      typeof svc.getSecretForService === "function"
        ? svc.getSecretForService(id, mergedCfg)
        : String(mergedCfg[`${SECRET_KEY_PREFIX}${id}`] || "").trim();

    if (typeof svc.validateServiceSecret === "function") {
      const check = svc.validateServiceSecret(id, secret, mergedCfg);
      if (check && check.valid === false) {
        return {
          ok: false,
          elapsedMs: Date.now() - t0,
          error: check.reason || L("err.invalidSecret", "密钥格式无效或未配置", "Invalid or missing secret"),
        };
      }
    }

    const isDict = def?.type === "word";
    const sampleText = isDict ? (id === "gramotadict" ? "привет" : "hello") : "Hello, world.";
    const sampleFrom = id === "gramotadict" ? "ru" : "en";
    const sampleTo =
      id === "webliodict"
        ? "ja"
        : id === "gramotadict"
          ? "ru"
          : mergedCfg.targetLanguage === "en"
            ? "zh-Hans"
            : mergedCfg.targetLanguage || "zh-Hans";

    try {
      const res = await translate({
        text: sampleText,
        from: sampleFrom,
        to: sampleTo,
        service: isDict ? undefined : id,
        dictService: isDict ? id : undefined,
        dictOnly: isDict,
        allowDict: isDict,
        allowFallback: false,
        forceUnconfigured: true,
        noCache: true,
        skipCacheWrite: true,
        auto: false,
        overrideSettings: mergedCfg,
      });
      const sample = String(res?.text || "").replace(/\s+/g, " ").trim().slice(0, 120);
      return {
        ok: true,
        elapsedMs: Date.now() - t0,
        sample: sample || "OK",
      };
    } catch (err) {
      return {
        ok: false,
        elapsedMs: Date.now() - t0,
        error: err?.message || String(err),
      };
    }
  };

  const clearCurrentTask = () => {
    cancelActiveTask();
    currentTask = null;
    emit("task", null);
  };

  const setConcatMode = (v) => {
    const next = Boolean(v);
    if (concatMode !== next) {
      concatMode = next;
      emit("concat", concatMode);
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelActiveTask();
    stopAudio();
    for (const shared of inFlightRequests.values()) {
      try {
        shared.ac.abort();
      } catch {
        // 忽略
      }
    }
    inFlightRequests.clear();
    translationCache.dispose();
    for (const id of [...activeTimers]) {
      clearTimeout(id);
    }
    activeTimers.clear();
    historyPersistTimer = null;
    usagePersistTimer = null;
    listeners.clear();
    serviceCacheMap.clear();
    queue.length = 0;
    currentTask = null;
  };

  // 联动宿主插件停用信号
  if (ctx?.lifecycle?.signal) {
    ctx.lifecycle.signal.addEventListener?.("abort", () => dispose(), { once: true });
  }

  return {
    get settings() {
      return settings;
    },
    get currentTask() {
      return currentTask;
    },
    get queue() {
      return queue;
    },
    get history() {
      return history;
    },
    get concatMode() {
      return concatMode;
    },
    set concatMode(v) {
      setConcatMode(v);
    },
    get standaloneActive() {
      return standaloneActive;
    },
    set standaloneActive(v) {
      standaloneActive = Boolean(v);
    },
    on,
    emit,
    readSettings,
    saveSettings,
    setConcatMode,
    clearCurrentTask,
    clearCache,
    getCacheStats,
    pruneExpiredCache,
    exportCacheJson,
    importCacheJson,
    flushCacheNow,
    clearHistory,
    removeHistoryItem,
    searchHistory,
    translate,
    startTask,
    retryTask,
    cancelActiveTask,
    translateColumn,
    translateDocument,
    testService,
    playAudio,
    speakText,
    stopAudio,
    getUsageStats,
    recordCompletedTranslation,
    checkSponsorPromptEligibility,
    markSponsorPromptAction,
    setSupporterFlag,
    isOnboardingSeen,
    markOnboardingSeen,
    dispose,
  };
}
