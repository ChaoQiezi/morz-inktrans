// document.body 划词翻译弹窗控制器（z-index: 65，免疫阅读模式 #morz 键盘捕获拦截）。
// 极简三段式 + 层层递进收纳架构（零功能削减）：
// 1. 超薄单行顶栏（~30px）：拖拽手柄 + 低调可点击元信息胶囊（点击展开引擎/语言切换抽屉）+ 右侧 3 图标（原文编辑 / 置顶 / 关闭）
// 2. 译文核心阅读区（75%–80%+ 高度）：移除常驻朗读大胶囊、配精致细滚动条与动态底部渐隐溢出提示
// 3. 极简纯图标底栏：左 5 高频动作（复制 / 加入笔记 / 朗读 / 逐句对照 / 重试取消）+ 右 2 扩展入口（设置 ⚙️ / 更多 ⋯ 向上浮出菜单）
// 严格增量更新 DOM 骨架（绝不暴力 replaceChildren），支持右下角缩放与 keepPopupSize 持久化及 Zotero 0.75 高宽比自适应。
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止不安全 HTML 字符串注入、禁止动态代码执行。

import {
  isRtlLang,
  normalizeLangCode,
  getLangName,
} from "../core/languages.js";
import { MIN_FONT_SIZE, MAX_FONT_SIZE } from "../core/settings.js";
import {
  el,
  svgIcon,
  populateServiceSelect,
  populateLangSelect,
  renderTaskResultContent,
  copyText,
} from "./dom.js";
import { notifyPlugin, TRIGGER_BADGE_Z_INDEX } from "./overlay.js";

const POPUP_SIZE_STORAGE_KEY = "popup_size";
const VIEWPORT_MARGIN = 10;
const MIN_POPUP_WIDTH = 280;
const MIN_POPUP_HEIGHT = 148;
const DEFAULT_MAX_ADAPTIVE_WIDTH = 680;
const GOLDEN_HEIGHT_RATIO = 0.68;

const SHORT_LANG_ZH = {
  auto: "自动",
  "zh-Hans": "中",
  "zh-Hant": "繁",
  yue: "粤",
  wyw: "文言",
  en: "英",
  "en-US": "英",
  "en-GB": "英",
  ja: "日",
  ko: "韩",
  fr: "法",
  de: "德",
  es: "西",
  ru: "俄",
  pt: "葡",
  "pt-BR": "葡",
  "pt-PT": "葡",
  it: "意",
  nl: "荷",
  ar: "阿",
  th: "泰",
  vi: "越",
  id: "印尼",
  tr: "土",
  pl: "波",
  uk: "乌",
  hi: "印",
  sv: "瑞",
  da: "丹",
  fi: "芬",
  cs: "捷",
  el: "希",
  he: "希伯来",
  hu: "匈",
  ro: "罗",
  sl: "斯洛文",
  ms: "马来",
};

const SHORT_LANG_EN = {
  auto: "Auto",
  "zh-Hans": "ZH",
  "zh-Hant": "ZH-TW",
  yue: "YUE",
  wyw: "WYW",
  en: "EN",
  "en-US": "EN",
  "en-GB": "EN",
  ja: "JA",
  ko: "KO",
  fr: "FR",
  de: "DE",
  es: "ES",
  ru: "RU",
  pt: "PT",
  "pt-BR": "PT",
  "pt-PT": "PT",
  it: "IT",
  nl: "NL",
  ar: "AR",
  th: "TH",
  vi: "VI",
  id: "ID",
  tr: "TR",
  pl: "PL",
  uk: "UK",
  hi: "HI",
  sv: "SV",
  da: "DA",
  fi: "FI",
  cs: "CS",
  el: "EL",
  he: "HE",
  hu: "HU",
  ro: "RO",
  sl: "SL",
  ms: "MS",
};

function detectIsZh(i18n) {
  if (!i18n) return true;
  if (typeof i18n === "string") return i18n.toLowerCase().startsWith("zh");
  try {
    if (typeof i18n.isZh === "function") return Boolean(i18n.isZh());
    if (typeof i18n.lang === "function") {
      return String(i18n.lang() || "").toLowerCase().startsWith("zh");
    }
  } catch {
    // 忽略异常并默认中文
  }
  return true;
}

function L(i18n, key, zh, en, vars) {
  try {
    if (typeof i18n?.t === "function") {
      const val = vars !== undefined ? i18n.t(key, vars) : i18n.t(key);
      if (typeof val === "string" && val && val !== key) return val;
    }
  } catch {
    // 忽略并走双语回退
  }
  let fallback = detectIsZh(i18n) ? zh : en;
  if (vars && typeof vars === "object") {
    fallback = fallback.replace(/\{\{(\w+)\}\}|\{(\w+)\}/g, (m, k1, k2) => {
      const k = k1 || k2;
      return vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m;
    });
  }
  return fallback;
}

function stripServiceEmoji(name) {
  return String(name || "")
    .replace(/[🗝🔑📍🔊]\uFE0F?/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getShortLangLabel(code, isZh) {
  if (!code || String(code).toLowerCase() === "auto") {
    return isZh ? "自动" : "Auto";
  }
  const norm = normalizeLangCode(code) || String(code).trim();
  const base = norm.split("-")[0];
  if (isZh) {
    if (SHORT_LANG_ZH[norm]) return SHORT_LANG_ZH[norm];
    if (SHORT_LANG_ZH[base]) return SHORT_LANG_ZH[base];
    const full = getLangName(norm, "zh") || norm;
    if (full.length === 2 && full.endsWith("语")) return full[0];
    return full;
  }
  if (SHORT_LANG_EN[norm]) return SHORT_LANG_EN[norm];
  if (SHORT_LANG_EN[base]) return SHORT_LANG_EN[base];
  return base.toUpperCase();
}

function getViewportSize() {
  const vw =
    (typeof globalThis.window !== "undefined" && globalThis.window.innerWidth) ||
    document.documentElement?.clientWidth ||
    1024;
  const vh =
    (typeof globalThis.window !== "undefined" && globalThis.window.innerHeight) ||
    document.documentElement?.clientHeight ||
    768;
  return { vw, vh };
}

function getSafeViewportBounds() {
  const { vw, vh } = getViewportSize();
  let bottomBarHeight = 0;
  try {
    const sb = typeof document !== "undefined" ? document.querySelector(".statusbar, .morz-statusbar") : null;
    if (sb && typeof sb.getBoundingClientRect === "function") {
      const r = sb.getBoundingClientRect();
      if (r.height > 0 && r.height <= 64 && r.bottom >= vh - 4) {
        bottomBarHeight = Math.ceil(r.height);
      }
    }
  } catch {
    bottomBarHeight = 0;
  }
  const safeLeft = VIEWPORT_MARGIN;
  const safeRight = VIEWPORT_MARGIN;
  const safeTop = VIEWPORT_MARGIN;
  const safeBottom = VIEWPORT_MARGIN + bottomBarHeight;
  return {
    vw,
    vh,
    safeLeft,
    safeRight,
    safeTop,
    safeBottom,
    usableW: Math.max(MIN_POPUP_WIDTH, vw - safeLeft - safeRight),
    usableH: Math.max(MIN_POPUP_HEIGHT, vh - safeTop - safeBottom),
  };
}

function estimateVisualTextUnits(text) {
  const s = String(text ?? "");
  if (!s) return 0;
  let units = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code === 10) {
      units += 14;
    } else if (code > 0x2e7f) {
      units += 1;
    } else {
      units += 0.52;
    }
  }
  return Math.round(units);
}

/**
 * 分档黄金行宽计算：
 * 短词/短句保持紧凑精致（300~360px），长段落与学术公式平滑展宽（最高 680px）并控制高度，避免拉成细长条。
 */
function computeAdaptiveMetrics(task, cfg, usableW, usableH, { dictExpanded = false } = {}) {
  if (cfg?.hidePopupTextarea) {
    return {
      initialW: Math.min(usableW, 320),
      maxW: Math.min(usableW, 340),
      maxH: Math.min(usableH, 160),
    };
  }

  const text = String(task?.result || task?.dict?.summaryText || "");
  const rawText = String(task?.raw || "");
  const isWaitingOrLoading = task?.status === "loading" || task?.status === "waiting";
  const measureSrc = text || (isWaitingOrLoading ? rawText : "");
  const units = estimateVisualTextUnits(measureSrc);
  const isDict = Boolean(task?.dict);
  const isPairs = Array.isArray(task?.pairs) && task.pairs.length > 0;
  const hasWideBlock =
    /(?:\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|```|~~~)/.test(text) ||
    /\\(?:frac|dfrac|sum|int|begin\{)/.test(text);

  const hardMaxW = Math.min(DEFAULT_MAX_ADAPTIVE_WIDTH, usableW, Math.max(MIN_POPUP_WIDTH, Math.floor(usableW * 0.78)));
  const hardMaxH = Math.min(usableH, Math.max(MIN_POPUP_HEIGHT, Math.min(480, Math.floor(usableH * 0.64))));

  if (isPairs) {
    return {
      initialW: clamp(500, MIN_POPUP_WIDTH, hardMaxW),
      maxW: Math.min(hardMaxW, 640),
      maxH: Math.min(hardMaxH, 440),
    };
  }

  if (isDict) {
    const progressiveCompact = cfg?.dictProgressiveDisclosure !== false && !dictExpanded;
    if (progressiveCompact) {
      // 第一层：极简单词速览（音标 + 核心释义 + 底部胶囊），小巧精致不遮挡阅读正文
      return {
        initialW: clamp(316, MIN_POPUP_WIDTH, hardMaxW),
        maxW: Math.min(hardMaxW, 368),
        maxH: Math.min(hardMaxH, 260),
      };
    }
    const dictRich =
      dictExpanded ||
      (task.dict?.examples?.length || 0) > 0 ||
      (task.dict?.phrases?.length || 0) > 2 ||
      (task.dict?.meanings?.length || 0) > 3;
    return {
      initialW: clamp(dictRich ? 416 : 368, MIN_POPUP_WIDTH, hardMaxW),
      maxW: Math.min(hardMaxW, 480),
      maxH: Math.min(hardMaxH, 420),
    };
  }

  if (hasWideBlock || units > 420) {
    return {
      initialW: clamp(560, MIN_POPUP_WIDTH, hardMaxW),
      maxW: hardMaxW,
      maxH: hardMaxH,
    };
  }

  if (units > 210) {
    return {
      initialW: clamp(500, MIN_POPUP_WIDTH, hardMaxW),
      maxW: Math.min(hardMaxW, 620),
      maxH: Math.min(hardMaxH, 410),
    };
  }

  if (units > 90) {
    return {
      initialW: clamp(430, MIN_POPUP_WIDTH, hardMaxW),
      maxW: Math.min(hardMaxW, 530),
      maxH: Math.min(hardMaxH, 350),
    };
  }

  if (units > 28) {
    return {
      initialW: clamp(360, MIN_POPUP_WIDTH, hardMaxW),
      maxW: Math.min(hardMaxW, 430),
      maxH: Math.min(hardMaxH, 290),
    };
  }

  // 极短词组或半句：精致紧凑，绝不拉宽成空箱子
  return {
    initialW: clamp(304, MIN_POPUP_WIDTH, hardMaxW),
    maxW: Math.min(hardMaxW, 356),
    maxH: Math.min(hardMaxH, 240),
  };
}

function clamp(val, min, max) {
  if (max < min) return min;
  return Math.max(min, Math.min(max, val));
}

function getCopyableResult(task) {
  if (!task) return "";
  if (task.status === "error" || task.status === "waiting" || task.status === "skipped") {
    return "";
  }
  if (typeof task.result === "string" && task.result.trim()) {
    return task.result.trim();
  }
  if (typeof task.dict?.summaryText === "string" && task.dict.summaryText.trim()) {
    return task.dict.summaryText.trim();
  }
  return "";
}

function buildDictFingerprint(dict) {
  if (!dict || typeof dict !== "object") return "";
  return [
    dict.word || "",
    dict.summaryText || "",
    Array.isArray(dict.phonetics) ? dict.phonetics.length : 0,
    Array.isArray(dict.meanings) ? dict.meanings.length : 0,
    Array.isArray(dict.forms) ? dict.forms.length : 0,
    Array.isArray(dict.synonyms) ? dict.synonyms.length : 0,
    Array.isArray(dict.phrases) ? dict.phrases.length : 0,
    Array.isArray(dict.examples) ? dict.examples.length : 0,
  ].join(":");
}

function buildPairsFingerprint(pairs) {
  if (!Array.isArray(pairs) || pairs.length === 0) return "";
  return pairs
    .map((p) => `${p?.status || ""}|${p?.error || ""}|${p?.dst || ""}|${p?.src || ""}`)
    .join("\u001e");
}

function setBtnIcon(btn, iconName, size = 13) {
  if (btn.dataset.iconName === iconName) return;
  btn.dataset.iconName = iconName;
  const svg = svgIcon(iconName, size);
  const existing = btn.querySelector("svg");
  if (existing) {
    existing.replaceWith(svg);
  } else {
    btn.prepend(svg);
  }
}

/**
 * 创建挂载于 document.body 的划词翻译弹窗控制器。
 */
export function createPopupController({ ctx, rt, services, i18n, actions = {} } = {}) {
  let disposed = false;
  let visible = false;
  let pinned = false;
  let drawerExpanded = false;
  let rawExpanded = false;
  let moreMenuOpen = false;
  let readingMode = false;
  let currentTask = null;
  let lastAnchorRect = null;
  let userDragged = false;
  let sessionResized = false;
  let userResizedSize = null; // { width, height } —— 仅在手动拖拽手柄后写入

  // 增量渲染追踪
  let lastSvcSig = "";
  let lastLangSig = "";
  let lastResultSig = "";
  let lastStreamState = null; // { taskId, rtl, fontSize, lineHeight }
  let lastSyncedRawTaskId = null;

  // 活动监听与计时器引用（dispose 严格清理）
  let activeDragCleanup = null;
  let activeResizeCleanup = null;
  let lastInsideInteractionTs = 0;
  let copyFeedbackTimer = null;
  let layoutRafId = null;
  let overflowRafId = null;
  let bodyResizeObserver = null;
  let activeFontSize = null;
  let pendingFontSizeToSave = null;
  let fontZoomSaveTimer = null;
  let fontHudTimer = null;

  try {
    readingMode = Boolean(ctx?.ui?.viewMode?.()?.reading);
  } catch {
    readingMode = false;
  }

  const getSettings = () => rt?.settings || {};

  const notifyError = (err) => {
    try {
      const msg = err?.message || String(err || L(i18n, "err.unknown", "操作失败", "Action failed"));
      notifyPlugin(ctx, msg, { kind: "error", timeout: 4500 });
    } catch {
      // 忽略通知异常
    }
  };

  // 异步恢复持久化的用户拖拽尺寸
  if (typeof ctx?.storage?.get === "function") {
    Promise.resolve(ctx.storage.get(POPUP_SIZE_STORAGE_KEY))
      .then((saved) => {
        if (disposed || !saved || typeof saved !== "object") return;
        const w = Number(saved.width);
        const h = Number(saved.height);
        if (Number.isFinite(w) && Number.isFinite(h) && w >= MIN_POPUP_WIDTH && h >= MIN_POPUP_HEIGHT) {
          userResizedSize = { width: Math.round(w), height: Math.round(h) };
          if (visible && !sessionResized && getSettings().keepPopupSize) {
            applyStoredSize();
            clampPosition();
            updateOverflowState();
          }
        }
      })
      .catch(() => {});
  }

  const persistUserSize = (size) => {
    if (!size || typeof ctx?.storage?.set !== "function") return;
    Promise.resolve(ctx.storage.set(POPUP_SIZE_STORAGE_KEY, { width: size.width, height: size.height })).catch(
      () => {}
    );
  };

  // ───────────────────────────── 构建稳定 DOM 骨架 ──────────────────────────
  const layerEl = el("div", {
    class: "mzt-popup-layer",
    dataset: { plugin: "morz-translate" },
  });

  const popupEl = el("div", {
    class: "mzt-popup is-hidden",
    role: "dialog",
    aria: { label: L(i18n, "popup.ariaLabel", "翻译弹窗", "Translation popup") },
  });

  // ── 第一段：超薄单行顶栏（~30px 高） ──
  const dragGripEl = el("span", { class: "mzt-drag-grip", aria: { hidden: "true" } }, svgIcon("drag", 12));
  const metaLabelEl = el("span", { class: "mzt-meta-label", text: "" });
  const metaCaretEl = el("span", { class: "mzt-meta-caret", aria: { hidden: "true" }, text: "▾" });

  const metaBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-popup-meta-btn",
      title: L(i18n, "popup.toggleDrawer", "点击切换翻译引擎或语言", "Click to switch engine or language"),
      aria: {
        label: L(i18n, "popup.toggleDrawer", "切换翻译引擎或语言", "Switch engine or language"),
        expanded: "false",
      },
      on: { click: () => toggleDrawer() },
    },
    metaLabelEl,
    metaCaretEl
  );

  const fallbackBadgeEl = el("span", {
    class: "mzt-badge mzt-badge-fallback",
    style: { display: "none" },
    text: L(i18n, "badge.fallback", "备用", "Fallback"),
  });
  const cacheBadgeEl = el("span", {
    class: "mzt-badge mzt-badge-cache",
    style: { display: "none" },
    text: L(i18n, "badge.cache", "缓存", "Cached"),
  });

  const metaEl = el("div", { class: "mzt-meta" }, dragGripEl, metaBtn, fallbackBadgeEl, cacheBadgeEl);

  // 右侧仅保留 3 个克制小图标：原文/编辑、置顶、关闭
  // 同时携带 .mzt-raw-toggle 保持向后兼容
  const rawHeadBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-raw-toggle mzt-raw-toggle-btn",
      title: L(i18n, "btn.toggleRaw", "查看/编辑原文", "View / edit source text"),
      aria: { label: L(i18n, "btn.toggleRaw", "查看/编辑原文", "View / edit source text"), expanded: "false" },
      on: { click: () => toggleRawExpanded() },
    },
    svgIcon("edit", 13)
  );

  const pinBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-pin",
      title: L(i18n, "btn.pin", "固定弹窗（点击外部不关闭）", "Pin popup (keep open on outside click)"),
      aria: { label: L(i18n, "btn.pin", "固定弹窗", "Pin popup"), pressed: "false" },
      on: { click: () => setPinned(!pinned) },
    },
    svgIcon("pin", 13)
  );

  const closeBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-close",
      title: L(i18n, "btn.close", "关闭 (Esc)", "Close (Esc)"),
      aria: { label: L(i18n, "btn.close", "关闭", "Close") },
      on: { click: () => hide(true) },
    },
    svgIcon("close", 13)
  );

  const headActionsEl = el("div", { class: "mzt-head-actions" }, rawHeadBtn, pinBtn, closeBtn);
  const headEl = el("div", { class: "mzt-popup-head" }, metaEl, headActionsEl);

  // ── 折叠抽屉 A：引擎与语言切换抽屉（默认 hidden = true） ──
  const svcSelectEl = el("select", {
    class: "mzt-mini-select mzt-popup-svc-select mzt-svc-select mzt-grow",
    title: L(i18n, "popup.selectService", "切换翻译服务", "Switch translation service"),
    aria: { label: L(i18n, "popup.selectService", "切换翻译服务", "Switch translation service") },
    on: { change: () => handleServiceChange() },
  });

  const toSelectEl = el("select", {
    class: "mzt-mini-select mzt-popup-lang-select mzt-to-select",
    title: L(i18n, "popup.selectTargetLang", "切换目标语言", "Switch target language"),
    aria: { label: L(i18n, "popup.selectTargetLang", "切换目标语言", "Switch target language") },
    on: { change: () => handleTargetLangChange() },
  });

  const swapBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-swap-btn",
      title: L(i18n, "btn.swapLang", "交换源/目标语言", "Swap languages"),
      aria: { label: L(i18n, "btn.swapLang", "交换源/目标语言", "Swap languages") },
      on: { click: () => handleSwapLanguages() },
    },
    svgIcon("swap", 13)
  );

  const drawerSettingsBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-popup-drawer-link",
      title: L(i18n, "popup.configEngines", "配置引擎与密钥", "Configure engines & keys"),
      on: {
        click: () => {
          toggleDrawer(false);
          handleOpenSettings();
        },
      },
    },
    svgIcon("settings", 12),
    el("span", { text: L(i18n, "popup.configEngines", "配置引擎与密钥", "Configure engines & keys") })
  );

  const drawerEl = el(
    "div",
    { class: "mzt-popup-drawer", hidden: true },
    el("div", { class: "mzt-popup-drawer-row" }, svcSelectEl, toSelectEl, swapBtn),
    el("div", { class: "mzt-popup-drawer-foot" }, drawerSettingsBtn)
  );

  // ── 折叠抽屉 B：可编辑原文区（默认 hidden = true，不再常驻占行） ──
  const rawRunBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-btn mzt-primary mzt-raw-run-btn",
      title: L(i18n, "hint.ctrlEnterTranslate", "重新翻译 (Ctrl/⌘ + Enter)", "Re-translate (Ctrl/⌘ + Enter)"),
      on: { click: () => triggerRetranslateFromEditor() },
    },
    svgIcon("translate", 12),
    el("span", { text: L(i18n, "btn.retranslate", "重译", "Translate") })
  );

  const rawHeadEl = el(
    "div",
    { class: "mzt-raw-head" },
    el(
      "div",
      { class: "mzt-row", style: { gap: "6px" } },
      el("span", { class: "mzt-raw-label", text: L(i18n, "popup.sourceText", "原文", "Source") }),
      el("span", { class: "mzt-raw-hint", text: "Ctrl/⌘+Enter" })
    ),
    rawRunBtn
  );

  const rawEditorEl = el("textarea", {
    class: "mzt-textarea mzt-raw-editor",
    rows: 3,
    style: { display: "none" },
    placeholder: L(
      i18n,
      "popup.rawPlaceholder",
      "编辑原文后按 Ctrl/⌘+Enter 立即重译",
      "Edit source text, press Ctrl/⌘+Enter to translate"
    ),
    attrs: { "data-native-context-menu": "true" },
    on: {
      keydown: (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          triggerRetranslateFromEditor();
        }
      },
    },
  });

  const rawWrapEl = el("div", { class: "mzt-raw-wrap", hidden: true }, rawHeadEl, rawEditorEl);

  // ── 第二段：译文核心阅读区（占弹窗 75%–80% 以上高度，彻底移除常驻朗读大胶囊） ──
  const manualTranslateBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-btn mzt-primary",
      on: { click: () => handleManualTranslate() },
    },
    svgIcon("translate", 13),
    el("span", { text: L(i18n, "btn.translate", "翻译", "Translate") })
  );
  const manualWrapEl = el(
    "div",
    { class: "mzt-manual-wrap", style: { display: "none" } },
    manualTranslateBtn
  );

  const resultSlotEl = el("div", {
    class: "mzt-result-slot",
    attrs: { "data-native-context-menu": "true" },
    on: {
      dblclick: (e) => handleResultDoubleClick(e),
    },
  });

  const bodyEl = el(
    "div",
    {
      class: "mzt-body mzt-popup-body",
      attrs: { "data-native-context-menu": "true" },
    },
    manualWrapEl,
    resultSlotEl
  );

  const bodyWrapEl = el("div", { class: "mzt-popup-body-wrap" }, bodyEl);

  // ── 第三段：极简纯图标底栏（左 5 高频 + 右 2 扩展） ──
  const copyBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn",
      title: L(i18n, "btn.copyResult", "复制译文", "Copy translation"),
      aria: { label: L(i18n, "btn.copyResult", "复制译文", "Copy translation") },
      on: { click: () => handleCopyResult() },
    },
    svgIcon("copy", 13)
  );
  copyBtn.dataset.iconName = "copy";

  const noteBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn",
      title: L(i18n, "btn.addToNote", "加入笔记", "Add to note"),
      aria: { label: L(i18n, "btn.addToNote", "加入笔记", "Add to note") },
      on: { click: () => handleAddToNote() },
    },
    svgIcon("note", 13)
  );

  const speakBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn",
      title: L(i18n, "btn.speakResult", "朗读译文 / 发音", "Speak translation / audio"),
      aria: { label: L(i18n, "btn.speakResult", "朗读译文", "Speak translation") },
      on: { click: () => handleFooterSpeak() },
    },
    svgIcon("volume", 13)
  );

  const sentenceBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn",
      title: L(i18n, "btn.bySentence", "逐句对照翻译", "Toggle sentence-by-sentence"),
      aria: { label: L(i18n, "btn.bySentence", "逐句对照", "Sentence-by-sentence"), pressed: "false" },
      on: { click: () => handleToggleSentence() },
    },
    svgIcon("split", 13)
  );

  const retryCancelBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn",
      title: L(i18n, "btn.retry", "重新翻译", "Retry translation"),
      aria: { label: L(i18n, "btn.retry", "重新翻译", "Retry translation") },
      on: { click: () => handleRetryOrCancel() },
    },
    svgIcon("refresh", 13)
  );
  retryCancelBtn.dataset.iconName = "refresh";

  const spacerEl = el("span", { class: "mzt-spacer" });

  const settingsBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-popup-settings-btn",
      title: L(i18n, "btn.openSettings", "插件设置", "Plugin settings"),
      aria: { label: L(i18n, "btn.openSettings", "插件设置", "Plugin settings") },
      on: { click: () => handleOpenSettings() },
    },
    svgIcon("settings", 13)
  );

  const moreBtn = el(
    "button",
    {
      type: "button",
      class: "mzt-icon-btn mzt-popup-more-btn",
      title: L(i18n, "btn.moreActions", "更多操作", "More actions"),
      aria: {
        label: L(i18n, "btn.moreActions", "更多操作", "More actions"),
        haspopup: "menu",
        expanded: "false",
      },
      on: {
        click: (e) => {
          e.stopPropagation();
          toggleMoreMenu();
        },
      },
    },
    svgIcon("more", 14)
  );

  const footEl = el(
    "div",
    { class: "mzt-foot mzt-popup-foot" },
    copyBtn,
    noteBtn,
    speakBtn,
    sentenceBtn,
    retryCancelBtn,
    spacerEl,
    settingsBtn,
    moreBtn
  );

  // ── 轻量向上浮出「更多」菜单（收纳全部低频功能，一功能不少） ──
  function createMoreMenuItem({ icon, label, extraClass, onClick }) {
    return el(
      "button",
      {
        type: "button",
        role: "menuitem",
        class: ["mzt-popup-more-item", extraClass],
        on: {
          click: (e) => {
            e.stopPropagation();
            closeMoreMenu();
            onClick();
          },
        },
      },
      svgIcon(icon, 13),
      el("span", { class: "mzt-popup-more-label", text: label })
    );
  }

  const moreSwitchEngineItem = createMoreMenuItem({
    icon: "languages",
    label: L(i18n, "menu.switchEngineLang", "切换引擎 / 语言", "Switch engine / language"),
    onClick: () => {
      toggleDrawer(true);
      try {
        svcSelectEl.focus();
      } catch {
        // 忽略聚焦异常
      }
    },
  });

  const moreToggleRawItem = createMoreMenuItem({
    icon: "edit",
    label: L(i18n, "menu.viewEditRaw", "查看 / 编辑原文", "View / edit source"),
    onClick: () => toggleRawExpanded(),
  });

  const moreCopyRawItem = createMoreMenuItem({
    icon: "copy",
    label: L(i18n, "btn.copyRaw", "复制原文", "Copy source"),
    onClick: () => {
      void handleCopyRaw();
    },
  });

  const moreCopyBothItem = createMoreMenuItem({
    icon: "fileText",
    label: L(i18n, "btn.copyBilingual", "复制双语对照", "Copy bilingual"),
    onClick: () => {
      void handleCopyBilingual();
    },
  });

  const moreSpeakRawItem = createMoreMenuItem({
    icon: "volume",
    label: L(i18n, "btn.speakSource", "朗读原文", "Speak source"),
    onClick: () => handleSpeakRaw(),
  });

  const moreSpeakResItem = createMoreMenuItem({
    icon: "volume",
    label: L(i18n, "btn.speakResult", "朗读译文", "Speak translation"),
    onClick: () => handleSpeakResult(),
  });

  const moreOpenPanelItem = createMoreMenuItem({
    icon: "panel",
    label: L(i18n, "btn.openPanel", "在侧栏打开", "Open in side panel"),
    onClick: () => handleOpenPanel(),
  });

  const moreOpenStandaloneItem = createMoreMenuItem({
    icon: "window",
    label: L(i18n, "btn.openStandalone", "独立多引擎对比", "Multi-engine comparison"),
    onClick: () => handleOpenStandalone(),
  });

  const moreManageKeysItem = createMoreMenuItem({
    icon: "key",
    label: L(i18n, "menu.manageKeys", "管理全部密钥", "Manage all keys"),
    onClick: () => handleOpenKeyManager(),
  });

  const moreDocTranslateItem = createMoreMenuItem({
    icon: "fileText",
    label: L(i18n, "menu.translateCurrentDoc", "翻译当前整篇文档", "Translate current document"),
    onClick: () => handleOpenDocTranslate(),
  });

  const moreHelpItem = createMoreMenuItem({
    icon: "help",
    label: L(i18n, "menu.helpGuide", "使用帮助与新手指南", "Help & Quick Start"),
    onClick: () => handleOpenHelp(),
  });

  const moreSupportItem = createMoreMenuItem({
    icon: "coffee",
    label: L(i18n, "menu.supportSponsor", "支持与赞助 ☕", "Support & Sponsor ☕"),
    extraClass: "is-sponsor",
    onClick: () => handleOpenSupport(),
  });

  const moreMenuEl = el(
    "div",
    {
      class: "mzt-popup-more-menu",
      role: "menu",
      hidden: true,
    },
    moreSwitchEngineItem,
    moreToggleRawItem,
    moreCopyRawItem,
    moreCopyBothItem,
    moreSpeakRawItem,
    moreSpeakResItem,
    el("div", { class: "mzt-popup-more-sep", role: "separator" }),
    moreOpenPanelItem,
    moreOpenStandaloneItem,
    moreManageKeysItem,
    moreDocTranslateItem,
    el("div", { class: "mzt-popup-more-sep", role: "separator" }),
    moreHelpItem,
    moreSupportItem
  );

  // 右下角真实缩放手柄（兼容 .mzt-resize-handle 与 .mzt-popup-resize）
  const resizeHandleEl = el("div", {
    class: "mzt-resize-handle mzt-popup-resize",
    title: L(i18n, "popup.resizeHint", "拖拽调整弹窗大小", "Drag to resize popup"),
    aria: { hidden: "true" },
  });

  // Ctrl + 滚轮缩放字号时的轻量化瞬时字号胶囊指示器
  const fontHudEl = el("div", {
    class: "mzt-font-hud",
    role: "status",
    aria: { live: "polite" },
    hidden: true,
  });

  popupEl.append(headEl, drawerEl, rawWrapEl, bodyWrapEl, footEl, moreMenuEl, resizeHandleEl, fontHudEl);
  layerEl.appendChild(popupEl);
  if (document.body) {
    document.body.appendChild(layerEl);
  }

  // ───────────────────────────── 溢出渐隐遮罩检测 ───────────────────────────

  function updateOverflowState() {
    if (disposed || !visible) {
      bodyWrapEl.classList.remove("is-overflow-bottom", "is-overflow-top");
      return;
    }
    const sh = bodyEl.scrollHeight || 0;
    const ch = bodyEl.clientHeight || 0;
    const st = bodyEl.scrollTop || 0;
    const hasBottom = sh > ch + 2 && st + ch < sh - 2;
    const hasTop = st > 2;
    bodyWrapEl.classList.toggle("is-overflow-bottom", hasBottom);
    bodyWrapEl.classList.toggle("is-overflow-top", hasTop);
  }

  function scheduleOverflowCheck() {
    if (disposed || !visible) return;
    if (overflowRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(overflowRafId);
      overflowRafId = null;
    }
    if (typeof requestAnimationFrame === "function") {
      overflowRafId = requestAnimationFrame(() => {
        overflowRafId = null;
        updateOverflowState();
      });
    } else {
      updateOverflowState();
    }
  }

  const onBodyScroll = () => {
    lastInsideInteractionTs = Date.now();
    updateOverflowState();
  };
  bodyEl.addEventListener("scroll", onBodyScroll, { passive: true });

  if (typeof globalThis.ResizeObserver === "function") {
    try {
      bodyResizeObserver = new globalThis.ResizeObserver(() => {
        if (!visible || disposed || activeResizeCleanup) return;
        updateOverflowState();
        // 内容异步撑高（如 MathJax SVG、图片/字体回流、抽屉展开）时确保弹窗绝不越出视口四边
        const bounds = getSafeViewportBounds();
        const box = measurePopupBox();
        if (
          box.top + box.height > bounds.vh - bounds.safeBottom + 1 ||
          box.left + box.width > bounds.vw - bounds.safeRight + 1 ||
          box.top < bounds.safeTop - 1 ||
          box.left < bounds.safeLeft - 1
        ) {
          if (userDragged) {
            clampPosition();
          } else if (lastAnchorRect) {
            positionNearAnchor(lastAnchorRect);
          } else {
            clampPosition();
          }
          updateOverflowState();
        }
      });
      bodyResizeObserver.observe(bodyEl);
      bodyResizeObserver.observe(resultSlotEl);
    } catch {
      bodyResizeObserver = null;
    }
  }

  // ───────────────────────────── 交互动作实现 ──────────────────────────────

  function setPinned(next) {
    pinned = Boolean(next);
    pinBtn.classList.toggle("is-pinned", pinned);
    pinBtn.classList.toggle("is-active", pinned);
    pinBtn.setAttribute("aria-pressed", pinned ? "true" : "false");
  }

  function closeMoreMenu() {
    if (!moreMenuOpen) return;
    moreMenuOpen = false;
    moreMenuEl.hidden = true;
    moreMenuEl.classList.remove("is-downward");
    moreBtn.classList.remove("is-active");
    moreBtn.setAttribute("aria-expanded", "false");
  }

  function positionMoreMenu() {
    const { vw, vh, safeLeft, safeRight, safeTop, safeBottom } = getSafeViewportBounds();
    const footRect = footEl.getBoundingClientRect?.();
    const popupRect = popupEl.getBoundingClientRect?.();
    const footHeight = footRect?.height || 34;
    const spaceAbove = footRect && footRect.top > 0 ? footRect.top - safeTop - 6 : 300;
    const spaceBelow = footRect && footRect.bottom > 0 ? vh - safeBottom - footRect.bottom - 6 : 0;

    if (spaceAbove < 170 && spaceBelow > spaceAbove) {
      moreMenuEl.classList.add("is-downward");
      moreMenuEl.style.bottom = "";
      moreMenuEl.style.top = "calc(100% + 6px)";
      moreMenuEl.style.maxHeight = `${Math.max(132, Math.min(340, Math.floor(spaceBelow)))}px`;
    } else {
      moreMenuEl.classList.remove("is-downward");
      moreMenuEl.style.top = "";
      moreMenuEl.style.bottom = `${Math.round(footHeight + 6)}px`;
      moreMenuEl.style.maxHeight = `${Math.max(132, Math.min(340, Math.floor(spaceAbove)))}px`;
    }

    // 水平防溢出：避免弹窗贴左侧时「更多」菜单向左超出屏幕
    if (popupRect && popupRect.width > 0) {
      const menuW = moreMenuEl.offsetWidth || 196;
      const rightEdge = popupRect.right - 6;
      if (rightEdge - menuW < safeLeft) {
        moreMenuEl.style.right = "auto";
        moreMenuEl.style.left = `${Math.max(6, Math.round(safeLeft - popupRect.left))}px`;
      } else if (rightEdge > vw - safeRight) {
        moreMenuEl.style.left = "auto";
        moreMenuEl.style.right = `${Math.max(6, Math.round(popupRect.right - (vw - safeRight)))}px`;
      } else {
        moreMenuEl.style.left = "";
        moreMenuEl.style.right = "";
      }
    }
  }

  function toggleMoreMenu(forceVal) {
    const next = forceVal !== undefined ? Boolean(forceVal) : !moreMenuOpen;
    if (next === moreMenuOpen) return;
    if (!next) {
      closeMoreMenu();
      return;
    }
    if (drawerExpanded) {
      toggleDrawer(false);
    }
    moreMenuOpen = true;
    updateMoreMenuItems(currentTask);
    moreMenuEl.hidden = false;
    moreBtn.classList.add("is-active");
    moreBtn.setAttribute("aria-expanded", "true");
    positionMoreMenu();
  }

  function toggleDrawer(forceVal) {
    const next = forceVal !== undefined ? Boolean(forceVal) : !drawerExpanded;
    if (next === drawerExpanded) return;
    drawerExpanded = next;
    if (drawerExpanded) {
      closeMoreMenu();
    }
    drawerEl.hidden = !drawerExpanded;
    metaBtn.classList.toggle("is-open", drawerExpanded);
    metaBtn.setAttribute("aria-expanded", drawerExpanded ? "true" : "false");
    scheduleLayoutAdjust();
  }

  function applyRawExpandedState() {
    const hideAll = Boolean(getSettings().hidePopupTextarea);
    const shouldShow = rawExpanded && !hideAll;
    rawWrapEl.hidden = !shouldShow;
    rawEditorEl.style.display = shouldShow ? "" : "none";
    rawHeadBtn.classList.toggle("is-active", shouldShow);
    rawHeadBtn.setAttribute("aria-expanded", shouldShow ? "true" : "false");
  }

  function toggleRawExpanded(forceVal) {
    rawExpanded = forceVal !== undefined ? Boolean(forceVal) : !rawExpanded;
    if (rawExpanded && currentTask?.raw && document.activeElement !== rawEditorEl) {
      rawEditorEl.value = currentTask.raw;
    }
    applyRawExpandedState();
    if (rawExpanded && !getSettings().hidePopupTextarea) {
      try {
        rawEditorEl.focus();
      } catch {
        // 忽略聚焦异常
      }
    }
    scheduleLayoutAdjust();
  }

  function triggerRetranslateFromEditor() {
    const text = String(rawEditorEl.value || "").trim();
    if (!text) return;
    if (currentTask && typeof rt?.retryTask === "function") {
      Promise.resolve(
        rt.retryTask(currentTask.id, {
          text,
          noCache: true,
          auto: false,
        })
      ).catch(notifyError);
    } else if (typeof rt?.startTask === "function") {
      Promise.resolve(
        rt.startTask({
          text,
          auto: false,
          runNow: true,
          noCache: true,
          origin: "popup",
        })
      ).catch(notifyError);
    }
  }

  function handleServiceChange() {
    const newSvcId = svcSelectEl.value;
    if (!newSvcId) return;
    const def = typeof services?.getService === "function" ? services.getService(newSvcId) : null;
    const isWordSvc = def?.type === "word";

    if (typeof rt?.saveSettings === "function") {
      Promise.resolve(
        rt.saveSettings(isWordSvc ? { dictService: newSvcId } : { translateService: newSvcId })
      ).catch(() => {});
    }

    if (currentTask?.raw && typeof rt?.retryTask === "function") {
      const retryOpts = isWordSvc
        ? {
            dictService: newSvcId,
            allowDict: true,
            bySentence: false,
            noCache: false,
            auto: false,
          }
        : {
            service: newSvcId,
            allowDict: false,
            noCache: false,
            auto: false,
          };
      Promise.resolve(rt.retryTask(currentTask.id, retryOpts)).catch(notifyError);
    }
  }

  function handleTargetLangChange() {
    const newTo = toSelectEl.value;
    if (!newTo) return;
    if (typeof rt?.saveSettings === "function") {
      Promise.resolve(rt.saveSettings({ targetLanguage: newTo })).catch(() => {});
    }
    if (currentTask?.raw && typeof rt?.retryTask === "function") {
      Promise.resolve(
        rt.retryTask(currentTask.id, { to: newTo, noCache: false, auto: false })
      ).catch(notifyError);
    }
  }

  function handleSwapLanguages() {
    const cfg = getSettings();
    const curTo = normalizeLangCode(currentTask?.to || cfg.targetLanguage || "zh-Hans");
    const rawFrom =
      (currentTask?.detectedFrom && currentTask.detectedFrom !== "auto" && currentTask.detectedFrom) ||
      (currentTask?.from && currentTask.from !== "auto" && currentTask.from) ||
      (cfg.sourceLanguage && cfg.sourceLanguage !== "auto" && cfg.sourceLanguage) ||
      "auto";
    const curFrom = rawFrom === "auto" ? "auto" : normalizeLangCode(rawFrom);

    let nextFrom;
    let nextTo;
    if (curFrom === "auto" || curFrom === curTo) {
      nextFrom = "auto";
      nextTo = curTo.toLowerCase().startsWith("zh") ? "en" : "zh-Hans";
    } else {
      nextFrom = curTo;
      nextTo = curFrom;
    }

    if (typeof rt?.saveSettings === "function") {
      const patch = { targetLanguage: nextTo };
      if (cfg.sourceLanguage && cfg.sourceLanguage !== "auto") {
        patch.sourceLanguage = nextFrom;
      }
      Promise.resolve(rt.saveSettings(patch)).catch(() => {});
    }

    if (currentTask?.raw && typeof rt?.retryTask === "function") {
      Promise.resolve(
        rt.retryTask(currentTask.id, { from: nextFrom, to: nextTo, noCache: false, auto: false })
      ).catch(notifyError);
    }
  }

  function handleManualTranslate() {
    if (!currentTask?.raw) return;
    if (typeof rt?.retryTask === "function") {
      Promise.resolve(
        rt.retryTask(currentTask.id, { noCache: true, auto: false })
      ).catch(notifyError);
    }
  }

  function playUrlAudio(url) {
    if (!url) return;
    const fn = typeof actions.playAudio === "function" ? actions.playAudio : rt?.playAudio;
    if (typeof fn !== "function") return;
    Promise.resolve(fn(url)).catch(notifyError);
  }

  function speakTextWithFallback(text, lang) {
    if (!text) return;
    const fn = typeof actions.speakText === "function" ? actions.speakText : rt?.speakText;
    if (typeof fn !== "function") return;
    Promise.resolve(fn(text, lang)).catch(notifyError);
  }

  function handleSpeakRaw() {
    const rawText = String(currentTask?.raw || "").trim();
    if (!rawText) return;
    speakTextWithFallback(rawText, currentTask?.detectedFrom || currentTask?.from);
  }

  function handleSpeakResult() {
    const resText = getCopyableResult(currentTask);
    if (!resText) return;
    speakTextWithFallback(resText, currentTask?.to);
  }

  // 底栏喇叭：词典有音频时播词典首音，句译时优先播译文 TTS（无译文时兜底播原文）
  function handleFooterSpeak() {
    if (!currentTask) return;
    const firstAudio = Array.isArray(currentTask.dict?.phonetics)
      ? currentTask.dict.phonetics.find((p) => p && typeof p.audio === "string" && p.audio.trim())
      : null;
    if (firstAudio?.audio) {
      playUrlAudio(firstAudio.audio);
      return;
    }
    const resText = getCopyableResult(currentTask);
    if (resText) {
      speakTextWithFallback(resText, currentTask.to);
      return;
    }
    const rawText = String(currentTask.raw || "").trim();
    if (rawText) {
      speakTextWithFallback(rawText, currentTask.detectedFrom || currentTask.from);
    }
  }

  function flashCopyFeedback() {
    setBtnIcon(copyBtn, "check", 13);
    copyBtn.classList.add("is-active");
    if (copyFeedbackTimer !== null) clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      copyFeedbackTimer = null;
      if (disposed) return;
      setBtnIcon(copyBtn, "copy", 13);
      copyBtn.classList.remove("is-active");
    }, 1200);
  }

  async function handleCopyResult() {
    const text = getCopyableResult(currentTask);
    if (!text) return;
    const ok = await copyText(ctx, text, i18n);
    if (ok && !disposed) flashCopyFeedback();
  }

  async function handleCopyRaw() {
    const raw = String(currentTask?.raw || "").trim();
    if (!raw) return;
    await copyText(ctx, raw, i18n);
  }

  async function handleCopyBilingual() {
    const raw = String(currentTask?.raw || "").trim();
    const res = getCopyableResult(currentTask);
    if (!raw || !res) return;
    await copyText(ctx, `${raw}\n${res}`, i18n);
  }

  function handleResultDoubleClick(e) {
    const target = e.target;
    if (
      target &&
      typeof target.closest === "function" &&
      target.closest("button, select, input, textarea, a, .mzt-error-box, .mzt-loading")
    ) {
      return;
    }
    const text = getCopyableResult(currentTask);
    if (!text) return;
    void copyText(ctx, text, i18n);
  }

  function handleToggleSentence() {
    if (!currentTask?.raw || typeof rt?.retryTask !== "function") return;
    const nextBySentence = !(currentTask.bySentence || currentTask.mode === "bySentence");
    Promise.resolve(
      rt.retryTask(currentTask.id, {
        bySentence: nextBySentence,
        allowDict: !nextBySentence,
        noCache: false,
        auto: false,
      })
    ).catch(notifyError);
  }

  function handleAddToNote() {
    if (readingMode || !getSettings().enableNote) return;
    if (!currentTask || !getCopyableResult(currentTask)) return;
    const fn =
      typeof actions.onAddToNote === "function"
        ? actions.onAddToNote
        : typeof actions.addToNote === "function"
          ? actions.addToNote
          : null;
    if (fn) {
      Promise.resolve(fn(currentTask)).catch(notifyError);
    }
  }

  function handleOpenPanel() {
    const fn =
      typeof actions.onOpenPanel === "function"
        ? actions.onOpenPanel
        : typeof actions.openPanel === "function"
          ? actions.openPanel
          : null;
    if (fn) {
      Promise.resolve(fn(currentTask)).catch(notifyError);
    } else if (typeof ctx?.ui?.openPanel === "function") {
      Promise.resolve(ctx.ui.openPanel("translate")).catch(notifyError);
    }
  }

  function handleOpenStandalone() {
    const fn =
      typeof actions.onOpenStandalone === "function"
        ? actions.onOpenStandalone
        : typeof actions.openStandalone === "function"
          ? actions.openStandalone
          : null;
    if (fn) {
      Promise.resolve(fn(currentTask)).catch(notifyError);
    } else if (typeof ctx?.views?.open === "function") {
      Promise.resolve(ctx.views.open("standalone")).catch(notifyError);
    }
  }

  function handleOpenSettings() {
    closeMoreMenu();
    const fn =
      typeof actions.onOpenSettings === "function"
        ? actions.onOpenSettings
        : typeof actions.openSettings === "function"
          ? actions.openSettings
          : typeof ctx?.settings?.open === "function"
            ? () => ctx.settings.open()
            : null;
    if (fn) {
      Promise.resolve(fn()).catch(notifyError);
    }
  }

  function handleOpenKeyManager() {
    const fn =
      typeof actions.onOpenKeyManager === "function"
        ? actions.onOpenKeyManager
        : typeof actions.openKeyManager === "function"
          ? actions.openKeyManager
          : null;
    if (fn) {
      Promise.resolve(fn()).catch(notifyError);
    }
  }

  function handleOpenDocTranslate() {
    const fn =
      typeof actions.onOpenDocTranslate === "function"
        ? actions.onOpenDocTranslate
        : typeof actions.openDocTranslateDialog === "function"
          ? actions.openDocTranslateDialog
          : typeof actions.translateCurrentDocument === "function"
            ? actions.translateCurrentDocument
            : null;
    if (fn) {
      Promise.resolve(fn()).catch(notifyError);
    }
  }

  function handleOpenHelp() {
    closeMoreMenu();
    const fn =
      typeof actions.onOpenHelp === "function"
        ? actions.onOpenHelp
        : typeof actions.openHelp === "function"
          ? actions.openHelp
          : null;
    if (fn) {
      Promise.resolve(fn()).catch(notifyError);
    }
  }

  function handleOpenSupport() {
    const fn =
      typeof actions.onOpenSupport === "function"
        ? actions.onOpenSupport
        : typeof actions.openSupport === "function"
          ? actions.openSupport
          : typeof actions.onOpenSponsor === "function"
            ? actions.onOpenSponsor
            : typeof actions.openSponsor === "function"
              ? actions.openSponsor
              : null;
    if (fn) {
      Promise.resolve(fn()).catch(notifyError);
    }
  }

  function handleSwitchServiceGuide() {
    const fn =
      typeof actions.onSwitchService === "function"
        ? actions.onSwitchService
        : typeof actions.switchService === "function"
          ? actions.switchService
          : null;
    if (fn) {
      Promise.resolve(fn(currentTask)).catch(notifyError);
      return;
    }
    toggleDrawer(true);
    try {
      svcSelectEl.focus();
    } catch {
      // 忽略
    }
  }

  function handleRetryOrCancel() {
    const isBusy =
      currentTask?.status === "loading" ||
      currentTask?.status === "streaming" ||
      currentTask?.streaming === true;
    if (isBusy) {
      rt?.cancelActiveTask?.();
      return;
    }
    if (currentTask?.raw && typeof rt?.retryTask === "function") {
      Promise.resolve(
        rt.retryTask(currentTask.id, { noCache: true, auto: false })
      ).catch(notifyError);
    }
  }

  // ───────────────────────────── 增量刷新各局部区域 ─────────────────────────

  function updateHeaderMeta(task) {
    const cfg = getSettings();
    const isZh = detectIsZh(i18n);
    const uiLang = isZh ? "zh" : "en";
    const activeSvcId = task?.service || cfg.translateService || "";
    const rawSvcName =
      typeof services?.getServiceDisplayName === "function" && activeSvcId
        ? services.getServiceDisplayName(activeSvcId, cfg, i18n)
        : activeSvcId;
    const cleanSvcName = stripServiceEmoji(rawSvcName);

    const fromCode = task?.detectedFrom || task?.from || cfg.sourceLanguage || "auto";
    const toCode = task?.to || cfg.targetLanguage || "zh-Hans";

    const shortFrom = getShortLangLabel(fromCode, isZh);
    const shortTo = getShortLangLabel(toCode, isZh);
    const fullFrom =
      fromCode === "auto"
        ? L(i18n, "lang.autoShort", "自动", "Auto")
        : getLangName(fromCode, uiLang) || fromCode;
    const fullTo = getLangName(toCode, uiLang) || toCode;

    const pillParts = [];
    if (cleanSvcName) pillParts.push(cleanSvcName);
    pillParts.push(`${shortFrom}→${shortTo}`);
    const nextText = pillParts.join(" · ");
    if (metaLabelEl.textContent !== nextText) {
      metaLabelEl.textContent = nextText;
    }

    const fullSummary = [cleanSvcName, `${fullFrom} → ${fullTo}`].filter(Boolean).join(" · ");
    const tipSuffix = L(
      i18n,
      "popup.metaClickHint",
      "（点击切换引擎或语言）",
      " (Click to switch engine or language)"
    );
    metaBtn.title = `${fullSummary}${tipSuffix}`;

    fallbackBadgeEl.style.display = task?.fallbackUsed ? "" : "none";
    if (task?.fallbackUsed && task?.requestedService) {
      const reqName = stripServiceEmoji(
        typeof services?.getServiceDisplayName === "function"
          ? services.getServiceDisplayName(task.requestedService, cfg, i18n)
          : task.requestedService
      );
      fallbackBadgeEl.title = L(
        i18n,
        "badge.fallbackTip",
        `主服务「${reqName}」失败，已自动回退`,
        `Fell back from ${reqName}`
      );
    }

    cacheBadgeEl.style.display = task?.fromCache ? "" : "none";
    if (task?.fromCache) {
      const hits = Number(task.cacheHitCount) || 0;
      cacheBadgeEl.title =
        hits > 1
          ? L(
              i18n,
              "badge.cacheHitsTip",
              `命中长效缓存（已复用 ${hits} 次 · 零 API 消耗）`,
              `Long-term cache hit (reused ${hits}x · 0 API cost)`
            )
          : L(
              i18n,
              "badge.cacheTip",
              "命中长效缓存（零 API 消耗 · 瞬时响应）",
              "Long-term cache hit (0 API cost · instant)"
            );
    }
  }

  function updateSelectors(task) {
    const cfg = getSettings();
    const isWordTask =
      Boolean(task?.dict) ||
      services?.getService?.(task?.service)?.type === "word";
    const selectType = isWordTask ? "all" : "sentence";
    const activeSvcId = task?.service || cfg.translateService || "";

    const svcSig = [
      selectType,
      detectIsZh(i18n) ? "zh" : "en",
      cfg.hideUnconfiguredServices ? "1" : "0",
      (cfg.disabledServices || []).join(","),
      cfg.customgpt1Name || "",
      cfg.customgpt2Name || "",
      cfg.customgpt3Name || "",
      activeSvcId,
    ].join("|");

    if (document.activeElement !== svcSelectEl) {
      if (svcSig !== lastSvcSig) {
        lastSvcSig = svcSig;
        populateServiceSelect(svcSelectEl, services, cfg, i18n, {
          type: selectType,
          selectedId: activeSvcId,
        });
      } else if (activeSvcId && svcSelectEl.value !== activeSvcId) {
        svcSelectEl.value = activeSvcId;
      }
    }

    const activeTo = normalizeLangCode(task?.to || cfg.targetLanguage || "zh-Hans");
    const langSig = detectIsZh(i18n) ? "zh" : "en";
    if (document.activeElement !== toSelectEl) {
      if (langSig !== lastLangSig) {
        lastLangSig = langSig;
        populateLangSelect(toSelectEl, i18n, {
          includeAuto: false,
          selectedCode: activeTo,
        });
      } else if (activeTo && toSelectEl.value !== activeTo) {
        toSelectEl.value = activeTo;
      }
    }
  }

  function updateRawSection(task) {
    const cfg = getSettings();
    const hasRaw = Boolean(task?.raw);
    const hideAll = Boolean(cfg.hidePopupTextarea);

    rawHeadBtn.disabled = hideAll;
    if (hideAll) {
      rawWrapEl.hidden = true;
      rawEditorEl.style.display = "none";
    } else {
      applyRawExpandedState();
    }

    if (hasRaw && document.activeElement !== rawEditorEl) {
      if (lastSyncedRawTaskId !== task.id || rawEditorEl.value !== task.raw) {
        rawEditorEl.value = task.raw;
        lastSyncedRawTaskId = task.id;
      }
    }
  }

  function getEffectiveFontSize() {
    if (Number.isFinite(activeFontSize)) {
      return clamp(Math.round(activeFontSize), MIN_FONT_SIZE, MAX_FONT_SIZE);
    }
    const n = Number(getSettings().fontSize);
    return Number.isFinite(n) ? clamp(Math.round(n), MIN_FONT_SIZE, MAX_FONT_SIZE) : 13;
  }

  function applyFontSizeInPlace(size) {
    const px = `${size}px`;
    const targets = resultSlotEl.querySelectorAll(".mzt-result, .mzt-dict, .mzt-pairs, .mzt-pair-dst");
    for (const node of targets) {
      node.style.fontSize = px;
    }
    rawEditorEl.style.fontSize = px;
    if (lastStreamState) {
      lastStreamState.fontSize = size;
    }
  }

  function showFontHud(size, atBoundary = false) {
    const suffix =
      atBoundary && size <= MIN_FONT_SIZE
        ? L(i18n, "popup.fontMin", " · 最小", " · Min")
        : atBoundary && size >= MAX_FONT_SIZE
          ? L(i18n, "popup.fontMax", " · 最大", " · Max")
          : "";
    fontHudEl.textContent = `${size}px${suffix}`;
    fontHudEl.hidden = false;
    fontHudEl.classList.add("is-visible");
    if (fontHudTimer !== null) clearTimeout(fontHudTimer);
    fontHudTimer = setTimeout(() => {
      fontHudTimer = null;
      if (disposed) return;
      fontHudEl.classList.remove("is-visible");
      fontHudEl.hidden = true;
    }, 950);
  }

  function flushPendingFontSizeSave() {
    if (fontZoomSaveTimer !== null) {
      clearTimeout(fontZoomSaveTimer);
      fontZoomSaveTimer = null;
    }
    if (pendingFontSizeToSave === null) return;
    const targetSize = pendingFontSizeToSave;
    pendingFontSizeToSave = null;
    if (typeof rt?.saveSettings === "function" && Number(getSettings().fontSize) !== targetSize) {
      Promise.resolve(rt.saveSettings({ fontSize: targetSize })).catch(() => {});
    }
  }

  function onPopupWheel(e) {
    if (!visible || disposed) return;
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const dy = Number(e.deltaY);
    if (!Number.isFinite(dy) || dy === 0) return;

    // 拦截浏览器整页缩放与底层编辑器滚动，仅缩放翻译弹窗字号
    e.preventDefault();
    e.stopPropagation();
    lastInsideInteractionTs = Date.now();

    const cur = getEffectiveFontSize();
    const step = dy < 0 ? 1 : -1;
    const next = clamp(cur + step, MIN_FONT_SIZE, MAX_FONT_SIZE);
    const atBoundary = next === cur;

    activeFontSize = next;
    applyFontSizeInPlace(next);
    showFontHud(next, atBoundary);
    scheduleLayoutAdjust();
    updateOverflowState();

    if (next !== Number(getSettings().fontSize)) {
      pendingFontSizeToSave = next;
      if (fontZoomSaveTimer !== null) clearTimeout(fontZoomSaveTimer);
      fontZoomSaveTimer = setTimeout(() => {
        fontZoomSaveTimer = null;
        flushPendingFontSizeSave();
      }, 260);
    }
  }

  popupEl.addEventListener("wheel", onPopupWheel, { passive: false });

  function updateManualAndResult(task) {
    const cfg = getSettings();
    const isWaiting = task?.status === "waiting";
    const hideTextArea = Boolean(cfg.hidePopupTextarea);

    manualWrapEl.style.display = isWaiting ? "" : "none";
    bodyWrapEl.style.display = hideTextArea && !isWaiting ? "none" : "";

    if (hideTextArea || isWaiting) {
      resultSlotEl.style.display = "none";
      updateOverflowState();
      return;
    }
    resultSlotEl.style.display = "";

    const rtl = Boolean(task?.to && isRtlLang(task.to));
    const fontSize = getEffectiveFontSize();
    const lineHeight = cfg.lineHeight || "1.6";
    const isStreaming =
      Boolean(task) &&
      (task.status === "streaming" || (task.status === "loading" && Boolean(task.result)) || task.streaming === true) &&
      !(Array.isArray(task.pairs) && task.pairs.length > 0);

    // 流式增量快速路径：仅原地更新文本节点，绝不销毁 DOM / 丢滚动位
    if (
      isStreaming &&
      lastStreamState &&
      lastStreamState.taskId === task.id &&
      lastStreamState.rtl === rtl &&
      lastStreamState.lineHeight === lineHeight
    ) {
      const cursorEl = resultSlotEl.querySelector(".mzt-streaming-cursor");
      if (cursorEl) {
        if (lastStreamState.fontSize !== fontSize) {
          applyFontSizeInPlace(fontSize);
        }
        const nextText = String(task.result ?? "");
        if (cursorEl.textContent !== nextText) {
          cursorEl.textContent = nextText;
          updateOverflowState();
          // 流式增量文本不断增长时动态重算宽度并夹紧视口，避免从屏幕底部顶出
          scheduleLayoutAdjust();
        }
        return;
      }
    }

    // fontSize 通过 applyFontSizeInPlace 原地更新，避免调节字号时销毁 DOM、丢失滚动位或折叠已展开的词典胶囊
    const resultSig = [
      task?.id || "",
      task?.status || "",
      task?.mode || "",
      task?.bySentence ? "1" : "0",
      task?.to || "",
      task?.error || "",
      task?.skipReason || "",
      task?.result || "",
      buildDictFingerprint(task?.dict),
      buildPairsFingerprint(task?.pairs),
      lineHeight,
      cfg.showPlayBtn ? "1" : "0",
      cfg.dictProgressiveDisclosure !== false ? "1" : "0",
      detectIsZh(i18n) ? "zh" : "en",
    ].join("\u001f");

    if (resultSig === lastResultSig) {
      applyFontSizeInPlace(fontSize);
      return;
    }
    lastResultSig = resultSig;

    const rendered = renderTaskResultContent(task, {
      i18n,
      fontSize,
      lineHeight,
      showPlayBtn: Boolean(cfg.showPlayBtn),
      progressiveDict: cfg.dictProgressiveDisclosure !== false,
      settings: cfg,
      onPlayAudio: (url) => playUrlAudio(url),
      onLookupWord: (word) => {
        if (!word || typeof rt?.startTask !== "function") return;
        Promise.resolve(
          rt.startTask({ text: word, auto: false, runNow: true, allowDict: true, origin: "popup" })
        ).catch(notifyError);
      },
      onCopyPair: (pair) => {
        const text = String(pair?.dst || pair?.src || "").trim();
        if (text) void copyText(ctx, text, i18n);
      },
      onRetry: () => {
        if (currentTask?.raw && typeof rt?.retryTask === "function") {
          Promise.resolve(
            rt.retryTask(currentTask.id, { noCache: true, auto: false })
          ).catch(notifyError);
        }
      },
      onCancel: () => rt?.cancelActiveTask?.(),
      onOpenSettings: () => handleOpenSettings(),
      onSwitchService: () => handleSwitchServiceGuide(),
      onSwitchFree: async () => {
        try {
          await rt?.saveSettings?.({ translateService: "bing" });
          if (currentTask?.raw && typeof rt?.retryTask === "function") {
            await rt.retryTask(currentTask.id, { service: "bing", noCache: true, auto: false });
          }
        } catch (err) {
          notifyError(err);
        }
      },
      onTranslateNow: () => handleManualTranslate(),
      onAsyncLayout: () => scheduleLayoutAdjust(),
    });

    resultSlotEl.textContent = "";
    resultSlotEl.appendChild(rendered);

    if (isStreaming && rendered.querySelector(".mzt-streaming-cursor")) {
      lastStreamState = { taskId: task.id, rtl, fontSize, lineHeight };
    } else {
      lastStreamState = null;
    }

    updateOverflowState();
    scheduleOverflowCheck();
  }

  function updateMoreMenuItems(task) {
    const copyable = getCopyableResult(task);
    const hasRaw = Boolean(task?.raw);
    const isBusy =
      task?.status === "loading" ||
      task?.status === "streaming" ||
      task?.streaming === true;
    const hideTextArea = Boolean(getSettings().hidePopupTextarea);

    moreToggleRawItem.disabled = hideTextArea;
    moreCopyRawItem.disabled = !hasRaw;
    moreCopyBothItem.disabled = !copyable || !hasRaw || isBusy;
    moreSpeakRawItem.disabled = !hasRaw;
    moreSpeakResItem.disabled = !copyable;
  }

  function updateFooterButtons(task) {
    const cfg = getSettings();
    const copyable = getCopyableResult(task);
    const hasRaw = Boolean(task?.raw);
    const isBusy =
      task?.status === "loading" ||
      task?.status === "streaming" ||
      task?.streaming === true;
    const isBySentence = Boolean(task?.bySentence || task?.mode === "bySentence");
    const hasDictAudio = Array.isArray(task?.dict?.phonetics)
      ? task.dict.phonetics.some((p) => p && typeof p.audio === "string" && p.audio.trim())
      : false;

    copyBtn.disabled = !copyable || isBusy;

    // 阅读模式或关闭加入笔记时严格隐藏且禁用写入按钮
    const canShowNote = !readingMode && Boolean(cfg.enableNote);
    noteBtn.style.display = canShowNote ? "" : "none";
    noteBtn.disabled = !canShowNote || !copyable || isBusy;

    speakBtn.style.display = cfg.showPlayBtn === false ? "none" : "";
    speakBtn.disabled = !hasDictAudio && !copyable && !hasRaw;
    const speakLabel = hasDictAudio
      ? L(i18n, "btn.playAudio", "播放词典发音", "Play pronunciation")
      : L(i18n, "btn.speakResult", "朗读译文", "Speak translation");
    speakBtn.title = speakLabel;
    speakBtn.setAttribute("aria-label", speakLabel);

    sentenceBtn.disabled = !hasRaw;
    sentenceBtn.classList.toggle("is-active", isBySentence);
    sentenceBtn.setAttribute("aria-pressed", isBySentence ? "true" : "false");

    if (isBusy) {
      setBtnIcon(retryCancelBtn, "cancel", 13);
      const cancelLabel = L(i18n, "btn.cancel", "取消翻译", "Cancel translation");
      retryCancelBtn.title = cancelLabel;
      retryCancelBtn.setAttribute("aria-label", cancelLabel);
      retryCancelBtn.disabled = false;
    } else {
      setBtnIcon(retryCancelBtn, "refresh", 13);
      const retryLabel = L(i18n, "btn.retry", "重新翻译", "Retry translation");
      retryCancelBtn.title = retryLabel;
      retryCancelBtn.setAttribute("aria-label", retryLabel);
      retryCancelBtn.disabled = !hasRaw;
    }

    if (moreMenuOpen) {
      updateMoreMenuItems(task);
    }
  }

  // ───────────────────────────── 尺寸自适应与视口定位 ───────────────────────

  let currentTierMaxH = 440;

  function applyStoredSize() {
    if (!userResizedSize) return;
    const { usableW, usableH } = getSafeViewportBounds();
    const w = clamp(userResizedSize.width, MIN_POPUP_WIDTH, usableW);
    const h = clamp(userResizedSize.height, MIN_POPUP_HEIGHT, usableH);
    currentTierMaxH = usableH;
    popupEl.classList.add("is-resized");
    popupEl.style.width = `${Math.round(w)}px`;
    popupEl.style.height = `${Math.round(h)}px`;
    popupEl.style.maxHeight = `${Math.round(usableH)}px`;
  }

  /**
   * 分档黄金行宽 + 长宽比自适应算法：
   * - 短词/短句保持紧凑精致（~304-360px），避免浪费屏幕；
   * - 长段落/公式/多句对照优先横向舒展（最高 680px），使高宽比维持 ≤ 0.68 舒适横卡，绝不拉成细长条；
   * - 始终严格受限于当前安全视口宽高。
   */
  function applyAdaptiveSize() {
    if (!visible || disposed) return;
    const cfg = getSettings();

    if (sessionResized) {
      const { usableW, usableH } = getSafeViewportBounds();
      const curW = parseFloat(popupEl.style.width);
      const curH = parseFloat(popupEl.style.height);
      if (Number.isFinite(curW) && curW > usableW) popupEl.style.width = `${Math.round(usableW)}px`;
      if (Number.isFinite(curH) && curH > usableH) popupEl.style.height = `${Math.round(usableH)}px`;
      popupEl.style.maxHeight = `${Math.round(usableH)}px`;
      return;
    }
    if (cfg.keepPopupSize && userResizedSize) {
      applyStoredSize();
      return;
    }

    popupEl.classList.remove("is-resized");
    popupEl.style.height = "";

    const { usableW, usableH } = getSafeViewportBounds();
    const dictExpanded = Boolean(resultSlotEl.querySelector(".mzt-dict.is-expanded"));
    const metrics = computeAdaptiveMetrics(currentTask, cfg, usableW, usableH, { dictExpanded });
    currentTierMaxH = metrics.maxH;

    let w = clamp(metrics.initialW, MIN_POPUP_WIDTH, metrics.maxW);
    popupEl.style.width = `${Math.round(w)}px`;
    popupEl.style.maxHeight = `${Math.round(metrics.maxH)}px`;

    if (cfg.hidePopupTextarea) return;

    // 真实浏览器下按高宽比 ≤ 0.68 迭代渐进加宽（长段自然展宽成横向卡片，短句立即停止）
    for (let iter = 0; iter < 8; iter++) {
      const sh = bodyEl.scrollHeight || 0;
      const sw = bodyEl.clientWidth || w;
      if (sh <= 0 || sw <= 0) break;
      const chromeH = 70;
      const estTotalH = sh + chromeH;
      if (estTotalH / w > GOLDEN_HEIGHT_RATIO && w < metrics.maxW) {
        w = Math.min(metrics.maxW, Math.round(w * 1.15 + 24));
        popupEl.style.width = `${Math.round(w)}px`;
      } else {
        break;
      }
    }
  }

  function measurePopupBox() {
    const rect = popupEl.getBoundingClientRect?.() || { width: 0, height: 0, left: 0, top: 0 };
    const width = rect.width || parseFloat(popupEl.style.width) || 340;
    const height = rect.height || parseFloat(popupEl.style.height) || 200;
    const left = Number.isFinite(rect.left) && rect.width ? rect.left : parseFloat(popupEl.style.left) || VIEWPORT_MARGIN;
    const top = Number.isFinite(rect.top) && rect.height ? rect.top : parseFloat(popupEl.style.top) || VIEWPORT_MARGIN;
    return { width, height, left, top };
  }

  function clampPosition() {
    if (!visible || disposed) return;
    const { vw, vh, safeLeft, safeRight, safeTop, safeBottom, usableW, usableH } = getSafeViewportBounds();
    let { width, height, left, top } = measurePopupBox();

    if (width > usableW) {
      width = usableW;
      popupEl.style.width = `${Math.round(width)}px`;
    }
    if (height > usableH) {
      popupEl.style.maxHeight = `${Math.round(usableH)}px`;
      if (popupEl.style.height) popupEl.style.height = `${Math.round(usableH)}px`;
      height = Math.min(height, usableH);
    }

    const nextLeft = clamp(left, safeLeft, Math.max(safeLeft, vw - safeRight - width));
    const nextTop = clamp(top, safeTop, Math.max(safeTop, vh - safeBottom - height));
    popupEl.style.left = `${Math.round(nextLeft)}px`;
    popupEl.style.top = `${Math.round(nextTop)}px`;
  }

  /**
   * 视口四边严格防溢出定位：
   * - 水平：优先左对齐选区，右侧空间不足时右对齐选区，并强夹紧在 [safeLeft, vw - safeRight - pw]
   * - 垂直：优先下方 -> 不够则翻转至上方 -> 两侧均紧时择优并动态收紧 maxHeight，确保底栏永远完整可见！
   */
  function positionNearAnchor(anchorRect) {
    if (!visible || disposed) return;
    const { vw, vh, safeLeft, safeRight, safeTop, safeBottom, usableW, usableH } = getSafeViewportBounds();

    // 先恢复当前档位最大高度上限，以便准确测量自然高度
    const baseMaxH = sessionResized ? usableH : Math.min(usableH, currentTierMaxH || usableH);
    if (!sessionResized) {
      popupEl.style.maxHeight = `${Math.round(baseMaxH)}px`;
    }

    let { width: pw, height: ph } = measurePopupBox();
    if (pw > usableW) {
      pw = usableW;
      popupEl.style.width = `${Math.round(pw)}px`;
    }

    if (!anchorRect || typeof anchorRect !== "object") {
      const effH = Math.min(ph, usableH);
      const left = clamp((vw - pw) / 2, safeLeft, Math.max(safeLeft, vw - safeRight - pw));
      const top = clamp(vh * 0.22, safeTop, Math.max(safeTop, vh - safeBottom - effH));
      popupEl.style.left = `${Math.round(left)}px`;
      popupEl.style.top = `${Math.round(top)}px`;
      return;
    }

    const gap = 8;
    const aLeft = Number.isFinite(anchorRect.left) ? anchorRect.left : vw / 2 - pw / 2;
    const aRight = Number.isFinite(anchorRect.right) ? anchorRect.right : aLeft + 24;
    const aTop = Number.isFinite(anchorRect.top) ? anchorRect.top : vh / 3;
    const aBottom = Number.isFinite(anchorRect.bottom) ? anchorRect.bottom : aTop + 20;

    // 1) 水平定位：先试左对齐选区；若右侧越界则优先右对齐选区右端，再强夹紧在左右安全边距内
    let left = aLeft;
    if (left + pw > vw - safeRight) {
      left = Math.min(aRight, vw - safeRight) - pw;
    }
    left = clamp(left, safeLeft, Math.max(safeLeft, vw - safeRight - pw));

    // 2) 垂直定位：先算选区下方与上方的真实安全可用高度（已扣除 Morz 底部状态栏）
    const availBelow = Math.floor(vh - safeBottom - (aBottom + gap));
    const availAbove = Math.floor(aTop - gap - safeTop);
    let top;

    if (ph <= availBelow) {
      // 下方完整容纳
      top = aBottom + gap;
    } else if (ph <= availAbove) {
      // 选区偏底时平滑翻转至选区上方
      top = aTop - ph - gap;
    } else if (availBelow >= availAbove && availBelow >= MIN_POPUP_HEIGHT) {
      // 下方更大且足够放下最小阅读高度：贴下方并收紧 maxHeight，绝不溢出底边
      const cappedH = Math.min(baseMaxH, availBelow);
      if (!sessionResized) popupEl.style.maxHeight = `${Math.round(cappedH)}px`;
      const actualH = Math.min(measurePopupBox().height, cappedH);
      top = clamp(aBottom + gap, safeTop, Math.max(safeTop, vh - safeBottom - actualH));
    } else if (availAbove >= MIN_POPUP_HEIGHT) {
      // 上方更大且足够放下最小阅读高度：翻到上方并收紧 maxHeight，底边紧贴选区上缘
      const cappedH = Math.min(baseMaxH, availAbove);
      if (!sessionResized) popupEl.style.maxHeight = `${Math.round(cappedH)}px`;
      const actualH = Math.min(measurePopupBox().height, cappedH);
      top = clamp(aTop - actualH - gap, safeTop, Math.max(safeTop, vh - safeBottom - actualH));
    } else {
      // 超高跨屏选区导致上下净空都极小：允许轻度叠放于选区之上，但四边严格落在安全视口内
      const cappedH = Math.min(baseMaxH, usableH);
      if (!sessionResized) popupEl.style.maxHeight = `${Math.round(cappedH)}px`;
      const actualH = Math.min(measurePopupBox().height, cappedH);
      top =
        availAbove >= availBelow
          ? safeTop
          : clamp(vh - safeBottom - actualH, safeTop, Math.max(safeTop, vh - safeBottom - actualH));
    }

    // 最终不变量校验（双重保险：绝不超出视口四边）
    const finalBox = measurePopupBox();
    const maxAllowedTop = Math.max(safeTop, vh - safeBottom - Math.min(finalBox.height, usableH));
    const maxAllowedLeft = Math.max(safeLeft, vw - safeRight - Math.min(finalBox.width, usableW));
    top = clamp(top, safeTop, maxAllowedTop);
    left = clamp(left, safeLeft, maxAllowedLeft);

    popupEl.style.left = `${Math.round(left)}px`;
    popupEl.style.top = `${Math.round(top)}px`;
  }

  function scheduleLayoutAdjust() {
    if (!visible || disposed) return;
    if (layoutRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(layoutRafId);
      layoutRafId = null;
    }
    const run = () => {
      layoutRafId = null;
      if (!visible || disposed) return;
      applyAdaptiveSize();
      if (userDragged) {
        clampPosition();
      } else if (lastAnchorRect) {
        positionNearAnchor(lastAnchorRect);
      } else {
        clampPosition();
      }
      updateOverflowState();
      if (moreMenuOpen) {
        positionMoreMenu();
      }
    };
    if (typeof requestAnimationFrame === "function") {
      layoutRafId = requestAnimationFrame(run);
    } else {
      run();
    }
  }

  // ───────────────────────────── 顶部拖拽与右下角缩放 ───────────────────────

  function stopActiveDrag() {
    if (activeDragCleanup) {
      activeDragCleanup();
      activeDragCleanup = null;
    }
  }

  function stopActiveResize() {
    if (activeResizeCleanup) {
      activeResizeCleanup();
      activeResizeCleanup = null;
    }
  }

  function onHeadMouseDown(e) {
    if (e.button !== 0 || disposed) return;
    const target = e.target;
    if (
      target &&
      typeof target.closest === "function" &&
      target.closest("button, select, input, textarea, a")
    ) {
      return;
    }
    e.preventDefault();
    lastInsideInteractionTs = Date.now();
    closeMoreMenu();
    stopActiveDrag();

    const startX = e.clientX;
    const startY = e.clientY;
    const box = measurePopupBox();
    const startLeft = box.left;
    const startTop = box.top;

    headEl.classList.add("is-dragging");

    const onMove = (ev) => {
      const { vw, vh, safeLeft, safeRight, safeTop, safeBottom } = getSafeViewportBounds();
      const cur = measurePopupBox();
      const nx = clamp(
        startLeft + (ev.clientX - startX),
        safeLeft,
        Math.max(safeLeft, vw - safeRight - cur.width)
      );
      const ny = clamp(
        startTop + (ev.clientY - startY),
        safeTop,
        Math.max(safeTop, vh - safeBottom - cur.height)
      );
      popupEl.style.left = `${Math.round(nx)}px`;
      popupEl.style.top = `${Math.round(ny)}px`;
      userDragged = true;
    };

    const onUp = () => {
      stopActiveDrag();
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    globalThis.window?.addEventListener?.("blur", onUp);

    activeDragCleanup = () => {
      headEl.classList.remove("is-dragging");
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      globalThis.window?.removeEventListener?.("blur", onUp);
    };
  }

  function onResizeMouseDown(e) {
    if (e.button !== 0 || disposed) return;
    e.preventDefault();
    e.stopPropagation();
    lastInsideInteractionTs = Date.now();
    closeMoreMenu();
    stopActiveResize();

    const startX = e.clientX;
    const startY = e.clientY;
    const box = measurePopupBox();
    const startW = box.width;
    const startH = box.height;
    let latestW = Math.round(startW);
    let latestH = Math.round(startH);

    popupEl.classList.add("is-resized");
    popupEl.style.width = `${latestW}px`;
    popupEl.style.height = `${latestH}px`;

    const onMove = (ev) => {
      const { vw, vh, safeRight, safeBottom } = getSafeViewportBounds();
      const curLeft = parseFloat(popupEl.style.left) || box.left || VIEWPORT_MARGIN;
      const curTop = parseFloat(popupEl.style.top) || box.top || VIEWPORT_MARGIN;
      const maxW = Math.max(MIN_POPUP_WIDTH, vw - safeRight - curLeft);
      const maxH = Math.max(MIN_POPUP_HEIGHT, vh - safeBottom - curTop);
      latestW = Math.round(clamp(startW + (ev.clientX - startX), MIN_POPUP_WIDTH, maxW));
      latestH = Math.round(clamp(startH + (ev.clientY - startY), MIN_POPUP_HEIGHT, maxH));
      popupEl.style.width = `${latestW}px`;
      popupEl.style.height = `${latestH}px`;
      popupEl.style.maxHeight = `${Math.round(maxH)}px`;
      sessionResized = true;
      updateOverflowState();
    };

    const onUp = () => {
      stopActiveResize();
      if (sessionResized) {
        userResizedSize = { width: latestW, height: latestH };
        persistUserSize(userResizedSize);
      }
      updateOverflowState();
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    globalThis.window?.addEventListener?.("blur", onUp);

    activeResizeCleanup = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      globalThis.window?.removeEventListener?.("blur", onUp);
    };
  }

  headEl.addEventListener("mousedown", onHeadMouseDown);
  resizeHandleEl.addEventListener("mousedown", onResizeMouseDown);

  // ───────────────────────────── 全局文档级事件监听 ─────────────────────────

  function isProtectedOverlayTarget(target) {
    if (!target || typeof target.closest !== "function") return false;
    return Boolean(
      target.closest(
        ".mzt-popup, .mzt-trigger-btn, .mzt-trigger-layer, .mzt-dialog-card, .mzt-dialog-layer, .mzt-toast-layer, .mzt-sponsor-nudge, .modal, .modal-backdrop, .palette-backdrop"
      )
    );
  }

  function hasHigherOverlayOpen() {
    if (typeof document === "undefined") return false;
    try {
      const nodes = document.querySelectorAll(
        ".mzt-dialog-card, .modal, .modal-backdrop, .palette-backdrop"
      );
      for (const node of nodes) {
        if (!node || node.hidden || node.classList?.contains("is-hidden")) continue;
        const st = globalThis.getComputedStyle?.(node);
        if (st && (st.display === "none" || st.visibility === "hidden")) continue;
        return true;
      }
    } catch {
      // 忽略检测异常
    }
    return false;
  }

  function onDocOutsideDown(e) {
    if (!visible || disposed || activeDragCleanup || activeResizeCleanup) return;
    const target = e.target;

    // 弹窗内部点击/交互：记录交互时间戳，仅在点在「更多」菜单及按钮外时收起菜单，绝不关闭弹窗
    if (target && popupEl.contains(target)) {
      lastInsideInteractionTs = Date.now();
      if (moreMenuOpen && !moreMenuEl.contains(target) && !moreBtn.contains(target)) {
        closeMoreMenu();
      }
      return;
    }

    // 点在弹窗外部：先收起「更多」菜单
    if (moreMenuOpen) {
      closeMoreMenu();
    }

    if (pinned) return;

    // 若用户点击在插件子浮卡（赞助 / 密钥管理 / 整篇翻译）或宿主模态框/命令面板中，不误关
    if (isProtectedOverlayTarget(target)) {
      return;
    }

    hide(false);
  }

  function onDocKeyDown(e) {
    if (!visible || disposed) return;
    if (e.key === "Escape" && !e.isComposing) {
      if (e.defaultPrevented || hasHigherOverlayOpen()) return;
      // 逐层收起：先关 ⋯ 更多菜单 -> 再关引擎/语言抽屉 -> 最后关闭弹窗
      if (moreMenuOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeMoreMenu();
        return;
      }
      if (drawerExpanded) {
        e.preventDefault();
        e.stopPropagation();
        toggleDrawer(false);
        return;
      }
      if (!pinned || popupEl.contains(document.activeElement)) {
        e.preventDefault();
        e.stopPropagation();
        hide(true);
      }
    }
  }

  function onWindowResize() {
    if (!visible || disposed) return;
    if (getSettings().keepPopupSize && userResizedSize) {
      applyStoredSize();
    } else if (!sessionResized) {
      applyAdaptiveSize();
    }
    clampPosition();
    updateOverflowState();
    if (moreMenuOpen) {
      positionMoreMenu();
    }
  }

  document.addEventListener("pointerdown", onDocOutsideDown, true);
  document.addEventListener("mousedown", onDocOutsideDown, true);
  document.addEventListener("keydown", onDocKeyDown);
  globalThis.window?.addEventListener?.("resize", onWindowResize);

  // 监听运行时任务与设置变化，增量同步流式结果/字号/行高/按钮显隐/下拉列表
  const unsubTask =
    typeof rt?.on === "function"
      ? rt.on("task", (task) => {
          if (disposed || !visible) return;
          update(task);
        })
      : null;

  const unsubSettings =
    typeof rt?.on === "function"
      ? rt.on("settings", () => {
          if (disposed) return;
          lastSvcSig = "";
          if (pendingFontSizeToSave === null) {
            const cfgFs = Number(getSettings().fontSize);
            activeFontSize = Number.isFinite(cfgFs)
              ? clamp(Math.round(cfgFs), MIN_FONT_SIZE, MAX_FONT_SIZE)
              : null;
          }
          if (visible) {
            update(currentTask);
            if (getSettings().keepPopupSize && userResizedSize && !sessionResized) {
              applyStoredSize();
              clampPosition();
            } else if (!getSettings().keepPopupSize && !sessionResized) {
              applyAdaptiveSize();
              clampPosition();
            }
            updateOverflowState();
          }
        })
      : null;

  // ───────────────────────────── 公共控制器 API ─────────────────────────────

  function update(task) {
    if (disposed) return;
    const prevTaskId = currentTask?.id;
    const prevStatus = currentTask?.status;
    currentTask = task ?? rt?.currentTask ?? null;

    if (prevTaskId && currentTask?.id && prevTaskId !== currentTask.id) {
      lastStreamState = null;
      lastSyncedRawTaskId = null;
      bodyEl.scrollTop = 0;
    }

    const prevResultSig = lastResultSig;
    updateHeaderMeta(currentTask);
    updateSelectors(currentTask);
    updateRawSection(currentTask);
    updateManualAndResult(currentTask);
    updateFooterButtons(currentTask);

    if (visible) {
      const statusChanged = prevStatus !== currentTask?.status;
      const contentChanged = lastResultSig !== prevResultSig;
      if (statusChanged || contentChanged || prevTaskId !== currentTask?.id) {
        applyAdaptiveSize();
        if (userDragged) {
          clampPosition();
        } else if (lastAnchorRect) {
          positionNearAnchor(lastAnchorRect);
        } else {
          clampPosition();
        }
        // 在下一帧 DOM 完成重排后再复校一次位置，彻底消除首次测量 height 偏小导致的底边越界
        scheduleLayoutAdjust();
      }
      updateOverflowState();
      scheduleOverflowCheck();
    }
  }

  function show(anchorRect, task) {
    if (disposed) return;
    if (anchorRect) {
      lastAnchorRect = {
        left: anchorRect.left,
        top: anchorRect.top,
        right: anchorRect.right,
        bottom: anchorRect.bottom,
        width: anchorRect.width,
        height: anchorRect.height,
      };
    }

    const wasVisible = visible;
    if (!wasVisible) {
      visible = true;
      sessionResized = false;
      userDragged = false;
      popupEl.classList.remove("is-hidden");
    }

    update(task !== undefined ? task : currentTask ?? rt?.currentTask ?? null);

    if (getSettings().keepPopupSize && userResizedSize && !sessionResized) {
      applyStoredSize();
    } else if (!sessionResized) {
      applyAdaptiveSize();
    }

    if (!(pinned && wasVisible && userDragged)) {
      positionNearAnchor(lastAnchorRect);
    } else {
      clampPosition();
    }

    updateOverflowState();
    scheduleOverflowCheck();
  }

  function hide(force = false) {
    if (disposed) return false;
    if (!visible) return false;
    if (!force && pinned) return false;

    stopActiveDrag();
    stopActiveResize();
    closeMoreMenu();
    flushPendingFontSizeSave();
    if (fontHudTimer !== null) {
      clearTimeout(fontHudTimer);
      fontHudTimer = null;
    }
    fontHudEl.classList.remove("is-visible");
    fontHudEl.hidden = true;
    if (drawerExpanded) {
      drawerExpanded = false;
      drawerEl.hidden = true;
      metaBtn.classList.remove("is-open");
      metaBtn.setAttribute("aria-expanded", "false");
    }
    if (rawExpanded) {
      rawExpanded = false;
      applyRawExpandedState();
    }
    if (layoutRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(layoutRafId);
      layoutRafId = null;
    }
    if (overflowRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(overflowRafId);
      overflowRafId = null;
    }

    if (force && pinned) {
      setPinned(false);
    }

    visible = false;
    sessionResized = false;
    userDragged = false;
    popupEl.classList.add("is-hidden");
    bodyWrapEl.classList.remove("is-overflow-bottom", "is-overflow-top");

    try {
      actions.onHide?.();
    } catch {
      // 忽略回调异常
    }
    return true;
  }

  function isVisible() {
    return visible && !disposed;
  }

  function isPinned() {
    return pinned && !disposed;
  }

  function isInteracting() {
    if (disposed || !visible) return false;
    if (activeDragCleanup || activeResizeCleanup) return true;
    if (moreMenuOpen || drawerExpanded) return true;
    if (Date.now() - lastInsideInteractionTs < 400) return true;
    const activeEl = typeof document !== "undefined" ? document.activeElement : null;
    if (activeEl && popupEl.contains(activeEl)) return true;
    return false;
  }

  function hideIfUnpinned() {
    return hide(false);
  }

  function setReadingMode(isReading) {
    const next = Boolean(isReading);
    if (readingMode === next) return;
    readingMode = next;
    if (!disposed) {
      updateFooterButtons(currentTask);
    }
  }

  // ───────────────────────────── 无打扰轻巧悬浮图标触发器（Issue 8） ──────────
  let triggerLayerEl = null;
  let triggerHoverTimer = null;
  let triggerActivateFn = null;

  function hideTriggerIcon() {
    if (triggerHoverTimer !== null) {
      clearTimeout(triggerHoverTimer);
      triggerHoverTimer = null;
    }
    triggerActivateFn = null;
    if (triggerLayerEl) {
      try {
        triggerLayerEl.remove();
      } catch {
        // 忽略
      }
      triggerLayerEl = null;
    }
  }

  function isTriggerIconVisible() {
    return Boolean(triggerLayerEl && triggerLayerEl.isConnected && !disposed);
  }

  function showTriggerIcon({ anchorRect, onActivate, behavior = "hover" } = {}) {
    if (disposed || typeof document === "undefined" || !document.body) return false;
    if (!anchorRect || typeof onActivate !== "function") return false;
    hideTriggerIcon();
    triggerActivateFn = onActivate;

    const { vw, vh, safeLeft, safeRight, safeTop, safeBottom } = getSafeViewportBounds();
    const badgeSize = 26;
    const rawRight = Number.isFinite(Number(anchorRect.right)) ? Number(anchorRect.right) : Number(anchorRect.left || 0);
    const rawLeft = Number.isFinite(Number(anchorRect.left)) ? Number(anchorRect.left) : rawRight;
    const rawTop = Number.isFinite(Number(anchorRect.top)) ? Number(anchorRect.top) : 0;
    const rawBottom = Number.isFinite(Number(anchorRect.bottom)) ? Number(anchorRect.bottom) : rawTop + 18;

    // 优先浮于选区末端右上方（不遮挡同行紧随其后的正文文字），顶部空间不足时自动落至右下方，并严格夹紧在安全视口内
    let left = rawRight - 2;
    if (left + badgeSize > vw - safeRight) {
      left = rawLeft - badgeSize + 2;
    }
    left = clamp(left, safeLeft, Math.max(safeLeft, vw - safeRight - badgeSize));
    let top = rawTop - badgeSize - 4;
    if (top < safeTop) {
      top = rawBottom + 5;
    }
    top = clamp(top, safeTop, Math.max(safeTop, vh - safeBottom - badgeSize));

    const layer = el("div", {
      class: "mzt-trigger-layer",
      dataset: { plugin: "morz-translate" },
      style: { zIndex: String(TRIGGER_BADGE_Z_INDEX) },
    });

    const isHoverMode = behavior !== "click";
    const tipText = isHoverMode
      ? L(i18n, "trigger.hoverTip", "悬停或点击翻译选中内容", "Hover or click to translate selection")
      : L(i18n, "trigger.clickTip", "点击翻译选中内容", "Click to translate selection");

    const fireActivate = () => {
      const fn = triggerActivateFn;
      hideTriggerIcon();
      if (typeof fn === "function") {
        fn();
      }
    };

    const btn = el(
      "button",
      {
        type: "button",
        class: "mzt-trigger-btn",
        title: tipText,
        aria: { label: tipText },
        style: {
          left: `${Math.round(left)}px`,
          top: `${Math.round(top)}px`,
        },
        on: {
          mousedown: (e) => {
            e.preventDefault();
            e.stopPropagation();
          },
          click: (e) => {
            e.preventDefault();
            e.stopPropagation();
            fireActivate();
          },
          mouseenter: () => {
            if (!isHoverMode) return;
            btn.classList.add("is-dwelling");
            if (triggerHoverTimer !== null) clearTimeout(triggerHoverTimer);
            triggerHoverTimer = setTimeout(() => {
              triggerHoverTimer = null;
              fireActivate();
            }, 160);
          },
          mouseleave: () => {
            btn.classList.remove("is-dwelling");
            if (triggerHoverTimer !== null) {
              clearTimeout(triggerHoverTimer);
              triggerHoverTimer = null;
            }
          },
        },
      },
      svgIcon("languages", 14)
    );

    layer.appendChild(btn);
    document.body.appendChild(layer);
    triggerLayerEl = layer;
    return true;
  }

  function getElement() {
    return popupEl;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    visible = false;
    pinned = false;
    drawerExpanded = false;
    rawExpanded = false;
    moreMenuOpen = false;
    lastInsideInteractionTs = 0;

    hideTriggerIcon();
    stopActiveDrag();
    stopActiveResize();

    if (copyFeedbackTimer !== null) {
      clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = null;
    }
    if (fontZoomSaveTimer !== null) {
      clearTimeout(fontZoomSaveTimer);
      fontZoomSaveTimer = null;
    }
    pendingFontSizeToSave = null;
    if (fontHudTimer !== null) {
      clearTimeout(fontHudTimer);
      fontHudTimer = null;
    }
    if (layoutRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(layoutRafId);
      layoutRafId = null;
    }
    if (overflowRafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(overflowRafId);
      overflowRafId = null;
    }
    if (bodyResizeObserver) {
      try {
        bodyResizeObserver.disconnect();
      } catch {
        // 忽略断开异常
      }
      bodyResizeObserver = null;
    }

    popupEl.removeEventListener("wheel", onPopupWheel, false);
    bodyEl.removeEventListener("scroll", onBodyScroll);
    headEl.removeEventListener("mousedown", onHeadMouseDown);
    resizeHandleEl.removeEventListener("mousedown", onResizeMouseDown);
    document.removeEventListener("pointerdown", onDocOutsideDown, true);
    document.removeEventListener("mousedown", onDocOutsideDown, true);
    document.removeEventListener("keydown", onDocKeyDown);
    globalThis.window?.removeEventListener?.("resize", onWindowResize);

    if (typeof unsubTask === "function") {
      try {
        unsubTask();
      } catch {
        // 忽略退订异常
      }
    }
    if (typeof unsubSettings === "function") {
      try {
        unsubSettings();
      } catch {
        // 忽略退订异常
      }
    }

    layerEl.remove();
    currentTask = null;
    lastAnchorRect = null;
  }

  return {
    show,
    update,
    hide,
    hideIfUnpinned,
    showTriggerIcon,
    hideTriggerIcon,
    isTriggerIconVisible,
    isVisible,
    isPinned,
    isInteracting,
    setReadingMode,
    getElement,
    dispose,
  };
}
