// 安全 DOM 构造器、SVG 线条图标库、服务/语言选择器填充器、
// 词典富卡片 / 逐句双语对照 / 加载流式 / 错误态渲染器与剪贴板工具。
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止不安全 HTML 字符串注入、禁止动态代码执行。

import {
  LANGS,
  isRtlLang,
  normalizeLangCode,
  getLangName,
} from "../core/languages.js";
import { getServiceConsoleInfo, openExternalUrl } from "../core/service-links.js";
import { notifyPlugin } from "./overlay.js";
import { renderRichTextFragment } from "./rich.js";

const SVG_NS = "http://www.w3.org/2000/svg";

// ───────────────────────────── 本地化兜底工具 ──────────────────────────────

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
      if (typeof val === "string" && val && val !== key) {
        return val;
      }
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

// ───────────────────────────── 1. 安全 DOM 构造 el() ───────────────────────

function isAttrsPlainObject(val) {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  if (typeof val.nodeType === "number") return false;
  if (typeof Node !== "undefined" && val instanceof Node) return false;
  return true;
}

function normalizeClassValue(val) {
  if (!val) return "";
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val)) {
    return val
      .flat(Infinity)
      .filter((item) => typeof item === "string" && item.trim())
      .join(" ")
      .trim();
  }
  if (typeof val === "object") {
    return Object.entries(val)
      .filter(([, on]) => Boolean(on))
      .map(([k]) => k)
      .join(" ");
  }
  return "";
}

function appendChildSafe(parent, child) {
  if (child === null || child === undefined || child === false || child === true) {
    return;
  }
  if (Array.isArray(child)) {
    for (const item of child) appendChildSafe(parent, item);
    return;
  }
  if (typeof child === "object" && typeof child.nodeType === "number") {
    parent.appendChild(child);
    return;
  }
  parent.appendChild(document.createTextNode(String(child)));
}

const DIRECT_BOOL_PROPS = new Set(["disabled", "checked", "selected", "hidden", "multiple", "required"]);
const DIRECT_STRING_PROPS = new Set(["id", "type", "value", "placeholder", "name", "href", "target", "rel", "dir"]);

/**
 * 安全构建 HTML DOM 元素（全量使用 DOM API 与 textContent）。
 * 支持 attrs: { class, text, title, attrs, dataset, style, on, aria, ...常见属性 }。
 */
export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  let childList = children;

  if (isAttrsPlainObject(attrs)) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === undefined || val === null) continue;
      // 显式拦截不安全的 HTML 注入属性
      if (/^(?:inner|outer)html$/i.test(key)) continue;

      if (key === "class" || key === "className") {
        const cls = normalizeClassValue(val);
        if (cls) node.className = cls;
      } else if (key === "text" || key === "textContent") {
        node.textContent = String(val);
      } else if (key === "title") {
        const t = String(val);
        if (t) node.title = t;
      } else if (key === "attrs" && typeof val === "object") {
        for (const [ak, av] of Object.entries(val)) {
          if (av === undefined || av === null || av === false) continue;
          if (av === true) {
            node.setAttribute(ak, ak.startsWith("data-") ? "true" : "");
          } else {
            node.setAttribute(ak, String(av));
          }
        }
      } else if (key === "dataset" && typeof val === "object") {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv === undefined || dv === null || dv === false) continue;
          node.dataset[dk] = dv === true ? "true" : String(dv);
        }
      } else if (key === "style") {
        if (typeof val === "string") {
          node.style.cssText = val;
        } else if (typeof val === "object") {
          for (const [sk, sv] of Object.entries(val)) {
            if (sv === undefined || sv === null || sv === "") continue;
            if (sk.startsWith("--")) {
              node.style.setProperty(sk, String(sv));
            } else {
              node.style[sk] = String(sv);
            }
          }
        }
      } else if (key === "on" && typeof val === "object") {
        for (const [ev, handler] of Object.entries(val)) {
          if (typeof handler === "function") {
            node.addEventListener(ev, handler);
          } else if (handler && typeof handler.handleEvent === "function") {
            node.addEventListener(ev, handler);
          } else if (handler && typeof handler.fn === "function") {
            node.addEventListener(ev, handler.fn, handler.options);
          }
        }
      } else if (key === "aria" && typeof val === "object") {
        for (const [ak, av] of Object.entries(val)) {
          if (av === undefined || av === null) continue;
          const attrName = ak.startsWith("aria-") ? ak : `aria-${ak}`;
          node.setAttribute(attrName, String(av));
        }
      } else if (DIRECT_BOOL_PROPS.has(key)) {
        node[key] = Boolean(val);
      } else if (key === "readOnly" || key === "readonly") {
        node.readOnly = Boolean(val);
      } else if (DIRECT_STRING_PROPS.has(key)) {
        node[key] = String(val);
      } else if (key === "rows" || key === "cols" || key === "tabIndex" || key === "tabindex") {
        const prop = key === "tabindex" ? "tabIndex" : key;
        node[prop] = Number(val);
      } else if (key === "htmlFor" || key === "for") {
        node.setAttribute("for", String(val));
      } else if (key === "role" || key.startsWith("data-") || key.startsWith("aria-")) {
        if (val !== false) {
          node.setAttribute(key, val === true ? "true" : String(val));
        }
      } else if (key === "min" || key === "max" || key === "step" || key === "autocomplete" || key === "spellcheck") {
        node.setAttribute(key, String(val));
      } else if (/^on[A-Z]/.test(key) && typeof val === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (typeof val === "string" || typeof val === "number") {
        node.setAttribute(key, String(val));
      } else if (val === true) {
        node.setAttribute(key, "");
      }
    }
  } else if (attrs !== undefined) {
    childList = [attrs, ...children];
  }

  for (const child of childList) {
    appendChildSafe(node, child);
  }
  return node;
}

// ───────────────────────────── 2. SVG 精致线条图标库 ───────────────────────

const ICON_DEFS = {
  languages: [
    ["path", { d: "m5 8 6 6" }],
    ["path", { d: "m4 14 6-6 2-3" }],
    ["path", { d: "M2 5h12" }],
    ["path", { d: "M7 2h1" }],
    ["path", { d: "m22 22-5-10-5 10" }],
    ["path", { d: "M14 18h6" }],
  ],
  translate: [
    ["path", { d: "m5 8 6 6" }],
    ["path", { d: "m4 14 6-6 2-3" }],
    ["path", { d: "M2 5h12" }],
    ["path", { d: "M7 2h1" }],
    ["path", { d: "m22 22-5-10-5 10" }],
    ["path", { d: "M14 18h6" }],
  ],
  swap: [
    ["path", { d: "m16 3 4 4-4 4" }],
    ["path", { d: "M20 7H4" }],
    ["path", { d: "m8 21-4-4 4-4" }],
    ["path", { d: "M4 17h16" }],
  ],
  copy: [
    ["rect", { width: "14", height: "14", x: "8", y: "8", rx: "2", ry: "2" }],
    ["path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" }],
  ],
  check: [
    ["path", { d: "M20 6 9 17l-5-5" }],
  ],
  pin: [
    ["path", { d: "M12 17v5" }],
    ["path", { d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" }],
  ],
  close: [
    ["path", { d: "M18 6 6 18" }],
    ["path", { d: "m6 6 12 12" }],
  ],
  volume: [
    ["polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }],
    ["path", { d: "M15.54 8.46a5 5 0 0 1 0 7.07" }],
    ["path", { d: "M19.07 4.93a10 10 0 0 1 0 14.14" }],
  ],
  note: [
    ["path", { d: "M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z" }],
    ["path", { d: "M15 3v4a2 2 0 0 0 2 2h4" }],
    ["path", { d: "M9 14h6" }],
    ["path", { d: "M12 11v6" }],
  ],
  split: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M12 3v18" }],
  ],
  panel: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M15 3v18" }],
  ],
  window: [
    ["rect", { width: "18", height: "18", x: "3", y: "3", rx: "2" }],
    ["path", { d: "M3 9h18" }],
    ["path", { d: "M9 21V9" }],
  ],
  refresh: [
    ["path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }],
    ["path", { d: "M21 3v5h-5" }],
    ["path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }],
    ["path", { d: "M8 16H3v5" }],
  ],
  cancel: [
    ["circle", { cx: "12", cy: "12", r: "9" }],
    ["rect", { x: "9", y: "9", width: "6", height: "6", rx: "1" }],
  ],
  history: [
    ["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }],
    ["path", { d: "M3 3v5h5" }],
    ["path", { d: "M12 7v5l4 2" }],
  ],
  settings: [
    ["circle", { cx: "12", cy: "12", r: "3" }],
    ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" }],
  ],
  chevronDown: [
    ["path", { d: "m6 9 6 6 6-6" }],
  ],
  chevronRight: [
    ["path", { d: "m9 18 6-6-6-6" }],
  ],
  plus: [
    ["path", { d: "M5 12h14" }],
    ["path", { d: "M12 5v14" }],
  ],
  trash: [
    ["path", { d: "M3 6h18" }],
    ["path", { d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" }],
    ["path", { d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }],
    ["line", { x1: "10", x2: "10", y1: "11", y2: "17" }],
    ["line", { x1: "14", x2: "14", y1: "11", y2: "17" }],
  ],
  edit: [
    ["path", { d: "M12 20h9" }],
    ["path", { d: "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" }],
  ],
  eye: [
    ["path", { d: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" }],
    ["circle", { cx: "12", cy: "12", r: "3" }],
  ],
  key: [
    ["circle", { cx: "7.5", cy: "15.5", r: "4.5" }],
    ["path", { d: "m21 2-9.6 9.6" }],
    ["path", { d: "m15.5 7.5 3 3L22 7l-3-3" }],
  ],
  fileText: [
    ["path", { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" }],
    ["path", { d: "M14 2v4a2 2 0 0 0 2 2h4" }],
    ["path", { d: "M10 9H8" }],
    ["path", { d: "M16 13H8" }],
    ["path", { d: "M16 17H8" }],
  ],
  sparkle: [
    ["path", { d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" }],
    ["path", { d: "M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8Z" }],
  ],
  alert: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["line", { x1: "12", x2: "12", y1: "8", y2: "12" }],
    ["line", { x1: "12", x2: "12.01", y1: "16", y2: "16" }],
  ],
  search: [
    ["circle", { cx: "11", cy: "11", r: "8" }],
    ["path", { d: "m21 21-4.3-4.3" }],
  ],
  drag: [
    ["circle", { cx: "9", cy: "6", r: "1.2" }],
    ["circle", { cx: "15", cy: "6", r: "1.2" }],
    ["circle", { cx: "9", cy: "12", r: "1.2" }],
    ["circle", { cx: "15", cy: "12", r: "1.2" }],
    ["circle", { cx: "9", cy: "18", r: "1.2" }],
    ["circle", { cx: "15", cy: "18", r: "1.2" }],
  ],
  more: [
    ["circle", { cx: "5", cy: "12", r: "1.2" }],
    ["circle", { cx: "12", cy: "12", r: "1.2" }],
    ["circle", { cx: "19", cy: "12", r: "1.2" }],
  ],
  coffee: [
    ["path", { d: "M6 2v2" }],
    ["path", { d: "M10 2v2" }],
    ["path", { d: "M14 2v2" }],
    ["path", { d: "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" }],
  ],
  heart: [
    ["path", { d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" }],
  ],
  external: [
    ["path", { d: "M15 3h6v6" }],
    ["path", { d: "M10 14 21 3" }],
    ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }],
  ],
  help: [
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" }],
    ["line", { x1: "12", x2: "12.01", y1: "17", y2: "17" }],
  ],
  eyeOff: [
    ["path", { d: "M9.88 9.88a3 3 0 1 0 4.24 4.24" }],
    ["path", { d: "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" }],
    ["path", { d: "M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" }],
    ["line", { x1: "2", x2: "22", y1: "2", y2: "22" }],
  ],
  chevronUp: [
    ["path", { d: "m18 15-6-6-6 6" }],
  ],
};

const ICON_ALIASES = {
  "chevron-down": "chevronDown",
  "chevron-right": "chevronRight",
  "chevron-up": "chevronUp",
  "file-text": "fileText",
  "more-horizontal": "more",
  ellipsis: "more",
  "external-link": "external",
  "help-circle": "help",
  "eye-off": "eyeOff",
  x: "close",
};

/**
 * 使用 createElementNS 安全构建精致 SVG 线条图标。
 */
export function svgIcon(name, size = 14) {
  const canonical = ICON_DEFS[name] ? name : ICON_ALIASES[name] || name;
  const shapes = ICON_DEFS[canonical] || ICON_DEFS.languages;
  const px = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 14;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("xmlns", SVG_NS);
  svg.setAttribute("width", String(px));
  svg.setAttribute("height", String(px));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", `mzt-icon mzt-icon-${canonical}`);

  for (const [shapeTag, attrs] of shapes) {
    const child = document.createElementNS(SVG_NS, shapeTag);
    for (const [k, v] of Object.entries(attrs)) {
      child.setAttribute(k, v);
    }
    svg.appendChild(child);
  }
  return svg;
}

// ───────────────────────────── 3. 服务与语言下拉填充器 ─────────────────────

function resolveServiceGroup(svc) {
  if (typeof svc?.group === "number") return svc.group;
  if (svc?.type === "word") return 0;
  if (String(svc?.id || "").startsWith("custom")) return 3;
  if (svc?.requireExternalConfig) return 1;
  if (svc?.needsSecret) return 2;
  return 0;
}

function formatServiceLabel(svc, servicesMod, settings, i18n) {
  if (typeof servicesMod?.getServiceDisplayName === "function") {
    try {
      const label = servicesMod.getServiceDisplayName(svc, settings, i18n);
      if (label) return label;
    } catch {
      // 走内置回退
    }
  }
  const isZh = detectIsZh(i18n);
  const customName =
    settings?.[`${svc.id}Name`] ||
    settings?.[`rename_${svc.id}`] ||
    settings?.renameServices?.[svc.id] ||
    "";
  const base =
    (typeof customName === "string" && customName.trim()) ||
    (isZh ? svc.nameZh || svc.nameEn || svc.id : svc.nameEn || svc.nameZh || svc.id);
  let badge = "";
  if (svc.type === "word") {
    if (svc.hasAudio && !base.includes("🔊")) badge = "🔊";
  } else if (svc.requireExternalConfig || svc.group === 1) {
    if (!base.includes("📍")) badge = "📍";
  } else if (svc.needsSecret || svc.group === 2 || svc.group === 3) {
    if (!base.includes("🗝️")) badge = "🗝️";
  }
  return `${base}${badge}`;
}

function getGroupLabel(groupKey, i18n) {
  switch (groupKey) {
    case "word":
      return L(i18n, "group.dict", "词典服务 🔊", "Dictionaries 🔊");
    case 0:
      return L(i18n, "group.free", "免密钥服务", "Free (No Key)");
    case 1:
      return L(i18n, "group.selfhosted", "自建 / 外置服务 📍", "Self-hosted / External 📍");
    case 2:
      return L(i18n, "group.keyed", "云端 / 大模型服务 🗝️", "API Key Services 🗝️");
    case 3:
      return L(i18n, "group.custom", "自定义 LLM 🗝️", "Custom LLM 🗝️");
    default:
      return L(i18n, "group.other", "其它服务", "Other Services");
  }
}

/**
 * 按 Group 0/1/2/3 分 <optgroup> 填充翻译/词典服务下拉框，
 * 自动展示 📍/🗝️/🔊 徽标与自定义重命名。
 */
export function populateServiceSelect(
  selectEl,
  servicesMod,
  settings = {},
  i18n = null,
  {
    type = "sentence",
    includeUnconfigured,
    includeDisabled = false,
    selectedId,
  } = {}
) {
  if (!selectEl) return [];

  const effIncludeUnconfigured =
    includeUnconfigured !== undefined
      ? Boolean(includeUnconfigured)
      : !settings?.hideUnconfiguredServices;

  let list = [];
  if (typeof servicesMod?.getSelectableServices === "function") {
    list = servicesMod.getSelectableServices(type === "all" ? null : type, settings, {
      includeUnconfigured: effIncludeUnconfigured,
      includeDisabled: Boolean(includeDisabled),
    });
  } else {
    const raw =
      type === "word"
        ? servicesMod?.DICT_SERVICES || []
        : type === "sentence"
          ? servicesMod?.SENTENCE_SERVICES || []
          : servicesMod?.SERVICE_LIST || [];
    list = raw.filter((svc) => {
      if (!includeDisabled && typeof servicesMod?.isServiceDisabled === "function") {
        if (servicesMod.isServiceDisabled(svc, settings)) return false;
      }
      if (!effIncludeUnconfigured && typeof servicesMod?.isServiceConfigured === "function") {
        if (!servicesMod.isServiceConfigured(svc, settings)) return false;
      }
      return true;
    });
  }

  list = Array.isArray(list) ? [...list] : [];

  // 若当前显式指定的 selectedId 属于同类型但不在过滤列表中，补入以免下拉回跳
  if (selectedId && !list.some((s) => s.id === selectedId)) {
    const selectedSvc =
      typeof servicesMod?.getService === "function"
        ? servicesMod.getService(selectedId)
        : (servicesMod?.SERVICE_LIST || []).find((s) => s.id === selectedId);
    if (
      selectedSvc &&
      (type === "all" || !type || selectedSvc.type === type)
    ) {
      list.push(selectedSvc);
    }
  }

  // 分组：按 0 -> 1 -> 2 -> 3（混合模式下词典归入独立 "word" 分组）
  const buckets = new Map();
  const groupOrder = type === "word" ? ["word", 0, 1, 2, 3] : [0, 1, 2, 3, "word"];

  for (const svc of list) {
    const gKey =
      svc.type === "word" && (type === "word" || type === "all" || !type)
        ? "word"
        : resolveServiceGroup(svc);
    if (!buckets.has(gKey)) buckets.set(gKey, []);
    buckets.get(gKey).push(svc);
  }

  const frag = document.createDocumentFragment();
  let matchedSelected = false;

  for (const gKey of groupOrder) {
    const groupItems = buckets.get(gKey);
    if (!groupItems || groupItems.length === 0) continue;

    const optgroup = document.createElement("optgroup");
    optgroup.label = getGroupLabel(gKey, i18n);

    for (const svc of groupItems) {
      const opt = document.createElement("option");
      opt.value = svc.id;
      opt.textContent = formatServiceLabel(svc, servicesMod, settings, i18n);
      if (selectedId && svc.id === selectedId) {
        opt.selected = true;
        matchedSelected = true;
      }
      optgroup.appendChild(opt);
    }
    frag.appendChild(optgroup);
  }

  // 清空旧选项后一次性挂载
  selectEl.textContent = "";
  selectEl.appendChild(frag);

  if (matchedSelected && selectedId) {
    selectEl.value = selectedId;
  } else if (selectEl.options?.length > 0 && !selectEl.value) {
    selectEl.selectedIndex = 0;
  }

  return list;
}

/**
 * 填充源/目标语言下拉框（支持 36 语种本地化显示与可选 auto 项）。
 */
export function populateLangSelect(
  selectEl,
  i18n = null,
  { includeAuto = true, selectedCode } = {}
) {
  if (!selectEl) return [];

  const isZh = detectIsZh(i18n);
  const uiLang = isZh ? "zh" : "en";
  const normSelected =
    selectedCode && String(selectedCode).toLowerCase() !== "auto"
      ? normalizeLangCode(selectedCode)
      : selectedCode
        ? "auto"
        : "";

  const frag = document.createDocumentFragment();
  const codes = [];
  let matched = false;

  if (includeAuto) {
    const autoOpt = document.createElement("option");
    autoOpt.value = "auto";
    autoOpt.textContent = L(i18n, "lang.auto", "自动检测", "Auto detect");
    if (normSelected === "auto") {
      autoOpt.selected = true;
      matched = true;
    }
    frag.appendChild(autoOpt);
    codes.push("auto");
  }

  const langList = Array.isArray(LANGS) ? LANGS : [];
  for (const lang of langList) {
    if (!lang || !lang.code || lang.code === "auto") continue;
    const opt = document.createElement("option");
    opt.value = lang.code;
    const label =
      (isZh ? lang.name : lang.enName) ||
      (typeof getLangName === "function" ? getLangName(lang.code, uiLang) : "") ||
      lang.enName ||
      lang.name ||
      lang.code;
    opt.textContent = label;
    if (normSelected && (lang.code === normSelected || lang.code === selectedCode)) {
      opt.selected = true;
      matched = true;
    }
    frag.appendChild(opt);
    codes.push(lang.code);
  }

  selectEl.textContent = "";
  selectEl.appendChild(frag);

  if (matched && normSelected) {
    selectEl.value = normSelected;
  } else if (selectEl.options?.length > 0 && !selectEl.value) {
    selectEl.selectedIndex = 0;
  }

  return codes;
}

// ───────────────────────────── 4. 词典富卡片渲染器 ─────────────────────────

/**
 * 渲染完整词典卡片：单词、英/美音标 + 🔊 按钮、词性 + 释义、词形变化、同义词、常见短语、双语例句。
 * 支持 `progressive: true` 层层递进模式（默认仅展示音标与核心释义，保持小巧；点击底部胶囊按需逐层展开词形/同义词/短语/例句）。
 * 根节点始终带有 data-native-context-menu="true" 以支持 Morz 原生右键复制。
 */
export function renderDictCard(
  dict,
  {
    i18n = null,
    fontSize,
    lineHeight,
    rtl = false,
    showPlayBtn = true,
    progressive = false,
    onPlayAudio,
    onLookupWord,
    onAsyncLayout,
  } = {}
) {
  const d = dict && typeof dict === "object" ? dict : {};
  const isZh = detectIsZh(i18n);
  const rootStyle = {};
  if (fontSize) rootStyle.fontSize = `${Number(fontSize)}px`;
  if (lineHeight) rootStyle.lineHeight = String(lineHeight);

  const root = el("div", {
    class: ["mzt-dict", rtl && "mzt-rtl", progressive && "is-progressive"],
    dir: rtl ? "rtl" : undefined,
    style: rootStyle,
    attrs: { "data-native-context-menu": "true" },
  });

  // 1) 词头与音标 + 发音按钮（第一层：始终展示）
  const wordStr = String(d.word || "").trim();
  const phonetics = Array.isArray(d.phonetics) ? d.phonetics.filter((p) => p && (p.text || p.audio)) : [];

  if (wordStr || phonetics.length > 0) {
    const head = el("div", { class: "mzt-dict-head" });
    if (wordStr) {
      head.appendChild(el("span", { class: "mzt-dict-word", text: wordStr }));
    }
    if (phonetics.length > 0) {
      const phWrap = el("div", { class: "mzt-phonetics" });
      for (const p of phonetics) {
        const labelStr = String(p.label || "").trim();
        const textStr = String(p.text || "").trim();
        const audioUrl = String(p.audio || "").trim();

        if (textStr) {
          const badge = el("span", { class: "mzt-phonetic" });
          const displayText = labelStr ? `${labelStr} ${textStr}` : textStr;
          badge.appendChild(document.createTextNode(displayText));
          if (audioUrl && showPlayBtn) {
            const playTitle = L(i18n, "btn.playAudio", "播放发音", "Play pronunciation");
            const audioBtn = el(
              "button",
              {
                type: "button",
                class: "mzt-audio-btn",
                title: labelStr ? `${playTitle} (${labelStr})` : playTitle,
                aria: { label: labelStr ? `${playTitle} ${labelStr}` : playTitle },
                on: {
                  click: (e) => {
                    e.stopPropagation();
                    onPlayAudio?.(audioUrl, p);
                  },
                  dblclick: (e) => e.stopPropagation(),
                },
              },
              svgIcon("volume", 12)
            );
            badge.appendChild(audioBtn);
          }
          phWrap.appendChild(badge);
        } else if (audioUrl && showPlayBtn) {
          const playTitle = L(i18n, "btn.playAudio", "播放发音", "Play pronunciation");
          const audioBtn = el(
            "button",
            {
              type: "button",
              class: "mzt-audio-btn",
              title: labelStr ? `${playTitle} (${labelStr})` : playTitle,
              aria: { label: labelStr ? `${playTitle} ${labelStr}` : playTitle },
              on: {
                click: (e) => {
                  e.stopPropagation();
                  onPlayAudio?.(audioUrl, p);
                },
                dblclick: (e) => e.stopPropagation(),
              },
            },
            svgIcon("volume", 12),
            labelStr ? el("span", { text: labelStr }) : null
          );
          phWrap.appendChild(audioBtn);
        }
      }
      if (phWrap.childNodes.length > 0) {
        head.appendChild(phWrap);
      }
    }
    root.appendChild(head);
  }

  // 2) 词性 + 释义列表（第一层：精简显示前 3 条核心词性；超出部分可一键展开）
  const rawMeanings = Array.isArray(d.meanings) ? d.meanings : [];
  const meaningsWrap = el("div", { class: "mzt-dict-meanings" });
  const defJoiner = isZh ? "；" : "; ";
  const parsedMeanings = [];

  for (const m of rawMeanings) {
    if (!m) continue;
    const rawDefs = Array.isArray(m.defs)
      ? m.defs
      : Array.isArray(m.definitions)
        ? m.definitions.map((item) => (typeof item === "string" ? item : item?.text || item?.definition || ""))
        : typeof m.defs === "string"
          ? [m.defs]
          : [];
    const defs = rawDefs.map((s) => String(s || "").trim()).filter(Boolean);
    if (defs.length === 0) continue;
    parsedMeanings.push({
      pos: String(m.pos || m.partOfSpeech || "").trim(),
      defs,
    });
  }

  const CORE_MEANING_LIMIT = 3;
  const extraMeaningRows = [];
  parsedMeanings.forEach((item, idx) => {
    const row = el("div", { class: "mzt-dict-meaning" });
    if (item.pos) {
      row.appendChild(el("span", { class: "mzt-pos", text: item.pos }));
    }
    row.appendChild(el("span", { class: "mzt-dict-defs", text: item.defs.join(defJoiner) }));
    if (progressive && idx >= CORE_MEANING_LIMIT) {
      row.hidden = true;
      row.classList.add("is-extra-meaning");
      extraMeaningRows.push(row);
    }
    meaningsWrap.appendChild(row);
  });

  if (extraMeaningRows.length > 0) {
    let meaningsExpanded = false;
    const moreMeaningsBtn = el("button", {
      type: "button",
      class: "mzt-dict-inline-more",
      text: isZh
        ? `+${extraMeaningRows.length} 条更多释义 ▾`
        : `+${extraMeaningRows.length} more meanings ▾`,
      on: {
        click: (e) => {
          e.stopPropagation();
          meaningsExpanded = !meaningsExpanded;
          for (const r of extraMeaningRows) r.hidden = !meaningsExpanded;
          moreMeaningsBtn.textContent = meaningsExpanded
            ? isZh
              ? "收起更多释义 ▴"
              : "Show fewer meanings ▴"
            : isZh
              ? `+${extraMeaningRows.length} 条更多释义 ▾`
              : `+${extraMeaningRows.length} more meanings ▾`;
          root.classList.toggle("is-expanded", meaningsExpanded || hasAnyOpenDetail());
          onAsyncLayout?.();
        },
        dblclick: (e) => e.stopPropagation(),
      },
    });
    meaningsWrap.appendChild(moreMeaningsBtn);
  }

  // 若无结构化 meanings 但存在 summaryText，兜底展示以免空白
  if (meaningsWrap.childNodes.length === 0 && typeof d.summaryText === "string" && d.summaryText.trim()) {
    meaningsWrap.appendChild(
      el(
        "div",
        { class: "mzt-dict-meaning" },
        el("span", { class: "mzt-dict-defs", text: d.summaryText.trim() })
      )
    );
  }

  if (meaningsWrap.childNodes.length > 0) {
    root.appendChild(meaningsWrap);
  }

  // ── 构建第二/三层按需详情区：词形变化、同义词、常见短语、双语例句 ──
  const detailPanels = [];
  const hasAnyOpenDetail = () => detailPanels.some((p) => !p.panel.hidden);

  // 辅助：在 progressive 模式下，为较长的短语/例句列表增加第三层分段展开（首展 3 条 + 展开其余）
  const appendListWithLayer3 = (container, items, renderItem) => {
    const LIMIT = 3;
    const hiddenNodes = [];
    items.forEach((item, idx) => {
      const node = renderItem(item, idx);
      if (progressive && idx >= LIMIT) {
        node.hidden = true;
        hiddenNodes.push(node);
      }
      container.appendChild(node);
    });
    if (hiddenNodes.length > 0) {
      let allShown = false;
      const moreBtn = el("button", {
        type: "button",
        class: "mzt-dict-inline-more",
        text: isZh ? `展开其余 ${hiddenNodes.length} 条 ▾` : `Show ${hiddenNodes.length} more ▾`,
        on: {
          click: (e) => {
            e.stopPropagation();
            allShown = !allShown;
            for (const n of hiddenNodes) n.hidden = !allShown;
            moreBtn.textContent = allShown
              ? isZh
                ? "收起部分 ▴"
                : "Show fewer ▴"
              : isZh
                ? `展开其余 ${hiddenNodes.length} 条 ▾`
                : `Show ${hiddenNodes.length} more ▾`;
            onAsyncLayout?.();
          },
          dblclick: (e) => e.stopPropagation(),
        },
      });
      container.appendChild(moreBtn);
    }
  };

  // 3) 词形变化
  const forms = Array.isArray(d.forms) ? d.forms.filter((f) => f && String(f.value || "").trim()) : [];
  if (forms.length > 0) {
    const panel = el("div", { class: "mzt-dict-detail-section", dataset: { section: "forms" } });
    const formsWrap = el("div", { class: "mzt-dict-forms" });
    for (const f of forms) {
      const fEl = el("span", { class: "mzt-dict-form" });
      const lbl = String(f.label || "").trim();
      if (lbl) fEl.appendChild(document.createTextNode(lbl));
      fEl.appendChild(el("strong", { text: String(f.value).trim() }));
      formsWrap.appendChild(fEl);
    }
    panel.appendChild(formsWrap);
    detailPanels.push({
      key: "forms",
      label: isZh ? "词形" : "Forms",
      count: forms.length,
      panel,
    });
  }

  // 4) 同义词
  const synonyms = Array.isArray(d.synonyms)
    ? d.synonyms.map((s) => String(s || "").trim()).filter(Boolean)
    : [];
  if (synonyms.length > 0) {
    const panel = el("div", { class: "mzt-dict-detail-section", dataset: { section: "synonyms" } });
    panel.appendChild(
      el("div", {
        class: "mzt-dict-section-title",
        text: L(i18n, "dict.synonyms", "同义词", "Synonyms"),
      })
    );
    const synWrap = el("div", { class: "mzt-dict-synonyms" });
    for (const syn of synonyms) {
      if (typeof onLookupWord === "function") {
        synWrap.appendChild(
          el("button", {
            type: "button",
            class: "mzt-synonym-tag is-clickable",
            text: syn,
            title: L(i18n, "dict.lookupWord", "查询「{word}」", 'Look up "{word}"', { word: syn }),
            on: {
              click: (e) => {
                e.stopPropagation();
                onLookupWord(syn);
              },
              dblclick: (e) => e.stopPropagation(),
            },
          })
        );
      } else {
        synWrap.appendChild(el("span", { class: "mzt-synonym-tag", text: syn }));
      }
    }
    panel.appendChild(synWrap);
    detailPanels.push({
      key: "synonyms",
      label: L(i18n, "dict.synonyms", "同义词", "Synonyms"),
      count: synonyms.length,
      panel,
    });
  }

  // 5) 常见短语
  const phrases = Array.isArray(d.phrases)
    ? d.phrases.filter((ph) => ph && String(ph.phrase || "").trim())
    : [];
  if (phrases.length > 0) {
    const panel = el("div", { class: "mzt-dict-detail-section", dataset: { section: "phrases" } });
    panel.appendChild(
      el("div", {
        class: "mzt-dict-section-title",
        text: L(i18n, "dict.phrases", "常见短语", "Common Phrases"),
      })
    );
    const phraseWrap = el("div", { class: "mzt-dict-phrases" });
    appendListWithLayer3(phraseWrap, phrases, (ph) => {
      const row = el("div", { class: "mzt-phrase" });
      row.appendChild(el("span", { class: "mzt-phrase-key", text: String(ph.phrase).trim() }));
      const mean = String(ph.meaning || "").trim();
      if (mean) {
        row.appendChild(el("span", { class: "mzt-phrase-val", text: mean }));
      }
      return row;
    });
    panel.appendChild(phraseWrap);
    detailPanels.push({
      key: "phrases",
      label: isZh ? "短语" : "Phrases",
      count: phrases.length,
      panel,
    });
  }

  // 6) 双语例句
  const examples = Array.isArray(d.examples)
    ? d.examples.filter((ex) => ex && String(ex.src || "").trim())
    : [];
  if (examples.length > 0) {
    const panel = el("div", { class: "mzt-dict-detail-section", dataset: { section: "examples" } });
    panel.appendChild(
      el("div", {
        class: "mzt-dict-section-title",
        text: L(i18n, "dict.examples", "双语例句", "Examples"),
      })
    );
    const exWrap = el("div", { class: "mzt-dict-examples" });
    appendListWithLayer3(exWrap, examples, (ex) => {
      const item = el("div", { class: "mzt-example" });
      item.appendChild(el("div", { class: "mzt-example-src", text: String(ex.src).trim() }));
      const dst = String(ex.dst || "").trim();
      if (dst) {
        item.appendChild(el("div", { class: "mzt-example-dst", text: dst }));
      }
      return item;
    });
    panel.appendChild(exWrap);
    detailPanels.push({
      key: "examples",
      label: isZh ? "例句" : "Examples",
      count: examples.length,
      panel,
    });
  }

  if (detailPanels.length > 0) {
    if (progressive) {
      root.classList.add("is-compact");
      const bar = el("div", { class: "mzt-dict-disclosure-bar" });
      const pillButtons = [];
      let expandAllBtn = null;

      const syncDisclosureState = () => {
        const openCount = detailPanels.filter((p) => !p.panel.hidden).length;
        const allOpen = openCount === detailPanels.length;
        root.classList.toggle("is-expanded", openCount > 0);
        root.classList.toggle("is-compact", openCount === 0);
        if (expandAllBtn) {
          expandAllBtn.textContent = allOpen
            ? isZh
              ? "收起 ▴"
              : "Collapse ▴"
            : isZh
              ? "全部展开 ▾"
              : "Expand all ▾";
          expandAllBtn.classList.toggle("is-active", allOpen);
        }
      };

      for (const item of detailPanels) {
        item.panel.hidden = true;
        const pill = el("button", {
          type: "button",
          class: "mzt-dict-pill",
          dataset: { section: item.key },
          aria: { expanded: "false" },
          text: `${item.label} ${item.count}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              const nextOpen = item.panel.hidden;
              item.panel.hidden = !nextOpen;
              pill.classList.toggle("is-active", nextOpen);
              pill.setAttribute("aria-expanded", String(nextOpen));
              syncDisclosureState();
              onAsyncLayout?.();
            },
            dblclick: (e) => e.stopPropagation(),
          },
        });
        pillButtons.push({ item, pill });
        bar.appendChild(pill);
      }

      if (detailPanels.length >= 2) {
        expandAllBtn = el("button", {
          type: "button",
          class: "mzt-dict-pill mzt-dict-pill-all",
          text: isZh ? "全部展开 ▾" : "Expand all ▾",
          on: {
            click: (e) => {
              e.stopPropagation();
              const shouldExpandAll = detailPanels.some((p) => p.panel.hidden);
              for (const { item, pill } of pillButtons) {
                item.panel.hidden = !shouldExpandAll;
                pill.classList.toggle("is-active", shouldExpandAll);
                pill.setAttribute("aria-expanded", String(shouldExpandAll));
              }
              syncDisclosureState();
              onAsyncLayout?.();
            },
            dblclick: (e) => e.stopPropagation(),
          },
        });
        bar.appendChild(expandAllBtn);
      }

      root.appendChild(bar);
      for (const item of detailPanels) {
        root.appendChild(item.panel);
      }
    } else {
      for (const item of detailPanels) {
        root.appendChild(item.panel);
      }
    }
  }

  return root;
}

// ───────────────────────────── 5. 逐句对照渲染器 ───────────────────────────

/**
 * 渲染逐句原文-译文对照列表/双栏；单句存在 p.error 时明确用 .mzt-error 高亮显示不吞错。
 */
export function renderSentencePairs(
  pairs,
  {
    i18n = null,
    fontSize,
    lineHeight,
    rtl = false,
    tableLayout = false,
    onCopyPair,
    onAsyncLayout,
  } = {}
) {
  const list = Array.isArray(pairs) ? pairs : [];
  const isZh = detectIsZh(i18n);
  const root = el("div", {
    class: ["mzt-pairs", tableLayout && "is-table"],
    attrs: { "data-native-context-menu": "true" },
  });

  const dstStyle = {};
  if (fontSize) dstStyle.fontSize = `${Number(fontSize)}px`;
  if (lineHeight) dstStyle.lineHeight = String(lineHeight);

  list.forEach((p, idx) => {
    if (!p || typeof p !== "object") return;
    const pairEl = el("div", {
      class: "mzt-pair",
      dataset: { index: String(idx) },
      title:
        typeof onCopyPair === "function"
          ? L(i18n, "hint.dblClickCopyPair", "双击复制此句译文", "Double-click to copy this sentence")
          : undefined,
      on:
        typeof onCopyPair === "function"
          ? {
              dblclick: (e) => {
                e.stopPropagation();
                onCopyPair(p, idx);
              },
            }
          : undefined,
    });

    const srcEl = el("div", { class: "mzt-pair-src" });
    srcEl.appendChild(renderRichTextFragment(String(p.src ?? ""), { isZh, onAsyncLayout }));
    pairEl.appendChild(srcEl);

    if (p.error || p.status === "error") {
      const errText = String(
        p.error || L(i18n, "err.sentenceFailed", "该句翻译失败", "Sentence translation failed")
      );
      pairEl.appendChild(
        el("div", {
          class: "mzt-pair-error mzt-error",
          role: "alert",
          text: errText,
        })
      );
    } else if (p.status === "loading") {
      pairEl.appendChild(
        el(
          "div",
          { class: "mzt-loading" },
          el("span", { class: "mzt-spinner", aria: { hidden: "true" } }),
          el("span", { text: L(i18n, "status.translating", "翻译中…", "Translating…") })
        )
      );
    } else if (p.status === "pending") {
      pairEl.appendChild(
        el("div", {
          class: ["mzt-pair-dst", "mzt-muted", rtl && "mzt-rtl"],
          dir: rtl ? "rtl" : undefined,
          style: dstStyle,
          text: "…",
        })
      );
    } else {
      const dstEl = el("div", {
        class: ["mzt-pair-dst", rtl && "mzt-rtl"],
        dir: rtl ? "rtl" : undefined,
        style: dstStyle,
      });
      dstEl.appendChild(renderRichTextFragment(String(p.dst ?? ""), { isZh, onAsyncLayout }));
      pairEl.appendChild(dstEl);
    }

    root.appendChild(pairEl);
  });

  return root;
}

// ───────────────────────────── 6. 加载 / 流式态渲染器 ──────────────────────

/**
 * 渲染加载中或流式增量输出状态。
 */
export function renderLoadingState(
  i18n = null,
  { partialText = "", rtl = false, fontSize, lineHeight, onCancel } = {}
) {
  const wrap = el("div", {
    class: "mzt-loading-wrap",
    attrs: { "data-native-context-menu": "true" },
  });

  const textStyle = {};
  if (fontSize) textStyle.fontSize = `${Number(fontSize)}px`;
  if (lineHeight) textStyle.lineHeight = String(lineHeight);

  const partial = String(partialText ?? "");
  if (partial) {
    wrap.appendChild(
      el("div", {
        class: ["mzt-result", "mzt-streaming-cursor", rtl && "mzt-rtl"],
        dir: rtl ? "rtl" : undefined,
        style: textStyle,
        text: partial,
        attrs: { "data-native-context-menu": "true" },
      })
    );
  }

  const bar = el(
    "div",
    { class: "mzt-loading", role: "status", aria: { live: "polite" } },
    el("span", { class: "mzt-spinner", aria: { hidden: "true" } }),
    el("span", {
      text: partial
        ? L(i18n, "status.streaming", "生成中…", "Streaming…")
        : L(i18n, "status.translating", "翻译中…", "Translating…"),
    })
  );

  if (typeof onCancel === "function") {
    bar.appendChild(
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: {
            click: (e) => {
              e.stopPropagation();
              onCancel();
            },
            dblclick: (e) => e.stopPropagation(),
          },
        },
        svgIcon("cancel", 12),
        el("span", { text: L(i18n, "btn.cancel", "取消", "Cancel") })
      )
    );
  }

  wrap.appendChild(bar);
  return wrap;
}

// ───────────────────────────── 7. 错误态渲染器 ─────────────────────────────

/**
 * 渲染高对比错误卡片，附带可选「重试 / 切换免密引擎 / 申请 API 密钥 / 切换服务 / 打开设置」快捷动作。
 */
export function renderErrorState(
  errorMsg,
  {
    i18n = null,
    serviceId = "",
    settings = null,
    onRetry,
    onOpenSettings,
    onSwitchService,
    onSwitchFree,
  } = {}
) {
  const isZh = detectIsZh(i18n);
  const msg = String(
    errorMsg || L(i18n, "err.unknown", "翻译失败，请稍后重试", "Translation failed")
  );
  const isAuthOrKeyIssue =
    /密钥|api\s*key|token|unconfigured|401|403|unauthorized|forbidden|secret|尚未配置/i.test(msg);
  const consoleInfo = serviceId ? getServiceConsoleInfo(serviceId, settings) : null;

  const box = el("div", {
    class: "mzt-error mzt-error-box",
    role: "alert",
    attrs: { "data-native-context-menu": "true" },
  });

  const msgRow = el(
    "div",
    { class: "mzt-row", style: { alignItems: "flex-start" } },
    svgIcon("alert", 14),
    el("span", { class: "mzt-grow", text: msg })
  );
  box.appendChild(msgRow);

  if (isAuthOrKeyIssue) {
    box.appendChild(
      el("div", {
        class: "mzt-error-hint",
        text: isZh
          ? "提示：无需配置密钥也能使用内置免密引擎（如必应、火山网页、有道）；如需继续使用当前服务，请前往控制台申请并填写密钥。"
          : "Tip: Built-in free engines (Bing, Volcengine Web, Youdao) work with zero API key. Or open the provider console to configure a key.",
      })
    );
  }

  if (onRetry || onSwitchService || onOpenSettings || onSwitchFree || (isAuthOrKeyIssue && consoleInfo?.url)) {
    const actionsRow = el("div", { class: "mzt-error-actions" });
    if (isAuthOrKeyIssue && typeof onSwitchFree === "function") {
      actionsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-primary",
            on: {
              click: (e) => {
                e.stopPropagation();
                onSwitchFree();
              },
              dblclick: (e) => e.stopPropagation(),
            },
          },
          svgIcon("sparkle", 12),
          el("span", { text: isZh ? "切回免密必应立即翻译" : "Use Free Bing Now" })
        )
      );
    }
    if (isAuthOrKeyIssue && consoleInfo?.url) {
      actionsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            title: consoleInfo.url,
            on: {
              click: (e) => {
                e.stopPropagation();
                openExternalUrl(consoleInfo.url);
              },
              dblclick: (e) => e.stopPropagation(),
            },
          },
          svgIcon("external", 12),
          el("span", { text: isZh ? "申请 / 控制台" : "API Console" })
        )
      );
    }
    if (typeof onRetry === "function") {
      actionsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            on: {
              click: (e) => {
                e.stopPropagation();
                onRetry();
              },
              dblclick: (e) => e.stopPropagation(),
            },
          },
          svgIcon("refresh", 12),
          el("span", { text: L(i18n, "btn.retry", "重试", "Retry") })
        )
      );
    }
    if (typeof onSwitchService === "function") {
      actionsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            on: {
              click: (e) => {
                e.stopPropagation();
                onSwitchService();
              },
              dblclick: (e) => e.stopPropagation(),
            },
          },
          svgIcon("languages", 12),
          el("span", { text: L(i18n, "btn.switchService", "切换服务", "Switch service") })
        )
      );
    }
    if (typeof onOpenSettings === "function") {
      actionsRow.appendChild(
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            on: {
              click: (e) => {
                e.stopPropagation();
                onOpenSettings();
              },
              dblclick: (e) => e.stopPropagation(),
            },
          },
          svgIcon("settings", 12),
          el("span", { text: L(i18n, "btn.openSettings", "打开设置", "Settings") })
        )
      );
    }
    box.appendChild(actionsRow);
  }

  return box;
}

// ───────────────────────────── 8. 统一任务结果渲染器 ───────────────────────

function isSentencePairsTask(task) {
  if (!task || !Array.isArray(task.pairs) || task.pairs.length === 0) return false;
  if (task.dict) return false;
  return (
    task.bySentence === true ||
    task.mode === "bySentence" ||
    task.mode === "sentence"
  );
}

/**
 * 统一根据 Task 对象状态与模式渲染结果内容。
 * 铁律：
 * 1. 若 task.dict 存在，仅渲染 renderDictCard，绝不重复渲染 task.result！
 * 2. 若逐句模式且 task.pairs 非空，渲染 renderSentencePairs（单句错误高亮不吞错）。
 * 3. 自动按目标语言设置 RTL dir="rtl"。
 * 4. 所有结果容器携带 data-native-context-menu="true"。
 */
export function renderTaskResultContent(task, opts = {}) {
  const {
    i18n = null,
    fontSize,
    lineHeight,
    tableLayout = false,
    showPlayBtn = true,
    progressiveDict = false,
    settings = null,
    onPlayAudio,
    onLookupWord,
    onCopyPair,
    onRetry,
    onCancel,
    onOpenSettings,
    onSwitchService,
    onSwitchFree,
    onTranslateNow,
    onAsyncLayout,
  } = opts;

  if (!task) {
    return el("div", {
      class: "mzt-empty",
      text: L(i18n, "status.empty", "选中文本或输入内容以翻译", "Select text or type to translate"),
      attrs: { "data-native-context-menu": "true" },
    });
  }

  const rtl = Boolean(task.to && isRtlLang(task.to));
  const textStyle = {};
  if (fontSize) textStyle.fontSize = `${Number(fontSize)}px`;
  if (lineHeight) textStyle.lineHeight = String(lineHeight);

  // 1) 等待手动翻译状态
  if (task.status === "waiting") {
    const wrap = el("div", {
      class: "mzt-empty",
      attrs: { "data-native-context-menu": "true" },
    });
    wrap.appendChild(
      el("div", {
        text: L(
          i18n,
          "status.waiting",
          "已关闭自动翻译，点击按钮开始翻译",
          "Auto-translate is off. Click Translate to start."
        ),
      })
    );
    if (typeof onTranslateNow === "function") {
      wrap.appendChild(
        el(
          "div",
          { style: { marginTop: "8px" } },
          el(
            "button",
            {
              type: "button",
              class: "mzt-btn mzt-primary",
              on: {
                click: (e) => {
                  e.stopPropagation();
                  onTranslateNow(task);
                },
                dblclick: (e) => e.stopPropagation(),
              },
            },
            svgIcon("translate", 13),
            el("span", { text: L(i18n, "btn.translate", "翻译", "Translate") })
          )
        )
      );
    }
    return wrap;
  }

  // 2) 跳过状态（例如命中禁用源语言）
  if (task.status === "skipped") {
    const reasonMsg =
      task.skipReason === "disabled_language"
        ? L(
            i18n,
            "status.skippedDisabledLang",
            "源语言已配置为跳过自动翻译",
            "Source language is in the auto-translate skip list"
          )
        : L(i18n, "status.skipped", "已跳过翻译", "Translation skipped");
    const box = el("div", {
      class: "mzt-warn-banner",
      attrs: { "data-native-context-menu": "true" },
    });
    box.appendChild(el("div", { text: reasonMsg }));
    const triggerFn = onTranslateNow || onRetry;
    if (typeof triggerFn === "function" && task.raw) {
      box.appendChild(
        el(
          "div",
          { class: "mzt-error-actions" },
          el(
            "button",
            {
              type: "button",
              class: "mzt-btn mzt-ghost",
              on: {
                click: (e) => {
                  e.stopPropagation();
                  triggerFn(task);
                },
                dblclick: (e) => e.stopPropagation(),
              },
            },
            svgIcon("translate", 12),
            el("span", { text: L(i18n, "btn.translateAnyway", "仍然翻译", "Translate anyway") })
          )
        )
      );
    }
    return box;
  }

  // 3) 已取消状态
  if (task.status === "cancelled") {
    const wrap = el("div", {
      class: "mzt-empty",
      attrs: { "data-native-context-menu": "true" },
    });
    wrap.appendChild(el("div", { text: L(i18n, "status.cancelled", "已取消翻译", "Translation cancelled") }));
    if (typeof onRetry === "function" && task.raw) {
      wrap.appendChild(
        el(
          "div",
          { style: { marginTop: "6px" } },
          el(
            "button",
            {
              type: "button",
              class: "mzt-btn mzt-ghost",
              on: {
                click: (e) => {
                  e.stopPropagation();
                  onRetry(task);
                },
                dblclick: (e) => e.stopPropagation(),
              },
            },
            svgIcon("refresh", 12),
            el("span", { text: L(i18n, "btn.retry", "重试", "Retry") })
          )
        )
      );
    }
    return wrap;
  }

  // 4) 加载 / 流式输出状态
  if (task.status === "loading" || task.status === "streaming" || task.streaming === true) {
    if (isSentencePairsTask(task)) {
      const wrap = el("div", {
        class: "mzt-result-wrap",
        style: { display: "flex", flexDirection: "column", gap: "6px" },
        attrs: { "data-native-context-menu": "true" },
      });
      wrap.appendChild(
        renderSentencePairs(task.pairs, {
          i18n,
          fontSize,
          lineHeight,
          rtl,
          tableLayout,
          onCopyPair,
        })
      );
      wrap.appendChild(renderLoadingState(i18n, { partialText: "", onCancel }));
      return wrap;
    }

    return renderLoadingState(i18n, {
      partialText: task.result || "",
      rtl,
      fontSize,
      lineHeight,
      onCancel,
    });
  }

  // 5) 失败错误状态
  if (task.status === "error") {
    const errEl = renderErrorState(task.error, {
      i18n,
      serviceId: task.requestedService || task.service || "",
      settings,
      onRetry,
      onOpenSettings,
      onSwitchService,
      onSwitchFree,
    });
    if (isSentencePairsTask(task)) {
      const wrap = el("div", {
        style: { display: "flex", flexDirection: "column", gap: "6px" },
        attrs: { "data-native-context-menu": "true" },
      });
      wrap.appendChild(errEl);
      wrap.appendChild(
        renderSentencePairs(task.pairs, {
          i18n,
          fontSize,
          lineHeight,
          rtl,
          tableLayout,
          onCopyPair,
        })
      );
      return wrap;
    }
    return errEl;
  }

  // 6) 词典模式 —— 铁律：若 task.dict 存在，仅渲染词典卡片，绝不重复渲染 task.result！
  if (task.dict && typeof task.dict === "object") {
    return renderDictCard(task.dict, {
      i18n,
      fontSize,
      lineHeight,
      rtl,
      showPlayBtn,
      progressive: Boolean(progressiveDict),
      onPlayAudio,
      onLookupWord,
      onAsyncLayout,
    });
  }

  // 7) 逐句对照模式
  if (isSentencePairsTask(task)) {
    const pairsEl = renderSentencePairs(task.pairs, {
      i18n,
      fontSize,
      lineHeight,
      rtl,
      tableLayout,
      onCopyPair,
      onAsyncLayout,
    });
    const hasPartialError =
      Boolean(task.error) ||
      (Array.isArray(task.partialErrors) && task.partialErrors.length > 0);
    if (hasPartialError) {
      const wrap = el("div", {
        style: { display: "flex", flexDirection: "column", gap: "6px" },
        attrs: { "data-native-context-menu": "true" },
      });
      const warnText =
        task.error ||
        L(
          i18n,
          "err.partialFailed",
          "部分句子翻译失败（{count} 句）",
          "{count} sentence(s) failed",
          { count: task.partialErrors.length }
        );
      wrap.appendChild(el("div", { class: "mzt-warn-banner", role: "alert", text: warnText }));
      wrap.appendChild(pairsEl);
      return wrap;
    }
    return pairsEl;
  }

  // 8) 普通文本译文（自动 RTL + 公式/Markdown 富渲染 + 原生右键复制）
  const resultText = String(task.result ?? "");
  if (!resultText) {
    return el("div", {
      class: "mzt-empty",
      text: L(i18n, "status.emptyResult", "暂无译文", "No translation yet"),
      attrs: { "data-native-context-menu": "true" },
    });
  }

  const resultEl = el("div", {
    class: ["mzt-result", rtl && "mzt-rtl"],
    dir: rtl ? "rtl" : undefined,
    style: textStyle,
    attrs: { "data-native-context-menu": "true" },
  });
  resultEl.appendChild(
    renderRichTextFragment(resultText, {
      isZh: detectIsZh(i18n),
      onAsyncLayout,
    })
  );
  return resultEl;
}

// ───────────────────────────── 9. 剪贴板复制与轻提示 ───────────────────────

/**
 * 优先使用 ctx.ui.copy，降级 navigator.clipboard.writeText，并显示轻提示。
 */
export async function copyText(ctx, text, i18n = null) {
  const str = String(text ?? "");
  if (!str) return false;

  let copied = false;
  if (typeof ctx?.ui?.copy === "function") {
    try {
      await ctx.ui.copy(str);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied && typeof globalThis.navigator !== "undefined" && globalThis.navigator.clipboard?.writeText) {
    try {
      await globalThis.navigator.clipboard.writeText(str);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied && typeof document !== "undefined" && document.body) {
    try {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      copied = Boolean(document.execCommand?.("copy"));
      ta.remove();
    } catch {
      copied = false;
    }
  }

  try {
    if (copied) {
      const compact = str.replace(/\s+/g, " ").trim();
      const preview = compact.length > 50 ? `${compact.slice(0, 50)}…` : compact;
      notifyPlugin(
        ctx,
        L(i18n, "msg.copiedPreview", "已复制：{preview}", "Copied: {preview}", { preview }),
        { kind: "success", timeout: 2200 }
      );
    } else {
      notifyPlugin(
        ctx,
        L(i18n, "err.copyFailed", "复制失败，请手动选中复制", "Copy failed, please copy manually"),
        { kind: "error", timeout: 3500 }
      );
    }
  } catch {
    // 忽略通知异常
  }

  return copied;
}
