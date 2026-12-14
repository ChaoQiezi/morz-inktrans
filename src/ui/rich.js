// 安全富文本与数学公式渲染器（供弹窗、侧栏与多引擎对比页统一使用）
// - 100% 标准 DOM API（document.createElement / textContent），零 innerHTML 注入风险
// - 零外部依赖内置 LaTeX 公式解析渲染（分式、根号、上下标、希腊字母、运算符、修饰符、矩阵/分段）
// - 若宿主 Morz 运行时提供原生 MathJax 引擎，则无缝异步增强为出版级 SVG 公式，失败时静默保留内置渲染
// - 优雅呈现 Markdown 样式（行内/块级代码、链接隐藏冗余 URL、双链胶囊、嵌入图片紧凑占位、粗斜删高亮）

const LATEX_SYMBOLS = {
  // 希腊字母（小写）
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ϵ",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "ϕ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  // 希腊字母（大写）
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  // 运算符、关系符与逻辑集合符号
  pm: "±",
  mp: "∓",
  times: "×",
  div: "÷",
  cdot: "·",
  ast: "∗",
  star: "⋆",
  circ: "∘",
  bullet: "•",
  oplus: "⊕",
  otimes: "⊗",
  odot: "⊙",
  le: "≤",
  leq: "≤",
  leqslant: "≤",
  ge: "≥",
  geq: "≥",
  geqslant: "≥",
  ne: "≠",
  neq: "≠",
  approx: "≈",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  equiv: "≡",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  infty: "∞",
  partial: "∂",
  nabla: "∇",
  sum: "∑",
  prod: "∏",
  coprod: "∐",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  to: "→",
  rightarrow: "→",
  longrightarrow: "⟶",
  leftarrow: "←",
  longleftarrow: "⟵",
  leftrightarrow: "↔",
  longleftrightarrow: "⟷",
  Rightarrow: "⇒",
  Longrightarrow: "⟹",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  iff: "⇔",
  implies: "⇒",
  mapsto: "↦",
  uparrow: "↑",
  downarrow: "↓",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  bigcup: "⋃",
  bigcap: "⋂",
  setminus: "∖",
  emptyset: "∅",
  varnothing: "∅",
  forall: "∀",
  exists: "∃",
  nexists: "∄",
  neg: "¬",
  lnot: "¬",
  land: "∧",
  wedge: "∧",
  lor: "∨",
  vee: "∨",
  therefore: "∴",
  because: "∵",
  perp: "⊥",
  parallel: "∥",
  angle: "∠",
  triangle: "△",
  degree: "°",
  prime: "′",
  dots: "…",
  ldots: "…",
  cdots: "⋯",
  vdots: "⋮",
  ddots: "⋱",
  hbar: "ℏ",
  ell: "ℓ",
  Re: "ℜ",
  Im: "ℑ",
  aleph: "ℵ",
  wp: "℘",
  dagger: "†",
  ddagger: "‡",
  langle: "⟨",
  rangle: "⟩",
  lceil: "⌈",
  rceil: "⌉",
  lfloor: "⌊",
  rfloor: "⌋",
  vert: "|",
  Vert: "‖",
  mid: "|",
  quad: " ",
  qquad: "  ",
  enspace: " ",
  thinspace: " ",
};

const BLACKBOARD_MAP = {
  A: "𝔸", B: "𝔹", C: "ℂ", D: "𝔻", E: "𝔼", F: "𝔽", G: "𝔾", H: "ℍ",
  I: "𝕀", J: "𝕁", K: "𝕂", L: "𝕃", M: "𝕄", N: "ℕ", O: "𝕆", P: "ℙ",
  Q: "ℚ", R: "ℝ", S: "𝕊", T: "𝕋", U: "𝕌", V: "𝕍", W: "𝕎", X: "𝕏",
  Y: "𝕐", Z: "ℤ",
};

const MATH_FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc",
  "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh",
  "log", "ln", "lg", "exp", "lim", "limsup", "liminf",
  "max", "min", "sup", "inf", "arg", "argmin", "argmax",
  "det", "dim", "gcd", "hom", "ker", "Pr", "deg", "mod", "bmod", "pmod",
]);

const IGNORED_MATH_CMDS = new Set([
  "left", "right", "middle",
  "big", "Big", "bigg", "Bigg",
  "bigl", "bigr", "Bigl", "Bigr", "biggl", "biggr", "Biggl", "Biggr",
  "limits", "nolimits", "displaystyle", "textstyle", "scriptstyle", "scriptscriptstyle",
  "nonumber", "notag", "label",
]);

const COMBINING_ACCENTS = {
  hat: "\u0302",
  widehat: "\u0302",
  bar: "\u0304",
  tilde: "\u0303",
  widetilde: "\u0303",
  vec: "\u20D7",
  dot: "\u0307",
  ddot: "\u0308",
  acute: "\u0301",
  grave: "\u0300",
  check: "\u030C",
  breve: "\u0306",
};

function makeNode(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = String(text);
  return n;
}

function skipWs(src, pos) {
  let i = pos;
  while (i < src.length && (src[i] === " " || src[i] === "\t" || src[i] === "\n" || src[i] === "\r")) {
    i++;
  }
  return i;
}

function readBracedGroup(src, pos) {
  let i = skipWs(src, pos);
  if (i >= src.length) return { content: "", next: i };
  if (src[i] === "{") {
    let depth = 1;
    let j = i + 1;
    while (j < src.length && depth > 0) {
      if (src[j] === "\\" && j + 1 < src.length) {
        j += 2;
        continue;
      }
      if (src[j] === "{") depth++;
      else if (src[j] === "}") depth--;
      j++;
    }
    const content = depth === 0 ? src.slice(i + 1, j - 1) : src.slice(i + 1);
    return { content, next: j };
  }
  // 单 token 参数（如 \frac12、x^2、\hat\alpha）
  if (src[i] === "\\") {
    const m = src.slice(i + 1).match(/^[A-Za-z]+|./);
    if (m) {
      return { content: `\\${m[0]}`, next: i + 1 + m[0].length };
    }
  }
  return { content: src[i], next: i + 1 };
}

function readOptionalBracket(src, pos) {
  const i = skipWs(src, pos);
  if (i >= src.length || src[i] !== "[") return null;
  let depth = 1;
  let j = i + 1;
  while (j < src.length && depth > 0) {
    if (src[j] === "\\" && j + 1 < src.length) {
      j += 2;
      continue;
    }
    if (src[j] === "[") depth++;
    else if (src[j] === "]") depth--;
    j++;
  }
  if (depth === 0) {
    return { content: src.slice(i + 1, j - 1), next: j };
  }
  return null;
}

function parseMathEnvironment(src, startIdx, envName) {
  const endTag = `\\end{${envName}}`;
  const endPos = src.indexOf(endTag, startIdx);
  if (endPos < 0) return null;
  const body = src.slice(startIdx, endPos).trim();
  const next = endPos + endTag.length;

  const wrap = makeNode("span", "mzt-math-env");
  const lower = envName.toLowerCase();
  const leftDelim =
    envName === "Bmatrix"
      ? "{"
      : envName === "Vmatrix"
        ? "‖"
        : lower === "pmatrix"
          ? "("
          : lower === "bmatrix"
            ? "["
            : lower === "vmatrix"
              ? "|"
              : lower === "cases"
                ? "{"
                : "";
  const rightDelim =
    envName === "Bmatrix"
      ? "}"
      : envName === "Vmatrix"
        ? "‖"
        : lower === "pmatrix"
          ? ")"
          : lower === "bmatrix"
            ? "]"
            : lower === "vmatrix"
              ? "|"
              : "";

  if (leftDelim) wrap.appendChild(makeNode("span", "mzt-math-delim", leftDelim));

  const grid = makeNode("span", "mzt-math-grid");
  const rows = body.split(/\\\\(?:\[[^\]]*\])?/);
  for (const rowStr of rows) {
    const trimmedRow = rowStr.trim();
    if (!trimmedRow) continue;
    const rowEl = makeNode("span", "mzt-math-grid-row");
    const cells = trimmedRow.split("&");
    for (const cellStr of cells) {
      const cellEl = makeNode("span", "mzt-math-grid-cell");
      cellEl.appendChild(renderLatexFragment(cellStr.trim()));
      rowEl.appendChild(cellEl);
    }
    grid.appendChild(rowEl);
  }
  wrap.appendChild(grid);

  if (rightDelim) wrap.appendChild(makeNode("span", "mzt-math-delim", rightDelim));
  return { node: wrap, next };
}

const UPRIGHT_SUB_WORDS = new Set([
  "max", "min", "avg", "mean", "med", "std", "var", "sum", "tot", "total",
  "obs", "sim", "mod", "est", "pred", "ref", "opt", "eff", "net", "all",
  "in", "out", "up", "down", "top", "bot", "left", "right", "new", "old",
  "init", "end", "start", "err", "res", "val", "true", "false",
]);

const BIG_LIMIT_OPS = new Set(["sum", "prod", "coprod", "bigcup", "bigcap", "lim", "limsup", "liminf", "sup", "inf", "max", "min", "arg", "argmin", "argmax"]);

function makeSqrtSvg() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 24");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "mzt-math-rad-svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M 1 13.5 L 3.4 12.2 L 6.2 21.8 L 11.4 1.2 L 12 1.2");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.45");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

/**
 * 递归将 LaTeX 数学表达式安全渲染为语义化 DOM 片段（零 innerHTML）。
 */
export function renderLatexFragment(tex, depth = 0, ctxOpts = {}) {
  const frag = document.createDocumentFragment();
  const src = String(tex ?? "");
  const displayMode = Boolean(ctxOpts?.display);
  const inScript = Boolean(ctxOpts?.inScript);
  if (!src || depth > 10) {
    if (src) frag.appendChild(document.createTextNode(src));
    return frag;
  }

  let i = 0;
  const n = src.length;

  const readAdjacentScripts = (pos) => {
    let cur = pos;
    let subExpr = null;
    let supExpr = null;
    while (cur < n && (src[cur] === "^" || src[cur] === "_")) {
      const kind = src[cur];
      const grp = readBracedGroup(src, cur + 1);
      if (kind === "^") supExpr = grp.content;
      else subExpr = grp.content;
      cur = grp.next;
    }
    return { subExpr, supExpr, next: cur };
  };

  const appendScriptAtom = (subExpr, supExpr) => {
    if (subExpr !== null && supExpr !== null) {
      const pair = makeNode("span", "mzt-math-scripts");
      const supEl = makeNode("sup", "mzt-math-sup");
      supEl.appendChild(renderLatexFragment(supExpr, depth + 1, { inScript: true }));
      const subEl = makeNode("sub", "mzt-math-sub");
      subEl.appendChild(renderLatexFragment(subExpr, depth + 1, { inScript: true }));
      pair.append(supEl, subEl);
      frag.appendChild(pair);
    } else if (supExpr !== null) {
      const supEl = makeNode("sup", "mzt-math-sup");
      supEl.appendChild(renderLatexFragment(supExpr, depth + 1, { inScript: true }));
      frag.appendChild(supEl);
    } else if (subExpr !== null) {
      const subEl = makeNode("sub", "mzt-math-sub");
      subEl.appendChild(renderLatexFragment(subExpr, depth + 1, { inScript: true }));
      frag.appendChild(subEl);
    }
  };

  while (i < n) {
    const ch = src[i];

    // 1. 反斜杠命令
    if (ch === "\\") {
      if (i + 1 >= n) break;
      const nextCh = src[i + 1];

      // 显式换行 \\
      if (nextCh === "\\") {
        frag.appendChild(document.createElement("br"));
        i += 2;
        const optBr = readOptionalBracket(src, i);
        if (optBr) i = optBr.next;
        continue;
      }

      // 单符号转义（\%, \_, \{, \}, \&, \$, \#, \,, \;, \:, \!, \ ）
      if (!/[A-Za-z]/.test(nextCh)) {
        if (nextCh === "," || nextCh === ":" || nextCh === ";") {
          frag.appendChild(document.createTextNode(" "));
        } else if (nextCh === "!") {
          // 负薄空格忽略
        } else if (nextCh === " ") {
          frag.appendChild(document.createTextNode(" "));
        } else {
          frag.appendChild(document.createTextNode(nextCh));
        }
        i += 2;
        continue;
      }

      const cmdMatch = src.slice(i + 1).match(/^[A-Za-z]+/);
      const cmd = cmdMatch ? cmdMatch[0] : "";
      i += 1 + cmd.length;

      if (IGNORED_MATH_CMDS.has(cmd)) {
        // 若是 \left. 或 \right. 吸收隐藏分隔点
        if ((cmd === "left" || cmd === "right") && src[i] === ".") {
          i++;
        }
        continue;
      }

      if (cmd === "begin") {
        const grp = readBracedGroup(src, i);
        const envParsed = parseMathEnvironment(src, grp.next, grp.content.trim());
        if (envParsed) {
          frag.appendChild(envParsed.node);
          i = envParsed.next;
          continue;
        }
        i = grp.next;
        continue;
      }

      // 分式 \frac{a}{b}
      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac" || cmd === "cfrac") {
        const num = readBracedGroup(src, i);
        const den = readBracedGroup(src, num.next);
        const fracEl = makeNode("span", "mzt-math-frac");
        const numEl = makeNode("span", "mzt-math-num");
        numEl.appendChild(renderLatexFragment(num.content, depth + 1));
        const denEl = makeNode("span", "mzt-math-den");
        denEl.appendChild(renderLatexFragment(den.content, depth + 1));
        fracEl.append(numEl, denEl);
        frag.appendChild(fracEl);
        i = den.next;
        continue;
      }

      // 根号 \sqrt[n]{x}
      if (cmd === "sqrt") {
        const optRoot = readOptionalBracket(src, i);
        const argStart = optRoot ? optRoot.next : i;
        const body = readBracedGroup(src, argStart);
        const wrap = makeNode("span", "mzt-math-sqrt");
        if (optRoot && optRoot.content.trim()) {
          const rootEl = makeNode("sup", "mzt-math-root");
          rootEl.appendChild(renderLatexFragment(optRoot.content.trim(), depth + 1, { inScript: true }));
          wrap.appendChild(rootEl);
        }
        wrap.appendChild(makeSqrtSvg());
        const inner = makeNode("span", "mzt-math-radicand");
        inner.appendChild(renderLatexFragment(body.content, depth + 1));
        wrap.appendChild(inner);
        frag.appendChild(wrap);
        i = body.next;
        continue;
      }

      // 正体文本 / 算子名（支持 \operatorname*{argmin} 星号变体）
      if (cmd === "text" || cmd === "textrm" || cmd === "mathrm" || cmd === "operatorname" || cmd === "mbox" || cmd === "rm") {
        if (cmd === "operatorname" && src[i] === "*") i++;
        const grp = readBracedGroup(src, i);
        const sp = makeNode("span", "mzt-math-rm");
        if (cmd === "text" || cmd === "textrm" || cmd === "mbox") {
          sp.textContent = grp.content;
        } else {
          sp.appendChild(renderLatexFragment(grp.content, depth + 1));
        }
        frag.appendChild(sp);
        i = grp.next;
        continue;
      }

      // 二项式系数 \binom{n}{k}
      if (cmd === "binom" || cmd === "dbinom" || cmd === "tbinom") {
        const top = readBracedGroup(src, i);
        const bot = readBracedGroup(src, top.next);
        const wrap = makeNode("span", "mzt-math-env mzt-math-binom");
        wrap.appendChild(makeNode("span", "mzt-math-delim", "("));
        const col = makeNode("span", "mzt-math-frac");
        const topEl = makeNode("span", "mzt-math-binom-top");
        topEl.appendChild(renderLatexFragment(top.content, depth + 1));
        const botEl = makeNode("span", "mzt-math-binom-bot");
        botEl.appendChild(renderLatexFragment(bot.content, depth + 1));
        col.append(topEl, botEl);
        wrap.appendChild(col);
        wrap.appendChild(makeNode("span", "mzt-math-delim", ")"));
        frag.appendChild(wrap);
        i = bot.next;
        continue;
      }

      // 上下叠置 \overset{a}{b} / \underset{a}{b} / \stackrel{a}{b}
      if (cmd === "overset" || cmd === "underset" || cmd === "stackrel") {
        const mod = readBracedGroup(src, i);
        const base = readBracedGroup(src, mod.next);
        const stack = makeNode("span", "mzt-math-stack");
        const modEl = makeNode("span", "mzt-math-stack-mod");
        modEl.appendChild(renderLatexFragment(mod.content, depth + 1));
        const baseEl = makeNode("span", "mzt-math-stack-base");
        baseEl.appendChild(renderLatexFragment(base.content, depth + 1));
        if (cmd === "underset") stack.append(baseEl, modEl);
        else stack.append(modEl, baseEl);
        frag.appendChild(stack);
        i = base.next;
        continue;
      }

      // 方框高亮 \boxed{...} 与公式编号 \tag{...}
      if (cmd === "boxed") {
        const grp = readBracedGroup(src, i);
        const box = makeNode("span", "mzt-math-boxed");
        box.appendChild(renderLatexFragment(grp.content, depth + 1));
        frag.appendChild(box);
        i = grp.next;
        continue;
      }
      if (cmd === "tag") {
        if (src[i] === "*") i++;
        const grp = readBracedGroup(src, i);
        frag.appendChild(makeNode("span", "mzt-math-tag", `(${grp.content.trim()})`));
        i = grp.next;
        continue;
      }
      if (cmd === "hspace" || cmd === "vspace" || cmd === "phantom" || cmd === "hphantom" || cmd === "vphantom") {
        if (src[i] === "*") i++;
        const grp = readBracedGroup(src, i);
        if (cmd === "hspace") frag.appendChild(document.createTextNode(" "));
        i = grp.next;
        continue;
      }

      // 粗体 / 向量
      if (cmd === "mathbf" || cmd === "boldsymbol" || cmd === "bm" || cmd === "textbf") {
        const grp = readBracedGroup(src, i);
        const st = makeNode("strong", "mzt-math-bf");
        st.appendChild(renderLatexFragment(grp.content, depth + 1));
        frag.appendChild(st);
        i = grp.next;
        continue;
      }

      // 黑板粗体 \mathbb{R}
      if (cmd === "mathbb") {
        const grp = readBracedGroup(src, i);
        const mapped = grp.content
          .split("")
          .map((c) => BLACKBOARD_MAP[c] || c)
          .join("");
        frag.appendChild(makeNode("span", "mzt-math-bb", mapped));
        i = grp.next;
        continue;
      }

      // 花体 / 样式组
      if (cmd === "mathcal" || cmd === "mathscr" || cmd === "mathit" || cmd === "mathsf" || cmd === "mathtt") {
        const grp = readBracedGroup(src, i);
        const sp = makeNode("span", `mzt-math-${cmd.slice(4)}`);
        sp.appendChild(renderLatexFragment(grp.content, depth + 1));
        frag.appendChild(sp);
        i = grp.next;
        continue;
      }

      // 上划线 / 下划线
      if (cmd === "overline" || cmd === "underline") {
        const grp = readBracedGroup(src, i);
        const sp = makeNode("span", cmd === "overline" ? "mzt-math-over" : "mzt-math-under");
        sp.appendChild(renderLatexFragment(grp.content, depth + 1));
        frag.appendChild(sp);
        i = grp.next;
        continue;
      }

      // 修饰重音（\hat{y}, \bar{x}, \vec{v}, \tilde{x}）
      if (COMBINING_ACCENTS[cmd]) {
        const grp = readBracedGroup(src, i);
        const rawArg = grp.content.trim();
        if (rawArg.length === 1 && /[A-Za-z]/.test(rawArg)) {
          frag.appendChild(makeNode("span", "mzt-math-var", rawArg + COMBINING_ACCENTS[cmd]));
        } else {
          const sp = makeNode("span", cmd === "bar" ? "mzt-math-over" : "mzt-math-accent");
          sp.appendChild(renderLatexFragment(rawArg, depth + 1));
          frag.appendChild(sp);
        }
        i = grp.next;
        continue;
      }

      // 颜色命令 \color{...} 或 \textcolor{c}{text}
      if (cmd === "textcolor") {
        const cGrp = readBracedGroup(src, i);
        const tGrp = readBracedGroup(src, cGrp.next);
        frag.appendChild(renderLatexFragment(tGrp.content, depth + 1));
        i = tGrp.next;
        continue;
      }
      if (cmd === "color") {
        const cGrp = readBracedGroup(src, i);
        i = cGrp.next;
        continue;
      }

      // 数学函数名（正体；块级公式下支持 \lim_{x \to 0} 等上下限叠置）
      if (MATH_FUNCTIONS.has(cmd)) {
        if (displayMode && BIG_LIMIT_OPS.has(cmd)) {
          const sc = readAdjacentScripts(skipWs(src, i));
          if (sc.subExpr !== null || sc.supExpr !== null) {
            const limWrap = makeNode("span", "mzt-math-limits");
            if (sc.supExpr !== null) {
              const topEl = makeNode("span", "mzt-math-limit-top");
              topEl.appendChild(renderLatexFragment(sc.supExpr, depth + 1, { inScript: true }));
              limWrap.appendChild(topEl);
            }
            limWrap.appendChild(makeNode("span", "mzt-math-fn", cmd));
            if (sc.subExpr !== null) {
              const botEl = makeNode("span", "mzt-math-limit-bot");
              botEl.appendChild(renderLatexFragment(sc.subExpr, depth + 1, { inScript: true }));
              limWrap.appendChild(botEl);
            }
            frag.appendChild(limWrap);
            i = sc.next;
            continue;
          }
        }
        frag.appendChild(makeNode("span", "mzt-math-fn", cmd));
        continue;
      }

      // 符号映射表（块级公式下 \sum / \prod 等大型运算符支持正上下限排版）
      if (LATEX_SYMBOLS[cmd]) {
        const sym = LATEX_SYMBOLS[cmd];
        const isBigOp = cmd === "sum" || cmd === "prod" || cmd === "coprod" || cmd === "int" || cmd === "iint" || cmd === "oint" || cmd === "bigcup" || cmd === "bigcap";
        if (displayMode && BIG_LIMIT_OPS.has(cmd)) {
          const sc = readAdjacentScripts(skipWs(src, i));
          if (sc.subExpr !== null || sc.supExpr !== null) {
            const limWrap = makeNode("span", "mzt-math-limits");
            if (sc.supExpr !== null) {
              const topEl = makeNode("span", "mzt-math-limit-top");
              topEl.appendChild(renderLatexFragment(sc.supExpr, depth + 1, { inScript: true }));
              limWrap.appendChild(topEl);
            }
            limWrap.appendChild(makeNode("span", "mzt-math-bigop", sym));
            if (sc.subExpr !== null) {
              const botEl = makeNode("span", "mzt-math-limit-bot");
              botEl.appendChild(renderLatexFragment(sc.subExpr, depth + 1, { inScript: true }));
              limWrap.appendChild(botEl);
            }
            frag.appendChild(limWrap);
            i = sc.next;
            continue;
          }
        }
        frag.appendChild(makeNode("span", isBigOp ? "mzt-math-bigop" : "mzt-math-op", sym));
        continue;
      }

      // 未知命令：至少不泄露反斜杠噪声（保持易读）
      frag.appendChild(makeNode("span", "mzt-math-rm", cmd));
      continue;
    }

    // 2. 上标 / 下标（支持合并连续 _a^b 或 ^b_a）
    if (ch === "^" || ch === "_") {
      let subExpr = null;
      let supExpr = null;
      while (i < n && (src[i] === "^" || src[i] === "_")) {
        const kind = src[i];
        const grp = readBracedGroup(src, i + 1);
        if (kind === "^") supExpr = grp.content;
        else subExpr = grp.content;
        i = grp.next;
      }
      appendScriptAtom(subExpr, supExpr);
      continue;
    }

    // 3. 显式花括号分组 {...}
    if (ch === "{") {
      const grp = readBracedGroup(src, i);
      frag.appendChild(renderLatexFragment(grp.content, depth + 1));
      i = grp.next;
      continue;
    }
    if (ch === "}") {
      i++;
      continue;
    }

    // 4. 普通空白压缩
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i = skipWs(src, i);
      continue;
    }

    // 5. 运算符自动留微距
    if (ch === "=" || ch === "+" || ch === "-" || ch === "<" || ch === ">") {
      const disp = ch === "-" ? "−" : ch;
      frag.appendChild(makeNode("span", "mzt-math-bin", disp));
      i++;
      continue;
    }

    if (ch === "," || ch === ";") {
      frag.appendChild(document.createTextNode(`${ch} `));
      i++;
      continue;
    }

    if (ch === "~") {
      frag.appendChild(document.createTextNode("\u00A0"));
      i++;
      continue;
    }

    if (ch === "'") {
      frag.appendChild(document.createTextNode("′"));
      i++;
      continue;
    }

    // 6. 连续数字或普通字符
    if (/[0-9.]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      frag.appendChild(makeNode("span", "mzt-math-num-lit", src.slice(i, j)));
      i = j;
      continue;
    }

    if (/[A-Za-z]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z]/.test(src[j])) j++;
      const word = src.slice(i, j);
      // 长度 ≥ 3 的纯大写缩写（NDVI / RMSE / GPP）或下标中的常见语义标签（max / min / obs）用正体更像学术排版
      const isUpright =
        (word.length >= 3 && /^[A-Z]+$/.test(word)) ||
        (inScript && UPRIGHT_SUB_WORDS.has(word.toLowerCase()));
      const cls = isUpright ? "mzt-math-rm" : "mzt-math-var";
      frag.appendChild(makeNode("span", cls, word));
      i = j;
      continue;
    }

    frag.appendChild(document.createTextNode(ch));
    i++;
  }

  return frag;
}

/**
 * 若 Morz 宿主当前已加载原生 MathJax 引擎，异步增强公式为原生 SVG；
 * 任何情况下都不破坏已同步渲染完成的内置数学排版。
 */
function tryEnhanceWithHostMath(targetEl, tex, display, onAsyncLayout) {
  try {
    const win = typeof globalThis.window !== "undefined" ? globalThis.window : null;
    const hostRenderMath = win?.__cmModules?.obsidian?.renderMath;
    if (typeof hostRenderMath !== "function") return;

    const probe = document.createElement(display ? "div" : "span");
    hostRenderMath(tex, probe, Boolean(display));

    const finish = win?.__cmModules?.obsidian?.finishRenderMath;
    const applyIfReady = () => {
      if (!targetEl.isConnected) return;
      if (probe.classList.contains("math-error")) return;
      const svg = probe.querySelector("mjx-container, svg, .katex, math");
      if (!svg) return;
      targetEl.textContent = "";
      while (probe.firstChild) {
        targetEl.appendChild(probe.firstChild);
      }
      targetEl.classList.add("is-host-math");
      onAsyncLayout?.();
    };

    if (typeof finish === "function") {
      Promise.resolve(finish()).then(applyIfReady).catch(() => {});
    } else {
      setTimeout(applyIfReady, 120);
    }
  } catch {
    // 宿主增强失败时静默保留内置渲染
  }
}

function createMathElement(tex, display, { onAsyncLayout } = {}) {
  const cleanTex = String(tex || "").trim();
  const node = makeNode(display ? "div" : "span", display ? "mzt-math-block" : "mzt-math-inline");
  node.dataset.math = cleanTex;
  node.title = display ? `$$${cleanTex}$$` : `$${cleanTex}$`;
  const innerFrag = renderLatexFragment(cleanTex, 0, { display });
  if (display) {
    const line = makeNode("span", "mzt-math-display-line");
    line.appendChild(innerFrag);
    node.appendChild(line);
  } else {
    node.appendChild(innerFrag);
    if (node.querySelector(".mzt-math-frac, .mzt-math-env, .mzt-math-stack, .mzt-math-sqrt, .mzt-math-limits")) {
      node.classList.add("has-tall");
    }
  }
  tryEnhanceWithHostMath(node, cleanTex, display, onAsyncLayout);
  return node;
}

function extractImageBadgeLabel(altRaw, targetRaw) {
  // 处理 Morz 常见格式 ![|center|240](assets/pasted-2.webp) 或 ![[foo.png|300]]
  const altClean = String(altRaw || "")
    .split("|")[0]
    .trim();
  if (altClean && !/^(?:center|left|right|\d+(?:x\d+)?)$/i.test(altClean)) {
    return altClean.length > 26 ? `${altClean.slice(0, 25)}…` : altClean;
  }
  const t = String(targetRaw || "")
    .split("|")[0]
    .trim()
    .split(/[\\/]/)
    .pop();
  if (t && t.length <= 28) return t;
  return "";
}

const SVG_NS = "http://www.w3.org/2000/svg";

function makeImageSvg() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "mzt-md-image-icon");
  const rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "3");
  rect.setAttribute("y", "3");
  rect.setAttribute("width", "18");
  rect.setAttribute("height", "18");
  rect.setAttribute("rx", "2");
  const c = document.createElementNS(SVG_NS, "circle");
  c.setAttribute("cx", "9");
  c.setAttribute("cy", "9");
  c.setAttribute("r", "1.6");
  const p = document.createElementNS(SVG_NS, "path");
  p.setAttribute("d", "m21 15-4.5-4.5a2 2 0 0 0-2.8 0L6 18");
  svg.append(rect, c, p);
  return svg;
}

function makeImagePill(altRaw, targetRaw, rawSource, isZh) {
  const label = extractImageBadgeLabel(altRaw, targetRaw);
  const pill = makeNode("span", "mzt-md-image-pill");
  pill.title = rawSource || targetRaw || "";
  pill.appendChild(makeImageSvg());
  pill.appendChild(
    makeNode(
      "span",
      "mzt-md-image-text",
      label ? (isZh ? `图片：${label}` : `Image: ${label}`) : isZh ? "图片" : "Image"
    )
  );
  return pill;
}

function isSafeExternalUrl(url) {
  const s = String(url || "").trim();
  return /^https?:\/\/\S+$/i.test(s) || /^mailto:[^\s]+$/i.test(s);
}

function makeLinkNode(labelText, url, renderInner) {
  const cleanUrl = String(url || "").trim();
  const safe = isSafeExternalUrl(cleanUrl);
  const node = document.createElement(safe ? "a" : "span");
  node.className = "mzt-md-link";
  node.title = cleanUrl;
  if (safe) {
    node.href = cleanUrl;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
    node.addEventListener("dblclick", (e) => e.stopPropagation());
  }
  if (typeof renderInner === "function") {
    node.appendChild(renderInner(labelText));
  } else {
    node.textContent = labelText;
  }
  return node;
}

function findInlineMathClose(src, startDollar) {
  const n = src.length;
  const next = startDollar + 1 < n ? src[startDollar + 1] : "";
  if (!next || next === "$" || next === "\n" || next === " " || next === "\t") return -1;
  let j = startDollar + 1;
  while (j < n && src[j] !== "\n") {
    if (src[j] === "\\" && j + 1 < n) {
      j += 2;
      continue;
    }
    if (src[j] === "$") {
      const before = src[j - 1];
      const after = j + 1 < n ? src[j + 1] : "";
      if (before !== " " && before !== "\t" && !(after >= "0" && after <= "9")) {
        return j;
      }
      return -1;
    }
    j++;
  }
  return -1;
}

function renderInlineMarkdown(str, opts = {}, depth = 0) {
  const frag = document.createDocumentFragment();
  const src = String(str ?? "");
  if (!src || depth > 5) {
    if (src) frag.appendChild(document.createTextNode(src));
    return frag;
  }

  const isZh = opts.isZh !== false;
  let i = 0;
  let textBuf = "";
  const n = src.length;

  const flushText = () => {
    if (textBuf) {
      frag.appendChild(document.createTextNode(textBuf));
      textBuf = "";
    }
  };

  while (i < n) {
    const ch = src[i];

    // 1. 行内代码 `code`
    if (ch === "`") {
      let tickEnd = i;
      while (tickEnd < n && src[tickEnd] === "`") tickEnd++;
      const delim = src.slice(i, tickEnd);
      const closeIdx = src.indexOf(delim, tickEnd);
      if (closeIdx > tickEnd && !src.slice(tickEnd, closeIdx).includes("\n")) {
        flushText();
        const codeText = src.slice(tickEnd, closeIdx);
        frag.appendChild(makeNode("code", "mzt-inline-code", codeText));
        i = closeIdx + delim.length;
        continue;
      }
    }

    // 2. 行内公式 $...$ 与 \(...\)
    if (ch === "$" && (i === 0 || src[i - 1] !== "\\")) {
      const closeIdx = findInlineMathClose(src, i);
      if (closeIdx > i + 1) {
        flushText();
        frag.appendChild(createMathElement(src.slice(i + 1, closeIdx), false, opts));
        i = closeIdx + 1;
        continue;
      }
    }
    if (ch === "\\" && src[i + 1] === "(") {
      const closeIdx = src.indexOf("\\)", i + 2);
      if (closeIdx > i + 2 && !src.slice(i + 2, closeIdx).includes("\n")) {
        flushText();
        frag.appendChild(createMathElement(src.slice(i + 2, closeIdx), false, opts));
        i = closeIdx + 2;
        continue;
      }
    }

    // 3. 嵌入媒体 ![[...]] 与 Markdown 图片 ![alt](url)
    if (ch === "!" && src[i + 1] === "[" && src[i + 2] === "[") {
      const closeIdx = src.indexOf("]]", i + 3);
      if (closeIdx > i + 3 && !src.slice(i + 3, closeIdx).includes("\n")) {
        flushText();
        const inner = src.slice(i + 3, closeIdx);
        frag.appendChild(makeImagePill("", inner, src.slice(i, closeIdx + 2), isZh));
        i = closeIdx + 2;
        continue;
      }
    }
    if (ch === "!" && src[i + 1] === "[") {
      const m = src.slice(i).match(/^!\[((?:[^\]\n\\]|\\.)*)\]\(((?:[^()\n\\]|\\.|\([^()\n]*\))+)\)/);
      if (m) {
        flushText();
        frag.appendChild(makeImagePill(m[1], m[2], m[0], isZh));
        i += m[0].length;
        continue;
      }
    }

    // 4. Wiki 双链 [[target|alias]] / [[target]]
    if (ch === "[" && src[i + 1] === "[") {
      const closeIdx = src.indexOf("]]", i + 2);
      if (closeIdx > i + 2 && !src.slice(i + 2, closeIdx).includes("\n")) {
        flushText();
        const inner = src.slice(i + 2, closeIdx).trim();
        const pipeIdx = inner.indexOf("|");
        const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
        const label = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim() || target;
        const chip = makeNode("span", "mzt-wikilink", label);
        chip.title = `[[${inner}]]`;
        frag.appendChild(chip);
        i = closeIdx + 2;
        continue;
      }
    }

    // 5. Markdown 链接 [label](url)（译文仅展示清晰的链接文字，URL 收进 title 悬停）
    if (ch === "[") {
      const m = src.slice(i).match(/^\[((?:[^\]\n\\]|\\.)+)\]\(((?:[^()\n\\]|\\.|\([^()\n]*\))+)\)/);
      if (m) {
        flushText();
        frag.appendChild(
          makeLinkNode(m[1], m[2], (inner) => renderInlineMarkdown(inner, opts, depth + 1))
        );
        i += m[0].length;
        continue;
      }
    }

    // 6. 自动链接 <https://...> 或裸 URL
    if (ch === "<" && /^<https?:\/\/[^>\s]+>/i.test(src.slice(i))) {
      const end = src.indexOf(">", i + 1);
      const url = src.slice(i + 1, end);
      flushText();
      const short = url.length > 46 ? `${url.slice(0, 43)}…` : url;
      frag.appendChild(makeLinkNode(short, url));
      i = end + 1;
      continue;
    }
    if ((ch === "h" || ch === "H") && /^https?:\/\/[^\s<>)\]"'`]+/i.test(src.slice(i))) {
      const m = src.slice(i).match(/^https?:\/\/[^\s<>)\]"'`]+/i);
      if (m) {
        const clean = m[0].replace(/[.,;:!?。，；：！？]+$/, "");
        if (clean) {
          flushText();
          const short = clean.length > 46 ? `${clean.slice(0, 43)}…` : clean;
          frag.appendChild(makeLinkNode(short, clean));
          i += clean.length;
          continue;
        }
      }
    }

    // 7. 粗体 **...**、删除线 ~~...~~、高亮 ==...==、斜体 *...*
    if (ch === "*" && src[i + 1] === "*") {
      const closeIdx = src.indexOf("**", i + 2);
      if (closeIdx > i + 2 && !src.slice(i + 2, closeIdx).includes("\n")) {
        flushText();
        const st = document.createElement("strong");
        st.appendChild(renderInlineMarkdown(src.slice(i + 2, closeIdx), opts, depth + 1));
        frag.appendChild(st);
        i = closeIdx + 2;
        continue;
      }
    }
    if (ch === "~" && src[i + 1] === "~") {
      const closeIdx = src.indexOf("~~", i + 2);
      if (closeIdx > i + 2 && !src.slice(i + 2, closeIdx).includes("\n")) {
        flushText();
        const del = document.createElement("del");
        del.appendChild(renderInlineMarkdown(src.slice(i + 2, closeIdx), opts, depth + 1));
        frag.appendChild(del);
        i = closeIdx + 2;
        continue;
      }
    }
    if (ch === "=" && src[i + 1] === "=") {
      const closeIdx = src.indexOf("==", i + 2);
      if (closeIdx > i + 2 && !src.slice(i + 2, closeIdx).includes("\n")) {
        flushText();
        const mk = makeNode("mark", "mzt-mark");
        mk.appendChild(renderInlineMarkdown(src.slice(i + 2, closeIdx), opts, depth + 1));
        frag.appendChild(mk);
        i = closeIdx + 2;
        continue;
      }
    }
    if (ch === "*" && src[i + 1] !== "*" && src[i + 1] !== " ") {
      const closeIdx = src.indexOf("*", i + 1);
      if (
        closeIdx > i + 1 &&
        src[closeIdx - 1] !== " " &&
        !src.slice(i + 1, closeIdx).includes("\n")
      ) {
        flushText();
        const em = document.createElement("em");
        em.appendChild(renderInlineMarkdown(src.slice(i + 1, closeIdx), opts, depth + 1));
        frag.appendChild(em);
        i = closeIdx + 1;
        continue;
      }
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return frag;
}

/**
 * 判断文本是否包含需要富渲染的 Markdown / LaTeX 语法（快速短路，纯文本零开销）。
 */
export function hasRichMarkdownSyntax(text) {
  const s = String(text ?? "");
  if (!s) return false;
  return (
    s.includes("$") ||
    s.includes("`") ||
    s.includes("[[") ||
    s.includes("![") ||
    s.includes("](") ||
    s.includes("**") ||
    s.includes("~~") ||
    s.includes("==") ||
    s.includes("\\(") ||
    s.includes("\\[") ||
    /https?:\/\//i.test(s)
  );
}

/**
 * 将含 LaTeX 公式与 Markdown 元素的译文安全渲染为 DocumentFragment。
 * 保留 task.result 原文不变，确保「复制译文」与「加入笔记」输出纯净标准 Markdown。
 */
export function renderRichTextFragment(text, opts = {}) {
  const frag = document.createDocumentFragment();
  const src = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!src) return frag;

  if (!hasRichMarkdownSyntax(src)) {
    frag.appendChild(document.createTextNode(src));
    return frag;
  }

  const lines = src.split("\n");
  let i = 0;
  let textLines = [];

  const flushTextLines = () => {
    if (textLines.length === 0) return;
    const chunk = textLines.join("\n");
    textLines = [];
    // 若段落内包含单行块级公式 $$...$$ 或 \[...\]，做行内块拆解
    const blockRe = /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|\\\[([\s\S]+?)\\\]/g;
    let last = 0;
    let m;
    let matchedBlock = false;
    while ((m = blockRe.exec(chunk)) !== null) {
      matchedBlock = true;
      const before = chunk.slice(last, m.index);
      if (before) {
        const span = makeNode("span", "mzt-rich-seg");
        span.appendChild(renderInlineMarkdown(before, opts));
        frag.appendChild(span);
      }
      const tex = (m[1] ?? m[2] ?? "").trim();
      frag.appendChild(createMathElement(tex, true, opts));
      last = m.index + m[0].length;
    }
    const tail = matchedBlock ? chunk.slice(last) : chunk;
    if (tail) {
      if (matchedBlock) {
        const span = makeNode("span", "mzt-rich-seg");
        span.appendChild(renderInlineMarkdown(tail, opts));
        frag.appendChild(span);
      } else {
        frag.appendChild(renderInlineMarkdown(tail, opts));
      }
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    // 1. 围栏代码块 ```...``` 或 ~~~...~~~
    const fenceM = line.match(/^[ \t]{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceM) {
      flushTextLines();
      const fenceChar = fenceM[1][0];
      const fenceLen = fenceM[1].length;
      const lang = String(fenceM[2] || "").trim().split(/\s+/)[0] || "";
      const closeRe = new RegExp(`^[ \\t]{0,3}\\${fenceChar}{${fenceLen},}[ \\t]*$`);
      const codeLines = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;

      if (/^(?:math|latex|tex)$/i.test(lang)) {
        frag.appendChild(createMathElement(codeLines.join("\n"), true, opts));
      } else {
        const pre = makeNode("pre", "mzt-code-block");
        if (lang) {
          pre.appendChild(makeNode("span", "mzt-code-lang", lang));
        }
        pre.appendChild(makeNode("code", "mzt-code-body", codeLines.join("\n")));
        frag.appendChild(pre);
      }
      continue;
    }

    // 2. 多行独立块级公式 $$ ... $$
    if (/^[ \t]*\$\$[ \t]*$/.test(line)) {
      let j = i + 1;
      while (j < lines.length && !/^[ \t]*\$\$[ \t]*$/.test(lines[j])) {
        j++;
      }
      if (j < lines.length) {
        flushTextLines();
        frag.appendChild(createMathElement(lines.slice(i + 1, j).join("\n"), true, opts));
        i = j + 1;
        continue;
      }
    }

    textLines.push(line);
    i++;
  }

  flushTextLines();
  return frag;
}
