// 长期持久化分层翻译缓存引擎（16 桶哈希分片 + 价值感知淘汰 + 滑动过期 + 语种/大小写规范化复用）
// 设计目标：
// 1. 长期保存而非临时内存缓存：默认容量 2000 条（上限 20000）、默认滑动过期 90 天（支持永久保留）；
// 2. 低主线程开销（严守 Morz 400ms Watchdog）：按 FNV-1a 哈希分为 16 个分片桶，单次写入仅落盘 1 个脏桶；
// 3. 最大化节省付费 API 额度：淘汰时综合考量最近访问、复用频次（对数加权）与引擎成本（付费云/LLM 优先保留）；
// 4. 高命中率零误判：统一空白/Unicode NFC 规范化、auto ↔ 实测源语双向桥接、词典首字母大写自动回退小写（保护全大写缩写）；
// 5. 透明迁移：自动兼容并无损迁移 v1.0–v2.3 的单体 translation_cache 数组，支持 JSON 导入导出与统计观测。
// 纯标准 Web / ES2022 ESM，无 Node 模块，无动态代码执行。

export const LEGACY_CACHE_STORAGE_KEY = "translation_cache";
export const CACHE_META_STORAGE_KEY = "cache_v2_meta";
export const CACHE_BUCKET_PREFIX = "cache_v2_b";
export const CACHE_BUCKET_COUNT = 16;
export const CACHE_SCHEMA_VERSION = 2;

const DEFAULT_MAX_SIZE = 2000;
const DEFAULT_TTL_DAYS = 90;
const DAY_MS = 86_400_000;
const MAX_SINGLE_ENTRY_CHARS = 65_536;
const PERSIST_DEBOUNCE_MS = 550;

function fnv1aHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function getBucketIndex(key) {
  return fnv1aHash(String(key || "")) % CACHE_BUCKET_COUNT;
}

function getBucketStorageKey(index) {
  return `${CACHE_BUCKET_PREFIX}${String(index).padStart(2, "0")}`;
}

/**
 * 规范化待查缓存文本：消除复制/换行/全角差异导致的无谓未命中，同时不破坏代码块或多行结构。
 */
export function normalizeCacheText(raw) {
  let s = String(raw ?? "");
  if (!s) return "";
  try {
    s = s.normalize("NFC");
  } catch {
    // 旧环境忽略 normalize
  }
  s = s.replace(/\r\n?/g, "\n").trim();
  // 多行保留段落与缩进仅清行尾空白；单行非代码文本合并连续空格/制表符
  if (s.includes("\n")) {
    s = s
      .split("\n")
      .map((line) => line.replace(/[ \t]+$/g, ""))
      .join("\n");
  } else if (!s.includes("`")) {
    s = s.replace(/[ \t]{2,}/g, " ");
  }
  return s;
}

/**
 * 判断单词是否为句首首字母大写形态（如 "Significant"），排除全大写缩写（如 "API"、"US"、"DNA"）。
 */
export function getDictLowercaseFallback(word) {
  const s = String(word ?? "").trim();
  if (s.length < 2) return null;
  if (/^[A-Z][a-z]+(?:-[a-z]+)*$/.test(s)) {
    return s.toLowerCase();
  }
  return null;
}

export function buildCacheKey({ service, isDict, from, to, fp, normRaw }) {
  return `${service}\u0000${isDict ? "D" : "S"}\u0000${from}\u0000${to}\u0000${fp}\u0000${normRaw}`;
}

function buildAliasKey({ service, isDict, detectedFrom, to, fp, normRaw }) {
  return `${service}\u0000${isDict ? "D" : "S"}\u0000${detectedFrom}\u0000${to}\u0000${fp}\u0000${normRaw}`;
}

function parseLegacyKey(key) {
  const parts = String(key || "").split("\u0000");
  if (parts.length < 6) return null;
  const service = parts[0];
  const isDict = parts[1] === "D";
  const from = parts[2];
  const to = parts[3];
  const fp = parts[4];
  const raw = parts.slice(5).join("\u0000");
  if (!service || !to || !raw) return null;
  return { service, isDict, from, to, fp, raw };
}

function normalizeLangForCompare(code, normalizeLangCode) {
  const s = String(code || "").trim();
  if (!s) return "";
  if (s.toLowerCase() === "auto") return "auto";
  if (typeof normalizeLangCode === "function") {
    try {
      return String(normalizeLangCode(s) || s).toLowerCase();
    } catch {
      return s.toLowerCase();
    }
  }
  return s.toLowerCase();
}

function sameSourceLang(a, b, normalizeLangCode) {
  const na = normalizeLangForCompare(a, normalizeLangCode);
  const nb = normalizeLangForCompare(b, normalizeLangCode);
  if (!na || !nb || na === "auto" || nb === "auto") return false;
  if (na === nb) return true;
  // 主语种一致（例如 en-US 与 en）
  const pa = na.split("-")[0];
  const pb = nb.split("-")[0];
  return Boolean(pa && pb && pa === pb && (na === pa || nb === pb));
}

function estimateEntryBytes(entry) {
  if (!entry) return 0;
  let bytes = (entry.k ? entry.k.length : 0) * 2 + (entry.text ? entry.text.length : 0) * 2 + 120;
  if (entry.dict) {
    try {
      bytes += JSON.stringify(entry.dict).length * 2;
    } catch {
      bytes += 512;
    }
  }
  return bytes;
}

function createDefaultStats(now = 0) {
  return {
    totalHits: 0,
    totalSavedChars: 0,
    paidHits: 0,
    paidSavedChars: 0,
    lastUpdatedAt: now,
  };
}

function normalizeStats(raw) {
  const base = createDefaultStats(0);
  if (!raw || typeof raw !== "object") return base;
  return {
    totalHits: Math.max(0, Math.floor(Number(raw.totalHits) || 0)),
    totalSavedChars: Math.max(0, Math.floor(Number(raw.totalSavedChars) || 0)),
    paidHits: Math.max(0, Math.floor(Number(raw.paidHits) || 0)),
    paidSavedChars: Math.max(0, Math.floor(Number(raw.paidSavedChars) || 0)),
    lastUpdatedAt: Math.max(0, Number(raw.lastUpdatedAt) || 0),
  };
}

function computeRetentionScore(entry) {
  const lastAccess = Number(entry.lastAccessAt) || Number(entry.createdAt) || 0;
  const hits = Math.max(0, Number(entry.hitCount) || 0);
  // 频次对数保护：每翻倍命中延长约 21 天留存权重，封顶 180 天
  const freqBonus = Math.min(180, Math.log2(1 + hits) * 21) * DAY_MS;
  // 成本保护：付费 API/LLM (+45天) > 自建服务 (+15天) > 免密服务 (0)
  const tier = Number(entry.tier) || 0;
  const costBonus = tier >= 2 ? 45 * DAY_MS : tier === 1 ? 15 * DAY_MS : 0;
  // 词典短词高频复查保护 (+14天)
  const dictBonus = entry.isDict ? 14 * DAY_MS : 0;
  return lastAccess + freqBonus + costBonus + dictBonus;
}

function sanitizeImportedEntry(raw, now, resolveTier) {
  if (!raw || typeof raw !== "object") return null;
  const service = String(raw.service || "").trim();
  const isDict = Boolean(raw.isDict);
  const from = String(raw.from || "auto").trim() || "auto";
  const to = String(raw.to || "").trim();
  const fp = String(raw.fp ?? (isDict && service !== "llmdict" ? "dict" : ""));
  const normRaw = normalizeCacheText(raw.normRaw ?? raw.raw ?? "");
  const text = String(raw.text ?? "");
  const dict = raw.dict && typeof raw.dict === "object" ? raw.dict : null;
  if (!service || !to || !normRaw || (!text && !dict)) return null;
  if (normRaw.length + text.length > MAX_SINGLE_ENTRY_CHARS) return null;

  const k = buildCacheKey({ service, isDict, from, to, fp, normRaw });
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Number(raw.createdAt) : now;
  const lastAccessAt =
    Number.isFinite(Number(raw.lastAccessAt)) && Number(raw.lastAccessAt) > 0 ? Number(raw.lastAccessAt) : createdAt;
  const hitCount = Math.max(0, Math.floor(Number(raw.hitCount) || 0));
  const tier =
    typeof raw.tier === "number" && raw.tier >= 0 && raw.tier <= 2
      ? raw.tier
      : typeof resolveTier === "function"
        ? resolveTier(service)
        : 0;
  return {
    k,
    text,
    dict,
    detectedFrom: raw.detectedFrom ? String(raw.detectedFrom) : null,
    service,
    isDict,
    from,
    to,
    fp,
    normRaw,
    tier,
    chars: Math.max(1, Math.floor(Number(raw.chars) || normRaw.length)),
    createdAt,
    lastAccessAt,
    hitCount,
  };
}

/**
 * 创建分片持久化长效翻译缓存实例
 */
export function createTranslationCache({
  ctx,
  resolveTier = () => 0,
  normalizeLangCode,
  guessLanguage,
  scheduleTimer,
  cancelTimer,
} = {}) {
  const entries = new Map(); // primaryKey -> Entry
  const bucketKeys = Array.from({ length: CACHE_BUCKET_COUNT }, () => new Set());
  const detectedIndex = new Map(); // aliasKey (with detectedFrom) -> primaryKey (when primary from === "auto")
  const dirtyBuckets = new Set();
  let metaDirty = false;
  let loaded = false;
  let disposed = false;
  let persistTimer = null;
  let stats = createDefaultStats(0);
  let maxSize = DEFAULT_MAX_SIZE;
  let ttlDays = DEFAULT_TTL_DAYS;

  const setTimer =
    typeof scheduleTimer === "function" ? scheduleTimer : (fn, ms) => setTimeout(fn, ms);
  const clrTimer =
    typeof cancelTimer === "function" ? cancelTimer : (id) => clearTimeout(id);

  const isExpired = (entry, now = Date.now()) => {
    if (!entry) return true;
    if (!ttlDays || ttlDays <= 0) return false;
    const refTs = Number(entry.lastAccessAt) || Number(entry.createdAt) || 0;
    if (refTs <= 0) return false;
    return now - refTs > ttlDays * DAY_MS;
  };

  const indexEntry = (entry) => {
    const bIdx = getBucketIndex(entry.k);
    entries.set(entry.k, entry);
    bucketKeys[bIdx].add(entry.k);
    if (entry.from === "auto" && entry.detectedFrom) {
      const normDet = normalizeLangForCompare(entry.detectedFrom, normalizeLangCode);
      if (normDet && normDet !== "auto") {
        const ak = buildAliasKey({
          service: entry.service,
          isDict: entry.isDict,
          detectedFrom: normDet,
          to: entry.to,
          fp: entry.fp,
          normRaw: entry.normRaw,
        });
        detectedIndex.set(ak, entry.k);
      }
    }
  };

  const unindexEntry = (key, markDirty = true) => {
    const prev = entries.get(key);
    if (!prev) return false;
    entries.delete(key);
    const bIdx = getBucketIndex(key);
    bucketKeys[bIdx].delete(key);
    if (prev.from === "auto" && prev.detectedFrom) {
      const normDet = normalizeLangForCompare(prev.detectedFrom, normalizeLangCode);
      if (normDet && normDet !== "auto") {
        const ak = buildAliasKey({
          service: prev.service,
          isDict: prev.isDict,
          detectedFrom: normDet,
          to: prev.to,
          fp: prev.fp,
          normRaw: prev.normRaw,
        });
        if (detectedIndex.get(ak) === key) {
          detectedIndex.delete(ak);
        }
      }
    }
    if (markDirty) {
      dirtyBuckets.add(bIdx);
      metaDirty = true;
    }
    return true;
  };

  const persistNow = async () => {
    if (persistTimer != null) {
      clrTimer(persistTimer);
      persistTimer = null;
    }
    if (!ctx?.storage?.set) {
      dirtyBuckets.clear();
      metaDirty = false;
      return;
    }
    const bucketsToFlush = [...dirtyBuckets];
    const shouldWriteMeta = metaDirty || bucketsToFlush.length > 0;
    dirtyBuckets.clear();
    metaDirty = false;

    const ops = [];
    for (const bIdx of bucketsToFlush) {
      const list = [];
      for (const k of bucketKeys[bIdx]) {
        const e = entries.get(k);
        if (e) list.push(e);
      }
      const storageKey = getBucketStorageKey(bIdx);
      if (list.length === 0 && typeof ctx.storage.remove === "function") {
        ops.push(Promise.resolve(ctx.storage.remove(storageKey)).catch(() => {}));
      } else {
        ops.push(Promise.resolve(ctx.storage.set(storageKey, list)).catch(() => {}));
      }
    }

    if (shouldWriteMeta) {
      const activeBuckets = [];
      for (let i = 0; i < CACHE_BUCKET_COUNT; i++) {
        if (bucketKeys[i].size > 0) activeBuckets.push(i);
      }
      const meta = {
        version: CACHE_SCHEMA_VERSION,
        bucketCount: CACHE_BUCKET_COUNT,
        activeBuckets,
        entryCount: entries.size,
        stats,
        updatedAt: Date.now(),
      };
      ops.push(Promise.resolve(ctx.storage.set(CACHE_META_STORAGE_KEY, meta)).catch(() => {}));
    }

    if (ops.length > 0) {
      await Promise.all(ops);
    }
  };

  const schedulePersist = () => {
    if (disposed || !ctx?.storage?.set) return;
    if (persistTimer != null) {
      clrTimer(persistTimer);
    }
    persistTimer = setTimer(() => {
      persistTimer = null;
      void persistNow();
    }, PERSIST_DEBOUNCE_MS);
  };

  const pruneExpired = (now = Date.now()) => {
    let removed = 0;
    if (ttlDays > 0) {
      for (const [k, entry] of [...entries.entries()]) {
        if (isExpired(entry, now)) {
          unindexEntry(k, true);
          removed++;
        }
      }
    }
    return removed;
  };

  const prune = ({ maxSize: nextMax, ttlDays: nextTtl, now = Date.now() } = {}) => {
    if (nextMax !== undefined) {
      maxSize = Math.max(0, Math.floor(Number(nextMax) || 0));
    }
    if (nextTtl !== undefined) {
      ttlDays = Math.max(0, Math.floor(Number(nextTtl) || 0));
    }

    let removed = pruneExpired(now);

    if (maxSize <= 0) {
      if (entries.size > 0) {
        removed += entries.size;
        for (const k of [...entries.keys()]) {
          unindexEntry(k, true);
        }
      }
      if (removed > 0) schedulePersist();
      return removed;
    }

    if (entries.size > maxSize) {
      const overflow = entries.size - maxSize;
      const scored = [];
      for (const entry of entries.values()) {
        scored.push({ key: entry.k, score: computeRetentionScore(entry) });
      }
      scored.sort((a, b) => a.score - b.score);
      for (let i = 0; i < overflow && i < scored.length; i++) {
        if (unindexEntry(scored[i].key, true)) {
          removed++;
        }
      }
    }

    if (removed > 0) {
      schedulePersist();
    }
    return removed;
  };

  const configure = ({ maxSize: nextMax, ttlDays: nextTtl } = {}) => {
    const prevMax = maxSize;
    const prevTtl = ttlDays;
    if (nextMax !== undefined) maxSize = Math.max(0, Math.floor(Number(nextMax) || 0));
    if (nextTtl !== undefined) ttlDays = Math.max(0, Math.floor(Number(nextTtl) || 0));
    if (maxSize < prevMax || (ttlDays > 0 && (prevTtl === 0 || ttlDays < prevTtl))) {
      prune({ maxSize, ttlDays });
    }
  };

  const load = async ({ maxSize: initMax, ttlDays: initTtl, now = Date.now() } = {}) => {
    if (initMax !== undefined) maxSize = Math.max(0, Math.floor(Number(initMax) || 0));
    if (initTtl !== undefined) ttlDays = Math.max(0, Math.floor(Number(initTtl) || 0));
    if (loaded || !ctx?.storage?.get) {
      loaded = true;
      return;
    }
    loaded = true;

    try {
      const meta = await ctx.storage.get(CACHE_META_STORAGE_KEY);
      if (meta && typeof meta === "object" && meta.version === CACHE_SCHEMA_VERSION) {
        stats = normalizeStats(meta.stats);
        const indices = Array.isArray(meta.activeBuckets)
          ? meta.activeBuckets.filter((i) => Number.isInteger(i) && i >= 0 && i < CACHE_BUCKET_COUNT)
          : Array.from({ length: CACHE_BUCKET_COUNT }, (_, i) => i);

        const bucketResults = await Promise.all(
          indices.map((i) => Promise.resolve(ctx.storage.get(getBucketStorageKey(i))).catch(() => null))
        );
        for (const list of bucketResults) {
          if (!Array.isArray(list)) continue;
          for (const rawItem of list) {
            const clean = sanitizeImportedEntry(rawItem, now, resolveTier);
            if (clean && !isExpired(clean, now)) {
              indexEntry(clean);
            }
          }
        }
        prune({ maxSize, ttlDays, now });
        return;
      }

      // 透明迁移旧版单体 translation_cache 数组
      const legacy = await ctx.storage.get(LEGACY_CACHE_STORAGE_KEY);
      if (Array.isArray(legacy) && legacy.length > 0) {
        let migratedCount = 0;
        for (const pair of legacy) {
          if (!Array.isArray(pair) || typeof pair[0] !== "string" || !pair[1] || typeof pair[1] !== "object") {
            continue;
          }
          const parsedKey = parseLegacyKey(pair[0]);
          if (!parsedKey) continue;
          const val = pair[1];
          const clean = sanitizeImportedEntry(
            {
              service: parsedKey.service,
              isDict: parsedKey.isDict,
              from: parsedKey.from,
              to: parsedKey.to,
              fp: parsedKey.fp,
              raw: parsedKey.raw,
              text: val.text || "",
              dict: val.dict || null,
              detectedFrom: val.detectedFrom || null,
              createdAt: now,
              lastAccessAt: now,
              hitCount: 0,
            },
            now,
            resolveTier
          );
          if (clean) {
            indexEntry(clean);
            dirtyBuckets.add(getBucketIndex(clean.k));
            migratedCount++;
          }
        }
        if (migratedCount > 0) {
          metaDirty = true;
          prune({ maxSize, ttlDays, now });
          await persistNow();
          // 迁移完成后清理旧版单体键，避免双份占用 IndexedDB
          try {
            if (typeof ctx.storage.remove === "function") {
              await ctx.storage.remove(LEGACY_CACHE_STORAGE_KEY);
            } else if (typeof ctx.storage.set === "function") {
              await ctx.storage.set(LEGACY_CACHE_STORAGE_KEY, []);
            }
          } catch {
            // 忽略旧键清理异常
          }
        }
      }
    } catch {
      // 忽略损坏的持久化数据，从空缓存继续
    }
  };

  const resolveLookupCandidate = ({ service, isDict, from, to, fp, normRaw, now }) => {
    if (!normRaw || maxSize <= 0) return null;

    const tryPrimary = (lookupFrom, lookupRaw) => {
      const k = buildCacheKey({ service, isDict, from: lookupFrom, to, fp, normRaw: lookupRaw });
      const hit = entries.get(k);
      if (!hit) return null;
      if (isExpired(hit, now)) {
        unindexEntry(k, true);
        schedulePersist();
        return null;
      }
      return hit;
    };

    // 1. 精确命中（最快路径 O(1)）
    let hit = tryPrimary(from, normRaw);
    if (hit) return { entry: hit, matchType: "exact" };

    // 2. 词典句首首字母大写回退小写（如 "Significant" -> "significant"，严格排除全大写缩写）
    const lowerDict = isDict ? getDictLowercaseFallback(normRaw) : null;
    if (lowerDict && lowerDict !== normRaw) {
      hit = tryPrimary(from, lowerDict);
      if (hit) return { entry: hit, matchType: "case_normalized" };
    }

    const rawCandidates = lowerDict && lowerDict !== normRaw ? [normRaw, lowerDict] : [normRaw];

    // 3. auto ↔ 显式源语双向桥接（零误判）
    if (from !== "auto") {
      // 用户显式指定 from="en"，但此前以 from="auto" 翻译并检测到 detectedFrom="en"
      const normFrom = normalizeLangForCompare(from, normalizeLangCode);
      if (normFrom) {
        for (const candRaw of rawCandidates) {
          const ak = buildAliasKey({ service, isDict, detectedFrom: normFrom, to, fp, normRaw: candRaw });
          const aliasPrimary = detectedIndex.get(ak);
          if (aliasPrimary) {
            const aliasHit = entries.get(aliasPrimary);
            if (aliasHit && !isExpired(aliasHit, now)) {
              return { entry: aliasHit, matchType: "auto_alias" };
            }
          }
          // 兜底直接查 from="auto" 条目并校验 detectedFrom 与主语种匹配
          const autoEntry = tryPrimary("auto", candRaw);
          if (autoEntry && sameSourceLang(autoEntry.detectedFrom, from, normalizeLangCode)) {
            return { entry: autoEntry, matchType: "auto_alias" };
          }
        }
      }
    } else if (typeof guessLanguage === "function") {
      // 用户以 from="auto" 查询，但此前以显式 from="en" 缓存过；仅在 guessLanguage 给出明确语种时安全复用
      const guessed = guessLanguage(normRaw);
      const normGuessed = normalizeLangForCompare(guessed, normalizeLangCode);
      if (normGuessed && normGuessed !== "auto") {
        const canonicalGuessed =
          typeof normalizeLangCode === "function" ? normalizeLangCode(guessed) : guessed;
        for (const candRaw of rawCandidates) {
          hit = tryPrimary(canonicalGuessed, candRaw);
          if (hit) return { entry: hit, matchType: "detected_alias" };
        }
      }
    }

    return null;
  };

  /**
   * 查询缓存：命中后自动更新 lastAccessAt、hitCount 与累计节省统计并防抖落盘。
   */
  const get = ({ service, isDict = false, from = "auto", to, fp = "", raw, now = Date.now() } = {}) => {
    const normRaw = normalizeCacheText(raw);
    const found = resolveLookupCandidate({ service, isDict: Boolean(isDict), from, to, fp, normRaw, now });
    if (!found) return null;

    const entry = found.entry;
    entry.lastAccessAt = now;
    entry.hitCount = (Number(entry.hitCount) || 0) + 1;

    const savedChars = Math.max(1, Number(entry.chars) || normRaw.length);
    stats.totalHits += 1;
    stats.totalSavedChars += savedChars;
    if (entry.tier >= 2) {
      stats.paidHits += 1;
      stats.paidSavedChars += savedChars;
    }
    stats.lastUpdatedAt = now;

    // 标记所属分片与统计脏状态（防抖批写，保持查询 0ms 无阻塞）
    dirtyBuckets.add(getBucketIndex(entry.k));
    metaDirty = true;
    schedulePersist();

    return {
      text: entry.text || "",
      dict: entry.dict || null,
      detectedFrom: entry.detectedFrom || null,
      hitCount: entry.hitCount,
      tier: entry.tier,
      matchType: found.matchType,
      createdAt: entry.createdAt,
    };
  };

  /**
   * 写入/刷新长效缓存条目
   */
  const set = ({
    service,
    isDict = false,
    from = "auto",
    to,
    fp = "",
    raw,
    text = "",
    dict = null,
    detectedFrom = null,
    now = Date.now(),
  } = {}) => {
    if (maxSize <= 0) return false;
    const normRaw = normalizeCacheText(raw);
    if (!service || !to || !normRaw) return false;
    const finalText = String(text ?? "");
    if (!finalText && !dict) return false;
    if (normRaw.length + finalText.length > MAX_SINGLE_ENTRY_CHARS) return false;

    const k = buildCacheKey({ service, isDict: Boolean(isDict), from, to, fp, normRaw });
    const prev = entries.get(k);
    if (prev) {
      unindexEntry(k, false);
    }

    const tier = typeof resolveTier === "function" ? resolveTier(service) : 0;
    const entry = {
      k,
      text: finalText,
      dict: dict || null,
      detectedFrom: detectedFrom || null,
      service,
      isDict: Boolean(isDict),
      from,
      to,
      fp,
      normRaw,
      tier,
      chars: Math.max(1, normRaw.length),
      createdAt: prev?.createdAt || now,
      lastAccessAt: now,
      hitCount: prev?.hitCount || 0,
    };

    indexEntry(entry);
    dirtyBuckets.add(getBucketIndex(k));
    metaDirty = true;

    if (entries.size > maxSize) {
      prune({ maxSize, ttlDays, now });
    } else {
      schedulePersist();
    }
    return true;
  };

  const clear = async ({ resetStats = false } = {}) => {
    if (persistTimer != null) {
      clrTimer(persistTimer);
      persistTimer = null;
    }
    const hadBuckets = [];
    for (let i = 0; i < CACHE_BUCKET_COUNT; i++) {
      if (bucketKeys[i].size > 0) hadBuckets.push(i);
      bucketKeys[i].clear();
    }
    entries.clear();
    detectedIndex.clear();
    dirtyBuckets.clear();
    if (resetStats) {
      stats = createDefaultStats(Date.now());
    }

    if (ctx?.storage?.set) {
      const ops = [];
      for (let i = 0; i < CACHE_BUCKET_COUNT; i++) {
        const key = getBucketStorageKey(i);
        if (typeof ctx.storage.remove === "function") {
          ops.push(Promise.resolve(ctx.storage.remove(key)).catch(() => {}));
        } else if (hadBuckets.includes(i)) {
          ops.push(Promise.resolve(ctx.storage.set(key, [])).catch(() => {}));
        }
      }
      // 同步清掉可能残留的旧版 key
      if (typeof ctx.storage.remove === "function") {
        ops.push(Promise.resolve(ctx.storage.remove(LEGACY_CACHE_STORAGE_KEY)).catch(() => {}));
      } else {
        ops.push(Promise.resolve(ctx.storage.set(LEGACY_CACHE_STORAGE_KEY, [])).catch(() => {}));
      }
      ops.push(
        Promise.resolve(
          ctx.storage.set(CACHE_META_STORAGE_KEY, {
            version: CACHE_SCHEMA_VERSION,
            bucketCount: CACHE_BUCKET_COUNT,
            activeBuckets: [],
            entryCount: 0,
            stats,
            updatedAt: Date.now(),
          })
        ).catch(() => {})
      );
      await Promise.all(ops);
    }
    metaDirty = false;
  };

  const getStats = (now = Date.now()) => {
    let dictCount = 0;
    let sentenceCount = 0;
    let paidCount = 0;
    let expiredCount = 0;
    let estimatedBytes = 0;
    for (const entry of entries.values()) {
      if (isExpired(entry, now)) {
        expiredCount++;
        continue;
      }
      if (entry.isDict) dictCount++;
      else sentenceCount++;
      if (entry.tier >= 2) paidCount++;
      estimatedBytes += estimateEntryBytes(entry);
    }
    return {
      size: dictCount + sentenceCount,
      rawSize: entries.size,
      maxSize,
      ttlDays,
      dictCount,
      sentenceCount,
      paidCount,
      expiredCount,
      estimatedBytes,
      totalHits: stats.totalHits,
      totalSavedChars: stats.totalSavedChars,
      paidHits: stats.paidHits,
      paidSavedChars: stats.paidSavedChars,
    };
  };

  const pruneExpiredNow = async (now = Date.now()) => {
    const removed = pruneExpired(now);
    if (removed > 0) {
      await persistNow();
    }
    return { removed, remaining: entries.size };
  };

  const exportJson = (now = Date.now()) => {
    const list = [];
    for (const entry of entries.values()) {
      if (isExpired(entry, now)) continue;
      list.push({
        service: entry.service,
        isDict: entry.isDict,
        from: entry.from,
        to: entry.to,
        fp: entry.fp,
        normRaw: entry.normRaw,
        text: entry.text,
        dict: entry.dict,
        detectedFrom: entry.detectedFrom,
        tier: entry.tier,
        chars: entry.chars,
        createdAt: entry.createdAt,
        lastAccessAt: entry.lastAccessAt,
        hitCount: entry.hitCount,
      });
    }
    return JSON.stringify(
      {
        format: "inktrans-cache",
        version: CACHE_SCHEMA_VERSION,
        exportedAt: now,
        count: list.length,
        entries: list,
      },
      null,
      2
    );
  };

  const importJson = async (jsonStr, now = Date.now()) => {
    if (typeof jsonStr !== "string" || !jsonStr.trim()) {
      throw new Error("Cache JSON must be a non-empty string");
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (err) {
      throw new Error(`Invalid JSON: ${err?.message || String(err)}`);
    }
    const rawList = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray(parsed.entries)
        ? parsed.entries
        : null;
    if (!rawList) {
      throw new Error("Cache JSON must contain an entries array");
    }

    let imported = 0;
    let skipped = 0;
    for (const item of rawList) {
      const clean = sanitizeImportedEntry(item, now, resolveTier);
      if (!clean || isExpired(clean, now)) {
        skipped++;
        continue;
      }
      const existing = entries.get(clean.k);
      if (existing) {
        // 合并保留更新的译文与更高的复用计数
        const useIncoming = clean.lastAccessAt >= existing.lastAccessAt;
        const merged = {
          ...(useIncoming ? clean : existing),
          createdAt: Math.min(existing.createdAt, clean.createdAt),
          lastAccessAt: Math.max(existing.lastAccessAt, clean.lastAccessAt),
          hitCount: Math.max(existing.hitCount, clean.hitCount),
        };
        unindexEntry(clean.k, false);
        indexEntry(merged);
      } else {
        indexEntry(clean);
      }
      dirtyBuckets.add(getBucketIndex(clean.k));
      imported++;
    }

    if (imported > 0) {
      metaDirty = true;
      prune({ maxSize, ttlDays, now });
      await persistNow();
    }

    return { imported, skipped, total: entries.size };
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (persistTimer != null) {
      clrTimer(persistTimer);
      persistTimer = null;
    }
    entries.clear();
    detectedIndex.clear();
    for (const setRef of bucketKeys) setRef.clear();
    dirtyBuckets.clear();
  };

  return {
    get size() {
      return entries.size;
    },
    load,
    configure,
    get,
    set,
    prune,
    pruneExpiredNow,
    persistNow,
    clear,
    getStats,
    exportJson,
    importJson,
    dispose,
  };
}
