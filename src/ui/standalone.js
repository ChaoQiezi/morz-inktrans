// 主区域独立多引擎翻译对比视图（ctx.views.register）
// 彻底解决 v1.0 全部缺陷：
// 1. 修正 icon 为 Lucide 名称 "languages"，接入宿主原生 ViewSpec.toolbar（.toolbar-button）；
// 2. 监听 morz:plugin-view-visible / morz:plugin-view-hidden 维护 rt.standaloneActive 并在切回时自动刷新；
// 3. 完整可用的源语言下拉 + 互换 ⇄ + 目标语言下拉（消除硬编码 "源语言 →" 缺陷）；
// 4. 共享原文框支持 Ctrl/⌘ + Enter 并发翻译所有列，独立编辑不被后台事件覆盖；
// 5. 对比引擎列持久化至 rt.saveSettings({ extraServices })：添加列、切列引擎立即重译该列（rt.translateColumn）、
//    单列重试/取消、单列复制、单列「采纳并加入笔记」、移除列，每列用 renderTaskResultContent 完整渲染词典/流式/错误态；
// 6. 使用 Set 管理多实例回调与清理，零泄漏。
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

const VIEW_ID = "standalone";
const SVG_NS = "http://www.w3.org/2000/svg";

function makeCoffeeIcon(size = 14) {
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
      // 默认中文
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
      // 回退双语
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
  try {
    ctx?.ui?.notice?.(String(msg || ""), {
      kind,
      timeout: timeout ?? (kind === "error" ? 5000 : 3000),
    });
  } catch {
    // 忽略宿主通知异常
  }
}

function getServiceLabel(services, serviceId, settings, i18n) {
  if (!serviceId) return "";
  try {
    if (typeof services?.getServiceDisplayName === "function") {
      const label = services.getServiceDisplayName(serviceId, settings, i18n);
      if (label) return label;
    }
  } catch {
    // 忽略
  }
  return String(serviceId);
}

function computeServiceSig(services, settings, i18n, selectedId, type = "sentence") {
  const effIncludeUnconfigured = !settings?.hideUnconfiguredServices;
  let list = [];
  if (typeof services?.getSelectableServices === "function") {
    list = services.getSelectableServices(type === "all" ? null : type, settings, {
      includeUnconfigured: effIncludeUnconfigured,
      includeDisabled: false,
    });
  } else {
    list = type === "all" ? services?.SERVICE_LIST || [] : services?.SENTENCE_SERVICES || [];
  }
  const parts = list.map((s) => `${s.id}:${getServiceLabel(services, s, settings, i18n)}`);
  if (selectedId && !list.some((s) => s.id === selectedId)) {
    parts.push(`sel:${selectedId}:${getServiceLabel(services, selectedId, settings, i18n)}`);
  }
  return parts.join("\u0001");
}

function getFirstDictAudio(sub) {
  const phonetics = sub?.dict?.phonetics;
  if (!Array.isArray(phonetics)) return "";
  const hit = phonetics.find((p) => p && typeof p.audio === "string" && p.audio.trim());
  return hit ? hit.audio.trim() : "";
}

function makeSubTaskId() {
  return `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 创建主区域多引擎翻译对比视图控制器。
 */
export function createStandaloneController({ ctx, rt, services, i18n, actions = {} } = {}) {
  const { isZh, L } = makeI18nHelper(i18n, ctx);

  // 多实例安全管理：使用 Set 存储所有挂载实例，彻底避免单例槽位覆盖
  const instances = new Set();
  const instancesByKey = new Map();

  let registered = false;
  let hasViewCapability = false;
  let disposed = false;
  let unsubView = null;
  let unsubViewsChange = null;
  const rtUnsubs = [];

  let pendingInitialText = "";
  let savingExtraServices = false;
  let readingModeState = null;

  const isReadingNow = () => {
    if (readingModeState !== null) {
      return Boolean(readingModeState);
    }
    try {
      const vm = ctx?.ui?.viewMode?.();
      if (vm && typeof vm.reading === "boolean") return vm.reading;
    } catch {
      // 忽略
    }
    return false;
  };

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

  const updateStandaloneActive = () => {
    if (!rt) return;
    let anyVisible = false;
    for (const inst of instances) {
      if (inst.visible && inst.root?.isConnected !== false) {
        anyVisible = true;
        break;
      }
    }
    rt.standaloneActive = anyVisible;
  };

  const resolveViewKey = (view) =>
    String(view?.instanceId || view?.key || "default");

  const getInstanceForToolbar = (view) => {
    const key = resolveViewKey(view);
    if (instancesByKey.has(key)) return instancesByKey.get(key);
    // 兜底返回最新挂载的实例
    let latest = null;
    for (const inst of instances) latest = inst;
    return latest;
  };

  const getDefaultInitialServices = () => {
    const cfg = rt?.settings || {};
    const valid = (id) => {
      if (!id) return false;
      if (typeof services?.getService === "function") return Boolean(services.getService(id));
      return true;
    };
    const configuredExtra = Array.isArray(cfg.extraServices)
      ? cfg.extraServices.filter(valid)
      : [];
    if (configuredExtra.length > 0) return configuredExtra;
    const primary = cfg.translateService || "bing";
    const fallback = (cfg.fallbackServices || []).find((id) => id !== primary && valid(id));
    return fallback ? [primary, fallback] : [primary];
  };

  const pickNextUnusedService = (currentIds) => {
    const cfg = rt?.settings || {};
    const used = new Set(currentIds);
    const selectable =
      typeof services?.getSelectableServices === "function"
        ? services.getSelectableServices("sentence", cfg, {
            includeUnconfigured: !cfg.hideUnconfiguredServices,
            includeDisabled: false,
          })
        : services?.SENTENCE_SERVICES || [];
    for (const svc of selectable) {
      if (svc?.id && !used.has(svc.id)) return svc.id;
    }
    const allSentence = services?.SENTENCE_SERVICES || [];
    for (const svc of allSentence) {
      if (svc?.id && !used.has(svc.id)) return svc.id;
    }
    return cfg.translateService || "bing";
  };

  // ── 构建宿主原生 ViewSpec.toolbar（.toolbar-button / .toolbar-sep）──
  const mountToolbar = (host, view) => {
    if (!host) return () => {};
    const nodes = [];
    const addBtn = (iconNameOrNode, label, title, handler, { requireInst = true, action = "" } = {}) => {
      const iconEl =
        iconNameOrNode && typeof iconNameOrNode === "object"
          ? iconNameOrNode
          : svgIcon(iconNameOrNode, 14);
      const btn = el(
        "button",
        {
          type: "button",
          class: "toolbar-button",
          dataset: action ? { action } : undefined,
          title: title || label,
          aria: { label: title || label },
          on: {
            click: () => {
              const inst = getInstanceForToolbar(view);
              if (requireInst && !inst) return;
              handler(inst);
            },
          },
        },
        iconEl,
        el("span", { text: label })
      );
      host.appendChild(btn);
      nodes.push(btn);
      return btn;
    };

    const addSep = () => {
      const sep = el("span", { class: "toolbar-sep", aria: { hidden: "true" } });
      host.appendChild(sep);
      nodes.push(sep);
    };

    addBtn(
      "fileText",
      L("standalone.pullSelection", "提取选区", "Pull selection"),
      L("standalone.pullSelectionTip", "提取编辑器当前选中文本并并发翻译", "Pull editor selection and translate"),
      (inst) => inst.pullSelectionAndTranslate()
    );
    addBtn(
      "refresh",
      L("standalone.retranslateAll", "全部重译", "Retranslate all"),
      L("standalone.retranslateAllTip", "强制重新翻译所有对比引擎（Ctrl/⌘ + Enter）", "Retranslate all columns (skip cache)"),
      (inst) => {
        void inst.translateAll({ noCache: true });
      }
    );
    addBtn(
      "plus",
      L("standalone.addEngine", "添加对比引擎", "Add engine"),
      L("standalone.addEngineTip", "新增一个对比引擎列并保存配置", "Add a comparison engine column"),
      (inst) => inst.addNextColumn()
    );
    addBtn(
      "swap",
      L("standalone.swapLang", "互换语言", "Swap"),
      L("standalone.swapLangTip", "互换源语言与目标语言", "Swap source and target languages"),
      (inst) => {
        void inst.swapLanguages();
      }
    );
    addSep();
    addBtn(
      "trash",
      L("btn.clear", "清空", "Clear"),
      L("standalone.clearTip", "清空原文与所有列译文", "Clear source and all column outputs"),
      (inst) => inst.clearAll()
    );
    addSep();
    addBtn(
      "settings",
      L("standalone.settings", "设置", "Settings"),
      L("btn.openSettingsTip", "打开墨译设置", "Open InkTrans settings"),
      () => {
        const fn = actions.onOpenSettings || actions.openSettings;
        if (typeof fn === "function") {
          void Promise.resolve(fn()).catch((err) => notify(ctx, err?.message || String(err), "error"));
        }
      },
      { requireInst: false, action: "settings" }
    );
    addBtn(
      makeCoffeeIcon(14),
      L("standalone.support", "赞助", "Support"),
      L("btn.supportTip", "支持与赞助 ☕", "Support & Sponsor ☕"),
      () => {
        const fn = actions.openSupport || actions.onOpenSupport;
        if (typeof fn === "function") {
          void Promise.resolve(fn()).catch((err) => notify(ctx, err?.message || String(err), "error"));
        }
      },
      { requireInst: false, action: "support" }
    );

    return () => {
      for (const n of nodes) {
        try {
          n.remove();
        } catch {
          // 忽略
        }
      }
      nodes.length = 0;
    };
  };

  // ── 挂载独立视图主体 ──
  const mountView = (host, view) => {
    const viewKey = resolveViewKey(view);
    const cfgInit = rt?.settings || {};

    const inst = {
      key: viewKey,
      view,
      host,
      root: null,
      from: cfgInit.sourceLanguage || "auto",
      to: cfgInit.targetLanguage || "zh-Hans",
      columns: [],
      task: null,
      visible: true,
      disposed: false,
      refresh: null,
      pullSelectionAndTranslate: null,
      translateAll: null,
      addNextColumn: null,
      swapLanguages: null,
      clearAll: null,
      cleanup: null,
      handleColumnUpdate: null,
    };

    const root = el("div", { class: "mzt-standalone" });
    inst.root = root;

    // 1. 顶部语言选择与操作条（彻底消除 v1.0 硬编码 "源语言 →" Bug）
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
        title: L("btn.swap", "互换语言", "Swap languages"),
        aria: { label: L("btn.swap", "互换语言", "Swap languages") },
      },
      svgIcon("swap", 14)
    );

    const toSelect = el("select", {
      class: "mzt-select",
      title: L("panel.targetLang", "目标语言", "Target language"),
      aria: { label: L("panel.targetLang", "目标语言", "Target language") },
    });

    const pullBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        title: L("standalone.pullSelectionTip", "提取编辑器当前选中文本并翻译", "Pull editor selection"),
      },
      svgIcon("fileText", 13),
      el("span", { text: L("standalone.pullSelection", "提取选区", "Pull selection") })
    );

    const addColBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        title: L("standalone.addEngineTip", "新增一个对比引擎列", "Add a comparison column"),
      },
      svgIcon("plus", 13),
      el("span", { text: L("standalone.addEngineShort", "添加服务列", "Add engine") })
    );

    const translateAllBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-primary",
        title: L("standalone.translateAllTip", "并发翻译所有对比列（Ctrl/⌘ + Enter）", "Translate all columns (Ctrl/⌘ + Enter)"),
      },
      svgIcon("translate", 13),
      el("span", { text: L("standalone.translateAll", "全部翻译", "Translate all") })
    );

    const cancelAllBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        hidden: true,
        title: L("standalone.cancelAll", "取消全部进行中的翻译", "Cancel active requests"),
      },
      svgIcon("cancel", 13),
      el("span", { text: L("btn.cancel", "取消", "Cancel") })
    );

    const clearBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn",
        title: L("standalone.clearTip", "清空原文与所有列结果", "Clear"),
      },
      svgIcon("trash", 13),
      el("span", { text: L("btn.clear", "清空", "Clear") })
    );

    const bar = el(
      "div",
      { class: "mzt-standalone-bar" },
      fromSelect,
      swapBtn,
      toSelect,
      el("span", { class: "mzt-spacer" }),
      pullBtn,
      addColBtn,
      translateAllBtn,
      cancelAllBtn,
      clearBtn
    );

    // 2. 共享原文输入框（独立编辑，不被后台事件覆盖，支持 Ctrl/⌘ + Enter）
    const sourceInput = el("textarea", {
      class: "mzt-standalone-source",
      placeholder: L(
        "standalone.placeholder",
        "输入或粘贴要对比翻译的文本，按 Ctrl/⌘ + Enter 并发翻译全部引擎…",
        "Type or paste text to compare across engines, press Ctrl/⌘ + Enter…"
      ),
      aria: { label: L("panel.rawLabel", "原文", "Source text") },
    });

    const topSection = el("div", { class: "mzt-standalone-top" }, bar, sourceInput);

    // 3. 多引擎并排结果列容器
    const colsWrap = el("div", { class: "mzt-cols" });

    root.append(topSection, colsWrap);
    host.appendChild(root);

    // ── 工具方法 ──
    let lastLangUi = "";
    let lastKnownExtraSig = (cfgInit.extraServices || []).join(",");

    const persistExtraServices = async () => {
      const ids = inst.columns.map((c) => c.serviceId).filter(Boolean);
      const sig = ids.join(",");
      lastKnownExtraSig = sig;
      savingExtraServices = true;
      try {
        await rt?.saveSettings?.({ extraServices: ids });
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      } finally {
        savingExtraServices = false;
      }
    };

    const syncBusyIndicator = () => {
      const anyBusy = inst.columns.some(
        (c) => c.sub && (c.sub.status === "loading" || c.sub.status === "streaming")
      );
      cancelAllBtn.hidden = !anyBusy;
    };

    const ensureTaskForSource = (rawText) => {
      const clean = String(rawText || "").trim();
      if (!inst.task || inst.task.raw !== clean || inst.task.from !== inst.from || inst.task.to !== inst.to) {
        inst.task = {
          id: `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          raw: clean,
          originalRaw: String(rawText || ""),
          from: inst.from,
          to: inst.to,
          result: "",
          status: "idle",
          origin: "standalone",
          extraTasks: inst.columns.map((c) => c.sub),
        };
      } else {
        inst.task.extraTasks = inst.columns.map((c) => c.sub);
      }
      return inst.task;
    };

    const abortColumn = (col) => {
      if (col.abortController) {
        try {
          col.abortController.abort();
        } catch {
          // 忽略
        }
        col.abortController = null;
      }
    };

    const renderColumnContent = (col) => {
      const cfg = rt?.settings || {};
      const sub = col.sub;
      const isBusy = Boolean(sub && (sub.status === "loading" || sub.status === "streaming"));

      // 头部重试/取消按钮切换
      col.retryBtn.replaceChildren(svgIcon(isBusy ? "cancel" : "refresh", 13));
      col.retryBtn.title = isBusy
        ? L("btn.cancel", "取消此列翻译", "Cancel this column")
        : L("btn.retry", "重试此列（跳过缓存）", "Retry this column");
      col.retryBtn.setAttribute("aria-label", col.retryBtn.title);

      // 将子任务包装为 renderTaskResultContent 标准 Task 视图对象
      const hasContent =
        sub &&
        (sub.status !== "idle" || Boolean(sub.result) || Boolean(sub.dict) || Boolean(sub.error));
      const viewTask = hasContent
        ? {
            id: sub.id,
            raw: inst.task?.raw || sourceInput.value.trim(),
            result: sub.result || "",
            dict: sub.dict || null,
            pairs: null,
            status: sub.status === "idle" ? "waiting" : sub.status,
            error: sub.error || null,
            service: sub.service || col.serviceId,
            requestedService: sub.requestedService || col.serviceId,
            from: inst.from,
            to: inst.to,
            detectedFrom: sub.detectedFrom || null,
            fromCache: Boolean(sub.fromCache),
            fallbackUsed: Boolean(sub.fallbackUsed),
            mode: sub.dict ? "dict" : "sentence",
          }
        : null;

      if (!viewTask) {
        col.bodyEl.replaceChildren(
          el("div", {
            class: "mzt-empty",
            text: L(
              "standalone.colEmpty",
              "输入原文后按 Ctrl/⌘ + Enter 或点击「全部翻译」",
              "Press Ctrl/⌘ + Enter or click Translate All"
            ),
            attrs: { "data-native-context-menu": "true" },
          })
        );
      } else {
        const rendered = renderTaskResultContent(viewTask, {
          i18n,
          fontSize: cfg.fontSize,
          lineHeight: cfg.lineHeight,
          tableLayout: false,
          showPlayBtn: cfg.showPlayBtn !== false,
          onPlayAudio: (url) => {
            void rt?.playAudio?.(url).catch((e) =>
              notify(ctx, e?.message || String(e), "error")
            );
          },
          onLookupWord: (word) => {
            sourceInput.value = word;
            void translateAll({ noCache: false });
          },
          onRetry: () => {
            void translateSingleColumn(col, { noCache: true });
          },
          onCancel: () => {
            abortColumn(col);
            if (col.sub) col.sub.status = "cancelled";
            renderColumnContent(col);
            syncBusyIndicator();
          },
          onOpenSettings: () => (actions.onOpenSettings || actions.openSettings)?.(),
        });
        col.bodyEl.replaceChildren(rendered);
      }

      // 底部元信息徽标
      const metaNodes = [];
      if (sub?.fromCache) {
        metaNodes.push(
          el("span", {
            class: "mzt-badge mzt-badge-cache",
            text: L("badge.cache", "缓存", "Cached"),
          })
        );
      }
      if (sub?.status === "done" && sub.startedAt && sub.finishedAt) {
        const ms = Math.max(0, sub.finishedAt - sub.startedAt);
        metaNodes.push(el("span", { class: "mzt-badge", text: `${ms}ms` }));
      }
      if (sub?.detectedFrom) {
        const langName = getLangName(sub.detectedFrom, isZh() ? "zh" : "en") || sub.detectedFrom;
        metaNodes.push(el("span", { class: "mzt-muted", text: langName }));
      }
      col.metaEl.replaceChildren(...metaNodes);

      // 底部按钮状态
      updateColumnButtons(col);
    };

    const updateColumnButtons = (col) => {
      const cfg = rt?.settings || {};
      const sub = col.sub;
      const hasResult = Boolean(String(sub?.result || "").trim());
      const reading = isReadingNow();
      const noteEnabled = cfg.enableNote !== false;
      const showPlay = cfg.showPlayBtn !== false;

      col.copyBtn.disabled = !hasResult;
      col.speakBtn.hidden = !showPlay;
      col.speakBtn.disabled = !hasResult && !getFirstDictAudio(sub);
      col.adoptBtn.hidden = !noteEnabled;
      col.adoptBtn.disabled = reading || !noteEnabled || !hasResult;
      col.adoptBtn.title = reading
        ? L("panel.noteDisabledReading", "阅读模式下已禁用写入笔记", "Disabled in Reading Mode")
        : L("standalone.adoptTip", "采纳此引擎译文并加入当前笔记", "Adopt this translation and add to note");
    };

    const adoptColumnToNote = async (col) => {
      if (isReadingNow()) {
        notify(
          ctx,
          L("err.readingModeWrite", "阅读模式下不能写入笔记", "Cannot write to note in Reading Mode"),
          "info"
        );
        return;
      }
      const resultText = String(col.sub?.result || "").trim();
      if (!resultText) {
        notify(ctx, L("err.noResultToInsert", "此列暂无可采纳的译文", "No translation in this column"), "info");
        return;
      }
      const rawText = sourceInput.value.trim() || inst.task?.raw || "";
      const payload = {
        id: col.sub?.id || makeSubTaskId(),
        raw: rawText,
        result: resultText,
        service: col.serviceId,
        dict: col.sub?.dict || null,
        from: inst.from,
        to: inst.to,
        detectedFrom: col.sub?.detectedFrom || null,
        range: rt?.currentTask?.raw === rawText ? rt?.currentTask?.range || null : null,
      };
      try {
        if (typeof actions.addToNote === "function") {
          await actions.addToNote(payload);
        } else if (typeof ctx?.active?.insert === "function") {
          ctx.active.insert(`\n${resultText}\n`);
          notify(ctx, L("msg.addedToNote", "已采纳并加入笔记", "Adopted & added to note"), "success");
        }
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    const translateSingleColumn = async (col, { noCache = false } = {}) => {
      const text = sourceInput.value.trim();
      if (!text) {
        notify(
          ctx,
          L("err.noText", "请先输入或提取要翻译的原文", "Type or pull source text first"),
          "info"
        );
        return null;
      }

      const idx = inst.columns.indexOf(col);
      if (idx < 0) return null;

      abortColumn(col);
      const ac = new AbortController();
      col.abortController = ac;

      const task = ensureTaskForSource(text);
      task.extraTasks[idx] = col.sub;
      col.sub.service = col.serviceId;
      col.sub.requestedService = col.serviceId;

      syncBusyIndicator();
      try {
        const updatedSub = await rt?.translateColumn?.(task, col.serviceId, {
          columnIndex: idx,
          from: inst.from,
          to: inst.to,
          allowDict: Boolean(rt?.settings?.enableDict),
          noCache: Boolean(noCache),
          signal: ac.signal,
        });
        if (updatedSub && !inst.disposed) {
          col.sub = updatedSub;
          col.subId = updatedSub.id;
          renderColumnContent(col);
        }
        return updatedSub;
      } catch (err) {
        if (!inst.disposed && !ac.signal.aborted) {
          col.sub.status = "error";
          col.sub.error = err?.message || String(err);
          renderColumnContent(col);
        }
        return null;
      } finally {
        if (col.abortController === ac) {
          col.abortController = null;
        }
        syncBusyIndicator();
      }
    };

    const translateAll = async ({ noCache = false } = {}) => {
      const text = sourceInput.value.trim();
      if (!text) {
        notify(
          ctx,
          L("err.noText", "请先输入或提取要翻译的原文", "Type or pull source text first"),
          "error"
        );
        return;
      }
      if (inst.columns.length === 0) {
        addColumn(rt?.settings?.translateService || "bing", { persist: true, autoRun: false });
      }
      ensureTaskForSource(text);
      await Promise.allSettled(
        inst.columns.map((col) => translateSingleColumn(col, { noCache }))
      );
    };

    const addColumn = (serviceId, { persist = false, autoRun = false } = {}) => {
      const cfg = rt?.settings || {};
      const svcDef = typeof services?.getService === "function" ? services.getService(serviceId) : null;
      const selectType = svcDef?.type === "word" ? "all" : "sentence";

      const svcSelect = el("select", {
        class: "mzt-select",
        title: L("standalone.colService", "选择此列对比服务", "Select engine for this column"),
        aria: { label: L("standalone.colService", "选择此列对比服务", "Select engine for this column") },
      });
      populateServiceSelect(svcSelect, services, cfg, i18n, {
        type: selectType,
        selectedId: serviceId,
      });

      const resolvedId = svcSelect.value || serviceId || cfg.translateService || "bing";

      const retryBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-icon-btn",
          title: L("btn.retry", "重试此列", "Retry this column"),
          aria: { label: L("btn.retry", "重试此列", "Retry this column") },
        },
        svgIcon("refresh", 13)
      );

      const removeBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-icon-btn mzt-danger",
          title: L("standalone.removeCol", "移除此对比列", "Remove column"),
          aria: { label: L("standalone.removeCol", "移除此对比列", "Remove column") },
        },
        svgIcon("close", 13)
      );

      const bodyEl = el("div", {
        class: "mzt-col-body",
        attrs: { "data-native-context-menu": "true" },
      });

      const metaEl = el("div", {
        class: "mzt-row",
        style: { gap: "4px", minWidth: "0", flexWrap: "wrap" },
      });

      const speakBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-icon-btn",
          title: L("btn.speak", "朗读", "Speak"),
          aria: { label: L("btn.speak", "朗读", "Speak") },
        },
        svgIcon("volume", 13)
      );

      const copyBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-btn",
          title: L("btn.copyResult", "复制此列译文", "Copy column translation"),
        },
        svgIcon("copy", 12),
        el("span", { text: L("btn.copy", "复制", "Copy") })
      );

      const adoptBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          title: L("standalone.adoptTip", "采纳并加入笔记", "Adopt & add to note"),
        },
        svgIcon("note", 12),
        el("span", { text: L("standalone.adopt", "采纳加入笔记", "Adopt to note") })
      );

      const colNode = el(
        "div",
        { class: "mzt-col" },
        el("div", { class: "mzt-col-head" }, svcSelect, retryBtn, removeBtn),
        bodyEl,
        el(
          "div",
          { class: "mzt-col-foot" },
          metaEl,
          el("div", { class: "mzt-row", style: { gap: "3px", flexShrink: "0" } }, speakBtn, copyBtn, adoptBtn)
        )
      );

      const subId = makeSubTaskId();
      const col = {
        serviceId: resolvedId,
        selectType,
        lastSvcSig: computeServiceSig(services, cfg, i18n, resolvedId, selectType),
        subId,
        sub: {
          id: subId,
          service: resolvedId,
          requestedService: resolvedId,
          status: "idle",
          result: "",
          dict: null,
          detectedFrom: null,
          fromCache: false,
          fallbackUsed: false,
          error: null,
          startedAt: 0,
          finishedAt: null,
        },
        abortController: null,
        node: colNode,
        svcSelect,
        retryBtn,
        removeBtn,
        bodyEl,
        metaEl,
        speakBtn,
        copyBtn,
        adoptBtn,
      };

      // 切换某列服务：持久化 extraServices 并立即重译该列！
      svcSelect.addEventListener("change", () => {
        const nextId = svcSelect.value;
        if (!nextId) return;
        col.serviceId = nextId;
        col.sub.service = nextId;
        col.sub.requestedService = nextId;
        void persistExtraServices();
        if (sourceInput.value.trim()) {
          void translateSingleColumn(col, { noCache: false });
        }
      });

      retryBtn.addEventListener("click", () => {
        if (col.sub && (col.sub.status === "loading" || col.sub.status === "streaming")) {
          abortColumn(col);
          col.sub.status = "cancelled";
          renderColumnContent(col);
          syncBusyIndicator();
        } else {
          void translateSingleColumn(col, { noCache: true });
        }
      });

      removeBtn.addEventListener("click", () => {
        abortColumn(col);
        const idx = inst.columns.indexOf(col);
        if (idx >= 0) {
          inst.columns.splice(idx, 1);
          if (Array.isArray(inst.task?.extraTasks)) {
            inst.task.extraTasks.splice(idx, 1);
          }
        }
        col.node.remove();
        syncBusyIndicator();
        void persistExtraServices();
      });

      speakBtn.addEventListener("click", async () => {
        try {
          const audioUrl = getFirstDictAudio(col.sub);
          if (audioUrl) {
            await rt?.playAudio?.(audioUrl);
            return;
          }
          const txt = String(col.sub?.result || "").trim();
          if (txt) {
            await rt?.speakText?.(txt, inst.to);
          }
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      });

      copyBtn.addEventListener("click", () => {
        const txt = String(col.sub?.result || "").trim();
        if (txt) void copyText(ctx, txt, i18n);
      });

      adoptBtn.addEventListener("click", () => {
        void adoptColumnToNote(col);
      });

      inst.columns.push(col);
      colsWrap.appendChild(colNode);
      renderColumnContent(col);

      if (persist) {
        void persistExtraServices();
      }
      if (autoRun && sourceInput.value.trim()) {
        void translateSingleColumn(col, { noCache: false });
      }
      return col;
    };

    const swapLanguages = async () => {
      let src = fromSelect.value || inst.from || "auto";
      const dst = toSelect.value || inst.to || "zh-Hans";
      if (src === "auto") {
        const detectedCol = inst.columns.find((c) => c.sub?.detectedFrom && c.sub.detectedFrom !== "auto");
        const detected = detectedCol?.sub?.detectedFrom || rt?.currentTask?.detectedFrom;
        if (detected && detected !== dst) {
          src = detected;
        } else {
          notify(
            ctx,
            L("err.swapAuto", "源语言为自动检测且未识别语种时无法互换", "Cannot swap while source language is auto-detect"),
            "error"
          );
          return;
        }
      }
      if (src === dst) return;
      inst.from = dst;
      inst.to = src;
      fromSelect.value = inst.from;
      toSelect.value = inst.to;
      try {
        await rt?.saveSettings?.({ sourceLanguage: inst.from, targetLanguage: inst.to });
      } catch {
        // 忽略设置写入异常，本地语言已更新
      }
      if (sourceInput.value.trim()) {
        void translateAll({ noCache: false });
      }
    };

    const pullSelectionAndTranslate = () => {
      const sel = readEditorSelectionText();
      if (!sel) {
        notify(ctx, L("err.noSelection", "编辑器中暂无选中文本", "No text selected in editor"), "info");
        return;
      }
      sourceInput.value = sel;
      void translateAll({ noCache: false });
    };

    const clearAll = () => {
      for (const col of inst.columns) {
        abortColumn(col);
        col.sub = {
          id: makeSubTaskId(),
          service: col.serviceId,
          requestedService: col.serviceId,
          status: "idle",
          result: "",
          dict: null,
          detectedFrom: null,
          fromCache: false,
          fallbackUsed: false,
          error: null,
          startedAt: 0,
          finishedAt: null,
        };
        col.subId = col.sub.id;
        renderColumnContent(col);
      }
      inst.task = null;
      sourceInput.value = "";
      syncBusyIndicator();
      sourceInput.focus();
    };

    const addNextColumn = () => {
      const nextId = pickNextUnusedService(inst.columns.map((c) => c.serviceId));
      addColumn(nextId, { persist: true, autoRun: Boolean(sourceInput.value.trim()) });
    };

    // ── 顶部控件事件 ──
    fromSelect.addEventListener("change", async () => {
      inst.from = fromSelect.value || "auto";
      try {
        await rt?.saveSettings?.({ sourceLanguage: inst.from });
      } catch {
        // 忽略
      }
      if (sourceInput.value.trim()) {
        void translateAll({ noCache: false });
      }
    });

    toSelect.addEventListener("change", async () => {
      inst.to = toSelect.value || "zh-Hans";
      try {
        await rt?.saveSettings?.({ targetLanguage: inst.to });
      } catch {
        // 忽略
      }
      if (sourceInput.value.trim()) {
        void translateAll({ noCache: false });
      }
    });

    swapBtn.addEventListener("click", () => {
      void swapLanguages();
    });

    pullBtn.addEventListener("click", () => pullSelectionAndTranslate());
    addColBtn.addEventListener("click", () => addNextColumn());
    translateAllBtn.addEventListener("click", () => {
      void translateAll({ noCache: false });
    });
    cancelAllBtn.addEventListener("click", () => {
      for (const col of inst.columns) {
        if (col.abortController) {
          abortColumn(col);
          if (col.sub && (col.sub.status === "loading" || col.sub.status === "streaming")) {
            col.sub.status = "cancelled";
            renderColumnContent(col);
          }
        }
      }
      syncBusyIndicator();
    });
    clearBtn.addEventListener("click", () => clearAll());

    sourceInput.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void translateAll({ noCache: false });
      }
    });

    // ── 刷新方法（同步最新服务列表、语言与样式，绝不覆盖用户正在编辑的原文框）──
    const refreshInstance = () => {
      if (inst.disposed) return;
      const cfg = rt?.settings || {};
      const uiLang = isZh() ? "zh" : "en";

      // 语言下拉初始化/语言变化同步
      if (lastLangUi !== uiLang) {
        lastLangUi = uiLang;
        populateLangSelect(fromSelect, i18n, { includeAuto: true, selectedCode: inst.from });
        populateLangSelect(toSelect, i18n, { includeAuto: false, selectedCode: inst.to });
      }
      if (document.activeElement !== fromSelect && cfg.sourceLanguage) {
        inst.from = cfg.sourceLanguage;
        fromSelect.value = inst.from;
      }
      if (document.activeElement !== toSelect && cfg.targetLanguage) {
        inst.to = cfg.targetLanguage;
        toSelect.value = inst.to;
      }

      // 原文框样式与 RTL
      const srcRtl = Boolean(inst.from && inst.from !== "auto" && isRtlLang(inst.from));
      sourceInput.classList.toggle("mzt-rtl", srcRtl);
      sourceInput.dir = srcRtl ? "rtl" : "";
      sourceInput.style.fontSize = `${cfg.fontSize || 13}px`;

      // 若用户在插件设置页外部修改了 extraServices，温和同步列（不覆盖输入框文本）
      const nextExtra = Array.isArray(cfg.extraServices) ? cfg.extraServices : [];
      const nextExtraSig = nextExtra.join(",");
      if (!savingExtraServices && nextExtraSig !== lastKnownExtraSig) {
        lastKnownExtraSig = nextExtraSig;
        const desired = nextExtra.length > 0 ? nextExtra : getDefaultInitialServices();
        const currentIds = inst.columns.map((c) => c.serviceId);
        if (desired.join(",") !== currentIds.join(",")) {
          // 同步增删列并保留已有未变列的结果
          const prevById = new Map();
          for (const c of inst.columns) {
            if (!prevById.has(c.serviceId)) prevById.set(c.serviceId, []);
            prevById.get(c.serviceId).push(c);
          }
          for (const c of inst.columns) abortColumn(c);
          colsWrap.replaceChildren();
          inst.columns.length = 0;
          for (const sid of desired) {
            const reusedList = prevById.get(sid);
            const reused = reusedList?.length ? reusedList.shift() : null;
            if (reused) {
              inst.columns.push(reused);
              colsWrap.appendChild(reused.node);
            } else {
              addColumn(sid, { persist: false, autoRun: false });
            }
          }
        }
      }

      // 增量刷新每一列的服务下拉选项与样式/阅读态
      for (const col of inst.columns) {
        const sig = computeServiceSig(services, cfg, i18n, col.serviceId, col.selectType);
        if (sig !== col.lastSvcSig) {
          col.lastSvcSig = sig;
          populateServiceSelect(col.svcSelect, services, cfg, i18n, {
            type: col.selectType,
            selectedId: col.serviceId,
          });
        }
        if (document.activeElement !== col.svcSelect) {
          col.svcSelect.value = col.serviceId;
        }
        renderColumnContent(col);
      }

      syncBusyIndicator();
    };

    // 实时接收 rt.translateColumn 发出的流式/完成事件，仅局部刷新对应列
    inst.handleColumnUpdate = ({ task, sub }) => {
      if (inst.disposed || !sub) return;
      if (inst.task && task && task !== inst.task) return;
      const col = inst.columns.find((c) => c.sub === sub || c.subId === sub.id);
      if (!col) return;
      col.sub = sub;
      col.subId = sub.id;
      renderColumnContent(col);
      syncBusyIndicator();
    };

    const consumePendingInitialText = () => {
      if (!pendingInitialText) return false;
      const text = pendingInitialText;
      pendingInitialText = "";
      sourceInput.value = text;
      void translateAll({ noCache: false });
      return true;
    };

    // 监听宿主 morz:plugin-view-visible / morz:plugin-view-hidden 事件（同事件实例去重，避免冒泡重复刷新）
    const handledEvents = typeof WeakSet !== "undefined" ? new WeakSet() : null;
    const claimEvent = (ev) => {
      if (!ev || typeof ev !== "object" || !handledEvents) return true;
      if (handledEvents.has(ev)) return false;
      handledEvents.add(ev);
      return true;
    };

    const isEventForThisView = (ev) => {
      const detail = ev?.detail;
      if (detail && typeof detail === "object") {
        const targetId = String(detail.id || detail.viewId || detail.key || "");
        if (targetId) {
          return (
            targetId === VIEW_ID ||
            targetId === inst.key ||
            targetId.endsWith(`:${VIEW_ID}`) ||
            targetId.includes(VIEW_ID)
          );
        }
      }
      if (typeof globalThis.window !== "undefined" && ev?.currentTarget === globalThis.window) {
        const tgt = ev?.target;
        if (
          tgt &&
          tgt !== globalThis.window &&
          tgt !== host &&
          !host.contains?.(tgt) &&
          !tgt.contains?.(host)
        ) {
          return false;
        }
      }
      return true;
    };

    const onVisible = (ev) => {
      if (inst.disposed || !claimEvent(ev) || !isEventForThisView(ev)) return;
      inst.visible = true;
      updateStandaloneActive();
      refreshInstance();
      consumePendingInitialText();
    };

    const onHidden = (ev) => {
      if (inst.disposed || !claimEvent(ev) || !isEventForThisView(ev)) return;
      inst.visible = false;
      updateStandaloneActive();
    };

    const eventTargets = [host];
    const pluginViewEl = host.closest?.(".plugin-view");
    if (pluginViewEl && pluginViewEl !== host) eventTargets.push(pluginViewEl);
    if (typeof globalThis.window !== "undefined") eventTargets.push(globalThis.window);

    for (const target of eventTargets) {
      target.addEventListener?.("morz:plugin-view-visible", onVisible);
      target.addEventListener?.("morz:plugin-view-hidden", onHidden);
    }

    inst.refresh = refreshInstance;
    inst.updateReadingState = () => {
      if (inst.disposed) return;
      for (const col of inst.columns) {
        updateColumnButtons(col);
      }
    };
    inst.pullSelectionAndTranslate = pullSelectionAndTranslate;
    inst.translateAll = translateAll;
    inst.addNextColumn = addNextColumn;
    inst.swapLanguages = swapLanguages;
    inst.clearAll = clearAll;
    inst.applyInitialText = (text) => {
      const clean = String(text || "").trim();
      if (!clean) return;
      sourceInput.value = clean;
      void translateAll({ noCache: false });
    };

    const cleanup = () => {
      if (inst.disposed) return;
      inst.disposed = true;
      inst.visible = false;
      for (const col of inst.columns) {
        abortColumn(col);
      }
      inst.columns.length = 0;
      for (const target of eventTargets) {
        target.removeEventListener?.("morz:plugin-view-visible", onVisible);
        target.removeEventListener?.("morz:plugin-view-hidden", onHidden);
      }
      instances.delete(inst);
      if (instancesByKey.get(viewKey) === inst) {
        instancesByKey.delete(viewKey);
      }
      updateStandaloneActive();
    };
    inst.cleanup = cleanup;

    // 初始化默认对比列
    for (const sid of getDefaultInitialServices()) {
      addColumn(sid, { persist: false, autoRun: false });
    }

    instances.add(inst);
    instancesByKey.set(viewKey, inst);
    updateStandaloneActive();

    refreshInstance();

    // 若通过 open(initialText) 传入了文本则立刻填入并翻译；否则预填当前任务原文（不盲目并发请求）
    if (!consumePendingInitialText()) {
      const curRaw = rt?.currentTask?.raw;
      if (curRaw) {
        sourceInput.value = curRaw;
      }
    }

    return cleanup;
  };

  const register = () => {
    if (registered || disposed) return;
    registered = true;

    if (typeof rt?.on === "function") {
      rtUnsubs.push(
        rt.on("settings", () => refresh()),
        rt.on("column", (payload) => {
          for (const inst of instances) {
            try {
              inst.handleColumnUpdate?.(payload);
            } catch {
              // 忽略单实例异常
            }
          }
        })
      );
    }

    try {
      if (typeof ctx?.views?.onChange === "function") {
        unsubViewsChange = ctx.views.onChange((info) => {
          const id = String(info?.id || info?.viewId || "");
          const isStandalone = id === VIEW_ID || id.endsWith(`:${VIEW_ID}`);
          if (isStandalone) {
            for (const inst of instances) {
              inst.visible = true;
              inst.refresh?.();
            }
          } else {
            for (const inst of instances) {
              inst.visible = false;
            }
          }
          updateStandaloneActive();
        });
      }
    } catch {
      // 旧宿主或无 views 权限时静默降级
    }

    try {
      if (typeof ctx?.views?.register === "function") {
        const viewTitle = L("standalone.title", "墨译 · 多引擎对比", "InkTrans · Multi-Engine");
        unsubView = ctx.views.register({
          id: VIEW_ID,
          name: viewTitle,
          title: viewTitle,
          icon: "languages",
          multiInstance: false,
          toolbar(host, view) {
            return mountToolbar(host, view);
          },
          render(host, view) {
            return mountView(host, view);
          },
        });
        hasViewCapability = true;
      }
    } catch {
      hasViewCapability = false;
    }
  };

  const open = (initialText) => {
    if (disposed) return;
    const text = typeof initialText === "string" ? initialText.trim() : "";
    if (text) {
      pendingInitialText = text;
    }

    if (!hasViewCapability && typeof ctx?.views?.open !== "function") {
      notify(
        ctx,
        L("err.viewsUnavailable", "当前宿主未启用独立视图权限", "Standalone view capability is unavailable"),
        "error"
      );
      return;
    }

    try {
      ctx?.views?.open?.(VIEW_ID);
    } catch (err) {
      notify(ctx, err?.message || String(err), "error");
      return;
    }

    // 若视图已在标签页挂载（切回场景不重调 render），直接应用初始文本
    if (pendingInitialText && instances.size > 0) {
      const toApply = pendingInitialText;
      pendingInitialText = "";
      for (const inst of instances) {
        inst.visible = true;
        inst.applyInitialText?.(toApply);
      }
      updateStandaloneActive();
    }
  };

  const refresh = () => {
    if (disposed) return;
    for (const inst of instances) {
      try {
        inst.refresh?.();
      } catch {
        // 单个实例刷新异常不影响其它实例
      }
    }
  };

  const setReadingMode = (isReading) => {
    const next = Boolean(isReading);
    if (readingModeState === next) return;
    readingModeState = next;
    if (disposed) return;
    for (const inst of instances) {
      try {
        inst.updateReadingState?.();
      } catch {
        // 单个实例刷新异常不影响其它实例
      }
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    readingModeState = null;

    for (const inst of [...instances]) {
      try {
        inst.cleanup?.();
      } catch {
        // 忽略
      }
    }
    instances.clear();
    instancesByKey.clear();

    for (const unsub of rtUnsubs.splice(0)) {
      try {
        unsub?.();
      } catch {
        // 忽略
      }
    }
    if (typeof unsubViewsChange === "function") {
      try {
        unsubViewsChange();
      } catch {
        // 忽略
      }
      unsubViewsChange = null;
    }
    if (typeof unsubView === "function") {
      try {
        unsubView();
      } catch {
        // 忽略
      }
      unsubView = null;
    }
    if (rt) {
      rt.standaloneActive = false;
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
