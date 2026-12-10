// QuickPick 快捷选择面板（Morz SDK v1.18 ctx.ui.quickPick + 轻量降级浮卡）
// 与 3 个轻量可拖动 document.body 浮卡工具（z-index: 80，严禁全屏阻断遮罩）：
// 1. 密钥批量管理卡片（JSON 查看/编辑/校验/导入导出/一键测试，同步写入 Morz keyring）
// 2. 自定义 GPT 1–3 重命名与快速配置卡片（≤20 字符显示名 + 协议/端点/模型 + 单槽测试）
// 3. 整篇文档翻译卡片（双语新文件 / 纯译文新文件 / 替换当前选区 + 块级实时进度条 + 取消）
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止 innerHTML、禁止动态代码执行。

import { LANGS, getLangName, normalizeLangCode } from "../core/languages.js";
import {
  exportSecretsJson,
  parseSecretsJson,
  SECRET_KEY_PREFIX,
  SECRET_SERVICE_IDS,
} from "../core/settings.js";
import {
  WECHAT_QR_DATA_URL,
  ALIPAY_QR_DATA_URL,
  KOFI_URL,
  REPO_URL,
  FEEDBACK_EMAIL,
} from "../assets/sponsor-qr.js";
import {
  el,
  svgIcon,
  populateServiceSelect,
  populateLangSelect,
  copyText,
} from "./dom.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const DIALOG_SVG_SHAPES = {
  coffee: [
    ["path", { d: "M10 2v2" }],
    ["path", { d: "M14 2v2" }],
    ["path", { d: "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" }],
    ["path", { d: "M6 2v2" }],
  ],
  heart: [
    ["path", { d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" }],
  ],
  external: [
    ["path", { d: "M15 3h6v6" }],
    ["path", { d: "M10 14 21 3" }],
    ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }],
  ],
  star: [
    ["polygon", { points: "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" }],
  ],
  mail: [
    ["rect", { width: "20", height: "16", x: "2", y: "4", rx: "2" }],
    ["path", { d: "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" }],
  ],
};

function makeDialogSvg(name, size = 14) {
  const shapes = DIALOG_SVG_SHAPES[name];
  if (!shapes) return svgIcon(name, size);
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
  svg.setAttribute("class", `mzt-icon mzt-icon-${name}`);
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}

const MAX_CUSTOM_GPT_NAME_LEN = 20;

const CUSTOM_GPT_SLOTS = [
  {
    id: "customgpt1",
    index: 1,
    endpointPlaceholder: "https://api.deepseek.com/v1",
    modelPlaceholder: "deepseek-chat",
  },
  {
    id: "customgpt2",
    index: 2,
    endpointPlaceholder: "https://openrouter.ai/api/v1",
    modelPlaceholder: "anthropic/claude-3.5-sonnet",
  },
  {
    id: "customgpt3",
    index: 3,
    endpointPlaceholder: "http://localhost:11434/api/chat",
    modelPlaceholder: "qwen2.5:7b",
  },
];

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

function getServiceLabel(services, svcOrId, settings, i18n) {
  if (!svcOrId) return "";
  try {
    if (typeof services?.getServiceDisplayName === "function") {
      const label = services.getServiceDisplayName(svcOrId, settings, i18n);
      if (label) return label;
    }
  } catch {
    // 忽略
  }
  return typeof svcOrId === "string" ? svcOrId : svcOrId.id || "";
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

function makeSnippet(text, maxLen = 54) {
  const compact = String(text || "").replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen)}…`;
}

function shortLangSuffix(langCode) {
  let norm = "zh-Hans";
  try {
    norm = normalizeLangCode(langCode || "zh-Hans") || "zh-Hans";
  } catch {
    norm = String(langCode || "zh-Hans");
  }
  if (norm === "zh-Hans" || norm === "zh-CN") return "zh";
  const safe = String(norm || "translated").replace(/[^a-zA-Z0-9_-]+/g, "-");
  return safe || "translated";
}

function buildOutputPath(srcPath, mode, to = "zh-Hans", index = 0) {
  const raw = String(srcPath || "untitled.md").trim() || "untitled.md";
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
 * 创建 QuickPick 与轻量浮卡工具控制器。
 */
export function createDialogsController({ ctx, rt, services, i18n, actions = {} } = {}) {
  const { isZh, L } = makeI18nHelper(i18n, ctx);

  let disposed = false;
  let supportQrTab = "wechat";
  let cachedSupporter = false;
  const openCardsByKind = new Map();
  const openCards = new Set();
  const activeQuickPicks = new Set();

  const isReadingNow = () => {
    try {
      const vm = ctx?.ui?.viewMode?.();
      if (vm && typeof vm.reading === "boolean") return vm.reading;
    } catch {
      // 忽略
    }
    return false;
  };

  // ── 轻量可拖动 body 浮卡基础容器（z-index: 80，无全屏阻断遮罩）──
  const createFloatingCard = ({
    kind,
    title,
    iconName = "languages",
    iconNode = null,
    cardClass = "",
    width,
    onBeforeClose,
  } = {}) => {
    if (disposed || typeof document === "undefined" || !document.body) {
      return null;
    }

    // 同类浮卡去重替换，防止重叠堆叠
    if (kind && openCardsByKind.has(kind)) {
      try {
        openCardsByKind.get(kind).close(true);
      } catch {
        // 忽略
      }
    }

    const layer = el("div", {
      class: "mzt-dialog-layer",
      dataset: { plugin: "morz-translate" },
    });
    const cardStyle = width ? { width: `min(${width}px, calc(100vw - 32px))` } : undefined;
    const card = el("div", {
      class: cardClass ? ["mzt-dialog-card", cardClass] : "mzt-dialog-card",
      role: "dialog",
      aria: { modal: "false", label: title || "" },
      style: cardStyle,
    });

    const closeBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: L("btn.close", "关闭", "Close"),
        aria: { label: L("btn.close", "关闭", "Close") },
      },
      svgIcon("close", 14)
    );

    const head = el(
      "div",
      {
        class: "mzt-dialog-head",
        style: { cursor: "grab" },
      },
      el(
        "div",
        { class: "mzt-row", style: { gap: "6px", minWidth: "0", flex: "1 1 0" } },
        iconNode || svgIcon(iconName, 15),
        el("span", { text: title || "" })
      ),
      closeBtn
    );

    const body = el("div", { class: "mzt-dialog-body" });
    const foot = el("div", { class: "mzt-dialog-foot" });

    card.append(head, body, foot);
    layer.appendChild(card);
    document.body.appendChild(layer);

    let closed = false;
    const extraCleanups = new Set();
    let activeDragEnd = null;

    // 标题栏拖动（无全屏遮罩，拖动完毕或销毁时严格清理全局监听）
    const onHeadMouseDown = (ev) => {
      if (ev.button !== 0) return;
      if (ev.target?.closest?.("button, input, select, textarea, a")) return;
      ev.preventDefault();

      if (activeDragEnd) activeDragEnd();

      const rect = card.getBoundingClientRect();
      const offsetX = ev.clientX - rect.left;
      const offsetY = ev.clientY - rect.top;

      // 切换为固定视口坐标自由拖动
      card.style.position = "fixed";
      card.style.margin = "0";
      card.style.left = `${rect.left}px`;
      card.style.top = `${rect.top}px`;
      head.style.cursor = "grabbing";

      const onMove = (e) => {
        const vw = globalThis.window?.innerWidth || 1024;
        const vh = globalThis.window?.innerHeight || 768;
        const curRect = card.getBoundingClientRect();
        const maxLeft = Math.max(8, vw - Math.min(curRect.width, vw - 16) - 8);
        const maxTop = Math.max(8, vh - 48);
        const nextLeft = Math.max(8, Math.min(maxLeft, e.clientX - offsetX));
        const nextTop = Math.max(8, Math.min(maxTop, e.clientY - offsetY));
        card.style.left = `${Math.round(nextLeft)}px`;
        card.style.top = `${Math.round(nextTop)}px`;
      };

      const onEnd = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onEnd);
        globalThis.window?.removeEventListener?.("blur", onEnd);
        head.style.cursor = "grab";
        if (activeDragEnd === onEnd) activeDragEnd = null;
      };

      activeDragEnd = onEnd;
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onEnd);
      globalThis.window?.addEventListener?.("blur", onEnd);
    };

    head.addEventListener("mousedown", onHeadMouseDown);

    const onKeyDown = (ev) => {
      if (ev.key !== "Escape" || ev.defaultPrevented) return;
      // 仅关闭最新打开的浮卡
      const all = [...openCards];
      if (all[all.length - 1] !== handle) return;
      ev.preventDefault();
      handle.close();
    };
    document.addEventListener("keydown", onKeyDown);

    const handle = {
      kind,
      layer,
      card,
      head,
      body,
      foot,
      onCleanup(fn) {
        if (typeof fn === "function") extraCleanups.add(fn);
      },
      close(force = false) {
        if (closed) return;
        if (!force && typeof onBeforeClose === "function") {
          const ok = onBeforeClose();
          if (ok === false) return;
        }
        closed = true;
        if (activeDragEnd) activeDragEnd();
        head.removeEventListener("mousedown", onHeadMouseDown);
        document.removeEventListener("keydown", onKeyDown);
        for (const fn of [...extraCleanups]) {
          try {
            fn();
          } catch {
            // 忽略
          }
        }
        extraCleanups.clear();
        openCards.delete(handle);
        if (kind && openCardsByKind.get(kind) === handle) {
          openCardsByKind.delete(kind);
        }
        try {
          layer.remove();
        } catch {
          // 忽略
        }
      },
    };

    closeBtn.addEventListener("click", () => handle.close());

    openCards.add(handle);
    if (kind) openCardsByKind.set(kind, handle);
    return handle;
  };

  // ── 通用 QuickPick（优先 Morz SDK v1.18 ctx.ui.quickPick，旧宿主静默降级为轻量浮卡）──
  const openFallbackQuickPick = ({ title, placeholder, emptyText, items, onPick, onCancel }) => {
    const dlg = createFloatingCard({
      kind: "quickpick",
      title: title || placeholder || L("qp.title", "快速选择", "Quick Pick"),
      iconName: "search",
      width: 460,
    });
    if (!dlg) return { close() {} };

    const searchInput = el("input", {
      type: "search",
      class: "mzt-input",
      placeholder: placeholder || L("qp.search", "输入关键字筛选…", "Type to filter…"),
      aria: { label: placeholder || L("qp.search", "输入关键字筛选…", "Type to filter…") },
    });

    const listEl = el("div", {
      class: "mzt-history-list",
      style: { maxHeight: "320px", gap: "4px" },
    });

    dlg.body.append(searchInput, listEl);
    dlg.foot.append(
      el("span", {
        class: "mzt-muted mzt-grow",
        text: L("qp.keysHint", "↑↓ 选择 · Enter 确认 · Esc 关闭", "↑↓ Move · Enter Select · Esc Close"),
      }),
      el("button", {
        type: "button",
        class: "mzt-btn",
        text: L("btn.cancel", "取消", "Cancel"),
        on: {
          click: () => {
            dlg.close(true);
            onCancel?.();
          },
        },
      })
    );

    let currentItems = [];
    let activeIdx = 0;
    let querySeq = 0;

    const highlightActive = () => {
      const nodes = listEl.querySelectorAll(".mzt-history-item");
      nodes.forEach((node, idx) => {
        node.classList.toggle("is-active", idx === activeIdx);
        node.style.borderColor = idx === activeIdx ? "var(--mzt-accent)" : "";
        node.style.background = idx === activeIdx ? "var(--mzt-active)" : "";
      });
    };

    const pickItem = (item) => {
      if (!item) return;
      const q = searchInput.value;
      dlg.close(true);
      try {
        void onPick?.(item, q);
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      }
    };

    const renderList = (list) => {
      currentItems = Array.isArray(list) ? list : [];
      activeIdx = 0;
      if (currentItems.length === 0) {
        listEl.replaceChildren(
          el("div", {
            class: "mzt-empty",
            text: emptyText || L("qp.empty", "没有匹配项", "No matching items"),
          })
        );
        return;
      }

      const frag = document.createDocumentFragment();
      currentItems.forEach((item, idx) => {
        const row = el(
          "div",
          {
            class: "mzt-history-item",
            on: {
              click: () => pickItem(item),
              mouseenter: () => {
                activeIdx = idx;
                highlightActive();
              },
            },
          },
          el(
            "div",
            { class: "mzt-history-item-head" },
            el("span", {
              class: "mzt-history-item-raw",
              style: { fontWeight: "500" },
              text: String(item.label || ""),
            }),
            item.hint
              ? el("span", { class: "mzt-badge", text: String(item.hint) })
              : null
          ),
          item.detail
            ? el("div", { class: "mzt-history-item-res", text: String(item.detail) })
            : null
        );
        frag.appendChild(row);
      });
      listEl.replaceChildren(frag);
      highlightActive();
    };

    const updateQuery = async () => {
      const seq = ++querySeq;
      const q = searchInput.value;
      if (typeof items === "function") {
        try {
          const res = await items(q);
          if (seq === querySeq) renderList(res);
        } catch {
          if (seq === querySeq) renderList([]);
        }
      } else {
        const ql = q.trim().toLowerCase();
        const arr = Array.isArray(items) ? items : [];
        if (!ql) {
          renderList(arr);
        } else {
          renderList(
            arr.filter((it) => {
              const hay = `${it.label || ""} ${it.detail || ""} ${it.hint || ""}`.toLowerCase();
              return hay.includes(ql);
            })
          );
        }
      }
    };

    searchInput.addEventListener("input", () => {
      void updateQuery();
    });

    searchInput.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        if (currentItems.length > 0) {
          activeIdx = (activeIdx + 1) % currentItems.length;
          highlightActive();
        }
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        if (currentItems.length > 0) {
          activeIdx = (activeIdx - 1 + currentItems.length) % currentItems.length;
          highlightActive();
        }
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        if (currentItems[activeIdx]) {
          pickItem(currentItems[activeIdx]);
        }
      }
    });

    void updateQuery();
    try {
      searchInput.focus();
    } catch {
      // 忽略
    }

    return {
      close: () => dlg.close(true),
    };
  };

  const openQuickPick = ({ title, placeholder, emptyText, items, onPick, onCancel }) => {
    if (disposed) return { close() {} };
    if (typeof ctx?.ui?.quickPick === "function") {
      try {
        const handle = ctx.ui.quickPick({
          placeholder: placeholder || title,
          emptyText,
          items,
          onPick: (item, query) => {
            if (handle) activeQuickPicks.delete(handle);
            return onPick?.(item, query);
          },
          onCancel: () => {
            if (handle) activeQuickPicks.delete(handle);
            onCancel?.();
          },
        });
        if (handle && typeof handle.close === "function") {
          activeQuickPicks.add(handle);
          return handle;
        }
        return { close() {} };
      } catch {
        // 旧宿主异常时静默降级为轻量 body 浮卡
      }
    }
    return openFallbackQuickPick({ title, placeholder, emptyText, items, onPick, onCancel });
  };

  // ════════════════════════ 1. QuickPick：切换主翻译服务 ════════════════════════
  const openServiceQuickPick = () => {
    const cfg = rt?.settings || {};
    const zh = isZh();
    const currentId = cfg.translateService || "bing";
    const allSentence = services?.SENTENCE_SERVICES || [];

    const visibleList = allSentence.filter((svc) => {
      if (svc.id === currentId) return true;
      if (typeof services?.isServiceDisabled === "function" && services.isServiceDisabled(svc, cfg)) {
        return false;
      }
      return true;
    });

    const items = visibleList.map((svc) => {
      const displayName = getServiceLabel(services, svc, cfg, i18n);
      const altName = zh ? svc.nameEn : svc.nameZh;
      const includeAlt =
        altName &&
        !displayName.toLowerCase().includes(altName.toLowerCase()) &&
        altName.toLowerCase() !== svc.id.toLowerCase();
      // 同时包含中/英文名与 ID，确保静态数组模糊搜索命中中文、英文、自定义名与服务 ID
      const label = includeAlt
        ? `${displayName} / ${altName} (${svc.id})`
        : `${displayName} (${svc.id})`;

      const configured =
        typeof services?.isServiceConfigured === "function"
          ? services.isServiceConfigured(svc, cfg)
          : true;

      let statusText;
      if (svc.group === 0 && !svc.needsSecret) {
        statusText = L("qp.svcFree", "免密钥 · 就绪", "Free · Ready");
      } else if (svc.group === 1 || svc.requireExternalConfig) {
        statusText = configured
          ? L("qp.svcExternalReady", "外置/自建 · 已配置", "Self-hosted · Configured")
          : L("qp.svcExternalNeeds", "外置/自建 · 需配置端点", "Self-hosted · Needs endpoint");
      } else {
        statusText = configured
          ? L("qp.svcKeyConfigured", "已配置密钥 ✓", "Configured ✓")
          : L("qp.svcKeyMissing", "未配置密钥", "Key required");
      }

      return {
        label,
        detail: statusText,
        hint: svc.id === currentId ? L("qp.current", "当前", "Active") : undefined,
        icon: "languages",
        value: { id: svc.id, configured, displayName },
      };
    });

    return openQuickPick({
      title: L("qp.switchServiceTitle", "切换翻译服务", "Switch Translation Service"),
      placeholder: L(
        "qp.switchServicePh",
        "搜索翻译服务（支持中文 / 英文 / ID）…",
        "Search translation service (name or ID)…"
      ),
      emptyText: L("qp.noServiceMatch", "未找到匹配的翻译服务", "No matching service"),
      items,
      onPick: async (item) => {
        const picked = item?.value;
        if (!picked?.id) return;
        try {
          await rt?.saveSettings?.({ translateService: picked.id });
          if (!picked.configured) {
            notify(
              ctx,
              L(
                "msg.switchedUnconfigured",
                `已切换为 ${picked.displayName}（尚未配置密钥，请在设置或密钥管理器中填写）`,
                `Switched to ${picked.displayName} (configure its API key in settings or Key Manager)`
              ),
              "info",
              4500
            );
          } else {
            notify(
              ctx,
              L("msg.switchedService", `翻译服务已切换为：${picked.displayName}`, `Service: ${picked.displayName}`),
              "success"
            );
          }
          await actions.onServiceChanged?.(picked.id);
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      },
    });
  };

  // ════════════════════════ 2. QuickPick：切换目标语言 ════════════════════════
  const openTargetLangQuickPick = () => {
    const cfg = rt?.settings || {};
    const zh = isZh();
    const currentCode = cfg.targetLanguage || "zh-Hans";

    const items = (Array.isArray(LANGS) ? LANGS : [])
      .filter((lang) => lang && lang.code && lang.code !== "auto")
      .map((lang) => {
        const primary = zh ? lang.name || lang.enName || lang.code : lang.enName || lang.name || lang.code;
        const secondary = zh ? lang.enName : lang.name;
        const label =
          secondary && secondary !== primary
            ? `${primary} · ${secondary} (${lang.code})`
            : `${primary} (${lang.code})`;
        return {
          label,
          detail: lang.code,
          hint: lang.code === currentCode ? L("qp.current", "当前", "Active") : undefined,
          icon: "languages",
          value: lang,
        };
      });

    return openQuickPick({
      title: L("qp.switchLangTitle", "切换目标语言", "Switch Target Language"),
      placeholder: L(
        "qp.switchLangPh",
        "搜索目标语言（中文 / 英文 / 语言码）…",
        "Search target language (name or code)…"
      ),
      emptyText: L("qp.noLangMatch", "未找到匹配的语言", "No matching language"),
      items,
      onPick: async (item) => {
        const lang = item?.value;
        if (!lang?.code) return;
        try {
          await rt?.saveSettings?.({ targetLanguage: lang.code });
          const display = getLangName(lang.code, zh ? "zh" : "en") || lang.code;
          notify(
            ctx,
            L("msg.switchedLang", `目标语言已切换为：${display}`, `Target language: ${display}`),
            "success"
          );
          await actions.onTargetLangChanged?.(lang.code);
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      },
    });
  };

  // ════════════════════════ 3. QuickPick：搜索并载入翻译历史 ════════════════════════
  const openHistoryQuickPick = () => {
    const zh = isZh();
    const cfg = rt?.settings || {};

    const toItems = (query) => {
      const matches =
        typeof rt?.searchHistory === "function"
          ? rt.searchHistory(query)
          : Array.isArray(rt?.history)
            ? rt.history
            : [];
      return matches.slice(0, 120).map((entry) => {
        const svcName = getServiceLabel(services, entry.service, cfg, i18n);
        const rel = formatRelativeTime(entry.timestamp, zh);
        return {
          label: makeSnippet(entry.raw, 64),
          detail: `${makeSnippet(entry.result, 70)} · ${svcName}`,
          hint: rel || entry.to || undefined,
          icon: "history",
          value: entry,
        };
      });
    };

    return openQuickPick({
      title: L("qp.historyTitle", "翻译历史记录", "Translation History"),
      placeholder: L(
        "qp.historyPh",
        "搜索历史原文、译文或服务名…",
        "Search history by source, result, or service…"
      ),
      emptyText: L("panel.historyEmpty", "暂无匹配的翻译历史", "No matching translation history"),
      items: toItems,
      onPick: async (item) => {
        const entry = item?.value;
        if (!entry) return;
        try {
          if (typeof actions.loadHistoryItem === "function") {
            await actions.loadHistoryItem(entry);
            return;
          }
          // 默认回退：载入任务并打开侧栏面板（命中 LRU 缓存毫秒级呈现）
          await rt?.startTask?.({
            text: entry.raw,
            from: entry.from || "auto",
            to: entry.to || rt?.settings?.targetLanguage,
            service: entry.service || rt?.settings?.translateService,
            auto: false,
            runNow: true,
            noCache: false,
            origin: "history",
          });
          if (typeof actions.openPanel === "function") {
            actions.openPanel();
          } else {
            ctx?.ui?.openPanel?.("translate");
          }
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      },
    });
  };

  // ════════════════════════ 4. QuickPick：翻译快捷动作菜单 ════════════════════════
  const openActionQuickPick = () => {
    const cfg = rt?.settings || {};
    const curSvcName = getServiceLabel(services, cfg.translateService, cfg, i18n);
    const curToName = getLangName(cfg.targetLanguage, isZh() ? "zh" : "en") || cfg.targetLanguage;
    const concatLabel = rt?.concatMode
      ? L("qp.actConcatOff", "关闭拼接模式", "Disable concat mode")
      : L("qp.actConcatOn", "开启拼接模式", "Enable concat mode");

    const items = [
      {
        label: L("cmd.switchService", "快速切换翻译服务", "Switch translation service"),
        detail: `${L("qp.currentPrefix", "当前", "Current")}: ${curSvcName}`,
        icon: "languages",
        value: "switchService",
      },
      {
        label: L("cmd.switchTargetLang", "快速切换目标语言", "Switch target language"),
        detail: `${L("qp.currentPrefix", "当前", "Current")}: ${curToName}`,
        icon: "languages",
        value: "switchTargetLang",
      },
      {
        label: L("qp.openSettings", "打开插件设置 ⚙️", "Open InkTrans settings ⚙️"),
        detail: L("qp.actSettingsDesc", "一键打开墨译完整设置与服务密钥配置", "Open full InkTrans settings & service API key config"),
        icon: "settings",
        value: "openSettings",
      },
      {
        label: L("cmd.translateSelection", "翻译当前选中文本", "Translate selection"),
        detail: `${curSvcName} → ${curToName}`,
        icon: "languages",
        value: "translateSelection",
      },
      {
        label: L("cmd.translateBySentence", "逐句对照翻译选中文本", "Translate selection sentence by sentence"),
        detail: L("qp.actSentenceDesc", "按句拆分并逐句对照渲染", "Split into sentence pairs"),
        icon: "languages",
        value: "translateBySentence",
      },
      {
        label: L("cmd.openPanel", "打开墨译侧栏面板", "Open InkTrans side panel"),
        detail: L("qp.actPanelDesc", "展示/编辑双模与历史抽屉", "Rich view / edit & history drawer"),
        icon: "panel-right",
        value: "openPanel",
      },
      {
        label: L("cmd.openStandalone", "打开多引擎并排对比视图", "Open multi-engine comparison view"),
        detail: `${(cfg.extraServices || []).length || 1} ${L("qp.engines", "个引擎", "engine(s)")}`,
        icon: "columns",
        value: "openStandalone",
      },
      {
        label: L("cmd.searchHistory", "搜索翻译历史记录", "Search translation history"),
        detail: `${rt?.history?.length || 0} ${L("qp.records", "条记录", "entries")}`,
        icon: "history",
        value: "searchHistory",
      },
      {
        label: L("cmd.swapLanguages", "互换源语言与目标语言", "Swap source & target languages"),
        detail: `${cfg.sourceLanguage || "auto"} ⇄ ${cfg.targetLanguage || "zh-Hans"}`,
        icon: "arrow-left-right",
        value: "swapLanguages",
      },
      {
        label: concatLabel,
        detail: L("qp.actConcatDesc", "跨段多次划词自动拼接合并翻译", "Merge multiple selections into one task"),
        icon: "plus",
        value: "toggleConcat",
      },
      {
        label: L("cmd.docTranslate", "整篇文档翻译（双语对照 / 纯译文）", "Translate entire document"),
        detail: L("qp.actDocDesc", "保留 Frontmatter 与代码块，实时块级进度", "Preserves frontmatter & code blocks"),
        icon: "file-text",
        value: "docTranslate",
      },
      {
        label: L("cmd.speak", "朗读当前选区 / 译文", "Speak selection / translation"),
        detail: L("qp.actSpeakDesc", "优先播放词典发音，否则调用系统 TTS", "Plays dictionary audio or system TTS"),
        icon: "volume-2",
        value: "speak",
      },
      {
        label: L("cmd.manageKeys", "密钥 JSON 批量管理", "Bulk Key JSON Manager"),
        detail: L("qp.actKeysDesc", "批量查看/导入/导出/测试全部服务 API Key", "Import, export, validate & test keys"),
        icon: "key",
        value: "manageKeys",
      },
      {
        label: L("cmd.renameCustomGpt", "自定义 GPT 1–3 重命名与快速配置", "Rename & configure Custom GPT 1–3"),
        detail: L("qp.actCustomGptDesc", "自定义显示名称、协议格式、端点与模型", "Display names, protocols, endpoints & models"),
        icon: "settings",
        value: "renameCustomGpt",
      },
      {
        label: L("cmd.clearCacheAndHistory", "清空全部翻译缓存与历史", "Clear translation cache & history"),
        detail: L("qp.actClearDesc", "释放本地持久化缓存与历史记录", "Reset persistent cache & history"),
        icon: "trash",
        value: "clearCacheAndHistory",
      },
      {
        label: L("qp.openSupport", "支持与赞助 ☕", "Support & Sponsor ☕"),
        detail: L("qp.actSupportDesc", "开源免费，请作者喝杯咖啡或前往 GitHub 反馈", "Free & open-source · Buy a coffee or visit GitHub"),
        icon: "coffee",
        value: "openSupport",
      },
    ];

    return openQuickPick({
      title: L("qp.actionsTitle", "墨译快捷菜单", "InkTrans Quick Actions"),
      placeholder: L("qp.actionsPh", "选择或搜索墨译快捷操作…", "Select or search an InkTrans action…"),
      items,
      onPick: async (item) => {
        const act = item?.value;
        try {
          switch (act) {
            case "openSettings":
              await (actions.onOpenSettings || actions.openSettings)?.();
              break;
            case "openSupport":
              if (typeof actions.openSupport === "function") actions.openSupport();
              else if (typeof actions.onOpenSupport === "function") actions.onOpenSupport();
              else openSupportDialog();
              break;
            case "translateSelection":
              await actions.translateSelection?.();
              break;
            case "translateBySentence":
              await actions.translateBySentence?.();
              break;
            case "openPanel":
              if (typeof actions.openPanel === "function") actions.openPanel();
              else ctx?.ui?.openPanel?.("translate");
              break;
            case "openStandalone":
              if (typeof actions.openStandalone === "function") actions.openStandalone();
              else ctx?.views?.open?.("standalone");
              break;
            case "switchService":
              openServiceQuickPick();
              break;
            case "switchTargetLang":
              openTargetLangQuickPick();
              break;
            case "searchHistory":
              openHistoryQuickPick();
              break;
            case "swapLanguages":
              if (typeof actions.swapLanguages === "function") {
                await actions.swapLanguages();
              } else {
                const s = rt?.settings?.sourceLanguage || "auto";
                const d = rt?.settings?.targetLanguage || "zh-Hans";
                if (s === "auto") {
                  notify(ctx, L("err.swapAuto", "源语言为自动检测时无法互换", "Cannot swap when source is auto-detect"), "error");
                } else {
                  await rt?.saveSettings?.({ sourceLanguage: d, targetLanguage: s });
                }
              }
              break;
            case "toggleConcat":
              rt?.setConcatMode?.(!rt?.concatMode);
              notify(
                ctx,
                rt?.concatMode
                  ? L("msg.concatOn", "拼接模式已开启", "Concat mode enabled")
                  : L("msg.concatOff", "拼接模式已关闭", "Concat mode disabled"),
                "info"
              );
              break;
            case "docTranslate":
              openDocTranslateDialog();
              break;
            case "speak":
              await actions.speak?.();
              break;
            case "manageKeys":
              openKeyManager();
              break;
            case "renameCustomGpt":
              openCustomGptRenamer();
              break;
            case "clearCacheAndHistory":
              await rt?.clearCache?.();
              await rt?.clearHistory?.();
              notify(ctx, L("msg.cleared", "已清空翻译缓存与历史记录", "Cache and history cleared"), "success");
              break;
            default:
              break;
          }
        } catch (err) {
          notify(ctx, err?.message || String(err), "error");
        }
      },
    });
  };

  // ════════════════════════ 5. 浮卡一：密钥批量管理卡片（对标 Zotero Manage Keys）════════════════════════
  const openKeyManager = () => {
    const dlg = createFloatingCard({
      kind: "key-manager",
      title: L("dlg.keyMgrTitle", "密钥批量管理 (Manage Keys)", "Bulk Key Manager"),
      iconName: "key",
      width: 560,
    });
    if (!dlg) return null;

    const initialSettings = rt?.settings || {};
    const initialJson = exportSecretsJson(initialSettings);
    let initialParsed = {};
    try {
      initialParsed = JSON.parse(initialJson);
    } catch {
      initialParsed = {};
    }

    const hintBanner = el("div", {
      class: "mzt-muted",
      style: { fontSize: "12px", lineHeight: "1.5" },
      text: L(
        "dlg.keyMgrHint",
        "每个键对应服务 ID（例如 chatgpt、deeplfree、baidu、tencent、customgpt1）。保存后将逐条写入 Morz 系统钥匙串（不同步至云端）；将键值设为空串或删除该键可清除对应密钥。",
        "Map service IDs (e.g. chatgpt, deeplfree, baidu, tencent, customgpt1) to their secrets. Keys are saved individually into Morz OS keyring (never synced). Empty string or removing an entry clears it."
      ),
    });

    const jsonInput = el("textarea", {
      class: "mzt-textarea mzt-code-textarea",
      value: initialJson,
      spellcheck: "false",
      placeholder: '{\n  "chatgpt": "sk-...",\n  "deeplfree": "xxxx:fx",\n  "baidu": "appid#key"\n}',
      aria: { label: L("dlg.keyMgrTextarea", "服务密钥 JSON", "Service secrets JSON") },
    });
    jsonInput.value = initialJson;

    // 可视化单服务快捷填写行（同步读写下方 JSON，免手写 JSON）
    const quickSvcSelect = el("select", {
      class: "mzt-select",
      style: { maxWidth: "210px" },
      aria: { label: L("dlg.keyMgrQuickSvc", "选择要填写密钥的服务", "Select service to edit key") },
    });
    const quickSecretInput = el("input", {
      type: "password",
      class: "mzt-input mzt-grow",
      autocomplete: "new-password",
      spellcheck: "false",
      placeholder: L("dlg.keyMgrQuickPlaceholder", "输入该服务密钥…", "Enter secret for selected service…"),
      aria: { label: L("dlg.keyMgrQuickInput", "服务密钥", "Service secret") },
    });
    const quickApplyBtn = el("button", {
      type: "button",
      class: "mzt-btn mzt-ghost",
      text: L("dlg.keyMgrQuickApply", "写入列表", "Apply"),
    });

    const readJsonObjectSafe = () => {
      try {
        const obj = JSON.parse(jsonInput.value.trim() || "{}");
        return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
      } catch {
        return {};
      }
    };

    const syncQuickInputFromSelect = () => {
      const id = quickSvcSelect.value;
      const obj = readJsonObjectSafe();
      quickSecretInput.value = typeof obj[id] === "string" ? obj[id] : "";
      const svcDef = typeof services?.getService === "function" ? services.getService(id) : null;
      quickSecretInput.placeholder =
        svcDef?.secretPlaceholder ||
        L("dlg.keyMgrQuickPlaceholder", "输入该服务密钥…", "Enter secret for selected service…");
    };

    {
      const cfg = rt?.settings || {};
      const frag = document.createDocumentFragment();
      for (const id of SECRET_SERVICE_IDS) {
        const svcDef = typeof services?.getService === "function" ? services.getService(id) : null;
        if (!svcDef) continue;
        const hasVal = Boolean(initialParsed[id]);
        frag.appendChild(
          el("option", {
            value: id,
            text: `${hasVal ? "✓ " : ""}${getServiceLabel(services, id, cfg, i18n)} (${id})`,
          })
        );
      }
      quickSvcSelect.replaceChildren(frag);
      const preferred =
        SECRET_SERVICE_IDS.includes(cfg.translateService) ? cfg.translateService : SECRET_SERVICE_IDS[0];
      if (preferred) quickSvcSelect.value = preferred;
      syncQuickInputFromSelect();
    }

    const applyQuickKeyToJson = () => {
      const id = quickSvcSelect.value;
      if (!id) return;
      const obj = readJsonObjectSafe();
      const val = quickSecretInput.value.trim();
      if (val) {
        obj[id] = val;
      } else {
        delete obj[id];
      }
      jsonInput.value = JSON.stringify(obj, null, 2);
      testSvcSelect.value = id;
      validateAndParse({ format: false });
    };

    quickSvcSelect.addEventListener("change", () => {
      syncQuickInputFromSelect();
      if ([...testSvcSelect.options].some((o) => o.value === quickSvcSelect.value)) {
        testSvcSelect.value = quickSvcSelect.value;
      }
    });
    quickApplyBtn.addEventListener("click", applyQuickKeyToJson);
    quickSecretInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyQuickKeyToJson();
      }
    });

    const quickEditRow = el(
      "div",
      { class: "mzt-row" },
      quickSvcSelect,
      quickSecretInput,
      quickApplyBtn
    );

    // 校验状态条
    const statusBox = el("div", { hidden: true });

    const setStatus = (msg, kind = "info") => {
      if (!msg) {
        statusBox.hidden = true;
        statusBox.textContent = "";
        return;
      }
      statusBox.hidden = false;
      statusBox.className =
        kind === "error"
          ? "mzt-error-box"
          : kind === "warn"
            ? "mzt-warn-banner"
            : "mzt-badge mzt-badge-cache";
      statusBox.textContent = msg;
    };

    // 一键测试行
    const testSvcSelect = el("select", {
      class: "mzt-select mzt-grow",
      aria: { label: L("dlg.keyMgrTestSvc", "选择要测试的服务", "Service to test") },
    });

    const rebuildTestServiceOptions = (extraIds = []) => {
      const cfg = rt?.settings || {};
      const seen = new Set();
      const ordered = [];
      for (const id of [...extraIds, cfg.translateService, ...SECRET_SERVICE_IDS]) {
        if (!id || seen.has(id)) continue;
        if (typeof services?.getService === "function" && !services.getService(id)) continue;
        seen.add(id);
        ordered.push(id);
      }
      const prev = testSvcSelect.value;
      const frag = document.createDocumentFragment();
      for (const id of ordered) {
        frag.appendChild(
          el("option", {
            value: id,
            text: `${getServiceLabel(services, id, cfg, i18n)} (${id})`,
          })
        );
      }
      testSvcSelect.replaceChildren(frag);
      if (prev && seen.has(prev)) {
        testSvcSelect.value = prev;
      } else if (extraIds.length > 0 && seen.has(extraIds[0])) {
        testSvcSelect.value = extraIds[0];
      }
    };
    rebuildTestServiceOptions(Object.keys(initialParsed));

    const testBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
      },
      svgIcon("sparkle", 13),
      el("span", { text: L("btn.testKey", "一键测试", "Test key") })
    );

    const testRow = el(
      "div",
      { class: "mzt-row" },
      el("span", { class: "mzt-muted", text: L("dlg.keyMgrTestLabel", "快速测试：", "Test:") }),
      testSvcSelect,
      testBtn
    );

    const validateAndParse = ({ format = false } = {}) => {
      const text = jsonInput.value.trim() || "{}";
      let patch;
      try {
        patch = parseSecretsJson(text);
      } catch (err) {
        setStatus(err?.message || String(err), "error");
        return null;
      }

      const warnings = [];
      const nonEmptyIds = [];
      const normalizedExport = {};

      for (const [secretKey, secretVal] of Object.entries(patch)) {
        const svcId = secretKey.slice(SECRET_KEY_PREFIX.length);
        if (secretVal) {
          nonEmptyIds.push(svcId);
          normalizedExport[svcId] = secretVal;
          if (typeof services?.validateServiceSecret === "function") {
            const check = services.validateServiceSecret(svcId, secretVal, {
              ...(rt?.settings || {}),
              ...patch,
            });
            if (check && check.valid === false) {
              warnings.push(`[${svcId}] ${check.reason || L("err.invalidSecret", "密钥格式可能无效", "Invalid format")}`);
            }
          }
        }
      }

      rebuildTestServiceOptions(nonEmptyIds);

      if (format) {
        jsonInput.value = JSON.stringify(normalizedExport, null, 2);
      }

      if (warnings.length > 0) {
        setStatus(
          `${L("dlg.keyMgrValidWithWarn", "JSON 合法，但以下密钥格式存在提示：", "Valid JSON, warnings:")}\n${warnings.join("\n")}`,
          "warn"
        );
      } else {
        setStatus(
          L(
            "dlg.keyMgrValidOk",
            `校验通过：共 ${nonEmptyIds.length} 个有效服务密钥`,
            `Valid JSON: ${nonEmptyIds.length} configured key(s)`
          ),
          "info"
        );
      }
      return patch;
    };

    const validateBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        on: { click: () => validateAndParse({ format: true }) },
      },
      svgIcon("check", 13),
      el("span", { text: L("btn.validateFormat", "校验 / 格式化", "Validate & Format") })
    );

    const copyJsonBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        on: {
          click: () => {
            void copyText(ctx, jsonInput.value || "{}", i18n);
          },
        },
      },
      svgIcon("copy", 13),
      el("span", { text: L("btn.exportCopy", "复制导出", "Copy JSON") })
    );

    const cancelBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.cancel", "取消", "Cancel"),
      on: { click: () => dlg.close() },
    });

    const saveBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-primary",
      },
      svgIcon("key", 13),
      el("span", { text: L("btn.saveKeys", "保存全部密钥", "Save Keys") })
    );

    testBtn.addEventListener("click", async () => {
      const patch = validateAndParse({ format: false });
      if (!patch) return;
      const targetId = testSvcSelect.value;
      if (!targetId) return;
      testBtn.disabled = true;
      setStatus(
        L("btn.testingService", "正在测试 {service}…", "Testing {service}…", { service: targetId }),
        "info"
      );
      try {
        const res = await rt?.testService?.(targetId, patch);
        if (res?.ok) {
          setStatus(
            L(
              "msg.testOk",
              `[${targetId}] 测试成功 (${res.elapsedMs}ms)：${res.sample || "OK"}`,
              `[${targetId}] OK (${res.elapsedMs}ms): ${res.sample || "OK"}`
            ),
            "info"
          );
        } else {
          setStatus(
            L(
              "msg.testFail",
              `[${targetId}] 测试失败 (${res?.elapsedMs ?? 0}ms)：${res?.error || "未知错误"}`,
              `[${targetId}] Failed (${res?.elapsedMs ?? 0}ms): ${res?.error || "Unknown error"}`
            ),
            "error"
          );
        }
      } catch (err) {
        setStatus(err?.message || String(err), "error");
      } finally {
        testBtn.disabled = false;
      }
    });

    saveBtn.addEventListener("click", async () => {
      const patch = validateAndParse({ format: false });
      if (!patch) return;

      // 若用户从 JSON 中删掉了原先已存的某条密钥，显式置空以同步从钥匙串移除
      const finalPatch = { ...patch };
      for (const oldSvcId of Object.keys(initialParsed)) {
        const sk = `${SECRET_KEY_PREFIX}${oldSvcId}`;
        if (!(sk in finalPatch)) {
          finalPatch[sk] = "";
        }
      }

      saveBtn.disabled = true;
      try {
        await rt?.saveSettings?.(finalPatch);
        const savedCount = Object.values(finalPatch).filter((v) => String(v || "").trim()).length;
        notify(
          ctx,
          L(
            "msg.keysSaved",
            `已同步保存 ${savedCount} 项服务密钥至 Morz 钥匙串`,
            `Saved ${savedCount} service key(s) to Morz keyring`
          ),
          "success"
        );
        dlg.close(true);
      } catch (err) {
        setStatus(err?.message || String(err), "error");
      } finally {
        saveBtn.disabled = false;
      }
    });

    dlg.body.append(hintBanner, quickEditRow, jsonInput, testRow, statusBox);
    dlg.foot.append(validateBtn, copyJsonBtn, el("span", { class: "mzt-spacer" }), cancelBtn, saveBtn);

    try {
      jsonInput.focus();
    } catch {
      // 忽略
    }
    return dlg;
  };

  // ════════════════════════ 6. 浮卡二：自定义 GPT 1–3 重命名与快速配置卡片 ════════════════════════
  const openCustomGptRenamer = () => {
    const dlg = createFloatingCard({
      kind: "custom-gpt-renamer",
      title: L("dlg.renameTitle", "自定义 GPT 1–3 重命名与快速配置", "Rename & Configure Custom GPT 1–3"),
      iconName: "settings",
      width: 560,
    });
    if (!dlg) return null;

    const cfg = rt?.settings || {};
    const formList = el("div", { class: "mzt-form-list" });
    const slotControls = [];

    for (const slot of CUSTOM_GPT_SLOTS) {
      const nameVal = String(cfg[`${slot.id}Name`] || "").slice(0, MAX_CUSTOM_GPT_NAME_LEN);
      const formatVal = cfg[`${slot.id}ApiFormat`] === "anthropic" ? "anthropic" : "openai";
      const epVal = String(cfg[`${slot.id}Endpoint`] || "");
      const modelVal = String(cfg[`${slot.id}Model`] || "");

      const counterEl = el("span", {
        class: "mzt-muted",
        style: { fontSize: "11px" },
        text: `${nameVal.length}/${MAX_CUSTOM_GPT_NAME_LEN}`,
      });

      const nameInput = el("input", {
        type: "text",
        class: "mzt-input mzt-grow",
        value: nameVal,
        placeholder: L(
          "dlg.customNamePh",
          `自定义 GPT ${slot.index}（留空使用默认名称，≤${MAX_CUSTOM_GPT_NAME_LEN} 字符）`,
          `Custom GPT ${slot.index} (<=${MAX_CUSTOM_GPT_NAME_LEN} chars)`
        ),
        attrs: { maxlength: String(MAX_CUSTOM_GPT_NAME_LEN) },
        on: {
          input: () => {
            if (nameInput.value.length > MAX_CUSTOM_GPT_NAME_LEN) {
              nameInput.value = nameInput.value.slice(0, MAX_CUSTOM_GPT_NAME_LEN);
            }
            counterEl.textContent = `${nameInput.value.length}/${MAX_CUSTOM_GPT_NAME_LEN}`;
          },
        },
      });

      const formatSelect = el(
        "select",
        {
          class: "mzt-select",
          title: L("set.apiFormat", "API 协议格式", "API format"),
        },
        el("option", { value: "openai", text: "OpenAI / Ollama", selected: formatVal === "openai" }),
        el("option", { value: "anthropic", text: "Anthropic Messages", selected: formatVal === "anthropic" })
      );
      formatSelect.value = formatVal;

      const endpointInput = el("input", {
        type: "text",
        class: "mzt-input",
        value: epVal,
        placeholder: slot.endpointPlaceholder,
      });

      const modelInput = el("input", {
        type: "text",
        class: "mzt-input",
        value: modelVal,
        placeholder: slot.modelPlaceholder,
      });

      const slotStatus = el("span", { class: "mzt-muted", style: { fontSize: "11.5px" } });

      const slotTestBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: {
            click: async () => {
              slotTestBtn.disabled = true;
              slotStatus.className = "mzt-muted";
              slotStatus.textContent = L("btn.testing", "测试中…", "Testing…");
              try {
                const override = {
                  [`${slot.id}Name`]: nameInput.value.trim().slice(0, MAX_CUSTOM_GPT_NAME_LEN),
                  [`${slot.id}ApiFormat`]: formatSelect.value,
                  [`${slot.id}Endpoint`]: endpointInput.value.trim(),
                  [`${slot.id}Model`]: modelInput.value.trim(),
                };
                const res = await rt?.testService?.(slot.id, override);
                if (res?.ok) {
                  slotStatus.className = "mzt-badge mzt-badge-cache";
                  slotStatus.textContent = `✓ ${res.elapsedMs}ms`;
                } else {
                  slotStatus.className = "mzt-error";
                  slotStatus.textContent = res?.error || L("err.testFailed", "测试失败", "Failed");
                }
              } catch (err) {
                slotStatus.className = "mzt-error";
                slotStatus.textContent = err?.message || String(err);
              } finally {
                slotTestBtn.disabled = false;
              }
            },
          },
        },
        svgIcon("sparkle", 12),
        el("span", { text: L("btn.test", "测试", "Test") })
      );

      const section = el(
        "div",
        {
          class: "mzt-form-row",
          style: {
            padding: "8px 10px",
            border: "1px solid var(--mzt-border)",
            borderRadius: "var(--mzt-radius)",
            background: "var(--mzt-panel)",
            gap: "6px",
          },
        },
        el(
          "div",
          { class: "mzt-row", style: { justifyContent: "space-between" } },
          el("span", {
            class: "mzt-form-label",
            text: `${L("dlg.slotLabel", "槽位", "Slot")} ${slot.index} (${slot.id})`,
          }),
          el("div", { class: "mzt-row", style: { gap: "6px" } }, slotStatus, slotTestBtn)
        ),
        el("div", { class: "mzt-row" }, nameInput, counterEl, formatSelect),
        el(
          "div",
          { class: "mzt-row" },
          el("div", { class: "mzt-form-row mzt-grow" }, el("span", { class: "mzt-muted", style: { fontSize: "11px" }, text: L("dlg.endpoint", "接口端点 (Endpoint)", "Endpoint") }), endpointInput),
          el("div", { class: "mzt-form-row", style: { width: "42%" } }, el("span", { class: "mzt-muted", style: { fontSize: "11px" }, text: L("dlg.model", "模型名称 (Model)", "Model") }), modelInput)
        )
      );

      formList.appendChild(section);
      slotControls.push({ slot, nameInput, formatSelect, endpointInput, modelInput, counterEl });
    }

    const resetBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.resetNames", "清空自定义名", "Reset names"),
      on: {
        click: () => {
          for (const c of slotControls) {
            c.nameInput.value = "";
            c.counterEl.textContent = `0/${MAX_CUSTOM_GPT_NAME_LEN}`;
          }
        },
      },
    });

    const cancelBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.cancel", "取消", "Cancel"),
      on: { click: () => dlg.close() },
    });

    const saveBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-primary",
      },
      svgIcon("check", 13),
      el("span", { text: L("btn.save", "保存配置", "Save") })
    );

    saveBtn.addEventListener("click", async () => {
      const patch = {};
      for (const c of slotControls) {
        patch[`${c.slot.id}Name`] = c.nameInput.value.trim().slice(0, MAX_CUSTOM_GPT_NAME_LEN);
        patch[`${c.slot.id}ApiFormat`] = c.formatSelect.value === "anthropic" ? "anthropic" : "openai";
        patch[`${c.slot.id}Endpoint`] = c.endpointInput.value.trim();
        patch[`${c.slot.id}Model`] = c.modelInput.value.trim();
      }
      saveBtn.disabled = true;
      try {
        await rt?.saveSettings?.(patch);
        notify(ctx, L("msg.customGptSaved", "已保存自定义 GPT 配置", "Custom GPT settings saved"), "success");
        dlg.close(true);
      } catch (err) {
        notify(ctx, err?.message || String(err), "error");
      } finally {
        saveBtn.disabled = false;
      }
    });

    dlg.body.append(formList);
    dlg.foot.append(resetBtn, el("span", { class: "mzt-spacer" }), cancelBtn, saveBtn);
    try {
      slotControls[0]?.nameInput?.focus();
    } catch {
      // 忽略
    }
    return dlg;
  };

  // ════════════════════════ 7. 浮卡三：整篇文档翻译卡片 ════════════════════════
  const openDocTranslateDialog = (docInfo = null) => {
    const dlg = createFloatingCard({
      kind: "doc-translate",
      title: L("dlg.docTransTitle", "整篇文档翻译", "Translate Document"),
      iconName: "fileText",
      width: 520,
    });
    if (!dlg) return null;

    const cfg = rt?.settings || {};
    const activePath = (() => {
      try {
        return String(ctx?.active?.path?.() || "");
      } catch {
        return "";
      }
    })();
    const activeSel = (() => {
      try {
        return ctx?.active?.selection?.() || null;
      } catch {
        return null;
      }
    })();
    const activeDocVersion = (() => {
      try {
        return typeof ctx?.active?.version === "function" ? ctx.active.version() : null;
      } catch {
        return null;
      }
    })();

    const targetPath = String(docInfo?.path || activePath || "").trim();
    const selText = String(docInfo?.selectionText ?? activeSel?.text ?? "").trim();
    const selRange = docInfo?.selectionRange || (activeSel && !activeSel.empty ? { from: activeSel.from, to: activeSel.to } : null);
    const reading = isReadingNow();
    const canReplaceSelection = Boolean(
      !reading && selText && selRange && (!docInfo?.path || docInfo.path === activePath)
    );
    const initialTo = docInfo?.to || cfg.targetLanguage || "zh-Hans";
    const initialService = docInfo?.service || cfg.translateService;
    const requestedMode = String(docInfo?.mode || "").trim().toLowerCase();
    const initialMode =
      requestedMode === "translated" || requestedMode === "pure"
        ? "translated"
        : (requestedMode === "replace" || requestedMode === "replace-selection") && canReplaceSelection
          ? "replace-selection"
          : "bilingual";

    const docPathBanner = el(
      "div",
      {
        class: "mzt-row",
        style: {
          padding: "6px 9px",
          background: "var(--mzt-panel)",
          border: "1px solid var(--mzt-border)",
          borderRadius: "var(--mzt-radius-sm)",
          fontSize: "12px",
        },
      },
      svgIcon("fileText", 14),
      el("span", {
        class: "mzt-grow",
        style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
        text: targetPath || L("dlg.docNoPath", "当前活动文档", "Active document"),
        title: targetPath || undefined,
      })
    );

    const bilingualOpt = el("option", {
      value: "bilingual",
      text: L(
        "dlg.docModeBilingual",
        `双语对照新文件 (${buildOutputPath(targetPath, "bilingual", initialTo)})`,
        `Bilingual new file (${buildOutputPath(targetPath, "bilingual", initialTo)})`
      ),
      selected: initialMode === "bilingual",
    });

    const translatedOpt = el("option", {
      value: "translated",
      text: L(
        "dlg.docModeTranslated",
        `纯译文新文件 (${buildOutputPath(targetPath, "translated", initialTo)})`,
        `Translated new file (${buildOutputPath(targetPath, "translated", initialTo)})`
      ),
      selected: initialMode === "translated",
    });

    const replaceOpt = el("option", {
      value: "replace-selection",
      text: canReplaceSelection
        ? L("dlg.docModeReplaceSel", `替换当前文档选区（${selText.length} 字符）`, `Replace current selection (${selText.length} chars)`)
        : reading
          ? L("dlg.docModeReplaceReading", "替换当前文档选区（阅读模式下不可用）", "Replace selection (disabled in Reading Mode)")
          : L("dlg.docModeReplaceNoSel", "替换当前文档选区（当前无选区）", "Replace selection (no active selection)"),
      disabled: !canReplaceSelection,
      selected: initialMode === "replace-selection",
    });

    // 翻译输出模式选择
    const modeSelect = el(
      "select",
      {
        class: "mzt-select",
        aria: { label: L("dlg.docMode", "翻译输出模式", "Output mode") },
      },
      bilingualOpt,
      translatedOpt,
      replaceOpt
    );
    modeSelect.value = initialMode;

    const langSelect = el("select", {
      class: "mzt-select",
      aria: { label: L("panel.targetLang", "目标语言", "Target language") },
    });
    populateLangSelect(langSelect, i18n, {
      includeAuto: false,
      selectedCode: initialTo,
    });
    langSelect.addEventListener("change", () => {
      const nextTo = langSelect.value || cfg.targetLanguage || "zh-Hans";
      translatedOpt.textContent = L(
        "dlg.docModeTranslated",
        `纯译文新文件 (${buildOutputPath(targetPath, "translated", nextTo)})`,
        `Translated new file (${buildOutputPath(targetPath, "translated", nextTo)})`
      );
    });

    const svcSelect = el("select", {
      class: "mzt-select",
      aria: { label: L("panel.selectService", "翻译服务", "Translation service") },
    });
    populateServiceSelect(svcSelect, services, cfg, i18n, {
      type: "sentence",
      selectedId: initialService,
    });

    // 实时块级进度条
    const progressBar = el("div", { class: "mzt-progress-bar" });
    const progressLabel = el("span", {
      text: L("dlg.docReady", "就绪：自动保留 YAML Frontmatter 与代码块", "Ready: preserves frontmatter & code blocks"),
    });
    const progressPercent = el("span", { text: "0%" });
    const progressWrap = el(
      "div",
      { class: "mzt-progress-wrap" },
      el("div", { class: "mzt-progress-track" }, progressBar),
      el("div", { class: "mzt-progress-meta" }, progressLabel, progressPercent)
    );

    const resultBanner = el("div", { hidden: true });
    let lastOutputText = "";
    let activeAbort = null;
    let running = false;

    const copyOutputBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost",
        hidden: true,
        on: {
          click: () => {
            if (lastOutputText) void copyText(ctx, lastOutputText, i18n);
          },
        },
      },
      svgIcon("copy", 13),
      el("span", { text: L("btn.copyResult", "复制结果", "Copy output") })
    );

    const cancelRunBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-danger",
        hidden: true,
      },
      svgIcon("cancel", 13),
      el("span", { text: L("btn.cancelTranslate", "取消翻译", "Cancel") })
    );

    const startBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-primary",
      },
      svgIcon("translate", 13),
      el("span", { text: L("btn.startDocTranslate", "开始翻译", "Start translation") })
    );

    const closeBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      text: L("btn.close", "关闭", "Close"),
      on: { click: () => dlg.close() },
    });

    const setRunningState = (on) => {
      running = on;
      modeSelect.disabled = on;
      langSelect.disabled = on;
      svcSelect.disabled = on;
      startBtn.disabled = on;
      cancelRunBtn.hidden = !on;
    };

    const abortActiveRun = () => {
      if (activeAbort) {
        try {
          activeAbort.abort();
        } catch {
          // 忽略
        }
        activeAbort = null;
      }
    };

    dlg.onCleanup(() => {
      abortActiveRun();
    });

    cancelRunBtn.addEventListener("click", () => {
      abortActiveRun();
      progressLabel.textContent = L("status.cancelling", "正在取消…", "Cancelling…");
    });

    const resolveSourceContent = async (mode) => {
      if (mode === "replace-selection") {
        return selText;
      }
      if (typeof docInfo?.content === "string") {
        return docInfo.content;
      }
      if (targetPath && targetPath !== activePath && typeof ctx?.vault?.read === "function") {
        return String((await ctx.vault.read(targetPath)) ?? "");
      }
      if (typeof ctx?.active?.text === "function") {
        const t = ctx.active.text();
        if (typeof t === "string" && t.length > 0) return t;
      }
      if (targetPath && typeof ctx?.vault?.read === "function") {
        return String((await ctx.vault.read(targetPath)) ?? "");
      }
      return "";
    };

    const getExistingVaultPaths = async () => {
      const existing = new Set();
      let hasList = false;
      try {
        if (typeof ctx?.vault?.list === "function") {
          const list = await ctx.vault.list();
          if (Array.isArray(list)) {
            hasList = true;
            for (const item of list) {
              const p = typeof item === "string" ? item : item?.path;
              if (typeof p === "string" && p) existing.add(p);
            }
          }
        }
      } catch {
        hasList = false;
      }
      return { existing, hasList };
    };

    const probeVaultPathExists = async (candidate, existing, hasList) => {
      if (existing.has(candidate)) return true;
      if (typeof ctx?.vault?.exists === "function") {
        try {
          if (await ctx.vault.exists(candidate)) return true;
        } catch {
          // 忽略探测异常
        }
      }
      if (!hasList && typeof ctx?.vault?.read === "function") {
        try {
          const data = await ctx.vault.read(candidate);
          if (data !== undefined && data !== null) return true;
        } catch {
          // 文件不存在时读取抛错，视作可用路径
        }
      }
      return false;
    };

    const writeNewVaultFile = async (sourcePath, content, { mode, to }) => {
      if (!ctx?.vault || (typeof ctx.vault.create !== "function" && typeof ctx.vault.write !== "function")) {
        throw new Error(
          L("err.vaultUnavailable", "当前宿主不支持写入新文件（缺少 vault:write 权限）", "Vault write API unavailable")
        );
      }

      const { existing, hasList } = await getExistingVaultPaths();
      if (sourcePath) existing.add(sourcePath);

      let startIndex = 1;
      let candidate = buildOutputPath(sourcePath, mode, to, startIndex);
      while (startIndex < 500 && (await probeVaultPathExists(candidate, existing, hasList))) {
        startIndex++;
        candidate = buildOutputPath(sourcePath, mode, to, startIndex);
      }

      // 优先使用 ctx.vault.create 并递增 -2/-3 后缀，绝不静默覆盖用户已有笔记
      if (typeof ctx.vault.create === "function") {
        for (let attempt = 0; attempt < 25; attempt++) {
          const outPath = buildOutputPath(sourcePath, mode, to, startIndex + attempt);
          if (outPath === sourcePath) continue;
          try {
            await ctx.vault.create(outPath, content);
            return outPath;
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
      }

      const finalPath = buildOutputPath(sourcePath, mode, to, startIndex);
      if (finalPath === sourcePath || (await probeVaultPathExists(finalPath, existing, hasList))) {
        throw new Error(L("err.createFailed", "无法生成唯一译文文件名", "Unable to allocate unique translated file path"));
      }
      await ctx.vault.write(finalPath, content);
      return finalPath;
    };

    startBtn.addEventListener("click", async () => {
      if (running) return;
      const mode = modeSelect.value || "bilingual";
      const to = langSelect.value || cfg.targetLanguage || "zh-Hans";
      const service = svcSelect.value || cfg.translateService || "bing";

      resultBanner.hidden = true;
      copyOutputBtn.hidden = true;
      lastOutputText = "";
      progressBar.style.width = "0%";
      progressPercent.textContent = "0%";
      progressLabel.textContent = L("dlg.docReading", "正在读取文档内容…", "Reading document…");

      let content = "";
      try {
        content = await resolveSourceContent(mode);
      } catch (err) {
        resultBanner.hidden = false;
        resultBanner.className = "mzt-error-box";
        resultBanner.textContent = err?.message || String(err);
        return;
      }

      if (!String(content || "").trim()) {
        resultBanner.hidden = false;
        resultBanner.className = "mzt-warn-banner";
        resultBanner.textContent = L("dlg.docEmpty", "文档内容为空，无需翻译", "Document content is empty");
        return;
      }

      const ac = new AbortController();
      activeAbort = ac;
      setRunningState(true);

      try {
        const res = await rt?.translateDocument?.({
          content,
          from: cfg.sourceLanguage || "auto",
          to,
          service,
          mode: mode === "bilingual" ? "bilingual" : "translated",
          signal: ac.signal,
          onProgress: ({ completed, total, failedBlocks, percent }) => {
            const pct = Math.max(0, Math.min(100, Number(percent) || 0));
            progressBar.style.width = `${pct}%`;
            progressPercent.textContent = `${pct}%`;
            const failNote =
              failedBlocks > 0
                ? isZh()
                  ? `（失败 ${failedBlocks} 块，已保留原文）`
                  : ` (${failedBlocks} failed, kept source)`
                : "";
            progressLabel.textContent = isZh()
              ? `正在翻译：${completed} / ${total} 块${failNote}`
              : `Translating: ${completed} / ${total} blocks${failNote}`;
          },
        });

        if (ac.signal.aborted || disposed) return;

        lastOutputText = String(res?.output ?? "");
        copyOutputBtn.hidden = !lastOutputText;
        progressBar.style.width = "100%";
        progressPercent.textContent = "100%";

        const summaryText = isZh()
          ? `完成 ${res?.translatedBlocks ?? 0} 块${res?.failedBlocks ? `，失败 ${res.failedBlocks} 块（已保留原文）` : ""}`
          : `Translated ${res?.translatedBlocks ?? 0} block(s)${res?.failedBlocks ? `, ${res.failedBlocks} failed (kept source)` : ""}`;
        progressLabel.textContent = summaryText;

        if (mode === "replace-selection") {
          // 写入前严格校验阅读模式、文档路径与文档版本，防止跨文档/过期选区误覆盖
          if (isReadingNow()) {
            resultBanner.hidden = false;
            resultBanner.className = "mzt-warn-banner";
            resultBanner.textContent = L(
              "dlg.docReadingBlocked",
              "当前已进入阅读模式，未自动替换选区；可点击下方「复制结果」手动粘贴。",
              "Reading Mode is active; skipped replacing selection. Use Copy Output instead."
            );
            return;
          }
          const curPath = (() => {
            try {
              return String(ctx?.active?.path?.() || "");
            } catch {
              return "";
            }
          })();
          const curVersion = (() => {
            try {
              return typeof ctx?.active?.version === "function" ? ctx.active.version() : null;
            } catch {
              return null;
            }
          })();
          if (
            curPath !== activePath ||
            (activeDocVersion !== null && curVersion !== null && curVersion !== activeDocVersion)
          ) {
            resultBanner.hidden = false;
            resultBanner.className = "mzt-warn-banner";
            resultBanner.textContent = L(
              "dlg.docChangedAbort",
              "翻译期间当前文档已切换或被修改，为安全起见未自动覆盖；请点击「复制结果」。",
              "Document changed during translation; skipped auto-replace for safety. Use Copy Output."
            );
            return;
          }
          ctx.active.replaceRange(selRange.from, selRange.to, lastOutputText);
          resultBanner.hidden = false;
          resultBanner.className = "mzt-badge mzt-badge-cache";
          resultBanner.textContent = L("dlg.docReplacedOk", `已替换选区：${summaryText}`, `Selection replaced: ${summaryText}`);
          notify(ctx, L("msg.docSelReplaced", "已完成选区翻译并替换", "Selection translated & replaced"), "success");
        } else {
          const outPath = await writeNewVaultFile(targetPath, lastOutputText, { mode, to });
          resultBanner.hidden = false;
          resultBanner.className = "mzt-badge mzt-badge-cache";
          resultBanner.textContent = L(
            "dlg.docSavedOk",
            `已生成译文文件：${outPath}（${summaryText}）`,
            `Created file: ${outPath} (${summaryText})`
          );
          notify(
            ctx,
            L("msg.docCreated", `整篇翻译完成：${outPath}`, `Document translated: ${outPath}`),
            "success",
            4500
          );
        }
      } catch (err) {
        if (err?.name === "AbortError" || ac.signal.aborted) {
          progressLabel.textContent = L("status.cancelled", "已取消整篇文档翻译", "Document translation cancelled");
          resultBanner.hidden = false;
          resultBanner.className = "mzt-warn-banner";
          resultBanner.textContent = L("status.cancelled", "已取消翻译", "Translation cancelled");
        } else {
          resultBanner.hidden = false;
          resultBanner.className = "mzt-error-box";
          resultBanner.textContent = err?.message || String(err);
        }
      } finally {
        if (activeAbort === ac) activeAbort = null;
        setRunningState(false);
      }
    });

    const form = el(
      "div",
      { class: "mzt-form-list" },
      docPathBanner,
      el(
        "div",
        { class: "mzt-form-row" },
        el("label", { class: "mzt-form-label", text: L("dlg.docMode", "翻译模式", "Translation mode") }),
        modeSelect
      ),
      el(
        "div",
        { class: "mzt-row" },
        el(
          "div",
          { class: "mzt-form-row mzt-grow" },
          el("label", { class: "mzt-form-label", text: L("panel.targetLang", "目标语言", "Target language") }),
          langSelect
        ),
        el(
          "div",
          { class: "mzt-form-row mzt-grow" },
          el("label", { class: "mzt-form-label", text: L("panel.selectService", "翻译服务", "Service") }),
          svcSelect
        )
      ),
      progressWrap,
      resultBanner
    );

    dlg.body.append(form);
    dlg.foot.append(copyOutputBtn, el("span", { class: "mzt-spacer" }), cancelRunBtn, closeBtn, startBtn);
    return dlg;
  };

  // ════════════════════════ 8. 浮卡四：整篇文档/文件树翻译轻量进度浮卡 ════════════════════════
  const openDocTranslateProgress = ({ title, total = 0, onCancel, sourcePath } = {}) => {
    const noopHandle = {
      update() {},
      finish() {},
      complete() {},
      fail() {},
      close() {},
    };
    const cardTitle =
      String(title || "").trim() ||
      L("dlg.docProgressTitle", "整篇文档翻译进度", "Document Translation Progress");
    const dlg = createFloatingCard({
      kind: "doc-translate-progress",
      title: cardTitle,
      iconName: "fileText",
      width: 420,
    });
    if (!dlg) return noopHandle;

    let currentTotal = Number.isFinite(Number(total)) && Number(total) > 0 ? Number(total) : 0;
    let finished = false;
    let cancelCalled = false;

    const pathBanner = sourcePath
      ? el(
          "div",
          {
            class: "mzt-row",
            style: {
              padding: "6px 9px",
              background: "var(--mzt-panel)",
              border: "1px solid var(--mzt-border)",
              borderRadius: "var(--mzt-radius-sm)",
              fontSize: "12px",
            },
          },
          svgIcon("fileText", 14),
          el("span", {
            class: "mzt-grow",
            style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
            text: String(sourcePath),
            title: String(sourcePath),
          })
        )
      : null;

    const progressBar = el("div", { class: "mzt-progress-bar", style: { width: "0%" } });
    const progressLabel = el("span", {
      text:
        currentTotal > 0
          ? isZh()
            ? `正在翻译：0 / ${currentTotal} 块`
            : `Translating: 0 / ${currentTotal} blocks`
          : L("dlg.docStarting", "正在准备文档翻译…", "Preparing document translation…"),
    });
    const progressPercent = el("span", { text: "0%" });
    const progressWrap = el(
      "div",
      { class: "mzt-progress-wrap" },
      el("div", { class: "mzt-progress-track" }, progressBar),
      el("div", { class: "mzt-progress-meta" }, progressLabel, progressPercent)
    );

    const statusBanner = el("div", { hidden: true });

    const cancelBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-danger",
      },
      svgIcon("cancel", 13),
      el("span", { text: L("btn.cancelTranslate", "取消翻译", "Cancel") })
    );

    const closeBtn = el("button", {
      type: "button",
      class: "mzt-btn",
      hidden: true,
      text: L("btn.close", "关闭", "Close"),
      on: { click: () => dlg.close(true) },
    });

    const triggerCancel = () => {
      if (finished || cancelCalled) return;
      cancelCalled = true;
      cancelBtn.disabled = true;
      progressLabel.textContent = L("status.cancelling", "正在取消…", "Cancelling…");
      try {
        onCancel?.();
      } catch {
        // 忽略取消回调异常
      }
    };

    cancelBtn.addEventListener("click", triggerCancel);
    dlg.onCleanup(() => {
      if (!finished && !cancelCalled) {
        triggerCancel();
      }
    });

    if (pathBanner) dlg.body.append(pathBanner);
    dlg.body.append(progressWrap, statusBanner);
    dlg.foot.append(el("span", { class: "mzt-spacer" }), cancelBtn, closeBtn);

    const update = (info = {}) => {
      if (finished) return;
      const nextTotal = Number(info?.total);
      if (Number.isFinite(nextTotal) && nextTotal > 0) {
        currentTotal = nextTotal;
      }
      const rawDone = info?.done !== undefined ? info.done : info?.completed;
      const effDone = Number.isFinite(Number(rawDone)) ? Math.max(0, Number(rawDone)) : 0;
      const rawPct = info?.percent;
      const pct = Number.isFinite(Number(rawPct))
        ? Math.max(0, Math.min(100, Math.round(Number(rawPct))))
        : currentTotal > 0
          ? Math.max(0, Math.min(100, Math.round((effDone / currentTotal) * 100)))
          : 0;

      progressBar.style.width = `${pct}%`;
      progressPercent.textContent = `${pct}%`;

      if (typeof info?.message === "string" && info.message.trim()) {
        progressLabel.textContent = info.message;
      } else if (currentTotal > 0) {
        const failedBlocks = Number(info?.failedBlocks) || 0;
        const failNote =
          failedBlocks > 0
            ? isZh()
              ? `（失败 ${failedBlocks} 块，已保留原文）`
              : ` (${failedBlocks} failed, kept source)`
            : "";
        progressLabel.textContent = isZh()
          ? `正在翻译：${effDone} / ${currentTotal} 块${failNote}`
          : `Translating: ${effDone} / ${currentTotal} blocks${failNote}`;
      }
    };

    const finish = (summary) => {
      finished = true;
      progressBar.style.width = "100%";
      progressPercent.textContent = "100%";
      cancelBtn.hidden = true;
      closeBtn.hidden = false;

      let summaryText = "";
      if (typeof summary === "string" && summary.trim()) {
        summaryText = summary.trim();
      } else if (summary && typeof summary === "object") {
        const translated = summary.translatedBlocks ?? 0;
        const failed = summary.failedBlocks ?? 0;
        const out = summary.outputPath ? `${summary.outputPath} · ` : "";
        summaryText = isZh()
          ? `${out}完成 ${translated} 块${failed ? `，失败 ${failed} 块` : ""}`
          : `${out}Translated ${translated} block(s)${failed ? `, ${failed} failed` : ""}`;
      } else {
        summaryText = L("dlg.docDone", "文档翻译完成", "Document translation completed");
      }

      progressLabel.textContent = summaryText;
      statusBanner.hidden = false;
      statusBanner.className = "mzt-badge mzt-badge-cache";
      statusBanner.textContent = summaryText;
    };

    const fail = (errMsg) => {
      finished = true;
      cancelBtn.hidden = true;
      closeBtn.hidden = false;
      const msg = String(errMsg || L("err.unknown", "文档翻译失败", "Document translation failed"));
      progressLabel.textContent = L("err.docFailed", "翻译失败", "Translation failed");
      statusBanner.hidden = false;
      statusBanner.className = "mzt-error-box";
      statusBanner.textContent = msg;
    };

    const close = () => {
      finished = true;
      dlg.close(true);
    };

    return {
      update,
      finish,
      complete: finish,
      fail,
      close,
    };
  };

  // ════════════════════════ 9. 浮卡五：支持与赞助（纯本地零联网、TreeTab 克制温暖风格）════════════════════════
  const openSupportDialog = () => {
    const dlg = createFloatingCard({
      kind: "support",
      title: L("support.title", "支持墨译 (InkTrans)", "Support InkTrans"),
      iconNode: makeDialogSvg("coffee", 15),
      cardClass: "mzt-support-card",
      width: 420,
    });
    if (!dlg) return null;

    let cardClosed = false;
    dlg.onCleanup(() => {
      cardClosed = true;
    });

    const zh = isZh();

    // 1) 温和坦诚的介绍语 + 信任制致谢徽标
    const introEl = el("p", {
      class: "mzt-support-intro",
      style: {
        margin: "0",
        fontSize: "12.5px",
        lineHeight: "1.6",
        color: "var(--mzt-text)",
      },
      text: L(
        "support.intro",
        "墨译（InkTrans）完全免费开源、纯本地运行、无广告。如果它为你的阅读与笔记省下了时间，欢迎请作者喝杯咖啡 ☕",
        "InkTrans is completely free, open-source, local-only, and ad-free. If it saves you time while reading and taking notes, feel free to buy the author a coffee ☕"
      ),
    });

    const thankedBadge = el(
      "div",
      {
        class: "mzt-badge mzt-badge-cache mzt-support-badge",
        hidden: !cachedSupporter,
        style: {
          marginTop: "8px",
          padding: "3px 9px",
          gap: "5px",
          alignSelf: "flex-start",
        },
      },
      makeDialogSvg("heart", 12),
      el("span", {
        text: L(
          "support.thankedBadge",
          "感谢你的支持 ❤️ 你的鼓励是墨译持续打磨的动力",
          "Thank you for supporting InkTrans ❤️ Your kindness keeps it growing"
        ),
      })
    );

    const heroSec = el(
      "div",
      { class: "mzt-support-hero", style: { display: "flex", flexDirection: "column" } },
      introEl,
      thankedBadge
    );

    // 2) 微信赞赏 / 支付宝纯本地二维码分段切换卡片
    const buildDomesticQrCard = () => {
      const qrCard = el("div", {
        class: "mzt-support-qr-card",
        style: {
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "10px",
          padding: "12px",
          border: "1px solid var(--mzt-border)",
          borderRadius: "var(--mzt-radius)",
          background: "var(--mzt-panel)",
        },
      });

      const seg = el("div", {
        class: "mzt-support-seg",
        role: "radiogroup",
        aria: { label: L("support.sponsorGroup", "请作者喝杯咖啡", "Buy me a coffee") },
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          padding: "3px",
          borderRadius: "var(--mzt-radius-sm)",
          border: "1px solid var(--mzt-border)",
          background: "var(--mzt-bg)",
        },
      });

      const qrImg = el("img", {
        class: "mzt-support-qr-img",
        attrs: {
          width: "176",
          height: "176",
          decoding: "async",
        },
        style: {
          display: "block",
          width: "176px",
          height: "176px",
          objectFit: "contain",
          borderRadius: "6px",
        },
      });

      // 无论深浅主题始终保持纯白卡片底，确保手机扫码秒识别
      const qrFrame = el(
        "div",
        {
          class: "mzt-support-qr-frame",
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "188px",
            height: "188px",
            padding: "6px",
            borderRadius: "10px",
            background: "#ffffff",
            border: "1px solid rgba(0, 0, 0, 0.1)",
          },
        },
        qrImg
      );

      const qrHint = el("p", {
        class: "mzt-support-qr-hint mzt-muted",
        style: { margin: "0", fontSize: "11.5px", textAlign: "center" },
      });

      const modes = [
        {
          id: "wechat",
          label: L("support.wechat", "微信赞赏", "WeChat Pay"),
          hint: L("support.wechatHint", "打开微信扫一扫赞赏", "Scan with WeChat to tip"),
          alt: L("support.qrAltWechat", "微信赞赏码", "WeChat reward QR code"),
          src: WECHAT_QR_DATA_URL,
        },
        {
          id: "alipay",
          label: L("support.alipay", "支付宝", "Alipay"),
          hint: L("support.alipayHint", "打开支付宝扫一扫支持", "Scan with Alipay to tip"),
          alt: L("support.qrAltAlipay", "支付宝收款码", "Alipay QR code"),
          src: ALIPAY_QR_DATA_URL,
        },
      ];

      const modeButtons = new Map();
      const selectMode = (modeId) => {
        const chosen = modes.find((m) => m.id === modeId) || modes[0];
        supportQrTab = chosen.id;
        for (const m of modes) {
          const on = m.id === chosen.id;
          const btn = modeButtons.get(m.id);
          if (btn) {
            btn.classList.toggle("is-active", on);
            btn.classList.toggle("is-on", on);
            btn.setAttribute("aria-checked", on ? "true" : "false");
          }
        }
        qrImg.src = chosen.src;
        qrImg.alt = chosen.alt;
        qrHint.textContent = chosen.hint;
      };

      for (const m of modes) {
        const btn = el("button", {
          type: "button",
          class: "mzt-btn mzt-support-seg-btn",
          role: "radio",
          dataset: { mode: m.id },
          text: m.label,
          on: { click: () => selectMode(m.id) },
        });
        modeButtons.set(m.id, btn);
        seg.appendChild(btn);
      }

      qrCard.append(seg, qrFrame, qrHint);
      selectMode(supportQrTab || "wechat");
      return qrCard;
    };

    // 3) 海外 Ko-fi 支持卡片（纯外链，零后台请求）
    const buildKofiCard = () =>
      el(
        "a",
        {
          class: "mzt-support-kofi-card",
          href: KOFI_URL,
          target: "_blank",
          rel: "noopener noreferrer",
          style: {
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "10px 12px",
            border: "1px solid var(--mzt-border)",
            borderRadius: "var(--mzt-radius)",
            background: "var(--mzt-panel)",
            color: "var(--mzt-strong)",
            textDecoration: "none",
          },
        },
        el(
          "span",
          {
            class: "mzt-support-kofi-icon",
            style: {
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "30px",
              height: "30px",
              borderRadius: "var(--mzt-radius-sm)",
              background: "var(--mzt-accent-soft)",
              color: "var(--mzt-accent)",
              flexShrink: "0",
            },
          },
          makeDialogSvg("coffee", 15)
        ),
        el(
          "span",
          {
            class: "mzt-grow",
            style: { display: "flex", flexDirection: "column", gap: "2px" },
          },
          el("span", {
            style: { fontSize: "12.5px", fontWeight: "600", color: "var(--mzt-strong)" },
            text: L("support.kofiTitle", "在 Ko-fi 上请喝咖啡", "Support on Ko-fi"),
          }),
          el("span", {
            class: "mzt-muted",
            style: { fontSize: "11.5px", lineHeight: "1.4" },
            text: L(
              "support.kofiDesc",
              "支持 PayPal 与国际银行卡，零平台抽成",
              "Supports PayPal & international cards · 0% platform fee"
            ),
          })
        ),
        el(
          "span",
          {
            class: "mzt-btn mzt-ghost",
            style: { flexShrink: "0", pointerEvents: "none" },
          },
          el("span", { text: L("support.kofiAction", "前往 Ko-fi", "Open Ko-fi") }),
          makeDialogSvg("external", 12)
        )
      );

    // 4) 次要渠道折叠区 <details class="mzt-support-alt-details">
    const buildAltDetails = (summaryText, contentNode) =>
      el(
        "details",
        {
          class: "mzt-support-alt-details",
          style: { marginTop: "2px" },
        },
        el("summary", {
          class: "mzt-support-alt-summary mzt-muted",
          style: { cursor: "pointer", fontSize: "12px", userSelect: "none", padding: "4px 2px" },
          text: summaryText,
        }),
        el("div", { class: "mzt-support-alt-body", style: { paddingTop: "8px" } }, contentNode)
      );

    // 中文环境优先微信/支付宝并折叠 Ko-fi；英文环境反向优先 Ko-fi 并折叠微信/支付宝
    const sponsorSec = el("div", {
      class: "mzt-support-section",
      style: { display: "flex", flexDirection: "column", gap: "8px" },
    });

    if (zh) {
      sponsorSec.append(
        buildDomesticQrCard(),
        buildAltDetails(
          L(
            "support.altOverseas",
            "身在海外？通过 Ko-fi（PayPal / 银行卡）支持",
            "Outside China? Support via Ko-fi (PayPal / Card)"
          ),
          buildKofiCard()
        )
      );
    } else {
      sponsorSec.append(
        buildKofiCard(),
        buildAltDetails(
          L("support.altChina", "使用微信或支付宝赞赏", "Using WeChat Pay or Alipay?"),
          buildDomesticQrCard()
        )
      );
    }

    // 5) 底部：信任制致谢按钮 + GitHub 仓库与邮件反馈链接（绝不弹窗催促）
    const thanksLabelEl = el("span");
    const thanksBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-btn mzt-ghost mzt-support-thanks-btn",
        style: { width: "100%", padding: "6px 10px" },
      },
      makeDialogSvg("heart", 13),
      thanksLabelEl
    );

    const syncSupporterUi = (supported) => {
      const on = Boolean(supported);
      cachedSupporter = on;
      thankedBadge.hidden = !on;
      thanksBtn.classList.toggle("is-supported", on);
      thanksBtn.classList.toggle("is-active", on);
      thanksLabelEl.textContent = on
        ? L("support.alreadyDone", "感谢你的支持 ❤️", "Thanks for your support ❤️")
        : L("support.alreadyBtn", "我已支持", "I've supported");
    };

    syncSupporterUi(cachedSupporter);

    if (typeof ctx?.storage?.get === "function") {
      Promise.resolve(ctx.storage.get("supporter"))
        .then((val) => {
          if (!cardClosed && !disposed && val) {
            syncSupporterUi(true);
          }
        })
        .catch(() => {});
    }

    thanksBtn.addEventListener("click", async () => {
      syncSupporterUi(true);
      try {
        await ctx?.storage?.set?.("supporter", true);
      } catch {
        // 忽略存储写入异常
      }
      notify(
        ctx,
        L(
          "support.thanksNotice",
          "感谢你的支持 ❤️ 祝阅读与笔记愉快",
          "Thank you for supporting InkTrans ❤️ Happy reading & note-taking"
        ),
        "success",
        3200
      );
    });

    const repoLink = el(
      "a",
      {
        class: "mzt-btn mzt-support-link",
        href: REPO_URL,
        target: "_blank",
        rel: "noopener noreferrer",
        title: REPO_URL,
        style: { textDecoration: "none" },
      },
      makeDialogSvg("star", 12),
      el("span", { text: L("support.github", "GitHub 仓库（Star / 反馈 Issue）", "GitHub (Star / Issues)") })
    );

    const emailLink = el(
      "a",
      {
        class: "mzt-btn mzt-support-link",
        href: `mailto:${FEEDBACK_EMAIL}`,
        title: FEEDBACK_EMAIL,
        style: { textDecoration: "none" },
      },
      makeDialogSvg("mail", 12),
      el("span", { text: L("support.email", "邮件反馈", "Email feedback") })
    );

    const linksRow = el(
      "div",
      {
        class: "mzt-support-links mzt-row mzt-row-wrap",
        style: { justifyContent: "center", gap: "8px" },
      },
      repoLink,
      emailLink
    );

    const supportFooter = el(
      "div",
      {
        class: "mzt-support-footer",
        style: { display: "flex", flexDirection: "column", gap: "8px", paddingTop: "2px" },
      },
      thanksBtn,
      linksRow
    );

    dlg.body.append(heroSec, sponsorSec, supportFooter);
    dlg.foot.append(
      el("span", {
        class: "mzt-muted mzt-grow",
        style: { fontSize: "11px" },
        text: L("support.localNote", "纯本地运行 · 零广告 · 永久免费开源", "Local-only · Ad-free · Free & open-source"),
      }),
      el("button", {
        type: "button",
        class: "mzt-btn",
        text: L("btn.close", "关闭", "Close"),
        on: { click: () => dlg.close() },
      })
    );

    return dlg;
  };

  // ── 彻底销毁所有打开的 QuickPick 与浮卡 ──
  const dispose = () => {
    if (disposed) return;
    disposed = true;

    for (const qp of [...activeQuickPicks]) {
      try {
        qp.close?.();
      } catch {
        // 忽略
      }
    }
    activeQuickPicks.clear();

    for (const card of [...openCards]) {
      try {
        card.close(true);
      } catch {
        // 忽略
      }
    }
    openCards.clear();
    openCardsByKind.clear();
  };

  return {
    openServiceQuickPick,
    openTargetLangQuickPick,
    openHistoryQuickPick,
    openActionQuickPick,
    openKeyManager,
    openCustomGptRenamer,
    openDocTranslateDialog,
    openDocTranslateProgress,
    openSupportDialog,
    openSupport: openSupportDialog,
    dispose,
  };
}

/**
 * 独立便捷导出：打开墨译（InkTrans）赞助与支持浮卡。
 */
export function openSupportDialog(opts = {}) {
  return createDialogsController(opts).openSupportDialog();
}
