#!/usr/bin/env node
// Morz 0.3.15 / SDK v1.19 宿主契约与 UI/UX 全链路离线确定性回归测试套件
//
// 特性：
// - 直接加载 dist/manifest.json、dist/styles.css，并通过 `new Function("module", "exports", code)`
//   以与 Morz 真实 loader 完全一致的方式求值 dist/main.js；
// - 默认 100% 离线确定性（所有 ctx.http / fetch 均由内置 Mock 路由器毫秒级响应，零外网等待）；
// - 支持命令行参数 `--live` 追加真实网络 Bing 翻译 + 有道词典冒烟探活；
// - 完整验证 6 大契约与 UI/UX 回归领域，以及停用/卸载零残留、零监听泄漏、音频与计时器全停。
//
// 运行方式：
//   npm run test:host          # 100% 离线确定性全量回归（<5s）
//   node test/host-sim.js --live  # 离线全量回归 + 真网 Bing/有道词典冒烟探活

"use strict";

const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const LIVE_MODE = process.argv.includes("--live");
const START_TIME = Date.now();
const REAL_FETCH = globalThis.fetch;

const ROOT_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const DIST_MANIFEST_PATH = path.join(DIST_DIR, "manifest.json");
const DIST_MAIN_PATH = path.join(DIST_DIR, "main.js");
const DIST_STYLES_PATH = path.join(DIST_DIR, "styles.css");

// ───────────────────────────── 基础异步与断言工具 ─────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function flushMicrotasks(rounds = 6) {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
  await sleep(12);
}

async function waitFor(predicate, { timeoutMs = 1500, intervalMs = 10 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    try {
      const val = predicate();
      if (val) return val;
    } catch {
      // 等待条件就绪
    }
    await sleep(intervalMs);
  }
  return predicate();
}

function matchNetworkPattern(pattern, url) {
  if (typeof pattern !== "string" || typeof url !== "string" || !pattern || !url) return false;
  const parts = pattern.split("*");
  if (parts.length === 1) return url === pattern;
  if (parts[0] && !url.startsWith(parts[0])) return false;
  let pos = parts[0].length;
  for (let i = 1; i < parts.length - 1; i++) {
    const seg = parts[i];
    if (!seg) continue;
    const idx = url.indexOf(seg, pos);
    if (idx === -1) return false;
    pos = idx + seg.length;
  }
  const last = parts[parts.length - 1];
  if (last) {
    if (url.length - last.length < pos) return false;
    return url.endsWith(last);
  }
  return true;
}

// ───────────────────────────── 断言收集器 ────────────────────────────────────

const allResults = [];
const failures = [];
let currentGroup = "General";

function group(name) {
  currentGroup = name;
}

function check(name, ok, detail = "") {
  const passed = Boolean(ok);
  const entry = { group: currentGroup, name, ok: passed, detail: passed ? "" : String(detail || "") };
  allResults.push(entry);
  if (!passed) {
    failures.push(entry);
  }
  return passed;
}

// ───────────────────────────── jsdom 宿主环境与监听泄漏追踪 ────────────────────

const distStylesCss = fs.existsSync(DIST_STYLES_PATH) ? fs.readFileSync(DIST_STYLES_PATH, "utf8") : "";
const distMainCode = fs.existsSync(DIST_MAIN_PATH) ? fs.readFileSync(DIST_MAIN_PATH, "utf8") : "";
const distManifestRaw = fs.existsSync(DIST_MANIFEST_PATH) ? fs.readFileSync(DIST_MANIFEST_PATH, "utf8") : "{}";
const distManifest = JSON.parse(distManifestRaw);

const dom = new JSDOM(
  `<!doctype html>
  <html lang="zh" data-appearance="light">
    <head>
      <style id="morz-plugin-styles">${distStylesCss}</style>
    </head>
    <body>
      <div id="morz">
        <main class="editor-pane">
          <div class="cm-editor">
            <div class="cm-content" contenteditable="true"></div>
          </div>
          <article class="reading-view">
            <p class="reading-para">Reading mode selection text.</p>
          </article>
        </main>
        <div class="statusbar"></div>
        <aside class="right-panel"><div class="rp-body"></div></aside>
        <section class="main-view-host">
          <div class="view-toolbar"></div>
          <div class="plugin-view"></div>
        </section>
      </div>
    </body>
  </html>`,
  {
    pretendToBeVisual: true,
    url: "https://tauri.localhost/",
  }
);

const { window } = dom;
Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true, writable: true });
Object.defineProperty(window, "innerHeight", { value: 800, configurable: true, writable: true });

// 补齐 PointerEvent（jsdom 默认未内置）
if (typeof window.PointerEvent === "undefined") {
  class PointerEventPolyfill extends window.MouseEvent {
    constructor(type, params = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.pointerType = params.pointerType ?? "mouse";
      this.isPrimary = params.isPrimary ?? true;
    }
  }
  window.PointerEvent = PointerEventPolyfill;
}

if (typeof window.WheelEvent === "undefined") {
  class WheelEventPolyfill extends window.MouseEvent {
    constructor(type, params = {}) {
      super(type, params);
      this.deltaX = params.deltaX ?? 0;
      this.deltaY = params.deltaY ?? 0;
      this.deltaZ = params.deltaZ ?? 0;
      this.deltaMode = params.deltaMode ?? 0;
    }
  }
  window.WheelEvent = WheelEventPolyfill;
}

// 补齐 getBoundingClientRect：若元素带 inline left/top/width/height，准确返回盒模型以验证拖拽与缩放
const origGetBoundingClientRect = window.HTMLElement.prototype.getBoundingClientRect;
window.HTMLElement.prototype.getBoundingClientRect = function patchedRect() {
  if (this.__mockRect) {
    return { ...this.__mockRect };
  }
  const st = this.style;
  const w = parseFloat(st?.width);
  const h = parseFloat(st?.height);
  const l = parseFloat(st?.left);
  const t = parseFloat(st?.top);
  if (Number.isFinite(w) || Number.isFinite(h) || Number.isFinite(l) || Number.isFinite(t)) {
    const width = Number.isFinite(w) ? w : 340;
    const height = Number.isFinite(h) ? h : 220;
    const left = Number.isFinite(l) ? l : 8;
    const top = Number.isFinite(t) ? t : 8;
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON() {
        return this;
      },
    };
  }
  return origGetBoundingClientRect.call(this);
};

// 同步暴露 DOM 全局变量（与真实渲染进程一致）
globalThis.window = window;
globalThis.document = window.document;
globalThis.Node = window.Node;
globalThis.Element = window.Element;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Event = window.Event;
globalThis.CustomEvent = window.CustomEvent;
globalThis.MouseEvent = window.MouseEvent;
globalThis.KeyboardEvent = window.KeyboardEvent;
globalThis.PointerEvent = window.PointerEvent;
globalThis.DocumentFragment = window.DocumentFragment;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
window.requestAnimationFrame = globalThis.requestAnimationFrame;
window.cancelAnimationFrame = globalThis.cancelAnimationFrame;

// 音频 / Blob URL / 系统 TTS 追踪
const audioState = {
  instances: [],
  createdBlobs: [],
  revokedBlobs: [],
  ttsSpoken: [],
  ttsCancelCount: 0,
  reset() {
    this.instances.length = 0;
    this.createdBlobs.length = 0;
    this.revokedBlobs.length = 0;
    this.ttsSpoken.length = 0;
    this.ttsCancelCount = 0;
  },
};

let blobSeq = 0;
globalThis.URL.createObjectURL = (blob) => {
  const u = `blob:morz-test/${++blobSeq}?type=${encodeURIComponent(blob?.type || "")}&size=${blob?.size || 0}`;
  audioState.createdBlobs.push(u);
  return u;
};
globalThis.URL.revokeObjectURL = (u) => {
  audioState.revokedBlobs.push(u);
};
window.URL.createObjectURL = globalThis.URL.createObjectURL;
window.URL.revokeObjectURL = globalThis.URL.revokeObjectURL;

class MockAudio {
  constructor(src) {
    this.src = src;
    this.played = false;
    this.paused = false;
    this._listeners = new Map();
    audioState.instances.push(this);
  }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this._listeners.get(type)?.delete(fn);
  }
  play() {
    this.played = true;
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}
globalThis.Audio = MockAudio;
window.Audio = MockAudio;

class MockSpeechSynthesisUtterance {
  constructor(text) {
    this.text = text;
    this.lang = "";
    this.onend = null;
    this.onerror = null;
  }
}
globalThis.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
window.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
window.speechSynthesis = {
  speak(utter) {
    audioState.ttsSpoken.push({ text: utter.text, lang: utter.lang });
    setTimeout(() => utter.onend?.(), 0);
  },
  cancel() {
    audioState.ttsCancelCount++;
  },
};

// 追踪 document 与 window 级事件监听（用于验证停用零泄漏）
function instrumentListenerTracker(target) {
  const active = [];
  const origAdd = target.addEventListener.bind(target);
  const origRemove = target.removeEventListener.bind(target);
  const normCapture = (opts) => (typeof opts === "boolean" ? opts : Boolean(opts && opts.capture));

  target.addEventListener = (type, listener, options) => {
    const capture = normCapture(options);
    const exists = active.some((e) => e.type === type && e.listener === listener && e.capture === capture);
    if (!exists && typeof listener === "function") {
      active.push({ type, listener, capture });
    }
    return origAdd(type, listener, options);
  };
  target.removeEventListener = (type, listener, options) => {
    const capture = normCapture(options);
    const idx = active.findIndex((e) => e.type === type && e.listener === listener && e.capture === capture);
    if (idx >= 0) active.splice(idx, 1);
    return origRemove(type, listener, options);
  };
  return {
    list: () => active.map((e) => `${e.type}${e.capture ? ":capture" : ""}`),
    count: () => active.length,
  };
}

const docListenerTracker = instrumentListenerTracker(window.document);
const winListenerTracker = instrumentListenerTracker(window);

// 模拟 Morz 真实宿主在 #morz 根节点绑定的阅读模式捕获阶段单字符 keydown 拦截器！
let globalReadingInterceptorEnabled = false;
const morzRootEl = window.document.getElementById("morz");
morzRootEl.addEventListener(
  "keydown",
  (e) => {
    if (!globalReadingInterceptorEnabled) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key && e.key.length === 1) {
      e.preventDefault();
    }
  },
  true
);

// ───────────────────────────── 离线确定性 Mock 网络路由器 ────────────────────

const mockNet = {
  requests: [],
  allowLive: false,
  customHandler: null,
  reset() {
    this.requests.length = 0;
    this.customHandler = null;
  },
};

function mockTranslateText(engine, targetLang, srcText) {
  const s = String(srcText || "");
  if (engine === "bing" && s === "Hello world." && (targetLang === "zh-Hans" || targetLang === "zh-CN")) {
    return "你好，世界。";
  }
  const tagMap = {
    bing: "必应",
    huoshanweb: "火山",
    google: "Google",
    mymemory: "MyMemory",
    youdao: "有道",
    llm: "LLM",
    deepl: "DeepL",
  };
  return `[${tagMap[engine] || engine}:${targetLang || "zh-Hans"}] ${s}`;
}

async function handleMockHttp(url, init = {}) {
  const method = String(init.method || "GET").toUpperCase();
  const parsed = new URL(url);
  const record = {
    url,
    host: parsed.host,
    pathname: parsed.pathname,
    method,
    responseType: init.responseType || "text",
    headers: init.headers || {},
    body: init.body,
  };
  mockNet.requests.push(record);

  if (typeof mockNet.customHandler === "function") {
    const override = await mockNet.customHandler(url, init, parsed);
    if (override) return override;
  }

  // 1. Bing 免费翻译（支持单条与批量数组）
  if (parsed.hostname === "edge.microsoft.com" && parsed.pathname.includes("/translate/translatetext")) {
    const to = parsed.searchParams.get("to") || "zh-Hans";
    const items = JSON.parse(String(init.body || "[]"));
    if (items.some((x) => String(x).includes("__FAIL_SENTENCE__"))) {
      return {
        status: 400,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ error: { code: 400001, message: "Mock simulated sentence error" } }),
      };
    }
    const resp = items.map((t) => ({
      detectedLanguage: { language: "en", score: 1.0 },
      translations: [{ text: mockTranslateText("bing", to, t), to }],
    }));
    return { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(resp) };
  }

  // 2. 火山网页版
  if (parsed.hostname === "translate.volcengine.com" && parsed.pathname.includes("/crx/translate/v1")) {
    const payload = JSON.parse(String(init.body || "{}"));
    const text = String(payload.text || "");
    if (text.includes("__FAIL_SENTENCE__")) {
      return {
        status: 400,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ base_resp: { status_code: 400, status_message: "Mock Huoshan sentence failure" } }),
      };
    }
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        base_resp: { status_code: 0 },
        translation: mockTranslateText("huoshanweb", payload.target_language || "zh", text),
        detected_language: "en",
      }),
    };
  }

  // 3. Google / Google (API)
  if (
    (parsed.hostname === "translate.googleapis.com" || parsed.hostname === "translate.google.com") &&
    parsed.pathname.includes("/translate_a/single")
  ) {
    const q = parsed.searchParams.get("q") || "";
    const tl = parsed.searchParams.get("tl") || "zh-CN";
    if (q.includes("__FAIL_SENTENCE__")) {
      return { status: 400, headers: {}, body: "Mock Google sentence failure" };
    }
    const out = [[[mockTranslateText("google", tl, q), q, null, null, 10]], null, "en"];
    return { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(out) };
  }

  // 4. MyMemory
  if (parsed.hostname === "api.mymemory.translated.net" && parsed.pathname === "/get") {
    const q = parsed.searchParams.get("q") || "";
    const lp = parsed.searchParams.get("langpair") || "en|zh-CN";
    if (q.includes("__FAIL_SENTENCE__")) {
      return { status: 400, headers: {}, body: JSON.stringify({ responseStatus: 400, responseDetails: "Mock MyMemory failure" }) };
    }
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        responseStatus: 200,
        responseData: { translatedText: mockTranslateText("mymemory", lp, q) },
      }),
    };
  }

  // 5. 有道词典 JSON API
  if (parsed.hostname === "dict.youdao.com" && parsed.pathname.includes("/jsonapi_s")) {
    const word = parsed.searchParams.get("q") || "hello";
    const data = {
      ec: {
        word: {
          "return-phrase": word,
          ukphone: "həˈləʊ",
          usphone: "həˈloʊ",
          trs: [
            { pos: "int.", tran: "喂，你好" },
            { pos: "n.", tran: "问候，招呼" },
          ],
          wfs: [{ wf: { name: "复数", value: `${word}s` } }],
        },
      },
      syno: { synos: [{ syno: { ws: ["hi", "greetings"] } }] },
      phrs: {
        phrs: [
          {
            phr: {
              headword: `say ${word}`,
              trs: [{ tr: { l: { i: "打招呼" } } }],
            },
          },
        ],
      },
      blng_sents_part: {
        "sentence-pair": [
          {
            sentence: `Say ${word} to the world.`,
            "sentence-translation": "向世界问好。",
          },
        ],
      },
    };
    return { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(data) };
  }

  // 6. 有道词典发音音频（responseType: "bytes"）
  if (parsed.hostname === "dict.youdao.com" && parsed.pathname.includes("/dictvoice")) {
    const mp3Header = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03]);
    return {
      status: 200,
      headers: { "content-type": "audio/mpeg" },
      bytes: mp3Header,
      body: "",
    };
  }

  // 7. FreeDictionaryAPI
  if (parsed.hostname === "api.dictionaryapi.dev") {
    const word = decodeURIComponent(parsed.pathname.split("/").pop() || "hello");
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        {
          word,
          phonetics: [{ text: "/həˈloʊ/", audio: "https://api.dictionaryapi.dev/media/hello-us.mp3" }],
          meanings: [
            {
              partOfSpeech: "exclamation",
              definitions: [{ definition: "used as a greeting", example: "Hello, world!" }],
              synonyms: ["hi"],
            },
          ],
        },
      ]),
    };
  }

  // 8. DeepL Free / Pro
  if (parsed.hostname === "api-free.deepl.com" || parsed.hostname === "api.deepl.com") {
    const body = JSON.parse(String(init.body || "{}"));
    const texts = Array.isArray(body.text) ? body.text : [String(body.text || "")];
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        translations: texts.map((t) => ({
          detected_source_language: "EN",
          text: mockTranslateText("deepl", body.target_lang || "ZH", t),
        })),
      }),
    };
  }

  // 9. OpenAI / DeepSeek / OpenRouter / CustomGPT 兼容端点
  if (
    parsed.hostname === "api.openai.com" ||
    parsed.hostname === "api.deepseek.com" ||
    parsed.hostname === "openrouter.ai" ||
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1"
  ) {
    return {
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        choices: [{ message: { content: "[LLM] 你好，世界。" } }],
      }),
    };
  }

  throw new Error(`Unexpected unmocked offline HTTP request: ${method} ${url}`);
}

// 拦截原生 fetch（防止离线模式下流式/自定义端点意外访问外网）
globalThis.fetch = async (url, init = {}) => {
  if (mockNet.allowLive && REAL_FETCH) {
    return REAL_FETCH(url, init);
  }
  const r = await handleMockHttp(String(url), init);
  const headersMap = new Map(Object.entries(r.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    ok: r.status >= 200 && r.status < 300,
    status: r.status,
    headers: {
      get: (k) => headersMap.get(String(k).toLowerCase()) || null,
      forEach: (cb) => headersMap.forEach((v, k) => cb(v, k)),
    },
    text: async () => String(r.body || ""),
    json: async () => JSON.parse(String(r.body || "null")),
    arrayBuffer: async () => (r.bytes ? r.bytes.buffer : new TextEncoder().encode(String(r.body || "")).buffer),
    body: null,
  };
};
window.fetch = globalThis.fetch;

// ───────────────────────────── 插件加载器（与 Morz 真实 loader 完全一致）────

function loadPluginBundle(code = distMainCode) {
  const mod = { exports: {} };
  // 与 Morz 真实宿主 plugin loader 一致：Function("module", "exports", code)
  new Function("module", "exports", code)(mod, mod.exports);
  return mod.exports.default || mod.exports;
}

// ───────────────────────────── 完整 Morz 0.3.15 / SDK v1.19 宿主模拟器 ──────

function createMorzHost({
  manifestOverride = null,
  initialKv = {},
  initialSecrets = {},
  initialStorage = {},
  initialVault = {},
  initialDoc = "Hello world.",
  initialPath = "notes/test.md",
  isDesktop = true,
  uiLang = "zh",
} = {}) {
  const manifest = manifestOverride
    ? JSON.parse(JSON.stringify(manifestOverride))
    : JSON.parse(JSON.stringify(distManifest));

  const kv = new Map();
  if (Object.keys(initialKv).length > 0) {
    kv.set(`sdk-settings:${manifest.id}`, { ...initialKv });
  }
  const secrets = new Map();
  for (const [k, v] of Object.entries(initialSecrets)) {
    secrets.set(`${manifest.id}/${k}`, v);
  }
  const storageMap = new Map(Object.entries(initialStorage));
  const vaultFiles = new Map(Object.entries(initialVault));

  const commands = new Map();
  const panels = new Map();
  const views = new Map();
  const menus = [];
  const fileTreeMenus = [];
  const providedServices = new Map();
  const notices = [];
  const edits = [];
  const netConsents = new Set();
  const openedFiles = [];
  const quickPicks = [];
  const statusHistory = [];
  const activeTimers = new Set();
  const cleanups = [];

  const onSettingsChange = new Set();
  const onPathChange = new Set();
  const onScroll = new Set();
  const onViewModeChange = new Set();
  const onViewsChange = new Set();
  const onEditorViewChange = new Set();
  const onEditorViewsChange = new Set();

  let schema = null;
  let schemaRegisteredBeforeFirstGet = null;
  let settingsGetCallCount = 0;
  let cmExtensions = [];
  let doc = initialDoc;
  let docPath = initialPath;
  let docVersion = 1;
  let sel = { from: 0, to: 0, text: "", empty: true };
  let viewMode = { reading: false, focus: false };
  let activeViewInfo = { id: null, kind: "editor" };
  let copiedText = "";
  let hostShortcutMatcher = () => false;
  let standaloneViewHost = null;
  let standaloneToolbarHost = null;
  let standaloneCleanups = [];
  let activePanelId = null;

  globalReadingInterceptorEnabled = false;

  // 重置宿主 DOM 容器
  const statusBarEl = window.document.querySelector(".statusbar");
  const rpBodyEl = window.document.querySelector(".rp-body");
  const viewToolbarEl = window.document.querySelector(".view-toolbar");
  const pluginViewEl = window.document.querySelector(".plugin-view");
  statusBarEl.replaceChildren();
  rpBodyEl.replaceChildren();
  viewToolbarEl.replaceChildren();
  pluginViewEl.replaceChildren();

  const perms = () => new Set(manifest.permissions || []);
  const need = (p) => {
    if (!perms().has(p)) {
      throw new Error(`插件未声明 ${p} 权限`);
    }
  };

  const on = (fn) => {
    if (typeof fn === "function") cleanups.push(fn);
    return fn;
  };

  // CodeMirror 6 模拟视图
  const cmEditorEl = window.document.querySelector(".cm-editor");
  const cmView = {
    dom: cmEditorEl,
    hasFocus: true,
    state: {
      doc: {
        toString: () => doc,
        get length() {
          return doc.length;
        },
        sliceString: (a, b) => doc.slice(a, b),
        sliceDoc: (a, b) => doc.slice(a, b),
      },
      selection: {
        main: {
          get from() {
            return sel.from;
          },
          get to() {
            return sel.to;
          },
          get empty() {
            return sel.empty;
          },
        },
      },
    },
    coordsAtPos: (pos) => ({ left: 100 + Math.min(pos * 6, 300), right: 120 + Math.min(pos * 6, 300), top: 200, bottom: 220 }),
  };

  const abortController = new AbortController();

  const ctx = {
    manifest,
    isDesktop,
    platform: isDesktop ? "desktop" : "web",
    i18n: {
      language: () => uiLang,
      t: (k, tr) => (tr && typeof tr === "object" ? tr[uiLang] || tr.zh || tr.en || k : k),
    },
    active: {
      path: () => docPath,
      version: () => docVersion,
      text: () => doc,
      selection: () => ({ ...sel }),
      insert(text) {
        need("editor:insert");
        const pos = sel.to;
        const verBefore = docVersion;
        doc = doc.slice(0, pos) + text + doc.slice(pos);
        docVersion++;
        edits.push({ type: "insert", from: pos, to: pos, insert: text, docPath, docVersionBefore: verBefore, docAfter: doc });
      },
      replaceSelection(text) {
        need("editor:insert");
        const { from, to } = sel;
        const verBefore = docVersion;
        doc = doc.slice(0, from) + text + doc.slice(to);
        docVersion++;
        edits.push({ type: "replaceSelection", from, to, insert: text, docPath, docVersionBefore: verBefore, docAfter: doc });
      },
      replaceRange(from, to, insert) {
        need("editor:insert");
        const verBefore = docVersion;
        doc = doc.slice(0, from) + insert + doc.slice(to);
        docVersion++;
        edits.push({ type: "replaceRange", from, to, insert, docPath, docVersionBefore: verBefore, docAfter: doc });
      },
      onChange: () => () => {},
      onPathChange(cb) {
        onPathChange.add(cb);
        return on(() => onPathChange.delete(cb));
      },
      headings: () => [],
      scrollProgress: () => 0,
      onScroll(cb) {
        onScroll.add(cb);
        return on(() => onScroll.delete(cb));
      },
    },
    editor: {
      get cm() {
        need("editor:direct");
        return {
          ViewPlugin: {
            fromClass: (cls) => ({ __type: "ViewPlugin", cls, __instance: null }),
          },
        };
      },
      view() {
        need("editor:direct");
        return cmView;
      },
      visibleViews() {
        need("editor:direct");
        return [{ view: cmView, path: docPath, focused: cmView.hasFocus, mode: viewMode.reading ? "reading" : "editing" }];
      },
      focusedView() {
        need("editor:direct");
        return cmView.hasFocus
          ? { view: cmView, path: docPath, focused: true, mode: viewMode.reading ? "reading" : "editing" }
          : null;
      },
      onViewChange(cb) {
        need("editor:direct");
        onEditorViewChange.add(cb);
        return on(() => onEditorViewChange.delete(cb));
      },
      onViewsChange(cb) {
        need("editor:direct");
        onEditorViewsChange.add(cb);
        return on(() => onEditorViewsChange.delete(cb));
      },
      registerExtension(ext) {
        need("editor:direct");
        if (ext && ext.__type === "ViewPlugin" && typeof ext.cls === "function") {
          ext.__instance = new ext.cls(cmView);
        }
        cmExtensions.push(ext);
        return on(() => {
          try {
            ext?.__instance?.destroy?.();
          } catch {
            // 忽略
          }
          const idx = cmExtensions.indexOf(ext);
          if (idx >= 0) cmExtensions.splice(idx, 1);
        });
      },
      runCommand() {
        need("editor:insert");
        return true;
      },
    },
    ui: {
      command(spec) {
        const id = `${manifest.id}:${spec.id}`;
        const entry = {
          id,
          name: `${manifest.nameI18n?.zh || manifest.name}: ${spec.name}`,
          callback: () => spec.run(),
          hotkey: spec.hotkey,
        };
        commands.set(id, entry);
        return on(() => commands.delete(id));
      },
      panel(spec) {
        const id = `${manifest.id}:${spec.id}`;
        const pane = window.document.createElement("nav");
        pane.className = "plugin-panel-pane";
        pane.dataset.panelId = id;
        panels.set(id, { spec, pane, rendered: 0 });
        const openCmdId = `${id}.open`;
        commands.set(openCmdId, {
          id: openCmdId,
          name: `${manifest.nameI18n?.zh || manifest.name}: ${spec.name}`,
          callback: () => openPanelById(id),
        });
        return on(() => {
          pane.remove();
          panels.delete(id);
          commands.delete(openCmdId);
        });
      },
      openPanel(shortId) {
        const fullId = shortId.includes(":") ? shortId : `${manifest.id}:${shortId}`;
        openPanelById(fullId);
      },
      statusBar(spec) {
        const btn = window.document.createElement("button");
        btn.className = "status-button plugin-status-item";
        const refresh = () => {
          try {
            const v = typeof spec.text === "function" ? spec.text(ctx) : spec.text;
            btn.textContent = v instanceof Promise ? "" : String(v ?? "");
            if (spec.title) btn.title = spec.title;
            statusHistory.push(btn.textContent);
          } catch {
            btn.textContent = "";
          }
        };
        refresh();
        if (spec.onClick) btn.addEventListener("click", spec.onClick);
        statusBarEl.appendChild(btn);
        const disposer = on(() => btn.remove());
        return Object.assign(disposer, { element: btn, refresh, update: refresh, dispose: disposer });
      },
      notice(msg, opts) {
        notices.push({ msg: String(msg || ""), kind: (opts && opts.kind) || "info", ts: Date.now() });
      },
      copy: async (t) => {
        copiedText = String(t ?? "");
      },
      menu(spec) {
        menus.push(spec);
        return on(() => {
          const idx = menus.indexOf(spec);
          if (idx >= 0) menus.splice(idx, 1);
        });
      },
      fileTreeMenu(spec) {
        fileTreeMenus.push(spec);
        return on(() => {
          const idx = fileTreeMenus.indexOf(spec);
          if (idx >= 0) fileTreeMenus.splice(idx, 1);
        });
      },
      quickPick(opts) {
        let closed = false;
        const handle = {
          opts,
          get closed() {
            return closed;
          },
          close() {
            closed = true;
          },
        };
        quickPicks.push(handle);
        return handle;
      },
      matchesShortcut(e) {
        return Boolean(hostShortcutMatcher(e));
      },
      floatingHost: window.document.querySelector(".editor-pane"),
      viewMode: () => ({ ...viewMode }),
      onViewModeChange(cb) {
        need("views");
        onViewModeChange.add(cb);
        return on(() => onViewModeChange.delete(cb));
      },
    },
    settings: {
      async get() {
        settingsGetCallCount++;
        if (schemaRegisteredBeforeFirstGet === null) {
          schemaRegisteredBeforeFirstGet = Array.isArray(schema) && schema.length > 0;
        }
        const raw = kv.get(`sdk-settings:${manifest.id}`) || {};
        const out = { ...raw };
        // 与真实 Morz 宿主一致：仅对 defineSchema 注册的 type:"password", secret:true 字段从钥匙串读回
        for (const f of schema || []) {
          if (f.type === "password" && f.secret) {
            const v = secrets.get(`${manifest.id}/${f.key}`);
            if (v != null) out[f.key] = v;
          }
        }
        return out;
      },
      async set(patch) {
        need("settings");
        const next = { ...(kv.get(`sdk-settings:${manifest.id}`) || {}) };
        for (const [k, v] of Object.entries(patch || {})) {
          const isSecret = (schema || []).some((f) => f.key === k && f.type === "password" && f.secret);
          if (isSecret) {
            if (v === "" || v === null || v === undefined) {
              secrets.delete(`${manifest.id}/${k}`);
            } else {
              secrets.set(`${manifest.id}/${k}`, String(v));
            }
            delete next[k];
          } else {
            next[k] = v;
          }
        }
        kv.set(`sdk-settings:${manifest.id}`, next);
        for (const cb of [...onSettingsChange]) {
          try {
            cb(manifest.id);
          } catch {
            // 忽略
          }
        }
      },
      onChange(cb) {
        const w = (id) => {
          if (id === manifest.id) cb();
        };
        onSettingsChange.add(w);
        return on(() => onSettingsChange.delete(w));
      },
      defineSchema(fields) {
        need("settings");
        schema = Array.isArray(fields) ? fields : [];
        return on(() => {
          schema = null;
        });
      },
      openForm() {},
    },
    storage: {
      async get(k) {
        return storageMap.has(k) ? structuredClone(storageMap.get(k)) : undefined;
      },
      async set(k, v) {
        storageMap.set(k, structuredClone(v));
      },
      async remove(k) {
        storageMap.delete(k);
      },
      async keys() {
        return [...storageMap.keys()];
      },
      async clear() {
        storageMap.clear();
      },
      scope() {
        return this;
      },
      document() {
        return this;
      },
    },
    events: (() => {
      const m = new Map();
      return {
        on(n, cb) {
          const s = m.get(n) || new Set();
          s.add(cb);
          m.set(n, s);
          return on(() => s.delete(cb));
        },
        once(n, cb) {
          return this.on(n, cb);
        },
        off() {},
        trigger(n, ...args) {
          for (const cb of [...(m.get(n) || [])]) cb(...args);
        },
      };
    })(),
    lifecycle: {
      add: on,
      onUnload: on,
      signal: abortController.signal,
    },
    theme: {
      variable: () => "",
      isDark: () => false,
      onChange: () => () => {},
    },
    timers: {
      setTimeout(cb, ms) {
        const id = setTimeout(() => {
          activeTimers.delete(id);
          cb();
        }, ms);
        activeTimers.add(id);
        return id;
      },
      setInterval(cb, ms) {
        const id = setInterval(cb, ms);
        activeTimers.add(id);
        return id;
      },
      clear(id) {
        clearTimeout(id);
        clearInterval(id);
        activeTimers.delete(id);
      },
      nextTick: () => new Promise((r) => setTimeout(r, 0)),
    },
    http: {
      async request(url, init = {}) {
        need("http");
        const patterns = Array.isArray(manifest.network) ? manifest.network : [];
        if (patterns.length === 0) {
          throw new Error("插件未在 manifest.network 里声明任何域名");
        }
        const matched = patterns.some((p) => matchNetworkPattern(p, url));
        if (!matched) {
          throw new Error(`插件未声明访问 ${new URL(url).host} 的权限（检查 manifest.network）`);
        }
        const method = String(init.method || "GET").toUpperCase();
        const hasBody = init.body !== undefined && init.body !== null;
        const u = new URL(url);
        const isLocal = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
        if (isLocal || (method !== "GET" && method !== "HEAD") || hasBody) {
          netConsents.add(u.hostname);
        }
        if (mockNet.allowLive && REAL_FETCH) {
          const res = await REAL_FETCH(url, {
            method,
            headers: init.headers,
            body: hasBody ? init.body : undefined,
          });
          if (init.responseType === "bytes") {
            const buf = await res.arrayBuffer();
            return { status: res.status, headers: Object.fromEntries(res.headers), bytes: new Uint8Array(buf), body: "" };
          }
          return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
        }
        return handleMockHttp(url, init);
      },
      async json(url, init) {
        const r = await this.request(url, init);
        if (r.status < 200 || r.status >= 300) {
          throw new Error(`HTTP ${r.status}: ${String(r.body || "").slice(0, 200)}`);
        }
        return JSON.parse(r.body);
      },
    },
    vault: {
      async list() {
        need("vault:read");
        return [...vaultFiles.keys()].map((p) => ({ path: p }));
      },
      async read(filePath) {
        need("vault:read");
        if (!vaultFiles.has(filePath)) throw new Error(`File not found: ${filePath}`);
        return vaultFiles.get(filePath);
      },
      async exists(filePath) {
        return vaultFiles.has(filePath);
      },
      async create(filePath, content) {
        need("vault:write");
        if (vaultFiles.has(filePath)) {
          throw new Error(`File already exists: ${filePath}`);
        }
        vaultFiles.set(filePath, String(content ?? ""));
      },
      async write(filePath, content) {
        need("vault:write");
        vaultFiles.set(filePath, String(content ?? ""));
      },
      async remove(filePath) {
        need("vault:write");
        vaultFiles.delete(filePath);
      },
    },
    services: {
      provide(name, api) {
        providedServices.set(name, api);
        return on(() => {
          if (providedServices.get(name) === api) providedServices.delete(name);
        });
      },
      get(name) {
        return providedServices.get(name);
      },
    },
    views: {
      register(spec) {
        need("views");
        const fullId = `${manifest.id}:${spec.id}`;
        views.set(fullId, { ...spec, id: fullId });
        return on(() => {
          for (const fn of standaloneCleanups.splice(0)) {
            try {
              fn?.();
            } catch {
              // 忽略
            }
          }
          viewToolbarEl.replaceChildren();
          pluginViewEl.replaceChildren();
          standaloneViewHost = null;
          standaloneToolbarHost = null;
          views.delete(fullId);
        });
      },
      open(shortId) {
        need("views");
        const fullId = shortId.includes(":") ? shortId : `${manifest.id}:${shortId}`;
        const spec = views.get(fullId);
        if (!spec) return;
        const viewHandle = { key: fullId, instanceId: fullId, close: () => {} };

        if (!standaloneViewHost) {
          viewToolbarEl.replaceChildren();
          pluginViewEl.replaceChildren();
          standaloneToolbarHost = viewToolbarEl;
          standaloneViewHost = pluginViewEl;
          if (typeof spec.toolbar === "function") {
            const tbCleanup = spec.toolbar(standaloneToolbarHost, viewHandle);
            if (typeof tbCleanup === "function") standaloneCleanups.push(tbCleanup);
          }
          const renderCleanup = spec.render(standaloneViewHost, viewHandle);
          if (typeof renderCleanup === "function") standaloneCleanups.push(renderCleanup);
        } else {
          // 真实宿主切回已有标签页：不重调 render，仅派发 morz:plugin-view-visible
          standaloneViewHost.dispatchEvent(
            new window.CustomEvent("morz:plugin-view-visible", { detail: { id: fullId }, bubbles: true })
          );
        }
        activeViewInfo = { id: fullId, kind: "plugin" };
        for (const cb of [...onViewsChange]) cb(activeViewInfo);
      },
      close() {},
      active: () => ({ ...activeViewInfo }),
      onChange(cb) {
        onViewsChange.add(cb);
        return on(() => onViewsChange.delete(cb));
      },
    },
    meta: {},
    search: {},
    daily: {},
    images: {},
    markdown: { codeBlock: () => () => {} },
    workspace: {},
    tabs: {},
    openFile(p) {
      openedFiles.push(p);
    },
    onDispose: on,
  };

  function openPanelById(fullId) {
    const p = panels.get(fullId);
    if (!p) return;
    const out = p.spec.render();
    p.rendered++;
    p.pane.replaceChildren(...(out ? [out] : []));
    rpBodyEl.replaceChildren(p.pane);
    activePanelId = fullId;
  }

  return {
    ctx,
    manifest,
    kv,
    secrets,
    storageMap,
    vaultFiles,
    commands,
    panels,
    views,
    menus,
    fileTreeMenus,
    providedServices,
    notices,
    edits,
    netConsents,
    openedFiles,
    quickPicks,
    statusHistory,
    activeTimers,
    cmView,
    get schema() {
      return schema;
    },
    get schemaRegisteredBeforeFirstGet() {
      return schemaRegisteredBeforeFirstGet;
    },
    get settingsGetCallCount() {
      return settingsGetCallCount;
    },
    get cmExtensions() {
      return cmExtensions;
    },
    get doc() {
      return doc;
    },
    setDoc(text, { bumpVersion = true } = {}) {
      doc = text;
      if (bumpVersion) docVersion++;
    },
    get docPath() {
      return docPath;
    },
    setDocPath(p, newText) {
      docPath = p;
      if (newText !== undefined) doc = newText;
      docVersion++;
      sel = { from: 0, to: 0, text: "", empty: true };
      for (const cb of [...onPathChange]) cb(p);
    },
    get docVersion() {
      return docVersion;
    },
    bumpDocVersion() {
      docVersion++;
    },
    get sel() {
      return sel;
    },
    setSel(from, to) {
      sel = { from, to, text: doc.slice(from, to), empty: from === to };
    },
    triggerCmSelection(from, to, { focus = true } = {}) {
      cmView.hasFocus = focus;
      sel = { from, to, text: doc.slice(from, to), empty: from === to };
      for (const ext of cmExtensions) {
        ext?.__instance?.update?.({
          selectionSet: true,
          view: cmView,
          state: cmView.state,
        });
      }
    },
    setReadingMode(onOff) {
      viewMode.reading = Boolean(onOff);
      globalReadingInterceptorEnabled = viewMode.reading;
      for (const cb of [...onViewModeChange]) cb({ ...viewMode });
    },
    setActiveView(info) {
      activeViewInfo = { ...info };
      for (const cb of [...onViewsChange]) cb({ ...activeViewInfo });
    },
    setHostShortcutMatcher(fn) {
      hostShortcutMatcher = typeof fn === "function" ? fn : () => Boolean(fn);
    },
    get copiedText() {
      return copiedText;
    },
    get activePanelRoot() {
      if (!activePanelId) return null;
      return panels.get(activePanelId)?.pane?.firstElementChild || null;
    },
    get standaloneViewHost() {
      return standaloneViewHost;
    },
    get standaloneToolbarHost() {
      return standaloneToolbarHost;
    },
    get statusEl() {
      return statusBarEl.querySelector(".plugin-status-item");
    },
    async runCommand(shortId) {
      const fullId = shortId.includes(":") ? shortId : `${manifest.id}:${shortId}`;
      const cmd = commands.get(fullId);
      if (!cmd) throw new Error(`Command not registered: ${fullId}`);
      const res = cmd.callback();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      return res;
    },
    dispose() {
      abortController.abort();
      for (const id of [...activeTimers]) {
        clearTimeout(id);
        clearInterval(id);
      }
      activeTimers.clear();
      for (const fn of [...cleanups].reverse()) {
        try {
          fn();
        } catch {
          // 忽略
        }
      }
      cleanups.length = 0;
      globalReadingInterceptorEnabled = false;
    },
  };
}

// ───────────────────────────── 执行 6 大领域全链路回归测试 ────────────────────

async function runAllTests() {
  const baselineDocListeners = docListenerTracker.count();
  const baselineWinListeners = winListenerTracker.count();

  // =========================================================================
  // 领域 1：宿主加载与清单 / 样式契约 & 首次启动设置回填
  // =========================================================================
  group("1. 宿主加载与清单/样式契约");

  const distEntries = fs.readdirSync(DIST_DIR).sort();
  check(
    "dist/ 仅包含纯净发布 5 件套 (icon.png, icon.svg, main.js, manifest.json, styles.css)",
    JSON.stringify(distEntries) === JSON.stringify(["icon.png", "icon.svg", "main.js", "manifest.json", "styles.css"]),
    distEntries.join(", ")
  );
  check("manifest 品牌为 墨译 InkTrans 且声明 icon.svg 与 2.4.0", distManifest.id === "morz-translate" && distManifest.name === "墨译 InkTrans" && distManifest.nameI18n?.zh === "墨译" && distManifest.icon === "icon.svg" && distManifest.version === "2.4.0", JSON.stringify({ id: distManifest.id, name: distManifest.name, zh: distManifest.nameI18n?.zh, icon: distManifest.icon, version: distManifest.version }));
  check("manifest.sdk === 1", distManifest.sdk === 1, distManifest.sdk);
  check("manifest.styles === 'styles.css'", distManifest.styles === "styles.css", distManifest.styles);
  check("manifest.main === 'main.js'", distManifest.main === "main.js", distManifest.main);
  check("manifest 包含中文本地化名称与描述", Boolean(distManifest.nameI18n?.zh && distManifest.descriptionI18n?.zh));

  const expectedPerms = ["editor:direct", "editor:insert", "http", "settings", "vault:read", "vault:write", "views"];
  const actualPerms = [...(distManifest.permissions || [])].sort();
  check("manifest.permissions 为精确最小权限集", JSON.stringify(actualPerms) === JSON.stringify(expectedPerms), actualPerms.join(", "));

  const hasBroadWildcard = (distManifest.network || []).some((p) => p === "https://*/*" || p === "http://*/*" || p === "*://*/*");
  check("manifest.network 显式域名白名单且无 https://*/* 通配", Array.isArray(distManifest.network) && distManifest.network.length >= 20 && !hasBroadWildcard);

  const mainBytes = Buffer.byteLength(distMainCode, "utf8");
  check("dist/main.js 体积小于 5 MB", mainBytes > 10_000 && mainBytes < 5 * 1024 * 1024, `${mainBytes} bytes`);
  check("dist/main.js 不含 eval(", !/\beval\s*\(/.test(distMainCode));
  check("dist/main.js 不含 new Function(", !/\bnew\s+Function\s*\(/.test(distMainCode));
  check(
    "dist/main.js 不含 Node 内置模块 require",
    !/\brequire\s*\(\s*["'](?:node:[^"']+|fs|path|crypto|http|https|os|net|tls|dns|child_process)["']\s*\)/.test(distMainCode)
  );
  check("dist/styles.css 声明弹窗 z-index: 65、顶层浮卡 z-index: 10100（高于 Morz 9998 模态框）与顶层通知 z-index: 10300", /z-index:\s*65\b/.test(distStylesCss) && /z-index:\s*10100\b/.test(distStylesCss) && /z-index:\s*10300\b/.test(distStylesCss));

  // 通过 Function("module", "exports", code) 加载 dist/main.js
  const plugin = loadPluginBundle();
  check("Function loader 导出 activate / deactivate", typeof plugin.activate === "function" && typeof plugin.deactivate === "function");

  // 首次安装空 KV + OS 钥匙串预存密钥 -> 验证 defineSchema 先行注册 & hydrateDefaultSettings 补全全部默认开启开关
  {
    const H1 = createMorzHost({
      initialKv: {},
      initialSecrets: { secret_chatgpt: "sk-preexisting-keyring-token" },
    });
    await plugin.activate(H1.ctx);

    check("首次启动：先 defineSchema 再读取设置以读回钥匙串密钥", H1.schemaRegisteredBeforeFirstGet === true);

    const storedKv = H1.kv.get(`sdk-settings:${distManifest.id}`) || {};
    const expectedDefaultOnBools = [
      "autoTranslate",
      "enablePopup",
      "enableDict",
      "showPlayBtn",
      "enableNote",
      "protectMarkdown",
      "concatKey",
      "llmStream",
      "hideUnconfiguredServices",
      "showSidebarRaw",
      "showSidebarEngine",
      "showSidebarLanguage",
      "showSidebarSettings",
      "showSidebarConcat",
      "showSidebarCopy",
    ];
    const missingBools = expectedDefaultOnBools.filter((k) => storedKv[k] !== true);
    check("首次启动 hydrateDefaultSettings 补全全部默认开启开关", missingBools.length === 0, `缺失: ${missingBools.join(", ")}`);

    check("钥匙串密钥绝不写入 KV 明文 JSON", !("secret_chatgpt" in storedKv), JSON.stringify(Object.keys(storedKv).filter((k) => k.startsWith("secret_"))));
    const readBack = await H1.ctx.settings.get();
    check("首次启动正确读回已存 OS 钥匙串密钥", readBack.secret_chatgpt === "sk-preexisting-keyring-token", readBack.secret_chatgpt);

    const secretSchemaFields = (H1.schema || []).filter((f) => f.type === "password" && f.secret);
    check("设置表单已声明全量 secret:true 密钥字段 (=29)", secretSchemaFields.length === 29, String(secretSchemaFields.length));

    const visibleNativeFields = (H1.schema || []).filter((f) => !f.showIf);
    check(
      "Morz 原生插件设置页收敛为极简 4 按钮统一入口（无重复单列表单、29 密钥全通过 showIf 隐身）",
      visibleNativeFields.length === 4 && visibleNativeFields.every((f) => f.type === "button") && visibleNativeFields[0].key === "openSettingsCenter",
      visibleNativeFields.map((f) => `${f.key}:${f.type}`).join(",")
    );

    // 停用并清理 H1
    H1.dispose();
    await plugin.deactivate();
  }

  // 权限降级守卫：缺失 editor:direct / views 时不阻断 activate
  {
    const noDirectManifest = { ...distManifest, permissions: distManifest.permissions.filter((p) => p !== "editor:direct") };
    const HNoDirect = createMorzHost({ manifestOverride: noDirectManifest });
    let errDirect = null;
    try {
      await loadPluginBundle().activate(HNoDirect.ctx);
    } catch (e) {
      errDirect = String(e);
    }
    check("缺少 editor:direct 权限时仍可安全激活", !errDirect, errDirect);
    HNoDirect.dispose();
    await plugin.deactivate();

    const noViewsManifest = { ...distManifest, permissions: distManifest.permissions.filter((p) => p !== "views") };
    const HNoViews = createMorzHost({ manifestOverride: noViewsManifest });
    let errViews = null;
    try {
      await loadPluginBundle().activate(HNoViews.ctx);
    } catch (e) {
      errViews = String(e);
    }
    check("缺少 views 权限时仍可安全激活", !errViews, errViews);
    check("缺少 views 权限时不注册 open-standalone 命令", !HNoViews.commands.has(`${distManifest.id}:open-standalone`));
    HNoViews.dispose();
    await plugin.deactivate();
  }

  // =========================================================================
  // 领域 2：状态栏零滞后验证
  // =========================================================================
  group("2. 状态栏零滞后验证");

  {
    const H2 = createMorzHost({
      initialKv: { translateService: "googleapi", targetLanguage: "ja" },
    });
    await plugin.activate(H2.ctx);

    const statusTextInit = H2.statusEl?.textContent || "";
    check("激活后状态栏立即反映已存非默认配置 (Google + 日语)", /Google/.test(statusTextInit) && /日语/.test(statusTextInit), statusTextInit);

    // 修改服务 -> 单次同步更新，绝不慢一拍
    H2.statusHistory.length = 0;
    await H2.ctx.settings.set({ translateService: "huoshanweb" });
    await flushMicrotasks();
    const afterSvc = H2.statusEl?.textContent || "";
    check("修改 translateService 后状态栏单次更新到位 (无滞后)", /火山/.test(afterSvc) && /日语/.test(afterSvc), `${afterSvc} | hist=${JSON.stringify(H2.statusHistory)}`);
    check("状态栏刷新记录未出现旧服务残留写回", H2.statusHistory.every((s) => /火山/.test(s)), JSON.stringify(H2.statusHistory));

    // 修改目标语言 -> 单次同步更新
    H2.statusHistory.length = 0;
    await H2.ctx.settings.set({ targetLanguage: "fr" });
    await flushMicrotasks();
    const afterLang = H2.statusEl?.textContent || "";
    check("修改 targetLanguage 后状态栏单次更新到位 (法语)", /火山/.test(afterLang) && /法语/.test(afterLang), afterLang);

    // 拼接模式实时同步到状态栏
    await H2.runCommand("toggle-concat");
    check("开启拼接模式后状态栏立即显示「拼接」标识", /拼接/.test(H2.statusEl?.textContent || ""), H2.statusEl?.textContent);
    await H2.runCommand("toggle-concat");
    check("关闭拼接模式后状态栏立即移除「拼接」标识", !/拼接/.test(H2.statusEl?.textContent || ""), H2.statusEl?.textContent);

    // 右键状态栏打开服务 QuickPick
    const qpBefore = H2.quickPicks.length;
    H2.statusEl.dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    check("右键点击状态栏弹出服务 QuickPick", H2.quickPicks.length === qpBefore + 1);

    H2.dispose();
    await plugin.deactivate();
  }

  // =========================================================================
  // 构建主测试会话 H（覆盖领域 3 / 4 / 5 / 6 全链路）
  // =========================================================================
  mockNet.reset();
  audioState.reset();
  const H = createMorzHost({
    initialDoc: "Hello world.",
    initialPath: "notes/test.md",
    initialVault: {
      "notes/paper.md": [
        "---",
        "title: Sample Paper",
        "---",
        "",
        "# Introduction",
        "",
        "This is a sample paragraph for translation.",
        "",
        "```js",
        "const keepCode = 42;",
        "```",
      ].join("\n"),
      "notes/test.md": "# Title\n\nHello world.",
    },
  });
  await plugin.activate(H.ctx);

  // =========================================================================
  // 领域 3：划词弹窗全能力与 v1.0 P0 回归
  // =========================================================================
  group("3. 划词弹窗全能力与 v1.0 P0 回归");

  const popupLayer = window.document.querySelector(".mzt-popup-layer");
  const popupEl = window.document.querySelector(".mzt-popup");
  check("弹窗浮层挂载于 document.body 直接子节点", Boolean(popupLayer && popupLayer.parentElement === window.document.body));
  check("弹窗浮层位于 #morz 之外", Boolean(popupLayer && !morzRootEl.contains(popupLayer)));
  const layerStyle = window.getComputedStyle(popupLayer);
  check("弹窗浮层 CSS z-index === 65 且 pointer-events: none", layerStyle.zIndex === "65" && layerStyle.pointerEvents === "none", `z=${layerStyle.zIndex}, pe=${layerStyle.pointerEvents}`);

  // 3.1 词典查询：仅渲染 .mzt-dict，绝不重复渲染 .mzt-result / .mzt-result-text + 音频代理播放
  H.setDoc("hello");
  H.setSel(0, 5);
  await H.runCommand("translate-selection");
  await waitFor(() => popupEl.querySelector(".mzt-dict"));

  check("查词弹窗可见且渲染 .mzt-dict 卡片", !popupEl.classList.contains("is-hidden") && popupEl.querySelectorAll(".mzt-dict").length === 1);
  check("查词时严格绝不重复渲染 .mzt-result 或 .mzt-result-text", popupEl.querySelectorAll(".mzt-result, .mzt-result-text").length === 0, `found=${popupEl.querySelectorAll(".mzt-result, .mzt-result-text").length}`);
  const dictText = popupEl.querySelector(".mzt-dict")?.textContent || "";
  check("词典卡片包含音标、词性释义、词形、同义词、短语与例句", /həˈloʊ/.test(dictText) && /int\./.test(dictText) && /喂，你好/.test(dictText) && /hellos/.test(dictText) && /greetings/.test(dictText) && /say hello/.test(dictText) && /向世界问好/.test(dictText), dictText.slice(0, 220));
  check("弹窗内容区与词典卡片均带 data-native-context-menu='true'", popupEl.querySelector(".mzt-body")?.getAttribute("data-native-context-menu") === "true" && popupEl.querySelector(".mzt-dict")?.getAttribute("data-native-context-menu") === "true");

  // 点击词典音频按钮 -> 通过 ctx.http(responseType="bytes") -> Blob URL -> Audio.play()
  audioState.reset();
  const audioBtn = popupEl.querySelector(".mzt-dict .mzt-audio-btn") || popupEl.querySelector(".mzt-audio-bar .mzt-audio-btn");
  check("词典弹窗渲染发音按钮", Boolean(audioBtn));
  audioBtn.click();
  await waitFor(() => audioState.instances.some((a) => a.played));
  check("点击发音走 ctx.http bytes 代理 -> Blob URL -> Audio.play()", audioState.createdBlobs.length >= 1 && audioState.instances.some((a) => a.played && a.src.startsWith("blob:")));

  // 3.2 阅读模式 #morz 捕获拦截器免疫实证
  H.setReadingMode(true);
  // 对照实验：先验证放在 #morz 内部的 textarea 确实会被阅读模式单字符拦截器 preventDefault
  const probeInMorz = window.document.createElement("textarea");
  morzRootEl.appendChild(probeInMorz);
  const evInsideMorz = new window.KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
  probeInMorz.dispatchEvent(evInsideMorz);
  probeInMorz.remove();
  check("对照验证：#morz 内部输入框在阅读模式下会被宿主拦截 (defaultPrevented=true)", evInsideMorz.defaultPrevented === true);

  // 展开弹窗内原文框并输入单字符 -> 必须不被拦截！
  const rawToggleBtn = popupEl.querySelector(".mzt-raw-toggle");
  const rawEditor = popupEl.querySelector("textarea.mzt-raw-editor");
  check("弹窗原文框初始默认折叠", rawEditor.style.display === "none");
  rawToggleBtn.click();
  check("点击原文折叠按钮后展开原文框", rawEditor.style.display === "");
  rawEditor.focus();
  const evInPopup = new window.KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
  rawEditor.dispatchEvent(evInPopup);
  check("实证：阅读模式下 document.body 弹窗内原文框键入单字符不被 #morz 拦截", evInPopup.defaultPrevented === false);
  H.setReadingMode(false);

  // 3.3 增量刷新保留 DOM 节点、原文框焦点与用户输入（绝不暴力 replaceChildren）
  const headRef = popupEl.querySelector(".mzt-popup-head");
  const editorRef = popupEl.querySelector("textarea.mzt-raw-editor");
  editorRef.focus();
  editorRef.value = "User editing draft text";
  await H.ctx.settings.set({ fontSize: 15 });
  await flushMicrotasks();
  check("增量刷新不销毁弹窗骨架 DOM 节点", popupEl.querySelector(".mzt-popup-head") === headRef && popupEl.querySelector("textarea.mzt-raw-editor") === editorRef);
  check("增量刷新保留原文框焦点与用户输入", window.document.activeElement === editorRef && editorRef.value === "User editing draft text", `active=${window.document.activeElement?.className}, val=${editorRef.value}`);

  // 3.4 原文框 Ctrl+Enter 立即重译 + 折叠收起
  editorRef.value = "Ctrl enter retranslate check.";
  editorRef.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Ctrl enter retranslate check."));
  check("弹窗原文框 Ctrl+Enter 触发重译并更新译文", (popupEl.querySelector(".mzt-result")?.textContent || "").includes("[必应:zh-Hans] Ctrl enter retranslate check."), popupEl.querySelector(".mzt-result")?.textContent);
  rawToggleBtn.click();
  check("再次点击折叠原文后原文框隐藏", editorRef.style.display === "none");

  // 3.5 迷你服务 / 目标语言快切
  const miniSvcSel = popupEl.querySelector(".mzt-svc-select");
  const miniToSel = popupEl.querySelector(".mzt-to-select");
  miniSvcSel.value = "huoshanweb";
  miniSvcSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("[火山:"));
  check("弹窗迷你服务快切触发重译并更新服务", (popupEl.querySelector(".mzt-result")?.textContent || "").includes("[火山:zh]"), popupEl.querySelector(".mzt-result")?.textContent);

  miniToSel.value = "ja";
  miniToSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("[火山:ja]"));
  check("弹窗迷你目标语言快切触发重译并同步至设置", (popupEl.querySelector(".mzt-result")?.textContent || "").includes("[火山:ja]") && (await H.ctx.settings.get()).targetLanguage === "ja");

  // 恢复默认服务与目标语言以便后续测试
  await H.ctx.settings.set({ translateService: "bing", targetLanguage: "zh-Hans", fontSize: 13 });
  await flushMicrotasks();

  // 3.6 顶部拖拽定位 + 视口夹紧
  popupEl.style.left = "100px";
  popupEl.style.top = "120px";
  popupEl.style.width = "360px";
  popupEl.style.height = "220px";
  const headEl = popupEl.querySelector(".mzt-popup-head");
  headEl.dispatchEvent(new window.MouseEvent("mousedown", { button: 0, clientX: 140, clientY: 135, bubbles: true, cancelable: true }));
  window.document.dispatchEvent(new window.MouseEvent("mousemove", { clientX: 260, clientY: 215, bubbles: true }));
  window.document.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true }));
  check("弹窗顶部拖拽更新视口位置 (+120,+80)", popupEl.style.left === "220px" && popupEl.style.top === "200px", `left=${popupEl.style.left}, top=${popupEl.style.top}`);

  // 3.7 Pin 固定防点外关闭，取消 Pin 后点外自动关闭
  const pinBtn = popupEl.querySelector(".mzt-pin");
  pinBtn.click();
  check("点击 Pin 后状态置为已固定", pinBtn.classList.contains("is-pinned") && pinBtn.getAttribute("aria-pressed") === "true");
  window.document.body.dispatchEvent(new window.MouseEvent("mousedown", { button: 0, bubbles: true }));
  check("Pin 固定状态下点击弹窗外部不会关闭", !popupEl.classList.contains("is-hidden"));
  pinBtn.click();
  check("再次点击取消 Pin", !pinBtn.classList.contains("is-pinned"));
  window.document.body.dispatchEvent(new window.MouseEvent("mousedown", { button: 0, bubbles: true }));
  check("未 Pin 状态下点击弹窗外部立即关闭", popupEl.classList.contains("is-hidden"));

  // 3.8 右下角缩放持久化 + keepPopupSize 恢复
  await H.ctx.settings.set({ keepPopupSize: true });
  await flushMicrotasks();
  H.setDoc("Resize persistence test sentence.");
  H.setSel(0, 33);
  await H.runCommand("translate-selection");
  await waitFor(() => !popupEl.classList.contains("is-hidden") && popupEl.querySelector(".mzt-result"));
  popupEl.style.left = "100px";
  popupEl.style.top = "100px";
  popupEl.style.width = "360px";
  popupEl.style.height = "220px";
  const resizeHandle = popupEl.querySelector(".mzt-resize-handle");
  resizeHandle.dispatchEvent(new window.MouseEvent("mousedown", { button: 0, clientX: 460, clientY: 320, bubbles: true, cancelable: true }));
  window.document.dispatchEvent(new window.MouseEvent("mousemove", { clientX: 550, clientY: 390, bubbles: true }));
  window.document.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true }));
  await flushMicrotasks();
  const savedPopupSize = await H.ctx.storage.get("popup_size");
  check("右下角手柄缩放实时生效并持久化到 ctx.storage", popupEl.style.width === "450px" && popupEl.style.height === "290px" && savedPopupSize?.width === 450 && savedPopupSize?.height === 290, JSON.stringify({ w: popupEl.style.width, h: popupEl.style.height, savedPopupSize }));

  // 关闭后重新弹出，验证 keepPopupSize 自动恢复尺寸
  popupEl.querySelector(".mzt-close").click();
  check("关闭按钮隐藏弹窗", popupEl.classList.contains("is-hidden"));
  popupEl.style.width = "";
  popupEl.style.height = "";
  await H.runCommand("translate-selection");
  await waitFor(() => !popupEl.classList.contains("is-hidden"));
  check("keepPopupSize 开启时重新打开弹窗恢复已存尺寸 (450x290)", popupEl.style.width === "450px" && popupEl.style.height === "290px", `${popupEl.style.width} x ${popupEl.style.height}`);
  await H.ctx.settings.set({ keepPopupSize: false });
  await flushMicrotasks();

  // 3.9 逐句双栏翻译 + 单句 .mzt-error 高亮不吞错
  const multiSentence = "First good sentence. Second __FAIL_SENTENCE__ sentence. Third good sentence.";
  H.setDoc(multiSentence);
  H.setSel(0, multiSentence.length);
  await H.runCommand("translate-sentences");
  await waitFor(() => popupEl.querySelectorAll(".mzt-pair").length === 3 && popupEl.querySelector(".mzt-pair-error.mzt-error"));
  const pairs = [...popupEl.querySelectorAll(".mzt-pair")];
  check("逐句模式拆分为 3 个 .mzt-pair 对照项", pairs.length === 3, String(pairs.length));
  check("逐句模式：第 1、3 句正常译出，第 2 句明确高亮 .mzt-error 不吞错", Boolean(pairs[0]?.querySelector(".mzt-pair-dst")?.textContent) && Boolean(pairs[1]?.querySelector(".mzt-pair-error.mzt-error")) && Boolean(pairs[2]?.querySelector(".mzt-pair-dst")?.textContent), pairs.map((p) => p.textContent).join(" | "));
  check("逐句部分失败时展示顶部警告条 .mzt-warn-banner", Boolean(popupEl.querySelector(".mzt-warn-banner")));
  popupEl.querySelector(".mzt-close").click();

  // =========================================================================
  // 领域 4：右侧栏面板全能力与回归
  // =========================================================================
  group("4. 右侧栏面板全能力与回归");

  await H.runCommand("open-panel");
  const panelRoot = H.activePanelRoot;
  check("右侧栏面板正常挂载到宿主 .rp-body", Boolean(panelRoot && panelRoot.isConnected));

  const areasEl = panelRoot.querySelector(".mzt-areas");
  const panes = [...areasEl.querySelectorAll(".mzt-pane")];
  const rawPane = panes[0];
  const resultPane = panes[1];
  const splitterEl = areasEl.querySelector(".mzt-splitter");
  const panelRawInput = rawPane.querySelector("textarea.mzt-area");
  const panelResultRich = resultPane.querySelector(".mzt-result-rich");
  const panelResultEditor = resultPane.querySelector("textarea.mzt-area");

  // 4.1 refresh() 不抢焦点、不清空用户输入/IME
  panelRawInput.focus();
  panelRawInput.value = "用户正在面板中输入的中文 IME 草稿";
  panelRawInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await H.ctx.settings.set({ fontSize: 14 });
  await flushMicrotasks();
  check("面板 refresh() 不抢原文框焦点且不清空用户输入", window.document.activeElement === panelRawInput && panelRawInput.value === "用户正在面板中输入的中文 IME 草稿", `active=${window.document.activeElement?.tagName}, val=${panelRawInput.value}`);

  // 4.2 reverseOrder 切换无 DOM 重排且动态圆角类 .mzt-pane-top/.mzt-pane-bottom 正确
  check("默认顺序：rawPane 拥有 .mzt-pane-top，resultPane 拥有 .mzt-pane-bottom", !areasEl.classList.contains("is-reversed") && rawPane.classList.contains("mzt-pane-top") && resultPane.classList.contains("mzt-pane-bottom"));
  await H.ctx.settings.set({ reverseOrder: true });
  await flushMicrotasks();
  check("reverseOrder=true 仅切换 Flexbox .is-reversed，绝不 DOM 重排", areasEl.classList.contains("is-reversed") && areasEl.children[0] === rawPane && areasEl.children[1] === splitterEl && areasEl.children[2] === resultPane);
  check("reverseOrder=true 动态互换首尾圆角类且原文框焦点不丢", rawPane.classList.contains("mzt-pane-bottom") && resultPane.classList.contains("mzt-pane-top") && window.document.activeElement === panelRawInput);
  await H.ctx.settings.set({ reverseOrder: false, fontSize: 13 });
  await flushMicrotasks();
  check("reverseOrder=false 恢复默认布局与圆角类", !areasEl.classList.contains("is-reversed") && rawPane.classList.contains("mzt-pane-top") && resultPane.classList.contains("mzt-pane-bottom"));

  // 4.3 分隔条拖拽持久化与双击复位 0.5
  areasEl.__mockRect = { top: 100, left: 800, width: 320, height: 400, right: 1120, bottom: 500 };
  splitterEl.dispatchEvent(new window.MouseEvent("mousedown", { button: 0, clientY: 292, bubbles: true, cancelable: true }));
  window.document.dispatchEvent(new window.MouseEvent("mousemove", { clientY: 220, bubbles: true }));
  window.document.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true }));
  await flushMicrotasks();
  const draggedRatio = await H.ctx.storage.get("panel_ratio");
  check("面板分隔条拖拽更新 flex 比例并持久化 (0.3)", draggedRatio === 0.3 && rawPane.style.flex.startsWith("0.3"), `ratio=${draggedRatio}, flex=${rawPane.style.flex}`);

  splitterEl.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  await flushMicrotasks();
  const resetRatio = await H.ctx.storage.get("panel_ratio");
  check("面板分隔条双击复位为 0.5 并持久化", resetRatio === 0.5 && rawPane.style.flex.startsWith("0.5"), `ratio=${resetRatio}, flex=${rawPane.style.flex}`);

  // 4.4 译文展示 / 编辑双模：切入编辑后实时回写 task.result 并用于「加入笔记」
  H.setDoc("Panel edit test.");
  H.setSel(0, 16);
  await H.runCommand("translate-selection");
  await waitFor(() => (panelResultRich.textContent || "").includes("Panel edit test."));
  popupEl.querySelector(".mzt-close").click();

  const editToggleBtn = [...resultPane.querySelectorAll("button")].find((b) => b.textContent.includes("编辑"));
  check("译文窗格默认处于富展示态并提供「编辑」切换按钮", Boolean(editToggleBtn) && !panelResultRich.hidden && panelResultEditor.hidden);
  editToggleBtn.click();
  check("切入编辑模式后隐藏富展示区、显示可编辑译文框", panelResultRich.hidden && !panelResultEditor.hidden);

  panelResultEditor.value = "面板人工润色后的精确译文";
  panelResultEditor.dispatchEvent(new window.Event("input", { bubbles: true }));
  const editsBeforePanelNote = H.edits.length;
  const panelAddNoteBtn = [...panelRoot.querySelectorAll("button")].find((b) => b.textContent.includes("加入笔记"));
  panelAddNoteBtn.click();
  await flushMicrotasks();
  check("编辑译文实时回写 task.result 并被面板「加入笔记」采用", H.edits.length === editsBeforePanelNote + 1 && H.edits[H.edits.length - 1].insert.includes("面板人工润色后的精确译文"), JSON.stringify(H.edits[H.edits.length - 1]));

  editToggleBtn.click();
  check("切回展示模式后富展示区呈现润色后的译文", !panelResultRich.hidden && panelResultRich.textContent.includes("面板人工润色后的精确译文"), panelResultRich.textContent);

  // 4.5 历史抽屉：搜索、载入与删除
  panelRawInput.value = "Beta unique history phrase.";
  panelRawInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  const panelTranslateBtn = [...panelRoot.querySelectorAll("button")].find((b) => b.textContent.trim() === "翻译");
  panelTranslateBtn.click();
  await waitFor(() => (panelResultRich.textContent || "").includes("Beta unique history phrase."));

  const historyDrawer = panelRoot.querySelector(".mzt-history");
  const historyHead = historyDrawer.querySelector(".mzt-history-head");
  if (historyDrawer.classList.contains("is-collapsed")) {
    historyHead.click();
  }
  await waitFor(() => historyDrawer.querySelectorAll(".mzt-history-item").length >= 2);
  const allHistCount = historyDrawer.querySelectorAll(".mzt-history-item").length;
  check("历史抽屉展开并列出历史翻译记录 (>=2)", !historyDrawer.classList.contains("is-collapsed") && allHistCount >= 2, String(allHistCount));

  const historySearch = historyDrawer.querySelector(".mzt-history-search");
  historySearch.value = "Beta unique";
  historySearch.dispatchEvent(new window.Event("input", { bubbles: true }));
  const filteredItems = [...historyDrawer.querySelectorAll(".mzt-history-item")];
  check("历史抽屉搜索精确过滤记录", filteredItems.length === 1 && filteredItems[0].textContent.includes("Beta unique history phrase."), String(filteredItems.length));

  panelRawInput.value = "";
  filteredItems[0].click();
  check("点击历史条目成功回填原文与译文到面板", panelRawInput.value === "Beta unique history phrase." && panelResultRich.textContent.includes("Beta unique history phrase."), panelRawInput.value);

  const delHistBtn = historyDrawer.querySelector(".mzt-history-item button.mzt-danger");
  delHistBtn.click();
  await waitFor(() => historyDrawer.querySelectorAll(".mzt-history-item").length === 0);
  check("点击历史条目删除按钮移除该条记录", historyDrawer.querySelectorAll(".mzt-history-item").length === 0);
  historySearch.value = "";
  historySearch.dispatchEvent(new window.Event("input", { bubbles: true }));
  check("清空搜索词后其余历史记录仍完整保留", historyDrawer.querySelectorAll(".mzt-history-item").length === allHistCount - 1);
  check("面板译文展示区带 data-native-context-menu='true'", panelResultRich.getAttribute("data-native-context-menu") === "true");

  // 4.6 清空按钮解除 userTyped 锁定并恢复编辑器选区同步
  const panelClearAllBtn = [...panelRoot.querySelectorAll("button")].find((b) => b.textContent.trim() === "清空");
  panelClearAllBtn.click();
  await flushMicrotasks();
  check("面板清空按钮清空原文框与译文区", panelRawInput.value === "" && panelResultEditor.value === "");

  // =========================================================================
  // 领域 5：独立多引擎对比窗口全能力与回归
  // =========================================================================
  group("5. 独立多引擎对比窗口全能力与回归");

  const standaloneSpec = H.views.get(`${distManifest.id}:standalone`);
  check("views.register 使用 Lucide 图标名 'languages'", standaloneSpec?.icon === "languages", standaloneSpec?.icon);
  check("views.register 提供原生 ViewSpec.toolbar 与 render", typeof standaloneSpec?.toolbar === "function" && typeof standaloneSpec?.render === "function");

  const netCountBeforeStandalone = mockNet.requests.length;
  await H.runCommand("open-standalone");
  const stViewHost = H.standaloneViewHost;
  const stToolbarHost = H.standaloneToolbarHost;
  check("原生 ViewSpec.toolbar 渲染宿主 .toolbar-button (>=5)", stToolbarHost.querySelectorAll(".toolbar-button").length >= 5, String(stToolbarHost.querySelectorAll(".toolbar-button").length));
  check("独立窗口打开时不自动发起无谓并发请求", mockNet.requests.length === netCountBeforeStandalone);

  // 5.2 真实可用源/目标语言下拉与互换，绝无字面量 "源语言 →"
  check("独立窗口绝不出现 v1.0 硬编码字面量 '源语言 →'", !stViewHost.textContent.includes("源语言 →"));
  const stLangSelects = [...stViewHost.querySelectorAll(".mzt-standalone-bar select.mzt-select")];
  check("独立窗口顶部提供真实源语言与目标语言下拉框 (各 >=30 语种)", stLangSelects.length === 2 && stLangSelects[0].options.length >= 30 && stLangSelects[1].options.length >= 30);

  const [stFromSel, stToSel] = stLangSelects;
  const stSwapBtn = stViewHost.querySelector(".mzt-standalone-bar .mzt-icon-btn");
  stFromSel.value = "en";
  stFromSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  stToSel.value = "ja";
  stToSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await flushMicrotasks();
  stSwapBtn.click();
  await flushMicrotasks();
  check("独立窗口语言互换按钮正确交换源/目标语言 (ja ⇄ en)", stFromSel.value === "ja" && stToSel.value === "en", `${stFromSel.value} -> ${stToSel.value}`);

  stFromSel.value = "auto";
  stFromSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  stToSel.value = "zh-Hans";
  stToSel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await flushMicrotasks();

  // 5.3 添加 / 移除对比列并持久化至 extraServices
  const initialCols = stViewHost.querySelectorAll(".mzt-col").length;
  check("独立窗口按默认 extraServices 渲染初始对比列 (2 列)", initialCols === 2, String(initialCols));

  const addColBtn = [...stViewHost.querySelectorAll(".mzt-standalone-bar button")].find((b) => b.textContent.includes("添加服务列"));
  addColBtn.click();
  await flushMicrotasks();
  const afterAddExtra = (await H.ctx.settings.get()).extraServices;
  check("添加对比列后列数 +1 并持久化至 extraServices", stViewHost.querySelectorAll(".mzt-col").length === 3 && Array.isArray(afterAddExtra) && afterAddExtra.length === 3, JSON.stringify(afterAddExtra));

  const col3RemoveBtn = stViewHost.querySelectorAll(".mzt-col")[2].querySelector("button.mzt-danger");
  col3RemoveBtn.click();
  await flushMicrotasks();
  const afterRemoveExtra = (await H.ctx.settings.get()).extraServices;
  check("移除对比列后列数 -1 并同步持久化 extraServices", stViewHost.querySelectorAll(".mzt-col").length === 2 && Array.isArray(afterRemoveExtra) && afterRemoveExtra.length === 2, JSON.stringify(afterRemoveExtra));

  // 5.4 并发翻译全部列 + 切换单列引擎仅触发单列重译
  const stSourceInput = stViewHost.querySelector("textarea.mzt-standalone-source");
  stSourceInput.value = "Multi engine compare sentence.";
  stSourceInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
  const bothTranslated = await waitFor(() => {
    const bodies = [...stViewHost.querySelectorAll(".mzt-col-body")].map((b) => b.textContent);
    return bodies.length === 2 && bodies[0].includes("[必应:") && bodies[1].includes("[火山:");
  });
  check("独立窗口 Ctrl+Enter 并发翻译全部引擎列", Boolean(bothTranslated), [...stViewHost.querySelectorAll(".mzt-col-body")].map((b) => b.textContent).join(" | "));
  check("独立窗口结果列带 data-native-context-menu='true'", [...stViewHost.querySelectorAll(".mzt-col-body")].every((b) => b.getAttribute("data-native-context-menu") === "true"));

  mockNet.requests.length = 0;
  const col2Select = stViewHost.querySelectorAll(".mzt-col")[1].querySelector("select.mzt-select");
  col2Select.value = "googleapi";
  col2Select.dispatchEvent(new window.Event("change", { bubbles: true }));
  await waitFor(() => stViewHost.querySelectorAll(".mzt-col-body")[1].textContent.includes("[Google:"));
  const singleColHosts = mockNet.requests.map((r) => r.host);
  check("切换单列引擎仅触发该列单列重译（未重请其它列）", singleColHosts.length === 1 && singleColHosts[0].includes("googleapis.com"), JSON.stringify(singleColHosts));

  // 5.5 单列采纳加入笔记
  H.setDoc("Multi engine compare sentence.");
  H.setSel(0, 30);
  const editsBeforeAdopt = H.edits.length;
  const col2AdoptBtn = [...stViewHost.querySelectorAll(".mzt-col")[1].querySelectorAll("button")].find((b) => b.textContent.includes("采纳"));
  col2AdoptBtn.click();
  await flushMicrotasks();
  check("单列「采纳加入笔记」将该列 Google 译文写入文档", H.edits.length === editsBeforeAdopt + 1 && H.edits[H.edits.length - 1].insert.includes("[Google:"), JSON.stringify(H.edits[H.edits.length - 1]));

  // 5.6 morz:plugin-view-visible / hidden 切回刷新
  stViewHost.dispatchEvent(new window.CustomEvent("morz:plugin-view-hidden", { detail: { id: `${distManifest.id}:standalone` }, bubbles: true }));
  await H.ctx.settings.set({ fontSize: 17 });
  await flushMicrotasks();
  stViewHost.dispatchEvent(new window.CustomEvent("morz:plugin-view-visible", { detail: { id: `${distManifest.id}:standalone` }, bubbles: true }));
  check("派发 morz:plugin-view-visible 后独立窗口自动刷新最新设置 (fontSize=17px)", stSourceInput.style.fontSize === "17px", stSourceInput.style.fontSize);
  await H.ctx.settings.set({ fontSize: 13 });
  await flushMicrotasks();

  H.setActiveView({ id: null, kind: "editor" });

  // =========================================================================
  // 领域 6：编辑器集成、阅读模式、Ctrl 拼接、笔记写入、整篇翻译与跨插件总线
  // =========================================================================
  group("6. 编辑器集成/阅读模式/Ctrl拼接/笔记5模式/整篇翻译/跨插件");

  const cmContentEl = window.document.querySelector(".cm-content");

  // 6.1 鼠标按住拖选期间不提前弹窗，松手后才触发；选区清空立即隐藏未 Pin 弹窗
  popupEl.querySelector(".mzt-close").click();
  H.setDoc("Mouse drag deferred translation.");
  mockNet.requests.length = 0;

  cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { button: 0, clientX: 120, clientY: 200, bubbles: true }));
  H.triggerCmSelection(0, 32);
  await sleep(260);
  check("鼠标按住拖选期间绝不提前弹窗或发请求", popupEl.classList.contains("is-hidden") && mockNet.requests.length === 0, `hidden=${popupEl.classList.contains("is-hidden")}, reqs=${mockNet.requests.length}`);

  cmContentEl.dispatchEvent(new window.PointerEvent("pointerup", { button: 0, clientX: 280, clientY: 200, bubbles: true }));
  await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Mouse drag deferred translation."), { timeoutMs: 800 });
  check("鼠标松手后正常防抖触发弹窗与翻译", !popupEl.classList.contains("is-hidden") && (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Mouse drag deferred translation."));

  // 滚动看上下文绝不自动关闭弹窗；点击空白外部或切回编辑打字时才自动关闭未 Pin 弹窗
  for (const fn of H.scrollListeners || []) fn();
  check("滚动浏览上下文时，未 Pin 弹窗稳住不消失", !popupEl.classList.contains("is-hidden"));

  const bingCall = mockNet.requests.find((r) => r.url.includes("edge.microsoft.com/translate/translatetext"));
  check("必应翻译显式携带现代 Edge User-Agent，避免 Morz 桌面端空 UA 触发 HTTP 400", Boolean(bingCall && /Edg\/\d+/.test(bingCall.headers?.["User-Agent"] || bingCall.headers?.["user-agent"] || "")), JSON.stringify(bingCall?.headers));

  cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { button: 0, clientX: 60, clientY: 60, bubbles: true }));
  H.triggerCmSelection(0, 0);
  check("点击弹窗外部空白清空选区时立即隐藏未 Pin 弹窗", popupEl.classList.contains("is-hidden"));

  // 6.2 按住 Ctrl 选区并在防抖到期前松开 Ctrl，依然成功触发拼接模式！
  H.setDoc("First concat clause. Second concat clause.");
  H.setSel(0, 20);
  await H.runCommand("translate-selection");
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("First concat clause."));

  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Control", ctrlKey: true, bubbles: true }));
  cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { button: 0, ctrlKey: true, clientX: 140, clientY: 200, bubbles: true }));
  H.triggerCmSelection(21, 42);
  cmContentEl.dispatchEvent(new window.PointerEvent("pointerup", { button: 0, ctrlKey: true, clientX: 300, clientY: 200, bubbles: true }));
  await sleep(10);
  window.dispatchEvent(new window.KeyboardEvent("keyup", { key: "Control", ctrlKey: false, bubbles: true }));

  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("First concat clause. Second concat clause."), { timeoutMs: 900 });
  check("按住 Ctrl 划词并在防抖前松开 Ctrl，依然成功锁存并触发拼接模式", (popupEl.querySelector(".mzt-result")?.textContent || "").includes("First concat clause. Second concat clause."), popupEl.querySelector(".mzt-result")?.textContent);

  // 验证拼接锁存已自动消费不卡键：后续不按 Ctrl 的普通选区应开启新任务而非继续拼接
  H.setDoc("Fresh standalone selection.");
  cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { button: 0, ctrlKey: false, clientX: 140, clientY: 200, bubbles: true }));
  H.triggerCmSelection(0, 27);
  cmContentEl.dispatchEvent(new window.PointerEvent("pointerup", { button: 0, ctrlKey: false, clientX: 300, clientY: 200, bubbles: true }));
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Fresh standalone selection."), { timeoutMs: 900 });
  const afterNonCtrl = popupEl.querySelector(".mzt-result")?.textContent || "";
  check("Ctrl 拼接完成后锁存状态自动复位，后续普通选区不粘连拼接", afterNonCtrl.includes("Fresh standalone selection.") && !afterNonCtrl.includes("First concat clause."), afterNonCtrl);
  popupEl.querySelector(".mzt-close").click();

  // 6.3 跨屏长选区 coordsAtPos 返回 null 时依然通过 ctx.active.selection() 保存 range 并成功加入笔记
  const savedCoordsAtPos = H.cmView.coordsAtPos;
  H.cmView.coordsAtPos = () => null;
  H.setDoc("Cross screen long selection.");
  H.setSel(0, 28);
  await H.runCommand("translate-selection");
  await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Cross screen long selection."));
  const editsBeforeCross = H.edits.length;
  await H.runCommand("add-to-note");
  check("coordsAtPos 返回 null 的跨屏长选区仍保存 range 并成功加入笔记", H.edits.length === editsBeforeCross + 1 && H.edits[H.edits.length - 1].from === 28 && H.edits[H.edits.length - 1].to === 28, JSON.stringify(H.edits[H.edits.length - 1]));
  H.cmView.coordsAtPos = savedCoordsAtPos;
  popupEl.querySelector(".mzt-close").click();

  // 6.4 「加入笔记」5 模式精确校验 + docPath/docVersion 安全拒写守卫
  const runNoteMode = async (mode, extraSettings = {}) => {
    await H.ctx.settings.set({ noteInsertMode: mode, ...extraSettings });
    await flushMicrotasks();
    H.setDocPath("notes/note-modes.md", "Hello world.");
    H.setSel(0, 12);
    await H.runCommand("translate-selection");
    await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("你好，世界。"));
    await H.runCommand("add-to-note");
    return H.doc;
  };

  const docAppend = await runNoteMode("append");
  const rawCountInAppend = (docAppend.match(/Hello world\./g) || []).length;
  check("加入笔记 append 模式：文档内原文仅出现 1 次（彻底根治重复原文 Bug）", docAppend === "Hello world.\n\n你好，世界。" && rawCountInAppend === 1, JSON.stringify({ docAppend, rawCountInAppend }));

  const docBlockquote = await runNoteMode("blockquote");
  check("加入笔记 blockquote 模式精确输出引用译文", docBlockquote === "Hello world.\n\n> 你好，世界。", JSON.stringify(docBlockquote));

  const docCallout = await runNoteMode("callout");
  check("加入笔记 callout 模式精确输出折叠 Callout", docCallout.startsWith("Hello world.\n\n> [!note]- Translation (") && docCallout.endsWith("\n> 你好，世界。"), JSON.stringify(docCallout));

  const docReplace = await runNoteMode("replace");
  check("加入笔记 replace 模式精确替换选区原文", docReplace === "你好，世界。", JSON.stringify(docReplace));

  const docCustomWithRaw = await runNoteMode("custom", { noteTemplate: "{{raw}} {{splitChar}} {{result}} [{{service}}]" });
  check("加入笔记 custom 模式（含 {{raw}}）精确替换且不重复原文", docCustomWithRaw === "Hello world. 🔤 你好，世界。 [必应]", JSON.stringify(docCustomWithRaw));

  const docCustomNoRaw = await runNoteMode("custom", { noteTemplate: "\n> {{result}}" });
  check("加入笔记 custom 模式（不含 {{raw}}）精确追加译文", docCustomNoRaw === "Hello world.\n> 你好，世界。", JSON.stringify(docCustomNoRaw));

  await H.ctx.settings.set({ noteInsertMode: "append" });
  await flushMicrotasks();

  // docPath 切换后安全拒绝写入
  H.setDocPath("notes/doc-a.md", "Hello world.");
  H.setSel(0, 12);
  await H.runCommand("translate-selection");
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("你好，世界。"));
  H.setDocPath("notes/doc-b.md", "Untouched doc B.");
  const editsBeforePathMismatch = H.edits.length;
  const noticesBeforePathMismatch = H.notices.length;
  await H.runCommand("add-to-note");
  check("切换 docPath 后安全拒绝写入且给出错误提示", H.edits.length === editsBeforePathMismatch && H.doc === "Untouched doc B." && H.notices.slice(noticesBeforePathMismatch).some((n) => n.kind === "error"));

  // docVersion 变更后安全拒绝写入
  H.setDocPath("notes/doc-a.md", "Hello world.");
  H.setSel(0, 12);
  await H.runCommand("translate-selection");
  await waitFor(() => (popupEl.querySelector(".mzt-result")?.textContent || "").includes("你好，世界。"));
  H.bumpDocVersion();
  const editsBeforeVerMismatch = H.edits.length;
  const noticesBeforeVerMismatch = H.notices.length;
  await H.runCommand("add-to-note");
  check("docVersion 变更后安全拒绝写入且给出错误提示", H.edits.length === editsBeforeVerMismatch && H.notices.slice(noticesBeforeVerMismatch).some((n) => n.kind === "error"));
  popupEl.querySelector(".mzt-close").click();

  // 6.5 阅读模式禁用笔记写入且允许只读 DOM 划词；PDF/附件视图安全守卫
  H.setDocPath("notes/reading.md", "Hello world.");
  H.setSel(0, 12);
  H.setReadingMode(true);
  const addNoteMenu = H.menus.find((m) => m.label.includes("加入笔记"));
  check("阅读模式下编辑器右键菜单「加入笔记」enabled() 返回 false", Boolean(addNoteMenu) && addNoteMenu.enabled() === false);
  const editsBeforeReadingWrite = H.edits.length;
  await H.runCommand("add-to-note");
  check("阅读模式下执行加入笔记被严格拦截", H.edits.length === editsBeforeReadingWrite);

  H.setSel(0, 0);
  const readingPara = window.document.querySelector(".reading-para");
  const domRange = window.document.createRange();
  domRange.selectNodeContents(readingPara.firstChild);
  const domSel = window.getSelection();
  domSel.removeAllRanges();
  domSel.addRange(domRange);
  readingPara.dispatchEvent(new window.PointerEvent("pointerdown", { button: 0, clientX: 150, clientY: 220, bubbles: true }));
  readingPara.dispatchEvent(new window.PointerEvent("pointerup", { button: 0, clientX: 300, clientY: 220, bubbles: true }));
  await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Reading mode selection text."), { timeoutMs: 800 });
  const popupNoteBtn = popupEl.querySelector(".mzt-foot button[title*='加入笔记']");
  check("阅读模式允许只读 DOM 划词弹窗且隐藏笔记写入按钮", !popupEl.classList.contains("is-hidden") && popupNoteBtn?.style.display === "none");
  domSel.removeAllRanges();
  H.setReadingMode(false);

  H.setActiveView({ id: "att-pdf-1", kind: "attachment" });
  check("切换到 PDF/附件视图时立即隐藏未 Pin 弹窗", popupEl.classList.contains("is-hidden"));
  const netBeforeAtt = mockNet.requests.length;
  H.setSel(0, 12);
  await H.runCommand("translate-selection");
  await flushMicrotasks();
  check("PDF/附件视图安全守卫：阻止划词翻译并给出提示", mockNet.requests.length === netBeforeAtt && H.notices.some((n) => /附件|PDF/.test(n.msg)));
  H.setActiveView({ id: null, kind: "editor" });

  // 6.6 文件树右键整篇翻译：生成不覆盖原稿的 .bilingual.md / .zh.md 并支持重名递增
  check("注册了 2 项文件树右键翻译菜单（双语对照 / 译文副本）", H.fileTreeMenus.length === 2);
  const ftBilingual = H.fileTreeMenus.find((m) => m.label.includes("双语"));
  const ftPure = H.fileTreeMenus.find((m) => m.label.includes("译文副本"));
  check("文件树右键菜单仅对 .md 文件启用", ftBilingual.enabled("notes/paper.md") === true && ftBilingual.enabled("assets/pic.png") === false);

  const origPaperContent = H.vaultFiles.get("notes/paper.md");
  ftBilingual.run("notes/paper.md");
  await waitFor(() => H.vaultFiles.has("notes/paper.bilingual.md"));
  const biContent = H.vaultFiles.get("notes/paper.bilingual.md");
  check("文件树双语翻译生成 .bilingual.md 且原稿未被覆盖", H.vaultFiles.get("notes/paper.md") === origPaperContent && biContent.includes("title: Sample Paper") && biContent.includes("const keepCode = 42;") && biContent.includes("> [必应:zh-Hans] This is a sample paragraph for translation."), biContent.slice(0, 240));

  ftBilingual.run("notes/paper.md");
  await waitFor(() => H.vaultFiles.has("notes/paper.bilingual-2.md"));
  check("双语翻译重名时安全递增为 .bilingual-2.md", H.vaultFiles.has("notes/paper.bilingual-2.md") && H.vaultFiles.get("notes/paper.bilingual.md") === biContent);

  ftPure.run("notes/paper.md");
  await waitFor(() => H.vaultFiles.has("notes/paper.zh.md"));
  const pureContent = H.vaultFiles.get("notes/paper.zh.md");
  check("文件树纯译文翻译生成 .zh.md 且保留 Frontmatter 与代码块", pureContent.includes("title: Sample Paper") && pureContent.includes("const keepCode = 42;") && pureContent.includes("# [必应:zh-Hans] Introduction"));

  ftPure.run("notes/paper.md");
  await waitFor(() => H.vaultFiles.has("notes/paper.zh-2.md"));
  check("纯译文翻译重名时安全递增为 .zh-2.md", H.vaultFiles.has("notes/paper.zh-2.md"));

  // 非简体中文目标语言（如 zh-Hant）生成精确语言后缀 .zh-Hant.md
  await H.ctx.settings.set({ targetLanguage: "zh-Hant" });
  await flushMicrotasks();
  ftPure.run("notes/paper.md");
  await waitFor(() => H.vaultFiles.has("notes/paper.zh-Hant.md"));
  check("目标语为 zh-Hant 时纯译文生成 .zh-Hant.md 且原稿完整保留", H.vaultFiles.has("notes/paper.zh-Hant.md") && H.vaultFiles.get("notes/paper.md") === origPaperContent);
  await H.ctx.settings.set({ targetLanguage: "zh-Hans" });
  await flushMicrotasks();

  // 6.7 自定义快捷键验证 ctx.ui.matchesShortcut(e) 避冲突 + 拒绝裸单字符劫持
  await H.ctx.settings.set({ hotkeyPanel: "Alt-Shift-p", hotkeyTranslate: "t" });
  await flushMicrotasks();
  const panelEntry = H.panels.get(`${distManifest.id}:translate`);
  const rendersBeforeHotkey = panelEntry.rendered;

  H.setHostShortcutMatcher(() => true);
  const evOccupied = new window.KeyboardEvent("keydown", { key: "p", code: "KeyP", altKey: true, shiftKey: true, bubbles: true, cancelable: true });
  cmContentEl.dispatchEvent(evOccupied);
  check("快捷键避冲突：ctx.ui.matchesShortcut 返回 true 时不触发插件快捷键", panelEntry.rendered === rendersBeforeHotkey && evOccupied.defaultPrevented === false);

  H.setHostShortcutMatcher(() => false);
  const evFree = new window.KeyboardEvent("keydown", { key: "p", code: "KeyP", altKey: true, shiftKey: true, bubbles: true, cancelable: true });
  cmContentEl.dispatchEvent(evFree);
  check("快捷键生效：ctx.ui.matchesShortcut 返回 false 时正常触发", panelEntry.rendered === rendersBeforeHotkey + 1 && evFree.defaultPrevented === true);

  const evBareChar = new window.KeyboardEvent("keydown", { key: "t", code: "KeyT", bubbles: true, cancelable: true });
  cmContentEl.dispatchEvent(evBareChar);
  check("安全守卫：拒绝无修饰键的裸单字符快捷键，不劫持正常打字", evBareChar.defaultPrevented === false);

  // 6.8 QuickPick（服务 / 目标语言 / 历史）
  const qpCount1 = H.quickPicks.length;
  await H.runCommand("pick-service");
  check("pick-service 命令唤起 ctx.ui.quickPick", H.quickPicks.length === qpCount1 + 1);
  const svcQp = H.quickPicks[H.quickPicks.length - 1];
  const googleItem = svcQp.opts.items.find((it) => it.value?.id === "googleapi");
  await svcQp.opts.onPick(googleItem);
  await flushMicrotasks();
  check("QuickPick 切换服务同步更新设置与状态栏", (await H.ctx.settings.get()).translateService === "googleapi" && /Google/.test(H.statusEl?.textContent || ""));

  await H.runCommand("pick-target-language");
  const langQp = H.quickPicks[H.quickPicks.length - 1];
  const koItem = langQp.opts.items.find((it) => it.value?.code === "ko");
  await langQp.opts.onPick(koItem);
  await flushMicrotasks();
  check("QuickPick 切换目标语言同步更新设置与状态栏 (韩语)", (await H.ctx.settings.get()).targetLanguage === "ko" && /韩语/.test(H.statusEl?.textContent || ""));

  await H.runCommand("search-history");
  const histQp = H.quickPicks[H.quickPicks.length - 1];
  const histItems = typeof histQp.opts.items === "function" ? histQp.opts.items("") : histQp.opts.items;
  check("QuickPick 历史搜索返回非空历史列表", Array.isArray(histItems) && histItems.length >= 1, String(histItems?.length));

  await H.ctx.settings.set({ translateService: "bing", targetLanguage: "zh-Hans" });
  await flushMicrotasks();

  // 6.9 密钥 JSON 批量管理浮卡
  await H.runCommand("manage-keys");
  const keyCard = window.document.querySelector(".mzt-dialog-layer .mzt-dialog-card");
  check("密钥批量管理浮卡挂载于 document.body (z-index >= 10100，高于 Morz 9998 设置弹窗且带 data-morz-overlay)", Boolean(keyCard) && Number(keyCard.parentElement.style.zIndex) >= 10100 && keyCard.parentElement.dataset.morzOverlay === "true");
  const keyTextarea = keyCard.querySelector("textarea.mzt-code-textarea");
  keyTextarea.value = JSON.stringify({ chatgpt: "sk-bulk-json-key-001", deeplfree: "dl-bulk-002:fx" });
  const validateBtn = [...keyCard.querySelectorAll("button")].find((b) => b.textContent.includes("校验"));
  validateBtn.click();
  check("密钥批量管理浮卡校验并格式化 JSON", keyCard.textContent.includes("2 个有效服务密钥"));
  const testKeyBtn = [...keyCard.querySelectorAll("button")].find((b) => b.textContent.includes("一键测试"));
  testKeyBtn.click();
  await waitFor(() => keyCard.textContent.includes("测试成功"));
  check("密钥批量管理浮卡一键测试连通性成功", keyCard.textContent.includes("测试成功"));
  const saveKeysBtn = [...keyCard.querySelectorAll("button")].find((b) => b.textContent.includes("保存全部密钥"));
  saveKeysBtn.click();
  await waitFor(() => !window.document.querySelector(".mzt-dialog-card"));
  const afterBulkSecrets = await H.ctx.settings.get();
  const kvAfterBulk = H.kv.get(`sdk-settings:${distManifest.id}`) || {};
  check("密钥批量保存写入 OS 钥匙串且不落入 KV JSON", afterBulkSecrets.secret_chatgpt === "sk-bulk-json-key-001" && afterBulkSecrets.secret_deeplfree === "dl-bulk-002:fx" && !("secret_chatgpt" in kvAfterBulk) && !("secret_deeplfree" in kvAfterBulk));

  // 6.10 自定义 GPT 重命名浮卡（通过统一设置中心 Tab 1 入口打开）
  const nativeLauncherBtn = (H.schema || []).find((f) => f.key === "openSettingsCenter");
  check("Morz 原生设置页提供 openSettingsCenter 统一入口按钮", typeof nativeLauncherBtn?.action === "function");
  await nativeLauncherBtn.action();
  await flushMicrotasks();
  const launchedSetCard = window.document.body.querySelector(".mzt-settings-card");
  check("点击 Morz 原生设置入口直接打开墨译统一设置中心（z-index >= 10100）", Boolean(launchedSetCard && Number(launchedSetCard.parentElement?.style?.zIndex) >= 10100));
  const openRenamerBtn = [...(launchedSetCard?.querySelectorAll("button") || [])].find((b) =>
    (b.textContent || "").includes("自定义 GPT 1–3")
  );
  openRenamerBtn?.click();
  await flushMicrotasks();
  const gptCard = window.document.querySelector(".mzt-dialog-card[data-kind='custom-gpt-renamer']");
  check("自定义 GPT 重命名浮卡正常打开并置顶于设置中心之上", Boolean(gptCard && gptCard.textContent.includes("自定义 GPT 1–3") && Number(gptCard.parentElement?.style?.zIndex) > Number(launchedSetCard?.parentElement?.style?.zIndex)));
  const gptInputs = [...gptCard.querySelectorAll("input.mzt-input")];
  gptInputs[0].value = "DeepSeek R1";
  gptInputs[0].dispatchEvent(new window.Event("input", { bubbles: true }));
  gptInputs[1].value = "https://api.deepseek.com/v1";
  gptInputs[2].value = "deepseek-chat";
  const saveGptBtn = [...gptCard.querySelectorAll("button")].find((b) => b.classList.contains("mzt-primary") && b.textContent.includes("保存"));
  saveGptBtn.click();
  await waitFor(() => !window.document.querySelector(".mzt-dialog-card[data-kind='custom-gpt-renamer']"));
  launchedSetCard?.querySelector(".mzt-dialog-close")?.click();
  await flushMicrotasks();
  const afterGptCfg = await H.ctx.settings.get();
  check("自定义 GPT 重命名浮卡保存名称/端点/模型至设置", afterGptCfg.customgpt1Name === "DeepSeek R1" && afterGptCfg.customgpt1Endpoint === "https://api.deepseek.com/v1" && afterGptCfg.customgpt1Model === "deepseek-chat", JSON.stringify({ n: afterGptCfg.customgpt1Name, e: afterGptCfg.customgpt1Endpoint, m: afterGptCfg.customgpt1Model }));

  // 6.11 整篇文档翻译浮卡（当前文档翻译）
  const origCurrentDoc = "# Heading\n\nCurrent document paragraph.";
  H.vaultFiles.set("notes/current-doc.md", origCurrentDoc);
  H.setDocPath("notes/current-doc.md", origCurrentDoc);
  await H.runCommand("translate-document");
  const docCard = window.document.querySelector(".mzt-dialog-layer .mzt-dialog-card");
  check("整篇文档翻译浮卡正常打开并包含进度条", Boolean(docCard && docCard.querySelector(".mzt-progress-bar")));
  const startDocBtn = [...docCard.querySelectorAll("button")].find((b) => b.textContent.includes("开始翻译"));
  startDocBtn.click();
  await waitFor(() => H.vaultFiles.has("notes/current-doc.bilingual.md"));
  check("整篇文档翻译浮卡执行完成：进度 100%、生成 .bilingual.md 且未覆盖原稿", docCard.querySelector(".mzt-progress-bar").style.width === "100%" && H.vaultFiles.get("notes/current-doc.md") === origCurrentDoc && H.doc === origCurrentDoc && H.vaultFiles.get("notes/current-doc.bilingual.md").includes("> [必应:zh-Hans] Current document paragraph."));

  // 6.12 跨插件 ctx.services.provide("translate", ...) 调用
  const translateBus = H.providedServices.get("translate");
  check("跨插件总线 ctx.services.provide('translate') 已注册", Boolean(translateBus && typeof translateBus.translate === "function" && typeof translateBus.getServices === "function"));
  check("跨插件总线 getVersion() === manifest.version (2.1.0) 且 getServices() 返回全部 48 服务", translateBus.getVersion() === distManifest.version && translateBus.getServices().length === 48 && translateBus.getServices("word").length === 9 && translateBus.getServices("sentence").length === 39, `ver=${translateBus.getVersion()}, total=${translateBus.getServices().length}`);
  const busRes = await translateBus.translate("Cross plugin API check.", { to: "zh-Hans" });
  check("跨插件总线 translate() 返回准确译文", busRes?.status === "done" && busRes.text.includes("[必应:zh-Hans] Cross plugin API check."), JSON.stringify(busRes));

  // 6.12b v2.1.0 极简渐进弹窗、一键直达设置与 TreeTab 风格赞助浮卡回归
  {
    let sdkOpenSettingsCalledWith = null;
    window.__sdkOpenSettings = async (id) => {
      sdkOpenSettingsCalledWith = id;
    };
    try {
      // 极简弹窗：默认隐藏引擎抽屉与原文抽屉、无正文上方朗读大胶囊、底栏提供一键设置⚙️与⋯更多菜单
      H.setDoc("A concise academic test sentence.");
      H.setSel(0, 33);
      await H.runCommand("translate-selection");
      await waitFor(() => !popupEl.classList.contains("is-hidden"));
      const metaPill = popupEl.querySelector(".mzt-popup-meta-btn");
      const drawer = popupEl.querySelector(".mzt-popup-drawer");
      const rawWrap = popupEl.querySelector(".mzt-raw-wrap");
      check("v2.1 极简弹窗：顶栏元信息胶囊无刺眼钥匙 emoji 且引擎/原文抽屉默认隐藏、无正文上方 .mzt-audio-bar", Boolean(metaPill && !/🗝️|🔑|📍/.test(metaPill.textContent || "") && drawer?.hidden === true && rawWrap?.hidden === true && !popupEl.querySelector(".mzt-audio-bar")), metaPill?.textContent);

      metaPill.click();
      check("v2.1 极简弹窗：点击顶栏元信息胶囊展开引擎/语言抽屉", drawer.hidden === false);
      metaPill.click();
      check("v2.1 极简弹窗：再次点击元信息胶囊收起抽屉", drawer.hidden === true);

      const moreBtn = popupEl.querySelector(".mzt-popup-more-btn");
      const moreMenu = popupEl.querySelector(".mzt-popup-more-menu");
      moreBtn?.click();
      check("v2.1 极简弹窗：点击 ⋯ 展开更多菜单且完整保留全部低频功能项 (>=9项)", Boolean(moreMenu && moreMenu.hidden === false && moreMenu.querySelectorAll("button").length >= 9), String(moreMenu?.querySelectorAll("button").length));
      moreBtn?.click();

      const popupSettingsBtn = popupEl.querySelector(".mzt-popup-settings-btn");
      popupSettingsBtn?.click();
      await flushMicrotasks();
      const settingsCard = window.document.body.querySelector(".mzt-settings-card");
      check("v2.3 设置中心：点击弹窗底栏 ⚙️ 按钮打开墨译专属分标签设置中心 (z-index >= 10100)", Boolean(settingsCard && Number(settingsCard.parentElement?.style?.zIndex) >= 10100));

      // v2.3 设置中心「应用」不关窗 + 未保存修改点击 × 弹出置顶确认框（Issue 9 & Issue 7 & Issue 10）
      const applyBtn = settingsCard?.querySelector(".mzt-settings-apply-btn");
      const firstSelect = settingsCard?.querySelector("select.mzt-set-input");
      check("v2.3 设置中心：初始干净态「应用」按钮禁用", Boolean(applyBtn && applyBtn.disabled === true));
      if (firstSelect) {
        firstSelect.value = "huoshanweb";
        firstSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
        await flushMicrotasks();
      }
      check("v2.3 设置中心：修改配置后激活「应用」并显示未保存提示", Boolean(applyBtn && applyBtn.disabled === false && settingsCard.querySelector(".mzt-settings-dirty-badge")?.hidden === false));
      applyBtn?.click();
      await flushMicrotasks();
      await waitFor(() => applyBtn?.disabled === true);
      const toastLayerAfterApply = window.document.body.querySelector(".mzt-toast-layer");
      check(
        "v2.3 设置中心：点击「应用」立即落盘且保持窗口不关闭，并在 z-index: 10300 顶层弹出通知不被遮挡",
        Boolean(
          window.document.body.querySelector(".mzt-settings-card") &&
            (await H.ctx.settings.get()).translateService === "huoshanweb" &&
            toastLayerAfterApply &&
            Number(toastLayerAfterApply.style.zIndex) >= 10300
        )
      );

      // 再次修改配置后直接点 ×：绝不静默关闭，必须弹出置顶确认框（高于设置中心！）
      if (firstSelect) {
        firstSelect.value = "bing";
        firstSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
        await flushMicrotasks();
      }
      settingsCard?.querySelector(".mzt-dialog-close")?.click();
      await flushMicrotasks();
      const confirmCard = window.document.body.querySelector(".mzt-confirm-card");
      check(
        "v2.3 未保存保护：有未保存更改时点击 × 不直接关闭，弹出置顶保存确认框且层级高于设置窗口",
        Boolean(
          window.document.body.querySelector(".mzt-settings-card") &&
            confirmCard &&
            Number(confirmCard.parentElement?.style?.zIndex) > Number(settingsCard?.parentElement?.style?.zIndex)
        )
      );
      // 点击确认框中的「保存并关闭」
      const saveAndCloseBtn = confirmCard?.querySelector(".mzt-btn.mzt-primary");
      saveAndCloseBtn?.click();
      await waitFor(() => !window.document.body.querySelector(".mzt-settings-card"));
      check("v2.3 未保存保护：点击「保存并关闭」落盘配置并关闭设置窗口", (await H.ctx.settings.get()).translateService === "bing");

      // v2.3 命令面板 open-settings 与 open-help 均可直达对应窗口
      await H.runCommand("open-settings");
      await flushMicrotasks();
      const setCard2 = window.document.body.querySelector(".mzt-settings-card");
      check("v2.3 命令面板 open-settings 打开墨译设置中心", Boolean(setCard2));

      // 统一设置中心验证：Tab 1 完整涵盖高级 LLM/云参数与 LLM 词典，Tab 4 移除「Morz 系统插件设置」并提供长效缓存卡片与导入导出
      const tabBtns2 = [...(setCard2?.querySelectorAll(".mzt-settings-tab") || [])];
      const svcSel2 = setCard2?.querySelector("select.mzt-set-input");
      if (svcSel2) {
        svcSel2.value = "chatgpt";
        svcSel2.dispatchEvent(new window.Event("change", { bubbles: true }));
      }
      const hasAdvLlmDetails = Boolean(setCard2?.querySelector("details.mzt-set-details"));
      // 修改未保存草稿后再次触发 open-settings：应置顶复用原窗口，不丢失未保存改动！
      await H.runCommand("open-settings");
      await flushMicrotasks();
      const keptDraftAfterReopen = Boolean(
        window.document.body.querySelector(".mzt-settings-card") === setCard2 &&
          setCard2?.querySelector(".mzt-settings-dirty-badge")?.hidden === false
      );
      check("统一设置中心：支持完整 LLM/云引擎参数且重复打开不丢未保存草稿", hasAdvLlmDetails && keptDraftAfterReopen);

      // 切换到 Tab 4（缓存与高级）：确认彻底移除冗余「Morz 系统插件设置」按钮，并展示长效缓存统计卡片与导入导出浮卡
      tabBtns2[3]?.click();
      await flushMicrotasks();
      const hasNativeSettingsBtn = [...(setCard2?.querySelectorAll("button") || [])].some((b) =>
        (b.textContent || "").includes("Morz 系统插件设置") || (b.textContent || "").includes("Morz Native Settings")
      );
      const cacheStatsCard = setCard2?.querySelector(".mzt-cache-stats-card");
      const cacheTransferBtn = [...(setCard2?.querySelectorAll("button") || [])].find((b) =>
        (b.textContent || "").includes("导入 / 导出缓存")
      );
      cacheTransferBtn?.click();
      await flushMicrotasks();
      const transferCard = window.document.body.querySelector(".mzt-cache-transfer-card");
      const transferJsonOk = Boolean(transferCard && transferCard.querySelector("textarea")?.value.includes('"inktrans-cache"'));
      transferCard?.querySelector(".mzt-dialog-close")?.click();
      check(
        "统一设置中心 Tab 4：彻底剔除被遮挡的「Morz 系统插件设置」按钮，提供长效缓存总览卡与 JSON 导入导出浮卡",
        !hasNativeSettingsBtn && Boolean(cacheStatsCard) && transferJsonOk,
        JSON.stringify({ hasNativeSettingsBtn, hasCard: Boolean(cacheStatsCard), transferJsonOk })
      );

      // 放弃上面测试的脏改动并关闭设置中心
      setCard2?.querySelector(".mzt-dialog-close")?.click();
      await flushMicrotasks();
      const discardConfirm = window.document.body.querySelector(".mzt-confirm-card");
      const discardBtn = discardConfirm?.querySelector(".mzt-btn.mzt-danger");
      discardBtn?.click();
      await waitFor(() => !window.document.body.querySelector(".mzt-settings-card"));

      // 再次打开干净设置中心以验证子浮卡（赞助卡）置顶层级
      await H.runCommand("open-settings");
      await flushMicrotasks();
      const setCard3 = window.document.body.querySelector(".mzt-settings-card");
      // 在设置中心开启态打开支持卡片：支持卡片必须严格叠在设置中心上方！
      await H.runCommand("open-support");
      await flushMicrotasks();
      const supOverSet = window.document.body.querySelector(".mzt-support-card");
      check(
        "v2.3 层级验证：设置中心开启时打开赞助浮卡严格置顶（不被设置遮挡）",
        Boolean(supOverSet && Number(supOverSet.parentElement?.style?.zIndex) > Number(setCard3?.parentElement?.style?.zIndex))
      );
      supOverSet?.querySelector(".mzt-dialog-close")?.click();
      setCard3?.querySelector(".mzt-dialog-close")?.click();

      // Ctrl + 滚轮调节弹窗字号（向上放大、向下缩小、边界夹紧 10–28px、防抖持久化、普通滚轮不误触）
      await H.ctx.settings.set({ fontSize: 13 });
      await flushMicrotasks();
      H.setDoc("Ctrl wheel zoom font size verification sentence.");
      H.setSel(0, 48);
      await H.runCommand("translate-selection");
      await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.querySelector(".mzt-result")?.textContent || "").includes("Ctrl wheel zoom"));

      // 普通滚轮（不按 Ctrl）不修改字号且不拦截默认滚动
      const plainWheel = new window.WheelEvent("wheel", { deltaY: -120, ctrlKey: false, bubbles: true, cancelable: true });
      popupEl.dispatchEvent(plainWheel);
      const fsAfterPlain = popupEl.querySelector(".mzt-result")?.style.fontSize;
      check("弹窗普通滚轮（未按 Ctrl）不改变字号且不拦截页面滚动", !plainWheel.defaultPrevented && fsAfterPlain === "13px", `prevented=${plainWheel.defaultPrevented}, fs=${fsAfterPlain}`);

      // Ctrl + 滚轮向上 2 次：13 -> 15px，实时更新 DOM 并显示 .mzt-font-hud
      const zoomUp1 = new window.WheelEvent("wheel", { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true });
      const zoomUp2 = new window.WheelEvent("wheel", { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true });
      popupEl.dispatchEvent(zoomUp1);
      popupEl.dispatchEvent(zoomUp2);
      const fsAfterUp = popupEl.querySelector(".mzt-result")?.style.fontSize;
      const hudTextUp = popupEl.querySelector(".mzt-font-hud")?.textContent || "";
      const hudVisible = popupEl.querySelector(".mzt-font-hud")?.hidden === false;
      check(
        "弹窗 Ctrl+滚轮向上放大字号（13→15px），拦截整页缩放并显示瞬时字号提示",
        zoomUp1.defaultPrevented && zoomUp2.defaultPrevented && fsAfterUp === "15px" && hudVisible && hudTextUp.includes("15px"),
        JSON.stringify({ prevented: zoomUp1.defaultPrevented, fsAfterUp, hudVisible, hudTextUp })
      );

      // 等待防抖落盘至设置
      await waitFor(() => H.kv.get(`sdk-settings:${distManifest.id}`)?.fontSize === 15, { timeoutMs: 1200 });
      check("弹窗 Ctrl+滚轮缩放后的字号自动防抖持久化至设置 (fontSize=15)", (await H.ctx.settings.get()).fontSize === 15);

      // Ctrl + 滚轮向下：15 -> 14px，并验证最小/最大边界夹紧 [10, 28]
      popupEl.dispatchEvent(new window.WheelEvent("wheel", { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
      const fsAfterDown = popupEl.querySelector(".mzt-result")?.style.fontSize;
      for (let i = 0; i < 20; i++) {
        popupEl.dispatchEvent(new window.WheelEvent("wheel", { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }));
      }
      const fsAtMax = popupEl.querySelector(".mzt-result")?.style.fontSize;
      const hudAtMax = popupEl.querySelector(".mzt-font-hud")?.textContent || "";
      for (let i = 0; i < 25; i++) {
        popupEl.dispatchEvent(new window.WheelEvent("wheel", { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
      }
      const fsAtMin = popupEl.querySelector(".mzt-result")?.style.fontSize;
      const hudAtMin = popupEl.querySelector(".mzt-font-hud")?.textContent || "";
      check(
        "弹窗 Ctrl+滚轮向下缩小及边界夹紧正确（14px、上限 28px、下限 10px）",
        fsAfterDown === "14px" && fsAtMax === "28px" && hudAtMax.includes("28px") && fsAtMin === "10px" && hudAtMin.includes("10px"),
        JSON.stringify({ fsAfterDown, fsAtMax, hudAtMax, fsAtMin, hudAtMin })
      );

      // 关闭弹窗并恢复默认字号 13px
      await H.ctx.settings.set({ fontSize: 13 });
      await flushMicrotasks();

      // v2.3 内置用户帮助浮卡（Issue 4）
      await H.runCommand("open-help");
      await flushMicrotasks();
      const helpCard = window.document.body.querySelector(".mzt-help-card");
      check(
        "v2.3 内置帮助指南：三标签完整呈现且说明 11 款免密引擎开箱即用",
        Boolean(helpCard && helpCard.querySelectorAll(".mzt-settings-tab").length === 3 && (helpCard.textContent || "").includes("免密"))
      );
      helpCard?.querySelector(".mzt-dialog-close")?.click();

      // v2.3 单词词典层层递进展示（Issue 3）：默认折叠短语/例句，点击胶囊按需展开
      H.setDoc("hello");
      H.setSel(0, 5);
      await H.runCommand("translate-selection");
      await waitFor(() => popupEl.querySelector(".mzt-dict.is-progressive"));
      const dictRoot = popupEl.querySelector(".mzt-dict.is-progressive");
      const exSec = dictRoot?.querySelector('.mzt-dict-detail-section[data-section="examples"]');
      const exPill = dictRoot?.querySelector('.mzt-dict-pill[data-section="examples"]');
      const wasHiddenBeforeClick = Boolean(exSec && exSec.hidden === true);
      exPill?.click();
      const isVisibleAfterClick = Boolean(exSec && exSec.hidden === false && dictRoot.classList.contains("is-expanded"));
      check(
        "v2.3 词典层层递进：默认仅显示核心释义（例句折叠），点击底部「例句」胶囊按需展开",
        wasHiddenBeforeClick && isVisibleAfterClick,
        `before=${wasHiddenBeforeClick}, after=${isVisibleAfterClick}`
      );

      // v2.3 Markdown 表格单元格 DOM 选区响应（Issue 1）
      H.setDoc("| Term | Note |\n| --- | --- |\n| Resilience | Alpine |");
      H.setSel(0, 0); // 模拟编辑模式下 CM6 选区为空，实际选区位于 .md-table-wrap <td> 内
      const tblWrap = window.document.createElement("div");
      tblWrap.className = "md-table-wrap";
      const tdCell = window.document.createElement("td");
      tdCell.textContent = "Ecological resilience in alpine valleys";
      tblWrap.appendChild(tdCell);
      window.document.body.appendChild(tblWrap);
      try {
        const tblRange = window.document.createRange();
        tblRange.selectNodeContents(tdCell);
        const winSel = window.getSelection();
        winSel.removeAllRanges();
        winSel.addRange(tblRange);
        popupEl.classList.add("is-hidden");
        tdCell.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 120, clientY: 160 }));
        tdCell.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 260, clientY: 160 }));
        await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.textContent || "").includes("Ecological resilience"), 2500);
        check("v2.3 表格内划词：Markdown 表格 (.md-table-wrap) 单元格选中文字自动弹出翻译窗", !popupEl.classList.contains("is-hidden") && (popupEl.textContent || "").includes("Ecological resilience"));
        winSel.removeAllRanges();
      } finally {
        tblWrap.remove();
      }

      // v2.3 PDF.js 文本层选区响应（含 pointerdown 落在 pdf-canvas 边缘与 PDF 连字/断行自动优化，Issue 11）
      const prevActiveView = H.activeView;
      H.activeView = { id: "att-pdf-v23", kind: "attachment", path: "paper.pdf" };
      const pdfHost = window.document.createElement("div");
      pdfHost.className = "attachment-view is-pdf";
      const pdfViewer = window.document.createElement("div");
      pdfViewer.className = "pdf-viewer";
      const pdfPage = window.document.createElement("div");
      pdfPage.className = "pdf-page";
      const pdfCanvas = window.document.createElement("canvas");
      pdfCanvas.className = "pdf-canvas";
      const pdfLayer = window.document.createElement("div");
      pdfLayer.className = "pdf-text-layer";
      const pdfSpan = window.document.createElement("span");
      pdfSpan.textContent = "Signi\uFB01cant vege-\ntation dynamics in Smith et al.\nshowed clear shift.";
      pdfLayer.appendChild(pdfSpan);
      pdfPage.append(pdfCanvas, pdfLayer);
      pdfViewer.appendChild(pdfPage);
      pdfHost.appendChild(pdfViewer);
      window.document.body.appendChild(pdfHost);
      try {
        const pdfRange = window.document.createRange();
        pdfRange.selectNodeContents(pdfSpan);
        const winSel = window.getSelection();
        winSel.removeAllRanges();
        winSel.addRange(pdfRange);
        // 故意在 <canvas class="pdf-canvas"> 上按下、在 span 上松手，验证不误拦截
        pdfCanvas.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 100, clientY: 140 }));
        pdfSpan.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true, button: 0, clientX: 300, clientY: 160 }));
        await waitFor(() => (popupEl.textContent || "").includes("Significant vegetation dynamics in Smith et al. showed clear shift."), 2500);
        check("v2.3 PDF 划词适配：PDF.js 文本层（含 pdf-canvas 拖拽边缘）正常弹译且完成连字/断词/缩写清洗", (popupEl.textContent || "").includes("Significant vegetation dynamics in Smith et al. showed clear shift."));
        winSel.removeAllRanges();
      } finally {
        pdfHost.remove();
        H.activeView = prevActiveView;
      }

      // v2.3 防打扰轻触发模式：悬浮图标模式（Issue 8a）与修饰键模式（Issue 8b）
      await H.ctx.settings.set({ selectionTriggerMode: "icon", triggerIconBehavior: "hover" });
      await flushMicrotasks();
      popupEl.querySelector(".mzt-close")?.click();
      H.setDoc("Lightweight floating badge trigger test.");
      cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 120, clientY: 200 }));
      H.triggerCmSelection(0, 40);
      cmContentEl.dispatchEvent(new window.PointerEvent("pointerup", { bubbles: true, button: 0, clientX: 280, clientY: 200 }));
      await waitFor(() => window.document.body.querySelector(".mzt-trigger-btn"), { timeoutMs: 2000 });
      const triggerBtn = window.document.body.querySelector(".mzt-trigger-btn");
      const popupStillHiddenOnBadge = popupEl.classList.contains("is-hidden");
      // 模拟光标悬停在轻图标上 160ms 后自动展开翻译弹窗
      triggerBtn?.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: true }));
      await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.textContent || "").includes("Lightweight floating badge"), { timeoutMs: 2000 });
      check("v2.3 防打扰悬浮图标：划词仅现轻图标不弹大窗，悬停 160ms 自动展开翻译", Boolean(triggerBtn && popupStillHiddenOnBadge && !popupEl.classList.contains("is-hidden")));

      await H.ctx.settings.set({ selectionTriggerMode: "modifier", triggerModifier: "alt" });
      await flushMicrotasks();
      popupEl.querySelector(".mzt-close")?.click();
      H.setDoc("Modifier key selection trigger test.");
      // 不按 Alt 划词 -> 不弹出
      cmContentEl.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 100, clientY: 200 }));
      H.triggerCmSelection(0, 36);
      cmContentEl.dispatchEvent(new window.PointerEvent("pointerup", { bubbles: true, button: 0, clientX: 240, clientY: 200 }));
      await sleep(320);
      const noAutoWithoutAlt = popupEl.classList.contains("is-hidden");
      // 组合键 Alt+X 绝不误触单敲逻辑
      window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Alt", altKey: true, bubbles: true, cancelable: true }));
      window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "x", altKey: true, bubbles: true, cancelable: true }));
      window.document.dispatchEvent(new window.KeyboardEvent("keyup", { key: "Alt", altKey: false, bubbles: true, cancelable: true }));
      await sleep(80);
      const noFalseTriggerOnCombo = popupEl.classList.contains("is-hidden");
      // 选中后单独轻按 Alt -> 立即弹出翻译！
      window.document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Alt", altKey: true, bubbles: true, cancelable: true }));
      window.document.dispatchEvent(new window.KeyboardEvent("keyup", { key: "Alt", altKey: false, bubbles: true, cancelable: true }));
      await waitFor(() => !popupEl.classList.contains("is-hidden") && (popupEl.textContent || "").includes("Modifier key selection"), { timeoutMs: 2000 });
      check("v2.3 防打扰修饰键：常规划词不打断、组合键不误触、选中后单敲 Alt 立即翻译", noAutoWithoutAlt && noFalseTriggerOnCombo && !popupEl.classList.contains("is-hidden"), JSON.stringify({ noAutoWithoutAlt, noFalseTriggerOnCombo, hiddenAfterTap: popupEl.classList.contains("is-hidden"), popupText: (popupEl.textContent || "").slice(0, 60) }));

      // 恢复默认触发模式以便后续清理测试
      await H.ctx.settings.set({ selectionTriggerMode: "auto" });
      await flushMicrotasks();

      // 多引擎顶栏 .toolbar-button 均为纯图标按钮（零文本节点，不发生 32px 竖排乱码）
      const tbBtns = stToolbarHost ? [...stToolbarHost.querySelectorAll(".toolbar-button")] : [];
      check(
        "v2.1.1 多引擎顶部工具栏 .toolbar-button 全为纯 SVG 图标按钮（无中文文本挤成竖排）",
        tbBtns.length >= 6 && tbBtns.every((b) => b.querySelector("svg") && (b.textContent || "").trim() === "" && Boolean(b.getAttribute("title"))),
        `btns=${tbBtns.length}`
      );

      // 赞助浮卡：纯本地二维码、三等分切换（微信/支付宝/Ko-fi）、无旧版 <details> 与冗余关闭按钮、信任制致谢持久化
      await H.runCommand("open-support");
      await flushMicrotasks();
      const supportCard = window.document.body.querySelector(".mzt-support-card");
      const qrImg = supportCard?.querySelector(".mzt-support-qr-img");
      const segBtns = supportCard ? [...supportCard.querySelectorAll(".mzt-support-seg button")] : [];
      const initialQrSrc = qrImg?.getAttribute("src") || "";
      segBtns[1]?.click();
      const switchedQrSrc = qrImg?.getAttribute("src") || "";
      segBtns[2]?.click();
      const kofiPanel = supportCard?.querySelector(".mzt-support-kofi-panel");
      const hasOldDetails = Boolean(supportCard?.querySelector("details"));
      const thanksBtn = supportCard?.querySelector(".mzt-support-thanks-btn");
      thanksBtn?.click();
      await flushMicrotasks();
      check(
        "v2.1.1 赞助浮卡：三等分切换（微信/支付宝/Ko-fi）、纯本地二维码、移除旧折叠框与信任制致谢落盘",
        Boolean(
          supportCard &&
            segBtns.length === 3 &&
            initialQrSrc.startsWith("data:image/png;base64,") &&
            switchedQrSrc.startsWith("data:image/png;base64,") &&
            initialQrSrc !== switchedQrSrc &&
            kofiPanel &&
            kofiPanel.hidden === false &&
            !hasOldDetails &&
            H.storageMap.get("supporter") === true
        ),
        JSON.stringify({ hasCard: Boolean(supportCard), segs: segBtns.length, hasKofi: Boolean(kofiPanel && !kofiPanel.hidden), hasOldDetails, supporter: H.storageMap.get("supporter") })
      );
      supportCard?.querySelector(".mzt-dialog-close")?.click();

      // v2.2.0 侧栏翻译历史一键导出为 Markdown 笔记（重名自动递增，不覆盖已有笔记）
      await H.runCommand("open-panel");
      await flushMicrotasks();
      const exportHistBtn = [...(H.activePanelRoot?.querySelectorAll(".mzt-history-head button") || [])].find((b) =>
        (b.textContent || "").includes("导出")
      );
      const vaultCountBeforeExport = H.vaultFiles.size;
      exportHistBtn?.click();
      await waitFor(() => H.vaultFiles.size > vaultCountBeforeExport);
      const exportedKey = [...H.vaultFiles.keys()].find((k) => k.startsWith("墨译记录-") && k.endsWith(".md"));
      const exportedBody = exportedKey ? H.vaultFiles.get(exportedKey) : "";
      check(
        "v2.2.0 侧栏历史一键导出 Markdown 笔记成功且格式完整",
        Boolean(exportedKey && exportedBody.includes("# 墨译记录") && exportedBody.length > 20),
        exportedKey || "missing"
      );
    } finally {
      delete window.__sdkOpenSettings;
    }
  }

  // =========================================================================
  // 领域 6.13：完整 deactivate() + dispose() 零残留 / 零泄漏 / 音频与计时器全停
  // =========================================================================
  audioState.reset();
  H.setDoc("hello");
  H.setSel(0, 5);
  await H.runCommand("translate-selection");
  await waitFor(() => popupEl.querySelector(".mzt-dict .mzt-audio-btn"));
  popupEl.querySelector(".mzt-dict .mzt-audio-btn").click();
  await waitFor(() => audioState.instances.some((a) => a.played));
  const activeAudioBeforeDispose = audioState.instances[audioState.instances.length - 1];
  H.triggerCmSelection(0, 5);

  H.dispose();
  await plugin.deactivate();
  await plugin.deactivate();

  const lingeringOverlays = window.document.body.querySelectorAll(".mzt-popup-layer, .mzt-popup, .mzt-dialog-layer, .mzt-dialog-card");
  check("停用清理：document.body 零残留浮层节点 (.mzt-popup-layer/.mzt-dialog-layer)", lingeringOverlays.length === 0, String(lingeringOverlays.length));
  check("停用清理：命令/面板/视图/菜单/文件树菜单/状态栏/CM6扩展/Schema/跨插件服务全清空", H.commands.size === 0 && H.panels.size === 0 && H.views.size === 0 && H.menus.length === 0 && H.fileTreeMenus.length === 0 && !H.statusEl && H.cmExtensions.length === 0 && H.schema === null && !H.providedServices.has("translate"), JSON.stringify({ cmds: H.commands.size, panels: H.panels.size, views: H.views.size, menus: H.menus.length, ft: H.fileTreeMenus.length, status: Boolean(H.statusEl), cm: H.cmExtensions.length, schema: Boolean(H.schema), bus: H.providedServices.has("translate") }));
  check("停用清理：活动音频被暂停且全部 Blob URL 已释放", activeAudioBeforeDispose?.paused === true && audioState.revokedBlobs.length >= audioState.createdBlobs.length && audioState.ttsCancelCount >= 1, JSON.stringify({ paused: activeAudioBeforeDispose?.paused, created: audioState.createdBlobs.length, revoked: audioState.revokedBlobs.length, ttsCancel: audioState.ttsCancelCount }));
  check("停用清理：宿主托管计时器全部清空", H.activeTimers.size === 0, String(H.activeTimers.size));

  const leakedDoc = docListenerTracker.count() - baselineDocListeners;
  const leakedWin = winListenerTracker.count() - baselineWinListeners;
  check("停用清理：document 与 window 事件监听零泄漏", leakedDoc === 0 && leakedWin === 0, `docLeaks=${leakedDoc} (${docListenerTracker.list().join(",")}), winLeaks=${leakedWin} (${winListenerTracker.list().join(",")})`);

  // 6.14 跨会话重启持久化恢复（keepPopupSize + panel_ratio）及二次停用零泄漏
  {
    const HRestart = createMorzHost({
      initialKv: { keepPopupSize: true },
      initialStorage: { popup_size: { width: 450, height: 290 }, panel_ratio: 0.35 },
      initialDoc: "Cross restart restore check.",
    });
    await plugin.activate(HRestart.ctx);
    await flushMicrotasks();
    HRestart.setSel(0, 28);
    await HRestart.runCommand("translate-selection");
    const popupAfterRestart = window.document.querySelector(".mzt-popup");
    await waitFor(() => popupAfterRestart && !popupAfterRestart.classList.contains("is-hidden"));
    check("跨重启恢复：keepPopupSize=true 从 ctx.storage 自动恢复持久化弹窗尺寸 (450x290)", popupAfterRestart?.style.width === "450px" && popupAfterRestart?.style.height === "290px", `${popupAfterRestart?.style.width} x ${popupAfterRestart?.style.height}`);

    await HRestart.runCommand("open-panel");
    const restartedRawPane = HRestart.activePanelRoot?.querySelector(".mzt-pane");
    check("跨重启恢复：右侧栏面板从 ctx.storage 恢复持久化分隔条比例 (0.35)", Boolean(restartedRawPane && restartedRawPane.style.flex.startsWith("0.35")), restartedRawPane?.style.flex);

    HRestart.dispose();
    await plugin.deactivate();
    check("二次启停后 document.body 浮层零残留且监听零泄漏", window.document.body.querySelectorAll(".mzt-popup-layer, .mzt-dialog-layer").length === 0 && docListenerTracker.count() === baselineDocListeners && winListenerTracker.count() === baselineWinListeners);
  }

  // 6.15 v2.2.1 视口边界防溢出 + 分档长宽比自适应 + 图片点击防误弹 + LaTeX/Markdown 富渲染
  {
    const docText = [
      "Hello world",
      "![|center|240](assets/pasted-2.webp)",
      "$$E = mc^2$$",
      "Using $NDVI_{max}$ and $$\\frac{\\alpha}{\\beta} + \\sqrt{x} + \\binom{n}{k} + \\boxed{f'(x)}$$ with [Morz Docs](https://morz.app) and [[Alpine Valley]] plus ![fig](assets/fig1.png).",
      "In deeply incised alpine gorges, valley-bottom moisture stress drives inverted vegetation zonation across subtropical and temperate mountain ranges, where sparse xerophytic shrublands transition upslope into closed montane forests and alpine meadows. Quantitative delineations relying on proximity to stream channels or fixed hydrothermal thresholds often fail to generalize across basins with contrasting base elevations, precipitation regimes, and radiation exposure.",
    ].join("\n");
    const HV = createMorzHost({
      initialDoc: docText,
      initialKv: { translateService: "bing", autoTranslate: true, enablePopup: true, protectMarkdown: true },
    });
    const prevInnerW = window.innerWidth;
    const prevInnerH = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 760, configurable: true });
    try {
      await plugin.activate(HV.ctx);
      await flushMicrotasks();
      const popup = window.document.querySelector(".mzt-popup");

      // A) 点击图片 (.md-image / .morz-image-selected) 或自动划选图片/纯公式绝不弹出窗口
      const imgStart = docText.indexOf("![|center|240]");
      const imgEnd = imgStart + "![|center|240](assets/pasted-2.webp)".length;
      HV.cmView.dom.classList.add("morz-image-selected");
      HV.triggerCmSelection(imgStart, imgEnd);
      await sleep(280);
      check("v2.2.1 点击 Morz 图片（.morz-image-selected）不误弹翻译窗", Boolean(popup?.classList.contains("is-hidden")));
      HV.cmView.dom.classList.remove("morz-image-selected");

      // 即使无 .morz-image-selected 标记，纯图片与纯公式选区也不触发自动弹窗
      HV.triggerCmSelection(imgStart, imgEnd);
      await sleep(280);
      check("v2.2.1 自动划选纯 Markdown 图片语法静默拦截不弹窗", Boolean(popup?.classList.contains("is-hidden")));

      const mathStart = docText.indexOf("$$E = mc^2$$");
      HV.triggerCmSelection(mathStart, mathStart + "$$E = mc^2$$".length);
      await sleep(280);
      check("v2.2.1 自动划选纯数学公式静默拦截不弹窗", Boolean(popup?.classList.contains("is-hidden")));

      // B) 短句紧凑宽度 vs 长段落展宽宽度
      HV.setSel(0, 11); // "Hello world"
      await HV.runCommand("translate-selection");
      await waitFor(() => popup && !popup.classList.contains("is-hidden") && !popup.querySelector(".mzt-spinner"));
      const shortW = parseFloat(popup.style.width || "0");

      const longStart = docText.indexOf("In deeply incised");
      HV.setSel(longStart, docText.length);
      await HV.runCommand("translate-selection");
      await waitFor(() => {
        const txt = popup.querySelector(".mzt-result")?.textContent || "";
        return txt.length > 100;
      });
      const longW = parseFloat(popup.style.width || "0");
      check(
        "v2.2.1 弹窗尺寸分档自适应：短句精致紧凑，长段自动展宽不拉成细长条",
        shortW > 0 && shortW <= 360 && longW >= 460 && longW > shortW + 100,
        `shortW=${shortW}px, longW=${longW}px`
      );

      // C) 屏幕底部与右侧边缘严格防溢出（模拟贴近底边与右边的选区）
      const origCoords = HV.cmView.coordsAtPos.bind(HV.cmView);
      HV.cmView.coordsAtPos = () => ({ left: 1080, right: 1170, top: 710, bottom: 736 });
      const origRect = popup.getBoundingClientRect.bind(popup);
      popup.getBoundingClientRect = () => {
        const w = parseFloat(popup.style.width) || 500;
        const maxH = parseFloat(popup.style.maxHeight) || 320;
        const h = Math.min(280, maxH);
        const l = parseFloat(popup.style.left) || 0;
        const t = parseFloat(popup.style.top) || 0;
        return { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h };
      };
      await HV.runCommand("translate-selection");
      await sleep(40);
      const clampLeft = parseFloat(popup.style.left || "0");
      const clampTop = parseFloat(popup.style.top || "0");
      const clampW = parseFloat(popup.style.width || "0");
      const clampH = Math.min(280, parseFloat(popup.style.maxHeight || "320"));
      check(
        "v2.2.1 底部与右侧贴边选区弹窗自动上翻与左移，四边严格留在视口内",
        clampLeft >= 10 && clampLeft + clampW <= 1190 && clampTop >= 10 && clampTop + clampH <= 750 && clampTop < 710,
        `left=${clampLeft}, top=${clampTop}, w=${clampW}, h=${clampH}`
      );
      HV.cmView.coordsAtPos = origCoords;
      popup.getBoundingClientRect = origRect;

      // D) 含 LaTeX 公式、链接、双链与嵌入图片的混合译文富渲染（非乱码源码）
      const richStart = docText.indexOf("Using $NDVI_{max}$");
      const richEnd = docText.indexOf("\nIn deeply incised");
      HV.setSel(richStart, richEnd);
      await HV.runCommand("translate-selection");
      await waitFor(() => Boolean(popup.querySelector(".mzt-math-frac")));
      const hasInlineMath = Boolean(popup.querySelector(".mzt-math-inline sub.mzt-math-sub"));
      const hasBlockFrac = Boolean(popup.querySelector(".mzt-math-block .mzt-math-frac"));
      const hasSqrt = Boolean(popup.querySelector(".mzt-math-sqrt"));
      const hasBinom = Boolean(popup.querySelector(".mzt-math-binom"));
      const hasBoxed = Boolean(popup.querySelector(".mzt-math-boxed"));
      const hasLink = Boolean(popup.querySelector("a.mzt-md-link"));
      const hasWiki = Boolean(popup.querySelector(".mzt-wikilink"));
      const hasImgPill = Boolean(popup.querySelector(".mzt-md-image-pill"));
      const resultPlain = popup.querySelector(".mzt-result")?.textContent || "";
      check(
        "v2.2.1 译文富渲染：LaTeX 分式/根号/二项式/方框/上下标、链接、双链与图片占位均美观呈现",
        hasInlineMath && hasBlockFrac && hasSqrt && hasBinom && hasBoxed && hasLink && hasWiki && hasImgPill && !resultPlain.includes("\\frac") && !resultPlain.includes("binom") && !resultPlain.includes("https://morz.app"),
        JSON.stringify({ hasInlineMath, hasBlockFrac, hasSqrt, hasBinom, hasBoxed, hasLink, hasWiki, hasImgPill })
      );
    } finally {
      Object.defineProperty(window, "innerWidth", { value: prevInnerW, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: prevInnerH, configurable: true });
      HV.dispose();
      await plugin.deactivate();
    }
  }

  // =========================================================================
  // 可选 --live 真网冒烟探活（Bing 翻译 + 有道词典）
  // =========================================================================
  if (LIVE_MODE) {
    group("7. --live 真网冒烟探活 (Bing + 有道词典)");
    mockNet.allowLive = true;
    const HLive = createMorzHost();
    try {
      await plugin.activate(HLive.ctx);
      const bus = HLive.providedServices.get("translate");
      const bingLive = await bus.translate("Hello, world.", { service: "bing", to: "zh-Hans", allowDict: false, noCache: true });
      check("[LIVE] Bing 翻译返回中文译文", bingLive?.status === "done" && /你好|世界/.test(bingLive.text), bingLive?.text);
      const dictLive = await bus.translate("hello", { dictService: "youdaodict", to: "zh-Hans", dictOnly: true, noCache: true });
      check("[LIVE] 有道词典返回音标与中文释义", dictLive?.status === "done" && Boolean(dictLive.dict?.meanings?.length), dictLive?.text?.slice(0, 120));
    } finally {
      HLive.dispose();
      await plugin.deactivate();
      mockNet.allowLive = false;
    }
  }

  // =========================================================================
  // 汇总输出
  // =========================================================================
  const elapsedMs = Date.now() - START_TIME;
  const passCount = allResults.filter((r) => r.ok).length;
  const totalCount = allResults.length;

  const byGroup = {};
  for (const r of allResults) {
    if (!byGroup[r.group]) byGroup[r.group] = { pass: 0, total: 0 };
    byGroup[r.group].total++;
    if (r.ok) byGroup[r.group].pass++;
  }

  console.log(
    JSON.stringify(
      {
        mode: LIVE_MODE ? "offline+live" : "offline-deterministic",
        elapsedMs,
        pass: passCount,
        total: totalCount,
        groups: byGroup,
        failures,
      },
      null,
      2
    )
  );

  process.exit(failures.length ? 1 : 0);
}

runAllTests().catch((err) => {
  console.error("[host-sim] FATAL ERROR:", err);
  process.exit(2);
});

