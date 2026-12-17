// 右侧栏翻译面板控制器（ctx.ui.panel）
// 彻底解决 v1.0 全部缺陷：
// 1. 绝不在 refresh() 中调用 areas.replaceChildren()，以 CSS Flexbox .is-reversed 与动态
//    .mzt-pane-top/.mzt-pane-bottom 切换上下顺序，100% 保留输入框焦点、光标与中文 IME 组词；
// 2. 可上下拖拽分隔条（持久化至 ctx.storage）+ 双击复位 1:1，严格注销全局拖动监听零泄漏；
// 3. 修复 userTyped 死锁（清空文本框或编辑器新选区时自动恢复同步）与 fromPanel 原文空白缺陷；
// 4. 译文区「富展示 / 编辑」双模：默认渲染完整词典卡片/音标发音/逐句对照/流式/错误卡片，
//    切入编辑模式时实时回写 task.result，供「加入笔记」和「复制译文」直接使用；
// 5. Zotero 风格快捷选项网格（各行独立显隐）+ 底部元信息条 + 内嵌可折叠搜索历史抽屉。
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止 innerHTML、禁止动态代码执行。

import { isRtlLang, getLangName } from "../core/languages.js";
import {
  el,
  svgIcon,
  populateServiceSelect,
  populateLangSelect,
  renderTaskResultContent,
  copyText,
} from "./dom.js";
import { notifyPlugin } from "./overlay.js";

const PANEL_ID = "translate";
const RATIO_STORAGE_KEY = "panel_ratio";
const DEFAULT_RATIO = 0.48;
const MIN_RATIO = 0.15;
const MAX_RATIO = 0.85;
const MAX_VISIBLE_HISTORY = 60;

// Morz ui.panel 要求 24x24 SVG <path .../> 片段
const PANEL_ICON_PATH =
  '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>';

const SVG_NS = "http://www.w3.org/2000/svg";

function makeCoffeeIcon(size = 13) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("xmlns", SVG_NS);
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", "mzt-icon mzt-icon-coffee");
  const paths = [
    "M10 2v2",
    "M14 2v2",
    "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",
    "M6 2v2",
  ];
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
  }
  return svg;
}

function clampRatio(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_RATIO;
  return Math.max(MIN_RATIO, Math.min(MAX_RATIO, Math.round(n * 1000) / 1000));
}

function makeI18nHelper(i18n, ctx) {
  const isZh = () => {
    try {
      if (typeof i18n?.isZh === "function") return Boolean(i18n.isZh());
      if (typeof i18n?.lang === "function") {
        return String(i18n.lang() || "").toLowerCase().startsWith("zh");
      }
      const hostLang = ctx?.i18n?.language?.();
      if (hostLang) return String(hostLang).toLowerCase().startsWith("zh");
    } catch {
      // 忽略并走默认中文
    }
    return true;
  };

  const L = (key, zh, en, vars) => {
    try {
      if (typeof i18n?.t === "function") {
        const v = vars !== undefined ? i18n.t(key, vars) : i18n.t(key);
        if (typeof v === "string" && v && v !== key) return v;
      }
    } catch {
      // 忽略并回退
    }
    let out = isZh() ? zh : en;
    if (vars && typeof vars === "object") {
      out = out.replace(/\{(\w+)\}/g, (m, k) =>
        vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m
      );
    }
    return out;
  };

  return { isZh, L };
}

function notify(ctx, msg, kind = "info", timeout) {
  notifyPlugin(ctx, String(msg || ""), {
    kind,
    timeout: timeout ?? (kind === "error" ? 5000 : 3000),
  });
}

function getServiceLabel(services, serviceId, settings, i18n) {
  if (!serviceId) return "";
  try {
    if (typeof services?.getServiceDisplayName === "function") {
      const label = services.getServiceDisplayName(serviceId, settings, i18n);
      if (label) return label;
    }
  } catch {
    // 忽略并回退
  }
  return String(serviceId);
}

function formatRelativeTime(ts, isZh) {
  const num = Number(ts);
  if (!Number.isFinite(num) || num <= 0) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - num) / 1000));
  if (diffSec < 60) return isZh ? "刚刚" : "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isZh ? `${diffMin}分钟前` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isZh ? `${diffHr}小时前` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return isZh ? `${diffDay}天前` : `${diffDay}d ago`;
  const d = new Date(num);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function getFirstDictAudio(task) {
  const phonetics = task?.dict?.phonetics;
  if (!Array.isArray(phonetics)) return "";
  const hit = phonetics.find((p) => p && typeof p.audio === "string" && p.audio.trim());
  return hit ? hit.audio.trim() : "";
}

function buildResultSignature(task, settings, uiLang) {
  if (!task) return `empty|${uiLang}`;
  const pairsSig = Array.isArray(task.pairs)
    ? task.pairs
        .map((p) => `${p.status || ""}:${(p.dst || "").length}:${p.error || ""}`)
        .join(",")
    : "";
  const dictSig = task.dict
    ? `${task.dict.word || ""}:${task.dict.meanings?.length || 0}:${task.dict.phonetics?.length || 0}:${task.dict.examples?.length || 0}`
    : "";
  return [
    task.id || "",
    task.status || "",
    task.mode || "",
    task.bySentence ? "1" : "0",
    task.service || "",
    task.to || "",
    task.skipReason || "",
    task.error || "",
    String(task.result || "").length,
    String(task.result || "").slice(-24),
    pairsSig,
    dictSig,
    settings?.fontSize || "",
    settings?.lineHeight || "",
    settings?.showPlayBtn ? "1" : "0",
    uiLang,
  ].join("|");
}

function computeServiceOptionsSignature(services, settings, i18n, selectedId) {
  const effIncludeUnconfigured = !settings?.hideUnconfiguredServices;
  let list = [];
  if (typeof services?.getSelectableServices === "function") {
    list = services.getSelectableServices("sentence", settings, {
      includeUnconfigured: effIncludeUnconfigured,
      includeDisabled: false,
    });
  } else {
    list = services?.SENTENCE_SERVICES || [];
  }
  const parts = list.map((s) => `${s.id}:${getServiceLabel(services, s, settings, i18n)}`);
  if (selectedId && !list.some((s) => s.id === selectedId)) {
    parts.push(`sel:${selectedId}:${getServiceLabel(services, selectedId, settings, i18n)}`);
  }
  return parts.join("\u0001");
}

/**
 * 创建右侧栏翻译面板控制器。
 */
export function createPanelController({ ctx, rt, services, i18n, actions = {} } = {}) {
  const { isZh, L } = makeI18nHelper(i18n, ctx);

  // 跨面板激活保留的持久态（绝不存 DOM 节点）
  const state = {
    raw: "",
    result: "",
    ratio: DEFAULT_RATIO,
    ratioLoaded: false,
    userTyped: false,
    editMode: false,
    historyOpen: false,
    historyQuery: "",
    readingMode: null,
    syncedTaskId: null,
    syncedTaskRaw: "",
    viewedHistoryTask: null,
  };

  let registered = false;
  let disposed = false;
  let unsubPanel = null;
  const rtUnsubs = [];

  // 当前已挂载的视图实例（每次 render() 重建，绝不复用已卸载 DOM）
  let activeView = null;

  const isReadingNow = () => {
    if (state.readingMode !== null) {
      return Boolean(state.readingMode);
    }
    try {
      const vm = ctx?.ui?.viewMode?.();
      if (vm && typeof vm.reading === "boolean") {
        return vm.reading;
      }
    } catch {
      // 忽略
    }
    return false;
  };

  const cleanupActiveView = () => {
    if (!activeView) return;
    const prev = activeView;
    activeView = null;
    try {
      prev.cleanup?.();
    } catch {
      // 忽略清理异常
    }
  };

  const loadPersistedRatio = async () => {
    if (state.ratioLoaded || disposed) return;
    state.ratioLoaded = true;
    try {
      if (typeof ctx?.storage?.get === "function") {
        const saved = await ctx.storage.get(RATIO_STORAGE_KEY);
        if (saved !== undefined && saved !== null && !disposed) {
          state.ratio = clampRatio(saved);
          activeView?.applyLayout?.();
        }
      }
    } catch {
      // 存储不可用时使用默认比例
    }
  };

  const savePersistedRatio = (ratio) => {
    const val = clampRatio(ratio);
    state.ratio = val;
    try {
      const p = ctx?.storage?.set?.(RATIO_STORAGE_KEY, val);
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {
      // 忽略持久化异常
    }
  };

  const getActiveDisplayTask = () => state.viewedHistoryTask || rt?.currentTask || null;

  const readEditorSelectionText = () => {
    try {
      if (typeof actions.getSelectionText === "function") {
        return String(actions.getSelectionText() || "").trim();
      }
      return String(ctx?.active?.selection?.()?.text || "").trim();
    } catch {
      return "";
    }
  };

  const renderPanelDom = () => {
    // 每次激活重绘前彻底清理上次渲染残留的全局监听（如拖动中切走面板）
    cleanupActiveView();

    const dragCleanups = new Set();
    const stopAllDrags = () => {
      for (const fn of [...dragCleanups]) {
        try {
          fn();
        } catch {
          // 忽略
        }
      }
      dragCleanups.clear();
    };

    const root = el("div", { class: "mzt-panel" });

    // ── 0. 顶部极简墨译品牌条 + 使用帮助 ? + 一键直达完整设置按钮 ⚙️ ──
    const helpBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn mzt-help-btn",
        title: L("btn.openHelpTip", "使用帮助与新手指南", "User Guide & Help"),
        aria: { label: L("btn.openHelp", "使用帮助", "Help") },
        on: {
          click: () => {
            const fn = actions.onOpenHelp || actions.openHelp;
            if (typeof fn === "function") {
              void Promise.resolve(fn()).catch((err) => notify(ctx, err?.message || String(err), "error"));
            }
          },
        },
      },
      svgIcon("help", 14)
    );

    const settingsBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn mzt-settings-btn",
        title: L("btn.openSettingsTip", "打开墨译设置", "Open InkTrans settings"),
        aria: { label: L("btn.openSettings", "插件设置", "Settings") },
        on: {
          click: () => {
            const fn = actions.onOpenSettings || actions.openSettings;
            if (typeof fn === "function") {
              void Promise.resolve(fn()).catch((err) => notify(ctx, err?.message || String(err), "error"));
            }
          },
        },
      },
      svgIcon("settings", 14)
    );

    const brandIdEl = el(
      "div",
      {
        class: "mzt-panel-brand-id",
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "5px",
          fontSize: "12px",
          fontWeight: "600",
          color: "var(--mzt-strong)",
          minWidth: "0",
        },
      },
      svgIcon("translate", 13),
      el("span", {
        class: "mzt-panel-brand-name",
        text: L("brand.short", "墨译", "InkTrans"),
      }),
      isZh()
        ? el("span", {
            class: "mzt-panel-brand-sub mzt-muted",
            style: { fontSize: "10.5px", fontWeight: "400" },
            text: "InkTrans",
          })
        : null
    );

    const brandActions = el(
      "div",
      { class: "mzt-row", style: { gap: "2px", flexShrink: "0" } },
      helpBtn,
      settingsBtn
    );

    const brandHeader = el(
      "div",
      {
        class: "mzt-panel-brand",
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          padding: "0 2px",
          flexShrink: "0",
        },
      },
      brandIdEl,
      brandActions
    );

    // ── 1. 顶部工具条（引擎行 + 语言行）──
    const toolbar = el("div", { class: "mzt-panel-toolbar" });

    // 1.1 引擎行
    const svcSelect = el("select", {
      class: "mzt-select",
      title: L("panel.selectService", "选择翻译服务", "Select translation service"),
      aria: { label: L("panel.selectService", "选择翻译服务", "Select translation service") },
    });

    const translateBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-primary",
        title: L("panel.translateTip", "翻译（Ctrl/⌘ + Enter）", "Translate (Ctrl/⌘ + Enter)"),
      },
      svgIcon("translate", 13),
      el("span", { text: L("btn.translate", "翻译", "Translate") })
    );

    const bySentenceBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.bySentence", "逐句对照翻译", "Translate by sentence"),
        aria: { label: L("btn.bySentence", "逐句对照翻译", "Translate by sentence") },
      },
      svgIcon("split", 14)
    );

    const standaloneBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.openStandalone", "打开多引擎对比窗口", "Open multi-engine comparison"),
        aria: { label: L("btn.openStandalone", "打开多引擎对比窗口", "Open multi-engine comparison") },
      },
      svgIcon("window", 14)
    );

    const historyToggleBtn = el(
      "button",
      {
        type: "button",
        class: ["mzt-icon-btn", state.historyOpen && "is-active"],
        title: L("btn.history", "翻译历史", "Translation history"),
        aria: {
          label: L("btn.history", "翻译历史", "Translation history"),
          expanded: String(Boolean(state.historyOpen)),
        },
      },
      svgIcon("history", 14)
    );

    const engineRow = el(
      "div",
      { class: "mzt-panel-row" },
      svcSelect,
      translateBtn,
      bySentenceBtn,
      standaloneBtn,
      historyToggleBtn
    );

    // 1.2 语言行
    const fromSelect = el("select", {
      class: "mzt-select",
      title: L("panel.sourceLang", "源语言", "Source language"),
      aria: { label: L("panel.sourceLang", "源语言", "Source language") },
    });

    const swapBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.swap", "交换源语言与目标语言", "Swap languages"),
        aria: { label: L("btn.swap", "交换源语言与目标语言", "Swap languages") },
      },
      svgIcon("swap", 14)
    );

    const toSelect = el("select", {
      class: "mzt-select",
      title: L("panel.targetLang", "目标语言", "Target language"),
      aria: { label: L("panel.targetLang", "目标语言", "Target language") },
    });

    const langRow = el("div", { class: "mzt-panel-row" }, fromSelect, swapBtn, toSelect);
    toolbar.append(engineRow, langRow);

    // ── 2. 原文 / 译文上下分栏区（固定子节点顺序，绝不 replaceChildren）──
    const areas = el("div", { class: "mzt-areas" });

    // 2.1 原文窗格
    const pullSelBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.pullSelection", "提取编辑器当前选区", "Pull editor selection"),
        aria: { label: L("btn.pullSelection", "提取编辑器当前选区", "Pull editor selection") },
      },
      svgIcon("fileText", 13)
    );
    const speakRawBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.speakRaw", "朗读原文", "Speak source"),
        aria: { label: L("btn.speakRaw", "朗读原文", "Speak source") },
      },
      svgIcon("volume", 13)
    );
    const clearRawBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.clearRaw", "清空原文并恢复选区同步", "Clear source & resume selection sync"),
        aria: { label: L("btn.clearRaw", "清空原文并恢复选区同步", "Clear source & resume selection sync") },
      },
      svgIcon("close", 13)
    );

    const rawInput = el("textarea", {
      class: "mzt-area",
      placeholder: L(
        "panel.placeholder",
        "选中文档文本，或在此输入后按 Ctrl/⌘ + Enter 翻译…",
        "Select text or type here, then press Ctrl/⌘ + Enter…"
      ),
      aria: { label: L("panel.rawLabel", "原文", "Source text") },
    });
    rawInput.value = state.raw;

    const rawPane = el(
      "div",
      { class: "mzt-pane mzt-pane-top" },
      el(
        "div",
        { class: "mzt-pane-head" },
        el("span", { text: L("panel.rawLabel", "原文", "Source") }),
        el("div", { class: "mzt-pane-tools" }, pullSelBtn, speakRawBtn, clearRawBtn)
      ),
      rawInput
    );

    // 2.2 可上下拖拽分隔条（双击复位 1:1）
    const splitter = el("div", {
      class: "mzt-sep mzt-resizer mzt-splitter",
      role: "separator",
      title: L("panel.sep", "上下拖动调整比例，双击复位 1:1", "Drag to resize, double-click to reset 1:1"),
      aria: {
        orientation: "horizontal",
        label: L("panel.sep", "上下拖动调整比例，双击复位 1:1", "Drag to resize, double-click to reset 1:1"),
      },
    });

    // 2.3 译文窗格（富展示 / 编辑双模）
    const resultModeBadge = el("span", { class: "mzt-badge", hidden: true });

    const retryOrCancelBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.retry", "重新翻译", "Retry"),
        aria: { label: L("btn.retry", "重新翻译", "Retry") },
      },
      svgIcon("refresh", 13)
    );

    const speakResBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.speakResult", "朗读译文 / 播放词典发音", "Speak translation / Play audio"),
        aria: { label: L("btn.speakResult", "朗读译文 / 播放词典发音", "Speak translation / Play audio") },
      },
      svgIcon("volume", 13)
    );

    const editToggleBtn = el(
      "button",
      {
        type: "button",
        class: ["mzt-btn", state.editMode && "is-active"],
        title: L("panel.toggleEditTip", "切换译文展示与编辑模式（编辑后实时生效）", "Toggle display / edit mode"),
      },
      svgIcon(state.editMode ? "eye" : "edit", 12),
      el("span", {
        text: state.editMode
          ? L("btn.preview", "展示", "View")
          : L("btn.edit", "编辑", "Edit"),
      })
    );

    const resultRich = el("div", {
      class: "mzt-result-rich",
      attrs: { "data-native-context-menu": "true" },
    });

    const resultEditor = el("textarea", {
      class: "mzt-area",
      hidden: !state.editMode,
      placeholder: L("panel.resultPlaceholder", "译文（可直接润色编辑，加入笔记与复制将采用编辑后的内容）", "Translation (editable; Copy and Add to Note use your edits)"),
      aria: { label: L("panel.resultLabel", "译文编辑", "Edit translation") },
    });
    resultEditor.value = state.result;
    if (state.editMode) {
      resultRich.hidden = true;
    }

    const resultPane = el(
      "div",
      { class: "mzt-pane mzt-pane-bottom" },
      el(
        "div",
        { class: "mzt-pane-head" },
        el(
          "div",
          { class: "mzt-row", style: { gap: "5px" } },
          el("span", { text: L("panel.resultLabel", "译文", "Translation") }),
          resultModeBadge
        ),
        el("div", { class: "mzt-pane-tools" }, retryOrCancelBtn, speakResBtn, editToggleBtn)
      ),
      resultRich,
      resultEditor
    );

    areas.append(rawPane, splitter, resultPane);

    // ── 3. 底部元信息条（实际服务 / 回退标识 / 缓存 / 检测语言 / 字数）──
    const statusLeft = el("div", {
      class: "mzt-row mzt-row-wrap",
      style: { gap: "4px", minWidth: "0", flex: "1 1 0" },
    });
    const statusRight = el("span", { class: "mzt-muted", style: { flexShrink: "0" } });
    const statusRow = el("div", { class: "mzt-panel-status" }, statusLeft, statusRight);

    // ── 4. Zotero 风格快捷选项网格 ──
    const autoCheck = el("input", { type: "checkbox" });
    const dictCheck = el("input", { type: "checkbox" });
    const settingsOptionRow = el(
      "div",
      { class: "mzt-option-row" },
      el("span", { class: "mzt-option-label", text: L("panel.optAuto", "选项", "Auto") }),
      el(
        "div",
        { class: "mzt-option-actions" },
        el("label", { class: "mzt-check" }, autoCheck, L("panel.autoTranslate", "自动翻译", "Auto-translate")),
        el("label", { class: "mzt-check" }, dictCheck, L("panel.enableDict", "单词词典", "Word dict"))
      )
    );

    const concatCheck = el("input", { type: "checkbox" });
    const clearAllBtn = el("button", {
      type: "button",
      class: "mzt-btn mzt-ghost",
      text: L("btn.clear", "清空", "Clear"),
    });
    const concatOptionRow = el(
      "div",
      { class: "mzt-option-row" },
      el("span", { class: "mzt-option-label", text: L("panel.optConcat", "拼接", "Concat") }),
      el(
        "div",
        { class: "mzt-option-actions" },
        el("label", { class: "mzt-check" }, concatCheck, L("panel.concatMode", "拼接模式", "Concat mode")),
        clearAllBtn
      )
    );

    const copyRawBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.copyRaw", "原文", "Source"),
      title: L("btn.copyRawTip", "复制原文", "Copy source text"),
    });
    const copyResBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.copyResult", "译文", "Result"),
      title: L("btn.copyResultTip", "复制译文", "Copy translation"),
    });
    const copyBothBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.copyBoth", "双语", "Both"),
      title: L("btn.copyBothTip", "复制原文与译文", "Copy source & translation"),
    });
    const addNoteBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        title: L("btn.addToNote", "将译文加入笔记", "Add translation to note"),
      },
      svgIcon("note", 12),
      el("span", { text: L("btn.addToNoteShort", "加入笔记", "To note") })
    );
    const speakActionBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn",
        title: L("btn.speak", "朗读", "Speak"),
      },
      svgIcon("volume", 12),
      el("span", { text: L("btn.speak", "朗读", "Speak") })
    );

    const copyOptionRow = el(
      "div",
      { class: "mzt-option-row" },
      el("span", { class: "mzt-option-label", text: L("panel.optCopy", "操作", "Copy") }),
      el(
        "div",
        { class: "mzt-option-actions" },
        copyRawBtn,
        copyResBtn,
        copyBothBtn,
        addNoteBtn,
        speakActionBtn
      )
    );

    const optionsGrid = el(
      "div",
      { class: "mzt-options-grid" },
      settingsOptionRow,
      concatOptionRow,
      copyOptionRow
    );

    // ── 5. 内嵌可折叠翻译历史抽屉 ──
    const historyChevronSlot = el("span", { class: "mzt-row", style: { gap: "0" } });
    const historyTitleEl = el("span", { text: L("panel.historyTitle", "翻译历史", "History") });
    const historyExportBtn = el("button", {
      type: "button",
      class: "mzt-btn mzt-ghost",
      text: L("btn.exportHistory", "导出笔记", "Export"),
      title: L("btn.exportHistoryTip", "将当前历史记录导出为 Markdown 笔记", "Export translation history as a Markdown note"),
    });
    const historyClearBtn = el("button", {
      type: "button",
      class: "mzt-btn mzt-danger",
      text: L("btn.clearHistory", "清空历史", "Clear"),
    });
    const historyHead = el(
      "div",
      { class: "mzt-history-head" },
      el("div", { class: "mzt-row", style: { gap: "4px" } }, historyChevronSlot, historyTitleEl),
      el("div", { class: "mzt-row", style: { gap: "4px" } }, historyExportBtn, historyClearBtn)
    );

    const historySearch = el("input", {
      type: "search",
      class: "mzt-input mzt-history-search",
      value: state.historyQuery,
      placeholder: L("panel.historySearch", "搜索历史原文 / 译文 / 服务…", "Search history…"),
      aria: { label: L("panel.historySearch", "搜索翻译历史", "Search translation history") },
    });
    const historyList = el("div", { class: "mzt-history-list" });
    const historyBody = el("div", { class: "mzt-history-body" }, historySearch, historyList);
    const historyDrawer = el(
      "div",
      { class: ["mzt-history", !state.historyOpen && "is-collapsed"] },
      historyHead,
      historyBody
    );

    // ── 6. 底部克制品牌与支持入口 ☕ ──
    const supportBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn mzt-support-btn",
        title: L("btn.supportTip", "支持与赞助 ☕", "Support & Sponsor ☕"),
        aria: { label: L("btn.support", "支持与赞助", "Support & Sponsor") },
        on: {
          click: () => {
            const fn = actions.openSupport || actions.onOpenSupport;
            if (typeof fn === "function") {
              void Promise.resolve(fn()).catch((err) => notify(ctx, err?.message || String(err), "error"));
            }
          },
        },
      },
      makeCoffeeIcon(13)
    );

    const panelFoot = el(
      "div",
      {
        class: "mzt-panel-foot",
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "6px",
          padding: "0 2px",
          fontSize: "11px",
          color: "var(--mzt-muted)",
          flexShrink: "0",
        },
      },
      el("span", {
        class: "mzt-panel-foot-brand",
        text: L("brand.tagline", "墨译 · 开源免费", "InkTrans · Open Source"),
      }),
      supportBtn
    );

    root.append(brandHeader, toolbar, areas, statusRow, optionsGrid, historyDrawer, panelFoot);

    // ── 内部行为与增量刷新逻辑 ──
    let lastReversed = null;
    let lastSvcSig = "";
    let lastLangUi = "";
    let lastResultSig = "";
    let lastHistorySig = "";

    const applyLayout = () => {
      const cfg = rt?.settings || {};
      const showRaw = cfg.showSidebarRaw !== false;
      const reversed = Boolean(cfg.reverseOrder);

      // 仅使用 CSS Flexbox .is-reversed 反转视觉顺序，绝不调用 areas.replaceChildren()
      if (lastReversed !== reversed) {
        areas.classList.toggle("is-reversed", reversed);
        rawPane.classList.toggle("mzt-pane-top", !reversed);
        rawPane.classList.toggle("mzt-pane-bottom", reversed);
        resultPane.classList.toggle("mzt-pane-top", reversed);
        resultPane.classList.toggle("mzt-pane-bottom", !reversed);
        lastReversed = reversed;
      }

      rawPane.hidden = !showRaw;
      splitter.hidden = !showRaw;

      if (!showRaw) {
        resultPane.style.flex = "1 1 0";
      } else {
        const topPane = reversed ? resultPane : rawPane;
        const bottomPane = reversed ? rawPane : resultPane;
        topPane.style.flex = `${state.ratio} 1 0`;
        bottomPane.style.flex = `${Math.max(0.05, Math.round((1 - state.ratio) * 1000) / 1000)} 1 0`;
      }
    };

    const syncEditModeDom = () => {
      resultRich.hidden = state.editMode;
      resultEditor.hidden = !state.editMode;
      editToggleBtn.classList.toggle("is-active", state.editMode);
      editToggleBtn.replaceChildren(
        svgIcon(state.editMode ? "eye" : "edit", 12),
        el("span", {
          text: state.editMode
            ? L("btn.preview", "展示", "View")
            : L("btn.edit", "编辑", "Edit"),
        })
      );
      if (state.editMode) {
        const task = getActiveDisplayTask();
        const latest = String(task?.result ?? state.result ?? "");
        if (document.activeElement !== resultEditor) {
          resultEditor.value = latest;
        }
        resultEditor.focus();
      }
    };

    const syncHistoryHeader = () => {
      const count = Array.isArray(rt?.history) ? rt.history.length : 0;
      historyChevronSlot.replaceChildren(svgIcon(state.historyOpen ? "chevronDown" : "chevronRight", 13));
      historyTitleEl.textContent = `${L("panel.historyTitle", "翻译历史", "History")} (${count})`;
      historyDrawer.classList.toggle("is-collapsed", !state.historyOpen);
      historyToggleBtn.classList.toggle("is-active", state.historyOpen);
      historyToggleBtn.setAttribute("aria-expanded", String(Boolean(state.historyOpen)));
      historyExportBtn.disabled = count === 0;
      historyClearBtn.disabled = count === 0;
    };

    const renderHistoryList = (force = false) => {
      syncHistoryHeader();
      if (!state.historyOpen) return;

      const items =
        typeof rt?.searchHistory === "function"
          ? rt.searchHistory(state.historyQuery)
          : Array.isArray(rt?.history)
            ? rt.history
            : [];
      const sliced = items.slice(0, MAX_VISIBLE_HISTORY);
      const sig = `${state.historyQuery}|${isZh() ? "zh" : "en"}|${sliced
        .map((x) => `${x.id}:${x.timestamp}`)
        .join(",")}`;
      if (!force && sig === lastHistorySig) return;
      lastHistorySig = sig;

      if (sliced.length === 0) {
        historyList.replaceChildren(
          el("div", {
            class: "mzt-empty",
            text: state.historyQuery.trim()
              ? L("panel.historyNoMatch", "未找到匹配的历史记录", "No matching history")
              : L("panel.historyEmpty", "暂无翻译历史", "No translation history yet"),
          })
        );
        return;
      }

      const frag = document.createDocumentFragment();
      const zh = isZh();
      const cfg = rt?.settings || {};

      for (const item of sliced) {
        const svcName = getServiceLabel(services, item.service, cfg, i18n);
        const relTime = formatRelativeTime(item.timestamp, zh);
        const copyItemBtn = el(
          "button",
          {
            type: "button",
            class: "mzt-icon-btn",
            title: L("btn.copyResult", "复制译文", "Copy result"),
            aria: { label: L("btn.copyResult", "复制译文", "Copy result") },
            on: {
              click: (e) => {
                e.stopPropagation();
                void copyText(ctx, item.result || item.raw || "", i18n);
              },
            },
          },
          svgIcon("copy", 12)
        );
        const delItemBtn = el(
          "button",
          {
            type: "button",
            class: "mzt-icon-btn mzt-danger",
            title: L("btn.deleteHistoryItem", "删除此条记录", "Delete item"),
            aria: { label: L("btn.deleteHistoryItem", "删除此条记录", "Delete item") },
            on: {
              click: (e) => {
                e.stopPropagation();
                void rt?.removeHistoryItem?.(item.id);
              },
            },
          },
          svgIcon("trash", 12)
        );

        const card = el(
          "div",
          {
            class: "mzt-history-item",
            title: L("panel.historyLoadTip", "点击回填查看此条翻译", "Click to load this entry"),
            on: {
              click: () => loadHistoryEntry(item),
            },
          },
          el(
            "div",
            { class: "mzt-history-item-head" },
            el("span", {
              text: `${svcName}${item.to ? ` · ${item.detectedFrom || item.from || "auto"}→${item.to}` : ""}${relTime ? ` · ${relTime}` : ""}`,
            }),
            el("div", { class: "mzt-row", style: { gap: "2px" } }, copyItemBtn, delItemBtn)
          ),
          el("div", { class: "mzt-history-item-raw", text: String(item.raw || "") }),
          el("div", { class: "mzt-history-item-res", text: String(item.result || "") })
        );
        frag.appendChild(card);
      }

      historyList.replaceChildren(frag);
    };

    const loadHistoryEntry = (item) => {
      if (!item) return;
      state.viewedHistoryTask = {
        id: item.id,
        raw: item.raw || "",
        result: item.result || "",
        service: item.service || rt?.settings?.translateService || "",
        requestedService: item.service || "",
        from: item.from || "auto",
        to: item.to || rt?.settings?.targetLanguage || "zh-Hans",
        detectedFrom: item.detectedFrom || null,
        dict: item.dict || null,
        pairs: null,
        status: "done",
        fromCache: false,
        fallbackUsed: false,
        mode: item.dict ? "dict" : "sentence",
        origin: "history",
      };
      state.raw = item.raw || "";
      state.result = item.result || "";
      state.userTyped = false;
      rawInput.value = state.raw;
      if (document.activeElement !== resultEditor) {
        resultEditor.value = state.result;
      }
      lastResultSig = "";
      refreshView();
    };

    const triggerTranslate = async ({ bySentence = false, noCache = false, textOverride } = {}) => {
      state.viewedHistoryTask = null;
      let text = textOverride !== undefined ? String(textOverride) : rawInput.value;
      let pulledFromSelection = false;
      if (!text.trim()) {
        const selText = readEditorSelectionText();
        if (selText) {
          text = selText;
          pulledFromSelection = true;
        }
      }
      if (!text.trim()) {
        notify(
          ctx,
          L("err.noText", "请先选中文档文本或在原文框输入内容", "Select or type text first"),
          "error"
        );
        return;
      }

      // 修复 v1.0 fromPanel 缺陷：从选区拉取文本时立即回填原文框
      if (pulledFromSelection || textOverride !== undefined) {
        state.raw = text;
        rawInput.value = text;
      } else {
        state.raw = rawInput.value;
      }
      state.userTyped = false;

      const useConcat = Boolean(rt?.concatMode && pulledFromSelection && rt?.currentTask?.raw);
      try {
        await rt?.startTask?.({
          text,
          auto: false,
          runNow: true,
          bySentence: Boolean(bySentence),
          noCache: Boolean(noCache),
          concat: useConcat,
          origin: "panel",
        });
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    const handleSpeak = async (preferRaw = false) => {
      const task = getActiveDisplayTask();
      const cfg = rt?.settings || {};
      try {
        if (!preferRaw) {
          const audioUrl = getFirstDictAudio(task);
          if (audioUrl) {
            await rt?.playAudio?.(audioUrl);
            return;
          }
          const resText = state.editMode
            ? resultEditor.value.trim()
            : String(task?.result || state.result || "").trim();
          if (resText) {
            await rt?.speakText?.(resText, task?.to || cfg.targetLanguage);
            return;
          }
        }
        const srcText = rawInput.value.trim() || String(task?.raw || "").trim();
        if (!srcText) {
          notify(ctx, L("err.noSpeakText", "暂无可朗读的文本", "Nothing to speak"), "info");
          return;
        }
        await rt?.speakText?.(srcText, task?.detectedFrom || task?.from || cfg.sourceLanguage);
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    const handleAddToNote = async () => {
      if (isReadingNow()) {
        notify(
          ctx,
          L("err.readingModeWrite", "阅读模式下不能写入笔记，请先退出阅读模式", "Cannot write to note in Reading Mode"),
          "info"
        );
        return;
      }
      const task = getActiveDisplayTask();
      const editedText = state.editMode ? resultEditor.value : String(task?.result || state.result || "");
      if (!editedText.trim()) {
        notify(ctx, L("err.noResultToInsert", "暂无可加入笔记的译文", "No translation to insert"), "info");
        return;
      }
      const payload = task
        ? { ...task, raw: rawInput.value || task.raw || "", result: editedText }
        : { raw: rawInput.value || "", result: editedText, service: rt?.settings?.translateService || "" };

      try {
        if (typeof actions.addToNote === "function") {
          await actions.addToNote(payload);
        } else if (typeof ctx?.active?.insert === "function") {
          ctx.active.insert(`\n${editedText}\n`);
          notify(ctx, L("msg.addedToNote", "已加入笔记", "Added to note"), "success");
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    const handleSwapLanguages = async () => {
      const cfg = rt?.settings || {};
      const task = getActiveDisplayTask();
      let src = fromSelect.value || cfg.sourceLanguage || "auto";
      const dst = toSelect.value || cfg.targetLanguage || "zh-Hans";
      if (src === "auto") {
        const detected = task?.detectedFrom;
        if (detected && detected !== "auto" && detected !== dst) {
          src = detected;
        } else {
          notify(
            ctx,
            L("err.swapAuto", "源语言为自动检测且未识别语种时无法交换", "Cannot swap while source language is auto-detect"),
            "error"
          );
          return;
        }
      }
      if (src === dst) return;
      try {
        await rt?.saveSettings?.({ sourceLanguage: dst, targetLanguage: src });
        if (rawInput.value.trim()) {
          void triggerTranslate({ bySentence: Boolean(rt?.currentTask?.bySentence), noCache: false });
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    // ── 绑定控件事件 ──
    svcSelect.addEventListener("change", async () => {
      const nextSvc = svcSelect.value;
      if (!nextSvc) return;
      try {
        await rt?.saveSettings?.({ translateService: nextSvc });
        if (rawInput.value.trim()) {
          state.viewedHistoryTask = null;
          void triggerTranslate({
            bySentence: Boolean(rt?.currentTask?.bySentence),
            noCache: false,
          });
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    });

    fromSelect.addEventListener("change", async () => {
      try {
        await rt?.saveSettings?.({ sourceLanguage: fromSelect.value });
        if (rawInput.value.trim()) {
          void triggerTranslate({
            bySentence: Boolean(rt?.currentTask?.bySentence),
            noCache: false,
          });
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    });

    toSelect.addEventListener("change", async () => {
      try {
        await rt?.saveSettings?.({ targetLanguage: toSelect.value });
        if (rawInput.value.trim()) {
          void triggerTranslate({
            bySentence: Boolean(rt?.currentTask?.bySentence),
            noCache: false,
          });
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    });

    swapBtn.addEventListener("click", () => {
      void handleSwapLanguages();
    });

    translateBtn.addEventListener("click", () => {
      void triggerTranslate({ bySentence: false, noCache: false });
    });

    bySentenceBtn.addEventListener("click", () => {
      void triggerTranslate({ bySentence: true, noCache: false });
    });

    standaloneBtn.addEventListener("click", () => {
      const text = rawInput.value.trim() || rt?.currentTask?.raw || "";
      if (typeof actions.openStandalone === "function") {
        actions.openStandalone(text);
      } else {
        try {
          ctx?.views?.open?.("standalone");
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      }
    });

    historyToggleBtn.addEventListener("click", () => {
      state.historyOpen = !state.historyOpen;
      renderHistoryList(true);
    });

    pullSelBtn.addEventListener("click", () => {
      const selText = readEditorSelectionText();
      if (!selText) {
        notify(ctx, L("err.noSelection", "编辑器中暂无选中文本", "No text selected in editor"), "info");
        return;
      }
      state.viewedHistoryTask = null;
      state.raw = selText;
      state.userTyped = false;
      rawInput.value = selText;
      void triggerTranslate({ bySentence: false, noCache: false, textOverride: selText });
    });

    speakRawBtn.addEventListener("click", () => {
      void handleSpeak(true);
    });

    clearRawBtn.addEventListener("click", () => {
      state.raw = "";
      state.userTyped = false; // 清空后自动解除手动锁定，恢复选区同步
      rawInput.value = "";
      rawInput.focus();
      refreshStatusBar();
    });

    // 原文框输入与 Ctrl/⌘ + Enter 翻译（修复 userTyped 死锁）
    rawInput.addEventListener("input", () => {
      state.raw = rawInput.value;
      state.userTyped = rawInput.value.trim().length > 0;
      refreshStatusBar();
    });

    rawInput.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void triggerTranslate({ bySentence: false, noCache: false });
      }
    });

    // 译文编辑框实时回写 task.result，使「加入笔记」「复制译文」直接使用润色内容
    resultEditor.addEventListener("input", () => {
      state.result = resultEditor.value;
      const task = getActiveDisplayTask();
      if (task) {
        task.result = resultEditor.value;
      }
      refreshStatusBar();
      syncActionDisabledState();
    });

    retryOrCancelBtn.addEventListener("click", () => {
      const task = rt?.currentTask;
      if (task && (task.status === "loading" || task.status === "streaming")) {
        rt?.cancelActiveTask?.();
      } else if (rawInput.value.trim()) {
        void triggerTranslate({
          bySentence: Boolean(task?.bySentence),
          noCache: true,
        });
      } else if (task?.raw) {
        void rt?.retryTask?.(task.id, { noCache: true });
      }
    });

    speakResBtn.addEventListener("click", () => {
      void handleSpeak(false);
    });

    editToggleBtn.addEventListener("click", () => {
      state.editMode = !state.editMode;
      syncEditModeDom();
      if (!state.editMode) {
        lastResultSig = "";
        refreshResultArea();
      }
    });

    // 可上下拖拽分隔条（mousemove/mouseup/blur 严格注销，双击复位 1:1）
    splitter.addEventListener("mousedown", (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      stopAllDrags();

      const box = areas.getBoundingClientRect();
      if (!box.height || box.height < 60) return;

      splitter.classList.add("is-dragging");

      const onMove = (e) => {
        const y = Math.min(Math.max(44, e.clientY - box.top), Math.max(44, box.height - 44));
        state.ratio = clampRatio(y / box.height);
        applyLayout();
      };

      const onEnd = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onEnd);
        window.removeEventListener("blur", onEnd);
        dragCleanups.delete(onEnd);
        splitter.classList.remove("is-dragging");
        savePersistedRatio(state.ratio);
      };

      dragCleanups.add(onEnd);
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onEnd);
      window.addEventListener("blur", onEnd);
    });

    splitter.addEventListener("dblclick", (ev) => {
      ev.preventDefault();
      savePersistedRatio(0.5);
      applyLayout();
    });

    // 快捷选项事件
    autoCheck.addEventListener("change", () => {
      void rt?.saveSettings?.({ autoTranslate: autoCheck.checked }).catch((e) =>
        notify(ctx, e?.message || String(e), "error")
      );
    });

    dictCheck.addEventListener("change", () => {
      void rt?.saveSettings?.({ enableDict: dictCheck.checked }).catch((e) =>
        notify(ctx, e?.message || String(e), "error")
      );
    });

    concatCheck.addEventListener("change", () => {
      rt?.setConcatMode?.(concatCheck.checked);
    });

    clearAllBtn.addEventListener("click", () => {
      rt?.setConcatMode?.(false);
      state.raw = "";
      state.result = "";
      state.userTyped = false;
      state.viewedHistoryTask = null;
      state.syncedTaskId = null;
      state.syncedTaskRaw = "";
      rawInput.value = "";
      resultEditor.value = "";
      rt?.clearCurrentTask?.();
      lastResultSig = "";
      refreshView();
    });

    copyRawBtn.addEventListener("click", () => {
      const txt = rawInput.value || getActiveDisplayTask()?.raw || "";
      if (!txt.trim()) {
        notify(ctx, L("err.nothingToCopy", "没有可复制的内容", "Nothing to copy"), "info");
        return;
      }
      void copyText(ctx, txt, i18n);
    });

    copyResBtn.addEventListener("click", () => {
      const txt = state.editMode
        ? resultEditor.value
        : String(getActiveDisplayTask()?.result || state.result || "");
      if (!txt.trim()) {
        notify(ctx, L("err.nothingToCopy", "没有可复制的内容", "Nothing to copy"), "info");
        return;
      }
      void copyText(ctx, txt, i18n);
    });

    copyBothBtn.addEventListener("click", () => {
      const rawTxt = rawInput.value || getActiveDisplayTask()?.raw || "";
      const resTxt = state.editMode
        ? resultEditor.value
        : String(getActiveDisplayTask()?.result || state.result || "");
      const combined = [rawTxt.trim(), resTxt.trim()].filter(Boolean).join("\n");
      if (!combined) {
        notify(ctx, L("err.nothingToCopy", "没有可复制的内容", "Nothing to copy"), "info");
        return;
      }
      void copyText(ctx, combined, i18n);
    });

    addNoteBtn.addEventListener("click", () => {
      void handleAddToNote();
    });

    speakActionBtn.addEventListener("click", () => {
      void handleSpeak(false);
    });

    // 历史抽屉事件
    historyHead.addEventListener("click", () => {
      state.historyOpen = !state.historyOpen;
      renderHistoryList(true);
    });

    historyExportBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const query = state.historyQuery.trim();
      const list = query
        ? (typeof rt?.searchHistory === "function" ? rt.searchHistory(query) : [])
        : (Array.isArray(rt?.history) ? rt.history : []);
      if (!list.length) {
        notify(ctx, L("msg.noHistory", "暂无翻译历史记录", "No translation history yet"), "info");
        return;
      }

      const now = new Date();
      const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const isZh = typeof i18n?.isZh === "function" ? i18n.isZh() : true;
      const titleLine = isZh
        ? `# 墨译记录（${dateStr}）`
        : `# InkTrans History (${dateStr})`;
      const lines = [titleLine, ""];
      if (query) {
        lines.push(isZh ? `> 筛选关键词：\`${query}\`` : `> Filter: \`${query}\``, "");
      }

      for (const item of list) {
        const rawText = String(item.raw || "").trim();
        const resText = String(item.result || "").trim();
        const svcName = getServiceLabel(services, item.service, rt?.settings, i18n);
        if (!rawText && !resText) continue;
        if (item.mode === "dict" || (!rawText.includes("\n") && rawText.length <= 40 && !/\s{1}.*\s/.test(rawText))) {
          lines.push(`## ${rawText}`, "");
          if (resText) lines.push(resText, "");
          lines.push(`*${svcName}*`, "");
        } else {
          const quotedRaw = rawText
            .split("\n")
            .map((l) => `> ${l}`)
            .join("\n");
          lines.push(quotedRaw, "", resText, "", `*${svcName}*`, "", "---", "");
        }
      }

      const md = `${lines.join("\n").trim()}\n`;

      const createFn = ctx?.vault?.create;
      if (typeof createFn !== "function") {
        await copyText(ctx, md, i18n);
        return;
      }

      const existing = new Set();
      try {
        const entries = await ctx?.vault?.list?.();
        if (Array.isArray(entries)) {
          for (const entry of entries) {
            const p = typeof entry === "string" ? entry : entry?.path;
            if (p) existing.add(String(p).replace(/^\/+/, ""));
          }
        }
      } catch {
        // 忽略目录列举失败
      }

      const baseName = isZh ? `墨译记录-${dateStr}` : `InkTrans-History-${dateStr}`;
      let targetPath = `${baseName}.md`;
      let seq = 2;
      while (existing.has(targetPath)) {
        targetPath = `${baseName}-${seq}.md`;
        seq++;
      }

      historyExportBtn.disabled = true;
      try {
        await createFn(targetPath, md);
        notify(
          ctx,
          L("msg.historyExported", `已导出 ${list.length} 条记录至 ${targetPath}`, `Exported ${list.length} entries to ${targetPath}`, {
            count: list.length,
            path: targetPath,
          }),
          "success"
        );
        try {
          if (typeof ctx?.workspace?.open === "function") {
            await ctx.workspace.open(targetPath);
          }
        } catch {
          // 忽略自动打开失败
        }
      } catch (err) {
        notify(ctx, String(err?.message || err), "error");
      } finally {
        syncHistoryHeader();
      }
    });

    historyClearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void rt?.clearHistory?.();
    });

    historySearch.addEventListener("input", () => {
      state.historyQuery = historySearch.value;
      renderHistoryList(true);
    });

    // ── 增量局部刷新函数 ──
    const syncActionDisabledState = () => {
      const cfg = rt?.settings || {};
      const task = getActiveDisplayTask();
      const reading = isReadingNow();
      const rawText = rawInput.value || task?.raw || "";
      const resText = state.editMode
        ? resultEditor.value
        : String(task?.result || state.result || "");
      const hasRaw = Boolean(rawText.trim());
      const hasRes = Boolean(resText.trim());
      const noteEnabled = cfg.enableNote !== false;

      copyRawBtn.disabled = !hasRaw;
      copyResBtn.disabled = !hasRes;
      copyBothBtn.disabled = !hasRaw && !hasRes;

      addNoteBtn.hidden = !noteEnabled;
      addNoteBtn.disabled = reading || !noteEnabled || !hasRes;
      addNoteBtn.title = reading
        ? L("panel.noteDisabledReading", "阅读模式下已禁用写入笔记", "Disabled in Reading Mode")
        : L("btn.addToNote", "将译文加入笔记", "Add translation to note");

      const showPlay = cfg.showPlayBtn !== false;
      speakRawBtn.hidden = !showPlay;
      speakResBtn.hidden = !showPlay;
      speakActionBtn.hidden = !showPlay;
      speakRawBtn.disabled = !hasRaw;
      speakResBtn.disabled = !hasRes && !hasRaw;
      speakActionBtn.disabled = !hasRes && !hasRaw;
    };

    const refreshStatusBar = () => {
      const cfg = rt?.settings || {};
      const task = getActiveDisplayTask();
      const uiLang = isZh() ? "zh" : "en";

      const leftNodes = [];
      const activeSvcId = task?.service || cfg.translateService;
      if (activeSvcId) {
        leftNodes.push(
          el("span", {
            class: "mzt-badge",
            text: getServiceLabel(services, activeSvcId, cfg, i18n),
          })
        );
      }
      if (task?.fallbackUsed) {
        leftNodes.push(
          el("span", {
            class: "mzt-badge mzt-badge-fallback",
            text: L("badge.fallback", "已回退", "Fallback"),
            title: task.requestedService
              ? L(
                  "badge.fallbackTip",
                  `原服务 ${task.requestedService} 失败，已回退至 ${task.service}`,
                  `Fell back from ${task.requestedService} to ${task.service}`
                )
              : undefined,
          })
        );
      }
      if (task?.fromCache) {
        leftNodes.push(
          el("span", {
            class: "mzt-badge mzt-badge-cache",
            text: L("badge.cache", "缓存", "Cached"),
          })
        );
      }
      if (task?.detectedFrom) {
        const fromName = getLangName(task.detectedFrom, uiLang) || task.detectedFrom;
        const toName = getLangName(task.to || cfg.targetLanguage, uiLang) || task.to || cfg.targetLanguage;
        leftNodes.push(el("span", { text: `${fromName} → ${toName}` }));
      }
      statusLeft.replaceChildren(...leftNodes);

      const rawLen = (rawInput.value || "").trim().length;
      const resLen = (
        state.editMode ? resultEditor.value : String(task?.result || state.result || "")
      ).trim().length;
      statusRight.textContent = isZh()
        ? `${rawLen} / ${resLen} 字`
        : `${rawLen} / ${resLen} chars`;
    };

    const refreshResultArea = () => {
      const cfg = rt?.settings || {};
      const task = getActiveDisplayTask();
      const uiLang = isZh() ? "zh" : "en";
      const isBusy = Boolean(task && (task.status === "loading" || task.status === "streaming"));

      // 译文窗格头部模式徽标 & 重试/取消按钮
      if (task?.dict) {
        resultModeBadge.hidden = false;
        resultModeBadge.textContent = L("badge.dict", "词典", "Dict");
      } else if (task?.bySentence) {
        resultModeBadge.hidden = false;
        resultModeBadge.textContent = L("badge.bySentence", "逐句", "By sentence");
      } else if (state.viewedHistoryTask) {
        resultModeBadge.hidden = false;
        resultModeBadge.textContent = L("badge.history", "历史", "History");
      } else {
        resultModeBadge.hidden = true;
      }

      bySentenceBtn.classList.toggle("is-active", Boolean(task?.bySentence));

      retryOrCancelBtn.replaceChildren(svgIcon(isBusy ? "cancel" : "refresh", 13));
      retryOrCancelBtn.title = isBusy
        ? L("btn.cancel", "取消翻译", "Cancel")
        : L("btn.retry", "重新翻译（跳过缓存）", "Retry (skip cache)");
      retryOrCancelBtn.setAttribute("aria-label", retryOrCancelBtn.title);

      // 译文字号、行高与 RTL 同步
      const rtl = Boolean((task?.to || cfg.targetLanguage) && isRtlLang(task?.to || cfg.targetLanguage));
      resultEditor.style.fontSize = `${cfg.fontSize || 13}px`;
      resultEditor.style.lineHeight = String(cfg.lineHeight || "1.5");
      resultEditor.classList.toggle("mzt-rtl", rtl);
      resultEditor.dir = rtl ? "rtl" : "";

      if (task && typeof task.result === "string") {
        state.result = task.result;
        if (document.activeElement !== resultEditor) {
          resultEditor.value = task.result;
        }
      } else if (!task) {
        state.result = "";
        if (document.activeElement !== resultEditor) {
          resultEditor.value = "";
        }
      }

      if (!state.editMode) {
        const sig = buildResultSignature(task, cfg, uiLang);
        if (sig !== lastResultSig) {
          lastResultSig = sig;
          const rendered = renderTaskResultContent(task, {
            i18n,
            fontSize: cfg.fontSize,
            lineHeight: cfg.lineHeight,
            tableLayout: false,
            showPlayBtn: cfg.showPlayBtn !== false,
            progressiveDict: cfg.dictProgressiveDisclosure !== false,
            settings: cfg,
            onPlayAudio: (url) => {
              void rt?.playAudio?.(url).catch((e) =>
                notify(ctx, e?.message || String(e), "error")
              );
            },
            onLookupWord: (word) => {
              void triggerTranslate({ bySentence: false, noCache: false, textOverride: word });
            },
            onCopyPair: (pair) => {
              void copyText(ctx, pair?.dst || pair?.src || "", i18n);
            },
            onRetry: () => {
              state.viewedHistoryTask = null;
              if (task?.id && task.origin !== "history") {
                void rt?.retryTask?.(task.id, { noCache: true });
              } else {
                void triggerTranslate({ bySentence: Boolean(task?.bySentence), noCache: true });
              }
            },
            onCancel: () => rt?.cancelActiveTask?.(),
            onOpenSettings: () => (actions.onOpenSettings || actions.openSettings)?.(),
            onSwitchService: () => actions.openServiceQuickPick?.(),
            onSwitchFree: async () => {
              await rt?.saveSettings?.({ translateService: "bing" });
              state.viewedHistoryTask = null;
              if (task?.id && task.origin !== "history") {
                void rt?.retryTask?.(task.id, { service: "bing", noCache: true });
              } else {
                void triggerTranslate({ bySentence: Boolean(task?.bySentence), noCache: true });
              }
            },
            onTranslateNow: () => {
              void triggerTranslate({ bySentence: Boolean(task?.bySentence), noCache: false });
            },
          });
          resultRich.replaceChildren(rendered);
        }
      }
    };

    const refreshView = () => {
      if (disposed || !root.isConnected) {
        // 即使尚未挂载进 DOM（初次 render() 末尾），仍允许首次初始化
        if (disposed) return;
      }
      const cfg = rt?.settings || {};
      const uiLang = isZh() ? "zh" : "en";

      // 显隐开关控制
      engineRow.hidden = cfg.showSidebarEngine === false;
      langRow.hidden = cfg.showSidebarLanguage === false;
      toolbar.hidden = engineRow.hidden && langRow.hidden;

      settingsOptionRow.hidden = cfg.showSidebarSettings === false;
      concatOptionRow.hidden = cfg.showSidebarConcat === false;
      copyOptionRow.hidden = cfg.showSidebarCopy === false;
      optionsGrid.hidden =
        settingsOptionRow.hidden && concatOptionRow.hidden && copyOptionRow.hidden;

      // 增量同步服务下拉（仅当选项列表真正变化时才重建 <option>，避免抢下拉焦点）
      const svcSig = computeServiceOptionsSignature(services, cfg, i18n, cfg.translateService);
      if (svcSig !== lastSvcSig) {
        lastSvcSig = svcSig;
        populateServiceSelect(svcSelect, services, cfg, i18n, {
          type: "sentence",
          selectedId: cfg.translateService,
        });
      }
      if (document.activeElement !== svcSelect && cfg.translateService) {
        svcSelect.value = cfg.translateService;
      }

      // 增量同步语言下拉
      if (lastLangUi !== uiLang) {
        lastLangUi = uiLang;
        populateLangSelect(fromSelect, i18n, {
          includeAuto: true,
          selectedCode: cfg.sourceLanguage || "auto",
        });
        populateLangSelect(toSelect, i18n, {
          includeAuto: false,
          selectedCode: cfg.targetLanguage || "zh-Hans",
        });
      }
      if (document.activeElement !== fromSelect && cfg.sourceLanguage) {
        fromSelect.value = cfg.sourceLanguage;
      }
      if (document.activeElement !== toSelect && cfg.targetLanguage) {
        toSelect.value = cfg.targetLanguage;
      }

      // 勾选框同步
      autoCheck.checked = Boolean(cfg.autoTranslate);
      dictCheck.checked = Boolean(cfg.enableDict);
      concatCheck.checked = Boolean(rt?.concatMode);

      // 上下顺序与比例同步（不 replaceChildren）
      applyLayout();

      // 原文区字体/RTL 同步
      const rawRtl = Boolean(cfg.sourceLanguage && cfg.sourceLanguage !== "auto" && isRtlLang(cfg.sourceLanguage));
      rawInput.classList.toggle("mzt-rtl", rawRtl);
      rawInput.dir = rawRtl ? "rtl" : "";
      rawInput.style.fontSize = `${cfg.fontSize || 13}px`;

      // 任务同步至原文框：编辑器新选区自动解除 userTyped 锁定
      const liveTask = rt?.currentTask || null;
      if (liveTask) {
        const isNewTask = liveTask.id !== state.syncedTaskId;
        const rawChanged = liveTask.raw !== state.syncedTaskRaw;
        if (isNewTask || rawChanged) {
          state.viewedHistoryTask = null;
          state.syncedTaskId = liveTask.id;
          state.syncedTaskRaw = liveTask.raw;
          const isExternalTrigger =
            liveTask.origin === "selection" || liveTask.origin === "command";
          if (isExternalTrigger) {
            state.userTyped = false;
          }
          if (!state.userTyped) {
            state.raw = liveTask.raw || "";
            if (
              document.activeElement !== rawInput ||
              isExternalTrigger ||
              rawInput.value.trim() === ""
            ) {
              rawInput.value = state.raw;
            }
          }
        }
      }

      refreshResultArea();
      refreshStatusBar();
      syncActionDisabledState();
      renderHistoryList(false);
    };

    activeView = {
      root,
      applyLayout,
      refresh: refreshView,
      refreshHistory: () => renderHistoryList(true),
      cleanup: () => {
        stopAllDrags();
      },
    };

    refreshView();
    return root;
  };

  const register = () => {
    if (registered || disposed) return;
    registered = true;

    void loadPersistedRatio();

    if (typeof rt?.on === "function") {
      rtUnsubs.push(
        rt.on("task", () => activeView?.refresh?.()),
        rt.on("settings", () => activeView?.refresh?.()),
        rt.on("concat", () => activeView?.refresh?.()),
        rt.on("history", () => activeView?.refreshHistory?.())
      );
    }

    const panelTitle = L("panel.title", "墨译", "InkTrans");
    if (typeof ctx?.ui?.panel === "function") {
      try {
        unsubPanel = ctx.ui.panel({
          id: PANEL_ID,
          name: panelTitle,
          title: panelTitle,
          icon: PANEL_ICON_PATH,
          render() {
            return renderPanelDom();
          },
        });
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    }
  };

  const open = () => {
    if (disposed) return;
    try {
      ctx?.ui?.openPanel?.(PANEL_ID);
    } catch (err) {
      notify(ctx, err?.message || String(err), "error");
    }
  };

  const refresh = () => {
    if (disposed) return;
    activeView?.refresh?.();
  };

  const setReadingMode = (isReading) => {
    state.readingMode = Boolean(isReading);
    activeView?.refresh?.();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cleanupActiveView();
    for (const unsub of rtUnsubs.splice(0)) {
      try {
        unsub?.();
      } catch {
        // 忽略
      }
    }
    if (typeof unsubPanel === "function") {
      try {
        unsubPanel();
      } catch {
        // 忽略
      }
      unsubPanel = null;
    }
  };

  return {
    register,
    open,
    refresh,
    setReadingMode,
    dispose,
  };
}
