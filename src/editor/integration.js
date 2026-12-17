// 编辑器多屏/阅读模式/附件守卫、安全笔记写入、整篇/文件树翻译、命令/菜单/状态栏与可配快捷键集成
// 纯标准 Web / ES2022 ESM，无 Node 模块，无动态代码执行。

import { classifySelectionContent, formatNoteInsertion, normalizeText } from "../core/text.js";
import { LANGS, getLangName, guessLanguage, matchesDisabledLang, normalizeLangCode } from "../core/languages.js";
import { isPermissionDeniedError } from "../core/http.js";
import { notifyPlugin } from "../ui/overlay.js";

const SELECTION_DEBOUNCE_MS = 220;
const POINTER_RELEASE_DEDUP_MS = 35;

// 键盘分类表：用于区分编辑器内写作/光标移动与纯修饰键/翻页阅读上下文
const MODIFIER_ONLY_KEYS = new Set([
  "Control",
  "Meta",
  "Alt",
  "Shift",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "AltGraph",
  "Fn",
  "FnLock",
  "Super",
  "Hyper",
  "OS",
  "ContextMenu",
  "Dead",
]);
const SCROLL_NAV_KEYS = new Set(["PageUp", "PageDown"]);
const CARET_CLEAR_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);
const DIRECT_EDIT_KEYS = new Set(["Backspace", "Delete", "Enter", "Tab", "Process"]);

function safeCall(fn, fallback = undefined) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function isAbortError(err, signal) {
  return Boolean(signal?.aborted || err?.name === "AbortError" || err?.code === "ABORT_ERR");
}

function isPluginUiNode(target) {
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(
    target.closest(
      ".mzt-popup, .mzt-popup-layer .mzt-popup, .mzt-trigger-btn, .mzt-trigger-layer, .mzt-panel, .mzt-standalone, .mzt-dialog-card, .mzt-dialog-layer .mzt-dialog-card, .mzt-toast-layer, .mzt-sponsor-nudge"
    )
  );
}

function isInputControlNode(target) {
  if (!target || typeof target.closest !== "function") return false;
  if (
    target.closest(
      ".modal, .modal-backdrop, .palette-backdrop, .cm-panels, .md-table-tools, .md-table-toolbar, input, textarea, select"
    )
  ) {
    return true;
  }
  // CodeMirror 6 正文 .cm-content 与表格单元格 .md-table-wrap 允许响应划词与翻译快捷键
  if (target.isContentEditable && !target.closest(".cm-editor, .md-table-wrap")) {
    return true;
  }
  return false;
}

function isNonTranslatableWidgetTarget(target) {
  if (!target) return false;
  const elNode = target.nodeType === 1 ? target : target.parentElement;
  if (!elNode || typeof elNode.closest !== "function") return false;
  // 图片说明文字框内若用户主动划词允许放行；数学源码编辑态由语义分类器判断是否含周边文字
  if (elNode.closest(".md-image-caption, .md-image-caption-input, .md-math-source")) return false;
  // PDF.js 页面层下方的 <canvas class="pdf-canvas"> 是文本层划词的底层承载，不得误判为图片/非文本禁区
  if (elNode.closest(".pdf-text-layer")) return false;
  if (elNode.tagName === "CANVAS" && elNode.closest(".pdf-viewer, .pdf-page, .pdf-pages")) return false;
  return Boolean(
    elNode.closest(
      "img, video, audio, canvas, .md-image, .md-image-figure, .md-embed-image, .md-image-tools, .md-image-resize, .md-image-gallery, .md-image-gallery-cell, .md-image-gallery-tools, .md-embed-wrap, .md-embed-block, .md-mermaid, .mermaid, .md-math-block, .md-math-inline, .md-math-edit-toggle, .md-math-source-toggle, .md-hr-widget, .md-code-header, .md-table-tools, .md-table-toolbar, .md-table-grip, .md-table-add, .md-link-open, .pdf-toolbar, .pdf-outline, .attachment-head, .attachment-actions, .docx-outline"
    )
  );
}

function isSelectionNodeAllowedForDomFallback(node) {
  if (!node) return false;
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (!el || typeof el.closest !== "function") return false;
  if (isPluginUiNode(el)) return false;
  if (isNonTranslatableWidgetTarget(el)) return false;
  if (
    el.closest(
      ".modal, .modal-backdrop, .palette-backdrop, .statusbar, .right-panel, .sidebar, .titlebar, .tab-bar, .pdf-toolbar, .pdf-outline, .attachment-head, .attachment-actions, .docx-outline, .md-table-tools, .md-table-toolbar, input, textarea, select"
    )
  ) {
    return false;
  }
  return true;
}

function detectDomSourceKind(node, docPath = "") {
  const elNode = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
  if (elNode && typeof elNode.closest === "function") {
    if (elNode.closest(".pdf-text-layer, .pdf-viewer, .pdf-page, .attachment-view.is-pdf")) {
      return "pdf";
    }
    if (elNode.closest(".md-table-wrap")) {
      return "table";
    }
    if (elNode.closest(".docx-preview-host")) {
      return "docx";
    }
    if (elNode.closest(".sheet-preview-host")) {
      return "sheet";
    }
    if (elNode.closest(".html-preview-host")) {
      return "html";
    }
  }
  const p = String(docPath || "").trim().toLowerCase();
  if (/\.(pdf)$/i.test(p)) return "pdf";
  if (/\.(txt|text|log)$/i.test(p)) return "txt";
  return "markdown";
}

/**
 * 针对 PDF.js `.pdf-text-layer` 进行几何空间感知文本重建：
 * - 按 PDF 页归组；
 * - 自动检测双栏学术排版并按左栏→右栏顺序重排，杜绝跨栏交错乱序；
 * - 依据视觉行高与水平字距还原真实空格与段落空行；
 * - 若运行环境无真实布局矩形（如无头单测），优雅回退到 selection.toString()。
 */
function extractPdfSelectionText(sel, range) {
  if (!sel || !range || typeof document === "undefined") return "";
  try {
    const ancestor = range.commonAncestorContainer;
    const ancestorEl = ancestor?.nodeType === 1 ? ancestor : ancestor?.parentElement;
    if (!ancestorEl || !ancestorEl.closest?.(".pdf-text-layer, .pdf-pages, .pdf-viewer")) {
      return "";
    }

    const walker = document.createTreeWalker(
      ancestor.nodeType === 1 ? ancestor : ancestor.parentElement || ancestor,
      4 // NodeFilter.SHOW_TEXT
    );
    const fragments = [];
    let node = walker.nextNode();
    while (node) {
      const parentEl = node.parentElement;
      if (parentEl?.closest?.(".pdf-text-layer")) {
        const intersects =
          typeof range.intersectsNode === "function" ? range.intersectsNode(node) : true;
        if (intersects) {
          const full = node.nodeValue || "";
          const start = node === range.startContainer ? Math.max(0, range.startOffset) : 0;
          const end = node === range.endContainer ? Math.min(full.length, range.endOffset) : full.length;
          const piece = full.slice(start, end);
          if (piece) {
            const subRange = document.createRange();
            subRange.setStart(node, start);
            subRange.setEnd(node, end);
            const r = subRange.getBoundingClientRect();
            if (r && (r.width > 0 || r.height > 0)) {
              const pageEl = parentEl.closest(".pdf-page") || parentEl.closest(".pdf-text-layer");
              fragments.push({
                text: piece,
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
                height: Math.max(6, r.height),
                centerY: (r.top + r.bottom) / 2,
                pageEl,
              });
            }
          }
        }
      }
      node = walker.nextNode();
    }

    if (fragments.length === 0) return "";

    // 按页面分组保持文档自然页序
    const pageGroups = [];
    const pageMap = new Map();
    for (const f of fragments) {
      const key = f.pageEl || "__single__";
      let arr = pageMap.get(key);
      if (!arr) {
        arr = [];
        pageMap.set(key, arr);
        pageGroups.push({ pageEl: f.pageEl, items: arr });
      }
      arr.push(f);
    }

    const renderColumnLines = (items) => {
      if (!items.length) return "";
      const sorted = [...items].sort((a, b) => a.top - b.top || a.left - b.left);
      const lines = [];
      for (const frag of sorted) {
        let targetLine = null;
        for (let i = lines.length - 1; i >= 0; i--) {
          const line = lines[i];
          const tol = Math.min(frag.height, line.height) * 0.55;
          if (Math.abs(frag.centerY - line.centerY) <= tol) {
            targetLine = line;
            break;
          }
          if (frag.top - line.bottom > frag.height * 2) break;
        }
        if (!targetLine) {
          lines.push({
            top: frag.top,
            bottom: frag.bottom,
            height: frag.height,
            centerY: frag.centerY,
            left: frag.left,
            right: frag.right,
            frags: [frag],
          });
        } else {
          targetLine.frags.push(frag);
          targetLine.top = Math.min(targetLine.top, frag.top);
          targetLine.bottom = Math.max(targetLine.bottom, frag.bottom);
          targetLine.left = Math.min(targetLine.left, frag.left);
          targetLine.right = Math.max(targetLine.right, frag.right);
          targetLine.height = Math.max(targetLine.height, frag.height);
          targetLine.centerY = (targetLine.top + targetLine.bottom) / 2;
        }
      }

      lines.sort((a, b) => a.top - b.top);
      const heights = lines.map((l) => l.height).sort((a, b) => a - b);
      const medianH = heights[Math.floor(heights.length / 2)] || 12;

      const lineStrings = [];
      for (const line of lines) {
        line.frags.sort((a, b) => a.left - b.left);
        let text = "";
        let prev = null;
        for (const f of line.frags) {
          if (prev) {
            const gap = f.left - prev.right;
            const charW = Math.max(3, (f.right - f.left) / Math.max(1, f.text.length));
            const needsSpace =
              gap > Math.min(charW * 0.22, f.height * 0.16) &&
              !/\s$/.test(text) &&
              !/^\s/.test(f.text) &&
              !(
                /[\u4e00-\u9fff\u3040-\u30ff]$/.test(text) &&
                /^[\u4e00-\u9fff\u3040-\u30ff]/.test(f.text)
              );
            if (needsSpace) text += " ";
          }
          text += f.text;
          prev = f;
        }
        lineStrings.push({ line, text: text.trim() });
      }

      let out = "";
      for (let i = 0; i < lineStrings.length; i++) {
        const cur = lineStrings[i];
        if (!cur.text) continue;
        if (out) {
          const prev = lineStrings[i - 1];
          const vGap = cur.line.top - prev.line.bottom;
          const isParaBreak = vGap > medianH * 0.72;
          out += isParaBreak ? "\n\n" : "\n";
        }
        out += cur.text;
      }
      return out;
    };

    const pageTexts = [];
    for (const grp of pageGroups) {
      const items = grp.items;
      const pageRect = grp.pageEl?.getBoundingClientRect?.();
      // 检测标准双栏学术论文：存在左右两栏且均不跨越页面中缝
      if (items.length >= 6 && pageRect && pageRect.width > 260) {
        const midX = pageRect.left + pageRect.width / 2;
        const leftCol = [];
        const rightCol = [];
        let crossesMid = 0;
        for (const f of items) {
          if (f.right <= midX + 6) leftCol.push(f);
          else if (f.left >= midX - 6) rightCol.push(f);
          else crossesMid++;
        }
        if (leftCol.length >= 2 && rightCol.length >= 2 && crossesMid === 0) {
          const leftText = renderColumnLines(leftCol);
          const rightText = renderColumnLines(rightCol);
          pageTexts.push([leftText, rightText].filter(Boolean).join("\n\n"));
          continue;
        }
      }
      pageTexts.push(renderColumnLines(items));
    }

    return pageTexts.filter(Boolean).join("\n\n");
  } catch {
    return "";
  }
}

function extractFileTreePath(target) {
  if (typeof target === "string") return target.trim();
  if (target && typeof target === "object") {
    return String(target.path || target.filePath || target.id || "").trim();
  }
  return "";
}

function isMarkdownFilePath(filePath) {
  return typeof filePath === "string" && /\.(md|markdown|mdown|mkd|txt|text)$/i.test(filePath.trim());
}

function shortLangSuffix(langCode) {
  const norm = safeCall(() => normalizeLangCode(langCode || "zh-Hans"), "zh-Hans");
  if (norm === "zh-Hans" || norm === "zh-CN") return "zh";
  const safe = String(norm || "translated").replace(/[^a-zA-Z0-9_-]+/g, "-");
  return safe || "translated";
}

/**
 * 为整篇文档翻译生成不覆盖原稿的目标文件路径
 */
export function makeTranslatedFilePath(sourcePath, { mode = "bilingual", to = "zh-Hans", index = 0 } = {}) {
  const raw = String(sourcePath || "untitled.md").trim() || "untitled.md";
  const lastSlash = Math.max(raw.lastIndexOf("/"), raw.lastIndexOf("\\"));
  const dir = lastSlash >= 0 ? raw.slice(0, lastSlash + 1) : "";
  const fileName = lastSlash >= 0 ? raw.slice(lastSlash + 1) : raw;
  const dotIdx = fileName.lastIndexOf(".");
  const hasExt = dotIdx > 0;
  const stem = hasExt ? fileName.slice(0, dotIdx) : fileName;
  const ext = hasExt ? fileName.slice(dotIdx) : ".md";
  const isPure = mode === "translated" || mode === "replace" || mode === "pure";
  const tag = isPure ? shortLangSuffix(to) : "bilingual";
  const seqSuffix = index >= 2 ? `-${index}` : "";
  return `${dir}${stem}.${tag}${seqSuffix}${ext}`;
}

/**
 * 解析可配置快捷键字符串（例如 "Alt-Shift-t", "Mod-Shift-p", "F8"）。
 * 拒绝不带修饰键的裸单字符，避免劫持正常输入。
 */
export function parseShortcut(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const parts = s
    .split(/[\s+-]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return null;

  const isMac =
    typeof navigator !== "undefined" &&
    /mac|iphone|ipad|ipod/i.test(String(navigator.platform || navigator.userAgent || ""));

  let ctrl = false;
  let meta = false;
  let alt = false;
  let shift = false;
  let key = "";

  for (const token of parts) {
    if (token === "mod") {
      if (isMac) meta = true;
      else ctrl = true;
    } else if (token === "ctrl" || token === "control") {
      ctrl = true;
    } else if (token === "meta" || token === "cmd" || token === "command" || token === "super" || token === "win") {
      meta = true;
    } else if (token === "alt" || token === "option" || token === "opt") {
      alt = true;
    } else if (token === "shift") {
      shift = true;
    } else {
      key = token === "space" || token === "spacebar" ? " " : token;
    }
  }

  if (!key) return null;
  const isFnKey = /^f([1-9]|1[0-2])$/.test(key);
  if (!ctrl && !meta && !alt && !isFnKey) {
    return null;
  }
  return { ctrl, meta, alt, shift, key };
}

/**
 * 判断 KeyboardEvent 是否严格匹配已解析快捷键
 */
export function matchShortcutEvent(e, parsed) {
  if (!e || !parsed) return false;
  if (Boolean(e.ctrlKey) !== parsed.ctrl) return false;
  if (Boolean(e.metaKey) !== parsed.meta) return false;
  if (Boolean(e.altKey) !== parsed.alt) return false;
  if (Boolean(e.shiftKey) !== parsed.shift) return false;

  const evKey = String(e.key || "").toLowerCase();
  if (evKey === parsed.key) return true;

  const code = String(e.code || "");
  if (parsed.key.length === 1 && /^[a-z]$/.test(parsed.key) && code === `Key${parsed.key.toUpperCase()}`) {
    return true;
  }
  if (parsed.key.length === 1 && /^[0-9]$/.test(parsed.key) && code === `Digit${parsed.key}`) {
    return true;
  }
  if (parsed.key === " " && code === "Space") {
    return true;
  }
  return false;
}

/**
 * 编辑器、多屏选区、阅读模式、附件守卫、安全笔记写入、文件树整篇翻译与宿主入口集成器
 */
export function createEditorIntegration({ ctx, rt, services, i18n, ui, actions = {} } = {}) {
  let installed = false;
  let disposed = false;
  const disposers = [];

  // 状态追踪
  let readingModeState = false;
  let pointerDown = false;
  let pluginUiPointerDown = false;
  let nonTextWidgetPointerDown = false;
  let pendingPointerSelection = false;
  let lastReleaseTs = 0;
  let lastOutsidePointerTs = 0;
  let lastPluginUiPointerTs = 0;
  let lastNonTextWidgetTs = 0;
  let lastEditorKeyClearTs = 0;
  let lastPointerPos = null;
  let ctrlHeld = false;
  let altHeld = false;
  let shiftHeld = false;
  let concatLatched = false;
  let triggerModLatched = false;
  let modifierTapState = null;
  let debounceTimer = null;
  let pendingView = null;
  let lastAutoSelectionKey = "";
  let cmExtensionInstalled = false;
  let statusHandle = null;
  let activeDocTranslateAbort = null;
  let visibleViewsCache = [];
  let isSelfEditingDoc = false;
  let selfEditSuppressUntil = 0;
  let lastKnownDocPath = "";
  let lastKnownViewKey = "";

  const isZh = () => {
    if (typeof i18n?.isZh === "function") return Boolean(i18n.isZh());
    const lang = safeCall(() => ctx?.i18n?.language?.(), "zh");
    return String(lang || "zh").toLowerCase().startsWith("zh");
  };

  const L = (key, zh, en, vars) => {
    let out = "";
    try {
      const v = i18n?.t?.(key, vars);
      if (v && v !== key) out = String(v);
    } catch {
      // 回退内置双语
    }
    if (!out) out = isZh() ? zh : en;
    if (vars && typeof vars === "object") {
      for (const [k, v] of Object.entries(vars)) {
        out = out.replaceAll(`{{${k}}}`, String(v ?? ""));
      }
    }
    return out;
  };

  const notify = (msg, kind = "info", timeout) => {
    notifyPlugin(ctx, msg, {
      kind,
      timeout: timeout !== undefined ? timeout : kind === "error" ? 5500 : 3200,
    });
  };

  const addDisposer = (fn) => {
    if (typeof fn === "function") {
      disposers.push(fn);
    }
  };

  const addDomListener = (target, type, handler, options) => {
    if (!target || typeof target.addEventListener !== "function") return;
    target.addEventListener(type, handler, options);
    addDisposer(() => {
      safeCall(() => target.removeEventListener(type, handler, options));
    });
  };

  const useCtxTimers =
    typeof ctx?.timers?.setTimeout === "function" && typeof ctx?.timers?.clear === "function";

  const setTimer = (fn, ms) => (useCtxTimers ? ctx.timers.setTimeout(fn, ms) : setTimeout(fn, ms));

  const clearTimer = (id) => {
    if (id == null) return;
    if (useCtxTimers) safeCall(() => ctx.timers.clear(id));
    else clearTimeout(id);
  };

  const cancelPendingDebounce = () => {
    if (debounceTimer != null) {
      clearTimer(debounceTimer);
      debounceTimer = null;
    }
  };

  // ── 视图模式、附件与多屏查询 ──
  const isAttachmentView = () => {
    const active = safeCall(() => ctx?.views?.active?.(), null);
    return Boolean(active && active.kind === "attachment");
  };

  const getVisibleViewEntries = () => {
    const list = safeCall(() => ctx?.editor?.visibleViews?.(), null);
    if (Array.isArray(list)) {
      visibleViewsCache = list;
      return list;
    }
    return visibleViewsCache;
  };

  const getFocusedViewEntry = () => {
    const fv = safeCall(() => ctx?.editor?.focusedView?.(), null);
    if (fv) {
      return fv.view ? fv : { view: fv, focused: true };
    }
    const list = getVisibleViewEntries();
    if (list.length) {
      const hit =
        list.find((item) => item?.focused) ||
        list.find((item) => item?.view?.hasFocus) ||
        list.find((item) => item?.view?.state?.selection?.main && !item.view.state.selection.main.empty) ||
        list[0];
      if (hit) return hit.view ? hit : { view: hit };
    }
    const fallbackView = safeCall(() => ctx?.editor?.view?.(), null);
    return fallbackView ? { view: fallbackView } : null;
  };

  const isReadingMode = () => {
    const vm = safeCall(() => ctx?.ui?.viewMode?.(), null);
    if (vm && typeof vm.reading === "boolean") {
      readingModeState = vm.reading;
      return vm.reading;
    }
    const fv = getFocusedViewEntry();
    if (fv && typeof fv.mode === "string") {
      readingModeState = fv.mode === "reading";
      return readingModeState;
    }
    return readingModeState;
  };

  const syncReadingMode = (reading) => {
    const val = Boolean(reading);
    readingModeState = val;
    safeCall(() => ui?.popup?.setReadingMode?.(val));
    safeCall(() => ui?.panel?.setReadingMode?.(val));
    safeCall(() => ui?.standalone?.setReadingMode?.(val));
  };

  const isStandaloneAvailable = () => {
    const st = ui?.standalone;
    if (!st) return false;
    if (typeof ctx?.views?.register !== "function") return false;
    const perms = ctx?.manifest?.permissions;
    if (Array.isArray(perms) && perms.length > 0 && !perms.includes("views")) {
      return false;
    }
    if (typeof st.isRegistered === "function") return Boolean(st.isRegistered());
    if (typeof st.registered === "boolean") return st.registered;
    if (typeof st.available === "boolean") return st.available;
    return true;
  };

  const getActiveDocVersion = () => {
    if (typeof ctx?.active?.version !== "function") return null;
    const v = safeCall(() => ctx.active.version(), null);
    return v === undefined ? null : v;
  };

  // ── 弹窗显隐封装 ──
  const isPopupPinned = () => {
    const p = ui?.popup;
    if (!p) return false;
    if (typeof p.isPinned === "function") return Boolean(safeCall(() => p.isPinned(), false));
    return Boolean(p.pinned);
  };

  const hideUnpinnedPopup = () => {
    const p = ui?.popup;
    if (!p) return;
    safeCall(() => p.hideTriggerIcon?.());
    if (isPopupPinned()) return;
    if (typeof p.hideIfUnpinned === "function") {
      safeCall(() => p.hideIfUnpinned());
    } else if (typeof p.hide === "function") {
      safeCall(() => p.hide(false));
    } else if (typeof p.close === "function") {
      safeCall(() => p.close(false));
    }
  };

  const showPopup = (rect, task) => {
    const p = ui?.popup;
    if (!p) return;
    safeCall(() => p.hideTriggerIcon?.());
    const anchor = rect || getFallbackAnchorRect();
    if (typeof p.show === "function") {
      safeCall(() => p.show(anchor, task));
    } else if (typeof p.open === "function") {
      safeCall(() => p.open(anchor, task));
    } else if (typeof p.showAt === "function") {
      safeCall(() => p.showAt(anchor, task));
    }
  };

  const getFallbackAnchorRect = () => {
    if (lastPointerPos) {
      return {
        left: lastPointerPos.x,
        right: lastPointerPos.x + 8,
        top: lastPointerPos.y - 18,
        bottom: lastPointerPos.y + 6,
      };
    }
    const vw = typeof globalThis.window !== "undefined" ? globalThis.window.innerWidth || 1024 : 1024;
    return {
      left: Math.max(16, Math.round(vw / 2) - 160),
      right: Math.max(180, Math.round(vw / 2) + 160),
      top: 96,
      bottom: 120,
    };
  };

  const getDomSelectionInfo = () => {
    const win = typeof globalThis.window !== "undefined" ? globalThis.window : null;
    const sel = safeCall(() => win?.getSelection?.(), null);
    if (!sel || sel.isCollapsed || sel.rangeCount <= 0) return null;
    if (
      !isSelectionNodeAllowedForDomFallback(sel.anchorNode) ||
      !isSelectionNodeAllowedForDomFallback(sel.focusNode)
    ) {
      return null;
    }

    const docPath = safeCall(() => ctx?.active?.path?.(), "") || "";
    const sourceKind = detectDomSourceKind(sel.anchorNode || sel.focusNode, docPath);

    let range = null;
    let rect = null;
    try {
      range = sel.getRangeAt(0);
      const r = range.getBoundingClientRect();
      if (r && (r.width > 0 || r.height > 0 || r.top > 0 || r.bottom > 0)) {
        rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      } else {
        const rects = range.getClientRects?.();
        if (rects && rects.length > 0) {
          const first = rects[0];
          const last = rects[rects.length - 1];
          rect = {
            left: Math.min(first.left, last.left),
            right: Math.max(first.right, last.right),
            top: Math.min(first.top, last.top),
            bottom: Math.max(first.bottom, last.bottom),
          };
        }
      }
    } catch {
      range = null;
      rect = null;
    }

    let text = "";
    if (sourceKind === "pdf" && rt?.settings?.enablePdfAdapter !== false && range) {
      text = extractPdfSelectionText(sel, range);
    }
    if (!text || !text.trim()) {
      text = String(sel.toString() || "");
    }
    if (!text.trim()) return null;

    return { text, rect: rect || getFallbackAnchorRect(), sourceKind };
  };

  const computeRectForRange = (view, range) => {
    // 优先使用 CM6 coordsAtPos；跨屏长选区若起点或终点之一滚出视口返回 null，自动使用仍在视口内的另一端
    if (view && typeof view.coordsAtPos === "function" && range && typeof range.from === "number") {
      const a = safeCall(() => view.coordsAtPos(range.from), null);
      const b = safeCall(() => view.coordsAtPos(range.to), null);
      if (a && b) {
        return {
          left: Math.min(a.left, b.left),
          right: Math.max(a.right, b.right),
          top: Math.min(a.top, b.top),
          bottom: Math.max(a.bottom, b.bottom),
        };
      }
      if (b) {
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
      }
      if (a) {
        return { left: a.left, right: a.right, top: a.top, bottom: a.bottom };
      }
      // 起止点均在视口外（超长跨屏选区），尝试中点或编辑器可视区域
      const mid = Math.floor((range.from + range.to) / 2);
      const m = safeCall(() => view.coordsAtPos(mid), null);
      if (m) {
        return { left: m.left, right: m.right, top: m.top, bottom: m.bottom };
      }
      const domRect = safeCall(() => view.dom?.getBoundingClientRect?.(), null);
      if (domRect && domRect.width > 0 && domRect.height > 0) {
        return {
          left: domRect.left + Math.min(40, domRect.width / 4),
          right: domRect.left + Math.min(360, domRect.width - 24),
          top: domRect.top + 36,
          bottom: domRect.top + 60,
        };
      }
    }

    const domInfo = getDomSelectionInfo();
    if (domInfo?.rect) return domInfo.rect;
    return getFallbackAnchorRect();
  };

  const sliceDocText = (view, from, to) => {
    const doc = view?.state?.doc;
    if (doc) {
      if (typeof doc.sliceString === "function") {
        const s = safeCall(() => doc.sliceString(from, to), "");
        if (s) return s;
      }
      if (typeof doc.sliceDoc === "function") {
        const s = safeCall(() => doc.sliceDoc(from, to), "");
        if (s) return s;
      }
    }
    const full = safeCall(() => ctx?.active?.text?.(), "");
    if (typeof full === "string" && from >= 0 && to <= full.length) {
      return full.slice(from, to);
    }
    return "";
  };

  // ── 获取选中文本与安全选区范围（永不因 coordsAtPos 返回 null 而丢 range！）──
  const getSelectedTextAndRange = (preferredView = null) => {
    const focusedEntry = preferredView ? { view: preferredView } : getFocusedViewEntry();
    const activeView = preferredView || focusedEntry?.view || null;
    const docPath =
      (focusedEntry && typeof focusedEntry.path === "string" && focusedEntry.path) ||
      safeCall(() => ctx?.active?.path?.(), "") ||
      "";
    const docVersion = getActiveDocVersion();

    // 1. 优先读取 ctx.active.selection()（即使无 editor:direct 或 coordsAtPos 返回 null 也能可靠保留 range！）
    const activeSel = safeCall(() => ctx?.active?.selection?.(), null);
    if (
      activeSel &&
      !activeSel.empty &&
      typeof activeSel.from === "number" &&
      typeof activeSel.to === "number" &&
      activeSel.to > activeSel.from
    ) {
      const rawText =
        typeof activeSel.text === "string" && activeSel.text.length > 0
          ? activeSel.text
          : sliceDocText(activeView, activeSel.from, activeSel.to);
      if (rawText && rawText.trim()) {
        const range = {
          from: activeSel.from,
          to: activeSel.to,
          docPath,
          docVersion,
          selectedText: rawText,
        };
        return {
          text: rawText,
          range,
          rect: computeRectForRange(activeView, range),
          fromDom: false,
          sourceKind: detectDomSourceKind(null, docPath),
        };
      }
    }

    // 2. 分屏/焦点 CM6 视图兜底
    const main = activeView?.state?.selection?.main;
    if (main && !main.empty && typeof main.from === "number" && typeof main.to === "number" && main.to > main.from) {
      const rawText = sliceDocText(activeView, main.from, main.to);
      if (rawText && rawText.trim()) {
        const range = {
          from: main.from,
          to: main.to,
          docPath,
          docVersion,
          selectedText: rawText,
        };
        return {
          text: rawText,
          range,
          rect: computeRectForRange(activeView, range),
          fromDom: false,
          sourceKind: detectDomSourceKind(null, docPath),
        };
      }
    }

    // 3. 阅读模式、表格单元格、PDF 文本层、DOCX/HTML/表格预览与无 CM6 扩展时的 DOM window.getSelection() 兜底
    const domInfo = getDomSelectionInfo();
    if (domInfo && domInfo.text) {
      return {
        text: domInfo.text,
        range: null,
        rect: domInfo.rect,
        fromDom: true,
        sourceKind: domInfo.sourceKind || detectDomSourceKind(null, docPath),
      };
    }

    return { text: "", range: null, rect: null, fromDom: false, sourceKind: detectDomSourceKind(null, docPath) };
  };

  const buildDocContext = (range) => {
    if (!rt?.settings?.attachDocContext) return null;
    try {
      const path = safeCall(() => ctx?.active?.path?.(), "") || "";
      const title = path ? path.split(/[\\/]/).pop().replace(/\.md$/i, "") : "";
      const fullText = safeCall(() => ctx?.active?.text?.(), "") || "";
      let excerpt = "";
      if (fullText) {
        if (range && typeof range.from === "number" && typeof range.to === "number") {
          const start = Math.max(0, range.from - 300);
          const end = Math.min(fullText.length, range.to + 300);
          excerpt = fullText.slice(start, end);
        } else {
          excerpt = fullText.slice(0, 600);
        }
      }
      return title || excerpt ? { title, excerpt } : null;
    } catch {
      return null;
    }
  };

  // ── 翻译选区核心入口 ──
  const translateSelection = async (opts = {}) => {
    const isAuto = Boolean(opts.auto);
    let text = typeof opts.text === "string" ? opts.text : "";
    let range = opts.range ?? null;
    let rect = opts.rect ?? null;
    let sourceKind = opts.sourceKind || "";

    if (!text) {
      if (isAttachmentView()) {
        // 优先尝试从 PDF.js 文本层、DOCX/HTML/表格预览读取选中文本（Issue 11）
        const pdfAdapterOn = rt?.settings?.enablePdfAdapter !== false;
        const domSel = pdfAdapterOn ? getDomSelectionInfo() : null;
        if (domSel && domSel.text) {
          text = domSel.text;
          rect = rect || domSel.rect;
          sourceKind = sourceKind || domSel.sourceKind || "pdf";
        } else {
          if (!isAuto) {
            notify(
              L(
                "msg.attachmentGuard",
                "当前附件未选中可提取文字（纯图片/扫描 PDF 需先 OCR），也可在独立翻译视图中粘贴翻译",
                "No selectable text in attachment/PDF preview. You can also paste text into the Standalone Translate view."
              ),
              "info"
            );
          }
          return null;
        }
      } else {
        const sel = getSelectedTextAndRange(opts.view || null);
        text = sel.text;
        range = range || sel.range;
        rect = rect || sel.rect;
        sourceKind = sourceKind || sel.sourceKind || "markdown";
      }
    }

    if (!sourceKind) {
      const docPath = range?.docPath || safeCall(() => ctx?.active?.path?.(), "") || "";
      sourceKind = detectDomSourceKind(null, docPath);
    }

    const cleaned = normalizeText(text, { splitChar: rt?.settings?.splitChar });
    if (!cleaned) {
      if (!isAuto) {
        notify(L("msg.noSelection", "请先选中需要翻译的文本", "Please select text to translate"), "info");
      }
      return null;
    }

    // Markdown / 媒体语义分级守卫：防止点击图片、公式、链接或纯符号时误弹翻译窗
    const contentClass = classifySelectionContent(text, { splitChar: rt?.settings?.splitChar });
    if (!contentClass.translatable) {
      if (isAuto) {
        return null;
      }
      // 手动命令允许用户显式翻译代码块（如让大模型解释或翻注释），其余纯媒体/公式/链接给出克制提示
      if (contentClass.kind !== "code") {
        const noticeByKind = {
          image: L("msg.skipImage", "选中内容为图片或媒体嵌入，无需翻译", "Selected content is an image or media embed"),
          math: L("msg.skipMath", "选中内容为纯数学公式，无需翻译", "Selected content is a math formula"),
          url: L("msg.skipUrl", "选中内容为链接或文件路径，无需翻译", "Selected content is a URL or file path"),
          wikilink: L("msg.skipWikilink", "选中内容为内部双链引用，无需翻译", "Selected content is an internal link reference"),
        };
        notify(
          noticeByKind[contentClass.kind] ||
            L("msg.skipNonText", "选中内容不含可翻译文本", "Selection has no translatable text"),
          "info",
          2400
        );
        return null;
      }
    }

    const shouldConcat = Boolean(opts.concat || rt?.concatMode);
    const shouldShowPopup =
      opts.showPopup !== undefined
        ? Boolean(opts.showPopup)
        : opts.forcePopup
          ? true
          : Boolean(rt?.settings?.enablePopup);

    const docContext = opts.docContext !== undefined ? opts.docContext : buildDocContext(range);

    const taskPromise = rt.startTask({
      text,
      sourceKind,
      from: opts.from,
      to: opts.to,
      service: opts.service,
      dictService: opts.dictService,
      bySentence: Boolean(opts.bySentence),
      auto: isAuto,
      concat: shouldConcat,
      noCache: Boolean(opts.noCache),
      runNow: opts.runNow,
      waitOnly: opts.waitOnly,
      allowDict: opts.allowDict,
      range,
      docContext,
      origin: opts.origin || (isAuto ? "selection" : "command"),
    });

    // 若自动划词被禁用语言同步短路跳过，绝不闪现弹窗
    const liveTask = rt.currentTask;
    if (isAuto && liveTask?.status === "skipped" && liveTask?.skipReason === "disabled_language") {
      hideUnpinnedPopup();
      return await taskPromise;
    }

    if (shouldShowPopup) {
      showPopup(rect, liveTask);
    }

    const finishedTask = await taskPromise;
    if (isAuto && finishedTask?.status === "skipped" && finishedTask?.skipReason === "disabled_language") {
      hideUnpinnedPopup();
    }
    return finishedTask;
  };

  const matchesTriggerModifierEvent = (event, modName) => {
    const m = String(modName || "alt").toLowerCase();
    if (m === "ctrl") return Boolean(ctrlHeld || event?.ctrlKey || event?.metaKey);
    if (m === "shift") return Boolean(shiftHeld || event?.shiftKey);
    return Boolean(altHeld || event?.altKey);
  };

  const matchesTriggerModifierKey = (key, modName) => {
    const k = String(key || "");
    const m = String(modName || "alt").toLowerCase();
    if (m === "ctrl") return k === "Control" || k === "Meta";
    if (m === "shift") return k === "Shift";
    return k === "Alt" || k === "AltGraph";
  };

  // ── 选区自动监听辅助逻辑 ──
  const latchConcatModifier = (event) => {
    const cfg = rt?.settings || {};
    // 若当前设为「修饰键触发模式」且触发键正是 ctrl，未开弹窗时不把首次触发误判为拼接
    if (cfg.selectionTriggerMode === "modifier" && (cfg.triggerModifier || "alt") === "ctrl") {
      if (!ui?.popup?.isVisible?.()) return;
    }
    if (cfg.concatKey && (ctrlHeld || event?.ctrlKey || event?.metaKey)) {
      concatLatched = true;
    }
  };

  const onSelectionCleared = ({ closePopup = false } = {}) => {
    cancelPendingDebounce();
    pendingView = null;
    pendingPointerSelection = false;
    lastAutoSelectionKey = "";
    concatLatched = false;
    triggerModLatched = false;
    safeCall(() => ui?.popup?.hideTriggerIcon?.());
    if (closePopup) {
      hideUnpinnedPopup();
    }
  };

  const isInteractingWithPopup = () => {
    if (pluginUiPointerDown) return true;
    if (Date.now() - lastPluginUiPointerTs < 400) return true;
    if (safeCall(() => ui?.popup?.isInteracting?.(), false)) return true;
    const activeEl = typeof globalThis.document !== "undefined" ? globalThis.document.activeElement : null;
    if (isPluginUiNode(activeEl)) return true;
    return false;
  };

  const hasExplicitClearTx = (update) => {
    const txs = update?.transactions;
    if (!Array.isArray(txs) || txs.length === 0) return false;
    return txs.some((tx) => {
      if (!tx || typeof tx.isUserEvent !== "function") return false;
      return Boolean(
        tx.isUserEvent("select.pointer") ||
          tx.isUserEvent("select.keyboard") ||
          tx.isUserEvent("input") ||
          tx.isUserEvent("delete")
      );
    });
  };

  const isViewActiveForSelection = (view) => {
    if (!view || disposed || isAttachmentView()) return false;
    if (view.hasFocus === true) return true;

    const focused = safeCall(() => ctx?.editor?.focusedView?.(), null);
    if (focused) {
      const fv = focused.view || focused;
      if (fv === view) return true;
      // 双栏分屏时忽略非焦点分屏的选区事件（阅读模式除外）
      if (!isReadingMode()) return false;
    }

    const visible = getVisibleViewEntries();
    if (visible.length > 0) {
      const entry = visible.find((item) => (item?.view || item) === view);
      if (!entry) return false;
      if (entry.focused) return true;
      if (isReadingMode() || entry.mode === "reading") return true;
      if (visible.length === 1 && view.hasFocus !== false) return true;
      return false;
    }

    if (isReadingMode()) return true;
    return view.hasFocus !== false;
  };

  const runDebouncedAutoSelection = (
    view,
    { fromDom = false, domRect = null, domSourceKind = "", concatOverride = false, triggerModOverride = false } = {}
  ) => {
    debounceTimer = null;
    if (disposed || pointerDown) return;
    const cfg = rt?.settings || {};
    if (isAttachmentView() && (!fromDom || cfg.enablePdfAdapter === false)) return;
    if (view?.dom?.classList?.contains?.("morz-image-selected")) {
      onSelectionCleared({ closePopup: false });
      return;
    }

    const triggerMode = cfg.selectionTriggerMode || "auto";
    // 仅手动模式：绝不因划词自动弹窗或显示悬浮图标
    if (triggerMode === "manual") {
      return;
    }

    const modSatisfied = Boolean(
      triggerModOverride ||
        triggerModLatched ||
        matchesTriggerModifierEvent(null, cfg.triggerModifier || "alt")
    );
    triggerModLatched = false;
    if (triggerMode === "modifier" && !modSatisfied) {
      // 未按住触发修饰键时不弹出（用户可稍后单敲一次修饰键触发）
      return;
    }

    const sel = fromDom ? getSelectedTextAndRange(null) : getSelectedTextAndRange(view);
    const cleaned = normalizeText(sel.text, { splitChar: cfg.splitChar });
    if (!cleaned) {
      onSelectionCleared({ closePopup: false });
      return;
    }

    const contentClass = classifySelectionContent(sel.text, { splitChar: cfg.splitChar });
    if (!contentClass.translatable) {
      onSelectionCleared({ closePopup: false });
      return;
    }

    const sourceKind = domSourceKind || sel.sourceKind || "markdown";
    const selKey = sel.range
      ? `${sel.range.docPath}:${sel.range.from}:${sel.range.to}:${cleaned}`
      : `dom:${sourceKind}:${cleaned}`;

    const isCtrlTriggerConflict =
      triggerMode === "modifier" && (cfg.triggerModifier || "alt") === "ctrl" && !ui?.popup?.isVisible?.();
    const shouldConcat = Boolean(
      rt?.concatMode || (!isCtrlTriggerConflict && cfg.concatKey && (concatLatched || concatOverride || ctrlHeld))
    );
    concatLatched = false;

    if (!shouldConcat && selKey === lastAutoSelectionKey) {
      return;
    }
    lastAutoSelectionKey = selKey;

    const anchorRect = sel.rect || domRect;

    // 轻巧无打扰悬浮图标模式：在选区右侧浮现小图标，仅在悬停(160ms)或点击时才展开翻译小窗
    if (triggerMode === "icon" && cfg.enablePopup !== false && typeof ui?.popup?.showTriggerIcon === "function") {
      // 遵循自动禁用源语言规则：若是被禁用的母语选区，不弹悬浮小图标打扰
      const disabledStr = String(cfg.disabledLanguages || "").trim();
      if (disabledStr) {
        const srcLang = normalizeLangCode(cfg.sourceLanguage || "auto");
        const langToCheck = srcLang !== "auto" ? srcLang : guessLanguage(cleaned);
        if (langToCheck && matchesDisabledLang(langToCheck, disabledStr)) {
          return;
        }
      }
      ui.popup.showTriggerIcon({
        anchorRect,
        behavior: cfg.triggerIconBehavior || "hover",
        onActivate: () => {
          void translateSelection({
            text: sel.text,
            range: sel.range,
            rect: anchorRect,
            sourceKind,
            view,
            auto: false,
            forcePopup: true,
            concat: shouldConcat,
            origin: "trigger-icon",
          }).catch(() => {});
        },
      });
      return;
    }

    void translateSelection({
      text: sel.text,
      range: sel.range,
      rect: anchorRect,
      sourceKind,
      view,
      auto: triggerMode !== "modifier",
      forcePopup: triggerMode === "modifier" ? cfg.enablePopup !== false : undefined,
      concat: shouldConcat,
      origin: triggerMode === "modifier" ? "modifier-selection" : "selection",
    }).catch(() => {});
  };

  const scheduleAutoSelection = (view, opts = {}) => {
    cancelPendingDebounce();
    if (disposed) return;
    if (isAttachmentView() && (!opts.fromDom || rt?.settings?.enablePdfAdapter === false)) return;
    debounceTimer = setTimer(() => {
      runDebouncedAutoSelection(view, opts);
    }, SELECTION_DEBOUNCE_MS);
  };

  // ── 彻底修复「加入笔记」：全模式校验 docPath + docVersion + 非阅读模式 ──
  const insertTaskToNote = (task, overrideText) => {
    if (isReadingMode()) {
      notify(
        L(
          "err.readingNoWrite",
          "阅读模式下不能写入文档，请复制译文或退出阅读模式后重试",
          "Cannot write to note in Reading Mode. Copy the translation or exit Reading Mode."
        ),
        "error"
      );
      return false;
    }

    if (isAttachmentView()) {
      notify(
        L(
          "msg.attachmentGuard",
          "当前为附件/PDF 预览，可在独立翻译视图中粘贴翻译",
          "Attachment/PDF preview is read-only. Use the Standalone Translate view."
        ),
        "info"
      );
      return false;
    }

    const targetTask = task || rt?.currentTask;
    const rawResult =
      overrideText !== undefined && overrideText !== null ? String(overrideText) : String(targetTask?.result || "");
    const resultText = rawResult.trim();
    if (!resultText) {
      notify(L("err.noResultToInsert", "暂无可加入笔记的译文", "No translation available to insert"), "error");
      return false;
    }

    let range =
      targetTask?.range && typeof targetTask.range.from === "number" && typeof targetTask.range.to === "number"
        ? targetTask.range
        : null;

    if (!range) {
      const liveSel = getSelectedTextAndRange();
      if (liveSel?.range && liveSel.range.to > liveSel.range.from) {
        range = liveSel.range;
      }
    }

    if (!range) {
      notify(
        L(
          "err.noValidRange",
          "未找到有效选区，请在编辑器中重新选中文本后再加入笔记",
          "No valid editor selection found. Please select text in the editor and try again."
        ),
        "error"
      );
      return false;
    }

    // 1. 严格校验 docPath === ctx.active.path()
    const currentPath = safeCall(() => ctx?.active?.path?.(), "") || "";
    if (typeof range.docPath === "string" && range.docPath !== currentPath) {
      notify(
        L(
          "err.docPathMismatch",
          "当前文档已切换，请重新选中文本后再加入笔记",
          "Active document has changed. Please re-select text before adding to note."
        ),
        "error"
      );
      return false;
    }

    // 2. 严格校验 docVersion === ctx.active.version()
    const currentVersion = getActiveDocVersion();
    if (
      range.docVersion !== undefined &&
      range.docVersion !== null &&
      currentVersion !== undefined &&
      currentVersion !== null &&
      range.docVersion !== currentVersion
    ) {
      notify(
        L(
          "err.docVersionMismatch",
          "文档内容已发生变更，请重新选中文本后再加入笔记",
          "Document was modified after selection. Please re-select text before adding to note."
        ),
        "error"
      );
      return false;
    }

    // 3. 越界检查 + 无 version 宿主时的选区切片内容兜底校验
    const docText = safeCall(() => ctx?.active?.text?.(), null);
    if (typeof docText === "string") {
      if (range.from < 0 || range.to > docText.length || range.from > range.to) {
        notify(
          L(
            "err.rangeOutOfBounds",
            "选区已失效，请重新选中文本后再加入笔记",
            "Selection range is out of bounds. Please re-select text."
          ),
          "error"
        );
        return false;
      }
      if (
        (range.docVersion === undefined || range.docVersion === null) &&
        !range.isConcat &&
        typeof range.selectedText === "string" &&
        range.selectedText.length > 0 &&
        docText.slice(range.from, range.to) !== range.selectedText
      ) {
        notify(
          L(
            "err.docVersionMismatch",
            "文档内容已发生变更，请重新选中文本后再加入笔记",
            "Document content changed since selection. Please re-select text."
          ),
          "error"
        );
        return false;
      }
    }

    const mode = rt?.settings?.noteInsertMode || "append";
    const serviceLabel =
      typeof services?.getServiceDisplayName === "function"
        ? services.getServiceDisplayName(
            targetTask?.service || rt?.settings?.translateService,
            rt?.settings,
            i18n
          )
        : String(targetTask?.service || rt?.settings?.translateService || "");

    const formatted = formatNoteInsertion({
      raw: targetTask?.originalRaw || targetTask?.raw || range.selectedText || "",
      result: resultText,
      service: serviceLabel,
      mode,
      template: rt?.settings?.noteTemplate || "",
      splitChar: rt?.settings?.splitChar || "",
    });

    if (typeof ctx?.active?.replaceRange !== "function") {
      notify(
        L("err.noInsertApi", "当前环境不支持文档写入", "Document insertion is not supported in this host"),
        "error"
      );
      return false;
    }

    isSelfEditingDoc = true;
    selfEditSuppressUntil = Date.now() + 250;
    try {
      if (formatted.replaceRange) {
        ctx.active.replaceRange(range.from, range.to, formatted.text);
      } else {
        ctx.active.replaceRange(range.to, range.to, formatted.text);
      }
      notify(L("msg.addedToNote", "已加入笔记", "Added to note"), "success");
      return true;
    } catch (err) {
      notify(
        L(
          "err.insertFailed",
          `加入笔记失败：${err?.message || String(err)}`,
          `Failed to add to note: ${err?.message || String(err)}`
        ),
        "error"
      );
      return false;
    } finally {
      isSelfEditingDoc = false;
    }
  };

  // ── 整篇文档 & 文件树翻译（永不覆盖原稿，支持重名递增、进度与取消）──
  const getExistingVaultPaths = async () => {
    const existing = new Set();
    try {
      const list = await ctx?.vault?.list?.();
      if (Array.isArray(list)) {
        for (const item of list) {
          const p = typeof item === "string" ? item : item?.path;
          if (typeof p === "string" && p) existing.add(p);
        }
      }
    } catch {
      // 无 list 权限或宿主未提供时，交由 create 重试逻辑兜底
    }
    return existing;
  };

  const createUniqueVaultFile = async (sourcePath, content, { mode, to }) => {
    if (typeof ctx?.vault?.create !== "function") {
      throw new Error(
        L(
          "err.noVaultWrite",
          "缺少 vault:write 权限或宿主不支持创建译文文件",
          "Missing vault:write permission or vault.create is unavailable"
        )
      );
    }
    const existing = await getExistingVaultPaths();
    existing.add(sourcePath); // 绝对禁止覆盖原稿

    let startIndex = 1;
    let candidate = makeTranslatedFilePath(sourcePath, { mode, to, index: startIndex });
    while (existing.has(candidate) && startIndex < 500) {
      startIndex++;
      candidate = makeTranslatedFilePath(sourcePath, { mode, to, index: startIndex });
    }

    for (let attempt = 0; attempt < 25; attempt++) {
      const targetPath = makeTranslatedFilePath(sourcePath, { mode, to, index: startIndex + attempt });
      if (targetPath === sourcePath) continue;
      try {
        await ctx.vault.create(targetPath, content);
        return targetPath;
      } catch (err) {
        const msg = String(err?.message || err || "").toLowerCase();
        const isExists =
          msg.includes("exist") || msg.includes("已存在") || msg.includes("duplicate") || msg.includes("conflict");
        if (!isExists || attempt === 24) {
          throw err;
        }
      }
    }

    throw new Error(L("err.createFailed", "无法生成唯一译文文件名", "Unable to allocate unique translated file path"));
  };

  const runHostQuickPick = ({ placeholder, items, onPick, onCancel }) => {
    let settled = false;
    const handlePick = (item) => {
      if (settled) return;
      settled = true;
      onPick?.(item);
    };
    const handleCancel = () => {
      if (settled) return;
      settled = true;
      onCancel?.();
    };
    const ret = ctx.ui.quickPick({
      placeholder,
      items,
      onPick: handlePick,
      onCancel: handleCancel,
    });
    if (ret && typeof ret.then === "function") {
      ret.then(
        (picked) => {
          if (picked) handlePick(picked);
          else handleCancel();
        },
        () => handleCancel()
      );
    }
    return ret;
  };

  const pickDocumentTranslateMode = async (sourcePath) => {
    if (typeof ctx?.ui?.quickPick !== "function") {
      return { mode: "bilingual" };
    }

    const targetLang = rt?.settings?.targetLanguage || "zh-Hans";
    const bilingualSample = makeTranslatedFilePath(sourcePath, { mode: "bilingual", to: targetLang });
    const pureSample = makeTranslatedFilePath(sourcePath, { mode: "translated", to: targetLang });

    return await new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      try {
        runHostQuickPick({
          placeholder: L("doc.pickMode", "选择整篇文档翻译输出形式（不覆盖原稿）", "Choose document translation output mode"),
          items: [
            {
              value: "bilingual",
              label: L("doc.modeBilingual", "双语对照（原文 + 引用译文）", "Bilingual (source + quoted translation)"),
              detail: bilingualSample,
            },
            {
              value: "translated",
              label: L("doc.modeTranslated", "译文副本（纯译文新文件）", "Translated copy (translation only)"),
              detail: pureSample,
            },
          ],
          onPick: (item) => {
            const val = item?.value ?? item?.id;
            done(val ? { mode: val } : null);
          },
          onCancel: () => done(null),
        });
      } catch {
        done({ mode: "bilingual" });
      }
    });
  };

  const cancelDocumentTranslation = () => {
    if (activeDocTranslateAbort) {
      safeCall(() => activeDocTranslateAbort.abort());
      activeDocTranslateAbort = null;
      return true;
    }
    return false;
  };

  const runDocumentTranslation = async ({ sourcePath, content, opts = {} }) => {
    const raw = String(content ?? "");
    if (!raw.trim()) {
      notify(L("doc.empty", "文档内容为空，无需翻译", "Document is empty"), "info");
      return null;
    }

    if (activeDocTranslateAbort) {
      notify(
        L("doc.busy", "已有整篇文档翻译正在进行，请稍候或先取消当前任务", "A document translation is already in progress"),
        "info"
      );
      return null;
    }

    let mode = opts.mode;
    let from = opts.from ?? rt?.settings?.sourceLanguage;
    let to = opts.to ?? rt?.settings?.targetLanguage ?? "zh-Hans";
    let service = opts.service ?? rt?.settings?.translateService;

    if (!mode && opts.interactive !== false) {
      const picked = await pickDocumentTranslateMode(sourcePath);
      if (!picked) return null;
      mode = picked.mode || "bilingual";
      if (picked.from) from = picked.from;
      if (picked.to) to = picked.to;
      if (picked.service) service = picked.service;
    }
    mode = mode || "bilingual";

    const ac = new AbortController();
    activeDocTranslateAbort = ac;

    const onExternalAbort = () => ac.abort();
    opts.signal?.addEventListener?.("abort", onExternalAbort, { once: true });

    let progressUi = null;
    if (typeof ui?.dialogs?.openDocTranslateProgress === "function" && opts.showProgressDialog !== false) {
      const modeLabel =
        mode === "bilingual"
          ? L("doc.modeBilingualShort", "双语对照", "Bilingual")
          : L("doc.modeTranslatedShort", "译文副本", "Translated");
      progressUi = safeCall(
        () =>
          ui.dialogs.openDocTranslateProgress({
            title: L(
              "doc.progressTitle",
              `正在翻译文档（${modeLabel}）`,
              `Translating Document (${modeLabel})`
            ),
            sourcePath,
            mode,
            to,
            service,
            total: 0,
            onCancel: () => ac.abort(),
          }),
        null
      );
    }

    if (!progressUi) {
      notify(
        L("doc.started", `正在翻译文档：${sourcePath}…`, `Translating document: ${sourcePath}…`),
        "info",
        2600
      );
    }

    let lastNoticePct = -1;

    try {
      const res = await rt.translateDocument({
        content: raw,
        from,
        to,
        service,
        mode,
        signal: ac.signal,
        onProgress: (p) => {
          if (p) {
            safeCall(() =>
              progressUi?.update?.({
                done: p.completed,
                completed: p.completed,
                total: p.total,
                percent: p.percent,
                failedBlocks: p.failedBlocks,
              })
            );
          }
          safeCall(() => opts.onProgress?.(p));
          if (!progressUi && p && p.total >= 6 && p.percent >= lastNoticePct + 34 && p.percent < 100) {
            lastNoticePct = p.percent;
            notify(
              L(
                "doc.progress",
                `文档翻译进度：${p.completed}/${p.total} (${p.percent}%)`,
                `Translating document: ${p.completed}/${p.total} (${p.percent}%)`
              ),
              "info",
              1800
            );
          }
        },
      });

      if (ac.signal.aborted) {
        throw Object.assign(new Error("Document translation cancelled"), { name: "AbortError" });
      }

      const outputPath = await createUniqueVaultFile(sourcePath, res.output, { mode, to });
      const summaryMsg =
        res.failedBlocks > 0
          ? L(
              "doc.donePartial",
              `已生成译文文件：${outputPath}（成功 ${res.translatedBlocks} 段，跳过/失败 ${res.failedBlocks} 段）`,
              `Created ${outputPath} (${res.translatedBlocks} translated, ${res.failedBlocks} failed)`
            )
          : L(
              "doc.done",
              `文档翻译完成，已生成：${outputPath}（共 ${res.translatedBlocks} 段）`,
              `Document translated: ${outputPath} (${res.translatedBlocks} blocks)`
            );
      safeCall(() => progressUi?.finish?.(summaryMsg));
      safeCall(() => progressUi?.close?.());
      notify(summaryMsg, res.failedBlocks > 0 ? "info" : "success", 5000);

      if (opts.openResult !== false) {
        safeCall(() => {
          if (typeof ctx?.workspace?.open === "function") {
            return ctx.workspace.open(outputPath);
          }
          if (typeof ctx?.openFile === "function") {
            return ctx.openFile(outputPath);
          }
          return undefined;
        });
      }

      return {
        outputPath,
        output: res.output,
        translatedBlocks: res.translatedBlocks,
        failedBlocks: res.failedBlocks,
      };
    } catch (err) {
      if (isAbortError(err, ac.signal)) {
        safeCall(() => progressUi?.close?.());
        notify(L("doc.cancelled", "已取消整篇文档翻译", "Document translation cancelled"), "info");
        return { cancelled: true };
      }
      safeCall(() => progressUi?.close?.());
      if (isPermissionDeniedError(err)) {
        notify(
          L("doc.permDenied", "网络访问被拒绝，整篇文档翻译已中止", "Network permission denied. Document translation stopped."),
          "error"
        );
      } else {
        notify(
          L(
            "doc.failed",
            `文档翻译失败：${err?.message || String(err)}`,
            `Document translation failed: ${err?.message || String(err)}`
          ),
          "error"
        );
      }
      return null;
    } finally {
      opts.signal?.removeEventListener?.("abort", onExternalAbort);
      if (activeDocTranslateAbort === ac) {
        activeDocTranslateAbort = null;
      }
    }
  };

  const translateCurrentDocument = async (opts = {}) => {
    if (isAttachmentView()) {
      notify(
        L(
          "msg.attachmentGuard",
          "当前为附件/PDF 预览，可在独立翻译视图中粘贴翻译",
          "Attachment/PDF preview cannot be translated directly. Paste text into the Standalone Translate view."
        ),
        "info"
      );
      return null;
    }
    const sourcePath = safeCall(() => ctx?.active?.path?.(), "") || "untitled.md";
    if (opts.useDialog && typeof ui?.dialogs?.openDocTranslateDialog === "function") {
      return ui.dialogs.openDocTranslateDialog({
        path: sourcePath,
        mode: opts.mode,
        to: opts.to,
        service: opts.service,
      });
    }
    const content = safeCall(() => ctx?.active?.text?.(), "") || "";
    return await runDocumentTranslation({ sourcePath, content, opts });
  };

  const translateVaultFile = async (filePath, opts = {}) => {
    const cleanPath = String(filePath || "").trim();
    if (!cleanPath) {
      notify(L("doc.noPath", "未指定需要翻译的文件路径", "No file path specified"), "error");
      return null;
    }
    if (opts.useDialog && typeof ui?.dialogs?.openDocTranslateDialog === "function") {
      return ui.dialogs.openDocTranslateDialog({
        path: cleanPath,
        mode: opts.mode,
        to: opts.to,
        service: opts.service,
      });
    }
    let content = "";
    try {
      if (typeof ctx?.vault?.read === "function") {
        content = await ctx.vault.read(cleanPath);
      } else if (cleanPath === safeCall(() => ctx?.active?.path?.(), "")) {
        content = safeCall(() => ctx?.active?.text?.(), "") || "";
      } else {
        throw new Error(L("err.noVaultRead", "宿主不支持读取库文件", "vault.read is not available"));
      }
    } catch (err) {
      notify(
        L(
          "doc.readFailed",
          `读取文档失败：${err?.message || String(err)}`,
          `Failed to read document: ${err?.message || String(err)}`
        ),
        "error"
      );
      return null;
    }
    return await runDocumentTranslation({ sourcePath: cleanPath, content, opts });
  };

  // ── 朗读、语言互换与 QuickPick 兜底 ──
  const speakCurrent = async () => {
    const task = rt?.currentTask;
    // 1. 优先播放词典音标音频
    const phonetics = task?.dict?.phonetics;
    if (Array.isArray(phonetics)) {
      const audioItem = phonetics.find((p) => p && typeof p.audio === "string" && p.audio.trim());
      if (audioItem?.audio) {
        try {
          await rt.playAudio(audioItem.audio);
          return true;
        } catch (err) {
          notify(
            L("err.audioPlay", `发音播放失败：${err?.message || String(err)}`, `Audio playback failed: ${err?.message || String(err)}`),
            "error"
          );
          return false;
        }
      }
    }

    // 2. 降级使用系统 speechSynthesis 朗读当前原文/选区/译文
    const sel = !task?.raw ? getSelectedTextAndRange() : null;
    const speakStr = String(task?.raw || sel?.text || task?.result || "").trim();
    const speakLang = task?.raw
      ? task.detectedFrom || (task.from !== "auto" ? task.from : "")
      : task?.result
        ? task.to
        : "";

    if (!speakStr) {
      notify(L("err.noSpeakContent", "当前没有可朗读的发音或文本", "No pronunciation or text available to speak"), "error");
      return false;
    }

    try {
      await rt.speakText(speakStr, speakLang);
      return true;
    } catch (err) {
      notify(
        L(
          "err.speakFailed",
          `当前没有可用发音且系统朗读失败：${err?.message || String(err)}`,
          `No pronunciation audio and speech synthesis failed: ${err?.message || String(err)}`
        ),
        "error"
      );
      return false;
    }
  };

  const swapLanguages = async () => {
    const curFrom = rt?.settings?.sourceLanguage || "auto";
    const curTo = rt?.settings?.targetLanguage || "zh-Hans";
    let nextFrom = curTo;
    let nextTo = curFrom;

    if (curFrom === "auto") {
      const detected = rt?.currentTask?.detectedFrom;
      if (detected && normalizeLangCode(detected) !== normalizeLangCode(curTo)) {
        nextFrom = curTo;
        nextTo = normalizeLangCode(detected);
      } else {
        const toIsZh = String(curTo).toLowerCase().startsWith("zh");
        nextFrom = curTo;
        nextTo = toIsZh ? "en" : "zh-Hans";
      }
    }

    await rt.saveSettings({ sourceLanguage: nextFrom, targetLanguage: nextTo });
    const uiLang = isZh() ? "zh" : "en";
    notify(
      L(
        "msg.langSwapped",
        `已切换语言方向：${getLangName(nextFrom, uiLang)} → ${getLangName(nextTo, uiLang)}`,
        `Languages swapped: ${getLangName(nextFrom, uiLang)} → ${getLangName(nextTo, uiLang)}`
      ),
      "info"
    );
  };

  const openServicePicker = () => {
    const dlgFn = ui?.dialogs?.openServiceQuickPick || ui?.dialogs?.openServicePicker;
    if (typeof dlgFn === "function") {
      return dlgFn();
    }
    if (typeof ctx?.ui?.quickPick !== "function") {
      notify(L("err.noQuickPick", "当前 Morz 版本不支持快速选择面板", "QuickPick is not supported in this host"), "info");
      return null;
    }
    const includeUnconfigured = !rt?.settings?.hideUnconfiguredServices;
    const list =
      typeof services?.getSelectableServices === "function"
        ? services.getSelectableServices("sentence", rt?.settings, { includeUnconfigured })
        : [];
    const currentId = rt?.settings?.translateService;
    return runHostQuickPick({
      placeholder: L("pick.service", "选择默认翻译服务…", "Select default translation service…"),
      items: list.map((svc) => ({
        value: svc.id,
        label:
          typeof services?.getServiceDisplayName === "function"
            ? services.getServiceDisplayName(svc, rt?.settings, i18n)
            : svc.nameZh || svc.nameEn || svc.id,
        detail: svc.id === currentId ? L("pick.current", "当前", "Current") : svc.id,
      })),
      onPick: (item) => {
        const svcId = item?.value?.id ?? item?.value ?? item?.id;
        if (!svcId) return;
        void rt.saveSettings({ translateService: svcId }).catch((err) => {
          notify(String(err?.message || err), "error");
        });
      },
    });
  };

  const openLanguagePicker = () => {
    const dlgFn = ui?.dialogs?.openTargetLangQuickPick || ui?.dialogs?.openLanguagePicker;
    if (typeof dlgFn === "function") {
      return dlgFn();
    }
    if (typeof ctx?.ui?.quickPick !== "function") {
      notify(L("err.noQuickPick", "当前 Morz 版本不支持快速选择面板", "QuickPick is not supported in this host"), "info");
      return null;
    }
    const currentTo = rt?.settings?.targetLanguage;
    return runHostQuickPick({
      placeholder: L("pick.targetLang", "选择目标语言…", "Select target language…"),
      items: LANGS.filter((lang) => lang && lang.code && lang.code !== "auto").map((lang) => ({
        value: lang.code,
        label: isZh() ? `${lang.name} (${lang.code})` : `${lang.enName} (${lang.code})`,
        detail: lang.code === currentTo ? L("pick.current", "当前", "Current") : lang.code,
      })),
      onPick: (item) => {
        const langCode = item?.value?.code ?? item?.value ?? item?.id;
        if (!langCode || langCode === "auto") return;
        void rt.saveSettings({ targetLanguage: langCode }).catch((err) => {
          notify(String(err?.message || err), "error");
        });
      },
    });
  };

  const openHistoryPicker = () => {
    const dlgFn = ui?.dialogs?.openHistoryQuickPick || ui?.dialogs?.openHistoryPicker;
    if (typeof dlgFn === "function") {
      return dlgFn();
    }
    if (typeof ctx?.ui?.quickPick !== "function") {
      notify(L("err.noQuickPick", "当前 Morz 版本不支持快速选择面板", "QuickPick is not supported in this host"), "info");
      return null;
    }
    const items = (rt?.history || []).slice(0, 100);
    if (!items.length) {
      notify(L("msg.noHistory", "暂无翻译历史记录", "No translation history yet"), "info");
      return null;
    }
    return runHostQuickPick({
      placeholder: L("pick.history", "搜索翻译历史…", "Search translation history…"),
      items: items.map((h) => ({
        value: h,
        label: String(h.raw || "").replace(/\s+/g, " ").slice(0, 80),
        detail: String(h.result || "").replace(/\s+/g, " ").slice(0, 90),
      })),
      onPick: (picked) => {
        const h = picked?.value ?? picked?.item;
        if (!h) return;
        void rt
          .startTask({
            text: h.raw,
            from: h.from,
            to: h.to,
            service: h.service,
            auto: false,
            origin: "history",
          })
          .catch(() => {});
        openPanel();
      },
    });
  };

  const openPanel = () => {
    if (typeof ui?.panel?.open === "function") {
      safeCall(() => ui.panel.open());
      return;
    }
    safeCall(() => ctx?.ui?.openPanel?.("translate"));
  };

  const openStandalone = () => {
    if (!isStandaloneAvailable()) {
      notify(
        L("err.noViewsPerm", "独立翻译窗口未启用（缺少 views 权限）", "Standalone view is unavailable (missing views permission)"),
        "error"
      );
      return;
    }
    if (typeof ui?.standalone?.open === "function") {
      safeCall(() => ui.standalone.open());
      return;
    }
    safeCall(() => ctx?.views?.open?.("standalone"));
  };

  const openSettings = () => {
    const fn = actions?.onOpenSettings || actions?.openSettings;
    if (typeof fn === "function") {
      return fn();
    }
    try {
      const pluginId = String(ctx?.manifest?.id || "morz-translate");
      if (typeof globalThis.window !== "undefined" && typeof globalThis.window.__sdkOpenSettings === "function") {
        return globalThis.window.__sdkOpenSettings(pluginId);
      }
    } catch {
      // 忽略
    }
    notify(
      L(
        "msg.openSettingsFallback",
        "请在 Morz「设置 → 插件 → 墨译 (InkTrans)」中配置服务与密钥",
        "Open Morz Settings → Plugins → InkTrans to configure services"
      ),
      "info"
    );
    return null;
  };

  const openSupport = () => {
    const fn = actions?.openSupport || actions?.onOpenSupport;
    if (typeof fn === "function") {
      return fn();
    }
    if (typeof ui?.dialogs?.openSupportDialog === "function") {
      return ui.dialogs.openSupportDialog();
    }
    return null;
  };

  const openHelp = () => {
    const fn = actions?.openHelp || actions?.onOpenHelp;
    if (typeof fn === "function") {
      return fn();
    }
    if (typeof ui?.dialogs?.openHelpDialog === "function") {
      return ui.dialogs.openHelpDialog();
    }
    return null;
  };

  const openQuickActions = () => {
    if (typeof ui?.dialogs?.openActionQuickPick === "function") {
      return ui.dialogs.openActionQuickPick();
    }
    if (typeof ctx?.ui?.quickPick !== "function") {
      notify(L("err.noQuickPick", "当前 Morz 版本不支持快速选择面板", "QuickPick is not supported in this host"), "info");
      return null;
    }
    return runHostQuickPick({
      placeholder: L("qp.actionsPh", "选择或搜索墨译快捷操作…", "Select or search an InkTrans action…"),
      items: [
        { value: "switchService", label: L("cmd.switchService", "快速切换翻译服务", "Switch translation service") },
        { value: "switchTargetLang", label: L("cmd.switchTargetLang", "快速切换目标语言", "Switch target language") },
        { value: "openSettings", label: L("qp.openSettings", "打开插件设置 ⚙️", "Open InkTrans settings ⚙️") },
        { value: "openPanel", label: L("cmd.openPanel", "打开墨译侧栏面板", "Open InkTrans side panel") },
        { value: "openSupport", label: L("qp.openSupport", "支持与赞助 ☕", "Support & Sponsor ☕") },
      ],
      onPick: (item) => {
        const act = item?.value;
        if (act === "switchService") openServicePicker();
        else if (act === "switchTargetLang") openLanguagePicker();
        else if (act === "openSettings") void openSettings();
        else if (act === "openPanel") openPanel();
        else if (act === "openSupport") openSupport();
      },
    });
  };

  // ── 状态栏（单一 rt.on("settings") + rt.on("concat") 驱动，零滞后）──
  const formatStatusText = () => {
    const cfg = rt?.settings || {};
    const svcId = cfg.translateService || "bing";
    const svcLabel =
      typeof services?.getServiceDisplayName === "function"
        ? services.getServiceDisplayName(svcId, cfg, i18n)
        : svcId;
    const langLabel = getLangName(cfg.targetLanguage || "zh-Hans", isZh() ? "zh" : "en");
    const concatTag = rt?.concatMode ? (isZh() ? " · 拼接" : " · Concat") : "";
    return `${svcLabel} · ${langLabel}${concatTag}`;
  };

  const formatStatusTitle = () =>
    L(
      "status.tooltip",
      "墨译 (InkTrans) · 左键打开侧栏 · 右键打开快捷菜单（切换服务 / 设置 / 支持）",
      "InkTrans · Left-click: open panel · Right-click: quick menu (service / settings / support)"
    );

  const refreshStatusBar = () => {
    if (disposed || !statusHandle) return;
    safeCall(() => statusHandle.refresh?.());
    if (statusHandle.element) {
      statusHandle.element.title = formatStatusTitle();
    }
  };

  // ── 可配置快捷键匹配 ──
  const handleConfiguredHotkeys = (e) => {
    if (disposed || e.defaultPrevented || e.isComposing) return;
    if (isInputControlNode(e.target)) return;

    const cfg = rt?.settings || {};
    const bindings = [
      { raw: cfg.hotkeyTranslate, run: () => void translateSelection({ auto: false, bySentence: false }) },
      { raw: cfg.hotkeyPanel, run: () => openPanel() },
      { raw: cfg.hotkeyStandalone, run: () => openStandalone() },
    ];

    for (const b of bindings) {
      if (!b.raw) continue;
      const parsed = parseShortcut(b.raw);
      if (!parsed || !matchShortcutEvent(e, parsed)) continue;

      // 优先检查宿主冲突：绝不覆盖宿主内置快捷键或其他插件已注册快捷键
      const hostOccupied = Boolean(safeCall(() => ctx?.ui?.matchesShortcut?.(e), false));
      if (hostOccupied) return;

      e.preventDefault();
      e.stopPropagation();
      b.run();
      return;
    }
  };

  // ── 安装全部编辑器与宿主集成 ──
  const install = () => {
    if (installed || disposed) return;
    installed = true;

    // 1. 初始同步阅读模式并监听模式切换
    syncReadingMode(isReadingMode());
    const unsubViewMode = safeCall(
      () =>
        ctx?.ui?.onViewModeChange?.((mode) => {
          if (disposed) return;
          const next = typeof mode?.reading === "boolean" ? mode.reading : isReadingMode();
          syncReadingMode(next);
        }),
      null
    );
    addDisposer(unsubViewMode);

    // 2. 监听主区域视图切换（切到 PDF/附件或其它非编辑器视图标签页时取消防抖并隐藏未 Pin 弹窗）
    lastKnownViewKey = (() => {
      const active = safeCall(() => ctx?.views?.active?.(), null);
      return active ? `${active.kind || ""}:${active.id || ""}` : "";
    })();
    const unsubViewsActive = safeCall(
      () =>
        ctx?.views?.onChange?.((info) => {
          if (disposed) return;
          const active =
            info && typeof info === "object" ? info : safeCall(() => ctx?.views?.active?.(), null);
          const nextKey = active ? `${active.kind || ""}:${active.id || ""}` : "";
          const changed = nextKey !== lastKnownViewKey;
          lastKnownViewKey = nextKey;
          if (isAttachmentView() || active?.kind === "attachment") {
            onSelectionCleared({ closePopup: true });
          } else if (changed && active?.kind && active.kind !== "editor") {
            onSelectionCleared({ closePopup: true });
          }
        }),
      null
    );
    addDisposer(unsubViewsActive);

    // 3. 切文档/标签页：仅当路径真实变化时取消防抖、清状态并关闭未 Pin 弹窗
    lastKnownDocPath = safeCall(() => ctx?.active?.path?.(), "") || "";
    const unsubPath = safeCall(
      () =>
        ctx?.active?.onPathChange?.((nextPath) => {
          if (disposed) return;
          const resolvedPath =
            typeof nextPath === "string"
              ? nextPath
              : safeCall(() => ctx?.active?.path?.(), "") || "";
          if (resolvedPath === lastKnownDocPath) return;
          lastKnownDocPath = resolvedPath;
          onSelectionCleared({ closePopup: true });
        }),
      null
    );
    addDisposer(unsubPath);

    // 4. 文档内容变更（打字 / 粘贴 / 撤销等）：说明用户切回写作状态，自动关闭未 Pin 弹窗
    // 注意：滚动页面看上下文绝不关闭弹窗（不订阅 ctx.active.onScroll 隐藏弹窗）！
    // Morz SDK 约定：声明 2 个显式形参 (text, change) 走逐事务即时回调（禁止默认参数）
    const unsubDocChange = safeCall(
      () =>
        ctx?.active?.onChange?.((_text, _change) => {
          if (disposed) return;
          if (isSelfEditingDoc || Date.now() < selfEditSuppressUntil) return;
          onSelectionCleared({ closePopup: true });
        }),
      null
    );
    addDisposer(unsubDocChange);

    // 5. 多分屏视图变更监听
    const unsubMultiViews = safeCall(
      () =>
        ctx?.editor?.onViewsChange?.((views) => {
          if (disposed) return;
          if (Array.isArray(views)) {
            visibleViewsCache = views;
            if (pendingView && !views.some((v) => (v?.view || v) === pendingView)) {
              cancelPendingDebounce();
              pendingView = null;
            }
          }
        }),
      null
    );
    addDisposer(unsubMultiViews);

    const unsubSingleView = safeCall(
      () =>
        ctx?.editor?.onViewChange?.(() => {
          if (disposed) return;
          cancelPendingDebounce();
          pendingView = null;
        }),
      null
    );
    addDisposer(unsubSingleView);

    // 6. 注册 CM6 ViewPlugin（全回调 try/catch，缺失 editor:direct 时静默降级）
    try {
      const ViewPlugin = ctx?.editor?.cm?.ViewPlugin;
      if (ViewPlugin && typeof ViewPlugin.fromClass === "function" && typeof ctx?.editor?.registerExtension === "function") {
        const pluginExt = ViewPlugin.fromClass(
          class MorzTranslateSelectionPlugin {
            constructor(view) {
              try {
                this.view = view;
              } catch {
                // 隔离 CM6 构造异常
              }
            }

            update(update) {
              try {
                if (disposed || !update || !update.selectionSet) return;
                const view = update.view || this.view;
                if (!isViewActiveForSelection(view)) return;

                const main = update.state?.selection?.main;
                if (!main || main.empty || main.from === main.to) {
                  // 选区因滚动或点击弹窗导致失焦变空时绝不盲目关闭已展示的弹窗；
                  // 仅在非弹窗交互、非滚动/失焦且存在明确鼠标/键盘取消选区动作时关闭未 Pin 弹窗
                  const now = Date.now();
                  const explicitMouseOrKey =
                    pointerDown ||
                    now - lastOutsidePointerTs < 350 ||
                    now - lastEditorKeyClearTs < 350 ||
                    hasExplicitClearTx(update);
                  const shouldClose =
                    !isInteractingWithPopup() &&
                    !update.viewportChanged &&
                    !update.focusChanged &&
                    view?.hasFocus !== false &&
                    explicitMouseOrKey;
                  onSelectionCleared({ closePopup: shouldClose });
                  return;
                }

                // Morz 点击图片时会程序化选中 ![alt](url) 并挂上 .morz-image-selected，绝不误触发划词弹窗
                if (
                  nonTextWidgetPointerDown ||
                  Date.now() - lastNonTextWidgetTs < 350 ||
                  view?.dom?.classList?.contains?.("morz-image-selected")
                ) {
                  pendingPointerSelection = false;
                  cancelPendingDebounce();
                  return;
                }

                pendingView = view;
                // 在选区发生的瞬间立即锁存 Ctrl/⌘ 修饰键状态
                latchConcatModifier(null);

                // 鼠标拖拽选区尚未松手：暂不弹窗，等 pointerup/mouseup 松手后再触发
                if (pointerDown) {
                  pendingPointerSelection = true;
                  return;
                }

                // 键盘选区（如 Shift+方向键）：220ms 稳定后触发
                scheduleAutoSelection(view);
              } catch {
                // 严禁任何异常泄漏进 CM6 事务循环
              }
            }

            destroy() {
              try {
                if (pendingView === this.view) {
                  pendingView = null;
                }
              } catch {
                // 隔离 CM6 销毁异常
              }
            }
          }
        );
        const unregExt = ctx.editor.registerExtension(pluginExt);
        addDisposer(unregExt);
        cmExtensionInstalled = true;
      }
    } catch {
      cmExtensionInstalled = false;
    }

    // 7. 全局指针与键盘事件（松手触发、Ctrl/⌘ 锁存防卡键、写作感知自动收起、阅读模式 DOM 兜底、可配快捷键）
    const win = typeof globalThis.window !== "undefined" ? globalThis.window : null;
    const doc = typeof globalThis.document !== "undefined" ? globalThis.document : null;

    const isEditorContentFocus = (target) => {
      const elNode = target && target.nodeType === 1 ? target : target?.parentElement || null;
      if (elNode && typeof elNode.closest === "function" && elNode.closest(".cm-content, .md-table-wrap")) {
        return true;
      }
      const activeEl = doc?.activeElement;
      if (activeEl && typeof activeEl.closest === "function" && activeEl.closest(".cm-content, .md-table-wrap")) {
        return true;
      }
      return false;
    };

    const handlePointerDown = (e) => {
      if (disposed) return;
      if (e.button !== undefined && e.button !== 0) return;
      if (isPluginUiNode(e.target)) {
        pluginUiPointerDown = true;
        nonTextWidgetPointerDown = false;
        lastPluginUiPointerTs = Date.now();
        return;
      }

      if (isNonTranslatableWidgetTarget(e.target)) {
        pluginUiPointerDown = false;
        nonTextWidgetPointerDown = true;
        lastNonTextWidgetTs = Date.now();
        pendingPointerSelection = false;
        cancelPendingDebounce();
        hideUnpinnedPopup();
        return;
      }

      pluginUiPointerDown = false;
      nonTextWidgetPointerDown = false;
      pointerDown = true;
      lastOutsidePointerTs = Date.now();
      pendingPointerSelection = false;
      cancelPendingDebounce();
      safeCall(() => ui?.popup?.hideTriggerIcon?.());
      if (typeof e.clientX === "number" && typeof e.clientY === "number") {
        lastPointerPos = { x: e.clientX, y: e.clientY };
      }
      ctrlHeld = Boolean(e.ctrlKey || e.metaKey);
      altHeld = Boolean(e.altKey);
      shiftHeld = Boolean(e.shiftKey);
      if (ctrlHeld) {
        latchConcatModifier(e);
      }
      if (modifierTapState) modifierTapState.dirty = true;
    };

    const handlePointerUp = (e, isMouseFallback = false) => {
      if (disposed) return;
      const now = Date.now();
      if (pluginUiPointerDown || isPluginUiNode(e.target)) {
        pluginUiPointerDown = false;
        lastPluginUiPointerTs = now;
        pendingPointerSelection = false;
        return;
      }
      if (nonTextWidgetPointerDown || isNonTranslatableWidgetTarget(e.target)) {
        nonTextWidgetPointerDown = false;
        pointerDown = false;
        lastNonTextWidgetTs = now;
        pendingPointerSelection = false;
        cancelPendingDebounce();
        return;
      }
      if (isMouseFallback && !pointerDown && now - lastReleaseTs < POINTER_RELEASE_DEDUP_MS) {
        return;
      }
      const hadPointerDown = pointerDown;
      pointerDown = false;
      lastReleaseTs = now;

      if (typeof e.clientX === "number" && typeof e.clientY === "number") {
        lastPointerPos = { x: e.clientX, y: e.clientY };
      }

      const cfg = rt?.settings || {};
      const inAttachment = isAttachmentView();
      if (inAttachment && cfg.enablePdfAdapter === false) {
        pendingPointerSelection = false;
        return;
      }

      // 始终以松手瞬间真实指针事件的修饰键状态校准，杜绝 Alt+Tab / 全局快捷键导致修饰键卡死
      ctrlHeld = Boolean(e.ctrlKey || e.metaKey);
      altHeld = Boolean(e.altKey);
      shiftHeld = Boolean(e.shiftKey);

      // 在鼠标松手瞬间锁存拼接修饰键与触发修饰键，避免 220ms 防抖内松手丢失状态
      const triggerModAtUp = matchesTriggerModifierEvent(e, cfg.triggerModifier || "alt");
      if (triggerModAtUp) {
        triggerModLatched = true;
      }
      const isCtrlTriggerConflict =
        cfg.selectionTriggerMode === "modifier" &&
        (cfg.triggerModifier || "alt") === "ctrl" &&
        !ui?.popup?.isVisible?.();
      const modifierAtUp = Boolean(
        !isCtrlTriggerConflict && cfg.concatKey && (ctrlHeld || e.ctrlKey || e.metaKey)
      );
      if (modifierAtUp) {
        concatLatched = true;
      }

      if (pendingPointerSelection && !inAttachment) {
        pendingPointerSelection = false;
        const targetView = pendingView || getFocusedViewEntry()?.view || null;
        const main = targetView?.state?.selection?.main;
        if (main && (main.empty || main.from === main.to)) {
          // CM6 选区为空时先检查是否实际在表格单元格 (.md-table-wrap) 等 DOM Widget 内划词
          const domFallback = getDomSelectionInfo();
          if (domFallback && domFallback.text) {
            scheduleAutoSelection(null, {
              fromDom: true,
              domRect: domFallback.rect,
              domSourceKind: domFallback.sourceKind,
              concatOverride: modifierAtUp,
              triggerModOverride: triggerModAtUp,
            });
            return;
          }
          onSelectionCleared({ closePopup: !isInteractingWithPopup() });
          return;
        }
        scheduleAutoSelection(targetView, {
          concatOverride: modifierAtUp,
          triggerModOverride: triggerModAtUp,
        });
        return;
      }

      // 统一 DOM window.getSelection() 选区检查：
      // 覆盖 Markdown 表格单元格 (.md-table-wrap)、PDF.js (.pdf-text-layer)、DOCX/HTML/表格预览、TXT、阅读模式与无 CM6 扩展场景！
      const domInfo = getDomSelectionInfo();
      if (domInfo && domInfo.text) {
        scheduleAutoSelection(null, {
          fromDom: true,
          domRect: domInfo.rect,
          domSourceKind: domInfo.sourceKind,
          concatOverride: modifierAtUp,
          triggerModOverride: triggerModAtUp,
        });
      } else if (hadPointerDown) {
        // 点击空白取消选区时立即隐藏未 Pin 弹窗与悬浮触发图标
        const sel = inAttachment ? { text: "" } : getSelectedTextAndRange();
        if (!sel.text) {
          onSelectionCleared({ closePopup: !isInteractingWithPopup() });
        }
      }
    };

    const handleKeyDown = (e) => {
      if (disposed) return;
      if (e.key === "Control" || e.key === "Meta" || e.ctrlKey || e.metaKey) {
        ctrlHeld = true;
      }
      if (e.key === "Alt" || e.key === "AltGraph" || e.altKey) {
        altHeld = true;
      }
      if (e.key === "Shift" || e.shiftKey) {
        shiftHeld = true;
      }

      const cfg = rt?.settings || {};
      const triggerMod = cfg.triggerModifier || "alt";
      // 修饰键触发模式：跟踪纯单敲修饰键（过滤 Ctrl+C / Alt+Tab / Shift+A 等一切组合键，零冲突！）
      if (cfg.selectionTriggerMode === "modifier") {
        if (matchesTriggerModifierKey(e.key, triggerMod) && !e.repeat) {
          const otherMods =
            (triggerMod !== "ctrl" && (e.ctrlKey || e.metaKey)) ||
            (triggerMod !== "alt" && e.altKey) ||
            (triggerMod !== "shift" && e.shiftKey);
          if (!otherMods && !pointerDown) {
            modifierTapState = { mod: triggerMod, ts: Date.now(), dirty: false };
          } else {
            modifierTapState = null;
          }
        } else if (modifierTapState) {
          // 期间按下任意其他键（例如 Ctrl+C / Ctrl+V / Shift+Arrow），立即作废单敲
          modifierTapState.dirty = true;
        }
      } else {
        modifierTapState = null;
      }

      handleConfiguredHotkeys(e);
      if (e.defaultPrevented) return;

      // 当焦点位于编辑器 .cm-content 或表格单元格 .md-table-wrap 内且按下非修饰键（无 Ctrl/Meta/Alt 组合）时感知切回写作或取消选区
      if (!isReadingMode() && !isPluginUiNode(e.target) && isEditorContentFocus(e.target)) {
        const key = String(e.key || "");
        const hasComboMod = Boolean(e.ctrlKey || e.metaKey || e.altKey);
        if (key === "Escape") return;
        if (hasComboMod || MODIFIER_ONLY_KEYS.has(key)) return;
        if (/^F([1-9]|1[0-2])$/.test(key)) return;
        if (SCROLL_NAV_KEYS.has(key)) return;

        if (CARET_CLEAR_KEYS.has(key)) {
          if (!e.shiftKey) {
            lastEditorKeyClearTs = Date.now();
          }
          return;
        }

        if (e.isComposing || key.length === 1 || DIRECT_EDIT_KEYS.has(key)) {
          lastEditorKeyClearTs = Date.now();
          onSelectionCleared({ closePopup: true });
        }
      }
    };

    const handleKeyUp = (e) => {
      if (disposed) return;
      if (e.key === "Control" || e.key === "Meta" || (!e.ctrlKey && !e.metaKey)) {
        ctrlHeld = false;
      }
      if (e.key === "Alt" || e.key === "AltGraph" || !e.altKey) {
        altHeld = false;
      }
      if (e.key === "Shift" || !e.shiftKey) {
        shiftHeld = false;
      }

      const cfg = rt?.settings || {};
      const triggerMod = cfg.triggerModifier || "alt";

      // 修饰键触发模式：常规划词后单独轻按一次修饰键（<=500ms 且未触发组合键）立即翻译当前选区
      if (
        cfg.selectionTriggerMode === "modifier" &&
        modifierTapState &&
        !modifierTapState.dirty &&
        modifierTapState.mod === triggerMod &&
        matchesTriggerModifierKey(e.key, triggerMod)
      ) {
        const tapElapsed = Date.now() - modifierTapState.ts;
        modifierTapState = null;
        if (tapElapsed <= 500 && !isPluginUiNode(e.target) && !isInputControlNode(e.target)) {
          const sel = isAttachmentView()
            ? cfg.enablePdfAdapter !== false
              ? getDomSelectionInfo()
              : null
            : getSelectedTextAndRange();
          if (sel && sel.text && sel.text.trim()) {
            // 消费裸 Alt 防止 Windows 菜单栏抢焦点
            if (triggerMod === "alt") {
              safeCall(() => e.preventDefault());
            }
            void translateSelection({
              text: sel.text,
              range: sel.range || null,
              rect: sel.rect,
              sourceKind: sel.sourceKind || "markdown",
              auto: false,
              forcePopup: cfg.enablePopup !== false,
              origin: "modifier-tap",
            }).catch(() => {});
            return;
          }
        }
      } else if (matchesTriggerModifierKey(e.key, triggerMod)) {
        modifierTapState = null;
      }

      // 表格单元格、阅读模式、PDF/附件或无 CM6 扩展时，Shift+方向键键盘选区兜底
      if (e.shiftKey && String(e.key || "").startsWith("Arrow")) {
        const domInfo = getDomSelectionInfo();
        if (domInfo && domInfo.text) {
          scheduleAutoSelection(null, {
            fromDom: true,
            domRect: domInfo.rect,
            domSourceKind: domInfo.sourceKind,
            triggerModOverride: matchesTriggerModifierEvent(e, triggerMod),
          });
        }
      }
    };

    const resetStuckModifiers = () => {
      ctrlHeld = false;
      altHeld = false;
      shiftHeld = false;
      triggerModLatched = false;
      modifierTapState = null;
      pointerDown = false;
      pluginUiPointerDown = false;
      pendingPointerSelection = false;
    };

    const handleVisibilityChange = () => {
      if (doc && doc.hidden) {
        resetStuckModifiers();
      }
    };

    if (doc) {
      addDomListener(doc, "pointerdown", handlePointerDown, true);
      addDomListener(doc, "mousedown", (e) => {
        if (!pointerDown && !pluginUiPointerDown) handlePointerDown(e);
      }, true);
      addDomListener(doc, "pointerup", (e) => handlePointerUp(e, false), true);
      addDomListener(doc, "mouseup", (e) => handlePointerUp(e, true), true);
      addDomListener(doc, "visibilitychange", handleVisibilityChange);
    }

    if (win) {
      addDomListener(win, "keydown", handleKeyDown);
      addDomListener(win, "keyup", handleKeyUp);
      addDomListener(win, "blur", resetStuckModifiers);
    }

    // 8. 注册完整命令面板命令（15 项；无 views 权限时不注册 open-standalone）
    const registerCommand = (id, zhName, enName, run) => {
      if (typeof ctx?.ui?.command !== "function") return;
      const unsub = safeCall(() =>
        ctx.ui.command({
          id,
          name: L(`cmd.${id}`, zhName, enName),
          run: () => {
            Promise.resolve()
              .then(() => run())
              .catch((err) => {
                notify(String(err?.message || err), "error");
              });
          },
        })
      );
      addDisposer(unsub);
    };

    registerCommand("translate-selection", "翻译选中内容", "Translate selection", () =>
      translateSelection({ auto: false, bySentence: false })
    );
    registerCommand("translate-sentences", "逐句翻译", "Translate sentence by sentence", () =>
      translateSelection({ auto: false, bySentence: true })
    );
    registerCommand("open-panel", "打开墨译侧栏", "Open InkTrans side panel", () => openPanel());
    if (isStandaloneAvailable()) {
      registerCommand("open-standalone", "打开墨译多引擎对比窗口", "Open InkTrans multi-engine view", () =>
        openStandalone()
      );
    }
    registerCommand("add-to-note", "加入笔记", "Add translation to note", () => insertTaskToNote(rt?.currentTask));
    registerCommand("speak", "朗读", "Speak pronunciation or text", () => speakCurrent());
    registerCommand("toggle-concat", "切换拼接模式", "Toggle concat mode", () => {
      const next = !rt.concatMode;
      rt.setConcatMode(next);
      notify(
        next
          ? L("msg.concatOn", "已开启拼接模式：后续划词将追加到当前原文", "Concat mode enabled")
          : L("msg.concatOff", "已关闭拼接模式", "Concat mode disabled"),
        "info"
      );
    });
    registerCommand("swap-languages", "交换语言", "Swap source and target languages", () => swapLanguages());
    registerCommand("pick-service", "切换翻译服务", "Switch translation service", () => openServicePicker());
    registerCommand("pick-target-language", "切换目标语言", "Switch target language", () => openLanguagePicker());
    registerCommand("search-history", "搜索翻译历史", "Search translation history", () => openHistoryPicker());
    registerCommand("quick-actions", "墨译快捷操作", "InkTrans: Quick actions", () => {
      openQuickActions();
    });
    registerCommand("translate-document", "翻译当前文档", "Translate current document", () =>
      translateCurrentDocument({ interactive: true, useDialog: true })
    );
    registerCommand("manage-keys", "批量管理密钥", "Manage API keys (JSON)", () => {
      if (typeof ui?.dialogs?.openKeyManager === "function") {
        ui.dialogs.openKeyManager();
      } else {
        notify(L("err.noKeyManager", "密钥管理器尚未就绪", "Key manager is not available"), "info");
      }
    });
    registerCommand("clear-cache", "清空缓存", "Clear translation cache", async () => {
      await rt.clearCache();
      notify(L("msg.cacheCleared", "已清空翻译缓存", "Translation cache cleared"), "success");
    });
    registerCommand("open-settings", "打开墨译设置", "Open InkTrans settings", () => openSettings());
    registerCommand("open-help", "使用帮助与快速上手", "InkTrans Help & Quick Start", () => openHelp());
    registerCommand("open-support", "支持与赞助 ☕", "Support & Sponsor ☕", () => openSupport());

    // 9. 注册编辑器右键菜单（editor-selection 3 项 + editor 2 项）
    const registerMenu = (spec) => {
      if (typeof ctx?.ui?.menu !== "function") return;
      const unsub = safeCall(() => ctx.ui.menu(spec), null);
      addDisposer(unsub);
    };

    registerMenu({
      label: L("menu.translateSelection", "翻译选中内容", "Translate selection"),
      when: "editor-selection",
      run: () => void translateSelection({ auto: false, bySentence: false }),
    });
    registerMenu({
      label: L("menu.translateSentences", "逐句翻译", "Translate sentence by sentence"),
      when: "editor-selection",
      run: () => void translateSelection({ auto: false, bySentence: true }),
    });
    registerMenu({
      label: L("menu.addToNote", "加入笔记", "Add translation to note"),
      when: "editor-selection",
      enabled: () => !isReadingMode(),
      run: () => {
        insertTaskToNote(rt?.currentTask);
      },
    });
    registerMenu({
      label: L("menu.openPanel", "打开墨译面板", "Open InkTrans panel"),
      when: "editor",
      run: () => openPanel(),
    });
    registerMenu({
      label: L("menu.translateDocument", "翻译当前文档", "Translate current document"),
      when: "editor",
      run: () => void translateCurrentDocument({ interactive: true, useDialog: true }),
    });

    // 10. 注册文件树右键菜单（针对 .md 文件提供双语对照与译文副本）
    if (typeof ctx?.ui?.fileTreeMenu === "function") {
      const regFileMenu = (spec) => {
        const unsub = safeCall(() => ctx.ui.fileTreeMenu(spec), null);
        addDisposer(unsub);
      };
      regFileMenu({
        label: L("menu.fileTranslateBilingual", "翻译此文档（双语对照）", "Translate document (Bilingual)"),
        when: "file",
        enabled: (target) => isMarkdownFilePath(extractFileTreePath(target)),
        run: (target) => {
          const p = extractFileTreePath(target);
          if (p) void translateVaultFile(p, { mode: "bilingual", interactive: false });
        },
      });
      regFileMenu({
        label: L("menu.fileTranslatePure", "翻译此文档（译文副本）", "Translate document (Translated copy)"),
        when: "file",
        enabled: (target) => isMarkdownFilePath(extractFileTreePath(target)),
        run: (target) => {
          const p = extractFileTreePath(target);
          if (p) void translateVaultFile(p, { mode: "translated", interactive: false });
        },
      });
    }

    // 11. 注册状态栏（单一 rt.on("settings") + rt.on("concat") 驱动，绝不重复注册 ctx.settings.onChange）
    if (typeof ctx?.ui?.statusBar === "function") {
      statusHandle = safeCall(
        () =>
          ctx.ui.statusBar({
            id: "translate-status",
            text: () => formatStatusText(),
            title: formatStatusTitle(),
            onClick: () => openPanel(),
          }),
        null
      );
      if (statusHandle) {
        if (typeof statusHandle === "function") {
          addDisposer(statusHandle);
        } else if (typeof statusHandle.dispose === "function") {
          addDisposer(() => statusHandle.dispose());
        }
        if (statusHandle.element) {
          statusHandle.element.classList?.add?.("mzt-status-item");
          addDomListener(statusHandle.element, "contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openQuickActions();
          });
        }
      }
    }

    // 单一运行时事件订阅驱动状态栏刷新，彻底根治启动不刷新与设置慢一拍
    addDisposer(rt?.on?.("settings", () => refreshStatusBar()));
    addDisposer(rt?.on?.("concat", () => refreshStatusBar()));

    // 初始化后立即刷新一次状态栏
    refreshStatusBar();
  };

  // ── 完整清理，确保多次启停零残留 ──
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    installed = false;

    cancelPendingDebounce();
    cancelDocumentTranslation();
    ctrlHeld = false;
    altHeld = false;
    shiftHeld = false;
    concatLatched = false;
    triggerModLatched = false;
    modifierTapState = null;
    pointerDown = false;
    pluginUiPointerDown = false;
    pendingPointerSelection = false;
    lastOutsidePointerTs = 0;
    lastPluginUiPointerTs = 0;
    lastEditorKeyClearTs = 0;
    isSelfEditingDoc = false;
    selfEditSuppressUntil = 0;
    lastKnownDocPath = "";
    lastKnownViewKey = "";
    pendingView = null;
    lastAutoSelectionKey = "";
    visibleViewsCache = [];

    for (let i = disposers.length - 1; i >= 0; i--) {
      safeCall(() => disposers[i]?.());
    }
    disposers.length = 0;
    statusHandle = null;
  };

  const onPopupHide = () => {
    lastAutoSelectionKey = "";
  };

  return {
    install,
    getSelectedTextAndRange,
    insertTaskToNote,
    translateSelection,
    translateCurrentDocument,
    translateVaultFile,
    isReadingMode,
    refreshStatusBar,
    swapLanguages,
    speakCurrent,
    openServicePicker,
    openLanguagePicker,
    openHistoryPicker,
    openSettings,
    openHelp,
    openSupport,
    openQuickActions,
    cancelDocumentTranslation,
    onPopupHide,
    dispose,
  };
}
