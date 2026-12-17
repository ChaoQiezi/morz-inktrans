// 墨译专属分标签设置中心（z-index: 10100+，浮于 Morz 原生模态框 9998 之上）：
// - 4 大分标签页：服务与密钥 / 划词与触发 / 界面与快捷键 / 高级与帮助；
// - 每个需要密钥或自建的服务正上方均提供「申请 / 打开官网控制台 ↗」直达入口；
// - 干净自适应排版，彻底杜绝原生窄栏 radio 向左溢位遮挡左侧标签的问题；
// - 完整的「应用（不关窗）」「保存（保存并关闭）」「取消 / × 未保存修改确认」生命周期。
// 纯标准 Web / ES2022 ESM，禁止 Node 模块、禁止 innerHTML、禁止动态代码执行。

import { LANGS, getLangName } from "../core/languages.js";
import {
  DEFAULT_SETTINGS,
  LINE_HEIGHT_OPTIONS,
  LLM_PROMPT_PRESETS,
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
  openHelpDialog,
  openSupportDialog,
  openNativeSettings,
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
      // 同步刷新快照，使「应用」后脏状态清零并保持窗口开启
      initialSnapshotRef.value = cloneValues(normalizeSettings({ ...rt.settings, ...draft }, ctx));
      Object.assign(draft, cloneValues(initialSnapshotRef.value));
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
      if (svcId === "mymemory") {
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
      } else if (svcId === "tencent") {
        dynamicEngineBox.appendChild(makeTextInput("tencentRegion", T("地域 (Region)", "Region"), { placeholder: "ap-shanghai" }));
      } else if (svcId === "qwenmt") {
        dynamicEngineBox.appendChild(makeTextInput("qwenmtModel", T("模型名称", "Model"), { placeholder: "qwen-mt-plus" }));
        dynamicEngineBox.appendChild(makeTextInput("qwenmtEndpoint", T("接口端点", "Endpoint"), { placeholder: "https://dashscope.aliyuncs.com/compatible-mode" }));
      } else if (svcId === "deeplfree" || svcId === "deeplpro") {
        dynamicEngineBox.appendChild(
          makeSelect("deeplFormality", T("语气风格 (Formality)", "Formality"), [
            ["default", T("默认", "Default")],
            ["more", T("正式", "More formal")],
            ["less", T("口语", "Less formal")],
            ["prefer_more", T("优先正式", "Prefer formal")],
            ["prefer_less", T("优先口语", "Prefer informal")],
          ])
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
          dynamicEngineBox.appendChild(makeTextInput(`${svcId}Model`, T("模型名称 (Model)", "Model")));
        }
        dynamicEngineBox.appendChild(
          makeSelect(`${svcId}PromptPreset`, T("提示词预设", "Prompt preset"), [
            ["academic", T("学术论文精译（默认）", "Academic (Default)")],
            ["general", T("通用流畅译文", "General fluent")],
            ["literal", T("忠实直译", "Faithful literal")],
            ["polish", T("学术润色增强", "Academic polish")],
            ["custom", T("使用下方自定义 Prompt", "Custom prompt")],
          ])
        );
        if (draft[`${svcId}PromptPreset`] === "custom" || draft[`${svcId}Prompt`]) {
          dynamicEngineBox.appendChild(
            makeTextarea(`${svcId}Prompt`, T("自定义提示词", "Custom prompt"), {
              rows: 3,
              placeholder: LLM_PROMPT_PRESETS.academic,
            })
          );
        }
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
    panel.appendChild(makeSelect("dictService", T("默认词典服务", "Default dictionary service"), dictOpts));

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
    panel.appendChild(makeTextInput("fontSize", T("译文字号 (px)", "Font size (px)"), { isNumber: true, min: 10, max: 28 }));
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

  // ════════════════════════ Tab 4: 高级与帮助 ════════════════════════
  const buildAdvancedTab = () => {
    const panel = el("div", { class: "mzt-set-panel" });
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
    panel.appendChild(makeTextInput("cacheSize", T("翻译缓存容量（条）", "Cache size"), { isNumber: true, min: 0, max: 5000 }));
    panel.appendChild(makeTextInput("historySize", T("历史记录保留条数", "History limit"), { isNumber: true, min: 0, max: 500 }));
    panel.appendChild(makeTextInput("resultRegex", T("译文正则清理（可选）", "Result cleanup regex (optional)"), { placeholder: "" }));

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
      ),
      typeof openNativeSettings === "function"
        ? el(
            "button",
            {
              type: "button",
              class: "mzt-btn mzt-ghost",
              on: { click: () => openNativeSettings() },
            },
            svgIcon("external", 12),
            el("span", { text: T("Morz 系统插件设置", "Morz Native Settings") })
          )
        : null
    );
    panel.appendChild(maintRow);
    return panel;
  };

  // ── 顶部标签栏切换 ──
  const tabs = [
    { id: "services", label: T("服务与密钥", "Services & Keys"), build: buildServicesTab },
    { id: "trigger", label: T("划词与触发", "Selection & Triggers"), build: buildTriggerTab },
    { id: "ui", label: T("界面与快捷键", "UI & Shortcuts"), build: buildUiTab },
    { id: "advanced", label: T("高级与帮助", "Advanced & Help"), build: buildAdvancedTab },
  ];

  const tabBar = el("div", { class: "mzt-settings-tabs", role: "tablist" });
  const contentHost = el("div", { class: "mzt-settings-content" });
  const tabBtnMap = new Map();

  const switchTab = (tabId) => {
    const found = tabs.find((t) => t.id === tabId) || tabs[0];
    for (const [id, btn] of tabBtnMap.entries()) {
      const active = id === found.id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    contentHost.replaceChildren(found.build());
    contentHost.scrollTop = 0;
  };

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

  syncDirtyUi();
  return dlg;
}
