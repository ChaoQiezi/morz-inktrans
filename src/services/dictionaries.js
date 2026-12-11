// 9 个词典服务（8 个 Zotero 标配词典 + llmdict LLM 智能词典）
// 纯正则 + HTML 实体解码解析，零浏览器 DOM 依赖，Node 单测与浏览器宿主均可直接运行。
// 纯标准 Web / ES2022 语法，无 Node 内置模块，无 eval / new Function。

import * as coreLanguages from "../core/languages.js";
import * as coreText from "../core/text.js";
import { LLM_SERVICES } from "./llm.js";

const HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
  bull: "•",
  times: "×",
  deg: "°",
  copy: "©",
};

const CAMBRIDGE_DICT_MAP = {
  en: "english",
  "en-US": "english",
  "en-GB": "english",
  "zh-Hans": "english-chinese-simplified",
  "zh-Hant": "english-chinese-traditional",
  ja: "english-japanese",
  ko: "english-korean",
  fr: "english-french",
  de: "english-german",
  es: "english-spanish",
  ru: "english-russian",
  pt: "english-portuguese",
  "pt-BR": "english-portuguese",
  "pt-PT": "english-portuguese",
  it: "english-italian",
  nl: "english-dutch",
  ar: "english-arabic",
  th: "english-thai",
  vi: "english-vietnamese",
  id: "english-indonesian",
  tr: "english-turkish",
  pl: "english-polish",
  uk: "english-ukrainian",
  sv: "english-swedish",
  da: "english-danish",
  no: "english-norwegian",
  nb: "english-norwegian",
  cs: "english-czech",
  ms: "english-malaysian",
  ca: "english-catalan",
  hi: "english-hindi",
  bn: "english-bengali",
  gu: "english-gujarati",
  mr: "english-marathi",
  ta: "english-tamil",
  te: "english-telugu",
  ur: "english-urdu",
};

const LLM_CANDIDATE_IDS = [
  "chatgpt",
  "claude",
  "gemini",
  "azuregpt",
  "customgpt1",
  "customgpt2",
  "customgpt3",
];

// ───────────────────────────── 公共工具 ─────────────────────────────────────

function decodeHtmlEntities(str) {
  return String(str ?? "").replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, ent) => {
    if (ent[0] === "#") {
      const code =
        ent[1] === "x" || ent[1] === "X"
          ? parseInt(ent.slice(2), 16)
          : parseInt(ent.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    const mapped = HTML_ENTITIES[ent.toLowerCase()];
    return mapped !== undefined ? mapped : full;
  });
}

function stripHtmlTags(html) {
  const s = String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, " ")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(s).replace(/\s+/g, " ").trim();
}

function normalizeAudioUrl(url, baseOrigin = "") {
  let s = decodeHtmlEntities(String(url || "")).trim();
  if (!s) return "";
  if (s.startsWith("//")) s = `https:${s}`;
  else if (s.startsWith("/") && baseOrigin) s = `${baseOrigin.replace(/\/+$/, "")}${s}`;
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function extractLookupWord(req, env) {
  const raw = String(req?.text ?? "").trim();
  const textHelper = env?.text || coreText;
  if (typeof textHelper?.extractSingleWord === "function") {
    const extracted = textHelper.extractSingleWord(raw);
    if (extracted) return extracted;
  }
  return raw;
}

function isLatinEnglishWord(word) {
  return /^[A-Za-z][A-Za-z'’-]*$/.test(String(word || "").trim());
}

function normalizeLang(languages, code) {
  if (!code) return "";
  if (typeof languages?.normalizeLangCode === "function") {
    return languages.normalizeLangCode(code);
  }
  const lower = String(code).trim().toLowerCase();
  if (lower === "zh" || lower === "zh-cn" || lower === "zh-sg" || lower === "zh-hans") return "zh-Hans";
  if (lower === "zh-tw" || lower === "zh-hk" || lower === "zh-mo" || lower === "zh-hant") return "zh-Hant";
  return String(code).trim();
}

function makeHttpError(status, body) {
  const detail = String(body || "").slice(0, 200).replace(/\s+/g, " ").trim();
  const err = new Error(detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`);
  err.status = status;
  err.body = body;
  return err;
}

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";

function withDefaultUa(opts = {}) {
  const headers = opts.headers ? { ...opts.headers } : {};
  const hasUa = Object.keys(headers).some((k) => k.toLowerCase() === "user-agent");
  if (!hasUa) {
    headers["User-Agent"] = BROWSER_USER_AGENT;
  }
  return { ...opts, headers };
}

async function fetchJson(http, url, opts = {}) {
  const merged = withDefaultUa(opts);
  const res = typeof http.requestJson === "function"
    ? await http.requestJson(url, merged)
    : await http.request(url, merged);
  if (res.ok === false || (typeof res.status === "number" && (res.status < 200 || res.status >= 300))) {
    throw makeHttpError(res.status, res.body);
  }
  let data = res.data;
  if (data === undefined) {
    const clean = String(res.body ?? "").replace(/^\uFEFF/, "").trim();
    data = clean ? JSON.parse(clean) : null;
  }
  return { data, status: res.status, headers: res.headers || {}, body: res.body };
}

async function fetchHtml(http, url, opts = {}) {
  const res = await http.request(url, withDefaultUa(opts));
  if (res.ok === false || (typeof res.status === "number" && (res.status < 200 || res.status >= 300))) {
    throw makeHttpError(res.status, res.body);
  }
  return { body: String(res.body ?? ""), status: res.status, headers: res.headers || {} };
}

function dedupeStrings(arr, limit = 12) {
  const seen = new Set();
  const out = [];
  for (const item of arr || []) {
    const s = String(item || "").trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

function buildDictResponse(rawDict, detectedFrom) {
  const word = String(rawDict.word || "").trim();

  const phonetics = [];
  const seenAudio = new Set();
  for (const p of rawDict.phonetics || []) {
    if (!p) continue;
    const label = String(p.label || "").trim();
    const text = String(p.text || "").trim();
    const audio = normalizeAudioUrl(p.audio || "");
    if (!text && !audio) continue;
    const dedupeKey = `${label}|${text}|${audio}`;
    if (seenAudio.has(dedupeKey)) continue;
    seenAudio.add(dedupeKey);
    phonetics.push({ label, text, audio });
  }

  const meanings = [];
  for (const m of rawDict.meanings || []) {
    if (!m) continue;
    const pos = String(m.pos || "").trim();
    const defs = dedupeStrings(Array.isArray(m.defs) ? m.defs : [m.defs], 12);
    if (defs.length === 0) continue;
    meanings.push({ pos, defs });
  }

  const forms = [];
  for (const f of rawDict.forms || []) {
    if (!f) continue;
    const label = String(f.label || "").trim();
    const value = String(f.value || "").trim();
    if (!value) continue;
    forms.push({ label, value });
  }

  const synonyms = dedupeStrings(rawDict.synonyms || [], 12);

  const phrases = [];
  const seenPhrases = new Set();
  for (const ph of rawDict.phrases || []) {
    if (!ph) continue;
    const phrase = String(ph.phrase || "").trim();
    const meaning = String(ph.meaning || "").trim();
    if (!phrase || seenPhrases.has(phrase.toLowerCase())) continue;
    seenPhrases.add(phrase.toLowerCase());
    phrases.push({ phrase, meaning });
    if (phrases.length >= 8) break;
  }

  const examples = [];
  for (const ex of rawDict.examples || []) {
    if (!ex) continue;
    const src = String(ex.src || "").trim();
    const dst = String(ex.dst || "").trim();
    if (!src) continue;
    examples.push({ src, dst });
    if (examples.length >= 6) break;
  }

  let summaryText = String(rawDict.summaryText || "").trim();
  if (!summaryText) {
    const lines = [];
    for (const m of meanings) {
      lines.push(m.pos ? `${m.pos} ${m.defs.join("；")}` : m.defs.join("；"));
    }
    if (lines.length === 0 && phrases.length > 0) {
      for (const ph of phrases.slice(0, 4)) {
        lines.push(ph.meaning ? `${ph.phrase}: ${ph.meaning}` : ph.phrase);
      }
    }
    summaryText = lines.join("\n").trim();
  }

  if (meanings.length === 0 && phrases.length === 0 && !summaryText) {
    throw new Error(`No dictionary definitions found for "${word}"`);
  }

  const dict = {
    word,
    phonetics,
    meanings,
    forms,
    synonyms,
    phrases,
    examples,
    summaryText,
  };

  return {
    text: summaryText,
    dict,
    ...(detectedFrom ? { detectedFrom } : {}),
  };
}

// ────────────────────────── 1. 有道词典 youdaodict ──────────────────────────

async function lookupYoudaoDict(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const word = extractLookupWord(req, env);
  if (!word) throw new Error("Youdao Dict: empty query");

  const normTo = normalizeLang(languages, req.to);
  const toPrimary = normTo.split("-")[0].toLowerCase();
  if (toPrimary && toPrimary !== "zh" && toPrimary !== "en") {
    throw new Error(`Youdao Dict only supports Chinese/English targets (got "${req.to}")`);
  }

  const url = `https://dict.youdao.com/jsonapi_s?doctype=json&jsonversion=4&client=mobile&q=${encodeURIComponent(word)}`;
  const { data } = await fetchJson(http, url, { method: "GET", signal: req.signal });
  if (!data || typeof data !== "object") {
    throw new Error("Youdao Dict: empty JSON response");
  }

  const isChineseInput = /[\u4e00-\u9fff]/.test(word);
  const phonetics = [];
  const meanings = [];
  const forms = [];
  const synonyms = [];
  const phrases = [];
  const examples = [];

  // 1) 英 -> 中 (ec.word)
  const ecWord = Array.isArray(data?.ec?.word) ? data.ec.word[0] : data?.ec?.word;
  if (ecWord && typeof ecWord === "object") {
    const ukAudio = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=1`;
    const usAudio = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=2`;
    if (ecWord.ukphone) phonetics.push({ label: "英", text: `[${ecWord.ukphone}]`, audio: ukAudio });
    if (ecWord.usphone) phonetics.push({ label: "美", text: `[${ecWord.usphone}]`, audio: usAudio });
    // 英文词无音标字段时也提供英美发音按钮
    if (phonetics.length === 0 && isLatinEnglishWord(word)) {
      phonetics.push({ label: "英", text: "", audio: ukAudio });
      phonetics.push({ label: "美", text: "", audio: usAudio });
    }

    const posGroups = new Map();
    for (const item of ecWord.trs || []) {
      let pos = "";
      let tran = "";
      if (typeof item?.tran === "string") {
        pos = String(item.pos || "").trim();
        tran = item.tran.trim();
      } else if (Array.isArray(item?.tr)) {
        const rawLine = item.tr
          .map((t) => (Array.isArray(t?.l?.i) ? t.l.i.join("") : String(t?.l?.i || "")))
          .filter(Boolean)
          .join("；")
          .trim();
        const m = rawLine.match(/^([a-zA-Z]+\.)\s*(.+)$/);
        if (m) {
          pos = m[1];
          tran = m[2];
        } else {
          tran = rawLine;
        }
      }
      if (!tran) continue;
      if (!posGroups.has(pos)) posGroups.set(pos, []);
      posGroups.get(pos).push(tran);
    }
    for (const [pos, defs] of posGroups.entries()) {
      meanings.push({ pos, defs });
    }

    // 词形变化 wfs
    for (const entry of ecWord.wfs || []) {
      const wf = entry?.wf || entry;
      if (wf && wf.value) {
        forms.push({ label: String(wf.name || "").trim(), value: String(wf.value).trim() });
      }
    }
  }

  // 2) 中 -> 英 (ce.word)
  const ceWord = Array.isArray(data?.ce?.word) ? data.ce.word[0] : data?.ce?.word;
  if (ceWord && typeof ceWord === "object") {
    if (ceWord.phone && phonetics.length === 0) {
      phonetics.push({ label: "拼音", text: `[${ceWord.phone}]`, audio: "" });
    }
    const ceDefs = [];
    for (const item of ceWord.trs || []) {
      if (typeof item?.tran === "string" && item.tran.trim()) {
        ceDefs.push(item.tran.trim());
      } else if (Array.isArray(item?.tr)) {
        for (const t of item.tr) {
          const textVal = t?.l?.["#text"] || (Array.isArray(t?.l?.i) ? t.l.i.map((x) => (typeof x === "string" ? x : x?.["#text"] || "")).join(" ") : "");
          if (textVal && textVal.trim()) ceDefs.push(textVal.trim());
        }
      }
    }
    if (ceDefs.length > 0) {
      meanings.push({ pos: "", defs: ceDefs });
    }
  }

  // 3) fanyi 兜底
  if (meanings.length === 0 && typeof data?.fanyi?.tran === "string" && data.fanyi.tran.trim()) {
    meanings.push({ pos: "", defs: [data.fanyi.tran.trim()] });
  }

  // 4) 折叠 web_trans（避免展开为 8 条零碎 meaning）
  const webEntries = data?.web_trans?.["web-translation"];
  if (Array.isArray(webEntries) && webEntries.length > 0) {
    const webValues = [];
    for (const entry of webEntries) {
      for (const tr of entry?.trans || []) {
        const val = typeof tr?.value === "string" ? tr.value.trim() : "";
        if (val) webValues.push(val);
      }
    }
    const uniqueWeb = dedupeStrings(webValues, 6);
    if (uniqueWeb.length > 0 && (meanings.length === 0 || isChineseInput)) {
      meanings.push({ pos: "网络", defs: uniqueWeb });
    }
  }

  // 5) 同义词 syno
  for (const s of data?.syno?.synos || []) {
    const synObj = s?.syno || s;
    const wsList = Array.isArray(synObj?.ws) ? synObj.ws : [];
    for (const w of wsList) {
      const val = typeof w === "string" ? w : w?.w;
      if (val) synonyms.push(val);
    }
  }

  // 6) 短语 phrs
  for (const item of data?.phrs?.phrs || []) {
    const phr = item?.phr || item;
    const head =
      typeof phr?.headword === "string"
        ? phr.headword
        : phr?.headword?.l?.i || "";
    const tr0 = Array.isArray(phr?.trs) ? phr.trs[0] : null;
    const mean =
      typeof phr?.translation === "string"
        ? phr.translation
        : tr0?.tr?.l?.i || tr0?.translation || "";
    if (head) phrases.push({ phrase: String(head).trim(), meaning: String(mean || "").trim() });
  }

  // 7) 双语例句 blng_sents_part
  for (const sp of data?.blng_sents_part?.["sentence-pair"] || []) {
    const src = stripHtmlTags(sp?.sentence || sp?.["sentence-eng"] || "");
    const dst = stripHtmlTags(sp?.["sentence-translation"] || "");
    if (src) examples.push({ src, dst });
  }

  return buildDictResponse(
    {
      word: ecWord?.["return-phrase"] || ceWord?.["return-phrase"] || word,
      phonetics,
      meanings,
      forms,
      synonyms,
      phrases,
      examples,
    },
    isChineseInput ? "zh-Hans" : "en"
  );
}

// ────────────────────────── 2. 必应词典 bingdict ────────────────────────────

async function lookupBingDict(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word) throw new Error("Bing Dict: empty query");

  const url = `https://cn.bing.com/dict/search?q=${encodeURIComponent(word)}`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  const phonetics = [];
  const meanings = [];
  const forms = [];
  const examples = [];

  // 1) 提取音标与 MP3 发音（纯正则，无 DOM 依赖）
  const usPhoneMatch = html.match(/class="[^"]*hd_prUS[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const ukPhoneMatch = html.match(/class="[^"]*hd_pr\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  const mp3Links = [];
  const mp3AttrRe = /data-mp3link=["']([^"']+)["']/gi;
  let m;
  while ((m = mp3AttrRe.exec(html)) !== null) {
    const normalized = normalizeAudioUrl(m[1], "https://cn.bing.com");
    if (normalized && !mp3Links.includes(normalized)) mp3Links.push(normalized);
  }
  const onclickMp3Re = /BilingualDict\.Click\([^,]+,\s*['"]([^'"]+\.mp3[^'"]*)['"]/gi;
  while ((m = onclickMp3Re.exec(html)) !== null) {
    const normalized = normalizeAudioUrl(m[1], "https://cn.bing.com");
    if (normalized && !mp3Links.includes(normalized)) mp3Links.push(normalized);
  }

  const usText = usPhoneMatch ? stripHtmlTags(usPhoneMatch[1]).replace(/^美\s*/, "") : "";
  const ukText = ukPhoneMatch ? stripHtmlTags(ukPhoneMatch[1]).replace(/^英\s*/, "") : "";
  if (usText || mp3Links[0]) {
    phonetics.push({ label: "美", text: usText, audio: mp3Links[0] || "" });
  }
  if (ukText || mp3Links[1]) {
    phonetics.push({ label: "英", text: ukText, audio: mp3Links[1] || "" });
  }

  // 2) 主释义区块 <div class="qdef"><ul>...</ul></div>
  const qdefMatch = html.match(/<div[^>]*class="[^"]*\bqdef\b[^"]*"[^>]*>[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/i);
  if (qdefMatch) {
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    while ((m = liRe.exec(qdefMatch[1])) !== null) {
      const liHtml = m[1];
      const posM = liHtml.match(/<span[^>]*class="[^"]*\bpos\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const defM = liHtml.match(/<span[^>]*class="[^"]*\bdef\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const pos = posM ? stripHtmlTags(posM[1]) : "";
      const def = defM ? stripHtmlTags(defM[1]) : stripHtmlTags(liHtml);
      if (def) meanings.push({ pos, defs: [def] });
    }
  }

  // 3) 兜底 <meta name="description" content="...">
  if (meanings.length === 0) {
    const metaMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    if (metaMatch) {
      let desc = decodeHtmlEntities(metaMatch[1]);
      desc = desc.replace(/^必应词典为您提供.*?的释义[，,]\s*/, "");
      const webIdx = desc.indexOf("网络释义");
      if (webIdx > 0) desc = desc.slice(0, webIdx);
      const segments = desc
        .split(/[；;]/)
        .map((s) => s.trim())
        .filter((s) => s && !/^美\s*\[|^英\s*\[/.test(s));
      for (const seg of segments) {
        const pm = seg.match(/^([a-zA-Z]+\.)\s*(.+)$/);
        if (pm) meanings.push({ pos: pm[1], defs: [pm[2].trim()] });
        else meanings.push({ pos: "", defs: [seg] });
      }
    }
  }

  // 4) 词形变化 <div class="hd_if">
  const formsMatch = html.match(/<div[^>]*class="[^"]*\bhd_if\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (formsMatch) {
    const pairRe = /<span[^>]*>([^<]+)<\/span>\s*<a[^>]*>([^<]+)<\/a>/gi;
    while ((m = pairRe.exec(formsMatch[1])) !== null) {
      const label = stripHtmlTags(m[1]).replace(/[：:]\s*$/, "");
      const value = stripHtmlTags(m[2]);
      if (value) forms.push({ label, value });
    }
  }

  // 5) 双语例句 <div class="se_li">
  const seRe = /<div[^>]*class="[^"]*\bsen_en\b[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]*class="[^"]*\bsen_cn\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  while ((m = seRe.exec(html)) !== null && examples.length < 5) {
    const src = stripHtmlTags(m[1]);
    const dst = stripHtmlTags(m[2]);
    if (src) examples.push({ src, dst });
  }

  return buildDictResponse({
    word,
    phonetics,
    meanings,
    forms,
    synonyms: [],
    phrases: [],
    examples,
  });
}

// ────────────────────── 3. FreeDictionaryAPI ────────────────────────────────

async function lookupFreeDictionaryApi(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word || !isLatinEnglishWord(word)) {
    throw new Error("FreeDictionaryAPI only supports English Latin words");
  }

  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`;
  const { data } = await fetchJson(http, url, { method: "GET", signal: req.signal });
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(data?.title || "FreeDictionaryAPI: no definitions found");
  }

  const phonetics = [];
  const meanings = [];
  const synonyms = [];
  const examples = [];

  for (const entry of data) {
    for (const p of entry?.phonetics || []) {
      const audio = normalizeAudioUrl(p?.audio || "");
      const text = String(p?.text || "").trim();
      if (!text && !audio) continue;
      let label = "";
      if (/-uk\./i.test(audio)) label = "UK";
      else if (/-us\./i.test(audio)) label = "US";
      else if (/-au\./i.test(audio)) label = "AU";
      phonetics.push({ label, text, audio });
    }

    for (const m of entry?.meanings || []) {
      const pos = String(m?.partOfSpeech || "").trim();
      const defs = [];
      for (const s of m?.synonyms || []) synonyms.push(s);
      for (const d of (m?.definitions || []).slice(0, 6)) {
        if (typeof d?.definition === "string" && d.definition.trim()) {
          defs.push(d.definition.trim());
        }
        if (typeof d?.example === "string" && d.example.trim()) {
          examples.push({ src: d.example.trim(), dst: "" });
        }
        for (const s of d?.synonyms || []) synonyms.push(s);
      }
      if (defs.length > 0) meanings.push({ pos, defs });
    }
  }

  return buildDictResponse(
    {
      word: data[0]?.word || word,
      phonetics,
      meanings,
      forms: [],
      synonyms,
      phrases: [],
      examples,
    },
    "en"
  );
}

// ────────────────────── 4. 剑桥词典 cambridgedict ───────────────────────────

async function lookupCambridgeDict(req, env) {
  const http = env.http;
  const languages = env?.languages || coreLanguages;
  const word = extractLookupWord(req, env);
  if (!word || !isLatinEnglishWord(word)) {
    throw new Error("Cambridge Dict only supports English headwords");
  }

  const normTo = normalizeLang(languages, req.to) || "zh-Hans";
  const dictSlug =
    CAMBRIDGE_DICT_MAP[normTo] ||
    CAMBRIDGE_DICT_MAP[normTo.split("-")[0].toLowerCase()] ||
    "english";

  const url = `https://dictionary.cambridge.org/dictionary/${dictSlug}/${encodeURIComponent(word.toLowerCase())}`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  const phonetics = [];
  const meanings = [];
  const examples = [];

  // 1) 提取 UK/US 音标和 MP3 音频
  const pronBlockRe = /<span[^>]*class="[^"]*\b(uk|us)\s+dpron-i[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/gi;
  let m;
  while ((m = pronBlockRe.exec(html)) !== null) {
    const region = m[1].toUpperCase();
    const block = m[2];
    const srcM = block.match(/<source[^>]+src=["']([^"']+\.mp3)["']/i);
    const ipaM = block.match(/class="[^"]*\bipa\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const audio = srcM ? normalizeAudioUrl(srcM[1], "https://dictionary.cambridge.org") : "";
    const ipa = ipaM ? `/${stripHtmlTags(ipaM[1])}/` : "";
    if (audio || ipa) phonetics.push({ label: region, text: ipa, audio });
  }

  // 若精细区块未匹配，全局兜底提取 MP3
  if (phonetics.length === 0) {
    const mp3Re = /src=["']([^"']*\/media\/[^"']+\.mp3)["']/gi;
    while ((m = mp3Re.exec(html)) !== null && phonetics.length < 2) {
      const audio = normalizeAudioUrl(m[1], "https://dictionary.cambridge.org");
      if (!audio) continue;
      const label = /uk_pron/i.test(audio) ? "UK" : /us_pron/i.test(audio) ? "US" : "";
      phonetics.push({ label, text: "", audio });
    }
  }

  // 2) 解析词性与释义（兼容 parser1 与 parser2 双语模板）
  const posMatches = [];
  const posRe = /<span[^>]*class="[^"]*\bpos\s+dpos\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  while ((m = posRe.exec(html)) !== null) {
    posMatches.push({ index: m.index, pos: stripHtmlTags(m[1]) });
  }

  const defBlockRe = /<div[^>]*class="[^"]*\bdef-block\b[^"]*"[^>]*>([\s\S]*?)(?=<div[^>]*class="[^"]*\bdef-block\b|<\/div>\s*<\/div>\s*<\/div>)/gi;
  const posMap = new Map();
  while ((m = defBlockRe.exec(html)) !== null) {
    const idx = m.index;
    let currentPos = "";
    for (const pm of posMatches) {
      if (pm.index <= idx) currentPos = pm.pos;
    }
    const block = m[1];
    const engDefM = block.match(/<div[^>]*class="[^"]*\bdef\s+ddef_d\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const transM = block.match(/<span[^>]*class="[^"]*\btrans\s+dtrans\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const engDef = engDefM ? stripHtmlTags(engDefM[1]).replace(/:\s*$/, "") : "";
    const trans = transM ? stripHtmlTags(transM[1]) : "";
    const combined = trans && engDef && dictSlug !== "english" ? `${trans} (${engDef})` : trans || engDef;
    if (combined) {
      if (!posMap.has(currentPos)) posMap.set(currentPos, []);
      posMap.get(currentPos).push(combined);
    }

    // 例句
    const exRe = /<span[^>]*class="[^"]*\beg\s+deg\b[^"]*"[^>]*>([\s\S]*?)<\/span>(?:[\s\S]{0,200}?<span[^>]*class="[^"]*\btrans\s+dtrans[^"]*hdb[^"]*"[^>]*>([\s\S]*?)<\/span>)?/gi;
    let em;
    while ((em = exRe.exec(block)) !== null && examples.length < 5) {
      const src = stripHtmlTags(em[1]);
      const dst = em[2] ? stripHtmlTags(em[2]) : "";
      if (src) examples.push({ src, dst });
    }
  }

  for (const [pos, defs] of posMap.entries()) {
    meanings.push({ pos, defs: defs.slice(0, 8) });
  }

  // parser2 兜底（法/德/荷等精简双语页）
  if (meanings.length === 0) {
    const transFallbackRe = /<span[^>]*class="[^"]*\btrans\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
    const defs = [];
    while ((m = transFallbackRe.exec(html)) !== null && defs.length < 8) {
      const t = stripHtmlTags(m[1]);
      if (t) defs.push(t);
    }
    if (defs.length > 0) meanings.push({ pos: posMatches[0]?.pos || "", defs });
  }

  return buildDictResponse(
    {
      word,
      phonetics,
      meanings,
      forms: [],
      synonyms: [],
      phrases: [],
      examples,
    },
    "en"
  );
}

// ────────────────────── 5. 科林斯词典 collinsdict ───────────────────────────

async function lookupCollinsDict(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word || !isLatinEnglishWord(word)) {
    throw new Error("Collins Dict only supports English headwords");
  }

  const url = `https://www.collinsdictionary.com/zh/dictionary/english-chinese/${encodeURIComponent(word.toLowerCase())}`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  if (/sorry,\s*no\s*results\s*for|did\s*you\s*mean/i.test(html) && !/class="[^"]*\bhom\b/i.test(html)) {
    throw new Error(`Collins Dict: no entry found for "${word}"`);
  }

  const phonetics = [];
  const meanings = [];
  const examples = [];

  // 1) MP3 音频与音标
  const pronM = html.match(/<span[^>]*class="[^"]*\bpron\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  const mp3Re = /data-src-mp3=["']([^"']+)["']/gi;
  let m;
  const audios = [];
  while ((m = mp3Re.exec(html)) !== null) {
    const audio = normalizeAudioUrl(m[1], "https://www.collinsdictionary.com");
    if (audio && !audios.includes(audio)) audios.push(audio);
  }
  const ipa = pronM ? stripHtmlTags(pronM[1]) : "";
  if (audios.length > 0) {
    audios.slice(0, 2).forEach((audio, i) => {
      phonetics.push({
        label: /us/i.test(audio) ? "US" : /gb|uk|en/i.test(audio) ? "UK" : "",
        text: i === 0 ? ipa : "",
        audio,
      });
    });
  } else if (ipa) {
    phonetics.push({ label: "", text: ipa, audio: "" });
  }

  // 2) 按 .hom 分块解析词性与释义
  const homRe = /<div[^>]*class="[^"]*\bhom\b[^"]*"[^>]*>([\s\S]*?)(?=<div[^>]*class="[^"]*\bhom\b|<div[^>]*class="[^"]*\bcopyright\b|$)/gi;
  while ((m = homRe.exec(html)) !== null) {
    const block = m[1];
    const posM = block.match(/<span[^>]*class="[^"]*\bpos\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const pos = posM ? stripHtmlTags(posM[1]) : "";
    const defs = [];

    const transRe = /<span[^>]*class="[^"]*\bcit\s+type-translation[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
    let tm;
    while ((tm = transRe.exec(block)) !== null && defs.length < 8) {
      const t = stripHtmlTags(tm[1]);
      if (t) defs.push(t);
    }

    if (defs.length === 0) {
      const senseRe = /<div[^>]*class="[^"]*\bsense\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
      while ((tm = senseRe.exec(block)) !== null && defs.length < 6) {
        const t = stripHtmlTags(tm[1]);
        if (t) defs.push(t);
      }
    }

    if (defs.length > 0) meanings.push({ pos, defs });

    const exRe = /<div[^>]*class="[^"]*\btype-example\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    let em;
    while ((em = exRe.exec(block)) !== null && examples.length < 5) {
      const exBlock = em[1];
      const qM = exBlock.match(/<span[^>]*class="[^"]*\bquote\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const trM = exBlock.match(/<span[^>]*class="[^"]*\btype-translation\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const src = qM ? stripHtmlTags(qM[1]) : "";
      const dst = trM ? stripHtmlTags(trM[1]) : "";
      if (src) examples.push({ src, dst });
    }
  }

  return buildDictResponse(
    {
      word,
      phonetics,
      meanings,
      forms: [],
      synonyms: [],
      phrases: [],
      examples,
    },
    "en"
  );
}

// ────────────────────────── 6. 海词词典 haicidict ───────────────────────────

async function lookupHaiciDict(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word) throw new Error("Haici Dict: empty query");

  const url = `https://dict.cn/${encodeURIComponent(word)}`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  const phonetics = [];
  const meanings = [];
  const forms = [];
  const examples = [];

  // 1) 音标与 audio.dict.cn 发音
  const phoneticBlock = html.match(/<div[^>]*class="[^"]*\bphonetic\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (phoneticBlock) {
    const spanRe = /<span[^>]*>([\s\S]*?)<\/span>/gi;
    let m;
    while ((m = spanRe.exec(phoneticBlock[1])) !== null) {
      const seg = m[1];
      const labelM = seg.match(/^\s*(英|美)/);
      const bdoM = seg.match(/<bdo[^>]*>([\s\S]*?)<\/bdo>/i);
      const naudioM = seg.match(/naudio=["']([^"']+)["']/i);
      const label = labelM ? labelM[1] : "";
      const text = bdoM ? stripHtmlTags(bdoM[1]) : "";
      const audio = naudioM
        ? normalizeAudioUrl(
            naudioM[1].startsWith("http") ? naudioM[1] : `https://audio.dict.cn/${naudioM[1].replace(/^\/+/, "")}`
          )
        : "";
      if (text || audio) phonetics.push({ label, text, audio });
    }
  }

  // 2) 基本释义 ul.dict-basic-ul > li
  const basicMatch = html.match(/<ul[^>]*class="[^"]*\bdict-basic-ul\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
  if (basicMatch) {
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let m;
    while ((m = liRe.exec(basicMatch[1])) !== null) {
      const liHtml = m[1];
      const posM = liHtml.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
      const defM = liHtml.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);
      const pos = posM ? stripHtmlTags(posM[1]) : "";
      const def = defM ? stripHtmlTags(defM[1]) : stripHtmlTags(liHtml);
      if (def) meanings.push({ pos, defs: [def] });
    }
  }

  // 3) 词形变化 div.shape
  const shapeMatch = html.match(/<div[^>]*class="[^"]*\bshape\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (shapeMatch) {
    const pairRe = /<label[^>]*>([^<]+)<\/label>\s*<a[^>]*>([^<]+)<\/a>/gi;
    let m;
    while ((m = pairRe.exec(shapeMatch[1])) !== null) {
      const label = stripHtmlTags(m[1]).replace(/[：:]\s*$/, "");
      const value = stripHtmlTags(m[2]);
      if (value) forms.push({ label, value });
    }
  }

  // 4) 例句 div.layout.sort > ol > li
  const exBlock = html.match(/<div[^>]*class="[^"]*\blayout\s+sort\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (exBlock) {
    const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let m;
    while ((m = liRe.exec(exBlock[1])) !== null && examples.length < 5) {
      const parts = m[1].split(/<br\s*\/?>/i);
      const src = stripHtmlTags(parts[0] || "");
      const dst = stripHtmlTags(parts[1] || "");
      if (src) examples.push({ src, dst });
    }
  }

  return buildDictResponse({
    word,
    phonetics,
    meanings,
    forms,
    synonyms: [],
    phrases: [],
    examples,
  });
}

// ────────────────────────── 7. Weblio 词典 webliodict ───────────────────────

async function lookupWeblioDict(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word) throw new Error("Weblio Dict: empty query");

  const url = `https://ejje.weblio.jp/content/${encodeURIComponent(word)}`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  const phonetics = [];
  const meanings = [];
  const examples = [];

  // 1) 音标 phoneticEjjeDesc
  const phoneM = html.match(/class="[^"]*\bphoneticEjjeDesc\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  if (phoneM) {
    const text = stripHtmlTags(phoneM[1]);
    if (text) phonetics.push({ label: "IPA", text, audio: "" });
  }

  // 2) 主释义 content-explanation
  const mainExpM = html.match(/class="[^"]*\bcontent-explanation\b[^"]*"[^>]*>([\s\S]*?)<\/td>/i) ||
    html.match(/class="[^"]*\bcontent-explanation\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  if (mainExpM) {
    const defs = stripHtmlTags(mainExpM[1])
      .split(/[、;；]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (defs.length > 0) meanings.push({ pos: "", defs: defs.slice(0, 8) });
  }

  // 3) 补充 summaryM / level0 / intrst
  const summaryRe = /class="[^"]*\b(?:summaryM|level0)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:p|div)>/gi;
  let m;
  const extraDefs = [];
  while ((m = summaryRe.exec(html)) !== null && extraDefs.length < 6) {
    const t = stripHtmlTags(m[1]);
    if (t) extraDefs.push(t);
  }
  if (extraDefs.length > 0 && meanings.length === 0) {
    meanings.push({ pos: "", defs: extraDefs });
  }

  // 4) 例句 qotC (qotCE + qotCJ)
  const qotRe = /class="[^"]*\bqotCE\b[^"]*"[^>]*>([\s\S]*?)<\/p>[\s\S]*?class="[^"]*\bqotCJ\b[^"]*"[^>]*>([\s\S]*?)<\/p>/gi;
  while ((m = qotRe.exec(html)) !== null && examples.length < 5) {
    const src = stripHtmlTags(m[1]);
    const dst = stripHtmlTags(m[2]);
    if (src) examples.push({ src, dst });
  }

  return buildDictResponse({
    word,
    phonetics,
    meanings,
    forms: [],
    synonyms: [],
    phrases: [],
    examples,
  });
}

// ────────────────────────── 8. Gramota.ru gramotadict ───────────────────────

async function lookupGramotaDict(req, env) {
  const http = env.http;
  const word = extractLookupWord(req, env);
  if (!word || !/[\u0400-\u04FF]/.test(word)) {
    throw new Error("Gramota.ru only supports Russian Cyrillic words");
  }

  const url = `https://gramota.ru/poisk?query=${encodeURIComponent(word)}&mode=all`;
  const { body: html } = await fetchHtml(http, url, { method: "GET", signal: req.signal });

  const phonetics = [];
  const meanings = [];

  // 1) 重音标示 .hl-line / .cr-hl
  const stressM = html.match(/class="[^"]*\b(?:hl-line|cr-hl)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|p)>/i);
  if (stressM) {
    const stressed = stripHtmlTags(stressM[1]);
    if (stressed) phonetics.push({ label: "ru", text: stressed, audio: "" });
  }

  // 2) 释义项 .meta-dictionary-widget / .order-list .item / .description
  const itemRe = /class="[^"]*\b(?:item|description|dictionary-item)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:li|div|p)>/gi;
  const defs = [];
  let m;
  while ((m = itemRe.exec(html)) !== null && defs.length < 8) {
    const text = stripHtmlTags(m[1]);
    if (text && text.length >= 2) defs.push(text);
  }
  if (defs.length > 0) {
    meanings.push({ pos: "ru", defs });
  }

  return buildDictResponse(
    {
      word,
      phonetics,
      meanings,
      forms: [],
      synonyms: [],
      phrases: [],
      examples: [],
    },
    "ru"
  );
}

// ────────────────────────── 9. LLM 智能词典 llmdict ─────────────────────────

function getSecretFromSettings(serviceId, settings) {
  if (!settings || typeof settings !== "object") return "";
  const direct = settings[`secret_${serviceId}`];
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  if (settings.secrets && typeof settings.secrets[serviceId] === "string" && settings.secrets[serviceId].trim()) {
    return settings.secrets[serviceId].trim();
  }
  if (settings.secretObj) {
    try {
      const obj = typeof settings.secretObj === "string" ? JSON.parse(settings.secretObj) : settings.secretObj;
      if (obj && typeof obj[serviceId] === "string" && obj[serviceId].trim()) return obj[serviceId].trim();
    } catch {
      // ignore
    }
  }
  return "";
}

function getCustomGptEndpoint(id, settings) {
  if (!settings || typeof settings !== "object") return "";
  return String(
    settings[`${id}Endpoint`] ||
    settings[`${id}_endpoint`] ||
    settings[`${id}.endpoint`] ||
    settings[id]?.endpoint ||
    settings[id]?.endPoint ||
    ""
  ).trim();
}

function isLlmReady(id, settings, secretOverride) {
  if (id.startsWith("customgpt")) {
    return Boolean(getCustomGptEndpoint(id, settings));
  }
  const effectiveOverride =
    secretOverride === undefined
      ? getSecretFromSettings("llmdict", settings)
      : String(secretOverride || "").trim();
  const secret = effectiveOverride || getSecretFromSettings(id, settings);
  if (!secret) return false;
  if (id === "azuregpt") {
    const ep = String(
      settings.azuregptEndpoint || settings.azuregpt_endpoint || settings.azureGPT?.endPoint || ""
    ).trim();
    return Boolean(ep);
  }
  return true;
}

export function resolveLlmDictService(settings, secretOverride = "") {
  const override = String(secretOverride || "").trim() || getSecretFromSettings("llmdict", settings);
  const explicit = typeof settings?.llmdictService === "string" ? settings.llmdictService.trim() : "";
  if (explicit && LLM_CANDIDATE_IDS.includes(explicit)) {
    if (isLlmReady(explicit, settings, override)) {
      return explicit;
    }
  }
  const preferred = [];
  if (explicit) preferred.push(explicit);
  if (typeof settings?.translateService === "string" && LLM_CANDIDATE_IDS.includes(settings.translateService)) {
    preferred.push(settings.translateService);
  }
  const ordered = [...new Set([...preferred, ...LLM_CANDIDATE_IDS])];
  for (const id of ordered) {
    if (LLM_CANDIDATE_IDS.includes(id) && isLlmReady(id, settings, "")) {
      return id;
    }
  }
  if (override) {
    for (const id of ordered) {
      if (LLM_CANDIDATE_IDS.includes(id) && isLlmReady(id, settings, override)) {
        return id;
      }
    }
  }
  return null;
}

function pickAvailableLlmService(settings, secretOverride = "") {
  return resolveLlmDictService(settings, secretOverride);
}

function extractJsonFromLlmOutput(text) {
  const cleaned = String(text || "")
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1));
  }
  return JSON.parse(cleaned);
}

async function lookupLlmDict(req, env) {
  const languages = env?.languages || coreLanguages;
  const settings = req.settings || {};
  const word = extractLookupWord(req, env);
  if (!word) throw new Error("LLM Dict: empty query");

  const overrideSecret = String(req.secret || "").trim() || getSecretFromSettings("llmdict", settings);
  const chosenId = pickAvailableLlmService(settings, overrideSecret);
  if (!chosenId) {
    throw new Error(
      "LLM 智能词典需要至少配置一个可用 LLM 服务（ChatGPT / Claude / Gemini / AzureGPT / CustomGPT）。" +
      " (LLM Smart Dict requires at least one configured LLM service.)"
    );
  }

  const targetLangName =
    typeof languages?.getLangEnglishName === "function"
      ? languages.getLangEnglishName(req.to || "zh-Hans")
      : req.to || "Simplified Chinese";

  const contextHint =
    settings.attachDocContext && req.docContext && (req.docContext.title || req.docContext.excerpt)
      ? `\nContext: ${[req.docContext.title, req.docContext.excerpt].filter(Boolean).join(" — ").slice(0, 600)}`
      : "";

  const systemPrompt =
    `You are a concise multilingual lexicographer. Explain the word or term provided by the user in ${targetLangName}. ` +
    `Respond ONLY with a single valid JSON object (no markdown fences, no extra prose) matching this exact schema:\n` +
    `{"word":"<headword>","phonetics":[{"label":"IPA/UK/US/Pinyin","text":"/.../","audio":""}],` +
    `"meanings":[{"pos":"n./v./adj.","defs":["concise definition 1"]}],` +
    `"forms":[{"label":"plural/past/etc.","value":"..."}],` +
    `"synonyms":["..."],"phrases":[{"phrase":"...","meaning":"..."}],` +
    `"examples":[{"src":"example sentence in source language","dst":"translation in ${targetLangName}"}]}` +
    contextHint;

  const resolvedSecret = overrideSecret || getSecretFromSettings(chosenId, settings);
  const llmReq = {
    text: word,
    from: req.from || "auto",
    to: req.to || "zh-Hans",
    secret: resolvedSecret,
    settings: { ...settings, llmStream: false },
    signal: req.signal,
    systemPrompt,
    forceNonStream: true,
  };

  let res;
  if (typeof env?.callService === "function") {
    res = await env.callService(chosenId, llmReq);
  } else {
    const svc = LLM_SERVICES.find((s) => s.id === chosenId);
    if (!svc) throw new Error(`LLM Dict: service "${chosenId}" not found`);
    res = await svc.translate(llmReq, env);
  }

  const rawText = String(res?.text || "").trim();
  if (!rawText) throw new Error("LLM Dict: empty response from LLM");

  try {
    const parsed = extractJsonFromLlmOutput(rawText);
    return buildDictResponse(
      {
        word: parsed.word || word,
        phonetics: Array.isArray(parsed.phonetics) ? parsed.phonetics : [],
        meanings: Array.isArray(parsed.meanings) ? parsed.meanings : [],
        forms: Array.isArray(parsed.forms) ? parsed.forms : [],
        synonyms: Array.isArray(parsed.synonyms) ? parsed.synonyms : [],
        phrases: Array.isArray(parsed.phrases) ? parsed.phrases : [],
        examples: Array.isArray(parsed.examples) ? parsed.examples : [],
      },
      parsed.detectedFrom || undefined
    );
  } catch {
    // 小模型未严格输出 JSON 时优雅降级为纯文本词典卡片
    const fallbackText = rawText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
    return buildDictResponse({
      word,
      phonetics: [],
      meanings: [{ pos: "", defs: [fallbackText] }],
      forms: [],
      synonyms: [],
      phrases: [],
      examples: [],
      summaryText: fallbackText,
    });
  }
}

// ───────────────────────────── 导出 9 个词典服务 ────────────────────────────

export const DICT_SERVICES = [
  {
    id: "bingdict",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "必应词典(en→zh)",
    nameEn: "Bing Dict(en→zh)",
    needsSecret: false,
    translate: lookupBingDict,
  },
  {
    id: "cambridgedict",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "剑桥词典(en→多语)",
    nameEn: "Cambridge Dict(en→other)",
    needsSecret: false,
    translate: lookupCambridgeDict,
  },
  {
    id: "collinsdict",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "科林斯词典(en→zh)",
    nameEn: "Collins Dict(en→zh)",
    needsSecret: false,
    translate: lookupCollinsDict,
  },
  {
    id: "freedictionaryapi",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "FreeDictionaryAPI(en→en)",
    nameEn: "FreeDictionaryAPI(en→en)",
    needsSecret: false,
    translate: lookupFreeDictionaryApi,
  },
  {
    id: "gramotadict",
    type: "word",
    group: 0,
    hasAudio: false,
    nameZh: "Gramota.ru(ru)",
    nameEn: "Gramota.ru(ru)",
    needsSecret: false,
    translate: lookupGramotaDict,
  },
  {
    id: "haicidict",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "海词词典(en→zh)",
    nameEn: "Haici Dict(en→zh)",
    needsSecret: false,
    translate: lookupHaiciDict,
  },
  {
    id: "llmdict",
    type: "word",
    group: 0,
    hasAudio: false,
    nameZh: "LLM 智能词典",
    nameEn: "LLM Smart Dict",
    needsSecret: false,
    translate: lookupLlmDict,
  },
  {
    id: "webliodict",
    type: "word",
    group: 0,
    hasAudio: false,
    nameZh: "Weblio词典(en↔ja)",
    nameEn: "Weblio Dict(en↔ja)",
    needsSecret: false,
    translate: lookupWeblioDict,
  },
  {
    id: "youdaodict",
    type: "word",
    group: 0,
    hasAudio: true,
    nameZh: "有道词典(en↔zh)",
    nameEn: "Youdao Dict(en↔zh)",
    needsSecret: false,
    translate: lookupYoudaoDict,
  },
];
