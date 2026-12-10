import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const ENTRY_FILE = path.join(ROOT, "src", "index.js");
const STYLES_SRC = path.join(ROOT, "src", "styles.css");
const MANIFEST_SRC = path.join(ROOT, "manifest.json");
const ICON_SVG_SRC = path.join(ROOT, "icon.svg");
const ICON_PNG_SRC = path.join(ROOT, "icon.png");

const DIST_DIR = path.join(ROOT, "dist");
const DIST_MAIN = path.join(DIST_DIR, "main.js");
const DIST_STYLES = path.join(DIST_DIR, "styles.css");
const DIST_MANIFEST = path.join(DIST_DIR, "manifest.json");
const DIST_ICON_SVG = path.join(DIST_DIR, "icon.svg");
const DIST_ICON_PNG = path.join(DIST_DIR, "icon.png");

const ROOT_MAIN = path.join(ROOT, "main.js");
const ROOT_STYLES = path.join(ROOT, "styles.css");

const EXPECTED_DIST_FILES = ["main.js", "manifest.json", "styles.css", "icon.svg", "icon.png"].sort();
const ICON_FILE_RE = /\.(?:svg|png|jpe?g|webp|ico)$/i;

const MAX_BUNDLE_BYTES = 5 * 1024 * 1024; // 5 MB Morz registry hard limit
const FORBIDDEN_EVAL_RE = /\beval\s*\(/;
const FORBIDDEN_NEW_FUNCTION_RE = /\bnew\s+Function\s*\(/;
const FORBIDDEN_NODE_REQUIRE_RE =
  /\brequire\s*\(\s*["'](?:node:[^"']+|fs|path|crypto|http|https|os|net|tls|dns|child_process|worker_threads|cluster|vm|zlib|stream|util|buffer|url|events)["']\s*\)/;

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function isIconFileReference(iconValue) {
  return (
    typeof iconValue === "string" &&
    (ICON_FILE_RE.test(iconValue) || iconValue.includes("/") || iconValue.includes("\\"))
  );
}

function validateManifest(manifestPath, { checkDistIcon = false } = {}) {
  const errors = [];
  if (!fs.existsSync(manifestPath)) {
    return [`Missing manifest: ${manifestPath}`];
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return [`Invalid JSON in ${manifestPath}: ${err.message}`];
  }
  if (manifest.sdk !== 1) errors.push(`manifest.sdk must be 1 (got ${manifest.sdk})`);
  if (manifest.styles !== "styles.css") {
    errors.push(`manifest.styles must be "styles.css" (got ${JSON.stringify(manifest.styles)})`);
  }
  if (!manifest.nameI18n?.zh) errors.push("manifest.nameI18n.zh is required");
  if (!manifest.descriptionI18n?.zh) errors.push("manifest.descriptionI18n.zh is required");
  if (!manifest.icon || typeof manifest.icon !== "string") {
    errors.push("manifest.icon is required");
  } else if (isIconFileReference(manifest.icon)) {
    const resolvedRootIcon = path.resolve(ROOT, manifest.icon);
    const relRoot = path.relative(ROOT, resolvedRootIcon);
    if (relRoot.startsWith("..") || path.isAbsolute(relRoot)) {
      errors.push(`manifest.icon must resolve inside project root (got ${JSON.stringify(manifest.icon)})`);
    } else if (!fs.existsSync(resolvedRootIcon)) {
      errors.push(`manifest.icon points to missing root file: ${manifest.icon}`);
    }
    if (checkDistIcon) {
      const resolvedDistIcon = path.resolve(DIST_DIR, manifest.icon);
      const relDist = path.relative(DIST_DIR, resolvedDistIcon);
      if (relDist.startsWith("..") || path.isAbsolute(relDist) || !fs.existsSync(resolvedDistIcon)) {
        errors.push(`manifest.icon points to missing dist file: dist/${manifest.icon}`);
      }
    }
  }
  if (!Array.isArray(manifest.permissions) || manifest.permissions.length === 0) {
    errors.push("manifest.permissions must be a non-empty array");
  }
  if (Array.isArray(manifest.network)) {
    for (const pat of manifest.network) {
      if (pat === "https://*/*" || pat === "http://*/*" || pat === "*://*/*") {
        errors.push(`Overly broad network wildcard forbidden: "${pat}"`);
      }
    }
  }
  return errors;
}

function runAuditChecks() {
  const errors = [];

  if (!fs.existsSync(DIST_MAIN)) {
    errors.push(`Missing bundle: ${DIST_MAIN}`);
  } else {
    const code = fs.readFileSync(DIST_MAIN, "utf8");
    const size = Buffer.byteLength(code, "utf8");
    if (size >= MAX_BUNDLE_BYTES) {
      errors.push(`Bundle exceeds 5 MB limit: ${formatKb(size)}`);
    }
    if (FORBIDDEN_EVAL_RE.test(code)) {
      errors.push("Bundle contains forbidden eval( call (rejected by Morz scan.mjs)");
    }
    if (FORBIDDEN_NEW_FUNCTION_RE.test(code)) {
      errors.push("Bundle contains forbidden new Function( call (rejected by Morz scan.mjs)");
    }
    if (FORBIDDEN_NODE_REQUIRE_RE.test(code)) {
      errors.push("Bundle contains Node built-in require(...) which fails in Morz browser/WebView2");
    }
    if (!/\bactivate\b/.test(code)) {
      errors.push("Bundle does not export activate(ctx)");
    }
  }

  if (!fs.existsSync(DIST_STYLES)) {
    errors.push(`Missing stylesheet: ${DIST_STYLES}`);
  }
  if (!fs.existsSync(DIST_ICON_SVG)) {
    errors.push(`Missing vector icon: ${DIST_ICON_SVG}`);
  }
  if (!fs.existsSync(DIST_ICON_PNG)) {
    errors.push(`Missing raster icon: ${DIST_ICON_PNG}`);
  }

  errors.push(...validateManifest(DIST_MANIFEST, { checkDistIcon: true }));

  if (fs.existsSync(DIST_DIR)) {
    const entries = fs.readdirSync(DIST_DIR).sort();
    if (JSON.stringify(entries) !== JSON.stringify(EXPECTED_DIST_FILES)) {
      errors.push(
        `dist/ must contain only ${EXPECTED_DIST_FILES.join(", ")} (found: ${entries.join(", ")})`
      );
    }
  }

  return errors;
}

async function build() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has("--check-only");

  if (checkOnly) {
    const errors = runAuditChecks();
    if (errors.length) {
      console.error("[build:check] FAILED:\n" + errors.map((e) => `  - ${e}`).join("\n"));
      process.exit(1);
    }
    console.log("[build:check] All Morz audit checks passed.");
    return;
  }

  const requiredInputs = [
    ["Entry file", ENTRY_FILE],
    ["Stylesheet", STYLES_SRC],
    ["Manifest", MANIFEST_SRC],
    ["SVG icon", ICON_SVG_SRC],
    ["PNG icon", ICON_PNG_SRC],
  ];
  for (const [label, filePath] of requiredInputs) {
    if (!fs.existsSync(filePath)) {
      console.error(`[build] ${label} not found: ${filePath}`);
      process.exit(1);
    }
  }

  const preManifestErrors = validateManifest(MANIFEST_SRC);
  if (preManifestErrors.length) {
    console.error("[build] Invalid manifest.json:\n" + preManifestErrors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_SRC, "utf8"));
  const version = manifest.version || "2.1.0";

  // 清理并重建纯净发布目录 dist/
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });

  await esbuild.build({
    entryPoints: [ENTRY_FILE],
    outfile: DIST_MAIN,
    bundle: true,
    platform: "browser",
    format: "cjs",
    target: ["es2022"],
    minify: false,
    sourcemap: false,
    charset: "utf8",
    legalComments: "none",
    banner: {
      js: `/* InkTrans (墨译) v${version} — Generated from src/index.js (esbuild CJS, no eval/Node builtins) */`,
    },
  });

  fs.copyFileSync(MANIFEST_SRC, DIST_MANIFEST);
  fs.copyFileSync(STYLES_SRC, DIST_STYLES);
  fs.copyFileSync(ICON_SVG_SRC, DIST_ICON_SVG);
  fs.copyFileSync(ICON_PNG_SRC, DIST_ICON_PNG);

  // 同步构建产物至仓库根目录，兼容 Morz「从仓库安装」与根目录直接加载
  fs.copyFileSync(DIST_MAIN, ROOT_MAIN);
  fs.copyFileSync(DIST_STYLES, ROOT_STYLES);

  const errors = runAuditChecks();
  if (errors.length) {
    console.error("[build] Post-build audit FAILED:\n" + errors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }

  const mainSize = fs.statSync(DIST_MAIN).size;
  const cssSize = fs.statSync(DIST_STYLES).size;
  const manifestSize = fs.statSync(DIST_MANIFEST).size;
  const iconSvgSize = fs.statSync(DIST_ICON_SVG).size;
  const iconPngSize = fs.statSync(DIST_ICON_PNG).size;
  console.log(
    `[build] InkTrans (墨译) v${version} built & verified:\n` +
      `  dist/main.js       ${formatKb(mainSize)} (synced -> main.js)\n` +
      `  dist/styles.css    ${formatKb(cssSize)} (synced -> styles.css)\n` +
      `  dist/manifest.json ${formatKb(manifestSize)}\n` +
      `  dist/icon.svg      ${formatKb(iconSvgSize)}\n` +
      `  dist/icon.png      ${formatKb(iconPngSize)}\n` +
      `  Audit checks: size < 5 MB, 0 eval(, 0 new Function(, 0 Node builtins, manifest & icons valid.`
  );
}

build().catch((err) => {
  console.error("[build] Error:", err);
  process.exit(1);
});
