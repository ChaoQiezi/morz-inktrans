// Morz Translate v2.0 插件主入口
// 完整串联 core / services / ui / editor / ctx.services，确保单源配置同步、
// 激活异常自动回滚、多次启停零残留。
// 纯标准 Web / ES2022 ESM，无 Node 模块，无动态代码执行。

import * as languages from "./core/languages.js";
import * as crypto from "./core/crypto.js";
import * as text from "./core/text.js";
import * as serviceLinksMod from "./core/service-links.js";
import * as i18nMod from "./core/i18n.js";
import * as httpMod from "./core/http.js";
import * as settingsMod from "./core/settings.js";
import * as runtimeMod from "./core/runtime.js";
import * as services from "./services/index.js";
import * as overlayMod from "./ui/overlay.js";
import * as domMod from "./ui/dom.js";
import * as popupMod from "./ui/popup.js";
import * as panelMod from "./ui/panel.js";
import * as standaloneMod from "./ui/standalone.js";
import * as dialogsMod from "./ui/dialogs.js";
import * as editorMod from "./editor/integration.js";

const { createI18n } = i18nMod;
const { createHttpClient } = httpMod;
const { buildSettingsSchema } = settingsMod;
const { createRuntime } = runtimeMod;
const { createEditorIntegration } = editorMod;
const { disposeOverlays, notifyPlugin } = overlayMod;

let activeSession = null;

function safeInvoke(fn) {
  if (typeof fn !== "function") return;
  try {
    fn();
  } catch {
    // 清理阶段单步异常不中断其余资源释放
  }
}

function removeLingeringBodyNodes() {
  safeInvoke(() => disposeOverlays());
  if (typeof globalThis.document === "undefined" || !globalThis.document?.body) return;
  try {
    const nodes = globalThis.document.body.querySelectorAll(
      '.mzt-popup-layer[data-plugin="morz-translate"], .mzt-trigger-layer[data-plugin="morz-translate"], .mzt-dialog-layer[data-plugin="morz-translate"], .mzt-toast-layer[data-plugin="morz-translate"], .mzt-sponsor-nudge-layer[data-plugin="morz-translate"], .mzt-popup-layer, .mzt-trigger-layer, .mzt-dialog-layer, .mzt-toast-layer, .mzt-sponsor-nudge-layer'
    );
    for (const node of nodes) {
      node.remove();
    }
  } catch {
    // 忽略 DOM 移除异常
  }
}

function cleanupSession(session) {
  if (!session || session.disposed) return;
  session.disposed = true;

  safeInvoke(() => session.editor?.dispose?.());
  safeInvoke(() => session.ui?.popup?.dispose?.());
  safeInvoke(() => session.ui?.panel?.dispose?.());
  safeInvoke(() => session.ui?.standalone?.dispose?.());
  safeInvoke(() => session.ui?.dialogs?.dispose?.());

  for (let i = session.disposers.length - 1; i >= 0; i--) {
    safeInvoke(session.disposers[i]);
  }
  session.disposers.length = 0;

  safeInvoke(() => session.unsubSchema?.());
  session.unsubSchema = null;

  safeInvoke(() => session.rt?.dispose?.());

  removeLingeringBodyNodes();

  session.editor = null;
  session.ui = null;
  session.rt = null;
  session.ctx = null;

  if (activeSession === session) {
    activeSession = null;
  }
}

function resolveFactory(mod, candidates) {
  if (!mod || typeof mod !== "object") return null;
  for (const name of candidates) {
    if (typeof mod[name] === "function") return mod[name];
  }
  return typeof mod.default === "function" ? mod.default : null;
}

/**
 * 激活 Morz Translate v2.0 插件
 */
export async function activate(ctx) {
  // 若存在未清理的前序会话（如热重载或重复激活），先彻底清理
  if (activeSession) {
    cleanupSession(activeSession);
  }

  const session = {
    ctx,
    rt: null,
    ui: {
      popup: null,
      panel: null,
      standalone: null,
      dialogs: null,
    },
    editor: null,
    disposers: [],
    unsubSchema: null,
    disposed: false,
  };
  activeSession = session;

  try {
    // 1. i18n、HTTP 与运行时引擎
    const i18n = createI18n(ctx);
    const http = createHttpClient(ctx, {
      manifestNetwork: Array.isArray(ctx?.manifest?.network) ? ctx.manifest.network : [],
    });
    const rt = createRuntime({ ctx, http, services, i18n });
    session.rt = rt;

    // 2. 统一解耦动作桥（连接 settings schema / popup / panel / standalone / dialogs / editor）
    const openNativeSettings = async () => {
      const pluginId = String(ctx?.manifest?.id || "morz-translate");
      const refreshAfterClose = async () => {
        if (session.disposed) return;
        try {
          await rt.readSettings();
          if (session.disposed) return;
          session.editor?.refreshStatusBar?.();
          session.ui?.panel?.refresh?.();
          session.ui?.standalone?.refresh?.();
        } catch {
          // 忽略关闭后兜底刷新异常
        }
      };

      try {
        const sdkOpen =
          typeof globalThis.window !== "undefined" &&
          typeof globalThis.window.__sdkOpenSettings === "function"
            ? globalThis.window.__sdkOpenSettings
            : null;
        if (sdkOpen) {
          await Promise.resolve(sdkOpen(pluginId));
          await refreshAfterClose();
          return true;
        }
        if (typeof ctx?.settings?.openForm === "function") {
          await Promise.resolve(ctx.settings.openForm(buildSettingsSchema(ctx, i18n, actions)));
          await refreshAfterClose();
          return true;
        }
        if (typeof ctx?.settings?.open === "function") {
          await Promise.resolve(ctx.settings.open());
          await refreshAfterClose();
          return true;
        }
      } catch {
        // 忽略并退回提示
      }

      notifyPlugin(ctx, i18n.t("msg.openSettingsFallback"), { kind: "info", timeout: 3500 });
      return false;
    };

    // 优先打开墨译专属分标签设置中心（含「应用」不关窗、未保存修改关窗提醒、控制台直达入口与零遮挡层级），
    // 若无 DOM 环境则降级调用 Morz 原生插件设置窗口。
    const openPluginSettings = async (opts = {}) => {
      if (typeof session.ui?.dialogs?.openSettingsDialog === "function") {
        const card = session.ui.dialogs.openSettingsDialog(opts);
        if (card) return true;
      }
      return openNativeSettings();
    };

    const openSupport = () => session.ui?.dialogs?.openSupportDialog?.();
    const openHelp = (opts) => session.ui?.dialogs?.openHelpDialog?.(opts);

    const actions = {
      getSettings: () => rt.settings,
      testService: (serviceId, overrideValues) => rt.testService(serviceId, overrideValues),
      clearCacheAndHistory: async () => {
        await rt.clearCache();
        await rt.clearHistory();
      },
      playAudio: (url) => rt.playAudio(url),
      speakText: (str, lang) => rt.speakText(str, lang),
      addToNote: (task, overrideText) => session.editor?.insertTaskToNote?.(task, overrideText),
      insertToNote: (task, overrideText) => session.editor?.insertTaskToNote?.(task, overrideText),
      insertTaskToNote: (task, overrideText) => session.editor?.insertTaskToNote?.(task, overrideText),
      getSelectionText: () => session.editor?.getSelectedTextAndRange?.()?.text || "",
      getSelectedTextAndRange: () =>
        session.editor?.getSelectedTextAndRange?.() || { text: "", range: null, rect: null, fromDom: false },
      translateSelection: (opts) => session.editor?.translateSelection?.(opts),
      translateBySentence: () => session.editor?.translateSelection?.({ auto: false, bySentence: true }),
      translateCurrentDocument: (opts) => session.editor?.translateCurrentDocument?.(opts),
      translateVaultFile: (filePath, opts) => session.editor?.translateVaultFile?.(filePath, opts),
      isReadingMode: () => Boolean(session.editor?.isReadingMode?.()),
      refreshStatusBar: () => session.editor?.refreshStatusBar?.(),
      swapLanguages: () => session.editor?.swapLanguages?.(),
      speak: () => session.editor?.speakCurrent?.(),
      onServiceChanged: () => session.editor?.refreshStatusBar?.(),
      onTargetLangChanged: () => session.editor?.refreshStatusBar?.(),
      loadHistoryItem: async (entry) => {
        if (!entry?.raw) return;
        await rt.startTask({
          text: entry.raw,
          from: entry.from,
          to: entry.to,
          service: entry.service,
          auto: false,
          origin: "history",
        });
        if (!session.disposed) {
          actions.openPanel();
        }
      },
      onPopupHide: () => session.editor?.onPopupHide?.(),
      onHide: () => session.editor?.onPopupHide?.(),
      openPanel: () => {
        if (typeof session.ui?.panel?.open === "function") {
          session.ui.panel.open();
          return;
        }
        try {
          ctx?.ui?.openPanel?.("translate");
        } catch {
          // 忽略
        }
      },
      openStandalone: (arg) => {
        const initialText = typeof arg === "string" ? arg : String(arg?.raw || "");
        if (typeof session.ui?.standalone?.open === "function") {
          session.ui.standalone.open(initialText);
          return;
        }
        try {
          ctx?.views?.open?.("standalone");
        } catch {
          // 忽略
        }
      },
      openPluginSettings,
      openSettings: openPluginSettings,
      onOpenSettings: openPluginSettings,
      openSettingsCenter: openPluginSettings,
      openNativeSettings,
      openHelp,
      onOpenHelp: openHelp,
      openSupport,
      onOpenSupport: openSupport,
      switchService: () => session.editor?.openServicePicker?.(),
      openServiceQuickPick: () => session.editor?.openServicePicker?.(),
      openServicePicker: () => session.editor?.openServicePicker?.(),
      openLanguagePicker: () => session.editor?.openLanguagePicker?.(),
      openHistoryPicker: () => session.editor?.openHistoryPicker?.(),
      openKeyManager: () => session.ui?.dialogs?.openKeyManager?.(),
      openCustomGptRenamer: () => session.ui?.dialogs?.openCustomGptRenamer?.(),
      openDocTranslateDialog: (opts) =>
        session.ui?.dialogs?.openDocTranslateDialog?.(opts),
    };

    const definePluginSchema = () => {
      if (typeof ctx?.settings?.defineSchema !== "function") return;
      try {
        if (typeof session.unsubSchema === "function") {
          safeInvoke(session.unsubSchema);
          session.unsubSchema = null;
        }
        session.unsubSchema = ctx.settings.defineSchema(buildSettingsSchema(ctx, i18n, actions));
      } catch {
        // 缺少 settings 权限时静默降级，不阻断激活
      }
    };

    const getCustomGptNamesSig = (cfg) =>
      `${cfg?.customgpt1Name || ""}\u0000${cfg?.customgpt2Name || ""}\u0000${cfg?.customgpt3Name || ""}`;

    // 3. 先注册设置 Schema（让宿主登记全部 secret:true 密钥字段，保证后续 get() 能从钥匙串读回已存密钥！）
    definePluginSchema();

    // 4. 由 rt.readSettings() 统一完成首次默认值水合并读取全部配置与持久化缓存/历史
    await rt.readSettings();
    if (session.disposed) return;

    // 若用户已配置自定义 GPT 名称，刷新一次 Schema 下拉显示名
    let lastCustomGptNamesSig = getCustomGptNamesSig(rt.settings);
    if (rt.settings.customgpt1Name || rt.settings.customgpt2Name || rt.settings.customgpt3Name) {
      definePluginSchema();
    }

    // 5. 注册唯一单源 ctx.settings.onChange（绝不在子模块重复注册，彻底消除状态栏慢一拍）
    if (typeof ctx?.settings?.onChange === "function") {
      try {
        const unsubSettings = ctx.settings.onChange(() => {
          if (session.disposed) return;
          void (async () => {
            await rt.readSettings();
            if (session.disposed) return;
            const nextCustomNamesSig = getCustomGptNamesSig(rt.settings);
            if (nextCustomNamesSig !== lastCustomGptNamesSig) {
              lastCustomGptNamesSig = nextCustomNamesSig;
              definePluginSchema();
            }
            session.editor?.refreshStatusBar?.();
            session.ui?.panel?.refresh?.();
            session.ui?.standalone?.refresh?.();
          })().catch(() => {});
        });
        if (typeof unsubSettings === "function") {
          session.disposers.push(unsubSettings);
        }
      } catch {
        // 忽略设置变更监听异常
      }
    }

    // 6. 装配四大 UI 控制器（dialogs / popup / panel / standalone）
    const createDialogsFn = resolveFactory(dialogsMod, [
      "createDialogsController",
      "createDialogController",
      "createDialogs",
    ]);
    const createPopupFn = resolveFactory(popupMod, ["createPopupController", "createPopup"]);
    const createPanelFn = resolveFactory(panelMod, ["createPanelController", "createPanel"]);
    const createStandaloneFn = resolveFactory(standaloneMod, [
      "createStandaloneController",
      "createStandaloneView",
      "createStandalone",
    ]);

    if (createDialogsFn) {
      session.ui.dialogs = createDialogsFn({ ctx, rt, services, i18n, actions });
    }

    if (createPopupFn) {
      session.ui.popup = createPopupFn({ ctx, rt, services, i18n, actions });
    }

    if (createPanelFn) {
      session.ui.panel = createPanelFn({ ctx, rt, services, i18n, actions });
      safeInvoke(() => session.ui.panel?.register?.());
    }

    if (createStandaloneFn) {
      try {
        session.ui.standalone = createStandaloneFn({ ctx, rt, services, i18n, actions });
        safeInvoke(() => session.ui.standalone?.register?.());
      } catch {
        // 缺少 views 权限时静默降级
        session.ui.standalone = null;
      }
    }

    // 7. 装配编辑器集成（多屏 CM6 / 阅读模式 / 附件守卫 / 笔记写入 / 文件树菜单 / 状态栏 / 可配快捷键）
    const editor = createEditorIntegration({
      ctx,
      rt,
      services,
      i18n,
      ui: session.ui,
      actions,
    });
    session.editor = editor;
    editor.install();
    editor.refreshStatusBar();

    // 7b. 长期使用温和咖啡提示（非阻断角落卡，满足天数与翻译次数里程碑才触发，绝不反复打扰）
    const unsubNudge = rt.on("sponsor:nudge", (payload) => {
      if (session.disposed) return;
      const schedule =
        typeof ctx?.timers?.setTimeout === "function"
          ? (fn, ms) => ctx.timers.setTimeout(fn, ms)
          : (fn, ms) => setTimeout(fn, ms);
      const cancel =
        typeof ctx?.timers?.clear === "function"
          ? (id) => ctx.timers.clear(id)
          : (id) => clearTimeout(id);
      const tid = schedule(() => {
        if (session.disposed) return;
        session.ui?.dialogs?.openSponsorNudge?.(payload || {});
      }, 1400);
      session.disposers.push(() => safeInvoke(() => cancel(tid)));
    });
    if (typeof unsubNudge === "function") {
      session.disposers.push(unsubNudge);
    }

    // 7c. 首次安装新手引导（仅在新安装且无历史记录时延迟展示一次非阻断角落卡，点关闭永久不再出现）
    if (!rt.isOnboardingSeen() && rt.history.length === 0) {
      const schedule =
        typeof ctx?.timers?.setTimeout === "function"
          ? (fn, ms) => ctx.timers.setTimeout(fn, ms)
          : (fn, ms) => setTimeout(fn, ms);
      const cancel =
        typeof ctx?.timers?.clear === "function"
          ? (id) => ctx.timers.clear(id)
          : (id) => clearTimeout(id);
      const welcomeTid = schedule(() => {
        if (session.disposed || rt.isOnboardingSeen()) return;
        session.ui?.dialogs?.openWelcomeNudge?.();
      }, 1600);
      session.disposers.push(() => safeInvoke(() => cancel(welcomeTid)));
    }

    // 8. 注册跨插件翻译服务总线 ctx.services.provide("translate", ...)
    if (typeof ctx?.services?.provide === "function") {
      try {
        const unsubProvide = ctx.services.provide("translate", {
          translate: (textOrOpts, opts) => rt.translate(textOrOpts, opts),
          getServices: (type) => {
            const cfg = rt.settings;
            const list =
              type === "word"
                ? services.DICT_SERVICES
                : type === "sentence"
                  ? services.SENTENCE_SERVICES
                  : services.SERVICE_LIST;
            return list.map((svc) => ({
              id: svc.id,
              type: svc.type,
              group: svc.group,
              nameZh: svc.nameZh,
              nameEn: svc.nameEn,
              displayName: services.getServiceDisplayName(svc, cfg, i18n),
              needsSecret: Boolean(svc.needsSecret),
              hasAudio: Boolean(svc.hasAudio),
              supportsBatch: Boolean(svc.supportsBatch),
              supportsStream: Boolean(svc.supportsStream),
              configured: services.isServiceConfigured(svc, cfg),
              disabled: services.isServiceDisabled(svc, cfg),
            }));
          },
          getVersion: () => String(ctx?.manifest?.version || "2.0.0"),
        });
        if (typeof unsubProvide === "function") {
          session.disposers.push(unsubProvide);
        }
      } catch {
        // 旧宿主不支持 ctx.services.provide 时静默跳过
      }
    }

    // 9. 绑定宿主卸载清理钩子（幂等清理，确保零残留）
    if (typeof ctx?.onDispose === "function") {
      ctx.onDispose(() => cleanupSession(session));
    }
  } catch (err) {
    // 激活失败全链路回滚：立即销毁已创建的控制器并清理 document.body 浮层节点
    cleanupSession(session);
    throw err;
  }
}

/**
 * 停用并彻底清理插件全部控制器、运行时音频/计时器/缓存引用及 body 浮层节点
 */
export function deactivate() {
  if (activeSession) {
    cleanupSession(activeSession);
  } else {
    removeLingeringBodyNodes();
  }
}

/**
 * 内部模块聚合导出，供单元测试与离线宿主契约模拟使用
 */
export const __internals = {
  languages,
  crypto,
  text,
  serviceLinks: serviceLinksMod,
  i18n: i18nMod,
  http: httpMod,
  settings: settingsMod,
  runtime: runtimeMod,
  services,
  ui: {
    overlay: overlayMod,
    dom: domMod,
    popup: popupMod,
    panel: panelMod,
    standalone: standaloneMod,
    dialogs: dialogsMod,
  },
  editor: editorMod,
};

export default {
  activate,
  deactivate,
  __internals,
};
