// 纯标准 Web / ES2022 文本处理核心模块
// 零 Node 内置模块，零动态代码执行，内置 ReDoS 保护以兼容 Morz Watchdog。

const TEXT_ENCODER = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

const WORD_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "word" })
    : null;

const SENTENCE_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "sentence" })
    : null;

const KNOWN_DUNDERS = new Set([
  "__proto__",
  "__init__",
  "__new__",
  "__del__",
  "__str__",
  "__repr__",
  "__name__",
  "__main__",
  "__file__",
  "__doc__",
  "__dict__",
  "__class__",
  "__dirname",
  "__filename",
  "__esModule",
]);

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function utf8ByteLength(str) {
  if (TEXT_ENCODER) return TEXT_ENCODER.encode(str).length;
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const cp = str.codePointAt(i);
    if (cp <= 0x7f) bytes += 1;
    else if (cp <= 0x7ff) bytes += 2;
    else if (cp <= 0xffff) bytes += 3;
    else {
      bytes += 4;
      i++;
    }
  }
  return bytes;
}

function codePointUtf8Bytes(cp) {
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/**
 * 清洗输入文本：
 * - 统一换行符为 \n
 * - Unicode NFKC 规范化
 * - 严格保留 \t (0x09) 与 \n (0x0A)，剥离其余 C0/C1 控制字符与 BOM
 * - 可选剥离由 splitChar 成对包裹的旧译文（防止二次划词套娃）
 */
export function normalizeText(str, { splitChar = "" } = {}) {
  if (typeof str !== "string") return "";

  let out = str.replace(/\r\n?/g, "\n").normalize("NFKC");
  // 移除 BOM，保留 \t (0x09) 和 \n (0x0A)，将其余控制字符转为空格
  out = out
    .replace(/\uFEFF/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, " ");

  const sc = typeof splitChar === "string" ? splitChar.normalize("NFKC").trim() : "";
  if (sc) {
    const esc = escapeRegExp(sc);
    // 先移除独占整行的包裹旧译文块，避免留下多余空行
    const blockRe = new RegExp(`(?:^|\\n)[ \\t]*${esc}[\\s\\S]*?${esc}[ \\t]*(?=\\n|$)`, "g");
    out = out.replace(blockRe, (match, offset) => (offset === 0 ? "" : ""));
    // 再移除行内成对包裹的旧译文
    const inlineRe = new RegExp(`([ ]*)${esc}[\\s\\S]*?${esc}([ ]*)`, "g");
    out = out.replace(inlineRe, (_, leftSp, rightSp) => (leftSp && rightSp ? " " : ""));
  }

  return out.trim();
}

function isUrlOrPathOrCodeRaw(raw) {
  // URL / 协议 / 邮箱
  if (/^(?:https?:\/\/|ftp:\/\/|file:\/\/|mailto:|tel:|data:|www\.)/i.test(raw)) return true;
  if (/[:/\\@#&=]/.test(raw)) return true;
  // 明显函数调用或索引表达式，如 foo() / arr[0]
  if (/\w\(\)$/.test(raw) || /\w\[[^\]]*\]$/.test(raw)) return true;
  // 内部点号（域名、文件名、属性访问、版本号、小数），如 foo.bar / text.js / 3.14
  if (/[A-Za-z0-9]\.[A-Za-z0-9]/.test(raw)) return true;
  return false;
}

function stripOuterWrappers(input) {
  let s = input;
  const symmetricWrappers = [
    ["***", "***"],
    ["**", "**"],
    ["___", "___"],
    ["__", "__"],
    ["~~", "~~"],
    ["==", "=="],
    ["``", "``"],
    ["`", "`"],
    ["*", "*"],
    ["_", "_"],
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
    ["<", ">"],
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
    ["«", "»"],
    ["「", "」"],
    ["『", "』"],
    ["【", "】"],
    ["（", "）"],
    ["《", "》"],
    ["〈", "〉"],
  ];

  for (let iter = 0; iter < 12 && s.length > 0; iter++) {
    const prev = s;

    // 1. 剥离成对的外围 Markdown 符号、括号与引号
    for (const [open, close] of symmetricWrappers) {
      if (s.length > open.length + close.length && s.startsWith(open) && s.endsWith(close)) {
        // 避免把已知 dunder 标识符剥离成普通词
        if (open === "__" && KNOWN_DUNDERS.has(s)) {
          break;
        }
        s = s.slice(open.length, s.length - close.length).trim();
        break;
      }
    }

    // 2. 剥离外侧残留引号/括号/句末标点与外围 Markdown 标记
    s = s
      .replace(/^["'“”‘’«»([{（【「『《〈*`~]+/, "")
      .replace(/[.,!?;:…—–"'“”‘’«»)\]}）】」』》〉*`~]+$/, "")
      .trim();

    if (s === prev) break;
  }

  return s;
}

function countWordSegments(str) {
  if (WORD_SEGMENTER) {
    let count = 0;
    for (const seg of WORD_SEGMENTER.segment(str)) {
      if (seg.isWordLike) {
        count++;
        if (count > 1) return count;
      }
    }
    return count;
  }
  const tokens =
    str.match(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu) || [];
  return tokens.length;
}

/**
 * 从选区文本中提取可查词典的单个词；若不是合法单词则返回 null。
 * - 剥离外围 Markdown 符号（**word**, `word`, _word_, 引号/括号/句末标点）
 * - 拒绝纯数字、URL、文件路径、代码标识符（snake_case/camelCase/带数字标识符/dunder 等）
 * - 保留连字符词（well-known）与撇号词（don't）
 * - 使用 Intl.Segmenter 验证恰好 1 个词
 */
export function extractSingleWord(str) {
  const normalized = normalizeText(str);
  if (!normalized) return null;
  if (/\s/.test(normalized)) return null;
  if (KNOWN_DUNDERS.has(normalized)) return null;

  // 在剥离括号前先拦截 URL / 路径 / 函数调用 / 邮箱 / 文件名
  if (isUrlOrPathOrCodeRaw(normalized)) return null;

  const cleaned = stripOuterWrappers(normalized);
  if (!cleaned || /\s/.test(cleaned) || cleaned.length > 80) return null;
  if (KNOWN_DUNDERS.has(cleaned)) return null;

  // 必须包含至少一个字母字符（同时排除纯数字与纯标点）
  if (!/\p{L}/u.test(cleaned)) return null;

  // 拒绝含数字、下划线、美元符或路径/标点噪声的代码标识符
  if (/[0-9_$./\\:@#?&=*`~]/.test(cleaned)) return null;

  // 拒绝 camelCase / PascalCase / 混合大写前缀（如 XMLHttpRequest）
  if (/[a-z][A-Z]/.test(cleaned) || /[A-Z]{2,}[a-z]/.test(cleaned)) return null;

  // 仅允许 Unicode 字母/组合音标，及词内连字符(-/‐)与撇号('/’)
  if (!/^[\p{L}\p{M}]+(?:[-‐'’][\p{L}\p{M}]+)*$/u.test(cleaned)) return null;

  // 连字符复合词（如 well-known、state-of-the-art）：最多 3 个连字符，防止长 slug 误入词典
  const hyphens = cleaned.match(/[-‐]/g);
  if (hyphens) {
    if (hyphens.length > 3) return null;
    // 将连字符合拢后交由 Intl.Segmenter 校验，既放行 Latin 连字符词，又拒绝如 "你好-世界" 的多词拼接
    const merged = cleaned.replace(/[-‐]/g, "");
    if (countWordSegments(merged) !== 1) return null;
    return cleaned;
  }

  // 用 Intl.Segmenter 验证恰好 1 词（原生兼容 don't、你好、こんにちは、안녕 等）
  if (countWordSegments(cleaned) !== 1) return null;
  return cleaned;
}

/**
 * 判断文本是否为可查词典的单个词。
 */
export function isSingleWord(str) {
  return extractSingleWord(str) !== null;
}

/**
 * 逐句拆分，返回 `{ text, sep }[]`，精确保留句间空格与换行，绝不吃掉空白。
 */
export function splitSentences(text) {
  if (typeof text !== "string" || !text) return [];
  const normalized = text.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return [];

  const rawPieces = [];
  if (SENTENCE_SEGMENTER) {
    for (const seg of SENTENCE_SEGMENTER.segment(normalized)) {
      if (seg.segment) rawPieces.push(seg.segment);
    }
  } else {
    const re = /[^\n.?!…。？！]+(?:[.?!…。？！]+["”’』」)\]]*)?[ \t]*\n*|\n+/g;
    let m;
    while ((m = re.exec(normalized)) !== null) {
      if (m[0]) rawPieces.push(m[0]);
    }
  }

  const out = [];
  for (const piece of rawPieces) {
    const leadMatch = piece.match(/^\s+/);
    const leadWs = leadMatch ? leadMatch[0] : "";
    const rest = leadWs ? piece.slice(leadWs.length) : piece;

    // 纯空白片段（如段落间的空行 \n）：追加到上一句的 sep
    if (!rest) {
      if (out.length > 0) {
        out[out.length - 1].sep += piece;
      }
      continue;
    }

    // 句首空白归入上一句的 sep，保证拼接完全还原句间空白
    if (leadWs && out.length > 0) {
      out[out.length - 1].sep += leadWs;
    }

    const trailMatch = rest.match(/\s+$/);
    const trailWs = trailMatch ? trailMatch[0] : "";
    const body = trailWs ? rest.slice(0, rest.length - trailWs.length) : rest;

    if (body) {
      out.push({ text: body, sep: trailWs });
    } else if (out.length > 0) {
      out[out.length - 1].sep += trailWs;
    }
  }

  return out;
}

function findMaxEndWithinLimit(s, start, maxLen, byBytes) {
  if (!byBytes) {
    let end = Math.min(s.length, start + maxLen);
    // 避免切在 UTF-16 代理对中间
    if (end > start && end < s.length) {
      const prevCode = s.charCodeAt(end - 1);
      if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
        if (end - 1 > start) end -= 1;
        else end = Math.min(s.length, end + 1);
      }
    }
    return end;
  }

  let bytes = 0;
  let i = start;
  while (i < s.length) {
    const cp = s.codePointAt(i);
    const charUnits = cp > 0xffff ? 2 : 1;
    const charBytes = codePointUtf8Bytes(cp);
    if (bytes + charBytes > maxLen) {
      // 保证至少推进一个完整码点，防止极小 maxLen 死循环
      if (i === start) return i + charUnits;
      break;
    }
    bytes += charBytes;
    i += charUnits;
  }
  return i;
}

/**
 * 按字符数或 UTF-8 字节数切块：
 * - 优先在段落 (\n\n) -> 换行 (\n) -> 句末 -> 空白/标点处切分
 * - 不拆散 UTF-16 代理对
 * - 严格保证 chunks.join("") === text，绝不丢字符
 */
export function chunkText(text, maxLen, { byBytes = false } = {}) {
  const s = String(text ?? "");
  if (!s) return [];
  if (!Number.isFinite(maxLen) || maxLen <= 0) return [s];

  const totalLen = byBytes ? utf8ByteLength(s) : s.length;
  if (totalLen <= maxLen) return [s];

  const out = [];
  let start = 0;

  while (start < s.length) {
    const maxEnd = findMaxEndWithinLimit(s, start, maxLen, byBytes);
    if (maxEnd >= s.length) {
      out.push(s.slice(start));
      break;
    }

    const minCut = start + Math.floor((maxEnd - start) * 0.5);
    let cut = -1;

    // 1. 段落边界 \n\n
    const paraIdx = s.lastIndexOf("\n\n", maxEnd - 2);
    if (paraIdx >= start && paraIdx + 2 > minCut && paraIdx + 2 <= maxEnd) {
      cut = paraIdx + 2;
    }

    // 2. 单换行边界 \n
    if (cut < 0) {
      const nlIdx = s.lastIndexOf("\n", maxEnd - 1);
      if (nlIdx >= start && nlIdx + 1 > minCut && nlIdx + 1 <= maxEnd) {
        cut = nlIdx + 1;
      }
    }

    // 3. 句末边界
    if (cut < 0) {
      for (let i = maxEnd; i > minCut; i--) {
        const ch = s[i - 1];
        if (ch === "。" || ch === "！" || ch === "？") {
          cut = i;
          break;
        }
        if ((ch === "." || ch === "!" || ch === "?") && i < s.length && /\s/.test(s[i])) {
          cut = i + 1 <= maxEnd ? i + 1 : i;
          break;
        }
        if (
          (ch === " " || ch === "\t") &&
          i - 2 >= start &&
          (s[i - 2] === "." || s[i - 2] === "!" || s[i - 2] === "?")
        ) {
          cut = i;
          break;
        }
      }
    }

    // 4. 空格或常见分隔标点
    if (cut < 0) {
      for (let i = maxEnd; i > minCut; i--) {
        const ch = s[i - 1];
        if (ch === " " || ch === "\t" || ch === "，" || ch === "；" || ch === "、" || ch === "," || ch === ";") {
          cut = i;
          break;
        }
      }
    }

    // 5. 硬切（已在码点边界）
    if (cut <= start) {
      cut = maxEnd;
    }

    out.push(s.slice(start, cut));
    start = cut;
  }

  return out;
}

/**
 * 移除大模型思维链标签 <think>...</think>（含流式未闭合的尾部 <think>...）。
 */
export function stripThinkingTags(str) {
  const s = String(str ?? "");
  if (!s) return "";
  return s.replace(/<think(?:\s[^>]*)?>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
}

const MAX_USER_REGEX_LEN = 200;

function readQuantifierAt(pattern, idx) {
  const ch = pattern[idx];
  if (ch === "+" || ch === "*") {
    const next = pattern[idx + 1] === "?" ? idx + 2 : idx + 1;
    return { repeatable: true, unlimited: true, end: next };
  }
  if (ch === "?") {
    const next = pattern[idx + 1] === "?" ? idx + 2 : idx + 1;
    return { repeatable: false, unlimited: false, end: next };
  }
  if (ch === "{") {
    const m = pattern.slice(idx).match(/^\{(\d+)(?:,(\d*))?\}\??/);
    if (m) {
      const min = Number(m[1]);
      const maxStr = m[2];
      const max = maxStr === undefined ? min : maxStr === "" ? Infinity : Number(maxStr);
      const tooLarge = min > 100 || (Number.isFinite(max) && max > 100);
      return {
        repeatable: max > 1,
        unlimited: max === Infinity,
        tooLarge,
        end: idx + m[0].length,
      };
    }
  }
  return null;
}

/**
 * 静态检测明显 ReDoS 高危模式（嵌套量词、大重复次数、反向引用、连续无界通配等），
 * 防止用户正则卡死主线程并触发 Morz Watchdog。
 */
function isUnsafeRegexPattern(pattern) {
  if (typeof pattern !== "string" || pattern.length === 0 || pattern.length > MAX_USER_REGEX_LEN) {
    return true;
  }

  // 拒绝反向引用（易与量词组合出指数回溯）
  let inCharClass = false;
  let wildcardQuantCount = 0;
  const groupStack = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1];
      if (!inCharClass && next >= "1" && next <= "9") return true;
      i++;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(") {
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      continue;
    }
    if (ch === "|") {
      if (groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasAlternation = true;
      }
      continue;
    }
    if (ch === ")") {
      const grp = groupStack.pop();
      const q = readQuantifierAt(pattern, i + 1);
      if (q) {
        if (q.tooLarge) return true;
        if (grp && q.repeatable) {
          // 组内含可重复量词或分支，且组本身带重复量词 -> 高危嵌套回溯（如 (a+)+, (a|aa)+）
          if (grp.hasQuantifier || grp.hasAlternation) return true;
        }
        if (groupStack.length > 0 && q.repeatable) {
          groupStack[groupStack.length - 1].hasQuantifier = true;
        }
        i = q.end - 1;
      } else if (grp && grp.hasQuantifier && groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasQuantifier = true;
      }
      continue;
    }

    // 检查普通原子后的量词
    const q = readQuantifierAt(pattern, i + 1);
    if (q) {
      if (q.tooLarge) return true;
      if (q.repeatable) {
        if (groupStack.length > 0) {
          groupStack[groupStack.length - 1].hasQuantifier = true;
        }
        if (ch === "." && q.unlimited) {
          wildcardQuantCount++;
          if (wildcardQuantCount > 4) return true;
        }
      }
      // 紧跟双重无界量词（如 .*.* 或 .+.+）
      if (ch === "." && q.unlimited && pattern[q.end] === ".") {
        const q2 = readQuantifierAt(pattern, q.end + 1);
        if (q2 && q2.unlimited) return true;
      }
      i = q.end - 1;
    }
  }

  return false;
}

/**
 * 安全执行全局正则替换：限制长度 ≤ 200 并拒绝明显嵌套量词高危模式。
 */
export function safeRegexReplace(text, patternStr, replacement = "") {
  const input = String(text ?? "");
  const pattern = String(patternStr ?? "");
  if (!pattern) return input;
  if (isUnsafeRegexPattern(pattern)) return input;
  try {
    const re = new RegExp(pattern, "g");
    return input.replace(re, replacement);
  } catch {
    return input;
  }
}

/**
 * 译文后处理：可选清理 <think> 标签与空行，应用安全用户正则。
 */
export function stripResult(text, { stripEmptyLines = false, resultRegex = "", regex = "" } = {}) {
  let out = String(text ?? "");
  if (stripEmptyLines) {
    out = stripThinkingTags(out);
    out = out
      .replace(/\r\n?/g, "\n")
      .replace(/^[ \t]*\n+/g, "")
      .replace(/\n(?:[ \t]*\n)+/g, "\n")
      .trim();
  }
  const pattern = resultRegex || regex || "";
  if (pattern) {
    out = safeRegexReplace(out, pattern, "");
  }
  return out;
}

function choosePlaceholderPrefix(source) {
  let prefix = "MZT";
  let suffix = 1;
  while (source.includes(`@@${prefix}`)) {
    prefix = `MZTK${suffix++}X`;
  }
  return prefix;
}

/**
 * 线性扫描单行内联数学公式 $...$（避免误匹配货币如 "$5 and $10"，无 ReDoS 风险）。
 */
function protectInlineMath(input, makeToken) {
  let out = "";
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];
    // 跳过转义字符
    if (ch === "\\" && i + 1 < n) {
      out += input.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch !== "$") {
      out += ch;
      i++;
      continue;
    }
    // $$ 或紧跟空白/换行：非内联公式起点
    const next = i + 1 < n ? input[i + 1] : "";
    if (!next || next === "$" || next === "\n" || next === " " || next === "\t") {
      out += ch;
      i++;
      continue;
    }

    // 在同一行内寻找闭合 $
    let j = i + 1;
    let foundClose = -1;
    while (j < n && input[j] !== "\n") {
      if (input[j] === "\\" && j + 1 < n) {
        j += 2;
        continue;
      }
      if (input[j] === "$") {
        // 闭合 $ 前不可为空白，且其后不紧跟数字（排除 "$5 ... $10"）
        const beforeClose = input[j - 1];
        const afterClose = j + 1 < n ? input[j + 1] : "";
        if (beforeClose !== " " && beforeClose !== "\t" && !(afterClose >= "0" && afterClose <= "9")) {
          foundClose = j;
        }
        break;
      }
      j++;
    }

    if (foundClose !== -1) {
      const raw = input.slice(i, foundClose + 1);
      out += makeToken(raw);
      i = foundClose + 1;
    } else {
      out += ch;
      i++;
    }
  }

  return out;
}

/**
 * 线性扫描围栏代码块（```...``` 或 ~~~...~~~），支持空代码块、多行代码块、
 * 多个代码块与未闭合代码块，完全避免正则 /m 模式下 $ 提前截断的问题。
 */
function protectFencedCodeBlocks(input, makeToken) {
  const lines = input.split("\n");
  const out = [];
  const openRe = /^[ \t]{0,3}(`{3,}|~{3,})/;
  let i = 0;

  while (i < lines.length) {
    const m = lines[i].match(openRe);
    if (!m) {
      out.push(lines[i]);
      i++;
      continue;
    }

    const fenceChar = m[1][0];
    const fenceLen = m[1].length;
    const closeRe = new RegExp(`^[ \\t]{0,3}${escapeRegExp(fenceChar)}{${fenceLen},}[ \\t]*\\r?$`);
    const start = i;
    i++;
    while (i < lines.length) {
      if (closeRe.test(lines[i])) {
        i++;
        break;
      }
      i++;
    }
    const block = lines.slice(start, i).join("\n");
    if (block.endsWith("\r")) {
      out.push(`${makeToken(block.slice(0, -1))}\r`);
    } else {
      out.push(makeToken(block));
    }
  }

  return out.join("\n");
}

/**
 * 保护 Markdown 语法与 LaTeX 公式：
 * 代码块、行内代码、$$...$$ / $...$ 公式、[[wikilink]]、[text](url) 的 URL 与 HTML 标签。
 */
export function protectMarkdown(text, opts = {}) {
  const src = String(text ?? "");
  if (!src) return { text: "", tokens: [] };

  const {
    code = true,
    math = true,
    wikilinks = true,
    links = true,
    html = true,
  } = opts || {};

  const prefix = choosePlaceholderPrefix(src);
  const tokens = [];

  const makeToken = (raw) => {
    const placeholder = `@@${prefix}${tokens.length}@@`;
    tokens.push({ placeholder, raw });
    return placeholder;
  };

  let out = src;

  // 1. 围栏代码块（```...``` 或 ~~~...~~~）与行内代码
  if (code) {
    out = protectFencedCodeBlocks(out, makeToken);
    // 2. 行内代码（支持单反引号与多反引号）
    out = out.replace(/(`+)(?!`)(?:(?!\1)[^\n])+?\1/g, (match) => makeToken(match));
  }

  // 3. 块级数学公式 $$...$$ / \[...\] 与行内公式 $...$ / \(...\)
  if (math) {
    out = out.replace(/(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$/g, (match) => makeToken(match));
    out = out.replace(/(?<!\\)\\\[[\s\S]+?(?<!\\)\\\]/g, (match) => makeToken(match));
    out = out.replace(/(?<!\\)\\\([^\n]+?(?<!\\)\\\)/g, (match) => makeToken(match));
    out = protectInlineMath(out, makeToken);
  }

  // 4. 双链 [[wikilink]] 与嵌入 ![[embed]]
  if (wikilinks) {
    out = out.replace(/!?\[\[[^\]\n]+\]\]/g, (match) => makeToken(match));
  }

  // 5. Markdown 图片 ![alt](url) 整块原子保护（避免 Morz 的 ![|center|240](...) 属性或文件名被误译）
  if (links) {
    out = out.replace(
      /!\[(?:[^\]\n\\]|\\.)*\]\(((?:[^()\n\\]|\\.|\([^()\n]*\))+)\)/g,
      (match) => (match.includes(`@@${prefix}`) ? match : makeToken(match))
    );

    // 5b. Markdown 链接 [text](url)：若链接文字本身就是 URL 则整体保护，否则仅保护 URL 让链接文字自然参与翻译
    out = out.replace(
      /(\[(?:[^\]\n\\]|\\.)*\])\(((?:[^()\n\\]|\\.|\([^()\n]*\))+)\)/g,
      (match, label, urlPart) => {
        if (!urlPart || urlPart.includes(`@@${prefix}`)) return match;
        const innerLabel = label.slice(1, -1).trim();
        if (!innerLabel || /^(?:https?:\/\/|ftp:\/\/|mailto:|www\.)/i.test(innerLabel)) {
          return makeToken(match);
        }
        return `${label}(${makeToken(urlPart)})`;
      }
    );
  }

  // 6. HTML 注释与标签（含自动链接 <https://...>）及裸 URL
  if (html) {
    out = out.replace(/<!--[\s\S]*?-->/g, (match) => makeToken(match));
    out = out.replace(/<https?:\/\/[^>\s]+>/gi, (match) => makeToken(match));
    out = out.replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*?)?\s*\/?>/g, (match) => makeToken(match));
  }
  if (links) {
    out = out.replace(/(?<![(\["'=@])https?:\/\/[^\s<>)\]"'`]+/gi, (match) => {
      if (match.includes(`@@${prefix}`)) return match;
      // 去掉句末常见紧贴标点，避免把句尾标点吞进 URL token
      const clean = match.replace(/[.,;:!?。，；：！？]+$/, "");
      const suffix = match.slice(clean.length);
      return clean ? `${makeToken(clean)}${suffix}` : match;
    });
  }

  return { text: out, tokens };
}

function buildTolerantPlaceholderRegex(placeholder) {
  // 标准格式 @@MZT0@@ -> 容忍内部插空格、大小写变更、全角 ＠、可选连字符/下划线
  const std = placeholder.match(/^@@([A-Za-z0-9_]+?)(\d+)@@$/);
  if (std) {
    const tagChars = std[1].split("").map(escapeRegExp).join("[ \\t]*");
    const digits = std[2].split("").join("[ \\t]*");
    return new RegExp(
      `(?:[@＠][ \\t]*){2}${tagChars}[ \\t_-]*${digits}(?:[ \\t]*[@＠]){2}`,
      "gi"
    );
  }
  // 通用回退（支持测试自定义占位符）
  const body = placeholder
    .split("")
    .filter((c) => !/\s/.test(c))
    .map(escapeRegExp)
    .join("[ \\t]*");
  return new RegExp(body, "gi");
}

/**
 * 将译文中的占位符还原为原始 Markdown / LaTeX 片段。
 * 容忍翻译引擎在占位符内部或链接括号两侧添加空格或改变大小写。
 */
export function restoreMarkdown(translated, tokens) {
  let out = String(translated ?? "");
  if (!out || !Array.isArray(tokens) || tokens.length === 0) return out;

  for (let i = tokens.length - 1; i >= 0; i--) {
    const tok = tokens[i];
    if (!tok || typeof tok.placeholder !== "string") continue;
    const raw = String(tok.raw ?? "");
    const coreRe = buildTolerantPlaceholderRegex(tok.placeholder);

    // 若占位符位于 Markdown 链接 ]( ... ) 内，顺带清理翻译引擎在括号内侧加的空格
    const linkRe = new RegExp(`\\]\\([ \\t]*(?:${coreRe.source})[ \\t]*\\)`, "gi");
    out = out.replace(linkRe, () => `](${raw})`);

    // 常规替换（使用函数回调防止 raw 中 $$ / $& 被 JS replace 特殊解析）
    out = out.replace(coreRe, () => raw);
  }

  return out;
}

const CJK_CHAR_RE = /[\u3000-\u303F\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/**
 * 拼接模式智能连接：中文/日文/全角与标点之间不强插空格，西文词句之间自动补单空格。
 */
export function smartJoinConcat(prev, next) {
  const a = String(prev ?? "");
  const b = String(next ?? "");
  if (!a) return b;
  if (!b) return a;

  if (/\s$/.test(a) || /^\s/.test(b)) return a + b;
  const lastChar = a[a.length - 1];
  const firstChar = b[0];

  if (CJK_CHAR_RE.test(lastChar) || CJK_CHAR_RE.test(firstChar)) return a + b;
  if (/^[,.;:!?)\]}%'"”’）】》」』、，。！？；：]/.test(firstChar)) return a + b;
  if (/[(\[{'"“‘（【《「『-]$/.test(lastChar)) return a + b;

  return `${a} ${b}`;
}

function toBlockquoteLines(str) {
  return String(str ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");
}

/**
 * 格式化「加入笔记」插入内容：
 * - append：绝不重复原文，返回 `{ text: "\n\n" + result, replaceRange: false }`
 * - blockquote：在选区后追加 Markdown 引用块
 * - callout：在选区后追加可折叠 Callout 块
 * - replace：直接替换原文（`replaceRange: true`）
 * - custom：按模板替换 {{raw}}/{{result}}/{{service}}/{{splitChar}}；含 {{raw}} 时 `replaceRange: true`
 */
export function formatNoteInsertion({
  raw = "",
  result = "",
  service = "",
  mode = "append",
  template = "",
  splitChar = "",
} = {}) {
  const rawStr = String(raw ?? "");
  const resStr = String(result ?? "");
  const svcStr = String(service ?? "");
  const scStr = String(splitChar ?? "");
  const m = String(mode || "append").trim().toLowerCase();

  if (m === "replace") {
    return { text: resStr, replaceRange: true };
  }

  if (m === "blockquote") {
    return {
      text: `\n\n${toBlockquoteLines(resStr)}`,
      replaceRange: false,
    };
  }

  if (m === "callout") {
    const title = svcStr ? `Translation (${svcStr})` : "Translation";
    return {
      text: `\n\n> [!note]- ${title}\n${toBlockquoteLines(resStr)}`,
      replaceRange: false,
    };
  }

  if (m === "custom") {
    const tpl = typeof template === "string" && template.length > 0 ? template : "\n> {{result}}\n";
    const hasRaw = tpl.includes("{{raw}}");
    const rendered = tpl
      .replace(/\{\{raw\}\}/g, () => rawStr)
      .replace(/\{\{result\}\}/g, () => resStr)
      .replace(/\{\{service\}\}/g, () => svcStr)
      .replace(/\{\{splitChar\}\}/g, () => scStr);
    return { text: rendered, replaceRange: hasRaw };
  }

  // 默认 append：绝不重复插入原文
  return {
    text: `\n\n${resStr}`,
    replaceRange: false,
  };
}

/**
 * 将整篇 Markdown 文档拆分为结构化块，供整篇文档翻译使用：
 * `frontmatter` | `code` | `blank` | `heading` | `text`
 * 满足 `blocks.map(b => b.raw).join("\n") === normalizedContent`。
 */
export function parseMarkdownBlocks(content) {
  const src = String(content ?? "");
  if (!src) return [];

  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  // 1. YAML Frontmatter（仅当首行精确为 --- 且存在闭合行 --- 或 ...）
  if (lines[0] === "---") {
    let closeIdx = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j] === "---" || lines[j] === "...") {
        closeIdx = j;
        break;
      }
    }
    if (closeIdx !== -1) {
      blocks.push({
        type: "frontmatter",
        raw: lines.slice(0, closeIdx + 1).join("\n"),
      });
      i = closeIdx + 1;
    }
  }

  const fenceOpenRe = /^[ \t]{0,3}(`{3,}|~{3,})/;
  const headingRe = /^([ \t]{0,3}#{1,6}[ \t]+)(.*)$/;

  while (i < lines.length) {
    const line = lines[i];

    // 2. 空行
    if (/^[ \t]*$/.test(line)) {
      blocks.push({ type: "blank", raw: line });
      i++;
      continue;
    }

    // 3. 围栏代码块（``` 或 ~~~）
    const fenceMatch = line.match(fenceOpenRe);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const closeRe = new RegExp(`^[ \\t]{0,3}${escapeRegExp(fenceChar)}{${fenceLen},}[ \\t]*$`);
      const start = i;
      i++;
      while (i < lines.length) {
        if (closeRe.test(lines[i])) {
          i++;
          break;
        }
        i++;
      }
      blocks.push({
        type: "code",
        raw: lines.slice(start, i).join("\n"),
      });
      continue;
    }

    // 4. ATX 标题
    const headMatch = line.match(headingRe);
    if (headMatch) {
      blocks.push({
        type: "heading",
        raw: line,
        prefix: headMatch[1],
        body: headMatch[2],
      });
      i++;
      continue;
    }

    // 5. 普通文本块（聚合连续非空、非围栏、非标题行）
    const start = i;
    i++;
    while (i < lines.length) {
      const cur = lines[i];
      if (/^[ \t]*$/.test(cur) || fenceOpenRe.test(cur) || headingRe.test(cur)) {
        break;
      }
      i++;
    }
    const textChunk = lines.slice(start, i).join("\n");
    blocks.push({
      type: "text",
      raw: textChunk,
      body: textChunk,
    });
  }

  return blocks;
}

const MD_STRUCTURAL_LINE_RE =
  /^[ \t]*(?:#{1,6}[ \t]|>[ \t]?|[-*+•◦▪▸‣][ \t]|\d+[.)][ \t]|[（(][a-zA-Z0-9一二三四五六七八九十]+[）)][ \t]|\||```|~~~|\$\$|(?:-{3,}|\*{3,}|_{3,}|={3,})[ \t]*$)/;

const SENTENCE_END_RE = /[.!?:;。！？：；…»”"'\])]\s*$/;
const ACADEMIC_ABBREV_END_RE =
  /(?:^|[\s(])(?:e\.g|i\.e|et\s+al|etc|vs|cf|al|fig|figs|eq|eqs|tab|ref|refs|sec|ch|chap|vol|no|nos|pp|p|dr|mr|mrs|ms|prof|st|inc|ltd|dept|univ|approx|resp|est|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.$/i;
const GENUINE_HYPHEN_PREFIX_RE =
  /(?:^|[\s([{"'“‘])(?:self|non|pre|post|multi|anti|sub|super|inter|intra|cross|high|low|long|short|well|real|full|half|mid|semi|co|re|ex|pro|anti|quasi|pseudo|meta|micro|macro|nano|bio|geo|eco|auto|two|three|four|state|end|open|free|fine|wide|time|data|deep|zero|one|e|x|t|n)-$/i;
const CJK_TAIL_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]$/;
const CJK_HEAD_RE = /^[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const PDF_SECTION_HEADING_RE =
  /^(?:(?:\d+(?:\.\d+)*\.?|[IVX]+\.)\s+[A-Z\u4e00-\u9fff]|(?:Abstract|Introduction|Background|Methods?|Methodology|Results?|Discussion|Conclusion|Conclusions|References|Acknowledgments?|Appendix|Keywords?|摘要|引言|方法|结果|讨论|结论|参考文献)\b)/;
const PDF_CAPTION_START_RE = /^(?:Fig(?:ure|\.)?|Table|Tab\.|Algorithm|Eq(?:uation|\.)?|Scheme|图|表)\s*\d+/i;
const PDF_PAGE_NOISE_RE =
  /^(?:[-–—·•\s]*\d{1,4}[-–—·•\s]*|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|\d+\s*\/\s*\d+|第\s*\d+\s*页(?:\s*共\s*\d+\s*页)?)$/i;

const PDF_LIGATURE_MAP = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
  "\u0132": "IJ",
  "\u0133": "ij",
};

const PDF_LIGATURE_RE = /[\uFB00-\uFB06\u0132\u0133]/g;

/**
 * 判断一行尾部是否真正构成句末（排除 e.g. / i.e. / et al. / Fig. / Eq. / Dr. 等学术缩写）
 */
function isRealSentenceEnd(lineTrimmed) {
  if (!SENTENCE_END_RE.test(lineTrimmed)) return false;
  if (ACADEMIC_ABBREV_END_RE.test(lineTrimmed)) return false;
  return true;
}

/**
 * 智能合并学术 PDF / 排版复制引入的句中硬换行：
 * - 严格保留空行分段、围栏代码块、数学公式块（$$...$$）、标题、列表、引用、表格；
 * - 自动修复英文断词连字符（含 - / ‐ / ‑ / − / 软连字符），同时保留 self-attention 等真实复合词连字符；
 * - 识别 e.g. / et al. / Fig. / Eq. 等学术缩写，避免误断句；
 * - 仅合并非句末标点结尾的相邻普通正文行，避免翻译把半截英文翻碎。
 */
export function mergePdfLineBreaks(str) {
  if (typeof str !== "string" || !str.includes("\n")) return typeof str === "string" ? str : "";

  const lines = str.replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  let inMath = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inFence) {
      out.push(line);
      const closeM = line.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/);
      if (closeM && closeM[1][0] === fenceChar && closeM[1].length >= fenceLen) {
        inFence = false;
      }
      continue;
    }

    const openFence = line.match(/^[ \t]*(`{3,}|~{3,})/);
    if (openFence) {
      inFence = true;
      fenceChar = openFence[1][0];
      fenceLen = openFence[1].length;
      out.push(line);
      continue;
    }

    if (/^[ \t]*\$\$[ \t]*$/.test(line)) {
      inMath = !inMath;
      out.push(line);
      continue;
    }
    if (inMath) {
      out.push(line);
      continue;
    }

    if (!trimmed || MD_STRUCTURAL_LINE_RE.test(line)) {
      out.push(line);
      continue;
    }

    if (out.length === 0) {
      out.push(line);
      continue;
    }

    const prev = out[out.length - 1];
    const prevTrim = prev.trimEnd();
    if (!prevTrim || MD_STRUCTURAL_LINE_RE.test(prev)) {
      out.push(line);
      continue;
    }

    // 明显的下一段标题 / 图表题注起点：保留换行不黏连
    if ((PDF_CAPTION_START_RE.test(trimmed) || PDF_SECTION_HEADING_RE.test(trimmed)) && isRealSentenceEnd(prevTrim)) {
      out.push(line);
      continue;
    }

    // 软连字符断词（U+00AD）：总是无缝拼接
    if (prevTrim.endsWith("\u00AD") && /^[A-Za-z]/.test(trimmed)) {
      out[out.length - 1] = prevTrim.slice(0, -1) + trimmed;
      continue;
    }

    // 英文 PDF 断词连字符（"vege-" + "tation" -> "vegetation"），但保护 self-attention / non-linear 等真实复合前缀
    if (/[A-Za-z]{2,}[-‐‑−]$/.test(prevTrim) && /^[a-z]/.test(trimmed)) {
      const normalizedPrev = prevTrim.slice(0, -1) + "-";
      if (GENUINE_HYPHEN_PREFIX_RE.test(normalizedPrev)) {
        out[out.length - 1] = normalizedPrev + trimmed;
      } else {
        out[out.length - 1] = prevTrim.slice(0, -1) + trimmed;
      }
      continue;
    }

    // 真实句末标点结尾则保留原换行（排除 Fig. / et al. / e.g. 等缩写）
    if (isRealSentenceEnd(prevTrim)) {
      out.push(line);
      continue;
    }

    // 中日韩行间不插空格，拉丁/混排补单空格
    const joiner = CJK_TAIL_RE.test(prevTrim) && CJK_HEAD_RE.test(trimmed) ? "" : " ";
    out[out.length - 1] = `${prevTrim}${joiner}${trimmed}`;
  }

  return out.join("\n");
}

/**
 * 学术 PDF 文本深度清洗与重构（综合 zotero-pdf-translate / PDFMathTranslate / pdftotext++ / docpluck 实践）：
 * 1. 展开连字（ﬁ/ﬂ/ﬀ/ﬃ/ﬄ）与修复 LaTeX 拆分连字空格（coe ffi cient → coefficient）；
 * 2. 清除软连字符（\u00AD）、零宽字符与异常排版空白（NBSP / Hair Space）；
 * 3. 修复跨行与行内被空格撕裂的英文断词（imple- ment → implement），同时保护真实复合词（self-attention）；
 * 4. 过滤跨页选区夹带的孤立页码行（Page 12 of 34 / - 12 -）；
 * 5. 修复中文 PDF 常见的异常单字间空格（"这 是 测 试" → "这是测试"）；
 * 6. 规范化标点与引用括号间距（"[ 1 , 2 ]" → "[1, 2]"、"word ," → "word,"），再合并句中硬换行。
 */
export function optimizePdfText(str) {
  if (typeof str !== "string" || !str) return "";

  let out = str.replace(/\r\n?/g, "\n");

  // 1. 展开常见 PDF 排版连字
  out = out.replace(PDF_LIGATURE_RE, (ch) => PDF_LIGATURE_MAP[ch] || ch);

  // 2. 清除零宽字符与 BOM；将非断行/窄空格统一为普通空格（保留 \n 和 \t）
  out = out
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F]/g, " ");

  // 3. 软连字符（\u00AD）后跟换行直接合拢，其余孤立软连字符剔除
  out = out.replace(/\u00AD[ \t]*\n[ \t]*/g, "").replace(/\u00AD/g, "");

  // 4. 过滤多行跨页选区中间夹带的孤立页码行（绝不误删单行选中数字）
  const rawLines = out.split("\n");
  if (rawLines.length >= 3) {
    const filtered = [];
    for (let i = 0; i < rawLines.length; i++) {
      const cur = rawLines[i].trim();
      const prevNonEmpty = i > 0 ? rawLines[i - 1].trim() : "";
      const nextNonEmpty = i + 1 < rawLines.length ? rawLines[i + 1].trim() : "";
      if (
        cur &&
        prevNonEmpty &&
        nextNonEmpty &&
        PDF_PAGE_NOISE_RE.test(cur) &&
        /\p{L}/u.test(prevNonEmpty) &&
        /\p{L}/u.test(nextNonEmpty)
      ) {
        continue;
      }
      filtered.push(rawLines[i]);
    }
    out = filtered.join("\n");
  }

  // 5. 修复 PDF.js 拆散连字引入的词内空格（例如 "signi fi cant"、"coe ffi cient"、"di ff erent"）
  out = out.replace(/([A-Za-z]{2,})[ \t]+(ff[il]?|fi|fl)[ \t]+([a-z]{2,})/g, "$1$2$3");

  // 6. 合并句中硬换行与跨行断词连字符
  out = mergePdfLineBreaks(out);

  // 7. 修复行内被空格撕裂的断词连字符（例如 "imple- ment" -> "implement"），但保护复合词前缀与短语破折号
  out = out.replace(/\b([A-Za-z]{3,})[-‐‑][ \t]+([a-z]{2,})\b/g, (match, left, right) => {
    if (GENUINE_HYPHEN_PREFIX_RE.test(`${left}-`)) {
      return `${left}-${right}`;
    }
    // 右侧为常见独立介词/连词/冠词时，多为破折号停顿而非断词，保守保留
    if (/^(?:and|or|to|of|in|on|at|by|for|with|from|the|a|an|is|are|was|were|be|as|that|which|but|not)$/i.test(right)) {
      return match;
    }
    return `${left}${right}`;
  });

  // 8. 修复中文 PDF 异常字间空格（仅当单行内连续出现多处「汉字 汉字」且明显为 PDF 字距拆分时清理）
  out = out
    .split("\n")
    .map((line) => {
      const cjkGapMatches = line.match(/[\u4e00-\u9fff][ \t]+(?=[\u4e00-\u9fff])/g);
      let nextLine = line;
      if (cjkGapMatches && cjkGapMatches.length >= 2) {
        nextLine = nextLine.replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, "$1");
      }
      // 清除中文标点前后的多余空格
      nextLine = nextLine.replace(/[ \t]+([，。；：！？、）】》」』])/g, "$1");
      nextLine = nextLine.replace(/([，。；：！？、）】》」』])[ \t]+(?=[\u4e00-\u9fff])/g, "$1");
      nextLine = nextLine.replace(/([（【《「『])[ \t]+/g, "$1");
      // 规范化英文标点前多余空格与引用方括号空格（"[ 1 , 2 ]" -> "[1, 2]"）
      nextLine = nextLine.replace(/(\S)[ \t]+([,.;:!?])(?=\s|$|[)\]"'])/g, "$1$2");
      nextLine = nextLine.replace(/\[[ \t]*(\d+(?:[ \t]*[,–—-][ \t]*\d+)*)[ \t]*\]/g, (_, inner) => {
        const cleanInner = inner.replace(/[ \t]*,[ \t]*/g, ", ").replace(/[ \t]*([–—-])[ \t]*/g, "$1");
        return `[${cleanInner}]`;
      });
      // 折叠正文内部连续多空格（保留行首缩进）
      nextLine = nextLine.replace(/(\S)[ \t]{2,}/g, "$1 ");
      return nextLine.trimEnd();
    })
    .join("\n");

  // 9. 折叠 3 个以上连续空行为标准段落空行
  out = out.replace(/\n{3,}/g, "\n\n");

  return out.trim();
}

/**
 * 纯文本（.txt）选中内容优化：合并固定列宽（如 72/80 列）造成的句中硬换行，保留空行段落与缩进列表。
 */
export function optimizePlainText(str) {
  if (typeof str !== "string" || !str) return "";
  let out = str
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\u00A0/g, " ");
  out = mergePdfLineBreaks(out);
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

const PURE_MD_IMAGE_RE = /^!\[(?:[^\]\n\\]|\\.)*\]\((?:[^()\n\\]|\\.|\([^()\n]*\))+\)$/;
const PURE_REF_IMAGE_RE = /^!\[(?:[^\]\n\\]|\\.)*\]\[[^\]\n]*\]$/;
const PURE_LINKED_IMAGE_RE = /^\[!\[(?:[^\]\n\\]|\\.)*\]\((?:[^()\n\\]|\\.|\([^()\n]*\))+\)\]\((?:[^()\n\\]|\\.|\([^()\n]*\))+\)$/;
const PURE_WIKI_EMBED_RE = /^!\[\[[^\]\n]+\]\]$/;
const PURE_HTML_MEDIA_RE =
  /^(?:<img\b[^>]*\/?>|<video\b[\s\S]*?<\/video>|<audio\b[\s\S]*?<\/audio>|<iframe\b[\s\S]*?<\/iframe>|<svg\b[\s\S]*?<\/svg>|<br\s*\/?>|<hr\s*\/?>)$/i;
const PURE_BLOCK_MATH_RE = /^(?:\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])$/;
const PURE_INLINE_MATH_RE = /^(?:\$(?!\$)(?!\s)[^\n$]+?(?<!\s)\$|\\\([^\n]+?\\\))$/;
const PURE_FENCED_CODE_RE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\1[ \t]*$/;
const PURE_INLINE_CODE_RE = /^(`+)(?!`)(?:(?!\1)[^\n])+?\1$/;
const PURE_URL_RE = /^(?:<(?:https?|ftp|mailto|file):\/\/[^>\s]+>|(?:https?|ftp|file):\/\/\S+|mailto:\S+|www\.\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$/i;
const PURE_PATH_RE = /^(?:[A-Za-z]:[\\/][^\s]+|\/(?:Users|home|var|etc|opt|tmp|mnt|Volumes)\/[^\s]+|\.{1,2}\/[^\s]+)$/;
const PURE_HR_RE = /^(?:[-*_][ \t]*){3,}$/;
const PURE_HTML_COMMENT_RE = /^<!--[\s\S]*?-->$/;
const PURE_TAG_LIST_RE = /^(?:#[\p{L}\p{N}_/-]+(?:[ \t]+|$))+$/u;
const PURE_WIKI_LINK_RE = /^\[\[([^\]\n]+)\]\]$/;
const PURE_MD_LINK_RE = /^\[((?:[^\]\n\\]|\\.)*)\]\(((?:[^()\n\\]|\\.|\([^()\n]*\))+)\)$/;
const MEDIA_EXT_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|ico|avif|heic|mp4|webm|mov|mp3|wav|ogg|m4a|flac|pdf)$/i;

/**
 * 选区内容语义分类器（用于决定自动划词是否应该触发翻译，防止点击图片/公式/代码块/URL 误弹弹窗）：
 * 返回 { translatable: boolean, kind: "text"|"mixed"|"link"|"image"|"math"|"code"|"url"|"wikilink"|"symbol"|"empty", reason?: string }
 */
export function classifySelectionContent(raw, { splitChar = "" } = {}) {
  const s = normalizeText(raw, { splitChar });
  if (!s) {
    return { translatable: false, kind: "empty", reason: "empty" };
  }

  // 1. 整段均为图片 / 媒体嵌入（例如点击 Morz 中的 ![alt](assets/pasted.webp)、![[photo.png]]、徽章图 [![...](...)](...) 或引用图 ![alt][id]）
  const nonEmptyLines = s.split("\n").map((l) => l.trim()).filter(Boolean);
  if (
    nonEmptyLines.length > 0 &&
    nonEmptyLines.every(
      (l) =>
        PURE_MD_IMAGE_RE.test(l) ||
        PURE_REF_IMAGE_RE.test(l) ||
        PURE_LINKED_IMAGE_RE.test(l) ||
        PURE_WIKI_EMBED_RE.test(l) ||
        PURE_HTML_MEDIA_RE.test(l)
    )
  ) {
    return { translatable: false, kind: "image", reason: "image" };
  }
  if (PURE_HTML_MEDIA_RE.test(s)) {
    return { translatable: false, kind: "image", reason: "image" };
  }

  // 2. 纯数学公式（$...$ / $$...$$ / \[...\] / \(...\) / ```math ... ```）
  if (PURE_BLOCK_MATH_RE.test(s) || PURE_INLINE_MATH_RE.test(s)) {
    return { translatable: false, kind: "math", reason: "math" };
  }
  if (/^(`{3,}|~{3,})\s*(?:math|latex|tex)\b[^\n]*\n[\s\S]*?\n\1[ \t]*$/i.test(s)) {
    return { translatable: false, kind: "math", reason: "math" };
  }

  // 3. 纯围栏代码块或纯行内代码
  if (PURE_FENCED_CODE_RE.test(s) || PURE_INLINE_CODE_RE.test(s)) {
    return { translatable: false, kind: "code", reason: "code" };
  }

  // 4. 纯 URL / 邮箱 / 本地文件路径
  if (nonEmptyLines.every((l) => PURE_URL_RE.test(l) || PURE_PATH_RE.test(l))) {
    return { translatable: false, kind: "url", reason: "url" };
  }

  // 5. 纯分隔线 / HTML 注释 / 标签集合
  if (PURE_HR_RE.test(s) || PURE_HTML_COMMENT_RE.test(s) || PURE_TAG_LIST_RE.test(s)) {
    return { translatable: false, kind: "symbol", reason: "symbol" };
  }

  // 6. 纯 Wiki 双链 [[target]] 或 [[target|alias]]：若是文件/日期/锚点则不翻译；若有可读别名/自然词允许翻译
  const wikiM = s.match(PURE_WIKI_LINK_RE);
  if (wikiM) {
    const inner = wikiM[1].trim();
    const pipeIdx = inner.indexOf("|");
    const visible = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim();
    if (
      !visible ||
      visible.startsWith("#") ||
      MEDIA_EXT_RE.test(inner.split("|")[0].trim()) ||
      /^\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(visible) ||
      !/\p{L}/u.test(visible)
    ) {
      return { translatable: false, kind: "wikilink", reason: "wikilink" };
    }
    return { translatable: true, kind: "link" };
  }

  // 7. 纯 Markdown 链接 [label](url)：仅当 label 是自然语言且非 URL 时允许翻译
  const linkM = s.match(PURE_MD_LINK_RE);
  if (linkM) {
    const label = linkM[1].trim();
    if (!label || PURE_URL_RE.test(label) || PURE_PATH_RE.test(label) || !/\p{L}/u.test(label)) {
      return { translatable: false, kind: "url", reason: "url" };
    }
    return { translatable: true, kind: "link" };
  }

  // 8. 综合残余自然语言检验：剥离所有不可译语法后若已无任何字母字符（例如纯数字/公式+图片组合/纯符号）则拦截
  const { text: protectedStr, tokens } = protectMarkdown(s);
  const residual = protectedStr
    .replace(/@@MZT[A-Z0-9_]*\d+@@/g, " ")
    .replace(/\[((?:[^\]\n\\]|\\.)*)\]\(\s*\)/g, "$1");
  if (!/\p{L}/u.test(residual)) {
    // 推断主类型用于提示
    const hasImg = tokens.some((t) => /^!\[/.test(t.raw) || /^<img\b/i.test(t.raw));
    if (hasImg) return { translatable: false, kind: "image", reason: "image" };
    const hasMath = tokens.some((t) => /^\$/.test(t.raw));
    if (hasMath) return { translatable: false, kind: "math", reason: "math" };
    const hasCode = tokens.some((t) => /^[`~]/.test(t.raw));
    if (hasCode) return { translatable: false, kind: "code", reason: "code" };
    const hasUrl = tokens.some((t) => /^(?:https?:\/\/|<https?:\/\/)/i.test(t.raw));
    if (hasUrl) return { translatable: false, kind: "url", reason: "url" };
    return { translatable: false, kind: "symbol", reason: "symbol" };
  }

  return {
    translatable: true,
    kind: tokens.length > 0 ? "mixed" : "text",
  };
}
