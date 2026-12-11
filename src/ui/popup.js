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
import {
  el,
  svgIcon,
  populateServiceSelect,
  populateLangSelect,
  renderTaskResultContent,
  copyText,
} from "./dom.js";

const POPUP_SIZE_STORAGE_KEY = "popup_size";
const VIEWPORT_MARGIN = 8;
const MIN_POPUP_WIDTH = 280;
const MIN_POPUP_HEIGHT = 140;
const DEFAULT_MAX_ADAPTIVE_WIDTH = 520;
const ZOTERO_ASPECT_RATIO = 0.75;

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

  try {
    readingMode = Boolean(ctx?.ui?.viewMode?.()?.reading);
  } catch {
    readingMode = false;
  }

  const getSettings = () => rt?.settings || {};

  const notifyError = (err) => {
    try {
      const msg = err?.message || String(err || L(i18n, "err.unknown", "操作失败", "Action failed"));
      ctx?.ui?.notice?.(msg, { kind: "error", timeout: 4500 });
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
    moreSupportItem
  );

  // 右下角真实缩放手柄（兼容 .mzt-resize-handle 与 .mzt-popup-resize）
  const resizeHandleEl = el("div", {
    class: "mzt-resize-handle mzt-popup-resize",
    title: L(i18n, "popup.resizeHint", "拖拽调整弹窗大小", "Drag to resize popup"),
    aria: { hidden: "true" },
  });

  popupEl.append(headEl, drawerEl, rawWrapEl, bodyWrapEl, footEl, moreMenuEl, resizeHandleEl);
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
        updateOverflowState();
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
    const { vh } = getViewportSize();
    const footRect = footEl.getBoundingClientRect?.();
    const footHeight = footRect?.height || 34;
    const spaceAbove = footRect && footRect.top > 0 ? footRect.top - VIEWPORT_MARGIN - 6 : 300;
    const spaceBelow = footRect && footRect.bottom > 0 ? vh - footRect.bottom - VIEWPORT_MARGIN - 6 : 0;

    if (spaceAbove < 170 && spaceBelow > spaceAbove) {
      moreMenuEl.classList.add("is-downward");
      moreMenuEl.style.bottom = "";
      moreMenuEl.style.top = "calc(100% + 6px)";
      moreMenuEl.style.maxHeight = `${Math.max(140, Math.min(340, Math.floor(spaceBelow)))}px`;
    } else {
      moreMenuEl.classList.remove("is-downward");
      moreMenuEl.style.top = "";
      moreMenuEl.style.bottom = `${Math.round(footHeight + 6)}px`;
      moreMenuEl.style.maxHeight = `${Math.max(140, Math.min(340, Math.floor(spaceAbove)))}px`;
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
    const fontSize = cfg.fontSize || 13;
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
      lastStreamState.fontSize === fontSize &&
      lastStreamState.lineHeight === lineHeight
    ) {
      const cursorEl = resultSlotEl.querySelector(".mzt-streaming-cursor");
      if (cursorEl) {
        const nextText = String(task.result ?? "");
        if (cursorEl.textContent !== nextText) {
          cursorEl.textContent = nextText;
          updateOverflowState();
        }
        return;
      }
    }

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
      fontSize,
      lineHeight,
      cfg.showPlayBtn ? "1" : "0",
      detectIsZh(i18n) ? "zh" : "en",
    ].join("\u001f");

    if (resultSig === lastResultSig) return;
    lastResultSig = resultSig;

    const rendered = renderTaskResultContent(task, {
      i18n,
      fontSize,
      lineHeight,
      showPlayBtn: Boolean(cfg.showPlayBtn),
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
      onTranslateNow: () => handleManualTranslate(),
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

  function applyStoredSize() {
    if (!userResizedSize) return;
    const { vw, vh } = getViewportSize();
    const w = clamp(userResizedSize.width, MIN_POPUP_WIDTH, Math.max(MIN_POPUP_WIDTH, vw - VIEWPORT_MARGIN * 2));
    const h = clamp(userResizedSize.height, MIN_POPUP_HEIGHT, Math.max(MIN_POPUP_HEIGHT, vh - VIEWPORT_MARGIN * 2));
    popupEl.classList.add("is-resized");
    popupEl.style.width = `${Math.round(w)}px`;
    popupEl.style.height = `${Math.round(h)}px`;
  }

  /**
   * Zotero 0.75 高宽比自适应尺寸算法：
   * 未开启 keepPopupSize 且当前会话未手动缩放时，按 scrollHeight / scrollWidth > 0.75 渐进加宽并限制在视口内。
   */
  function applyAdaptiveSize() {
    if (!visible || disposed) return;
    const cfg = getSettings();

    if (sessionResized) return;
    if (cfg.keepPopupSize && userResizedSize) {
      applyStoredSize();
      return;
    }

    popupEl.classList.remove("is-resized");
    popupEl.style.height = "";

    const { vw } = getViewportSize();
    const maxW = Math.min(DEFAULT_MAX_ADAPTIVE_WIDTH, Math.max(MIN_POPUP_WIDTH, vw - 24));

    if (cfg.hidePopupTextarea) {
      popupEl.style.width = `${Math.min(maxW, 320)}px`;
      return;
    }

    // 根据内容形态给出合理初始宽度
    const resLen = String(currentTask?.result || currentTask?.dict?.summaryText || "").length;
    let w = 320;
    if (currentTask?.dict) {
      w = 360;
    } else if (Array.isArray(currentTask?.pairs) && currentTask.pairs.length > 0) {
      w = 400;
    } else if (resLen > 240) {
      w = 440;
    } else if (resLen > 90) {
      w = 380;
    }
    w = clamp(w, MIN_POPUP_WIDTH, maxW);
    popupEl.style.width = `${Math.round(w)}px`;

    // Zotero 0.75 高宽比迭代扩展（在真实浏览器测量 scrollHeight / scrollWidth）
    for (let iter = 0; iter < 8; iter++) {
      const sh = bodyEl.scrollHeight || 0;
      const sw = bodyEl.scrollWidth || bodyEl.clientWidth || 0;
      if (sh <= 0 || sw <= 0) break;
      if (sh / sw > ZOTERO_ASPECT_RATIO && w < maxW) {
        w = Math.min(maxW, Math.round(w * 1.18 + 20));
        popupEl.style.width = `${Math.round(w)}px`;
      } else {
        break;
      }
    }
  }

  function measurePopupBox() {
    const rect = popupEl.getBoundingClientRect?.() || { width: 0, height: 0, left: 0, top: 0 };
    const width = rect.width || parseFloat(popupEl.style.width) || 340;
    const height = rect.height || parseFloat(popupEl.style.height) || 220;
    const left = Number.isFinite(rect.left) && rect.width ? rect.left : parseFloat(popupEl.style.left) || VIEWPORT_MARGIN;
    const top = Number.isFinite(rect.top) && rect.height ? rect.top : parseFloat(popupEl.style.top) || VIEWPORT_MARGIN;
    return { width, height, left, top };
  }

  function clampPosition() {
    if (!visible || disposed) return;
    const { vw, vh } = getViewportSize();
    const { width, height, left, top } = measurePopupBox();
    const nextLeft = clamp(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN));
    const nextTop = clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN));
    popupEl.style.left = `${Math.round(nextLeft)}px`;
    popupEl.style.top = `${Math.round(nextTop)}px`;
  }

  function positionNearAnchor(anchorRect) {
    if (!visible || disposed) return;
    const { vw, vh } = getViewportSize();
    const { width: pw, height: ph } = measurePopupBox();

    if (!anchorRect || typeof anchorRect !== "object") {
      const left = clamp((vw - pw) / 2, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - pw - VIEWPORT_MARGIN));
      const top = clamp(vh * 0.25, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - ph - VIEWPORT_MARGIN));
      popupEl.style.left = `${Math.round(left)}px`;
      popupEl.style.top = `${Math.round(top)}px`;
      return;
    }

    const aLeft = Number.isFinite(anchorRect.left) ? anchorRect.left : vw / 2 - pw / 2;
    const aTop = Number.isFinite(anchorRect.top) ? anchorRect.top : vh / 3;
    const aBottom = Number.isFinite(anchorRect.bottom) ? anchorRect.bottom : aTop + 20;

    const gap = 8;
    let left = clamp(aLeft, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - pw - VIEWPORT_MARGIN));
    let top = aBottom + gap;

    if (top + ph > vh - VIEWPORT_MARGIN) {
      const aboveTop = aTop - ph - gap;
      if (aboveTop >= VIEWPORT_MARGIN) {
        top = aboveTop;
      } else {
        // 上下空间均紧张时选空间更大的一侧并夹紧视口
        const spaceBelow = vh - aBottom;
        const spaceAbove = aTop;
        top =
          spaceAbove > spaceBelow
            ? VIEWPORT_MARGIN
            : clamp(vh - ph - VIEWPORT_MARGIN, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - ph - VIEWPORT_MARGIN));
      }
    }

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
      const { vw, vh } = getViewportSize();
      const cur = measurePopupBox();
      const nx = clamp(
        startLeft + (ev.clientX - startX),
        VIEWPORT_MARGIN,
        Math.max(VIEWPORT_MARGIN, vw - cur.width - VIEWPORT_MARGIN)
      );
      const ny = clamp(
        startTop + (ev.clientY - startY),
        VIEWPORT_MARGIN,
        Math.max(VIEWPORT_MARGIN, vh - cur.height - VIEWPORT_MARGIN)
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
      const { vw, vh } = getViewportSize();
      const curLeft = parseFloat(popupEl.style.left) || box.left || VIEWPORT_MARGIN;
      const curTop = parseFloat(popupEl.style.top) || box.top || VIEWPORT_MARGIN;
      const maxW = Math.max(MIN_POPUP_WIDTH, vw - curLeft - VIEWPORT_MARGIN);
      const maxH = Math.max(MIN_POPUP_HEIGHT, vh - curTop - VIEWPORT_MARGIN);
      latestW = Math.round(clamp(startW + (ev.clientX - startX), MIN_POPUP_WIDTH, maxW));
      latestH = Math.round(clamp(startH + (ev.clientY - startY), MIN_POPUP_HEIGHT, maxH));
      popupEl.style.width = `${latestW}px`;
      popupEl.style.height = `${latestH}px`;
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
        ".mzt-popup, .mzt-dialog-card, .mzt-dialog-layer, .modal, .modal-backdrop, .palette-backdrop"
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

    updateHeaderMeta(currentTask);
    updateSelectors(currentTask);
    updateRawSection(currentTask);
    updateManualAndResult(currentTask);
    updateFooterButtons(currentTask);

    if (visible) {
      const statusChanged = prevStatus !== currentTask?.status;
      if (statusChanged || prevTaskId !== currentTask?.id) {
        applyAdaptiveSize();
        if (userDragged) {
          clampPosition();
        } else if (lastAnchorRect) {
          positionNearAnchor(lastAnchorRect);
        } else {
          clampPosition();
        }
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

    stopActiveDrag();
    stopActiveResize();

    if (copyFeedbackTimer !== null) {
      clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = null;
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
    isVisible,
    isPinned,
    isInteracting,
    setReadingMode,
    getElement,
    dispose,
  };
}
