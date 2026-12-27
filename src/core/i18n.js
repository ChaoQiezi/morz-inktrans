// 动态中英双语词表（纯标准 Web / ES2022 ESM，无 Node 内置模块）

const DICT = {
  // ── 插件身份与视图标题 ──
  "plugin.name": ["墨译", "InkTrans"],
  "plugin.fullName": ["墨译 (InkTrans)", "InkTrans"],
  "brand.name": ["墨译", "InkTrans"],
  "brand.short": ["墨译", "InkTrans"],
  "brand.tagline": ["墨译 · 开源免费", "InkTrans · Open Source"],
  "plugin.desc": [
    "墨译（InkTrans）— Morz 全能划词与文档翻译插件",
    "InkTrans — All-in-one selection and document translation for Morz",
  ],
  "panel.title": ["墨译", "InkTrans"],
  "standalone.title": ["墨译 · 多引擎对比", "InkTrans · Multi-Engine"],
  "view.title": ["墨译 · 多引擎对比", "InkTrans · Multi-Engine"],
  "popup.title": ["墨译划词", "InkTrans Quick Translate"],
  "popup.ariaLabel": ["墨译划词弹窗", "InkTrans translation popup"],
  "status.label": ["墨译", "InkTrans"],
  "status.tooltip": [
    "墨译 (InkTrans) · 左键打开侧栏 · 右键打开快捷菜单（切换服务 / 设置 / 支持）",
    "InkTrans · Left-click: open panel · Right-click: quick menu (service / settings / support)",
  ],

  // ── 设置分组 ──
  "group.general": ["通用", "General"],
  "group.services": ["服务与密钥", "Services & Keys"],
  "group.ui": ["界面与布局", "Interface & Layout"],
  "group.advanced": ["高级", "Advanced"],

  // ── 语言与预设 ──
  "lang.auto": ["自动检测", "Auto detect"],
  "lang.source": ["源语言", "Source language"],
  "lang.target": ["目标语言", "Target language"],
  "lang.swap": ["交换源/目标语言", "Swap languages"],
  "preset.academic": ["学术论文翻译（默认）", "Academic translation (default)"],
  "preset.general": ["通用自然翻译", "General fluent"],
  "preset.literal": ["忠实直译", "Literal"],
  "preset.polish": ["学术润色翻译", "Academic polish"],
  "preset.custom": ["使用下方自定义 Prompt", "Use custom prompt below"],

  // ── 笔记插入模式 ──
  "note.append": ["追加译文", "Append"],
  "note.blockquote": ["引用块 (> )", "Blockquote"],
  "note.callout": ["折叠标注 (Callout)", "Callout"],
  "note.replace": ["替换原文", "Replace"],
  "note.custom": ["自定义模板", "Custom"],

  // ── 通用设置 ──
  "set.autoTranslate": ["自动翻译选中内容", "Automatically translate selection"],
  "set.autoTranslateHelp": [
    "关闭后，选中文本仅在弹窗/面板中显示「翻译」按钮，需手动点击触发。",
    "When off, selecting text only shows a manual Translate button.",
  ],
  "set.enablePopup": ["划词时显示翻译弹窗", "Show pop-up on selection"],
  "set.hidePopupTextarea": [
    "精简弹窗（隐藏译文区，仅留操作按钮）",
    "Compact pop-up (hide translation text area)",
  ],
  "set.hidePopupTextareaHelp": [
    "适合习惯在右侧栏查看译文、仅用弹窗触发朗读/加入笔记的用户。",
    "Useful if you prefer reading translations in the side panel.",
  ],
  "set.enableDict": ["单词自动使用词典服务", "Use dictionary for single words"],
  "set.enableDictHelp": [
    "选中单个单词时优先查词典（含音标/词性/例句），无结果时自动回退句子翻译。",
    "Routes single words to the dictionary service with automatic sentence fallback.",
  ],
  "set.showPlayBtn": ["显示发音与朗读按钮 🔊", "Show pronunciation & TTS buttons 🔊"],
  "set.autoPlay": ["查词时自动播放首个发音", "Auto-play pronunciation on dictionary lookup"],
  "set.enableNote": ["启用「加入笔记」动作", 'Enable "Add to note" action'],
  "set.noteInsertMode": ["加入笔记插入模式", "Note insertion mode"],
  "set.noteInsertModeHelp": [
    "所有写入前都会校验当前文档与选区，避免跨文档误写；阅读模式下自动禁用写入。",
    "Validates active document and selection before writing; disabled in Reading Mode.",
  ],
  "set.noteTemplate": ["自定义插入模板", "Custom note template"],
  "set.noteTemplateHelp": [
    "可用变量：{{raw}}、{{result}}、{{service}}、{{splitChar}}。",
    "Available placeholders: {{raw}}, {{result}}, {{service}}, {{splitChar}}.",
  ],
  "set.protectMarkdown": [
    "保护 Markdown 语法与 LaTeX 公式",
    "Protect Markdown syntax & LaTeX formulas",
  ],
  "set.protectMarkdownHelp": [
    "翻译前用占位符保护行内代码、$...$/$$...$$ 公式、链接 URL 与双链，译后精确还原。",
    "Preserves inline code, LaTeX math, links, and wikilinks during translation.",
  ],
  "set.concatKey": [
    "划词时按住 Ctrl/⌘ 临时拼接",
    "Hold Ctrl/⌘ while selecting to concatenate",
  ],
  "set.concatKeyHelp": [
    "按住修饰键划选跨段文本时自动并入当前任务并智能拼接中英文空格。",
    "Appends new selections to the current translation task.",
  ],
  "set.attachDocContext": [
    "向 LLM 附带当前文档标题与上下文",
    "Attach current document context to LLM",
  ],
  "set.attachDocContextHelp": [
    "仅发送当前文档标题与选区附近摘要，提高专业术语一致性。",
    "Sends document title and nearby excerpt to LLM engines for better terminology.",
  ],
  "set.llmStream": ["LLM 流式逐字输出", "Stream LLM translations"],
  "set.llmStreamHelp": [
    "优先使用 SSE 流式输出并 60ms 节流刷新；遇到 CORS 限制时自动无感降级为非流式。",
    "Streams tokens via SSE with automatic non-streaming fallback on CORS issues.",
  ],

  // ── 服务设置 ──
  "set.translateService": ["默认翻译服务", "Default translation service"],
  "set.translateServiceHelp": [
    "无徽标=免密钥；📍=需本地/自建服务；🗝️=需配置密钥。切换服务后，正下方将立即显示该服务的密钥与参数。",
    "No badge = free; 📍 = self-hosted; 🗝️ = API key required. Secret & parameters appear right below when selected.",
  ],
  "set.dictService": ["默认词典服务", "Default dictionary service"],
  "set.dictServiceHelp": [
    "桌面端默认有道词典，Web 端默认 Free Dictionary（带 CORS）。",
    "Defaults to Youdao on desktop and Free Dictionary on Web.",
  ],
  "set.sourceLanguage": ["默认源语言", "Source language"],
  "set.targetLanguage": ["默认目标语言", "Target language"],
  "set.fallbackServices": ["备用翻译服务链", "Fallback services"],
  "set.fallbackHelp": [
    "主服务失败时按顺序回退尝试；未配密钥的服务会自动短路跳过，拒绝授权不会触发回退。",
    "Tried in order when the primary service fails; unconfigured keys are skipped.",
  ],
  "set.disabledServices": ["停用的服务", "Disabled services"],
  "set.disabledServicesHelp": [
    "勾选的服务将从快捷下拉菜单中隐藏，也不会在备用链中触发。",
    "Hidden from quick selectors and skipped in fallback chains.",
  ],
  "set.hideUnconfiguredServices": [
    "快捷选择器隐藏未配置密钥的服务",
    "Hide unconfigured keyed services in quick selectors",
  ],
  "set.configService": [
    "配置指定服务（密钥与专属参数）",
    "Configure service (key & parameters)",
  ],
  "set.configServiceHelp": [
    "仅用于展开下方对应服务的密钥与参数表单，不会改变当前生效的默认翻译服务。",
    "Select any service to edit its key and parameters without changing your active engine.",
  ],

  // ── 各服务专属设置键 ──
  "set.googleEndpoint": ["Google 自定义镜像端点（可选）", "Google custom mirror endpoint"],
  "set.googleapiEndpoint": ["Google(API) 自定义镜像端点（可选）", "Google(API) custom mirror endpoint"],
  "set.cnkiRegex": ["CNKI 广告清理正则", "CNKI cleanup regex"],
  "set.cnkiUseSplit": ["CNKI 长文本自动分块（≤800 字）", "Split long text for CNKI (<=800 chars)"],
  "set.mymemoryEmail": ["MyMemory 邮箱（免费提额至 50k/天）", "MyMemory email (raises quota to 50k/day)"],
  "set.deeplxEndpoint": ["DeepLX JSON-RPC 端点", "DeepLX JSON-RPC endpoint"],
  "set.deeplcustomEndpoint": ["DeepLX(API) 接口地址", "DeepLX(API) endpoint"],
  "set.libretranslateEndpoint": ["LibreTranslate 地址", "LibreTranslate endpoint"],
  "set.mtranserverEndpoint": ["MTranServer 接口地址", "MTranServer endpoint"],
  "set.mtranserverV3": [
    "使用 MTranServer v3+ 语言码 (zh-Hans / zh-Hant)",
    "Use MTranServer v3+ language codes",
  ],
  "set.nllbMode": ["NLLB 后端模式", "NLLB backend mode"],
  "set.nllbApiEndpoint": ["nllb-api 地址", "nllb-api endpoint"],
  "set.nllbServeEndpoint": ["nllb-serve 地址", "nllb-serve endpoint"],
  "set.potPort": ["Pot 本地监听端口", "Pot local port"],
  "set.potPortHelp": [
    "默认 60828，将文本推送至本地 Pot 桌面软件翻译。",
    "Default 60828; sends text to local Pot desktop app.",
  ],
  "set.youdaozhiyunDomain": ["有道智云翻译领域", "Youdao Zhiyun domain"],
  "set.youdaozhiyunllmModel": ["子曰模型版本", "Youdao LLM model"],
  "set.youdaozhiyunllmEndpoint": ["子曰接口端点", "Youdao LLM endpoint"],
  "set.youdaozhiyunllmPrompt": [
    "子曰自定义指令（≤1200 字，可选）",
    "Youdao LLM prompt (optional, <=1200 chars)",
  ],
  "set.baidufieldDomain": ["百度垂直领域", "Baidu vertical domain"],
  "set.tencentRegion": ["腾讯云地域 (Region)", "Tencent region"],
  "set.tencentProjectId": ["项目 ID (ProjectId)", "Project ID"],
  "set.tencentTermRepoIDList": [
    "术语库 ID 列表（逗号分隔，可选）",
    "Terminology repo IDs (comma-separated)",
  ],
  "set.tencentSentRepoIDList": [
    "例句库 ID 列表（逗号分隔，可选）",
    "Sentence repo IDs (comma-separated)",
  ],
  "set.aliyunAction": ["阿里云接口动作 (Action)", "Aliyun action"],
  "set.aliyunScene": ["阿里云场景 (Scene)", "Aliyun scene"],
  "set.aliyunSceneHelp": [
    "通用版填 general；专业版可填 title / description / medical / finance / social 等。",
    "Use general for standard tier; title/medical/finance etc. for Pro.",
  ],
  "set.qwenmtEndpoint": ["Qwen-MT 兼容端点", "Qwen-MT endpoint"],
  "set.qwenmtModel": ["Qwen-MT 模型", "Qwen-MT model"],
  "set.qwenmtDomains": ["Qwen-MT 领域提示词（可选）", "Qwen-MT domain prompt (optional)"],
  "set.niutransEndpoint": ["小牛接口端点", "NiuTrans endpoint"],
  "set.niutransDictNo": ["术语词典库 ID (dictNo，可选)", "Terminology dictNo (optional)"],
  "set.niutransMemoryNo": ["翻译记忆库 ID (memoryNo，可选)", "Translation memoryNo (optional)"],
  "set.xftransEngine": ["讯飞翻译引擎", "iFlytek engine"],
  "set.deeplProEndpoint": ["DeepL Pro 接口端点", "DeepL Pro endpoint"],
  "set.deeplFormality": ["DeepL 正式度 (Formality)", "DeepL formality"],
  "set.microsoftRegion": ["微软资源区域 (Region，全局资源可留空)", "Microsoft region (optional)"],
  "set.llmdictService": ["LLM 词典底层引擎", "LLM dictionary backing engine"],
  "set.llmdictServiceHelp": [
    "复用对应 LLM 引擎的端点与模型生成结构化词典卡片（支持任意语种与上下文释义）。",
    "Reuses the selected LLM engine to generate structured dictionary cards.",
  ],

  // ── LLM 通用字段帮助与标签 ──
  "set.customNameHelp": [
    "用于在服务下拉与对比列中区分不同自定义模型（最多 20 字符）。",
    "Display name shown in selectors and comparison columns (max 20 chars).",
  ],
  "set.apiFormatHelp": [
    "支持 OpenAI Chat/Responses、Ollama /api/chat 或 Anthropic Messages 协议。",
    "Supports OpenAI Chat/Responses, Ollama /api/chat, or Anthropic Messages API.",
  ],
  "set.geminiEndpointHelp": [
    "包含模型名，例如 https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite",
    "Include model path, e.g. .../v1beta/models/gemini-2.5-flash-lite",
  ],
  "set.llmEndpointHelp": [
    "可直接填 Base URL（自动补全路径）或完整接口 URL。",
    "Paste a base URL (auto-completed) or full API endpoint URL.",
  ],
  "set.azureModel": ["部署名称 (Deployment)", "Deployment name"],
  "set.azureApiVersion": ["API 版本 (api-version)", "API version"],
  "set.tempHelp": [
    "范围 0–2，翻译推荐 0.1–0.5；Claude 4.7+ 等不支持温度的模型会自动省略。",
    "Range 0-2; 0.1-0.5 recommended for translation.",
  ],
  "set.claudeMaxTokens": ["最大输出 Token (max_tokens)", "Max output tokens"],
  "set.thinkingHelp": [
    "自动适配 OpenAI/OpenRouter/DeepSeek/DashScope/Claude/Gemini 思考参数；关闭可提速省 Token。",
    "Adapts reasoning parameters per provider; set Off for faster, cheaper translation.",
  ],
  "set.promptHelp": [
    "选择「使用下方自定义 Prompt」或填写非空内容时生效；支持 ${langFrom}、${langTo}、${sourceText} 占位符。",
    "Supports ${langFrom}, ${langTo}, and ${sourceText} placeholders.",
  ],
  "set.customParamsHelp": [
    "附加到请求 JSON 的额外字段（受保护字段如 model/messages 不会被覆盖）。",
    "Extra JSON fields merged into request body.",
  ],
  "set.customHeadersHelp": [
    "附加 HTTP 请求头（鉴权与 Content-Type 头受保护不会被覆盖）。",
    "Extra HTTP headers as a JSON object.",
  ],

  // ── 服务动作按钮设置 ──
  "set.testCurrentService": ["连通性测试", "Connection test"],
  "set.testCurrentServiceHelp": [
    "使用当前表单中填写的密钥与参数，立即测试上方选中的默认翻译服务。",
    "Tests the selected default translation service using live form values.",
  ],
  "set.openKeyManager": ["管理全部服务密钥", "Manage all service keys"],
  "set.openKeyManagerHelp": [
    "无需切换默认服务，即可可视化配置或用 JSON 批量管理备用服务与多引擎对比窗口的密钥（安全写入系统钥匙串）。",
    "Configure keys for any fallback or comparison service visually or via JSON without changing your default engine.",
  ],
  "set.openCustomGptRenamer": ["自定义 GPT 名称", "Custom GPT names"],

  // ── 界面设置 ──
  "set.fontSize": ["译文字号 (px)", "Translation font size (px)"],
  "set.lineHeight": ["译文行高", "Translation line height"],
  "set.reverseOrder": [
    "侧栏面板中译文在上、原文在下",
    "Show translation above source in side panel",
  ],
  "set.showSidebarRaw": ["侧栏显示原文框", "Show source text box in side panel"],
  "set.showSidebarEngine": ["侧栏显示翻译服务栏", "Show service selector in side panel"],
  "set.showSidebarLanguage": ["侧栏显示语言切换栏", "Show language selectors in side panel"],
  "set.showSidebarSettings": [
    "侧栏显示自动翻译快捷选项",
    "Show quick auto-translate toggles in side panel",
  ],
  "set.showSidebarConcat": ["侧栏显示拼接模式行", "Show concat mode controls in side panel"],
  "set.showSidebarCopy": ["侧栏显示快捷复制行", "Show quick copy buttons in side panel"],
  "set.keepPopupSize": ["记住拖拽调整后的弹窗尺寸", "Remember resized pop-up dimensions"],
  "set.keepPopupSizeHelp": [
    "仅在手动拖拽右下角手柄后保存尺寸并持久化，不会误锁短词弹窗大小。",
    "Only saves dimensions after manually dragging the resize handle.",
  ],

  // ── 高级设置 ──
  "set.stripEmptyLines": [
    "清除译文空行与 <think> 思考标签",
    "Strip empty lines and <think> tags",
  ],
  "set.disabledLanguages": [
    "自动翻译跳过的源语言",
    "Disable auto-translate for source languages",
  ],
  "set.disabledHelp": [
    "逗号分隔，支持语言码或中英文名称匹配；仅对自动划词生效，手动翻译始终执行。",
    "Comma-separated codes or names. Applies to auto-translate only.",
  ],
  "set.resultRegex": ["译文清理正则表达式", "Result cleanup regex"],
  "set.regexHelp": [
    "全局移除匹配的冗余片段，留空禁用；内置安全长度与语法保护防止卡死。",
    "Global regex stripped from results. Leave empty to disable.",
  ],
  "set.splitChar": ["原文/译文分隔标记", "Source/translation delimiter"],
  "set.splitCharHelp": [
    "用于去套娃清洗已包含旧译文的选区文本，以及自定义笔记模板变量 {{splitChar}}。",
    "Strips nested old translations wrapped by this delimiter.",
  ],
  "set.extraServices": [
    "独立对比窗口默认并发服务",
    "Default services for standalone comparison view",
  ],
  "set.cacheSize": ["长效缓存容量（条）", "Long-term cache capacity"],
  "set.cacheTtlDays": ["缓存保留时长（天）", "Cache retention (days)"],
  "set.historySize": ["翻译历史最大条数", "Translation history limit"],
  "set.hotkeyTranslate": ["快捷键：翻译当前选区", "Hotkey: Translate selection"],
  "set.hotkeyHelp": [
    "留空不绑定。支持 Mod/Ctrl/Alt/Shift 组合（如 Alt-Shift-t），自动通过宿主 matchesShortcut 检测冲突。",
    "Leave empty to disable. Example: Alt-Shift-t. Checks host shortcut conflicts.",
  ],
  "set.hotkeyPanel": ["快捷键：打开墨译侧栏", "Hotkey: Open InkTrans panel"],
  "set.hotkeyStandalone": [
    "快捷键：打开墨译多引擎对比窗口",
    "Hotkey: Open InkTrans multi-engine comparison",
  ],
  "set.clearCacheAndHistory": ["缓存与历史维护", "Cache & history maintenance"],
  "set.openSettingsCenter": ["墨译 · 统一设置中心", "InkTrans Settings Center"],
  "btn.openSettingsCenter": ["打开墨译设置中心 ⚙️", "Open InkTrans Settings ⚙️"],
  "set.openSettingsCenterHelp": [
    "全部配置（48 引擎与密钥、防打扰划词触发、长效缓存管理、外观字号与快捷键）均已整合至墨译分标签设置中心，支持「应用」不关窗与未保存改动提醒。",
    "All settings (48 engines & keys, selection triggers, long-term cache, UI & shortcuts) are unified in InkTrans's tabbed Settings Center with Apply-without-closing and unsaved-changes protection.",
  ],
  "set.supportAuthor": ["支持墨译 (InkTrans)", "Support InkTrans"],
  "set.supportAuthorHelp": [
    "墨译完全免费开源、纯本地运行且无广告，欢迎请作者喝杯咖啡或给项目点个 Star。",
    "InkTrans is free, open-source, local-only, and ad-free. Buy the author a coffee or star the repo.",
  ],

  // ── 通用按钮与控件 ──
  "btn.translate": ["翻译", "Translate"],
  "btn.translating": ["翻译中…", "Translating…"],
  "btn.retry": ["重试", "Retry"],
  "btn.retranslate": ["重新翻译", "Re-translate"],
  "btn.cancel": ["取消", "Cancel"],
  "btn.copy": ["复制", "Copy"],
  "btn.copyRaw": ["复制原文", "Copy source"],
  "btn.copyResult": ["复制译文", "Copy translation"],
  "btn.copyBoth": ["复制双语", "Copy both"],
  "btn.copyBilingual": ["复制双语", "Copy bilingual"],
  "btn.addToNote": ["加入笔记", "Add to note"],
  "btn.replaceNote": ["替换原文", "Replace selection"],
  "btn.adopt": ["采纳", "Adopt"],
  "btn.speak": ["朗读", "Speak"],
  "btn.playAudio": ["播放发音", "Play pronunciation"],
  "btn.stopAudio": ["停止朗读", "Stop audio"],
  "btn.pin": ["固定弹窗", "Pin pop-up"],
  "btn.unpin": ["取消固定", "Unpin"],
  "btn.bySentence": ["逐句", "By sentence"],
  "btn.toggleRaw": ["展开/折叠原文", "Toggle source text"],
  "btn.collapseRaw": ["折叠原文", "Collapse source"],
  "btn.expandRaw": ["展开原文", "Expand source"],
  "btn.editResult": ["编辑译文", "Edit translation"],
  "btn.viewResult": ["富文本预览", "Rich view"],
  "btn.openPanel": ["在墨译侧栏打开", "Open in InkTrans panel"],
  "btn.openStandalone": ["多引擎对比", "Compare engines"],
  "btn.openSettings": ["插件设置", "Settings"],
  "btn.openSettingsTip": ["打开墨译设置", "Open InkTrans settings"],
  "btn.support": ["支持与赞助", "Support & Sponsor"],
  "btn.supportTip": ["支持与赞助 ☕", "Support & Sponsor ☕"],
  "btn.supportAuthor": ["支持与赞助 ☕", "Support & Sponsor ☕"],
  "btn.more": ["更多操作", "More actions"],
  "btn.moreActions": ["更多操作", "More actions"],
  "btn.swapLang": ["交换源/目标语言", "Swap languages"],
  "btn.clear": ["清空", "Clear"],
  "btn.close": ["关闭", "Close"],
  "btn.save": ["保存", "Save"],
  "btn.import": ["导入", "Import"],
  "btn.export": ["导出", "Export"],
  "btn.reset": ["重置", "Reset"],
  "btn.addColumn": ["添加对比列", "Add engine column"],
  "btn.removeColumn": ["移除列", "Remove column"],
  "btn.pullSelection": ["拉取选区", "Pull selection"],
  "btn.concat": ["拼接模式", "Concat mode"],
  "btn.history": ["历史记录", "History"],
  "btn.testService": ["测试当前默认服务", "Test active service"],
  "btn.testing": ["测试中…", "Testing…"],
  "btn.testingService": ["正在测试 {service}…", "Testing {service}…"],
  "btn.openKeyManager": ["配置/批量管理其他服务密钥", "Manage All Service Keys"],
  "btn.openCustomGptRenamer": ["重命名自定义 GPT 1–3", "Rename Custom GPT 1–3"],
  "btn.clearCacheAndHistory": ["清空全部缓存与翻译历史", "Clear all cache & history"],
  "btn.clearing": ["清空中…", "Clearing…"],
  "btn.translateDoc": ["翻译文档", "Translate document"],
  "btn.start": ["开始翻译", "Start translation"],
  "btn.done": ["完成", "Done"],
  "btn.delete": ["删除", "Delete"],
  "btn.switchService": ["切换服务", "Switch service"],

  // ── 弹窗渐进抽屉与 ⋯ 菜单 ──
  "popup.more": ["更多", "More"],
  "popup.moreActions": ["更多操作", "More actions"],
  "popup.drawerToggle": ["展开/收起引擎与语言", "Toggle engine & language controls"],
  "popup.toggleDrawer": ["切换引擎与语言", "Switch engine & language"],
  "popup.expandControls": ["展开引擎与语言切换", "Show engine & language controls"],
  "popup.collapseControls": ["收起引擎与语言切换", "Hide engine & language controls"],
  "popup.selectService": ["切换翻译服务", "Switch translation service"],
  "popup.selectTargetLang": ["切换目标语言", "Switch target language"],
  "popup.sourceText": ["原文", "Source"],
  "popup.rawPlaceholder": [
    "编辑原文后按 Ctrl/⌘+Enter 立即重译",
    "Edit source text, press Ctrl/⌘+Enter to translate",
  ],
  "popup.resizeHint": ["拖拽调整弹窗大小", "Drag to resize popup"],
  "popup.menu.copyBoth": ["复制双语（原文 + 译文）", "Copy bilingual (source + result)"],
  "popup.menu.copyRaw": ["复制原文", "Copy source text"],
  "popup.menu.bySentence": ["逐句对照翻译", "Translate by sentence"],
  "popup.menu.toggleRaw": ["编辑原文", "Edit source text"],
  "popup.menu.retry": ["重新翻译（跳过缓存）", "Re-translate (skip cache)"],
  "popup.menu.openPanel": ["在墨译侧栏打开", "Open in InkTrans panel"],
  "popup.menu.openStandalone": ["多引擎并排对比", "Compare across engines"],
  "popup.menu.settings": ["打开墨译设置 ⚙️", "Open InkTrans settings ⚙️"],
  "popup.menu.support": ["支持与赞助 ☕", "Support & Sponsor ☕"],

  // ── 独立视图工具栏 ──
  "standalone.settings": ["设置", "Settings"],
  "standalone.support": ["赞助", "Support"],

  // ── 命令面板与右键菜单 ──
  "cmd.translateSelection": ["翻译选中文本", "Translate selection"],
  "cmd.translate-selection": ["翻译选中内容", "Translate selection"],
  "cmd.translateSentence": ["逐句对照翻译选中文本", "Translate selection sentence by sentence"],
  "cmd.translate-sentences": ["逐句翻译", "Translate sentence by sentence"],
  "cmd.openPanel": ["打开墨译侧栏面板", "Open InkTrans side panel"],
  "cmd.open-panel": ["打开墨译侧栏", "Open InkTrans side panel"],
  "cmd.openStandalone": ["打开墨译多引擎对比窗口", "Open InkTrans multi-engine comparison view"],
  "cmd.open-standalone": ["打开墨译多引擎对比窗口", "Open InkTrans multi-engine comparison view"],
  "cmd.toggleAuto": ["切换自动划词翻译", "Toggle auto-translate on selection"],
  "cmd.togglePopup": ["切换划词翻译弹窗", "Toggle selection pop-up"],
  "cmd.toggleDict": ["切换单词词典模式", "Toggle single-word dictionary"],
  "cmd.toggleConcat": ["切换拼接模式", "Toggle concatenation mode"],
  "cmd.toggle-concat": ["切换拼接模式", "Toggle concat mode"],
  "cmd.switchService": ["快速切换翻译服务", "Quick switch translation service"],
  "cmd.pick-service": ["切换翻译服务", "Switch translation service"],
  "cmd.switchTargetLang": ["快速切换目标语言", "Quick switch target language"],
  "cmd.pick-target-language": ["切换目标语言", "Switch target language"],
  "cmd.switchDictService": ["快速切换词典服务", "Quick switch dictionary service"],
  "cmd.speakSelection": ["朗读选中文本或译文", "Speak selection or translation"],
  "cmd.speak": ["朗读", "Speak pronunciation or text"],
  "cmd.stopAudio": ["停止当前语音播放", "Stop audio playback"],
  "cmd.addToNote": ["将当前译文加入笔记", "Add current translation to note"],
  "cmd.add-to-note": ["加入笔记", "Add translation to note"],
  "cmd.swap-languages": ["交换语言", "Swap source and target languages"],
  "cmd.search-history": ["搜索翻译历史", "Search translation history"],
  "cmd.quick-actions": ["墨译快捷操作", "InkTrans: Quick actions"],
  "cmd.translateCurrentDoc": ["翻译当前文档…", "Translate current document…"],
  "cmd.translate-document": ["翻译当前文档", "Translate current document"],
  "cmd.translateDocBilingual": ["整篇翻译当前文档（双语对照）", "Translate document (bilingual)"],
  "cmd.translateDocNewFile": ["整篇翻译当前文档为新文件", "Translate document to new file"],
  "cmd.openHistory": ["浏览翻译历史", "Browse translation history"],
  "cmd.openKeyManager": ["打开密钥 JSON 批量管理", "Open bulk key JSON manager"],
  "cmd.manage-keys": ["批量管理密钥", "Manage API keys (JSON)"],
  "cmd.openCustomGptRenamer": ["重命名自定义 GPT 槽位", "Rename custom GPT slots"],
  "cmd.clearCache": ["清空翻译缓存", "Clear translation cache"],
  "cmd.clear-cache": ["清空缓存", "Clear translation cache"],
  "cmd.clearHistory": ["清空翻译历史", "Clear translation history"],
  "cmd.openSettings": ["打开墨译设置", "Open InkTrans settings"],
  "cmd.open-settings": ["打开墨译设置", "Open InkTrans settings"],
  "cmd.openSupport": ["支持与赞助 ☕", "Support & Sponsor ☕"],
  "cmd.open-support": ["支持与赞助 ☕", "Support & Sponsor ☕"],
  "menu.translate": ["翻译选中内容", "Translate selection"],
  "menu.translateSelection": ["翻译选中内容", "Translate selection"],
  "menu.translateSentence": ["逐句翻译选中内容", "Translate by sentence"],
  "menu.translateSentences": ["逐句翻译", "Translate sentence by sentence"],
  "menu.addToNote": ["加入笔记", "Add to note"],
  "menu.openPanel": ["打开墨译面板", "Open InkTrans panel"],
  "menu.translateDocument": ["翻译当前文档", "Translate current document"],
  "menu.fileTranslate": ["翻译此文档…", "Translate this document…"],

  // ── QuickPick 快捷菜单 ──
  "qp.actionsTitle": ["墨译快捷菜单", "InkTrans Quick Actions"],
  "qp.actionsPh": ["选择或搜索墨译快捷操作…", "Select or search an InkTrans action…"],
  "qp.openSettings": ["打开插件设置 ⚙️", "Open InkTrans settings ⚙️"],
  "qp.actSettingsDesc": [
    "一键打开墨译完整设置与服务密钥配置",
    "Open full InkTrans settings & service API key config",
  ],
  "qp.openSupport": ["支持与赞助 ☕", "Support & Sponsor ☕"],
  "qp.actSupportDesc": [
    "开源免费，请作者喝杯咖啡或前往 GitHub 反馈",
    "Free & open-source · Buy a coffee or visit GitHub",
  ],

  // ── 赞助与支持浮卡 ──
  "support.title": ["支持墨译 (InkTrans)", "Support InkTrans"],
  "support.intro": [
    "墨译 (InkTrans) 免费开源、纯本地运行、无广告。如果它为你的阅读与笔记省下了时间，欢迎请作者喝杯咖啡。",
    "InkTrans is free, open-source, local-only, and ad-free. If it saves you time while reading and writing, consider buying me a coffee.",
  ],
  "support.introLine1": [
    "墨译 (InkTrans) 免费开源、纯本地运行、无广告。",
    "InkTrans is free, open-source, local-only, and ad-free.",
  ],
  "support.introLine2": [
    "如果它为你的阅读与笔记省下了时间，欢迎请作者喝杯咖啡。",
    "If it saves you time while reading and writing, consider buying me a coffee.",
  ],
  "support.thankedBadge": [
    "感谢你的支持 ❤️ 你的鼓励是墨译持续打磨的动力",
    "Thank you for supporting InkTrans ❤️ Your kindness keeps it growing",
  ],
  "support.sponsorGroup": ["请作者喝杯咖啡", "Buy me a coffee"],
  "support.wechat": ["微信赞赏", "WeChat Pay"],
  "support.alipay": ["支付宝", "Alipay"],
  "support.tabWechat": ["微信赞赏", "WeChat"],
  "support.tabAlipay": ["支付宝", "Alipay"],
  "support.tabKofi": ["Ko-fi", "Ko-fi"],
  "support.wechatHint": ["打开微信扫一扫赞赏", "Scan with WeChat to tip"],
  "support.alipayHint": ["打开支付宝扫一扫支持", "Scan with Alipay to tip"],
  "support.qrAltWechat": ["微信赞赏码", "WeChat reward QR code"],
  "support.qrAltAlipay": ["支付宝收款码", "Alipay QR code"],
  "support.kofiTitle": ["在 Ko-fi 上请喝咖啡", "Support on Ko-fi"],
  "support.kofiDesc": [
    "支持 PayPal 与国际银行卡，零平台抽成",
    "Supports PayPal & international cards · 0% platform fee",
  ],
  "support.kofiAction": ["前往 Ko-fi", "Open Ko-fi"],
  "support.kofiCta": ["前往 Ko-fi 支持 ↗", "Support on Ko-fi ↗"],
  "support.altOverseas": [
    "身在海外？通过 Ko-fi（PayPal / 银行卡）支持",
    "Outside China? Support via Ko-fi (PayPal / Card)",
  ],
  "support.altChina": ["使用微信或支付宝赞赏", "Using WeChat Pay or Alipay?"],
  "support.alreadyBtn": ["我已支持", "I've supported"],
  "support.alreadyDone": ["感谢你的支持 ❤️", "Thanks for your support ❤️"],
  "support.supportedDone": ["感谢支持", "Thank you"],
  "support.thanksNotice": [
    "感谢你的支持 ❤️ 祝阅读与笔记愉快",
    "Thank you for supporting InkTrans ❤️ Happy reading & note-taking",
  ],
  "support.thanksToast": [
    "感谢你的支持，祝阅读与笔记愉快",
    "Thank you for supporting InkTrans!",
  ],
  "support.github": ["GitHub 仓库（Star / 反馈 Issue）", "GitHub (Star / Issues)"],
  "support.githubTitle": ["GitHub 仓库（Star / 反馈 Issue）", "GitHub (Star / Issues)"],
  "support.githubShort": ["GitHub", "GitHub"],
  "support.email": ["邮件反馈", "Email feedback"],
  "support.emailShort": ["邮件反馈", "Email"],
  "support.localNote": [
    "纯本地运行 · 零广告 · 永久免费开源",
    "Local-only · Ad-free · Free & open-source",
  ],

  // ── 弹窗 / 面板 / 独立窗口文案 ──
  "ui.rawPlaceholder": [
    "输入或划选待翻译文本（Ctrl+Enter 翻译）…",
    "Enter or select text to translate (Ctrl+Enter)…",
  ],
  "ui.resultPlaceholder": ["译文将显示在此处…", "Translation will appear here…"],
  "ui.searchHistoryPlaceholder": ["搜索翻译历史…", "Search translation history…"],
  "ui.selectServicePlaceholder": ["选择翻译服务…", "Select a translation service…"],
  "ui.selectLangPlaceholder": ["选择语言…", "Select a language…"],
  "ui.loading": ["正在翻译…", "Translating…"],
  "ui.streaming": ["正在生成译文…", "Streaming translation…"],
  "ui.waiting": ["点击「翻译」开始", "Click Translate to run"],
  "ui.idle": ["在编辑器中划选文本，或直接在此输入", "Select text in the editor or type here"],
  "ui.cached": ["缓存", "Cached"],
  "ui.fallbackBadge": ["已回退至 {service}", "Fallback: {service}"],
  "ui.detectedLang": ["检测到 {lang}", "Detected: {lang}"],
  "ui.readingMode": ["阅读模式（只读）", "Reading Mode (read-only)"],
  "ui.concatActive": ["拼接中（新选区将追加到原文）", "Concat active (new selections append)"],
  "ui.concatHint": ["按住 Ctrl/⌘ 划词可临时拼接", "Hold Ctrl/⌘ while selecting to concat"],
  "ui.emptySelection": ["请先选中文本或输入待翻译内容", "Select or enter text to translate"],
  "ui.noHistory": ["暂无翻译历史", "No translation history yet"],
  "ui.historyCount": ["共 {count} 条历史", "{count} history items"],
  "ui.charsCount": ["{count} 字符", "{count} chars"],
  "ui.columns": ["对比引擎", "Engines"],
  "ui.dictPhonetics": ["音标与发音", "Phonetics"],
  "ui.dictMeanings": ["释义", "Definitions"],
  "ui.dictForms": ["词形变化", "Word forms"],
  "ui.dictSynonyms": ["同义词", "Synonyms"],
  "ui.dictPhrases": ["常用短语", "Phrases"],
  "ui.dictExamples": ["双语例句", "Examples"],
  "ui.bySentenceMode": ["逐句对照", "Sentence-by-sentence"],
  "ui.sentenceProgress": ["已完成 {done}/{total} 句", "{done}/{total} sentences"],
  "ui.skippedDisabled": ["源语言在自动跳过列表中", "Source language is skipped for auto-translate"],
  "ui.resizeTip": ["拖动调整大小（双击复位）", "Drag to resize (double-click to reset)"],

  // ── 对话框文案 ──
  "dialog.keyManager.title": ["密钥 JSON 批量管理", "Bulk Key JSON Manager"],
  "dialog.keyManager.desc": [
    "可直接编辑下方 JSON 一次性导入/更新多个服务的密钥（键名为服务 ID，空串表示清除；每个密钥将分别安全写入系统钥匙串）。",
    "Edit the JSON below to batch import/update service keys (key = service ID, empty string clears it; each key is stored securely in the OS keyring).",
  ],
  "dialog.keyManager.placeholder": [
    '{\n  "chatgpt": "sk-...",\n  "deeplfree": "xxx:fx"\n}',
    '{\n  "chatgpt": "sk-...",\n  "deeplfree": "xxx:fx"\n}',
  ],
  "dialog.keyManager.saved": ["已保存 {count} 项密钥配置", "Saved {count} secret key(s)"],
  "dialog.keyManager.invalid": ["JSON 格式无效：{error}", "Invalid JSON: {error}"],

  "dialog.customGpt.title": ["重命名自定义 GPT 槽位", "Rename Custom GPT Slots"],
  "dialog.customGpt.desc": [
    "为自定义 GPT 1–3 设置便于辨识的显示名称（最多 20 字符，留空恢复默认名）。",
    "Set recognizable display names for Custom GPT 1–3 (max 20 chars; leave empty for default).",
  ],
  "dialog.customGpt.saved": ["已更新自定义 GPT 名称", "Custom GPT names updated"],

  "dialog.docTranslate.title": ["整篇文档翻译", "Full Document Translation"],
  "dialog.docTranslate.desc": [
    "自动跳过 YAML Frontmatter 与代码块，保留标题层级并保护 Markdown/LaTeX 语法。",
    "Skips YAML frontmatter and code blocks while preserving headings and Markdown/LaTeX syntax.",
  ],
  "dialog.docTranslate.modeLabel": ["输出方式", "Output mode"],
  "dialog.docTranslate.modeBilingual": ["双语对照副本（原文 + 引用译文）", "Bilingual copy (source + blockquote)"],
  "dialog.docTranslate.modePure": ["纯译文副本（仅保留译文）", "Translated-only copy"],
  "dialog.docTranslate.modeReplace": ["直接覆盖当前文档（纯译文）", "Replace current document in place"],
  "dialog.docTranslate.modeBilingualInPlace": ["在当前文档内插入双语译文", "Insert bilingual translations in place"],
  "dialog.docTranslate.progress": ["正在翻译块 {completed}/{total} ({percent}%)…", "Translating block {completed}/{total} ({percent}%)…"],
  "dialog.docTranslate.done": [
    "文档翻译完成：成功 {translated} 块，失败 {failed} 块",
    "Document translated: {translated} succeeded, {failed} failed",
  ],

  "dialog.history.title": ["翻译历史", "Translation History"],
  "dialog.history.clear": ["清空历史", "Clear history"],
  "dialog.history.delete": ["删除该条", "Delete item"],

  // ── 通知与反馈消息 ──
  "msg.copied": ["已复制到剪贴板", "Copied to clipboard"],
  "msg.noteInserted": ["已将译文加入笔记", "Translation added to note"],
  "msg.noteReplaced": ["已用译文替换选中原文", "Selection replaced with translation"],
  "msg.cleared": ["已清空翻译缓存与历史记录", "Translation cache and history cleared"],
  "msg.cacheCleared": ["已清空翻译缓存", "Translation cache cleared"],
  "msg.historyCleared": ["已清空翻译历史", "Translation history cleared"],
  "msg.serviceSwitched": ["已切换翻译服务为 {service}", "Switched service to {service}"],
  "msg.langSwitched": ["已切换目标语言为 {lang}", "Switched target language to {lang}"],
  "msg.autoOn": ["已开启自动划词翻译", "Auto-translate enabled"],
  "msg.autoOff": ["已关闭自动划词翻译", "Auto-translate disabled"],
  "msg.concatOn": ["已开启拼接模式", "Concat mode enabled"],
  "msg.concatOff": ["已关闭拼接模式", "Concat mode disabled"],
  "msg.saved": ["已保存", "Saved"],
  "msg.docTranslated": ["已生成译文文档：{path}", "Created translated document: {path}"],
  "msg.testOk": ["测试成功 ({ms}ms)：{sample}", "Success ({ms}ms): {sample}"],
  "msg.testFail": ["测试失败 ({ms}ms)：{error}", "Failed ({ms}ms): {error}"],
  "msg.openSettingsFallback": [
    "请在 Morz「设置 → 插件 → 墨译 (InkTrans)」中配置服务与密钥",
    "Open Morz Settings → Plugins → InkTrans to configure services",
  ],

  // ── 错误提示 ──
  "err.empty": ["译文为空", "Empty translation result"],
  "err.noSelection": ["当前未选中任何文本", "No text selected"],
  "err.noDict": ["词典未查到结果", "No dictionary entry found"],
  "err.noService": [
    "没有可用的翻译服务，请检查停用列表或密钥配置",
    "No available translation service. Check disabled services or API keys.",
  ],
  "err.noServiceId": ["未指定测试服务", "No service selected"],
  "err.unconfigured": [
    "服务「{service}」尚未配置密钥，已自动跳过",
    'Service "{service}" requires an API key and was skipped',
  ],
  "err.allUnconfigured": [
    "所选翻译服务及备用服务均未配置密钥，请在插件设置中填写 API Key 或切换免密钥服务",
    "Selected service and fallbacks are missing API keys. Configure a key in settings or switch to a free service.",
  ],
  "err.invalidSecret": ["密钥格式无效或未配置", "Invalid or missing secret"],
  "err.allSentencesFailed": ["全部句子翻译失败", "All sentences failed to translate"],
  "err.permissionDenied": ["已取消或拒绝网络访问授权", "Network access was denied or cancelled"],
  "err.networkCors": [
    "无法访问自定义域名 {host}（可能受 CORS 限制或服务不可达）。请开启服务端 CORS 或将该域名加入 manifest.json 的 network 白名单。",
    "Failed to reach custom host {host} (CORS blocked or unreachable). Enable CORS on the server or add it to manifest.json network whitelist.",
  ],
  "err.networkFailed": ["网络请求失败：{error}", "Network request failed: {error}"],
  "err.invalidJson": ["接口返回了非 JSON 数据", "Response was not valid JSON"],
  "err.streamFallback": ["流式连接不可用，已自动回退普通请求", "Streaming unavailable; fell back to standard request"],
  "err.audioUnsupported": ["当前环境不支持音频播放", "Audio playback is not supported in this environment"],
  "err.httpAudioCsp": [
    "安全策略限制直接播放 HTTP 音频，请通过音频代理加载",
    "HTTP audio requires bytes proxy due to CSP",
  ],
  "err.ttsUnsupported": ["当前环境不支持系统语音朗读", "Speech synthesis is not supported"],
  "err.ttsFailed": ["语音朗读失败", "Speech synthesis failed"],
  "err.readingModeReadonly": ["阅读模式下无法写入笔记，请先切换到编辑模式", "Cannot write to note in Reading Mode"],
  "err.docChanged": ["当前文档或选区已变化，已中止写入以防误改", "Document or selection changed; insertion aborted"],
  "err.noRange": ["找不到对应的编辑器选区位置，请重新划选", "Original editor selection range is unavailable"],
  "err.attachmentUnsupported": [
    "暂不支持在 PDF/附件预览中直接划词，请复制文本到翻译面板",
    "Direct selection in PDF/attachment previews is unsupported; paste into the side panel",
  ],
  "set.mergeLineBreaks": ["自动合并 PDF 句中硬换行", "Auto-join soft line breaks from PDFs"],
  "set.mergeLineBreaksHelp": [
    "自动合并从 PDF 复制英文时残留在句中的单个换行并修复断词连字符（保留段落空行、列表、标题与代码块）。",
    "Joins stray single line breaks and fixes hyphenation from copied PDF text while preserving paragraphs, lists, headings, and code blocks.",
  ],
  "set.secondTargetLanguage": ["第二目标语言（同语自动互译）", "Secondary target (auto-reverse)"],
  "set.secondTargetLanguageHelp": [
    "当源语言为自动检测且检测到原文与默认目标语言相同时（如默认译中文却选中了中文），自动改译为此语言。",
    "When source is auto-detect and matches the target language, automatically translate into this secondary language instead.",
  ],
  "lang.none": ["关闭（不自动切换）", "Off (do not auto-switch)"],
  "btn.exportHistory": ["导出笔记", "Export"],
  "btn.exportHistoryTip": ["将当前历史记录导出为 Markdown 笔记", "Export translation history as a Markdown note"],
  "msg.historyExported": ["已导出 {count} 条记录至 {path}", "Exported {count} entries to {path}"],
  "msg.skipImage": ["选中内容为图片或媒体嵌入，无需翻译", "Selected content is an image or media embed"],
  "msg.skipMath": ["选中内容为纯数学公式，无需翻译", "Selected content is a math formula"],
  "msg.skipUrl": ["选中内容为链接或文件路径，无需翻译", "Selected content is a URL or file path"],
  "msg.skipWikilink": ["选中内容为内部双链引用，无需翻译", "Selected content is an internal link reference"],
  "msg.skipNonText": ["选中内容不含可翻译文本", "Selection has no translatable text"],
  "err.noTestAction": ["测试功能尚未就绪", "Test handler is not available"],
  "err.cancelled": ["翻译已取消", "Translation cancelled"],
  "err.unknown": ["未知错误", "Unknown error"],
};

const VAR_TOKEN_RE = /(?<![${])\{([A-Za-z0-9_]+)\}(?!\})/g;

function hasTemplateVars(str) {
  VAR_TOKEN_RE.lastIndex = 0;
  return VAR_TOKEN_RE.test(str);
}

function interpolate(template, vars) {
  return template.replace(VAR_TOKEN_RE, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null
      ? String(vars[name])
      : match
  );
}

/**
 * 创建动态双语 i18n 实例：每次调用动态读取 ctx?.i18n?.language?.()。
 * `t(key, varsOrFallback)`：
 * - 第二个参数为 string 时作为缺键回退文本；
 * - 第二个参数为 plain object 时替换模板中的 `{var}` 占位符。
 */
export function createI18n(ctx) {
  const lang = () => {
    try {
      const v = ctx?.i18n?.language?.();
      if (typeof v === "string" && v.trim()) return v.trim();
    } catch {
      // 忽略宿主 i18n 访问异常
    }
    if (typeof navigator !== "undefined" && typeof navigator.language === "string" && navigator.language.trim()) {
      return navigator.language.trim();
    }
    return "zh";
  };

  const isZh = () => lang().toLowerCase().startsWith("zh");

  const t = (key, varsOrFallback) => {
    const k = String(key ?? "");
    const entry = Object.prototype.hasOwnProperty.call(DICT, k) ? DICT[k] : null;
    const isVarsObj = Boolean(varsOrFallback && typeof varsOrFallback === "object" && !Array.isArray(varsOrFallback));

    if (!entry) {
      if (typeof varsOrFallback === "string") return varsOrFallback;
      return k;
    }

    const template = isZh() ? entry[0] : entry[1];
    if (isVarsObj) {
      return interpolate(template, varsOrFallback);
    }

    // 若词条包含 {var} 变量但调用方未传 vars 对象，回退到调用方 fallback/key 避免裸露 "{var}"
    if (hasTemplateVars(template)) {
      return typeof varsOrFallback === "string" ? varsOrFallback : k;
    }

    return template;
  };

  return { lang, isZh, t };
}
