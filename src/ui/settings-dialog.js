// 墨译统一分标签设置中心（z-index: 10100+，浮于 Morz 原生模态框 9998 之上）：
// - 4 大分标签页：服务与密钥 / 划词与触发 / 界面与快捷键 / 缓存与高级；
// - 100% 整合全部 48 引擎参数、防打扰触发、长效缓存治理、外观快捷键与帮助入口，彻底消除双设置窗口冲突；
// - 每个需要密钥或自建的服务正上方均提供「申请 / 打开官网控制台 ↗」直达入口；
// - 完整的「应用（不关窗）」「保存（保存并关闭）」「取消 / × 未保存修改确认」生命周期。
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止 innerHTML、禁止动态代码执行。

import { LANGS, getLangName } from "../core/languages.js";
import {
  DEFAULT_SETTINGS,
  LINE_HEIGHT_OPTIONS,
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
  MAX_CACHE_SIZE,
  CACHE_TTL_OPTIONS,
  LLM_PROMPT_PRESETS,
  TENCENT_REGIONS,
  BAIDU_FIELD_DOMAINS,
  YOUDAO_DOMAINS,
  DEEPL_FORMALITIES,
  THINKING_LEVELS,
  SECRET_KEY_PREFIX,
  SECRET_SERVICE_IDS,
  normalizeSettings,
} from "../core/settings.js";
import {
  CUSTOM_GPT_PROVIDER_LINKS,
  getServiceConsoleInfo,
  openExternalUrl,
} from "../core/service-links.js";
import { el, svgIcon } from "./dom.js";
import { notifyPlugin } from "./overlay.js";

const SECRET_SET = new Set(SECRET_SERVICE_IDS);
const LLM_PREFIXES = new Set([
  "chatgpt",
  "azuregpt",
  "claude",
  "gemini",
  "customgpt1",
  "customgpt2",
  "customgpt3",
]);

function cloneValues(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

function valuesEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }
  return String(a ?? "") === String(b ?? "");
}

function computeDiff(initial, draft) {
  const diff = {};
  const keys = new Set([...Object.keys(initial), ...Object.keys(draft)]);
  for (const k of keys) {
    if (!valuesEqual(initial[k], draft[k])) {
      diff[k] = Array.isArray(draft[k]) ? [...draft[k]] : draft[k];
    }
  }
  return diff;
}

export function openInkTransSettingsDialog({
  ctx,
  rt,
  i18n,
  services,
  createFloatingCard,
  openConfirmDialog,
  openKeyManager,
  openCustomGptRenamer,
  openCacheTransferDialog,
  openHelpDialog,
  openSupportDialog,
  initialTab = "services",
}) {
  const isZh = () => {
    try {
      if (typeof i18n?.isZh === "function") return Boolean(i18n.isZh());
      if (typeof i18n?.lang === "function") return String(i18n.lang()).toLowerCase().startsWith("zh");
    } catch {
      // ignore
    }
    return true;
  };
  const T = (zh, en) => (isZh() ? zh : en);

  const initialSnapshotRef = {
    value: cloneValues(normalizeSettings(rt?.settings || DEFAULT_SETTINGS, ctx)),
  };
  const draft = cloneValues(initialSnapshotRef.value);

  const getDiff = () => computeDiff(initialSnapshotRef.value, draft);
  const isDirty = () => Object.keys(getDiff()).length > 0;

  let dirtyBadgeEl = null;
  let applyBtnEl = null;
  let saveBtnEl = null;
  let confirmOpen = false;
  let saving = false;

  const syncDirtyUi = () => {
    const dirty = isDirty();
    if (dirtyBadgeEl) {
      dirtyBadgeEl.hidden = !dirty;
    }
    if (applyBtnEl) {
      applyBtnEl.disabled = !dirty || saving;
    }
    if (saveBtnEl) {
      saveBtnEl.disabled = saving;
    }
  };

  const setDraft = (key, val) => {
    draft[key] = val;
    syncDirtyUi();
  };

  const persistDraft = async ({ closeAfter = false } = {}) => {
    if (saving) return false;
    const diff = getDiff();
    if (Object.keys(diff).length === 0) {
      if (closeAfter) dlg?.close(true);
      return true;
    }
    saving = true;
    syncDirtyUi();
    try {
      await rt.saveSettings(diff);
      // 从运行时最新权威配置同步快照，保留外部子弹窗（如密钥管理/重命名）的同步改动并清零脏状态
      const latest = cloneValues(normalizeSettings(rt.settings, ctx));
      initialSnapshotRef.value = latest;
      Object.assign(draft, cloneValues(latest));
      notifyPlugin(
        ctx,
        closeAfter
          ? T("设置已保存", "Settings saved")
          : T("已应用设置（窗口保持打开）", "Settings applied"),
        { kind: "success", timeout: 2600 }
      );
      if (closeAfter) {
        dlg?.close(true);
      }
      return true;
    } catch (err) {
      notifyPlugin(
        ctx,
        `${T("保存设置失败：", "Failed to save settings: ")}${err?.message || String(err)}`,
        { kind: "error", timeout: 4500 }
      );
      return false;
    } finally {
      saving = false;
      syncDirtyUi();
    }
  };

  const dlg = createFloatingCard({
    kind: "settings-center",
    title: T("墨译 · 设置中心", "InkTrans Settings"),
    iconName: "settings",
    width: 680,
    cardClass: "mzt-settings-card",
    onBeforeClose: () => {
      if (!isDirty()) return true;
      if (confirmOpen) return false;
      confirmOpen = true;
      openConfirmDialog({
        title: T("存在未保存的设置更改", "Unsaved Setting Changes"),
        message: T(
          "你修改了部分插件配置，直接关闭将会丢失这些更改。是否立即保存？",
          "You have unsaved changes. Would you like to save them before closing?"
        ),
        saveText: T("保存并关闭", "Save & Close"),
        discardText: T("放弃更改", "Discard"),
        cancelText: T("继续编辑", "Keep Editing"),
        onSave: async () => {
          confirmOpen = false;
          await persistDraft({ closeAfter: true });
        },
        onDiscard: () => {
          confirmOpen = false;
          dlg?.close(true);
        },
        onCancel: () => {
          confirmOpen = false;
        },
      });
      return false;
    },
  });

  if (!dlg) return null;

  // ── 通用表单控件构建器 ──
  const makeRow = ({ label, help, control, stacked = false, badgeNode = null }) => {
    const labelBlock = el(
      "div",
      { class: "mzt-set-meta" },
      el(
        "div",
        { class: "mzt-set-label-line" },
        el("span", { class: "mzt-set-label", text: label }),
        badgeNode
      ),
      help ? el("div", { class: "mzt-set-help", text: help }) : null
    );
    return el(
      "div",
      { class: ["mzt-set-row", stacked && "is-stacked"] },
      labelBlock,
      el("div", { class: "mzt-set-control" }, control)
    );
  };

  const makeToggle = (key, label, help, onChangeExtra) => {
    const input = el("input", {
      type: "checkbox",
      class: "mzt-switch-input",
      checked: Boolean(draft[key]),
      on: {
        change: () => {
          setDraft(key, Boolean(input.checked));
          onChangeExtra?.(Boolean(input.checked));
        },
      },
    });
    const switchUi = el(
      "label",
      { class: "mzt-switch" },
      input,
      el("span", { class: "mzt-switch-track", aria: { hidden: "true" } })
    );
    return makeRow({ label, help, control: switchUi });
  };

  const makeSelect = (key, label, options, help, onChangeExtra) => {
    const select = el("select", { class: "mzt-select mzt-set-input" });
    for (const [val, text] of options) {
      select.appendChild(el("option", { value: String(val), text: String(text) }));
    }
    select.value = String(draft[key] ?? "");
    select.addEventListener("change", () => {
      setDraft(key, select.value);
      onChangeExtra?.(select.value);
    });
    return makeRow({ label, help, control: select });
  };

  const makeTextInput = (key, label, { placeholder = "", help = "", type = "text", min, max, isNumber = false } = {}) => {
    const input = el("input", {
      type: isNumber ? "number" : type,
      class: "mzt-input mzt-set-input",
      value: String(draft[key] ?? ""),
      placeholder,
      min,
      max,
    });
    input.addEventListener("input", () => {
      if (isNumber) {
        const n = Number(input.value);
        setDraft(key, Number.isFinite(n) ? n : DEFAULT_SETTINGS[key]);
      } else {
        setDraft(key, input.value);
      }
    });
    return makeRow({ label, help, control: input });
  };

  const makeTextarea = (key, label, { placeholder = "", help = "", rows = 3 } = {}) => {
    const ta = el("textarea", {
      class: "mzt-textarea mzt-set-input",
      rows,
      placeholder,
    });
    ta.value = String(draft[key] ?? "");
    ta.addEventListener("input", () => setDraft(key, ta.value));
    return makeRow({ label, help, control: ta, stacked: true });
  };

  const makeSecretInput = (serviceId, label, placeholder, help) => {
    const key = `${SECRET_KEY_PREFIX}${serviceId}`;
    const input = el("input", {
      type: "password",
      class: "mzt-input mzt-grow",
      value: String(draft[key] ?? ""),
      placeholder: placeholder || "API Key",
      autocomplete: "off",
      spellcheck: "false",
    });
    input.addEventListener("input", () => setDraft(key, input.value.trim()));

    let revealed = false;
    const eyeBtn = el(
      "button",
      {
        type: "button",
        class: "mzt-icon-btn",
        title: T("显示 / 隐藏密钥", "Show / hide secret"),
        on: {
          click: () => {
            revealed = !revealed;
            input.type = revealed ? "text" : "password";
            eyeBtn.replaceChildren(svgIcon(revealed ? "eyeOff" : "eye", 13));
          },
        },
      },
      svgIcon("eye", 13)
    );

    const wrap = el("div", { class: "mzt-row", style: { width: "100%", gap: "4px" } }, input, eyeBtn);
    return makeRow({ label, help, control: wrap, stacked: true });
  };

  const makeCsvListInput = (key, label, placeholder, help) => {
    const curArr = Array.isArray(draft[key]) ? draft[key] : [];
    const input = el("input", {
      type: "text",
      class: "mzt-input mzt-set-input",
      value: curArr.join(", "),
      placeholder,
    });
    input.addEventListener("input", () => {
      const parsed = input.value
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      setDraft(key, [...new Set(parsed)]);
    });
    return makeRow({ label, help, control: input });
  };

  // ── 选项构造 ──
  const sentenceOpts = (services?.SENTENCE_SERVICES || []).map((svc) => [
    svc.id,
    typeof services?.getServiceDisplayName === "function"
      ? services.getServiceDisplayName(svc, draft, i18n)
      : isZh()
        ? svc.nameZh || svc.id
        : svc.nameEn || svc.id,
  ]);
  const dictOpts = (services?.DICT_SERVICES || []).map((svc) => [
    svc.id,
    typeof services?.getServiceDisplayName === "function"
      ? services.getServiceDisplayName(svc, draft, i18n)
      : isZh()
        ? svc.nameZh || svc.id
        : svc.nameEn || svc.id,
  ]);
  const srcLangOpts = LANGS.map((l) => [l.code, getLangName(l.code, isZh() ? "zh" : "en")]);
  const dstLangOpts = LANGS.filter((l) => l.code !== "auto").map((l) => [
    l.code,
    getLangName(l.code, isZh() ? "zh" : "en"),
  ]);

  // ════════════════════════ Tab 1: 服务与密钥 ════════════════════════
  const buildServicesTab = () => {
    const panel = el("div", { class: "mzt-set-panel" });
    const dynamicEngineBox = el("div", { class: "mzt-set-engine-card" });

    const renderEngineDetails = () => {
      const svcId = draft.translateService || "bing";
      const svcDef = services?.getService?.(svcId) || null;
      const consoleInfo = getServiceConsoleInfo(svcId, draft);
      dynamicEngineBox.replaceChildren();

      // 顶部：状态徽章 + 直达官网控制台/申请页按钮 + 一键测试按钮
      const headerRow = el("div", { class: "mzt-set-engine-head" });
      const titleGroup = el("div", { class: "mzt-row", style: { gap: "6px", flexWrap: "wrap" } });
      const titleText =
        (typeof services?.getServiceDisplayName === "function"
          ? services.getServiceDisplayName(svcDef || svcId, draft, i18n)
          : svcId) || svcId;

      titleGroup.appendChild(el("strong", { class: "mzt-set-engine-title", text: titleText }));
      if (svcDef?.group === 0 && !svcDef?.needsSecret) {
        titleGroup.appendChild(
          el("span", {
            class: "mzt-badge mzt-badge-free",
            text: T("免密钥 · 开箱即用", "No Key Needed"),
          })
        );
      } else if (svcDef?.group === 1 || svcDef?.requireExternalConfig) {
        titleGroup.appendChild(
          el("span", {
            class: "mzt-badge mzt-badge-cache",
            text: T("自建 / 本地服务", "Self-hosted / Local"),
          })
        );
      } else {
        const hasKey = Boolean(String(draft[`${SECRET_KEY_PREFIX}${svcId}`] || "").trim());
        titleGroup.appendChild(
          el("span", {
            class: hasKey ? "mzt-badge mzt-badge-free" : "mzt-badge mzt-badge-fallback",
            text: hasKey ? T("已填密钥", "Key Set") : T("需配置密钥", "Key Required"),
          })
        );
      }

      const actionsGroup = el("div", { class: "mzt-row", style: { gap: "6px", flexWrap: "wrap" } });
      if (consoleInfo?.url) {
        actionsGroup.appendChild(
          el(
            "button",
            {
              type: "button",
              class: "mzt-btn mzt-ghost mzt-btn-link",
              title: consoleInfo.url,
              on: {
                click: () => {
                  openExternalUrl(consoleInfo.url, { ctx });
                  notifyPlugin(
                    ctx,
                    T(`已打开：${consoleInfo.labelZh}`, `Opened: ${consoleInfo.labelEn}`),
                    { kind: "info", timeout: 2400 }
                  );
                },
              },
            },
            svgIcon("external", 12),
            el("span", { text: T(consoleInfo.labelZh, consoleInfo.labelEn) })
          )
        );
        if (consoleInfo.secondaryUrl) {
          actionsGroup.appendChild(
            el(
              "button",
              {
                type: "button",
                class: "mzt-btn mzt-ghost mzt-btn-link",
                title: consoleInfo.secondaryUrl,
                on: {
                  click: () => openExternalUrl(consoleInfo.secondaryUrl, { ctx }),
                },
              },
              svgIcon("key", 12),
              el("span", { text: T(consoleInfo.secondaryLabelZh, consoleInfo.secondaryLabelEn) })
            )
          );
        }
      }

      const testBtn = el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: {
            click: async () => {
              testBtn.disabled = true;
              try {
                const res = await rt.testService(svcId, draft);
                if (res?.ok) {
                  notifyPlugin(
                    ctx,
                    T(
                      `测试成功 (${res.elapsedMs}ms)：${res.sample || "OK"}`,
                      `Test passed (${res.elapsedMs}ms): ${res.sample || "OK"}`
                    ),
                    { kind: "success", timeout: 3600 }
                  );
                } else {
                  notifyPlugin(
                    ctx,
                    T(
                      `测试失败 (${res?.elapsedMs ?? 0}ms)：${res?.error || "未知错误"}`,
                      `Test failed (${res?.elapsedMs ?? 0}ms): ${res?.error || "Unknown error"}`
                    ),
                    { kind: "error", timeout: 5200 }
                  );
                }
              } catch (err) {
                notifyPlugin(ctx, String(err?.message || err), { kind: "error", timeout: 5200 });
              } finally {
                testBtn.disabled = false;
              }
            },
          },
        },
        svgIcon("sparkle", 12),
        el("span", { text: T("测试连通性", "Test Connection") })
      );
      actionsGroup.appendChild(testBtn);

      headerRow.append(titleGroup, actionsGroup);
      dynamicEngineBox.appendChild(headerRow);

      if (consoleInfo && (consoleInfo.keyHintZh || consoleInfo.keyHintEn)) {
        dynamicEngineBox.appendChild(
          el("div", {
            class: "mzt-set-console-hint",
            text: T(consoleInfo.keyHintZh, consoleInfo.keyHintEn),
          })
        );
      }

      // 动态密钥字段
      if (SECRET_SET.has(svcId)) {
        const placeholderMap = {
          youdaozhiyun: "appKey#appSecret",
          youdaozhiyunllm: "appKey#appSecret",
          baidu: "appid#key",
          baidufield: "appid#key",
          tencent: "SecretId#SecretKey",
          aliyun: "AccessKeyId#AccessKeySecret",
          qwenmt: "sk-...",
          huoshan: "AccessKeyId#SecretAccessKey",
          xftrans: "AppID#ApiSecret#ApiKey",
          caiyun: "your-caiyun-token",
          niutranspro: "apikey 或 appId#apikey",
          deeplfree: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx:fx",
          deeplpro: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
          microsoft: "key#region",
          openl: "service1,service2#apikey",
          chatgpt: "sk-...",
          claude: "sk-ant-...",
          gemini: "AIza...",
          google: "https://your-proxy.example.com（可选）",
          googleapi: "https://your-proxy.example.com（可选）",
        };
        dynamicEngineBox.appendChild(
          makeSecretInput(
            svcId,
            svcId === "google" || svcId === "googleapi"
              ? T("自建反代地址（可选，留空用官方）", "Proxy URL (optional)")
              : T("API 密钥（安全存入系统钥匙串）", "API Key (stored in OS keyring)"),
            placeholderMap[svcId] || "API Key",
            ""
          )
        );
      }

      // 特定引擎专属参数
      if (svcId === "cnki") {
        dynamicEngineBox.appendChild(
          makeTextInput("cnkiRegex", T("CNKI 广告清理正则", "CNKI cleanup regex"), {
            placeholder: "(查看名企职位.+?https://dict\\.cnki\\.net[a-zA-Z./]+\\.html?)",
          })
        );
        dynamicEngineBox.appendChild(
          makeToggle("cnkiUseSplit", T("CNKI 长文本自动分块（≤800 字）", "Split long text for CNKI (<=800 chars)"))
        );
      } else if (svcId === "mymemory") {
        dynamicEngineBox.appendChild(
          makeTextInput("mymemoryEmail", T("MyMemory 邮箱（可选）", "MyMemory email (optional)"), {
            placeholder: "you@example.com",
            help: T("填写有效邮箱可将每日免费配额从 5,000 字升至 50,000 字。", "Raises free quota from 5k to 50k chars/day."),
          })
        );
      } else if (svcId === "google") {
        dynamicEngineBox.appendChild(makeTextInput("googleEndpoint", T("自定义镜像端点（可选）", "Custom endpoint"), { placeholder: "https://translate.google.com" }));
      } else if (svcId === "googleapi") {
        dynamicEngineBox.appendChild(makeTextInput("googleapiEndpoint", T("自定义镜像端点（可选）", "Custom endpoint"), { placeholder: "https://translate.googleapis.com" }));
      } else if (svcId === "deeplx") {
        dynamicEngineBox.appendChild(makeTextInput("deeplxEndpoint", T("DeepLX 接口地址", "DeepLX endpoint"), { placeholder: "https://www2.deepl.com/jsonrpc" }));
      } else if (svcId === "deeplcustom") {
        dynamicEngineBox.appendChild(makeTextInput("deeplcustomEndpoint", T("自建 DeepLX 地址", "DeepLX API URL"), { placeholder: "http://127.0.0.1:1188/translate" }));
      } else if (svcId === "libretranslate") {
        dynamicEngineBox.appendChild(makeTextInput("libretranslateEndpoint", T("LibreTranslate 地址", "Endpoint"), { placeholder: "http://localhost:5000" }));
      } else if (svcId === "mtranserver") {
        dynamicEngineBox.appendChild(makeTextInput("mtranserverEndpoint", T("MTranServer 地址", "Endpoint"), { placeholder: "http://localhost:8989/translate" }));
        dynamicEngineBox.appendChild(makeToggle("mtranserverV3", T("启用 v3 兼容接口", "Use v3 API")));
      } else if (svcId === "nllb") {
        dynamicEngineBox.appendChild(
          makeSelect("nllbMode", T("NLLB 后端模式", "NLLB mode"), [
            ["nllb-api", "nllb-api (GET)"],
            ["nllb-serve", "nllb-serve (POST)"],
          ])
        );
        dynamicEngineBox.appendChild(makeTextInput("nllbApiEndpoint", "nllb-api URL", { placeholder: "http://localhost:7860" }));
        dynamicEngineBox.appendChild(makeTextInput("nllbServeEndpoint", "nllb-serve URL", { placeholder: "http://localhost:6060" }));
      } else if (svcId === "pot") {
        dynamicEngineBox.appendChild(makeTextInput("potPort", T("Pot 本地监听端口", "Pot local port"), { isNumber: true, min: 1, max: 65535 }));
      } else if (svcId === "youdaozhiyun") {
        dynamicEngineBox.appendChild(
          makeSelect(
            "youdaozhiyunDomain",
            T("有道智云翻译领域", "Youdao Zhiyun domain"),
            YOUDAO_DOMAINS.map(([v, zh, en]) => [v, T(zh, en)])
          )
        );
      } else if (svcId === "youdaozhiyunllm") {
        dynamicEngineBox.appendChild(
          makeSelect("youdaozhiyunllmModel", T("子曰模型版本", "Youdao LLM model"), [
            ["0", T("子曰 Pro-14B (0)", "Pro-14B (0)")],
            ["3", T("子曰 Lite-1.5B (3)", "Lite-1.5B (3)")],
          ])
        );
        dynamicEngineBox.appendChild(
          makeTextInput("youdaozhiyunllmEndpoint", T("子曰接口端点", "Youdao LLM endpoint"), {
            placeholder: "https://openapi.youdao.com/proxy/http/llm-trans",
          })
        );
        dynamicEngineBox.appendChild(
          makeTextarea("youdaozhiyunllmPrompt", T("子曰自定义指令（≤1200 字，可选）", "Youdao LLM prompt (optional)"), {
            rows: 2,
          })
        );
      } else if (svcId === "baidufield") {
        dynamicEngineBox.appendChild(
          makeSelect(
            "baidufieldDomain",
            T("百度垂直领域", "Baidu vertical domain"),
            BAIDU_FIELD_DOMAINS.map(([v, zh, en]) => [v, T(zh, en)])
          )
        );
      } else if (svcId === "tencent") {
        dynamicEngineBox.appendChild(makeSelect("tencentRegion", T("腾讯云地域 (Region)", "Tencent region"), TENCENT_REGIONS));
        dynamicEngineBox.appendChild(makeTextInput("tencentProjectId", T("项目 ID (ProjectId)", "Project ID"), { placeholder: "0" }));
        const advTencent = el(
          "details",
          { class: "mzt-set-details" },
          el("summary", { text: T("术语库与例句库（可选）", "Terminology & sentence repos (optional)") }),
          makeTextInput("tencentTermRepoIDList", T("术语库 ID 列表", "Terminology repo IDs"), { placeholder: "repo-1,repo-2" }),
          makeTextInput("tencentSentRepoIDList", T("例句库 ID 列表", "Sentence repo IDs"), { placeholder: "sent-1,sent-2" })
        );
        dynamicEngineBox.appendChild(advTencent);
      } else if (svcId === "aliyun") {
        dynamicEngineBox.appendChild(
          makeSelect("aliyunAction", T("阿里云接口动作 (Action)", "Aliyun action"), [
            ["TranslateGeneral", T("通用版 (TranslateGeneral)", "General (TranslateGeneral)")],
            ["Translate", T("专业版 (Translate)", "Pro (Translate)")],
            ["TranslateECommerce", T("电商版 (TranslateECommerce)", "E-Commerce (TranslateECommerce)")],
          ])
        );
        dynamicEngineBox.appendChild(
          makeTextInput("aliyunScene", T("阿里云场景 (Scene)", "Aliyun scene"), {
            placeholder: "general",
            help: T("通用版填 general；专业版可填 title / medical / finance / social 等。", "Use general for standard tier; title/medical/finance etc. for Pro."),
          })
        );
      } else if (svcId === "qwenmt") {
        dynamicEngineBox.appendChild(makeTextInput("qwenmtModel", T("模型名称", "Model"), { placeholder: "qwen-mt-plus" }));
        dynamicEngineBox.appendChild(makeTextInput("qwenmtEndpoint", T("接口端点", "Endpoint"), { placeholder: "https://dashscope.aliyuncs.com/compatible-mode" }));
        dynamicEngineBox.appendChild(
          makeTextInput("qwenmtDomains", T("领域提示词（可选）", "Domain prompt (optional)"), {
            placeholder: T("例如：计算机科学与机器学习学术论文", "e.g. Computer science & machine learning papers"),
          })
        );
      } else if (svcId === "niutranspro") {
        dynamicEngineBox.appendChild(
          makeTextInput("niutransEndpoint", T("小牛接口端点", "NiuTrans endpoint"), {
            placeholder: "https://api.niutrans.com/NiuTransServer/translation",
          })
        );
        dynamicEngineBox.appendChild(makeTextInput("niutransDictNo", T("术语词典库 ID (dictNo，可选)", "Terminology dictNo (optional)")));
        dynamicEngineBox.appendChild(makeTextInput("niutransMemoryNo", T("翻译记忆库 ID (memoryNo，可选)", "Translation memoryNo (optional)")));
      } else if (svcId === "deeplfree" || svcId === "deeplpro") {
        dynamicEngineBox.appendChild(
          makeSelect(
            "deeplFormality",
            T("语气风格 (Formality)", "Formality"),
            DEEPL_FORMALITIES.map(([v, zh, en]) => [v, T(zh, en)])
          )
        );
        if (svcId === "deeplpro") {
          dynamicEngineBox.appendChild(makeTextInput("deeplProEndpoint", T("DeepL Pro 端点", "Endpoint"), { placeholder: "https://api.deepl.com/v2/translate" }));
        }
      } else if (svcId === "microsoft") {
        dynamicEngineBox.appendChild(makeTextInput("microsoftRegion", T("Azure 区域（可选）", "Azure region"), { placeholder: "eastasia" }));
      } else if (svcId === "xftrans") {
        dynamicEngineBox.appendChild(
          makeSelect("xftransEngine", T("讯飞翻译引擎", "iFlytek engine"), [
            ["xftrans", T("讯飞自研 (itrans)", "iFlytek Native (itrans)")],
            ["niutrans", T("讯飞小牛 (ntrans)", "iFlytek NiuTrans (ntrans)")],
          ])
        );
      } else if (LLM_PREFIXES.has(svcId)) {
        const isCustom = svcId.startsWith("customgpt");
        if (isCustom) {
          // 常用大模型平台一键预填 + 控制台直达胶囊
          const presetStrip = el("div", { class: "mzt-preset-strip" });
          presetStrip.appendChild(
            el("span", { class: "mzt-muted", style: { fontSize: "11px" }, text: T("快捷平台（点击预填端点并可直达控制台）：", "Quick presets:") })
          );
          for (const p of CUSTOM_GPT_PROVIDER_LINKS) {
            presetStrip.appendChild(
              el(
                "button",
                {
                  type: "button",
                  class: "mzt-dict-pill",
                  title: `${p.endpoint} · ${p.url}`,
                  text: isZh() ? p.nameZh.split(" ")[0] : p.nameEn.split(" ")[0],
                  on: {
                    click: () => {
                      setDraft(`${svcId}Name`, (isZh() ? p.nameZh : p.nameEn).slice(0, 20));
                      setDraft(`${svcId}Endpoint`, p.endpoint);
                      if (p.model) setDraft(`${svcId}Model`, p.model);
                      renderEngineDetails();
                      notifyPlugin(
                        ctx,
                        T(`已预填 ${p.nameZh} 参数，可点击上方按钮直达密钥页`, `Applied ${p.nameEn} preset`),
                        { kind: "info", timeout: 2400 }
                      );
                    },
                  },
                }
              )
            );
          }
          dynamicEngineBox.appendChild(presetStrip);
          dynamicEngineBox.appendChild(makeTextInput(`${svcId}Name`, T("自定义显示名称（≤20字）", "Display name"), { placeholder: "DeepSeek / Ollama" }));
          dynamicEngineBox.appendChild(
            makeSelect(`${svcId}ApiFormat`, T("API 协议格式", "API format"), [
              ["openai", "OpenAI / Ollama"],
              ["anthropic", "Anthropic Messages"],
            ])
          );
        }
        dynamicEngineBox.appendChild(makeTextInput(`${svcId}Endpoint`, T("接口端点 (Endpoint)", "Endpoint URL")));
        if (svcId !== "gemini") {
          dynamicEngineBox.appendChild(
            makeTextInput(
              `${svcId}Model`,
              svcId === "azuregpt" ? T("部署名称 (Deployment)", "Deployment name") : T("模型名称 (Model)", "Model")
            )
          );
        }
        if (svcId === "azuregpt") {
          dynamicEngineBox.appendChild(makeTextInput("azuregptApiVersion", T("API 版本 (api-version)", "API version"), { placeholder: "2024-06-01" }));
        }
        dynamicEngineBox.appendChild(
          makeSelect(
            `${svcId}PromptPreset`,
            T("提示词预设", "Prompt preset"),
            [
              ["academic", T("学术论文精译（默认）", "Academic (Default)")],
              ["general", T("通用流畅译文", "General fluent")],
              ["literal", T("忠实直译", "Faithful literal")],
              ["polish", T("学术润色增强", "Academic polish")],
              ["custom", T("使用下方自定义 Prompt", "Custom prompt")],
            ],
            "",
            () => renderEngineDetails()
          )
        );
        if (draft[`${svcId}PromptPreset`] === "custom" || draft[`${svcId}Prompt`]) {
          dynamicEngineBox.appendChild(
            makeTextarea(`${svcId}Prompt`, T("自定义提示词", "Custom prompt"), {
              rows: 3,
              placeholder: LLM_PROMPT_PRESETS.academic,
              help: T("支持 ${langFrom}、${langTo}、${sourceText} 占位符。", "Supports ${langFrom}, ${langTo}, and ${sourceText}."),
            })
          );
        }
        const advLlm = el(
          "details",
          { class: "mzt-set-details" },
          el("summary", { text: T("高级模型参数（温度 / 思考深度 / 自定义 JSON）", "Advanced model parameters (temperature / thinking / JSON)") }),
          makeTextInput(`${svcId}Temperature`, T("采样温度 (Temperature)", "Temperature"), {
            placeholder: "0.3",
            help: T("范围 0–2，翻译推荐 0.1–0.5。", "Range 0-2; 0.1-0.5 recommended."),
          }),
          svcId === "claude"
            ? makeTextInput("claudeMaxTokens", T("最大输出 Token (max_tokens)", "Max output tokens"), {
                isNumber: true,
                min: 256,
                max: 32768,
              })
            : null,
          makeSelect(
            `${svcId}ThinkingLevel`,
            T("思考深度 (Thinking Level)", "Thinking level"),
            THINKING_LEVELS.map(([v, zh, en]) => [v, T(zh, en)]),
            T("关闭思考可提速并节省 Token。", "Turning off thinking speeds up translation and saves tokens.")
          ),
          makeTextarea(`${svcId}CustomParams`, T("自定义请求体参数 (JSON)", "Custom body params (JSON)"), {
            rows: 2,
            placeholder: '{"top_p": 0.9}',
          }),
          makeTextarea(`${svcId}CustomHeaders`, T("自定义请求头 (JSON)", "Custom headers (JSON)"), {
            rows: 2,
            placeholder: '{"X-Title": "InkTrans"}',
          })
        );
        dynamicEngineBox.appendChild(advLlm);
      }
    };

    panel.appendChild(
      makeSelect(
        "translateService",
        T("默认翻译服务", "Default translation service"),
        sentenceOpts,
        T("内置 11 款免密引擎开箱即用；切换到需密钥服务时，下方会即时展开密钥输入框与官网申请直达入口。", "11 free engines work out of the box; keyed services reveal their key input and official portal link below."),
        () => renderEngineDetails()
      )
    );
    renderEngineDetails();
    panel.appendChild(dynamicEngineBox);

    panel.appendChild(makeSelect("sourceLanguage", T("默认源语言", "Source language"), srcLangOpts));
    panel.appendChild(makeSelect("targetLanguage", T("默认目标语言", "Target language"), dstLangOpts));
    panel.appendChild(
      makeSelect(
        "secondTargetLanguage",
        T("第二目标语言（同语自动互译）", "Secondary target (auto-reverse)"),
        [["", T("关闭（不自动切换）", "Off")], ...dstLangOpts],
        T("当源语言为自动检测且与目标语相同时自动翻转（如中↔英）。", "Auto-flips translation direction when detected source matches target.")
      )
    );

    const dictSubHost = el("div", { class: "mzt-set-subhost" });
    const renderDictSub = () => {
      dictSubHost.replaceChildren();
      if (draft.dictService !== "llmdict") return;
      const box = el("div", { class: "mzt-set-engine-card" });
      box.appendChild(
        makeSelect(
          "llmdictService",
          T("LLM 词典底层引擎", "LLM dictionary backing engine"),
          [
            ["", T("自动选用已配置的 LLM 引擎", "Auto-pick configured LLM")],
            ["chatgpt", "ChatGPT"],
            ["azuregpt", "AzureGPT"],
            ["claude", "Claude"],
            ["gemini", "Gemini"],
            ["customgpt1", draft.customgpt1Name || "Custom GPT 1"],
            ["customgpt2", draft.customgpt2Name || "Custom GPT 2"],
            ["customgpt3", draft.customgpt3Name || "Custom GPT 3"],
          ],
          T("复用所选 LLM 引擎的端点与模型生成结构化词典卡片。", "Reuses the chosen LLM endpoint & model for structured dictionary cards.")
        )
      );
      box.appendChild(
        makeSecretInput(
          "llmdict",
          T("LLM 词典独立密钥（可选，留空复用上方引擎密钥）", "LLM Dict key override (optional)"),
          "sk-...",
          ""
        )
      );
      dictSubHost.appendChild(box);
    };

    panel.appendChild(
      makeSelect("dictService", T("默认词典服务", "Default dictionary service"), dictOpts, "", () => renderDictSub())
    );
    renderDictSub();
    panel.appendChild(dictSubHost);

    const quickTools = el(
      "div",
      { class: "mzt-row", style: { flexWrap: "wrap", gap: "8px", marginTop: "6px" } },
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: { click: () => openKeyManager?.() },
        },
        svgIcon("key", 13),
        el("span", { text: T("批量管理全部服务密钥", "Manage All Keys") })
      ),
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: { click: () => openCustomGptRenamer?.() },
        },
        svgIcon("edit", 13),
        el("span", { text: T("配置 / 重命名自定义 GPT 1–3", "Configure Custom GPT 1–3") })
      )
    );
    panel.appendChild(quickTools);
    return panel;
  };

  // ════════════════════════ Tab 2: 划词与触发 ════════════════════════
  const buildTriggerTab = () => {
    const panel = el("div", { class: "mzt-set-panel" });
    const triggerSubHost = el("div", { class: "mzt-set-subhost" });

    const renderTriggerSub = () => {
      triggerSubHost.replaceChildren();
      if (!draft.enablePopup) return;
      if (draft.selectionTriggerMode === "icon") {
        triggerSubHost.appendChild(
          makeSelect(
            "triggerIconBehavior",
            T("悬浮图标激活方式", "Floating icon trigger"),
            [
              ["hover", T("光标悬停即展开（约 160ms，也支持点击）", "Hover to open (160ms, click also works)")],
              ["click", T("仅点击图标后展开", "Click only")],
            ],
            T("选中文本后仅在选区右侧浮现轻巧墨点图标，不直接弹出大窗，避免打断阅读与编辑。", "Shows a subtle ink-dot icon beside your selection without blocking text.")
          )
        );
      } else if (draft.selectionTriggerMode === "modifier") {
        triggerSubHost.appendChild(
          makeSelect(
            "triggerModifier",
            T("划词触发修饰键", "Trigger modifier key"),
            [
              ["alt", T("Alt / Option（推荐，零冲突）", "Alt / Option (recommended)")],
              ["ctrl", T("Ctrl / ⌘（不干扰 Ctrl+C/V 组合键）", "Ctrl / Cmd (ignores Ctrl+C/V combos)")],
              ["shift", T("Shift", "Shift")],
            ],
            T("支持两种习惯：① 划词松手时按住该键；② 正常选中后单独轻按一下该键即触发翻译。", "Hold modifier on release OR select normally then tap modifier alone.")
          )
        );
      }
    };

    panel.appendChild(
      makeToggle(
        "enablePopup",
        T("划词时启用浮窗 / 轻触发", "Enable selection pop-up / trigger"),
        T("关闭后仅可通过侧栏或命令面板查看译文。", "When off, use side panel or commands instead."),
        () => renderTriggerSub()
      )
    );
    panel.appendChild(
      makeSelect(
        "selectionTriggerMode",
        T("划词触发方式", "Selection trigger mode"),
        [
          ["auto", T("划词立即弹出翻译窗口（默认）", "Auto pop-up immediately (default)")],
          ["icon", T("选区旁显示悬浮图标（悬停/点击展开，推荐无打扰）", "Floating icon beside selection (hover/click)")],
          ["modifier", T("修饰键配合触发（按住/轻按 Alt·Ctrl·Shift 才翻译）", "Modifier key trigger (non-intrusive)")],
          ["manual", T("仅手动触发（快捷键 / 右键 / 命令面板）", "Manual only (hotkey / menu / command)")],
        ],
        T("不想每次划选都被弹窗打断时，切换为「悬浮图标」或「修饰键触发」。", "Pick Floating Icon or Modifier Key for distraction-free reading."),
        () => renderTriggerSub()
      )
    );
    renderTriggerSub();
    panel.appendChild(triggerSubHost);

    panel.appendChild(
      makeToggle(
        "autoTranslate",
        T("打开窗口后自动发起翻译", "Automatically start translation"),
        T("关闭后弹窗仅显示「翻译」按钮，需手动点击才发请求。", "When off, click Translate inside the pop-up to run.")
      )
    );
    panel.appendChild(
      makeToggle(
        "enableDict",
        T("单词自动查词典", "Use dictionary for single words"),
        T("查词优先返回音标与词典释义，无结果时自动回退句子翻译。", "Routes single words to dictionary with sentence fallback.")
      )
    );
    panel.appendChild(
      makeToggle(
        "dictProgressiveDisclosure",
        T("单词弹窗层层递进展示（先看核心释义）", "Progressive dictionary cards (compact first)"),
        T("默认仅展示音标与核心释义，窗口小巧不遮挡正文；点击底部胶囊按需展开词形、同义词、短语与例句。", "Shows core meanings first; click pills to reveal forms, synonyms, phrases, and examples.")
      )
    );
    panel.appendChild(
      makeToggle(
        "enablePdfAdapter",
        T("PDF / TXT / 表格专项划词与文本优化", "PDF / TXT / Table selection & PDF text optimizer"),
        T("适配 Markdown 表格单元格、PDF.js 文本层、DOCX/HTML 预览与 TXT 文件；自动修复 PDF 双栏错行、连字拆分、孤立页码与英文断词。", "Enables selection translation in tables, PDFs, TXT, and attachments with deep PDF text reconstruction.")
      )
    );
    panel.appendChild(makeToggle("mergeLineBreaks", T("自动合并 PDF / TXT 句中硬换行", "Auto-join soft line breaks")));
    panel.appendChild(makeToggle("protectMarkdown", T("保护 Markdown 语法与 LaTeX 公式", "Protect Markdown & LaTeX formulas")));
    panel.appendChild(makeToggle("concatKey", T("按住 Ctrl/⌘ 划词跨段拼接", "Hold Ctrl/⌘ to concatenate selections")));
    panel.appendChild(makeToggle("showPlayBtn", T("显示发音与朗读按钮 🔊", "Show audio & TTS buttons")));
    panel.appendChild(makeToggle("autoPlay", T("查词时自动朗读首个发音", "Auto-play pronunciation on word lookup")));

    const noteTplHost = el("div", { class: "mzt-set-subhost" });
    const renderNoteTpl = () => {
      noteTplHost.replaceChildren();
      if (draft.enableNote && draft.noteInsertMode === "custom") {
        noteTplHost.appendChild(
          makeTextarea("noteTemplate", T("自定义插入模板", "Custom note template"), {
            rows: 3,
            placeholder: "\n> {{result}}\n",
            help: T("可用占位符：{{raw}}、{{result}}、{{service}}、{{splitChar}}。", "Placeholders: {{raw}}, {{result}}, {{service}}, {{splitChar}}."),
          })
        );
      }
    };
    panel.appendChild(makeToggle("enableNote", T("启用「加入笔记」动作", "Enable Add to Note"), "", () => renderNoteTpl()));
    panel.appendChild(
      makeSelect(
        "noteInsertMode",
        T("加入笔记插入模式", "Note insertion mode"),
        [
          ["append", T("追加译文", "Append")],
          ["blockquote", T("引用块 (> )", "Blockquote (> )")],
          ["callout", T("折叠标注 (Callout)", "Callout")],
          ["replace", T("替换原文", "Replace")],
          ["custom", T("自定义模板", "Custom template")],
        ],
        T("写入前自动校验文档与选区，阅读模式与 PDF/附件下安全禁用写入。", "Validates document and selection before inserting."),
        () => renderNoteTpl()
      )
    );
    renderNoteTpl();
    panel.appendChild(noteTplHost);

    return panel;
  };

  // ════════════════════════ Tab 3: 界面与快捷键 ════════════════════════
  const buildUiTab = () => {
    const panel = el("div", { class: "mzt-set-panel" });
    panel.appendChild(
      makeTextInput("fontSize", T("译文字号 (px)", "Font size (px)"), {
        isNumber: true,
        min: MIN_FONT_SIZE,
        max: MAX_FONT_SIZE,
        help: T(
          `范围 ${MIN_FONT_SIZE}–${MAX_FONT_SIZE}px；在翻译弹窗内按住 Ctrl + 滚轮也可实时上下缩放字号。`,
          `Range ${MIN_FONT_SIZE}–${MAX_FONT_SIZE}px. You can also use Ctrl + Mouse Wheel inside the popup to zoom live.`
        ),
      })
    );
    panel.appendChild(
      makeSelect(
        "lineHeight",
        T("译文行高", "Line height"),
        LINE_HEIGHT_OPTIONS.map((v) => [v, v])
      )
    );
    panel.appendChild(makeToggle("keepPopupSize", T("记住手动调整后的弹窗尺寸", "Remember manually resized pop-up size")));
    panel.appendChild(makeToggle("hidePopupTextarea", T("精简弹窗（仅留操作按钮）", "Compact pop-up (buttons only)")));
    panel.appendChild(makeToggle("reverseOrder", T("侧栏译文显示在原文上方", "Show translation above original in panel")));
    panel.appendChild(makeToggle("showSidebarRaw", T("侧栏显示原文输入框", "Show source editor in side panel")));
    panel.appendChild(makeToggle("showSidebarEngine", T("侧栏显示服务选择器", "Show engine selector in side panel")));
    panel.appendChild(makeToggle("showSidebarLanguage", T("侧栏显示语言方向条", "Show language bar in side panel")));
    panel.appendChild(makeToggle("showSidebarSettings", T("侧栏显示自动翻译快捷选项", "Show quick auto-translate toggles in side panel")));
    panel.appendChild(makeToggle("showSidebarCopy", T("侧栏显示复制与朗读按钮", "Show copy & speak buttons in side panel")));
    panel.appendChild(makeToggle("showSidebarConcat", T("侧栏显示拼接开关", "Show concat toggle in side panel")));

    panel.appendChild(
      makeTextInput("hotkeyTranslate", T("快捷键：翻译当前选区", "Hotkey: Translate selection"), {
        placeholder: "Alt-Shift-t",
        help: T("支持 Mod / Ctrl / Alt / Shift + 字母，留空则不绑定。", "e.g. Alt-Shift-t; leave blank to disable."),
      })
    );
    panel.appendChild(
      makeTextInput("hotkeyPanel", T("快捷键：打开翻译侧栏", "Hotkey: Open side panel"), {
        placeholder: "Alt-Shift-p",
      })
    );
    panel.appendChild(
      makeTextInput("hotkeyStandalone", T("快捷键：打开多引擎对比窗口", "Hotkey: Open comparison window"), {
        placeholder: "Alt-Shift-w",
      })
    );
    return panel;
  };

  // ════════════════════════ Tab 4: 缓存与高级 ════════════════════════
  let refreshCacheStatsFn = null;

  const formatBytes = (bytes) => {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  };

  const buildAdvancedTab = () => {
    const panel = el("div", { class: "mzt-set-panel" });

    // 长效缓存状态与节省观测卡片
    const cacheStatsCard = el("div", { class: "mzt-cache-stats-card" });
    const renderCacheStats = () => {
      const st = typeof rt?.getCacheStats === "function"
        ? rt.getCacheStats()
        : {
            size: 0,
            maxSize: draft.cacheSize ?? DEFAULT_SETTINGS.cacheSize,
            ttlDays: draft.cacheTtlDays ?? DEFAULT_SETTINGS.cacheTtlDays,
            dictCount: 0,
            sentenceCount: 0,
            paidCount: 0,
            expiredCount: 0,
            estimatedBytes: 0,
            totalHits: 0,
            totalSavedChars: 0,
            paidHits: 0,
            paidSavedChars: 0,
          };

      const capLabel = `${st.size} / ${st.maxSize}`;
      const sizeLabel = formatBytes(st.estimatedBytes);
      const ttlLabel =
        Number(st.ttlDays) === 0
          ? T("永久保留", "Forever")
          : T(`${st.ttlDays} 天滑动续期`, `${st.ttlDays}d sliding`);

      const summaryGrid = el(
        "div",
        { class: "mzt-cache-metrics" },
        el(
          "div",
          { class: "mzt-cache-metric" },
          el("div", { class: "mzt-cache-metric-val", text: capLabel }),
          el("div", { class: "mzt-cache-metric-label", text: T(`已缓存条目 (${sizeLabel})`, `Cached (${sizeLabel})`) })
        ),
        el(
          "div",
          { class: "mzt-cache-metric" },
          el("div", { class: "mzt-cache-metric-val", text: String(st.totalHits) }),
          el("div", {
            class: "mzt-cache-metric-label",
            text:
              st.paidHits > 0
                ? T(`累计复用（含付费 ${st.paidHits} 次）`, `Hits (${st.paidHits} paid)`)
                : T("累计缓存命中（零请求）", "Total cache hits"),
          })
        ),
        el(
          "div",
          { class: "mzt-cache-metric" },
          el("div", { class: "mzt-cache-metric-val", text: st.totalSavedChars.toLocaleString() }),
          el("div", {
            class: "mzt-cache-metric-label",
            text:
              st.paidSavedChars > 0
                ? T(`节省字数（付费 ${st.paidSavedChars.toLocaleString()}）`, `Chars saved (${st.paidSavedChars.toLocaleString()} paid)`)
                : T("累计节省 API 字符", "API chars saved"),
          })
        )
      );

      const detailLine = el("div", {
        class: "mzt-set-console-hint",
        text: T(
          `分片长效缓存（16 桶持久化 · ${ttlLabel}）：词典 ${st.dictCount} 条 · 句译 ${st.sentenceCount} 条 · 付费/大模型优先保护 ${st.paidCount} 条${st.expiredCount > 0 ? ` · 待清理过期 ${st.expiredCount} 条` : ""}。`,
          `Sharded long-term cache (${ttlLabel}): ${st.dictCount} dict · ${st.sentenceCount} sentence · ${st.paidCount} paid/LLM protected${st.expiredCount > 0 ? ` · ${st.expiredCount} expired` : ""}.`
        ),
      });

      const cacheBtnBar = el(
        "div",
        { class: "mzt-row", style: { flexWrap: "wrap", gap: "6px" } },
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            on: {
              click: async () => {
                if (typeof rt?.pruneExpiredCache !== "function") return;
                const res = await rt.pruneExpiredCache();
                renderCacheStats();
                notifyPlugin(
                  ctx,
                  res.removed > 0
                    ? T(`已清理 ${res.removed} 条过期缓存，剩余 ${res.remaining} 条`, `Pruned ${res.removed} expired entries (${res.remaining} kept)`)
                    : T("当前无过期缓存条目", "No expired cache entries"),
                  { kind: "info", timeout: 2800 }
                );
              },
            },
          },
          svgIcon("refresh", 12),
          el("span", { text: T("清理过期缓存", "Prune Expired") })
        ),
        typeof openCacheTransferDialog === "function"
          ? el(
              "button",
              {
                type: "button",
                class: "mzt-btn mzt-ghost",
                on: { click: () => openCacheTransferDialog({ onUpdated: () => renderCacheStats() }) },
              },
              svgIcon("fileText", 12),
              el("span", { text: T("导入 / 导出缓存", "Import / Export Cache") })
            )
          : null,
        el(
          "button",
          {
            type: "button",
            class: "mzt-btn mzt-ghost",
            on: {
              click: async () => {
                await rt.clearCache();
                renderCacheStats();
                notifyPlugin(ctx, T("已清空翻译缓存（保留历史记录）", "Translation cache cleared (history kept)"), { kind: "success" });
              },
            },
          },
          svgIcon("trash", 12),
          el("span", { text: T("仅清空缓存", "Clear Cache Only") })
        )
      );

      cacheStatsCard.replaceChildren(
        el(
          "div",
          { class: "mzt-set-engine-head" },
          el("strong", { class: "mzt-set-engine-title", text: T("长效翻译缓存（省额度 · 零延迟复用）", "Long-Term Translation Cache") }),
          el("span", { class: "mzt-badge mzt-badge-cache", text: ttlLabel })
        ),
        summaryGrid,
        detailLine,
        cacheBtnBar
      );
    };
    refreshCacheStatsFn = renderCacheStats;
    renderCacheStats();
    panel.appendChild(cacheStatsCard);

    panel.appendChild(
      makeTextInput("cacheSize", T("长效缓存容量（条）", "Long-term cache capacity"), {
        isNumber: true,
        min: 0,
        max: MAX_CACHE_SIZE,
        help: T(
          `默认 2000 条（上限 ${MAX_CACHE_SIZE} 条，设 0 关闭）。超出上限时优先保留高频与付费引擎结果。`,
          `Default 2000 (max ${MAX_CACHE_SIZE}; 0 disables). Prioritizes frequent and paid-API results during eviction.`
        ),
      })
    );
    const ttlSelect = el("select", { class: "mzt-select mzt-set-input" });
    for (const [val, zhLabel, enLabel] of CACHE_TTL_OPTIONS) {
      ttlSelect.appendChild(el("option", { value: val, text: T(zhLabel, enLabel) }));
    }
    const curTtlStr = String(draft.cacheTtlDays ?? DEFAULT_SETTINGS.cacheTtlDays);
    if (!CACHE_TTL_OPTIONS.some(([v]) => v === curTtlStr)) {
      ttlSelect.appendChild(el("option", { value: curTtlStr, text: T(`${curTtlStr} 天`, `${curTtlStr} days`) }));
    }
    ttlSelect.value = curTtlStr;
    ttlSelect.addEventListener("change", () => {
      const n = Number(ttlSelect.value);
      setDraft("cacheTtlDays", Number.isFinite(n) ? n : DEFAULT_SETTINGS.cacheTtlDays);
    });
    panel.appendChild(
      makeRow({
        label: T("缓存保留时长（滑动续期）", "Cache retention (sliding TTL)"),
        help: T(
          "每次命中缓存都会自动刷新有效期，常用词汇与术语长期有效；长期未用的孤立片段过期后自动淘汰。",
          "Each cache hit refreshes its expiry so frequently used terms stay cached indefinitely."
        ),
        control: ttlSelect,
      })
    );
    panel.appendChild(makeTextInput("historySize", T("历史记录保留条数", "History limit"), { isNumber: true, min: 0, max: 500 }));

    panel.appendChild(
      makeCsvListInput(
        "fallbackServices",
        T("自动容错备用服务链", "Fallback service chain"),
        "huoshanweb, googleapi, mymemory",
        T("逗号分隔的服务 ID，主服务失败或未配置密钥时按序自动降级。", "Comma-separated service IDs used when the primary engine fails.")
      )
    );
    panel.appendChild(
      makeCsvListInput(
        "disabledServices",
        T("停用的服务 ID（可选）", "Disabled service IDs (optional)"),
        "mymemory, iciba",
        T("逗号分隔，停用的服务将从快捷下拉隐藏且不会在备用链中触发。", "Comma-separated IDs hidden from selectors and skipped in fallback chains.")
      )
    );
    panel.appendChild(
      makeCsvListInput(
        "extraServices",
        T("多引擎对比窗口默认列", "Comparison window default engines"),
        "bing, huoshanweb",
        T("多引擎同屏对比窗口启动时加载的服务 ID 列表。", "Comma-separated engines shown in the comparison view.")
      )
    );
    panel.appendChild(
      makeTextInput("disabledLanguages", T("禁用自动翻译的源语言", "Skip auto-translate for languages"), {
        placeholder: "zh,zh-CN,zh-Hans,中文",
        help: T("自动划词遇到这些语言时跳过（手动翻译与双语自动互译仍可用）。", "Comma-separated language codes skipped during auto-selection."),
      })
    );
    panel.appendChild(makeToggle("llmStream", T("LLM 流式逐字输出", "Stream LLM translations")));
    panel.appendChild(makeToggle("attachDocContext", T("向 LLM 附带文档标题与上下文", "Attach document context to LLM")));
    panel.appendChild(makeToggle("hideUnconfiguredServices", T("快捷选择器隐藏未配置密钥的服务", "Hide unconfigured keyed services in selectors")));
    panel.appendChild(makeToggle("stripEmptyLines", T("翻译前去除多余空行", "Strip blank lines before translation")));
    panel.appendChild(
      makeToggle(
        "sponsorReminder",
        T("允许长期使用后的温和支持提示", "Gentle coffee reminder after sustained use"),
        T("仅在累计多次翻译并跨多日使用后偶尔轻提示一次（可随时关闭，绝不反复打扰）。", "At most a subtle one-off reminder after sustained multi-day usage.")
      )
    );
    panel.appendChild(makeTextInput("resultRegex", T("译文正则清理（可选）", "Result cleanup regex (optional)"), { placeholder: "" }));
    panel.appendChild(
      makeTextInput("splitChar", T("原文/译文分隔标记", "Source/translation delimiter"), {
        placeholder: "🔤",
        help: T("用于清洗已包含旧译文的选区文本及自定义模板变量 {{splitChar}}。", "Strips nested old translations and feeds {{splitChar}}."),
      })
    );

    const maintRow = el(
      "div",
      { class: "mzt-row", style: { flexWrap: "wrap", gap: "8px", marginTop: "8px", paddingTop: "8px", borderTop: "1px solid var(--mzt-border)" } },
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: {
            click: async () => {
              await rt.clearCache();
              await rt.clearHistory();
              renderCacheStats();
              notifyPlugin(ctx, T("已清空翻译缓存与历史记录", "Cache and history cleared"), { kind: "success" });
            },
          },
        },
        svgIcon("trash", 13),
        el("span", { text: T("清空缓存与历史", "Clear Cache & History") })
      ),
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: { click: () => openHelpDialog?.() },
        },
        svgIcon("help", 13),
        el("span", { text: T("使用帮助与新手指南", "User Guide & Help") })
      ),
      el(
        "button",
        {
          type: "button",
          class: "mzt-btn mzt-ghost",
          on: { click: () => openSupportDialog?.() },
        },
        svgIcon("coffee", 13),
        el("span", { text: T("支持与赞助 ☕", "Support & Sponsor ☕") })
      )
    );
    panel.appendChild(maintRow);
    return panel;
  };

  // ── 顶部标签栏切换 ──
  const tabs = [
    { id: "services", label: T("服务与密钥", "Services & Keys"), build: buildServicesTab },
    { id: "trigger", label: T("划词与触发", "Selection & Triggers"), build: buildTriggerTab },
    { id: "ui", label: T("界面与快捷键", "UI & Shortcuts"), build: buildUiTab },
    { id: "advanced", label: T("缓存与高级", "Cache & Advanced"), build: buildAdvancedTab },
  ];

  const tabBar = el("div", { class: "mzt-settings-tabs", role: "tablist" });
  const contentHost = el("div", { class: "mzt-settings-content" });
  const tabBtnMap = new Map();

  const switchTab = (tabId) => {
    const found = tabs.find((t) => t.id === tabId) || tabs[0];
    refreshCacheStatsFn = null;
    for (const [id, btn] of tabBtnMap.entries()) {
      const active = id === found.id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    contentHost.replaceChildren(found.build());
    contentHost.scrollTop = 0;
  };

  const unsubCache =
    typeof rt?.on === "function"
      ? rt.on("cache", () => {
          refreshCacheStatsFn?.();
        })
      : null;
  if (typeof unsubCache === "function") {
    dlg.onCleanup(unsubCache);
  }

  // 同步外部子弹窗（密钥批量管理、自定义 GPT 重命名）或弹窗 Ctrl+滚轮对非脏字段的实时更新
  const unsubExternalSettings =
    typeof rt?.on === "function"
      ? rt.on("settings", () => {
          if (saving) return;
          const latest = cloneValues(normalizeSettings(rt.settings, ctx));
          for (const key of Object.keys(latest)) {
            if (valuesEqual(draft[key], initialSnapshotRef.value[key])) {
              draft[key] = Array.isArray(latest[key]) ? [...latest[key]] : latest[key];
            }
            initialSnapshotRef.value[key] = Array.isArray(latest[key]) ? [...latest[key]] : latest[key];
          }
          syncDirtyUi();
        })
      : null;
  if (typeof unsubExternalSettings === "function") {
    dlg.onCleanup(unsubExternalSettings);
  }

  for (const t of tabs) {
    const btn = el("button", {
      type: "button",
      class: "mzt-settings-tab",
      role: "tab",
      text: t.label,
      on: { click: () => switchTab(t.id) },
    });
    tabBtnMap.set(t.id, btn);
    tabBar.appendChild(btn);
  }

  dlg.body.classList.add("mzt-settings-body");
  dlg.body.append(tabBar, contentHost);
  switchTab(initialTab);

  // ── 底部动作栏：未保存提示 + 取消 + 应用（不关窗） + 保存（保存并关闭） ──
  dirtyBadgeEl = el(
    "span",
    { class: "mzt-settings-dirty-badge", hidden: true },
    el("span", { class: "mzt-settings-dirty-dot", aria: { hidden: "true" } }),
    el("span", { text: T("有未保存的更改", "Unsaved changes") })
  );

  const cancelBtn = el("button", {
    type: "button",
    class: "mzt-btn mzt-settings-cancel-btn",
    text: T("取消", "Cancel"),
    on: { click: () => dlg.close() },
  });

  applyBtnEl = el("button", {
    type: "button",
    class: "mzt-btn mzt-settings-apply-btn",
    text: T("应用", "Apply"),
    disabled: true,
    on: { click: () => void persistDraft({ closeAfter: false }) },
  });

  saveBtnEl = el(
    "button",
    {
      type: "button",
      class: "mzt-btn mzt-primary mzt-settings-save-btn",
      on: { click: () => void persistDraft({ closeAfter: true }) },
    },
    svgIcon("check", 13),
    el("span", { text: T("保存", "Save") })
  );

  const footRight = el("div", { class: "mzt-row", style: { gap: "6px" } }, cancelBtn, applyBtnEl, saveBtnEl);
  dlg.foot.classList.add("mzt-settings-foot");
  dlg.foot.append(dirtyBadgeEl, footRight);

  dlg.switchTab = switchTab;
  syncDirtyUi();
  return dlg;
}
