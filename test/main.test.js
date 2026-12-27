"use strict";

// Morz Translate v2.0 全面离线确定性单元测试套件
// 直接加载真实构建产物 ../dist/main.js 导出的 __internals，覆盖 6 大核心维度。
// 运行方式：npm test (node --test test/main.test.js)

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const nodeCrypto = require("node:crypto");

const bundle = require("../dist/main.js");
const { __internals: I } = bundle;
const {
  languages: L,
  crypto: C,
  text: T,
  http: H,
  settings: S,
  runtime: R,
  services: SVC,
} = I;

// ────────────────────────── 公共离线 Mock 辅助工具 ──────────────────────────

const HTTP_RESP = Symbol("HTTP_RESP");
function httpResp(status, bodyOrData = "", headers = {}) {
  return { [HTTP_RESP]: true, status, bodyOrData, headers };
}

function createMockHttp(handler, streamHandler = null) {
  const calls = [];
  const streamCalls = [];

  const dispatch = async (url, opts = {}) => {
    const record = {
      url: String(url),
      method: String(opts.method || "GET").toUpperCase(),
      headers: opts.headers ? { ...opts.headers } : {},
      body: opts.body,
      signal: opts.signal,
    };
    calls.push(record);
    if (opts.signal?.aborted) {
      const err = new Error("Request aborted");
      err.name = "AbortError";
      throw err;
    }
    const raw = await handler(record, calls.length - 1);
    if (raw instanceof Error) throw raw;
    if (raw && typeof raw === "object" && raw[HTTP_RESP]) {
      const status = typeof raw.status === "number" ? raw.status : 200;
      const ok = status >= 200 && status < 300;
      const bodyStr =
        typeof raw.bodyOrData === "string"
          ? raw.bodyOrData
          : raw.bodyOrData !== undefined
            ? JSON.stringify(raw.bodyOrData)
            : "";
      const data =
        typeof raw.bodyOrData === "object" && raw.bodyOrData !== null ? raw.bodyOrData : undefined;
      return {
        status,
        ok,
        headers: raw.headers || {},
        body: bodyStr,
        data,
      };
    }
    if (typeof raw === "string") {
      return { status: 200, ok: true, headers: {}, body: raw };
    }
    return {
      status: 200,
      ok: true,
      headers: {},
      body: JSON.stringify(raw),
      data: raw,
    };
  };

  const http = {
    calls,
    streamCalls,
    async request(url, opts = {}) {
      const res = await dispatch(url, opts);
      return {
        status: res.status,
        ok: res.ok,
        headers: res.headers,
        body: res.body,
      };
    },
    async requestJson(url, opts = {}) {
      const res = await dispatch(url, opts);
      let data = res.data;
      if (data === undefined && res.body && res.body.trim()) {
        try {
          data = JSON.parse(res.body.replace(/^\uFEFF/, ""));
        } catch {
          data = null;
        }
      }
      return {
        status: res.status,
        ok: res.ok,
        headers: res.headers,
        body: res.body,
        data,
      };
    },
  };

  if (streamHandler) {
    http.streamFetch = async (url, opts = {}, onChunk) => {
      const record = {
        url: String(url),
        method: String(opts.method || "POST").toUpperCase(),
        headers: opts.headers ? { ...opts.headers } : {},
        body: opts.body,
        signal: opts.signal,
      };
      streamCalls.push(record);
      return await streamHandler(record, onChunk, streamCalls.length - 1);
    };
  }

  return http;
}

function createMockCtx({ settings = {}, storage = {}, lang = "zh", isDesktop = true } = {}) {
  const settingsStore = { ...settings };
  const storageStore = new Map(Object.entries(storage));
  const events = [];
  const notices = [];
  const setCalls = [];

  return {
    isDesktop,
    settingsStore,
    storageStore,
    eventsLog: events,
    notices,
    setCalls,
    i18n: {
      language: () => lang,
    },
    events: {
      trigger: (name, payload) => events.push({ name, payload }),
    },
    ui: {
      notice: (msg, opts) => notices.push({ msg, opts }),
    },
    settings: {
      get: async () => ({ ...settingsStore }),
      set: async (patch) => {
        setCalls.push({ ...patch });
        Object.assign(settingsStore, patch);
      },
    },
    storage: {
      get: async (key) => (storageStore.has(key) ? structuredClone(storageStore.get(key)) : undefined),
      set: async (key, value) => {
        storageStore.set(key, structuredClone(value));
      },
    },
  };
}

function runService(serviceId, req, http, extraEnv = {}) {
  return SVC.executeService(serviceId, req, {
    http,
    cacheMap: new Map(),
    ...extraEnv,
  });
}

async function withSubtleDisabled(fn) {
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const origCrypto = globalThis.crypto;
  const fakeCrypto = {
    subtle: undefined,
    getRandomValues: origCrypto.getRandomValues.bind(origCrypto),
    randomUUID: origCrypto.randomUUID.bind(origCrypto),
  };
  Object.defineProperty(globalThis, "crypto", {
    value: fakeCrypto,
    configurable: true,
    writable: true,
    enumerable: true,
  });
  try {
    assert.equal(globalThis.crypto.subtle, undefined);
    return await fn();
  } finally {
    if (origDesc) {
      Object.defineProperty(globalThis, "crypto", origDesc);
    } else {
      globalThis.crypto = origCrypto;
    }
  }
}

async function withFrozenNow(tsMs, fn) {
  const origNow = Date.now;
  Date.now = () => tsMs;
  try {
    return await fn();
  } finally {
    Date.now = origNow;
  }
}

function hexToBytes(hex) {
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. 服务注册表与分组徽标
// ═══════════════════════════════════════════════════════════════════════════

describe("1. 服务注册表与分组徽标", () => {
  it("真实构建产物 dist/main.js 导出完整入口与 __internals", () => {
    assert.equal(typeof bundle.activate, "function");
    assert.equal(typeof bundle.deactivate, "function");
    assert.ok(I && I.languages && I.crypto && I.text && I.http && I.settings && I.runtime && I.services);
  });

  it("精确注册 48 个服务（39 翻译 + 9 词典），ID 唯一且全部可检索", () => {
    assert.equal(SVC.SERVICE_LIST.length, 48);
    assert.equal(SVC.SERVICES.size, 48);
    assert.equal(SVC.SENTENCE_SERVICES.length, 39);
    assert.equal(SVC.DICT_SERVICES.length, 9);

    for (const svc of SVC.SERVICE_LIST) {
      assert.equal(SVC.getService(svc.id), svc);
      assert.equal(typeof svc.translate, "function", `${svc.id} 应有 translate 方法`);
    }
    assert.equal(SVC.getService("nonexistent"), undefined);
  });

  it("翻译服务严格按 Group 0(11) / 1(5) / 2(20) / 3(3) 排序且组内字母序", () => {
    const groups = { 0: [], 1: [], 2: [], 3: [] };
    for (const svc of SVC.SENTENCE_SERVICES) {
      assert.ok(svc.group in groups, `非法 group: ${svc.id} -> ${svc.group}`);
      groups[svc.group].push(svc.id);
    }

    assert.equal(groups[0].length, 11);
    assert.equal(groups[1].length, 5);
    assert.equal(groups[2].length, 20);
    assert.equal(groups[3].length, 3);

    assert.deepEqual(groups[0], [
      "bing",
      "cnki",
      "deeplx",
      "google",
      "googleapi",
      "haici",
      "huoshanweb",
      "iciba",
      "mymemory",
      "tencenttransmart",
      "youdao",
    ]);
    assert.deepEqual(groups[1], ["deeplcustom", "libretranslate", "mtranserver", "nllb", "pot"]);
    assert.deepEqual(groups[2], [
      "aliyun",
      "azuregpt",
      "baidu",
      "baidufield",
      "caiyun",
      "chatgpt",
      "claude",
      "deeplfree",
      "deeplpro",
      "gemini",
      "huoshan",
      "microsoft",
      "niutranspro",
      "openl",
      "qwenmt",
      "tencent",
      "wordstalk",
      "xftrans",
      "youdaozhiyun",
      "youdaozhiyunllm",
    ]);
    assert.deepEqual(groups[3], ["customgpt1", "customgpt2", "customgpt3"]);

    for (let i = 1; i < SVC.SENTENCE_SERVICES.length; i++) {
      const prev = SVC.SENTENCE_SERVICES[i - 1];
      const cur = SVC.SENTENCE_SERVICES[i];
      assert.ok(
        prev.group < cur.group || (prev.group === cur.group && prev.id.localeCompare(cur.id) < 0),
        `排序错误: ${prev.id}(g${prev.group}) -> ${cur.id}(g${cur.group})`
      );
    }

    assert.deepEqual(
      SVC.DICT_SERVICES.map((d) => d.id),
      [
        "bingdict",
        "cambridgedict",
        "collinsdict",
        "freedictionaryapi",
        "gramotadict",
        "haicidict",
        "llmdict",
        "webliodict",
        "youdaodict",
      ]
    );
  });

  it("徽标显示规则：Group 0 无标、Group 1 带 📍、Group 2/3 带 🗝️、有声词典带 🔊", () => {
    const zh = { isZh: () => true };
    const en = { isZh: () => false };

    for (const svc of SVC.SENTENCE_SERVICES) {
      const nameZh = SVC.getServiceDisplayName(svc, {}, zh);
      const nameEn = SVC.getServiceDisplayName(svc, {}, en);
      if (svc.group === 0) {
        assert.ok(!nameZh.includes("📍") && !nameZh.includes("🗝️") && !nameZh.includes("🔊"), nameZh);
        assert.ok(!nameEn.includes("📍") && !nameEn.includes("🗝️") && !nameEn.includes("🔊"), nameEn);
      } else if (svc.group === 1) {
        assert.ok(nameZh.endsWith("📍"), `${svc.id} 应带 📍: ${nameZh}`);
        assert.ok(nameEn.endsWith("📍"), `${svc.id} EN 应带 📍: ${nameEn}`);
      } else {
        assert.ok(nameZh.endsWith("🗝️"), `${svc.id} 应带 🗝️: ${nameZh}`);
        assert.ok(nameEn.endsWith("🗝️"), `${svc.id} EN 应带 🗝️: ${nameEn}`);
      }
    }

    const audioDicts = new Set([
      "bingdict",
      "cambridgedict",
      "collinsdict",
      "freedictionaryapi",
      "haicidict",
      "youdaodict",
    ]);
    for (const dict of SVC.DICT_SERVICES) {
      const name = SVC.getServiceDisplayName(dict, {}, zh);
      if (audioDicts.has(dict.id)) {
        assert.ok(name.endsWith("🔊"), `${dict.id} 应带 🔊: ${name}`);
      } else {
        assert.ok(!name.includes("🔊"), `${dict.id} 不应带 🔊: ${name}`);
      }
    }
  });

  it("customgpt1/2/3 支持自定义重命名并保留 🗝️ 徽标", () => {
    const cfg = {
      customgpt1Name: "DeepSeek R1",
      rename_customgpt2: "本地 Ollama",
      customServiceNames: { customgpt3: "OpenRouter 4.5" },
    };
    assert.equal(SVC.getServiceDisplayName("customgpt1", cfg, "zh"), "DeepSeek R1🗝️");
    assert.equal(SVC.getServiceDisplayName("customgpt2", cfg, "en"), "本地 Ollama🗝️");
    assert.equal(SVC.getServiceDisplayName("customgpt3", cfg, "zh"), "OpenRouter 4.5🗝️");

    const longCfg = { customgpt1Name: "A".repeat(45) };
    assert.equal(SVC.getServiceDisplayName("customgpt1", longCfg, "en"), `${"A".repeat(20)}🗝️`);
  });

  it("禁用服务与未配置服务过滤（含 deeplcustom、customgpt、llmdict、格式校验）", () => {
    const defaultSentence = SVC.getSelectableServices("sentence", {});
    assert.equal(defaultSentence.length, 15);
    assert.ok(!defaultSentence.some((s) => s.id === "deeplcustom"));
    assert.ok(!defaultSentence.some((s) => s.id === "youdaozhiyun"));

    const defaultDicts = SVC.getSelectableServices("word", {});
    assert.equal(defaultDicts.length, 8);
    assert.ok(!defaultDicts.some((d) => d.id === "llmdict"));

    const cfg = {
      secret_youdaozhiyun: "ak#sk",
      secret_baidu: "only-one-part",
      deeplcustomEndpoint: "http://localhost:1188/translate",
      customgpt1Endpoint: "http://localhost:11434/api/chat",
      disabledServices: ["bing", "youdaodict"],
    };

    assert.equal(SVC.isServiceConfigured("youdaozhiyun", cfg), true);
    assert.equal(SVC.isServiceConfigured("baidu", cfg), false);
    assert.equal(SVC.isServiceConfigured("deeplcustom", cfg), true);
    assert.equal(SVC.isServiceConfigured("customgpt1", cfg), true);
    assert.equal(SVC.isServiceConfigured("llmdict", cfg), true);

    assert.equal(SVC.isServiceDisabled("bing", cfg), true);
    assert.equal(SVC.isServiceDisabled("youdaodict", cfg), true);
    assert.equal(SVC.isServiceDisabled("google", cfg), false);
    assert.equal(SVC.isServiceDisabled("bing", { disabledServices: "bing, google" }), true);

    const selSentence = SVC.getSelectableServices("sentence", cfg).map((s) => s.id);
    assert.ok(!selSentence.includes("bing"));
    assert.ok(selSentence.includes("youdaozhiyun"));
    assert.ok(!selSentence.includes("baidu"));
    assert.ok(selSentence.includes("deeplcustom"));
    assert.ok(selSentence.includes("customgpt1"));

    const selDicts = SVC.getSelectableServices("word", cfg).map((d) => d.id);
    assert.ok(!selDicts.includes("youdaodict"));
    assert.ok(selDicts.includes("llmdict"));

    assert.equal(
      SVC.getSelectableServices(null, cfg, { includeUnconfigured: true, includeDisabled: true }).length,
      48
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. 密码学官方测试向量（含 WebCrypto 与纯 JS 兜底双路径）
// ═══════════════════════════════════════════════════════════════════════════

describe("2. 密码学官方测试向量", () => {
  it("RFC 1321 MD5 全部 7 组标准向量与 UTF-8 多字节", () => {
    const rfc1321 = [
      ["", "d41d8cd98f00b204e9800998ecf8427e"],
      ["a", "0cc175b9c0f1b6a831c399e269772661"],
      ["abc", "900150983cd24fb0d6963f7d28e17f72"],
      ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
      ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
      ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "d174ab98d277d9f5a5611c2c9f419d9f"],
      ["1234567890".repeat(8), "57edf4a22be3c955ac49da2e2107b67a"],
    ];
    for (const [input, expected] of rfc1321) {
      assert.equal(C.md5(input), expected, `MD5(${JSON.stringify(input)})`);
    }
    const zhExpected = nodeCrypto.createHash("md5").update("有道智云测试🚀", "utf8").digest("hex");
    assert.equal(C.md5("有道智云测试🚀"), zhExpected);
  });

  it("SHA-256（FIPS 180-4 官方向量）在 WebCrypto 与纯 JS 兜底双路径完全一致", async () => {
    const vectors = [
      ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
      ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
      [
        "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
      ],
      [
        "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu",
        "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1",
      ],
      ["你好，Morz Translate v2.0!", nodeCrypto.createHash("sha256").update("你好，Morz Translate v2.0!", "utf8").digest("hex")],
    ];

    const verifyAll = async (mode) => {
      for (const [input, expectedHex] of vectors) {
        assert.equal(await C.sha256Hex(input), expectedHex, `[${mode}] sha256Hex`);
        const expectedB64 = Buffer.from(expectedHex, "hex").toString("base64");
        assert.equal(await C.sha256Base64(input), expectedB64, `[${mode}] sha256Base64`);
      }
    };

    await verifyAll("WebCrypto");
    await withSubtleDisabled(() => verifyAll("PureJS"));
  });

  it("RFC 4231 HMAC-SHA256 官方向量（含超长密钥与空密钥）双路径一致", async () => {
    const vectors = [
      {
        name: "RFC4231-TC1",
        key: hexToBytes("0b".repeat(20)),
        data: "Hi There",
        expected: "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7",
      },
      {
        name: "RFC4231-TC2",
        key: "Jefe",
        data: "what do ya want for nothing?",
        expected: "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843",
      },
      {
        name: "RFC4231-TC3",
        key: hexToBytes("aa".repeat(20)),
        data: hexToBytes("dd".repeat(50)),
        expected: "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe",
      },
      {
        name: "RFC4231-TC4",
        key: hexToBytes("0102030405060708090a0b0c0d0e0f10111213141516171819"),
        data: hexToBytes("cd".repeat(50)),
        expected: "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b",
      },
      {
        name: "RFC4231-TC6",
        key: hexToBytes("aa".repeat(131)),
        data: "Test Using Larger Than Block-Size Key - Hash Key First",
        expected: "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54",
      },
      {
        name: "RFC4231-TC7",
        key: hexToBytes("aa".repeat(131)),
        data: "This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.",
        expected: "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2",
      },
      {
        name: "EmptyKey",
        key: "",
        data: "empty-key-test",
        expected: nodeCrypto.createHmac("sha256", "").update("empty-key-test", "utf8").digest("hex"),
      },
    ];

    const verifyAll = async (mode) => {
      for (const v of vectors) {
        const hex = await C.hmacSha256Hex(v.key, v.data);
        assert.equal(hex, v.expected, `[${mode}] ${v.name} hex`);
        const b64 = await C.hmacSha256Base64(v.key, v.data);
        assert.equal(b64, Buffer.from(v.expected, "hex").toString("base64"), `[${mode}] ${v.name} b64`);
        const raw = await C.hmacSha256Raw(v.key, v.data);
        assert.equal(C.bytesToHex(raw), v.expected, `[${mode}] ${v.name} raw`);
      }
    };

    await verifyAll("WebCrypto");
    await withSubtleDisabled(() => verifyAll("PureJS"));
  });

  it("RFC 2202 HMAC-SHA1 官方向量（含超长密钥）双路径一致", async () => {
    const vectors = [
      {
        name: "RFC2202-TC1",
        key: hexToBytes("0b".repeat(20)),
        data: "Hi There",
        hex: "b617318655057264e28bc0b6fb378c8ef146be00",
      },
      {
        name: "RFC2202-TC2",
        key: "Jefe",
        data: "what do ya want for nothing?",
        hex: "effcdf6ae5eb2fa2d27416d5f184df9c259a7c79",
      },
      {
        name: "RFC2202-TC3",
        key: hexToBytes("aa".repeat(20)),
        data: hexToBytes("dd".repeat(50)),
        hex: "125d7342b9ac11cd91a39af48aa17b4f63f175d3",
      },
      {
        name: "RFC2202-TC4",
        key: hexToBytes("0102030405060708090a0b0c0d0e0f10111213141516171819"),
        data: hexToBytes("cd".repeat(50)),
        hex: "4c9007f4026250c6bc8414f9bf50c86c2d7235da",
      },
      {
        name: "RFC2202-TC6",
        key: hexToBytes("aa".repeat(80)),
        data: "Test Using Larger Than Block-Size Key - Hash Key First",
        hex: "aa4ae5e15272d00e95705637ce8a3b55ed402112",
      },
      {
        name: "RFC2202-TC7",
        key: hexToBytes("aa".repeat(80)),
        data: "Test Using Larger Than Block-Size Key and Larger Than One Block-Size Data",
        hex: "e8e99d0f45237d786d6bbaa7965c7808bbff1a91",
      },
    ];

    const verifyAll = async (mode) => {
      for (const v of vectors) {
        const expectedB64 = Buffer.from(v.hex, "hex").toString("base64");
        assert.equal(await C.hmacSha1Base64(v.key, v.data), expectedB64, `[${mode}] ${v.name}`);
      }
    };

    await verifyAll("WebCrypto");
    await withSubtleDisabled(() => verifyAll("PureJS"));
  });

  it("AES-128-ECB FIPS 197 向量、标准与 urlSafe Base64 加解密往返及异常边界", async () => {
    const fipsKey = hexToBytes("000102030405060708090a0b0c0d0e0f");
    const fipsPlain = hexToBytes("00112233445566778899aabbccddeeff");
    const fipsCipherB64 = await C.aes128EcbEncryptBase64(fipsPlain, fipsKey, false);
    const fipsCipherBytes = C.base64ToBytes(fipsCipherB64);
    assert.equal(C.bytesToHex(fipsCipherBytes.subarray(0, 16)), "69c4e0d86a7b0430d8cdb78070b4c55a");

    const cnkiKey = "4e87183cfd3a45fe";
    const samples = ["", "a", "0123456789abcdef", "Hello, world! 机器学习与学术翻译 🔬🚀"];
    for (const sample of samples) {
      const cipher = nodeCrypto.createCipheriv("aes-128-ecb", Buffer.from(cnkiKey, "utf8"), null);
      const expectedStd = Buffer.concat([cipher.update(sample, "utf8"), cipher.final()]).toString("base64");
      const expectedUrlSafe = expectedStd.replace(/\+/g, "-").replace(/\//g, "_");

      const actualStd = await C.aes128EcbEncryptBase64(sample, cnkiKey, false);
      const actualUrlSafe = await C.aes128EcbEncryptBase64(sample, cnkiKey, true);

      assert.equal(actualStd, expectedStd);
      assert.equal(actualUrlSafe, expectedUrlSafe);
      assert.ok(!actualUrlSafe.includes("+") && !actualUrlSafe.includes("/"));
      assert.equal(await C.aes128EcbDecryptBase64(actualStd, cnkiKey), sample);
      assert.equal(await C.aes128EcbDecryptBase64(actualUrlSafe, cnkiKey), sample);
    }

    await assert.rejects(() => C.aes128EcbEncryptBase64("hi", "short"), /16-byte/);
    await assert.rejects(() => C.aes128EcbDecryptBase64("AAAA", cnkiKey), /ciphertext length/);
    await assert.rejects(
      () => C.aes128EcbDecryptBase64(C.bytesToBase64(new Uint8Array(16).fill(0)), cnkiKey),
      /PKCS7/
    );
  });

  it("googleTk、rfc3986Encode、Base64 UTF-8、randomSalt 与 uuidV4", () => {
    const tkEn = C.googleTk("Hello, world.", "448487.932609646");
    assert.match(tkEn, /^\d+\.\d+$/);
    assert.equal(C.googleTk("Hello, world.", "448487.932609646"), tkEn);
    assert.notEqual(C.googleTk("Hello, world!", "448487.932609646"), tkEn);
    assert.match(C.googleTk("你好🚀世界", "448487.932609646"), /^\d+\.\d+$/);
    assert.match(C.googleTk(""), /^\d+\.\d+$/);

    assert.equal(C.rfc3986Encode("AZaz09-_.~"), "AZaz09-_.~");
    assert.equal(C.rfc3986Encode("a!b'c(d)e*f "), "a%21b%27c%28d%29e%2Af%20");
    assert.equal(C.rfc3986Encode("中文"), "%E4%B8%AD%E6%96%87");

    assert.equal(C.base64ToUtf8(C.utf8ToBase64("翻译引擎✨")), "翻译引擎✨");
    assert.match(C.randomSalt(24), /^[0-9a-zA-Z]{24}$/);
    assert.equal(C.randomSalt(0), "");
    assert.match(C.uuidV4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. 36 语种与跨服务语言码矩阵
// ═══════════════════════════════════════════════════════════════════════════

describe("3. 36 语种与跨服务语言码矩阵", () => {
  it("LANGS 精确包含 auto + 36 语种，normalizeLangCode 与 RTL 判定准确", () => {
    assert.equal(L.LANGS.length, 37);
    assert.equal(L.LANGS[0].code, "auto");
    assert.equal(L.LANGS.slice(1).length, 36);
    assert.equal(new Set(L.LANGS.map((x) => x.code)).size, 37);

    assert.equal(L.normalizeLangCode("zh-CN"), "zh-Hans");
    assert.equal(L.normalizeLangCode("zh_TW"), "zh-Hant");
    assert.equal(L.normalizeLangCode("zh-CHS"), "zh-Hans");
    assert.equal(L.normalizeLangCode("zh-CHT"), "zh-Hant");
    assert.equal(L.normalizeLangCode("jp"), "ja");
    assert.equal(L.normalizeLangCode("kor"), "ko");
    assert.equal(L.normalizeLangCode("en_uk"), "en-GB");
    assert.equal(L.normalizeLangCode("pt_BR"), "pt-BR");
    assert.equal(L.normalizeLangCode("eng_Latn"), "eng_Latn");
    assert.equal(L.normalizeLangCode("中文"), "zh-Hans");

    for (const rtl of ["ar", "he", "fa", "ur", "iw", "ar-SA", "he-IL", "yi", "ug"]) {
      assert.equal(L.isRtlLang(rtl), true, `${rtl} 应为 RTL`);
    }
    for (const ltr of ["zh-Hans", "zh-Hant", "en", "ja", "ko", "fr", "de", "ru", "auto", ""]) {
      assert.equal(L.isRtlLang(ltr), false, `${ltr} 应为 LTR`);
    }
  });

  it("保守 guessLanguage：识别主流语种并严格拒绝 URL/路径/数字/短串/无证据拉丁串", () => {
    assert.equal(L.guessLanguage("这是一个简体中文翻译测试句子。"), "zh-Hans");
    assert.equal(L.guessLanguage("這是繁體中文翻譯測試與臺灣資訊。"), "zh-Hant");
    assert.equal(L.guessLanguage("こんにちは、日本語のテストです。"), "ja");
    assert.equal(L.guessLanguage("안녕하세요, 한국어 번역 테스트입니다."), "ko");
    assert.equal(L.guessLanguage("Привет, как дела сегодня?"), "ru");
    assert.equal(L.guessLanguage("Привіт, як справи сьогодні?"), "uk");
    assert.equal(L.guessLanguage("مرحبا بكم في عالم الترجمة"), "ar");
    assert.equal(L.guessLanguage("שלום עולם"), "he");
    assert.equal(L.guessLanguage("Bonjour, comment allez-vous aujourd'hui ?"), "fr");
    assert.equal(L.guessLanguage("Guten Morgen, das ist eine Übersetzung für die Forschung."), "de");
    assert.equal(L.guessLanguage("Hola, ¿cómo estás? Esta es una prueba de traducción."), "es");
    assert.equal(L.guessLanguage("The quick brown fox jumps over the lazy dog."), "en");

    const rejected = [
      "",
      "a",
      "hi",
      "123456",
      "3.14159",
      "https://openapi.youdao.com/api?q=test",
      "www.example.com/docs",
      "C:\\Users\\demo\\notes.md",
      "/usr/local/bin/node",
      "./src/core/languages.js",
      "10.1038/s41586-021-03819-2",
      "arXiv:2301.00001v2",
      "user@example.com",
      "API",
      "HTTP",
      "camelCaseIdentifier",
      "snake_case_var",
      "config.json",
      "xyzqwerty",
    ];
    for (const s of rejected) {
      assert.equal(L.guessLanguage(s), null, `应拒绝猜语种: ${JSON.stringify(s)}`);
    }
  });

  it("matchesDisabledLang：支持代码、主语种前缀及中英文语种名匹配", () => {
    assert.equal(L.matchesDisabledLang("zh-Hans", "zh-Hans"), true);
    assert.equal(L.matchesDisabledLang("zh-Hans", "zh-CN"), true);
    assert.equal(L.matchesDisabledLang("zh-Hans", "zh"), true);
    assert.equal(L.matchesDisabledLang("zh-Hant", "zh"), true);
    assert.equal(L.matchesDisabledLang("zh-Hans", "中文"), true);
    assert.equal(L.matchesDisabledLang("zh-Hant", "中文"), true);
    assert.equal(L.matchesDisabledLang("zh-Hans", "简体中文"), true);
    assert.equal(L.matchesDisabledLang("en", "English"), true);
    assert.equal(L.matchesDisabledLang("en-US", "English"), true);
    assert.equal(L.matchesDisabledLang("en-GB", "en"), true);
    assert.equal(L.matchesDisabledLang("en", "英语"), true);
    assert.equal(L.matchesDisabledLang("ja", "jp, 日语"), true);
    assert.equal(L.matchesDisabledLang("fr-CA", "fr"), true);

    assert.equal(L.matchesDisabledLang("en", "zh,zh-CN,zh-Hans,中文"), false);
    assert.equal(L.matchesDisabledLang("ja", "zh,English"), false);
    assert.equal(L.matchesDisabledLang("zh-Hans", ""), false);
  });

  it("全量关键服务 mapLang 语言码矩阵", () => {
    for (const sid of ["youdaozhiyun", "youdaozhiyunllm", "youdao"]) {
      assert.equal(L.mapLang(sid, "zh-Hans", "to"), "zh-CHS");
      assert.equal(L.mapLang(sid, "zh-Hant", "to"), "zh-CHT");
      assert.equal(L.mapLang(sid, "en-US", "to"), "en");
      assert.equal(L.mapLang(sid, "auto", "from"), "auto");
      assert.equal(L.mapLang(sid, "auto", "to"), null);
    }

    const baiduPairs = [
      ["zh-Hans", "zh"],
      ["zh-Hant", "cht"],
      ["ja", "jp"],
      ["ko", "kor"],
      ["fr", "fra"],
      ["es", "spa"],
      ["ar", "ara"],
      ["vi", "vie"],
      ["sv", "swe"],
      ["da", "dan"],
      ["fi", "fin"],
      ["uk", "ukr"],
      ["he", "heb"],
      ["ro", "rom"],
      ["sl", "slo"],
      ["ms", "may"],
      ["pt-BR", "pot"],
      ["wyw", "wyw"],
      ["yue", "yue"],
    ];
    for (const [code, expected] of baiduPairs) {
      assert.equal(L.mapLang("baidu", code, "to"), expected, `baidu ${code}`);
      assert.equal(L.mapLang("baidufield", code, "to"), expected, `baidufield ${code}`);
    }
    assert.equal(L.mapLang("baidu", "xx-unknown", "to"), null);

    assert.equal(L.mapLang("tencent", "zh-Hans", "to"), "zh");
    assert.equal(L.mapLang("tencent", "zh-Hant", "to"), "zh-TW");
    assert.equal(L.mapLang("tencent", "wyw", "to"), null);

    assert.equal(L.mapLang("aliyun", "zh-Hans", "to"), "zh");
    assert.equal(L.mapLang("aliyun", "zh-Hant", "to"), "zh-tw");

    assert.equal(L.mapLang("niutranspro", "zh-Hans", "to"), "zh");
    assert.equal(L.mapLang("niutranspro", "zh-Hant", "to"), "cht");

    assert.equal(L.mapLang("huoshan", "zh-Hans", "to"), "zh");
    assert.equal(L.mapLang("huoshan", "zh-Hant", "to"), "zh-Hant");
    assert.equal(L.mapLang("huoshan", "wyw", "to"), "lzh");
    assert.equal(L.mapLang("huoshan", "auto", "from"), "");
    assert.equal(L.mapLang("huoshanweb", "zh-Hant", "to"), null);
    assert.equal(L.mapLang("huoshanweb", "zh-Hant", "from"), "zh");

    assert.equal(L.mapLang("xftrans", "zh-Hans", "to"), "cn");
    assert.equal(L.mapLang("xftrans", "zh-Hant", "to"), null);
    assert.equal(L.mapLang("xftrans", "zh-Hant", "to", { engine: "niutrans" }), "cht");
    assert.equal(L.mapLang("xftrans-niutrans", "zh-Hant", "to"), "cht");

    assert.equal(L.mapLang("deeplfree", "auto", "from"), "");
    assert.equal(L.mapLang("deeplfree", "auto", "to"), null);
    assert.equal(L.mapLang("deeplfree", "zh-Hans", "from"), "ZH");
    assert.equal(L.mapLang("deeplfree", "zh-Hant", "from"), "ZH");
    assert.equal(L.mapLang("deeplfree", "zh-Hans", "to"), "ZH-HANS");
    assert.equal(L.mapLang("deeplfree", "zh-Hant", "to"), "ZH-HANT");
    assert.equal(L.mapLang("deeplpro", "en", "from"), "EN");
    assert.equal(L.mapLang("deeplpro", "en", "to"), "EN-US");
    assert.equal(L.mapLang("deeplpro", "en-GB", "from"), "EN");
    assert.equal(L.mapLang("deeplpro", "en-GB", "to"), "EN-GB");
    assert.equal(L.mapLang("deeplpro", "pt", "from"), "PT");
    assert.equal(L.mapLang("deeplpro", "pt", "to"), "PT-PT");
    assert.equal(L.mapLang("deeplpro", "pt-BR", "to"), "PT-BR");

    assert.equal(L.mapLang("google", "zh-Hant", "from"), "zh-TW");
    assert.equal(L.mapLang("googleapi", "zh-Hant", "from"), "zh-TW");
    assert.equal(L.mapLang("google", "zh-Hans", "to"), "zh-CN");
    assert.equal(L.mapLang("mymemory", "zh-Hant", "from"), "zh-TW");
    assert.equal(L.mapLang("mymemory", "zh-Hans", "to"), "zh-CN");
    assert.equal(L.mapLang("mymemory", "auto", "from"), null);

    assert.equal(L.mapLang("qwenmt", "zh-Hans", "to"), "Chinese");
    assert.equal(L.mapLang("qwenmt", "zh-Hant", "to"), "Traditional Chinese");
    assert.equal(L.mapLang("qwenmt", "en", "from"), "English");
    assert.equal(L.mapLang("qwenmt", "ja", "to"), "Japanese");

    assert.equal(L.mapLang("nllb", "zh-Hans", "to"), "zho_Hans");
    assert.equal(L.mapLang("nllb", "zh-Hant", "to"), "zho_Hant");
    assert.equal(L.mapLang("nllb", "en", "from"), "eng_Latn");
    assert.equal(L.mapLang("nllb", "ja", "to"), "jpn_Jpan");
    assert.equal(L.mapLang("nllb", "ar", "to"), "arb_Arab");
    assert.equal(L.mapLang("nllb", "auto", "from"), null);
    assert.equal(L.mapLang("nllb", "fra_Latn", "from"), "fra_Latn");

    assert.equal(L.mapLang("mtranserver", "zh-Hans", "to", { v3: false }), "zh");
    assert.equal(L.mapLang("mtranserver", "zh-Hant", "to", { v3: false }), "zh");
    assert.equal(L.mapLang("mtranserver", "zh-Hans", "to", { v3: true }), "zh-Hans");
    assert.equal(L.mapLang("mtranserver", "zh-Hant", "to", { v3: true }), "zh-Hant");
    assert.equal(L.mapLang("mtranserver-v3", "zh-Hant", "to"), "zh-Hant");

    assert.equal(L.mapLang("cambridgedict", "en", "from"), "en");
    assert.equal(L.mapLang("cambridgedict", "fr", "from"), null);
    assert.equal(L.mapLang("cambridgedict", "zh-Hans", "to"), "english-chinese-simplified");
    assert.equal(L.mapLang("cambridgedict", "zh-Hant", "to"), "english-chinese-traditional");
    assert.equal(L.mapLang("cambridgedict", "ja", "to"), "english-japanese");
    assert.equal(L.mapLang("cambridgedict", "en", "to"), "english");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. 文本工具与 Markdown 保护
// ═══════════════════════════════════════════════════════════════════════════

describe("4. 文本工具与 Markdown 保护", () => {
  it("normalizeText：严格保留 \\t 与 \\n、去控制字符与 BOM、按 splitChar 去旧译文套娃", () => {
    const raw = "\uFEFFcol1\tcol2\r\na" + String.fromCharCode(0) + "b" + String.fromCharCode(7) + "c\nline3  ";
    assert.equal(T.normalizeText(raw), "col1\tcol2\na b c\nline3");
    assert.equal(T.normalizeText(null), "");
    assert.equal(T.normalizeText("Hello 🔤旧译文🔤 world", { splitChar: "🔤" }), "Hello world");
    assert.equal(T.normalizeText("Line 1\n🔤整行旧译文🔤\nLine 2", { splitChar: "🔤" }), "Line 1\nLine 2");
  });

  it("extractSingleWord：剥离 Markdown 包装、保留连字符/撇号词、拒绝数字与代码标识符", () => {
    assert.equal(T.extractSingleWord("**word**"), "word");
    assert.equal(T.extractSingleWord("`hello`"), "hello");
    assert.equal(T.extractSingleWord("_italic_"), "italic");
    assert.equal(T.extractSingleWord("~~strike~~"), "strike");
    assert.equal(T.extractSingleWord('"(Example)."'), "Example");
    assert.equal(T.extractSingleWord("well-known"), "well-known");
    assert.equal(T.extractSingleWord("state-of-the-art"), "state-of-the-art");
    assert.equal(T.extractSingleWord("don't"), "don't");
    assert.equal(T.extractSingleWord("「你好」"), "你好");
    assert.equal(T.extractSingleWord("こんにちは"), "こんにちは");
    assert.equal(T.extractSingleWord("안녕"), "안녕");

    for (const bad of [
      "",
      "123",
      "3.14",
      "hello world",
      "https://example.com",
      "src/core/text.js",
      "C:\\a\\b.md",
      "snake_case",
      "camelCase",
      "PascalCase",
      "XMLHttpRequest",
      "__init__",
      "foo()",
      "arr[0]",
      "var123",
      "a-b-c-d-e",
    ]) {
      assert.equal(T.extractSingleWord(bad), null, `应拒绝单词提取: ${JSON.stringify(bad)}`);
      assert.equal(T.isSingleWord(bad), false);
    }
  });

  it("splitSentences：按句拆分并精确保留句间 sep（空格与换行）", () => {
    const sample = "Hello world. How are you?\n\nFine!  Next.";
    const segs = T.splitSentences(sample);
    assert.deepEqual(
      segs.map((s) => s.text),
      ["Hello world.", "How are you?", "Fine!", "Next."]
    );
    assert.equal(segs[0].sep, " ");
    assert.equal(segs[1].sep, "\n\n");
    assert.equal(segs[2].sep, "  ");
    assert.equal(segs[3].sep, "");
    assert.equal(segs.map((s) => s.text + s.sep).join(""), sample);

    const zhSegs = T.splitSentences("第一句。第二句！\n第三句？");
    assert.deepEqual(zhSegs, [
      { text: "第一句。", sep: "" },
      { text: "第二句！", sep: "\n" },
      { text: "第三句？", sep: "" },
    ]);
    assert.deepEqual(T.splitSentences(""), []);
  });

  it("chunkText：支持字符与 UTF-8 字节切块、不丢字符、不撕裂代理对", () => {
    const paraText = "a".repeat(30) + "\n\n" + "b".repeat(30) + ". " + "c".repeat(30);
    const charChunks = T.chunkText(paraText, 50);
    assert.equal(charChunks.join(""), paraText);
    for (const ch of charChunks) assert.ok(ch.length <= 50);
    assert.ok(charChunks[0].endsWith("\n\n"));

    const emojis = "😀".repeat(10);
    const emojiChunks = T.chunkText(emojis, 5);
    assert.equal(emojiChunks.join(""), emojis);
    for (const ch of emojiChunks) {
      assert.ok(ch.length <= 5);
      assert.equal(ch.length % 2, 0, "不可在 UTF-16 代理对中间切断");
    }

    const cn = "中文字节切块测试。".repeat(8);
    const byteChunks = T.chunkText(cn, 30, { byBytes: true });
    assert.equal(byteChunks.join(""), cn);
    for (const ch of byteChunks) {
      assert.ok(Buffer.byteLength(ch, "utf8") <= 30, `超字节上限: ${Buffer.byteLength(ch, "utf8")}`);
    }
    assert.deepEqual(T.chunkText("你好", 2, { byBytes: true }), ["你", "好"]);
  });

  it("safeRegexReplace & stripResult：安全替换并防护 ReDoS 高危正则", () => {
    assert.equal(T.safeRegexReplace("Hello [1] world [2]", "\\[\\d+\\]", ""), "Hello  world ");
    const poison = "a".repeat(40) + "!";
    for (const badPat of ["(a+)+", "(a|aa)+", "(a)\\1", "a{1,500}", ".*.*", "a".repeat(205), "("]) {
      assert.equal(T.safeRegexReplace(poison, badPat, ""), poison, `应拒执行高危正则: ${badPat}`);
    }

    assert.equal(T.stripThinkingTags("<think>step 1</think>结果"), "结果");
    assert.equal(T.stripThinkingTags("<think>unterminated reasoning"), "");
    assert.equal(
      T.stripResult("<think>x</think>\n\n第一行\n\n  \n第二行 [tag]\n", {
        stripEmptyLines: true,
        resultRegex: "\\s*\\[tag\\]",
      }),
      "第一行\n第二行"
    );
  });

  it("protectMarkdown / restoreMarkdown：保护代码块/行内代码/公式/链接/双链/HTML、跳过货币并容错还原", () => {
    const src = [
      "Intro with `inlineCode` and ``a ` b``.",
      "Price is $5 and $10 today, while formula $x^2 + y^2 = z^2$ stays intact.",
      "$$\\int_0^1 f(x)\\,dx = 1$$",
      "See [[Wiki Note|Alias]] and ![[diagram.png]] and [official docs](https://example.com/a(1)?x=1).",
      'Html <span class="hi">keep</span> <!-- comment --> <https://morz.app>.',
      "```js",
      "const x = $1 + $2;",
      "```",
    ].join("\n");

    const { text: protectedText, tokens } = T.protectMarkdown(src);
    assert.ok(tokens.length >= 10);
    assert.ok(protectedText.includes("Price is $5 and $10 today"), protectedText);
    assert.ok(protectedText.includes("[official docs](@@MZT"), protectedText);
    assert.ok(!protectedText.includes("https://example.com/a(1)?x=1"));
    assert.ok(!protectedText.includes("x^2 + y^2 = z^2"));
    assert.ok(!protectedText.includes("const x = $1 + $2;"));
    assert.ok(!protectedText.includes("[[Wiki Note|Alias]]"));

    const mangled = protectedText
      .replace("[official docs](", "[官方文档]( ")
      .replace("@@MZT0@@", "＠＠ mzt 0 ＠＠")
      .replace("@@MZT2@@", "@@ mzt 2 @@");
    const restored = T.restoreMarkdown(mangled, tokens);
    assert.ok(restored.includes("`inlineCode`"));
    assert.ok(restored.includes("$x^2 + y^2 = z^2$"));
    assert.ok(restored.includes("$$\\int_0^1 f(x)\\,dx = 1$$"));
    assert.ok(restored.includes("[[Wiki Note|Alias]]"));
    assert.ok(restored.includes("![[diagram.png]]"));
    assert.ok(restored.includes("[官方文档](https://example.com/a(1)?x=1)"));
    assert.ok(restored.includes('<span class="hi">'));
    assert.ok(restored.includes("<!-- comment -->"));
    assert.ok(restored.includes("```js\nconst x = $1 + $2;\n```"));

    const collide = T.protectMarkdown("Keep @@MZT0@@ and `code`");
    assert.ok(!collide.tokens[0].placeholder.startsWith("@@MZT0"));
    assert.equal(T.restoreMarkdown(collide.text, collide.tokens), "Keep @@MZT0@@ and `code`");
  });

  it("smartJoinConcat：中英文与标点智能拼接", () => {
    assert.equal(T.smartJoinConcat("Hello", "world"), "Hello world");
    assert.equal(T.smartJoinConcat("你好", "世界"), "你好世界");
    assert.equal(T.smartJoinConcat("Hello", "世界"), "Hello世界");
    assert.equal(T.smartJoinConcat("你好", "world"), "你好world");
    assert.equal(T.smartJoinConcat("Hello ", "world"), "Hello world");
    assert.equal(T.smartJoinConcat("Hello", ", world."), "Hello, world.");
    assert.equal(T.smartJoinConcat("(", "word"), "(word");
    assert.equal(T.smartJoinConcat("well-", "known"), "well-known");
  });

  it("formatNoteInsertion：全部 5 种模式（append 绝不重复原文）", () => {
    const appendRes = T.formatNoteInsertion({
      raw: "Original English text",
      result: "中文译文",
      service: "bing",
      mode: "append",
    });
    assert.deepEqual(appendRes, { text: "\n\n中文译文", replaceRange: false });
    assert.ok(!appendRes.text.includes("Original English text"), "append 模式绝不能重复原文");

    const bqRes = T.formatNoteInsertion({
      raw: "A\nB",
      result: "第一行\n\n第二行",
      mode: "blockquote",
    });
    assert.deepEqual(bqRes, { text: "\n\n> 第一行\n>\n> 第二行", replaceRange: false });

    const coRes = T.formatNoteInsertion({
      raw: "Hi",
      result: "你好",
      service: "youdaozhiyun",
      mode: "callout",
    });
    assert.deepEqual(coRes, {
      text: "\n\n> [!note]- Translation (youdaozhiyun)\n> 你好",
      replaceRange: false,
    });

    const repRes = T.formatNoteInsertion({
      raw: "Hi",
      result: "你好",
      mode: "replace",
    });
    assert.deepEqual(repRes, { text: "你好", replaceRange: true });

    const custWithRaw = T.formatNoteInsertion({
      raw: "Price $1",
      result: "价格 $$1",
      service: "chatgpt",
      mode: "custom",
      template: "{{raw}}\n{{splitChar}}{{result}} ({{service}}){{splitChar}}",
      splitChar: "🔤",
    });
    assert.deepEqual(custWithRaw, {
      text: "Price $1\n🔤价格 $$1 (chatgpt)🔤",
      replaceRange: true,
    });

    const custNoRaw = T.formatNoteInsertion({
      raw: "Hi",
      result: "你好",
      service: "bing",
      mode: "custom",
      template: "\n> {{result}} — {{service}}",
    });
    assert.deepEqual(custNoRaw, { text: "\n> 你好 — bing", replaceRange: false });
  });

  it("parseMarkdownBlocks：无损拆解 frontmatter / code / blank / heading / text", () => {
    const md = [
      "---",
      "title: Paper",
      "tags: [ai]",
      "---",
      "",
      "# Section One",
      "",
      "First line",
      "second line.",
      "",
      "```python",
      "print('hi')",
      "```",
      "~~~",
      "tilde block",
      "~~~",
    ].join("\n");

    const blocks = T.parseMarkdownBlocks(md);
    assert.equal(blocks.map((b) => b.raw).join("\n"), md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ["frontmatter", "blank", "heading", "blank", "text", "blank", "code", "code"]
    );
    assert.equal(blocks[2].prefix, "# ");
    assert.equal(blocks[2].body, "Section One");
    assert.equal(blocks[4].body, "First line\nsecond line.");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. 全部核心服务协议 Mock 实测
// ═══════════════════════════════════════════════════════════════════════════

describe("5A. 国内云服务协议（重点：有道智云 & 子曰 & 百度 & 腾讯 & 阿里 & 火山 & 讯飞等）", () => {
  it("有道智云 youdaozhiyun：v3 SHA-256 签名（短/长 truncate）、vocabId 可选、domain 与错误码", async () => {
    const appKey = "yd_app_key";
    const appSecret = "yd_app_secret";

    const httpShort = createMockHttp(() => ({
      errorCode: "0",
      translation: ["第一行", "第二行"],
      l: "en2zh-CHS",
    }));
    const rShort = await runService(
      "youdaozhiyun",
      {
        text: "Hello, world.",
        from: "en-US",
        to: "zh-Hans",
        secret: `${appKey}#${appSecret}`,
        settings: { youdaozhiyunDomain: "computers" },
      },
      httpShort
    );
    assert.equal(rShort.text, "第一行\n第二行");
    assert.equal(rShort.detectedFrom, "en");
    assert.equal(httpShort.calls[0].url, "https://openapi.youdao.com/api");
    const f1 = new URLSearchParams(httpShort.calls[0].body);
    assert.equal(f1.get("from"), "en");
    assert.equal(f1.get("to"), "zh-CHS");
    assert.equal(f1.get("signType"), "v3");
    assert.equal(f1.get("domain"), "computers");
    assert.equal(f1.has("vocabId"), false, "空 vocabId 不应传递");
    const expectedSign1 = nodeCrypto
      .createHash("sha256")
      .update(`${appKey}Hello, world.${f1.get("salt")}${f1.get("curtime")}${appSecret}`, "utf8")
      .digest("hex");
    assert.equal(f1.get("sign"), expectedSign1);

    const longQ = "0123456789_middle_content_abcdefghij";
    const httpLong = createMockHttp(() => ({ errorCode: "0", translation: ["長文本譯文"] }));
    const rLong = await runService(
      "youdaozhiyun",
      {
        text: longQ,
        from: "auto",
        to: "zh-Hant",
        secret: `${appKey}#${appSecret}#vocab_99`,
        settings: { youdaozhiyunDomain: "nonexistent_domain" },
      },
      httpLong
    );
    assert.equal(rLong.text, "長文本譯文");
    const f2 = new URLSearchParams(httpLong.calls[0].body);
    assert.equal(f2.get("to"), "zh-CHT");
    assert.equal(f2.get("vocabId"), "vocab_99");
    assert.equal(f2.get("domain"), "general");
    const truncated = `${longQ.slice(0, 10)}${longQ.length}${longQ.slice(-10)}`;
    const expectedSign2 = nodeCrypto
      .createHash("sha256")
      .update(`${appKey}${truncated}${f2.get("salt")}${f2.get("curtime")}${appSecret}`, "utf8")
      .digest("hex");
    assert.equal(f2.get("sign"), expectedSign2);

    const httpErr202 = createMockHttp(() => ({ errorCode: "202" }));
    await assert.rejects(
      () => runService("youdaozhiyun", { text: "Hi", from: "en", to: "zh-Hans", secret: `${appKey}#${appSecret}` }, httpErr202),
      /\[202\].*签名校验失败/
    );
    const httpErr401 = createMockHttp(() => ({ errorCode: "401" }));
    await assert.rejects(
      () => runService("youdaozhiyun", { text: "Hi", from: "en", to: "zh-Hans", secret: `${appKey}#${appSecret}` }, httpErr401),
      /\[401\].*欠费/
    );
  });

  it("有道子曰 youdaozhiyunllm：i 参数 v3 签名、handleOption、JSON/.data.transFull/顶层/SSE 增量与降级", async () => {
    const appKey = "llm_ak";
    const appSecret = "llm_sk";

    const inputLong = "Academic translation input text for Youdao LLM!";
    const httpJson = createMockHttp(() => ({
      code: "0",
      data: { transFull: "有道子曰翻译结果", langType: "en" },
    }));
    const r1 = await runService(
      "youdaozhiyunllm",
      {
        text: inputLong,
        from: "auto",
        to: "zh-Hans",
        secret: `${appKey}#${appSecret}`,
        settings: { youdaozhiyunllmModel: "3", youdaozhiyunllmPrompt: "保持学术风格" },
      },
      httpJson
    );
    assert.equal(r1.text, "有道子曰翻译结果");
    assert.equal(r1.detectedFrom, "en");
    const params = new URLSearchParams(httpJson.calls[0].body);
    assert.equal(params.get("i"), inputLong);
    assert.equal(params.has("q"), false);
    assert.equal(params.get("handleOption"), "3");
    assert.equal(params.get("prompt"), "保持学术风格");
    const trunc = `${inputLong.slice(0, 10)}${inputLong.length}${inputLong.slice(-10)}`;
    const expectedSign = nodeCrypto
      .createHash("sha256")
      .update(`${appKey}${trunc}${params.get("salt")}${params.get("curtime")}${appSecret}`, "utf8")
      .digest("hex");
    assert.equal(params.get("sign"), expectedSign);

    const httpTop = createMockHttp(() => ({ transFull: "顶层译文" }));
    const r2 = await runService(
      "youdaozhiyunllm",
      { text: "Hi", from: "en", to: "zh-Hans", secret: `${appKey}#${appSecret}` },
      httpTop
    );
    assert.equal(r2.text, "顶层译文");

    const streamed = [];
    const ssePayload = [
      "event:message",
      'data:{"data":{"transIncre":"你好，"}}',
      "",
      "event:message",
      'data:{"data":{"transIncre":"世界。"}}',
      "",
      "data:[DONE]",
      "",
    ].join("\n");
    const httpStream = createMockHttp(
      () => ssePayload,
      async (_rec, onChunk) => {
        for (const piece of [ssePayload.slice(0, 40), ssePayload.slice(40)]) {
          onChunk(piece);
        }
        return ssePayload;
      }
    );
    const r3 = await runService(
      "youdaozhiyunllm",
      {
        text: "Hello world",
        from: "en",
        to: "zh-Hans",
        secret: `${appKey}#${appSecret}`,
        onStream: (partial) => streamed.push(partial),
      },
      httpStream
    );
    assert.equal(r3.text, "你好，世界。");
    assert.deepEqual(streamed, ["你好，", "你好，世界。"]);

    const httpFallback = createMockHttp(
      () => 'event:message\ndata:{"data":{"transFull":"降级完整译文"}}\n\n',
      async () => {
        throw new H.HttpError("CORS blocked", { status: 0, code: "STREAM_FALLBACK" });
      }
    );
    const r4 = await runService(
      "youdaozhiyunllm",
      {
        text: "Fallback",
        from: "en",
        to: "zh-Hans",
        secret: `${appKey}#${appSecret}`,
        onStream: () => {},
      },
      httpFallback
    );
    assert.equal(r4.text, "降级完整译文");
    assert.equal(httpFallback.calls.length, 1);
  });

  it("百度 & 百度垂直领域：MD5 签名（含 domain）、多段 \\n 拼接、mapLang===null 前置拒发", async () => {
    const http = createMockHttp(() => ({
      from: "en",
      to: "jp",
      trans_result: [
        { src: "Line 1", dst: "一行目" },
        { src: "Line 2", dst: "二行目" },
      ],
    }));

    const rBaidu = await runService(
      "baidu",
      { text: "Line 1\nLine 2", from: "en", to: "ja", secret: "bd_app#bd_key#1" },
      http
    );
    assert.equal(rBaidu.text, "一行目\n二行目");
    const f = new URLSearchParams(http.calls[0].body);
    assert.equal(f.get("to"), "jp");
    assert.equal(f.get("action"), "1");
    assert.equal(f.get("sign"), C.md5(`bd_appLine 1\nLine 2${f.get("salt")}bd_key`));

    const httpZero = createMockHttp(() => {
      throw new Error("should not be called");
    });
    await assert.rejects(
      () => runService("baidu", { text: "Hello", from: "en", to: "xx-invalid", secret: "bd_app#bd_key" }, httpZero),
      /不支持/
    );
    assert.equal(httpZero.calls.length, 0);

    const httpField = createMockHttp(() => ({
      from: "en",
      to: "zh",
      trans_result: [{ src: "Transformer", dst: "变换器" }],
    }));
    const rField = await runService(
      "baidufield",
      { text: "Transformer", from: "en", to: "zh-Hans", secret: "bd_app#bd_key#academic" },
      httpField
    );
    assert.equal(rField.text, "变换器");
    assert.equal(httpField.calls[0].url, "https://fanyi-api.baidu.com/api/trans/vip/fieldtranslate");
    const ff = new URLSearchParams(httpField.calls[0].body);
    assert.equal(ff.get("domain"), "academic");
    assert.equal(ff.get("sign"), C.md5(`bd_appTransformer${ff.get("salt")}academicbd_key`));
  });

  it("腾讯云 TMT：v3 TC3-HMAC-SHA256 官方向量校验、zh-TW 与源语失败自动 auto 重试", async () => {
    const officialDate = "2019-02-25";
    const officialPayload = String.raw`{"Limit": 1, "Filters": [{"Values": ["\u672a\u547d\u540d"], "Name": "instance-name"}]}`;
    const hashedPayload = await C.sha256Hex(officialPayload);
    assert.equal(hashedPayload, "35e9c5b0e3ae67532d3c9f17ead6c90222632e5b1ff7f6e89887f1398934f064");
    const canonicalReq = [
      "POST",
      "/",
      "",
      "content-type:application/json; charset=utf-8\nhost:cvm.tencentcloudapi.com\n",
      "content-type;host",
      hashedPayload,
    ].join("\n");
    const hashedCanReq = await C.sha256Hex(canonicalReq);
    assert.equal(hashedCanReq, "5ffe6a04c0664d6b969fab9a13bdab201d63ee709638e2749d62a09ca18d7031");
    const stringToSign = `TC3-HMAC-SHA256\n1551113065\n${officialDate}/cvm/tc3_request\n${hashedCanReq}`;
    const kDate = await C.hmacSha256Raw("TC3Gu5t9xGARNpq86cd98joQYCN3*******", officialDate);
    const kService = await C.hmacSha256Raw(kDate, "cvm");
    const kSigning = await C.hmacSha256Raw(kService, "tc3_request");
    const officialSig = await C.hmacSha256Hex(kSigning, stringToSign);
    const refKDate = nodeCrypto.createHmac("sha256", "TC3Gu5t9xGARNpq86cd98joQYCN3*******").update(officialDate).digest();
    const refKService = nodeCrypto.createHmac("sha256", refKDate).update("cvm").digest();
    const refKSigning = nodeCrypto.createHmac("sha256", refKService).update("tc3_request").digest();
    const refOfficialSig = nodeCrypto.createHmac("sha256", refKSigning).update(stringToSign).digest("hex");
    assert.equal(officialSig, refOfficialSig);
    assert.equal(officialSig, "2230eefd229f582d8b1b891af7107b91597240707d778ab3738f756258d7652c");

    const frozenMs = 1700000000 * 1000;
    const http = createMockHttp((rec, idx) => {
      const body = JSON.parse(rec.body);
      if (idx === 0) {
        assert.equal(body.Source, "fr");
        assert.equal(body.Target, "zh-TW");
        return {
          Response: {
            Error: {
              Code: "UnsupportedOperation.UnsupportedSourceLanguage",
              Message: "source language not supported",
            },
          },
        };
      }
      assert.equal(body.Source, "auto");
      return { Response: { TargetText: "繁體譯文", Source: "en" } };
    });

    const res = await withFrozenNow(frozenMs, () =>
      runService(
        "tencent",
        {
          text: "Hello",
          from: "fr",
          to: "zh-Hant",
          secret: "AKID_TEST#SECRET_KEY#ap-beijing#42",
          settings: { tencentTermRepoIDList: "term-1, term-2" },
        },
        http
      )
    );
    assert.equal(res.text, "繁體譯文");
    assert.equal(res.detectedFrom, "en");
    assert.equal(http.calls.length, 2);

    const call2 = http.calls[1];
    assert.equal(call2.headers["X-TC-Region"], "ap-beijing");
    assert.equal(call2.headers["X-TC-Action"], "TextTranslate");
    assert.equal(call2.headers["X-TC-Timestamp"], "1700000000");
    const parsedBody2 = JSON.parse(call2.body);
    assert.equal(parsedBody2.ProjectId, 42);
    assert.deepEqual(parsedBody2.TermRepoIDList, ["term-1", "term-2"]);

    const date2 = new Date(frozenMs).toISOString().slice(0, 10);
    const bodyHash = nodeCrypto.createHash("sha256").update(call2.body, "utf8").digest("hex");
    const canReq2 = [
      "POST",
      "/",
      "",
      "content-type:application/json; charset=utf-8\nhost:tmt.tencentcloudapi.com\nx-tc-action:texttranslate\n",
      "content-type;host;x-tc-action",
      bodyHash,
    ].join("\n");
    const sts2 = `TC3-HMAC-SHA256\n1700000000\n${date2}/tmt/tc3_request\n${nodeCrypto.createHash("sha256").update(canReq2).digest("hex")}`;
    const d1 = nodeCrypto.createHmac("sha256", "TC3SECRET_KEY").update(date2).digest();
    const d2 = nodeCrypto.createHmac("sha256", d1).update("tmt").digest();
    const d3 = nodeCrypto.createHmac("sha256", d2).update("tc3_request").digest();
    const expectedSig2 = nodeCrypto.createHmac("sha256", d3).update(sts2).digest("hex");
    assert.equal(
      call2.headers.Authorization,
      `TC3-HMAC-SHA256 Credential=AKID_TEST/${date2}/tmt/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=${expectedSig2}`
    );
  });

  it("阿里云 MT：RPC 1.0 HMAC-SHA1 官方向量、3 段 #endpoint、zh-tw 与数字 Code: 200", async () => {
    const aliVecParams = {
      Format: "XML",
      AccessKeyId: "testid",
      Action: "DescribeRegions",
      SignatureMethod: "HMAC-SHA1",
      SignatureNonce: "3ee8c1b8-83d3-44af-a94f-4e0ad82fd6cf",
      SignatureVersion: "1.0",
      Timestamp: "2016-02-23T12:46:24Z",
      Version: "2014-05-26",
    };
    const canQ = Object.keys(aliVecParams)
      .sort()
      .map((k) => `${C.rfc3986Encode(k)}=${C.rfc3986Encode(aliVecParams[k])}`)
      .join("&");
    const aliSig = await C.hmacSha1Base64("testsecret&", `GET&%2F&${C.rfc3986Encode(canQ)}`);
    assert.equal(aliSig, "OLeaidS1JvxuMvnyHOwuJ+uX5qY=");

    const http = createMockHttp(() => ({
      Code: 200,
      Data: { Translated: "阿里譯文", DetectedLanguage: "en" },
    }));
    const res = await runService(
      "aliyun",
      {
        text: "Hello *world*!",
        from: "auto",
        to: "zh-Hant",
        secret: "LTAI_KEY#ALI_SECRET#https://mt.cn-hangzhou.aliyuncs.com/",
        settings: { aliyunAction: "TranslateGeneral", aliyunScene: "general" },
      },
      http
    );
    assert.equal(res.text, "阿里譯文");
    assert.equal(res.detectedFrom, "en");
    assert.equal(http.calls[0].url, "https://mt.cn-hangzhou.aliyuncs.com/");

    const bodyParams = new URLSearchParams(http.calls[0].body);
    assert.equal(bodyParams.get("TargetLanguage"), "zh-tw");
    assert.equal(bodyParams.get("SignatureMethod"), "HMAC-SHA1");
    const sentSig = bodyParams.get("Signature");
    const unsignedKeys = [...bodyParams.keys()].filter((k) => k !== "Signature").sort();
    const recomputedCanQ = unsignedKeys
      .map((k) => `${C.rfc3986Encode(k)}=${C.rfc3986Encode(bodyParams.get(k))}`)
      .join("&");
    const recomputedSts = `POST&%2F&${C.rfc3986Encode(recomputedCanQ)}`;
    const expectedSig = nodeCrypto.createHmac("sha1", "ALI_SECRET&").update(recomputedSts, "utf8").digest("base64");
    assert.equal(sentSig, expectedSig);
  });

  it("火山官方 API huoshan：8 位 ShortDate + host 签名头 + 动态 TargetLanguage + HMAC-SHA256 验签", async () => {
    const http = createMockHttp(() => ({
      TranslationList: [
        { Translation: "こんにちは", DetectedSourceLanguage: "en" },
        { Translation: "世界", DetectedSourceLanguage: "en" },
      ],
    }));
    const res = await runService(
      "huoshan",
      {
        texts: ["Hello", "World"],
        from: "auto",
        to: "ja",
        secret: "AKLT_VOLC#VOLC_SECRET",
      },
      http
    );
    assert.deepEqual(res.texts, ["こんにちは", "世界"]);
    assert.equal(res.detectedFrom, "en");

    const call = http.calls[0];
    const bodyObj = JSON.parse(call.body);
    assert.equal(bodyObj.TargetLanguage, "ja");
    assert.equal("SourceLanguage" in bodyObj, false, "auto 时应省略 SourceLanguage");
    assert.equal(call.headers.Host, "translate.volcengineapi.com");

    const xDate = call.headers["X-Date"];
    assert.match(xDate, /^\d{8}T\d{6}Z$/);
    const shortDate = xDate.slice(0, 8);
    assert.equal(shortDate.length, 8);

    const auth = call.headers.Authorization;
    assert.ok(auth.includes(`Credential=AKLT_VOLC/${shortDate}/cn-north-1/translate/request`), auth);
    assert.ok(auth.includes("SignedHeaders=content-type;host;x-content-sha256;x-date"), auth);

    const bodySha = nodeCrypto.createHash("sha256").update(call.body, "utf8").digest("hex");
    assert.equal(call.headers["X-Content-Sha256"], bodySha);
    const canReq = [
      "POST",
      "/",
      "Action=TranslateText&Version=2020-06-01",
      `content-type:application/json\nhost:translate.volcengineapi.com\nx-content-sha256:${bodySha}\nx-date:${xDate}\n`,
      "content-type;host;x-content-sha256;x-date",
      bodySha,
    ].join("\n");
    const sts = `HMAC-SHA256\n${xDate}\n${shortDate}/cn-north-1/translate/request\n${nodeCrypto.createHash("sha256").update(canReq).digest("hex")}`;
    const kDate = nodeCrypto.createHmac("sha256", "VOLC_SECRET").update(shortDate).digest();
    const kRegion = nodeCrypto.createHmac("sha256", kDate).update("cn-north-1").digest();
    const kService = nodeCrypto.createHmac("sha256", kRegion).update("translate").digest();
    const kSigning = nodeCrypto.createHmac("sha256", kService).update("request").digest();
    const expectedSig = nodeCrypto.createHmac("sha256", kSigning).update(sts).digest("hex");
    assert.ok(auth.endsWith(`Signature=${expectedSig}`), auth);
  });

  it("讯飞双引擎 xftrans：itrans vs ntrans、Digest + HMAC-SHA256 验签、cn/cht", async () => {
    const httpIts = createMockHttp(() => ({
      code: 0,
      data: { result: { from: "en", trans_result: { dst: "你好" } } },
    }));
    const rIts = await runService(
      "xftrans",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "APP1#API_SECRET#API_KEY",
        settings: { xftransEngine: "xftrans" },
      },
      httpIts
    );
    assert.equal(rIts.text, "你好");
    assert.equal(httpIts.calls[0].url, "https://itrans.xfyun.cn/v2/its");
    const itsBody = JSON.parse(httpIts.calls[0].body);
    assert.equal(itsBody.business.to, "cn");
    assert.equal(C.base64ToUtf8(itsBody.data.text), "Hello");

    const expectedDigest = `SHA-256=${nodeCrypto.createHash("sha256").update(httpIts.calls[0].body, "utf8").digest("base64")}`;
    assert.equal(httpIts.calls[0].headers.Digest, expectedDigest);
    const sigOrigin = `host: itrans.xfyun.cn\ndate: ${httpIts.calls[0].headers.Date}\nPOST /v2/its HTTP/1.1\ndigest: ${expectedDigest}`;
    const expectedSig = nodeCrypto.createHmac("sha256", "API_SECRET").update(sigOrigin, "utf8").digest("base64");
    assert.equal(
      httpIts.calls[0].headers.Authorization,
      `api_key="API_KEY", algorithm="hmac-sha256", headers="host date request-line digest", signature="${expectedSig}"`
    );

    await assert.rejects(
      () =>
        runService(
          "xftrans",
          { text: "Hello", from: "en", to: "zh-Hant", secret: "APP1#API_SECRET#API_KEY", settings: { xftransEngine: "xftrans" } },
          httpIts
        ),
      /讯飞小牛/
    );

    const httpOts = createMockHttp(() => ({
      code: 0,
      data: { result: { from: "en", trans_result: { dst: "你好繁體" } } },
    }));
    const rOts = await runService(
      "xftrans",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hant",
        secret: "APP1#API_SECRET#API_KEY",
        settings: { xftransEngine: "niutrans" },
      },
      httpOts
    );
    assert.equal(rOts.text, "你好繁體");
    assert.equal(httpOts.calls[0].url, "https://ntrans.xfyun.cn/v2/ots");
    assert.equal(JSON.parse(httpOts.calls[0].body).business.to, "cht");
  });

  it("彩云小译 caiyun、小牛 niutranspro v1/v2、Qwen-MT qwenmt", async () => {
    const httpCy = createMockHttp(() => ({ target: ["你好", "世界"] }));
    const rCy = await runService(
      "caiyun",
      { texts: ["Hello", "World"], from: "en", to: "zh-Hans", secret: "token my_cy_tok" },
      httpCy
    );
    assert.deepEqual(rCy.texts, ["你好", "世界"]);
    assert.equal(httpCy.calls[0].headers["X-Authorization"], "token my_cy_tok");
    assert.equal(JSON.parse(httpCy.calls[0].body).trans_type, "en2zh");
    await assert.rejects(
      () => runService("caiyun", { text: "Hallo", from: "de", to: "en", secret: "my_cy_tok" }, httpCy),
      /不支持/
    );

    const httpNiu1 = createMockHttp(() => ({ from: "en", tgt_text: "小牛v1譯文" }));
    const rNiu1 = await runService(
      "niutranspro",
      { text: "Hello", from: "en", to: "zh-Hant", secret: "niu_v1_key", settings: { niutransDictNo: "d1" } },
      httpNiu1
    );
    assert.equal(rNiu1.text, "小牛v1譯文");
    assert.equal(httpNiu1.calls[0].url, "https://api.niutrans.com/NiuTransServer/translation");
    const niu1Body = JSON.parse(httpNiu1.calls[0].body);
    assert.equal(niu1Body.to, "cht");
    assert.equal(niu1Body.dictNo, "d1");

    const httpNiu2 = createMockHttp(() => ({ from: "en", tgtText: "小牛v2译文" }));
    const rNiu2 = await runService(
      "niutranspro",
      { text: "Hello", from: "en", to: "zh-Hans", secret: "app99#secret_v2" },
      httpNiu2
    );
    assert.equal(rNiu2.text, "小牛v2译文");
    assert.equal(httpNiu2.calls[0].url, "https://api.niutrans.com/v2/text/translate");
    const niu2Body = JSON.parse(httpNiu2.calls[0].body);
    const niu2Params = { ...niu2Body, apikey: "secret_v2" };
    delete niu2Params.authStr;
    const expectedAuthStr = C.md5(
      Object.keys(niu2Params)
        .sort()
        .map((k) => `${k}=${niu2Params[k]}`)
        .join("&")
    );
    assert.equal(niu2Body.authStr, expectedAuthStr);

    const httpQwen = createMockHttp(() => ({
      choices: [{ message: { content: "\n通义千问译文" } }],
    }));
    const rQwen = await runService(
      "qwenmt",
      {
        text: "Neural networks",
        from: "en",
        to: "zh-Hans",
        secret: "sk-dashscope",
        settings: { qwenmtDomains: "Computer Science" },
      },
      httpQwen
    );
    assert.equal(rQwen.text, "通义千问译文");
    assert.equal(httpQwen.calls[0].url, "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
    const qwenBody = JSON.parse(httpQwen.calls[0].body);
    assert.deepEqual(qwenBody.translation_options, {
      source_lang: "English",
      target_lang: "Simplified Chinese",
      domains: "Computer Science",
    });
  });
});

describe("5B. 国际云服务协议（DeepL Free/Pro、Microsoft Azure、WordsTalk、OpenL）", () => {
  it("DeepL Free/Pro：:fx 校验、dp 自动路由、EN-US 目标码与空数组判空", async () => {
    const httpFree = createMockHttp(() => ({
      translations: [{ text: "Hello US", detected_source_language: "ZH" }],
    }));
    const rFree = await runService(
      "deeplfree",
      {
        text: "你好",
        from: "auto",
        to: "en",
        secret: "free-key-123:fx",
        settings: { deeplFormality: "more" },
      },
      httpFree
    );
    assert.equal(rFree.text, "Hello US");
    assert.equal(rFree.detectedFrom, "ZH");
    assert.equal(httpFree.calls[0].url, "https://api-free.deepl.com/v2/translate");
    assert.equal(httpFree.calls[0].headers.Authorization, "DeepL-Auth-Key free-key-123:fx");
    const freeBody = JSON.parse(httpFree.calls[0].body);
    assert.equal(freeBody.target_lang, "EN-US");
    assert.equal("source_lang" in freeBody, false);
    assert.equal(freeBody.formality, "more");

    await assert.rejects(
      () => runService("deeplfree", { text: "Hi", from: "en", to: "zh-Hans", secret: "paid-key-without-fx" }, httpFree),
      /:fx/
    );

    const httpDp = createMockHttp(() => ({ translations: [{ text: "专业版译文" }] }));
    const rDp = await runService(
      "deeplpro",
      { text: "Hello", from: "en", to: "zh-Hans", secret: "thirdparty_key_dp" },
      httpDp
    );
    assert.equal(rDp.text, "专业版译文");
    assert.equal(httpDp.calls[0].url, "https://api.deepl-pro.com/v2/translate");

    const httpEmpty = createMockHttp(() => ({ translations: [] }));
    await assert.rejects(
      () => runService("deeplpro", { text: "Hello", from: "en", to: "zh-Hans", secret: "pro-key" }, httpEmpty),
      /为空|Empty/
    );
  });

  it("微软 Azure、WordsTalk（noAutoRetry + 5000 限额）与 OpenL 多引擎聚合", async () => {
    const httpMs = createMockHttp(() => [
      { detectedLanguage: { language: "en" }, translations: [{ text: "微软译文" }] },
    ]);
    await runService(
      "microsoft",
      { text: "Hello", from: "auto", to: "zh-Hans", secret: "ms_key_1#global" },
      httpMs
    );
    assert.equal("Ocp-Apim-Subscription-Region" in httpMs.calls[0].headers, false, "global 时应省略 Region 头");
    assert.ok(!httpMs.calls[0].url.includes("from="));

    await runService(
      "microsoft",
      { text: "Hello", from: "en", to: "zh-Hans", secret: "ms_key_1#eastus" },
      httpMs
    );
    assert.equal(httpMs.calls[1].headers["Ocp-Apim-Subscription-Region"], "eastus");

    assert.equal(SVC.getService("wordstalk").noAutoRetry, true);
    const httpWt = createMockHttp(() => ({ choices: [{ message: { content: "学术译文" } }] }));
    const rWt = await runService("wordstalk", { text: "Abstract", from: "en", to: "zh-Hans", secret: "wt_key" }, httpWt);
    assert.equal(rWt.text, "学术译文");
    assert.equal(httpWt.calls[0].headers.Authorization, "Bearer wt_key");
    await assert.rejects(
      () => runService("wordstalk", { text: "a".repeat(5001), from: "en", to: "zh-Hans", secret: "wt_key" }, httpWt),
      /5000/
    );

    const httpOpenL = createMockHttp(() => ({
      results: {
        deepl: { status: true, result: "DeepL译文" },
        google: { status: false, msg: "timeout" },
      },
    }));
    const rOpenL = await runService(
      "openl",
      { text: "Hello", from: "en", to: "zh-Hans", secret: "deepl,google#openl_key" },
      httpOpenL
    );
    assert.equal(rOpenL.text, "[deepl] DeepL译文\n[google] (失败: timeout)");
    assert.deepEqual(JSON.parse(httpOpenL.calls[0].body).services, ["deepl", "google"]);
  });
});

describe("5C. 免密与自建服务协议（全部 16 个 Group 0 & Group 1 服务）", () => {
  it("Bing 批量、Google/GoogleAPI 反代与多段拼接、有道免费", async () => {
    const httpBing = createMockHttp(() => [
      { detectedLanguage: { language: "en" }, translations: [{ text: "一" }] },
      { detectedLanguage: { language: "en" }, translations: [{ text: "二" }] },
    ]);
    const rBing = await runService("bing", { texts: ["One", "Two"], from: "auto", to: "zh-Hans" }, httpBing);
    assert.deepEqual(rBing.texts, ["一", "二"]);
    assert.equal(rBing.detectedFrom, "en");
    assert.ok(httpBing.calls[0].url.includes("from=&to=zh-Hans"));

    const httpG = createMockHttp(() => [[["你好，", "Hello, "], ["世界。", "world."]], null, "en"]);
    const rG = await runService(
      "google",
      { text: "Hello, world.", from: "zh-Hant", to: "en", secret: "https://g-proxy.example.com/" },
      httpG
    );
    assert.equal(rG.text, "你好，世界。");
    assert.equal(rG.detectedFrom, "en");
    assert.ok(httpG.calls[0].url.startsWith("https://g-proxy.example.com/translate_a/single?"));
    assert.ok(httpG.calls[0].url.includes("sl=zh-TW"));
    assert.ok(httpG.calls[0].url.includes("tk="));

    const httpGApi = createMockHttp(() => [[["结果", "Result"]], null, "en"]);
    const rGApi = await runService("googleapi", { text: "Result", from: "auto", to: "zh-Hans" }, httpGApi);
    assert.equal(rGApi.text, "结果");
    assert.ok(httpGApi.calls[0].url.startsWith("https://translate.googleapis.com/translate_a/single?"));

    const httpYd = createMockHttp(() => ({ errorCode: "0", translation: ["有道免费译文"], l: "en2zh-CHS" }));
    const rYd = await runService("youdao", { text: "Hello", from: "auto", to: "zh-Hans" }, httpYd);
    assert.equal(rYd.text, "有道免费译文");
    assert.equal(rYd.detectedFrom, "en");
  });

  it("火山网页 huoshanweb：dst===src 合法不报错、仅 5xx 重试（4xx 不重试）、拒繁前置拦截", async () => {
    const httpSame = createMockHttp(() => ({
      translation: "CUDA",
      detected_language: "en",
      base_resp: { status_code: 0 },
    }));
    const rSame = await runService("huoshanweb", { text: "CUDA", from: "auto", to: "zh-Hans" }, httpSame);
    assert.equal(rSame.text, "CUDA");

    const http5xx = createMockHttp((_rec, idx) => {
      if (idx === 0) return httpResp(502, "Bad Gateway");
      return { translation: "重试成功", base_resp: { status_code: 0 } };
    });
    const r5xx = await runService("huoshanweb", { text: "Retry me", from: "en", to: "zh-Hans" }, http5xx);
    assert.equal(r5xx.text, "重试成功");
    assert.equal(http5xx.calls.length, 2);

    const http4xx = createMockHttp(() => httpResp(400, "Bad Request"));
    await assert.rejects(
      () => runService("huoshanweb", { text: "Bad", from: "en", to: "zh-Hans" }, http4xx),
      /HTTP 400/
    );
    assert.equal(http4xx.calls.length, 1);

    const httpZero = createMockHttp(() => {
      throw new Error("should not call");
    });
    await assert.rejects(
      () => runService("huoshanweb", { text: "Hi", from: "en", to: "zh-Hant" }, httpZero),
      /zh-Hant/
    );
    assert.equal(httpZero.calls.length, 0);
  });

  it("CNKI（AES 加密 + 广告清理）、金山词霸 iCIBA（MD5+AES 双向）、海词 Haici（appId 提取）", async () => {
    const httpCnki = createMockHttp(async (rec) => {
      if (rec.url.includes("/getToken")) return { code: 200, data: "cnki_tok_1" };
      const body = JSON.parse(rec.body);
      assert.equal(rec.headers.Token, "cnki_tok_1");
      assert.equal(await C.aes128EcbDecryptBase64(body.words, "4e87183cfd3a45fe"), "Neural paper");
      return {
        code: 200,
        data: { mResult: "神经论文 查看名企职位详情https://dict.cnki.net/ad/promo.html" },
      };
    });
    const rCnki = await runService("cnki", { text: "Neural paper", from: "en", to: "zh-Hans" }, httpCnki);
    assert.equal(rCnki.text, "神经论文");

    const icibaEncryptedResp = await C.aes128EcbEncryptBase64(
      JSON.stringify({ out: "词霸译文" }),
      "aahc3TfyfCEmER33",
      false
    );
    const httpIciba = createMockHttp(async (rec) => {
      const u = new URL(rec.url);
      const expectedMd5 = C.md5("6key_web_new_fanyi6dVjYLFyzfkFkkHello").slice(0, 16);
      const expectedSign = await C.aes128EcbEncryptBase64(expectedMd5, "L4fBtD5fLC9FQw22", false);
      assert.equal(u.searchParams.get("sign"), expectedSign);
      return { status: 1, content: icibaEncryptedResp };
    });
    const rIciba = await runService("iciba", { text: "Hello", from: "en", to: "zh-Hans" }, httpIciba);
    assert.equal(rIciba.text, "词霸译文");

    const httpHaici = createMockHttp((rec) => {
      if (rec.url.includes("capi.dict.cn/fanyi.php")) {
        return 'var appId = "T_HAICI_APPID_123456";';
      }
      assert.ok(rec.url.includes("appId=T_HAICI_APPID_123456"));
      return '\uFEFF[{"From":"en","TranslatedText":"海词译文"}]';
    });
    const rHaici = await runService("haici", { text: "Hello", from: "auto", to: "zh-Hans" }, httpHaici);
    assert.equal(rHaici.text, "海词译文");
    assert.equal(rHaici.detectedFrom, "en");
  });

  it("MyMemory（body responseStatus 校验 + 同语短路）、腾讯 TranSmart、DeepLX", async () => {
    const httpMm = createMockHttp(() => ({
      responseStatus: 200,
      responseData: { translatedText: "Hello" },
    }));
    const rMm = await runService(
      "mymemory",
      { text: "你好", from: "zh-Hant", to: "en", settings: { mymemoryEmail: "a@b.com" } },
      httpMm
    );
    assert.equal(rMm.text, "Hello");
    assert.ok(httpMm.calls[0].url.includes("langpair=zh-TW%7Cen"));
    assert.ok(httpMm.calls[0].url.includes("de=a%40b.com"));

    const httpMmErr = createMockHttp(() => ({
      responseStatus: "403",
      responseDetails: "QUERY LENGTH LIMIT EXCEEDED",
      responseData: { translatedText: "QUERY LENGTH LIMIT EXCEEDED" },
    }));
    await assert.rejects(
      () => runService("mymemory", { text: "Hi", from: "en", to: "zh-Hans" }, httpMmErr),
      /QUERY LENGTH LIMIT/
    );

    const httpMmZero = createMockHttp(() => {
      throw new Error("should not call");
    });
    const rMmSame = await runService("mymemory", { text: "Same", from: "en", to: "en" }, httpMmZero);
    assert.equal(rMmSame.text, "Same");
    assert.equal(httpMmZero.calls.length, 0);

    const httpTm = createMockHttp((rec) => {
      const body = JSON.parse(rec.body);
      assert.deepEqual(body.source.text_list, ["Line 1", "Line 2"]);
      return { header: { ret_code: "succ" }, auto_translation: ["行1", "行2"] };
    });
    const rTm = await runService("tencenttransmart", { text: "Line 1\nLine 2", from: "en", to: "zh-Hans" }, httpTm);
    assert.equal(rTm.text, "行1\n行2");

    const httpDlx = createMockHttp(() => ({ result: { lang: "EN", texts: [{ text: "DeepLX译文" }] } }));
    const rDlx = await runService("deeplx", { text: "Hello", from: "auto", to: "zh-Hans" }, httpDlx);
    assert.equal(rDlx.text, "DeepLX译文");
    assert.equal(rDlx.detectedFrom, "en");
  });

  it("自建服务：DeepLX(API)、LibreTranslate、MTranServer v2/v3、NLLB（api/serve）、Pot", async () => {
    const httpDlc = createMockHttp(() => ({ code: 200, data: "自建DeepLX译文", source_lang: "EN" }));
    const rDlc = await runService(
      "deeplcustom",
      {
        text: "Hello",
        from: "auto",
        to: "zh-Hans",
        secret: "my_tok",
        settings: { deeplcustomEndpoint: "http://localhost:1188/translate" },
      },
      httpDlc
    );
    assert.equal(rDlc.text, "自建DeepLX译文");
    assert.equal(httpDlc.calls[0].headers.Authorization, "Bearer my_tok");

    const httpLt = createMockHttp(() => ({ translatedText: "繁體結果", detectedLanguage: { language: "en" } }));
    const rLt = await runService(
      "libretranslate",
      {
        text: "Hi",
        from: "auto",
        to: "zh-Hant",
        secret: "lt_key",
        settings: { libretranslateEndpoint: "http://localhost:5000" },
      },
      httpLt
    );
    assert.equal(rLt.text, "繁體結果");
    assert.equal(httpLt.calls[0].url, "http://localhost:5000/translate");
    assert.equal(JSON.parse(httpLt.calls[0].body).target, "zt");
    assert.equal(JSON.parse(httpLt.calls[0].body).api_key, "lt_key");

    const httpMt = createMockHttp(() => ({ result: "MTran结果" }));
    await runService(
      "mtranserver",
      { text: "Hi", from: "en", to: "zh-Hant", secret: "tok", settings: { mtranserverV3: false } },
      httpMt
    );
    assert.equal(JSON.parse(httpMt.calls[0].body).to, "zh");
    assert.equal(httpMt.calls[0].headers.Authorization, "tok");

    await runService(
      "mtranserver",
      { text: "Hi", from: "en", to: "zh-Hant", settings: { mtranserverV3: true } },
      httpMt
    );
    assert.equal(JSON.parse(httpMt.calls[1].body).to, "zh-Hant");

    const httpNllbApi = createMockHttp(() => JSON.stringify({ result: "NLLB-API译文" }));
    const rNllb1 = await runService(
      "nllb",
      { text: "Hello", from: "en", to: "zh-Hans", settings: { nllbMode: "nllb-api" } },
      httpNllbApi
    );
    assert.equal(rNllb1.text, "NLLB-API译文");
    assert.ok(httpNllbApi.calls[0].url.includes("source=eng_Latn&target=zho_Hans"));

    const httpNllbServe = createMockHttp(() => ({ translation: ["NLLB-Serve译文"] }));
    const rNllb2 = await runService(
      "nllb",
      { text: "Hello", from: "en", to: "ja", settings: { nllbMode: "nllb-serve" } },
      httpNllbServe
    );
    assert.equal(rNllb2.text, "NLLB-Serve译文");
    assert.deepEqual(JSON.parse(httpNllbServe.calls[0].body), {
      source: ["Hello"],
      src_lang: "eng_Latn",
      tgt_lang: "jpn_Jpan",
    });

    const httpPot = createMockHttp(() => "");
    const rPot = await runService("pot", { text: "Send to pot", settings: { potPort: 60829 } }, httpPot);
    assert.ok(rPot.text.includes("Pot"));
    assert.equal(httpPot.calls[0].url, "http://127.0.0.1:60829/");
    assert.equal(httpPot.calls[0].body, "Send to pot");

    const httpPotFallback = createMockHttp((rec) => {
      if (rec.url.endsWith("/")) return httpResp(404, "Not Found");
      return "OK";
    });
    const rPotFb = await runService("pot", { text: "Fallback pot", settings: { potPort: 60829 } }, httpPotFallback);
    assert.equal(rPotFb.text, "OK");
    assert.equal(httpPotFallback.calls[0].url, "http://127.0.0.1:60829/");
    assert.equal(httpPotFallback.calls[1].url, "http://127.0.0.1:60829/translate");
  });
});

describe("5D. LLM 引擎家族、thinkingLevel 多方言、Prompt 拆分与流式降级", () => {
  it("ChatGPT、AzureGPT（api-key 头）、Claude（4.7 省略 temperature）、Gemini（直出 JSON + 过滤 thought + 2.5 vs 3）", async () => {
    const httpGpt = createMockHttp(() => ({ choices: [{ message: { content: "GPT译文" } }] }));
    const rGpt = await runService(
      "chatgpt",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-openai",
        settings: {
          chatgptEndpoint: "https://api.openai.com/v1",
          chatgptModel: "gpt-4o-mini",
          chatgptCustomParams: '{"model":"hacked","top_p":0.9}',
          chatgptCustomHeaders: '{"Authorization":"hacked","X-Custom":"ok"}',
        },
      },
      httpGpt
    );
    assert.equal(rGpt.text, "GPT译文");
    assert.equal(httpGpt.calls[0].url, "https://api.openai.com/v1/chat/completions");
    assert.equal(httpGpt.calls[0].headers.Authorization, "Bearer sk-openai");
    assert.equal(httpGpt.calls[0].headers["X-Custom"], "ok");
    const gptBody = JSON.parse(httpGpt.calls[0].body);
    assert.equal(gptBody.model, "gpt-4o-mini");
    assert.equal(gptBody.top_p, 0.9);

    const httpAz = createMockHttp(() => ({ choices: [{ message: { content: "Azure译文" } }] }));
    const rAz = await runService(
      "azuregpt",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "az_secret",
        settings: {
          azuregptEndpoint: "https://myres.openai.azure.com",
          azuregptModel: "gpt4-deploy",
          azuregptApiVersion: "2024-06-01",
        },
      },
      httpAz
    );
    assert.equal(rAz.text, "Azure译文");
    assert.equal(
      httpAz.calls[0].url,
      "https://myres.openai.azure.com/openai/deployments/gpt4-deploy/chat/completions?api-version=2024-06-01"
    );
    assert.equal(httpAz.calls[0].headers["api-key"], "az_secret");

    const httpClaude = createMockHttp(() => ({
      type: "message",
      content: [
        { type: "thinking", thinking: "hidden thought" },
        { type: "text", text: "Claude译文" },
      ],
    }));
    const rCl37 = await runService(
      "claude",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-ant-1",
        settings: { claudeModel: "claude-3-7-sonnet-20250219", claudeTemperature: "0.3" },
      },
      httpClaude
    );
    assert.equal(rCl37.text, "Claude译文");
    assert.equal(httpClaude.calls[0].headers["x-api-key"], "sk-ant-1");
    assert.equal(JSON.parse(httpClaude.calls[0].body).temperature, 0.3);

    await runService(
      "claude",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-ant-1",
        settings: { claudeModel: "claude-opus-4-7", claudeTemperature: "0.3" },
      },
      httpClaude
    );
    assert.equal("temperature" in JSON.parse(httpClaude.calls[1].body), false, "Claude 4.7 必须省略 temperature");

    const httpGem = createMockHttp(() => ({
      candidates: [
        {
          content: {
            parts: [
              { text: "internal reasoning...", thought: true },
              { text: "Gemini最终译文" },
            ],
          },
        },
      ],
    }));
    const rGem25 = await runService(
      "gemini",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "AIza_key",
        settings: {
          geminiEndpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash",
          geminiThinkingLevel: "low",
        },
      },
      httpGem
    );
    assert.equal(rGem25.text, "Gemini最终译文");
    assert.ok(httpGem.calls[0].url.includes(":generateContent?key=AIza_key"));
    assert.deepEqual(JSON.parse(httpGem.calls[0].body).generationConfig.thinkingConfig, {
      thinkingBudget: 1024,
    });

    await runService(
      "gemini",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "AIza_key",
        settings: {
          geminiEndpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview",
          geminiThinkingLevel: "off",
        },
      },
      httpGem
    );
    assert.deepEqual(JSON.parse(httpGem.calls[1].body).generationConfig.thinkingConfig, {
      thinkingLevel: "minimal",
    });
  });

  it("CustomGPT 1-3 覆盖 4 协议：OpenAI Chat / Responses / Anthropic / Ollama", async () => {
    const httpChat = createMockHttp(() => ({ choices: [{ message: { content: "Chat译文" } }] }));
    const rChat = await runService(
      "customgpt1",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-ds",
        settings: { customgpt1Endpoint: "https://api.deepseek.com", customgpt1Model: "deepseek-chat" },
      },
      httpChat
    );
    assert.equal(rChat.text, "Chat译文");
    assert.equal(httpChat.calls[0].url, "https://api.deepseek.com/v1/chat/completions");

    const httpResp = createMockHttp(() => ({
      output: [
        { type: "reasoning", content: [{ type: "text", text: "ignored" }] },
        { type: "message", content: [{ type: "output_text", text: "Responses译文" }] },
      ],
    }));
    const rResp = await runService(
      "customgpt1",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-resp",
        settings: {
          customgpt1Endpoint: "https://api.openai.com/v1/responses",
          customgpt1Model: "gpt-5",
          customgpt1ThinkingLevel: "off",
        },
      },
      httpResp
    );
    assert.equal(rResp.text, "Responses译文");
    const respBody = JSON.parse(httpResp.calls[0].body);
    assert.ok(Array.isArray(respBody.input));
    assert.deepEqual(respBody.reasoning, { effort: "minimal" });

    const httpAnth = createMockHttp(() => ({ type: "message", content: [{ type: "text", text: "Anthropic译文" }] }));
    const rAnth = await runService(
      "customgpt2",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        secret: "sk-ant-custom",
        settings: {
          customgpt2ApiFormat: "anthropic",
          customgpt2Endpoint: "https://proxy.anthropic.example.com",
          customgpt2Model: "claude-3-5-sonnet",
        },
      },
      httpAnth
    );
    assert.equal(rAnth.text, "Anthropic译文");
    assert.equal(httpAnth.calls[0].url, "https://proxy.anthropic.example.com/v1/messages");
    assert.equal(httpAnth.calls[0].headers["x-api-key"], "sk-ant-custom");

    const httpOllama = createMockHttp(() => ({ message: { role: "assistant", content: "Ollama译文" } }));
    const rOllama = await runService(
      "customgpt3",
      {
        text: "Hello",
        from: "en",
        to: "zh-Hans",
        settings: {
          customgpt3Endpoint: "http://localhost:11434/api/chat",
          customgpt3Model: "qwen2.5:7b",
          customgpt3Temperature: "0.2",
        },
      },
      httpOllama
    );
    assert.equal(rOllama.text, "Ollama译文");
    assert.equal(httpOllama.calls[0].headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(httpOllama.calls[0].body).options, { temperature: 0.2 });
  });

  it("buildThinkingParams 多方言 & splitLlmPrompt（replaceAll + docContext）", () => {
    assert.deepEqual(SVC.buildThinkingParams({ endpoint: "https://api.openai.com/v1/chat/completions", thinkingLevel: "default" }), {});
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-5", thinkingLevel: "off" }),
      { reasoning_effort: "minimal" }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://api.openai.com/v1/chat/completions", model: "o3-mini", thinkingLevel: "off" }),
      { reasoning_effort: "none" }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://openrouter.ai/api/v1/chat/completions", thinkingLevel: "off" }),
      { reasoning: { enabled: false } }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://openrouter.ai/api/v1/chat/completions", thinkingLevel: "high" }),
      { reasoning: { effort: "high" } }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://api.deepseek.com/v1/chat/completions", thinkingLevel: "high" }),
      { thinking: { type: "enabled" }, reasoning_effort: "max" }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", thinkingLevel: "medium" }),
      { enable_thinking: true, thinking_budget: 8192 }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://open.bigmodel.cn/api/paas/v4/chat/completions", thinkingLevel: "off" }),
      { thinking: { type: "disabled" } }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://api.anthropic.com/v1/messages", thinkingLevel: "medium" }),
      { thinking: { type: "enabled", budget_tokens: 8192 } }
    );
    assert.deepEqual(
      SVC.buildThinkingParams({ endpoint: "https://unknown-gateway.local/v1/chat/completions", thinkingLevel: "high" }),
      {}
    );

    const tpl = "From ${langFrom} to ${langTo} (again: ${langFrom}->${langTo}): ${sourceText} Done.";
    const split = SVC.splitLlmPrompt(tpl, {
      langFrom: "en",
      langTo: "zh-Hans",
      sourceText: "Attention is all you need.",
      attachDocContext: true,
      docContext: { title: "Transformer Notes", excerpt: "Self-attention architecture" },
    });
    assert.ok(split.system.includes("From English to Simplified Chinese (again: English->Simplified Chinese):"));
    assert.ok(split.system.includes("Note Title: Transformer Notes"));
    assert.ok(split.system.includes("Self-attention architecture"));
    assert.equal(split.user, "Attention is all you need.");
  });

  it("LLM SSE / NDJSON 流式输出（OpenAI / Claude / Gemini / Ollama）与 STREAM_FALLBACK 透明降级", async () => {
    const partials = [];
    const sseChunks = [
      'data: {"choices":[{"delta":{"content":"流式"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"译文"}}]}\n\n',
      "data: [DONE]\n\n",
    ];
    const httpStreamOk = createMockHttp(
      () => {
        throw new Error("should not hit non-stream fallback");
      },
      async (_rec, onChunk) => {
        for (const c of sseChunks) onChunk(c);
        return sseChunks.join("");
      }
    );
    const rStream = await runService(
      "chatgpt",
      {
        text: "Stream me",
        from: "en",
        to: "zh-Hans",
        secret: "sk-1",
        settings: { llmStream: true },
        onStream: (p) => partials.push(p),
      },
      httpStreamOk
    );
    assert.equal(rStream.text, "流式译文");
    assert.deepEqual(partials, ["流式", "流式译文"]);
    assert.equal(httpStreamOk.streamCalls.length, 1);
    assert.equal(httpStreamOk.calls.length, 0);

    const claudeSse = [
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"克劳"}}\n',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"德"}}\n',
    ];
    const rClStream = await runService(
      "claude",
      { text: "Hi", from: "en", to: "zh-Hans", secret: "sk-ant", settings: { llmStream: true }, onStream: () => {} },
      createMockHttp(() => ({}), async (_r, cb) => {
        for (const c of claudeSse) cb(c);
        return claudeSse.join("");
      })
    );
    assert.equal(rClStream.text, "克劳德");

    const gemSse = [
      'data: {"candidates":[{"content":{"parts":[{"text":"think","thought":true},{"text":"双子"}]}}]}\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"座"}]}}]}\n',
    ];
    const rGemStream = await runService(
      "gemini",
      { text: "Hi", from: "en", to: "zh-Hans", secret: "AIza_1", settings: { llmStream: true }, onStream: () => {} },
      createMockHttp(() => ({}), async (rec, cb) => {
        assert.ok(rec.url.includes(":streamGenerateContent?alt=sse"));
        for (const c of gemSse) cb(c);
        return gemSse.join("");
      })
    );
    assert.equal(rGemStream.text, "双子座");

    const ollamaNdjson = [
      '{"message":{"content":"本地"}}\n',
      '{"message":{"content":"模型"},"done":true}\n',
    ];
    const rOlStream = await runService(
      "customgpt3",
      {
        text: "Hi",
        from: "en",
        to: "zh-Hans",
        settings: { customgpt3Endpoint: "http://localhost:11434/api/chat", customgpt3Model: "qwen2.5", llmStream: true },
        onStream: () => {},
      },
      createMockHttp(() => ({}), async (_r, cb) => {
        for (const c of ollamaNdjson) cb(c);
        return ollamaNdjson.join("");
      })
    );
    assert.equal(rOlStream.text, "本地模型");

    const httpFallback = createMockHttp(
      () => ({ choices: [{ message: { content: "降级非流式译文" } }] }),
      async () => {
        throw new H.HttpError("CORS blocked", { status: 0, code: "STREAM_FALLBACK" });
      }
    );
    const rFallback = await runService(
      "chatgpt",
      {
        text: "Fallback me",
        from: "en",
        to: "zh-Hans",
        secret: "sk-1",
        settings: { llmStream: true },
        onStream: () => {},
      },
      httpFallback
    );
    assert.equal(rFallback.text, "降级非流式译文");
    assert.equal(httpFallback.streamCalls.length, 1);
    assert.equal(httpFallback.calls.length, 1);
    assert.equal(JSON.parse(httpFallback.calls[0].body).stream, false);
  });
});

describe("5E. 全部 9 个词典服务协议实测", () => {
  it("1. youdaodict：完整解析音标/音频/词性/wfs/syno/phrs/双语例句与中文回退", async () => {
    const http = createMockHttp(() => ({
      ec: {
        word: [
          {
            "return-phrase": "hello",
            ukphone: "həˈləʊ",
            usphone: "həˈloʊ",
            trs: [
              { pos: "int.", tran: "你好；喂" },
              { pos: "n.", tran: "招呼声" },
            ],
            wfs: [{ wf: { name: "复数", value: "hellos" } }],
          },
        ],
      },
      syno: { synos: [{ syno: { ws: [{ w: "hi" }, { w: "greetings" }] } }] },
      phrs: { phrs: [{ phr: { headword: "say hello", translation: "打招呼" } }] },
      blng_sents_part: {
        "sentence-pair": [{ sentence: "<b>Hello</b>, world.", "sentence-translation": "你好，世界。" }],
      },
    }));

    const r = await runService("youdaodict", { text: "**hello**", to: "zh-Hans" }, http);
    assert.equal(r.dict.word, "hello");
    assert.equal(r.dict.phonetics.length, 2);
    assert.equal(r.dict.phonetics[0].audio, "https://dict.youdao.com/dictvoice?audio=hello&type=1");
    assert.equal(r.dict.phonetics[1].audio, "https://dict.youdao.com/dictvoice?audio=hello&type=2");
    assert.deepEqual(r.dict.forms, [{ label: "复数", value: "hellos" }]);
    assert.deepEqual(r.dict.synonyms, ["hi", "greetings"]);
    assert.deepEqual(r.dict.phrases, [{ phrase: "say hello", meaning: "打招呼" }]);
    assert.deepEqual(r.dict.examples, [{ src: "Hello, world.", dst: "你好，世界。" }]);

    const httpZh = createMockHttp(() => ({
      ce: { word: [{ phone: "nǐ hǎo", trs: [{ tran: "hello" }] }] },
      web_trans: { "web-translation": [{ trans: [{ value: "hi" }] }] },
    }));
    const rZh = await runService("youdaodict", { text: "你好", to: "en" }, httpZh);
    assert.equal(rZh.dict.phonetics[0].label, "拼音");
    assert.equal(rZh.dict.meanings[0].defs[0], "hello");
  });

  it("2. bingdict：解析 HTML 音标/MP3/释义/词形/例句与 meta 兜底", async () => {
    const html = `
      <div class="hd_prUS">美 [həˈloʊ]</div>
      <div class="hd_pr">英 [həˈləʊ]</div>
      <a data-mp3link="/mp3/us.mp3"></a>
      <a data-mp3link="/mp3/uk.mp3"></a>
      <div class="qdef"><ul><li><span class="pos">int.</span><span class="def">你好</span></li></ul></div>
      <div class="hd_if"><span>复数：</span><a>hellos</a></div>
      <div class="sen_en">Hello there.</div><div class="sen_cn">你好呀。</div>
    `;
    const r = await runService("bingdict", { text: "hello", to: "zh-Hans" }, createMockHttp(() => html));
    assert.equal(r.dict.phonetics[0].audio, "https://cn.bing.com/mp3/us.mp3");
    assert.deepEqual(r.dict.meanings, [{ pos: "int.", defs: ["你好"] }]);
    assert.deepEqual(r.dict.forms, [{ label: "复数", value: "hellos" }]);
    assert.deepEqual(r.dict.examples, [{ src: "Hello there.", dst: "你好呀。" }]);

    const metaOnly = '<meta name="description" content="必应词典为您提供test的释义，n. 测试；v. 检验；网络释义：试验">';
    const rMeta = await runService("bingdict", { text: "test", to: "zh-Hans" }, createMockHttp(() => metaOnly));
    assert.deepEqual(rMeta.dict.meanings, [
      { pos: "n.", defs: ["测试"] },
      { pos: "v.", defs: ["检验"] },
    ]);
  });

  it("3. freedictionaryapi：JSON 解析、UK/US 标签与非拉丁词拒绝", async () => {
    const http = createMockHttp(() => [
      {
        word: "hello",
        phonetics: [{ text: "/həˈloʊ/", audio: "https://cdn.test/hello-us.mp3" }],
        meanings: [
          {
            partOfSpeech: "noun",
            synonyms: ["greeting"],
            definitions: [{ definition: "A greeting.", example: "Say hello!" }],
          },
        ],
      },
    ]);
    const r = await runService("freedictionaryapi", { text: "hello", to: "en" }, http);
    assert.equal(r.dict.phonetics[0].label, "US");
    assert.equal(r.dict.phonetics[0].audio, "https://cdn.test/hello-us.mp3");
    assert.deepEqual(r.dict.synonyms, ["greeting"]);
    assert.deepEqual(r.dict.examples, [{ src: "Say hello!", dst: "" }]);
    await assert.rejects(() => runService("freedictionaryapi", { text: "你好", to: "en" }, http), /English/);
  });

  it("4. cambridgedict：双语 slug 路由与 HTML 解析", async () => {
    const html = `
      <span class="uk dpron-i"><source src="/media/uk_pron/h/hel/hello.mp3"><span class="ipa">heˈləʊ</span></span></span>
      <span class="pos dpos">exclamation</span>
      <div class="def-block"><div class="def ddef_d">used when meeting someone</div><span class="trans dtrans">你好</span><span class="eg deg">Hello, Paul!</span><span class="trans dtrans hdb">你好，保罗！</span></div></div></div>
    `;
    const http = createMockHttp(() => html);
    const r = await runService("cambridgedict", { text: "hello", to: "zh-Hans" }, http);
    assert.equal(http.calls[0].url, "https://dictionary.cambridge.org/dictionary/english-chinese-simplified/hello");
    assert.equal(r.dict.phonetics[0].audio, "https://dictionary.cambridge.org/media/uk_pron/h/hel/hello.mp3");
    assert.equal(r.dict.meanings[0].pos, "exclamation");
    assert.ok(r.dict.meanings[0].defs[0].includes("你好"));
    assert.deepEqual(r.dict.examples, [{ src: "Hello, Paul!", dst: "你好，保罗！" }]);
  });

  it("5. collinsdict、6. haicidict、7. webliodict、8. gramotadict", async () => {
    const collinsHtml = `
      <span class="pron">/həˈloʊ/</span>
      <a data-src-mp3="/sounds/en_us_hello.mp3"></a>
      <div class="hom">
        <span class="pos">convention</span>
        <span class="cit type-translation">你好</span>
        <div class="type-example"><span class="quote">Hello, everyone.</span><span class="type-translation">大家好。</span></div>
      </div>
    `;
    const rCol = await runService("collinsdict", { text: "hello", to: "zh-Hans" }, createMockHttp(() => collinsHtml));
    assert.equal(rCol.dict.phonetics[0].label, "US");
    assert.deepEqual(rCol.dict.meanings, [{ pos: "convention", defs: ["你好"] }]);
    assert.deepEqual(rCol.dict.examples, [{ src: "Hello, everyone.", dst: "大家好。" }]);
    await assert.rejects(
      () => runService("collinsdict", { text: "zzz", to: "zh-Hans" }, createMockHttp(() => "Sorry, no results for zzz")),
      /no entry/
    );

    const haiciHtml = `
      <div class="phonetic"><span>英 <bdo>[hə'ləʊ]</bdo><i naudio="h/hello_uk.mp3"></i></span></div>
      <ul class="dict-basic-ul"><li><span>int.</span><strong>喂；你好</strong></li></ul>
      <div class="shape"><label>复数：</label><a>hellos</a></div>
      <div class="layout sort"><ol><li>Hello world.<br/>你好世界。</li></ol></div>
    `;
    const rHc = await runService("haicidict", { text: "hello", to: "zh-Hans" }, createMockHttp(() => haiciHtml));
    assert.equal(rHc.dict.phonetics[0].audio, "https://audio.dict.cn/h/hello_uk.mp3");
    assert.deepEqual(rHc.dict.meanings, [{ pos: "int.", defs: ["喂；你好"] }]);
    assert.deepEqual(rHc.dict.forms, [{ label: "复数", value: "hellos" }]);
    assert.deepEqual(rHc.dict.examples, [{ src: "Hello world.", dst: "你好世界。" }]);

    const weblioHtml = `
      <span class="phoneticEjjeDesc">həlóʊ</span>
      <td class="content-explanation">こんにちは、もしもし</td>
      <p class="qotCE">Hello, Ken.</p><p class="qotCJ">こんにちは、ケン。</p>
    `;
    const rWb = await runService("webliodict", { text: "hello", to: "ja" }, createMockHttp(() => weblioHtml));
    assert.deepEqual(rWb.dict.meanings, [{ pos: "", defs: ["こんにちは", "もしもし"] }]);
    assert.deepEqual(rWb.dict.examples, [{ src: "Hello, Ken.", dst: "こんにちは、ケン。" }]);

    const gramotaHtml = `
      <div class="hl-line">приве́т</div>
      <div class="description">Обращение при встрече, приветствие.</div>
    `;
    const rGr = await runService("gramotadict", { text: "привет", to: "ru" }, createMockHttp(() => gramotaHtml));
    assert.equal(rGr.dict.phonetics[0].text, "приве́т");
    assert.equal(rGr.dict.meanings[0].pos, "ru");
    await assert.rejects(() => runService("gramotadict", { text: "hello", to: "ru" }, createMockHttp(() => "")), /Russian/);
  });

  it("9. llmdict：复用已配置 LLM 解析结构化 JSON（含 think/代码围栏）与纯文本降级", async () => {
    const httpJson = createMockHttp(() => ({
      choices: [
        {
          message: {
            content:
              '<think>plan</think>\n```json\n{"word":"serendipity","phonetics":[{"label":"IPA","text":"/ˌser.ənˈdɪp.ə.ti/","audio":""}],"meanings":[{"pos":"n.","defs":["意外发现珍奇事物的运气"]}],"forms":[],"synonyms":["chance"],"phrases":[],"examples":[{"src":"Pure serendipity.","dst":"纯粹的机缘巧合。"}]}\n```',
          },
        },
      ],
    }));
    const rJson = await runService(
      "llmdict",
      {
        text: "serendipity",
        to: "zh-Hans",
        settings: { secret_chatgpt: "sk-test", llmdictService: "chatgpt" },
      },
      httpJson
    );
    assert.equal(rJson.dict.word, "serendipity");
    assert.deepEqual(rJson.dict.synonyms, ["chance"]);
    assert.deepEqual(rJson.dict.meanings, [{ pos: "n.", defs: ["意外发现珍奇事物的运气"] }]);

    const httpPlain = createMockHttp(() => ({
      choices: [{ message: { content: "n. 机缘巧合" } }],
    }));
    const rPlain = await runService(
      "llmdict",
      {
        text: "serendipity",
        to: "zh-Hans",
        settings: { secret_chatgpt: "sk-test", llmdictService: "chatgpt" },
      },
      httpPlain
    );
    assert.equal(rPlain.dict.summaryText, "n. 机缘巧合");

    await assert.rejects(
      () => runService("llmdict", { text: "hello", to: "zh-Hans", settings: {} }, httpPlain),
      /LLM/
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 6. 设置 Schema、密钥管理、HTTP 白名单与运行时调度
// ═══════════════════════════════════════════════════════════════════════════

describe("6. 设置 Schema 与运行时调度", () => {
  it("设置 Schema 合法性：极简 4 按钮宿主入口 + 29 个隐身钥匙串 secret:true 字段 + JSON 导入导出", async () => {
    assert.equal(S.SECRET_SERVICE_IDS.length, 29);
    assert.equal(S.SECRET_KEYS.length, 29);

    const ctx = createMockCtx();
    let openedSettingsCenter = 0;
    const schema = S.buildSettingsSchema(ctx, { isZh: () => true }, {
      openSettingsCenter: async () => {
        openedSettingsCenter++;
      },
    });
    const byKey = new Map(schema.map((f) => [f.key, f]));

    // 全部 29 个密钥必须注册为 password + secret:true 以保障 Morz OS 钥匙串路由
    for (const sk of S.SECRET_KEYS) {
      const f = byKey.get(sk);
      assert.ok(f, `缺少密钥设置项: ${sk}`);
      assert.equal(f.type, "password", `${sk} 必须为 password`);
      assert.equal(f.secret, true, `${sk} 必须标记 secret:true`);
      assert.ok(f.showIf && byKey.has(f.showIf.key), `${sk} 必须带有效 showIf 且不悬空`);
    }

    // 验证 Morz 宿主 HO() showIf 语义：原生插件设置页仅展示 4 个统一入口按钮，零重复单列表单，全部 29 个密钥槽位隐身
    assert.equal(schema[0].key, "openSettingsCenter");
    const evalVisible = (values) => {
      const VO = (field) => {
        const v = values[field.key] ?? field.value;
        if (v !== undefined) return v;
        if (field.type === "select" || field.type === "radio") return field.options?.[0]?.[0];
        return undefined;
      };
      return schema
        .filter((f) => {
          if (!f.showIf) return true;
          const ctrl = byKey.get(f.showIf.key) ?? f;
          const cur = String(VO(ctrl) ?? "");
          const eqs = Array.isArray(f.showIf.equals) ? f.showIf.equals : [f.showIf.equals];
          return eqs.includes(cur);
        })
        .map((f) => f.key);
    };

    const visibleKeys = evalVisible({});
    assert.deepEqual(visibleKeys, ["openSettingsCenter", "openKeyManager", "openHelp", "supportAuthor"]);
    await byKey.get("openSettingsCenter").action();
    assert.equal(openedSettingsCenter, 1);

    const exported = S.exportSecretsJson({
      secret_youdaozhiyun: "ak#sk",
      secret_chatgpt: "sk-123",
      secret_baidu: "",
    });
    assert.deepEqual(JSON.parse(exported), { youdaozhiyun: "ak#sk", chatgpt: "sk-123" });

    const imported = S.parseSecretsJson(
      '{"youdaozhiyun":"ak2#sk2","secret_deeplfree":"k:fx","baidu":null,"__proto__":"evil"}'
    );
    assert.deepEqual(imported, {
      secret_youdaozhiyun: "ak2#sk2",
      secret_deeplfree: "k:fx",
      secret_baidu: "",
    });
    assert.equal(Object.prototype.hasOwnProperty.call(imported, "__proto__"), false);
    assert.throws(() => S.parseSecretsJson("[]"), /plain object/);
    assert.throws(() => S.parseSecretsJson('{"bad key!":"x"}'), /Invalid service ID/);
  });

  it("normalizeSettings & hydrateDefaultSettings：边界夹紧、v1.0 迁移且不写入空密钥", async () => {
    const ctx = createMockCtx({
      settings: {
        fontSize: 99,
        cacheSize: -10,
        deeplKey: "legacy_free:fx",
        openaiKey: "sk-legacy",
        noteReplaceRaw: true,
      },
    });
    const hydrated = await S.hydrateDefaultSettings(ctx);
    assert.equal(hydrated.fontSize, 28);
    assert.equal(hydrated.cacheSize, 0);
    assert.equal(hydrated.secret_deeplfree, "legacy_free:fx");
    assert.equal(hydrated.secret_chatgpt, "sk-legacy");
    assert.equal(hydrated.noteInsertMode, "replace");

    assert.equal(ctx.setCalls.length, 1);
    const written = ctx.setCalls[0];
    assert.equal(written.secret_deeplfree, "legacy_free:fx");
    assert.equal(written.secret_chatgpt, "sk-legacy");
    assert.equal("secret_baidu" in written, false, "不应主动写入空字符串密钥");
  });

  it("HTTP 客户端：matchNetworkPattern 通配匹配与 isPermissionDeniedError 判定", () => {
    assert.equal(H.matchNetworkPattern("https://openapi.youdao.com/*", "https://openapi.youdao.com/api"), true);
    assert.equal(H.matchNetworkPattern("https://*.openai.azure.com/*", "https://foo.openai.azure.com/v1"), true);
    assert.equal(H.matchNetworkPattern("https://openapi.youdao.com/*", "https://evil.com/openapi.youdao.com/"), false);

    assert.equal(H.isPermissionDeniedError({ code: "NET_DENIED", message: "blocked" }), true);
    assert.equal(H.isPermissionDeniedError(new Error("用户拒绝了访问 edge.microsoft.com 的请求")), true);
    assert.equal(H.isPermissionDeniedError({ name: "AbortError", message: "aborted" }), false);
    assert.equal(H.isPermissionDeniedError({ status: 403, message: "Forbidden" }), false);
  });

  it("运行时：禁用语言 auto:true 拦截（含服务端检测命中）vs auto:false 手动放行", async () => {
    const ctx = createMockCtx();
    const http = createMockHttp(() => [{ detectedLanguage: { language: "zh-Hans" }, translations: [{ text: "Hello" }] }]);
    const rt = R.createRuntime({ ctx, http, services: SVC });
    try {
      await rt.readSettings();
      const rAuto = await rt.translate("这是一段中文文本", { auto: true });
      assert.equal(rAuto.skipped, true);
      assert.equal(rAuto.skipReason, "disabled_language");
      assert.equal(http.calls.length, 0);

      const rServerDetect = await rt.translate("xyz", { auto: true, allowDict: false });
      assert.equal(rServerDetect.skipped, true);
      assert.equal(rServerDetect.skipReason, "disabled_language");
      assert.equal(http.calls.length, 1);

      const rManual = await rt.translate("这是一段中文文本", { auto: false, to: "en" });
      assert.equal(rManual.skipped, false);
      assert.equal(rManual.text, "Hello");
      assert.equal(http.calls.length, 2);
    } finally {
      rt.dispose();
    }
  });

  it("运行时：词典命中与失败自动回退句子翻译、未配密钥短路、权限拒绝零回退", async () => {
    const httpDictHit = createMockHttp((rec) => {
      if (rec.url.includes("dict.youdao.com")) {
        return { ec: { word: [{ usphone: "həˈloʊ", trs: [{ pos: "int.", tran: "你好" }] }] } };
      }
      throw new Error("should not call sentence translator");
    });
    const rt1 = R.createRuntime({ ctx: createMockCtx(), http: httpDictHit, services: SVC });
    try {
      await rt1.readSettings();
      const rHit = await rt1.translate("hello");
      assert.equal(rHit.service, "youdaodict");
      assert.equal(rHit.isDict, true);
      assert.equal(rHit.dict.word, "hello");
    } finally {
      rt1.dispose();
    }

    const httpDictFallback = createMockHttp((rec) => {
      if (rec.url.includes("dict.youdao.com")) return httpResp(500, "err");
      return [{ translations: [{ text: "你好(句子回退)" }] }];
    });
    const rt2 = R.createRuntime({ ctx: createMockCtx(), http: httpDictFallback, services: SVC });
    try {
      await rt2.readSettings();
      const rFb = await rt2.translate("hello");
      assert.equal(rFb.service, "bing");
      assert.equal(rFb.text, "你好(句子回退)");
    } finally {
      rt2.dispose();
    }

    const httpShort = createMockHttp((rec) => {
      assert.ok(!rec.url.includes("openapi.youdao.com"), "未配密钥的服务不应发网络请求");
      return [{ translations: [{ text: "备用成功" }] }];
    });
    const rt3 = R.createRuntime({
      ctx: createMockCtx({ settings: { translateService: "youdaozhiyun", fallbackServices: ["bing"] } }),
      http: httpShort,
      services: SVC,
    });
    try {
      await rt3.readSettings();
      const rShort = await rt3.translate("Hello world.");
      assert.equal(rShort.service, "bing");
      assert.equal(rShort.fallbackUsed, true);
      assert.equal(httpShort.calls.length, 1);
    } finally {
      rt3.dispose();
    }

    const httpDenied = createMockHttp(() => {
      throw new H.HttpError("用户拒绝了访问 edge.microsoft.com 的请求", { code: "NET_DENIED" });
    });
    const rt4 = R.createRuntime({
      ctx: createMockCtx({ settings: { translateService: "bing", fallbackServices: ["huoshanweb", "googleapi"] } }),
      http: httpDenied,
      services: SVC,
    });
    try {
      await rt4.readSettings();
      await assert.rejects(() => rt4.translate("Hello world."), /用户拒绝/);
      assert.equal(httpDenied.calls.length, 1, "权限拒绝后禁止尝试任何备用服务");
    } finally {
      rt4.dispose();
    }
  });

  it("运行时：AbortController 取消、cancelActiveTask 中止与拼接模式 runSeq 防竞态", async () => {
    const httpAbort = createMockHttp(() => [{ translations: [{ text: "x" }] }]);
    const rtAbort = R.createRuntime({ ctx: createMockCtx(), http: httpAbort, services: SVC });
    try {
      await rtAbort.readSettings();
      const ac = new AbortController();
      ac.abort();
      await assert.rejects(
        () => rtAbort.translate("Hello world.", { signal: ac.signal }),
        (err) => err.name === "AbortError"
      );
      assert.equal(httpAbort.calls.length, 0);
    } finally {
      rtAbort.dispose();
    }

    let inflightSignal;
    const httpCancel = createMockHttp((rec) => {
      inflightSignal = rec.signal;
      return new Promise((_, reject) => {
        rec.signal.addEventListener("abort", () => {
          const e = new Error("aborted");
          e.name = "AbortError";
          reject(e);
        });
      });
    });
    const rtCancel = R.createRuntime({ ctx: createMockCtx(), http: httpCancel, services: SVC });
    try {
      await rtCancel.readSettings();
      const taskPromise = rtCancel.startTask("Slow task sentence.", { auto: false });
      await new Promise((r) => setTimeout(r, 10));
      rtCancel.cancelActiveTask();
      const cancelledTask = await taskPromise;
      assert.equal(inflightSignal.aborted, true);
      assert.equal(cancelledTask.status, "cancelled");
    } finally {
      rtCancel.dispose();
    }

    let releaseFirst;
    let firstSignal;
    const httpRace = createMockHttp((rec, idx) => {
      if (idx === 0) {
        firstSignal = rec.signal;
        return new Promise((resolve) => {
          releaseFirst = () => resolve([{ translations: [{ text: "STALE_OLD_RESULT" }] }]);
        });
      }
      return [{ translations: [{ text: "第一段 第二段" }] }];
    });
    const rtRace = R.createRuntime({ ctx: createMockCtx(), http: httpRace, services: SVC });
    try {
      await rtRace.readSettings();
      const p1 = rtRace.startTask("First sentence.", { auto: false });
      await new Promise((r) => setTimeout(r, 10));
      const p2 = rtRace.startTask("Second sentence.", { auto: false, concat: true });
      assert.equal(firstSignal.aborted, true, "拼接新任务应中止旧请求信号");

      const t2 = await p2;
      releaseFirst();
      await p1;

      assert.equal(rtRace.currentTask.raw, "First sentence. Second sentence.");
      assert.equal(t2.status, "done");
      assert.equal(rtRace.currentTask.result, "第一段 第二段", "旧响应绝不可覆写新结果");
    } finally {
      rtRace.dispose();
    }
  });

  it("运行时：逐句批量（保留 sep）与逐句部分失败保错", async () => {
    const httpBatch = createMockHttp((rec) => {
      const arr = JSON.parse(rec.body);
      assert.deepEqual(arr, ["First.", "Second."]);
      return [{ translations: [{ text: "第一句。" }] }, { translations: [{ text: "第二句。" }] }];
    });
    const rt1 = R.createRuntime({ ctx: createMockCtx(), http: httpBatch, services: SVC });
    try {
      await rt1.readSettings();
      const task = await rt1.startTask("First.\n\nSecond.", { bySentence: true, auto: false });
      assert.equal(task.status, "done");
      assert.equal(httpBatch.calls.length, 1, "supportsBatch 服务应合并为单次批量请求");
      assert.equal(task.pairs[0].sep, "\n\n");
      assert.equal(task.result, "第一句。\n\n第二句。");
    } finally {
      rt1.dispose();
    }

    const httpPartial = createMockHttp((rec) => {
      const params = new URLSearchParams(rec.body);
      const q = params.get("q");
      if (q === "Fail two.") return httpResp(500, "server error");
      return { errorCode: "0", translation: [`译:${q}`] };
    });
    const rt2 = R.createRuntime({
      ctx: createMockCtx({ settings: { translateService: "youdao", fallbackServices: [] } }),
      http: httpPartial,
      services: SVC,
    });
    try {
      await rt2.readSettings();
      const task = await rt2.startTask("Pass one. Fail two. Pass three.", { bySentence: true, auto: false });
      assert.equal(task.status, "done");
      assert.equal(task.pairs.length, 3);
      assert.equal(task.pairs[0].status, "done");
      assert.equal(task.pairs[1].status, "error");
      assert.match(task.pairs[1].error, /500/);
      assert.equal(task.pairs[2].status, "done");
      assert.equal(task.partialErrors.length, 1);
      assert.match(task.error, /1 句翻译失败/);
    } finally {
      rt2.dispose();
    }
  });

  it("运行时：整篇 translateDocument 跳过 frontmatter/代码块、保护公式、单块失败保留原文", async () => {
    const doc = [
      "---",
      "title: Notes",
      "---",
      "",
      "# Introduction",
      "",
      "Compute $E = mc^2$ now.",
      "",
      "FAIL_THIS_BLOCK",
      "",
      "```js",
      "const untouched = true;",
      "```",
    ].join("\n");

    const http = createMockHttp((rec) => {
      const [txt] = JSON.parse(rec.body);
      assert.ok(!txt.includes("title: Notes"), "不应翻译 frontmatter");
      assert.ok(!txt.includes("untouched"), "不应翻译代码块");
      assert.ok(!txt.includes("E = mc^2"), "公式应先替换为占位符再发送");
      if (txt === "FAIL_THIS_BLOCK") return httpResp(500, "boom");
      return [{ translations: [{ text: `译(${txt})` }] }];
    });
    const rt = R.createRuntime({
      ctx: createMockCtx({ settings: { fallbackServices: [] } }),
      http,
      services: SVC,
    });
    try {
      await rt.readSettings();
      const progressEvents = [];
      const bi = await rt.translateDocument({
        content: doc,
        mode: "bilingual",
        onProgress: (p) => progressEvents.push(p),
      });
      assert.equal(bi.translatedBlocks, 2);
      assert.equal(bi.failedBlocks, 1);
      assert.ok(bi.output.startsWith("---\ntitle: Notes\n---\n"));
      assert.ok(bi.output.includes("```js\nconst untouched = true;\n```"));
      assert.ok(bi.output.includes("# Introduction\n\n> 译(Introduction)"));
      assert.ok(bi.output.includes("Compute $E = mc^2$ now.\n\n> 译(Compute $E = mc^2$ now.)"));
      assert.ok(bi.output.includes("FAIL_THIS_BLOCK"), "单块失败应保留原文不丢失");
      assert.equal(progressEvents[progressEvents.length - 1].percent, 100);

      const pure = await rt.translateDocument({ content: doc, mode: "pure" });
      assert.ok(pure.output.includes("# 译(Introduction)"));
      assert.ok(pure.output.includes("译(Compute $E = mc^2$ now.)"));
    } finally {
      rt.dispose();
    }
  });

  it("运行时：缓存命中/noCache/清空 与 翻译历史增删查持久化", async () => {
    const ctx = createMockCtx({
      storage: {
        translation_history: [
          { id: "h_seed", raw: "Seed text", result: "种子译文", service: "bing", from: "en", to: "zh-Hans", timestamp: 1 },
        ],
      },
    });
    const http = createMockHttp(() => [{ translations: [{ text: "缓存测试译文" }] }]);
    const rt = R.createRuntime({ ctx, http, services: SVC });
    try {
      await rt.readSettings();
      assert.equal(rt.history.length, 1);
      assert.equal(rt.history[0].id, "h_seed");

      const t1 = await rt.startTask("Cache test sentence.", { auto: false });
      assert.equal(t1.fromCache, false);
      assert.equal(http.calls.length, 1);
      assert.equal(rt.history.length, 2);
      assert.equal(rt.history[0].raw, "Cache test sentence.");

      const r2 = await rt.translate("Cache test sentence.");
      assert.equal(r2.fromCache, true);
      assert.equal(http.calls.length, 1);

      const r3 = await rt.translate("Cache test sentence.", { noCache: true });
      assert.equal(r3.fromCache, false);
      assert.equal(http.calls.length, 2);

      assert.equal(rt.searchHistory("种子").length, 1);
      assert.equal(rt.searchHistory("cache test").length, 1);
      await rt.removeHistoryItem("h_seed");
      assert.equal(rt.history.length, 1);
      assert.equal(rt.searchHistory("种子").length, 0);

      await rt.clearCache();
      const r4 = await rt.translate("Cache test sentence.");
      assert.equal(r4.fromCache, false);
      assert.equal(http.calls.length, 3);

      await rt.clearHistory();
      assert.equal(rt.history.length, 0);
      assert.deepEqual(ctx.storageStore.get("translation_history"), []);
    } finally {
      rt.dispose();
    }
  });

  it("审查回归：googleEndpoint / secret_llmdict / llmdict 缓存失效 / standaloneActive 零幽灵并发 / Pot 空响应不误报", async () => {
    // 1. googleEndpoint & googleapiEndpoint 生效
    const httpGoogle = createMockHttp(() => [[["反代结果", "Hello"]], null, "en"]);
    const g1 = await runService(
      "google",
      { text: "Hello", from: "en", to: "zh-Hans", settings: { googleEndpoint: "https://mirror.example.com" } },
      httpGoogle
    );
    assert.equal(g1.text, "反代结果");
    assert.ok(httpGoogle.calls[0].url.startsWith("https://mirror.example.com/translate_a/single"));

    const httpGoogleApi = createMockHttp(() => [[["反代API结果", "Hello"]], null, "en"]);
    const g2 = await runService(
      "googleapi",
      { text: "Hello", from: "en", to: "zh-Hans", settings: { googleapiEndpoint: "https://api-mirror.example.com" } },
      httpGoogleApi
    );
    assert.equal(g2.text, "反代API结果");
    assert.ok(httpGoogleApi.calls[0].url.startsWith("https://api-mirror.example.com/translate_a/single"));

    // 2. secret_llmdict 独立密钥被识别与透传，且切换底层 LLM 模型/服务后缓存立即失效
    assert.equal(SVC.isServiceConfigured("llmdict", { secret_llmdict: "sk-dedicated-dict" }), true);
    const ctx = createMockCtx({
      settings: {
        translateService: "bing",
        dictService: "llmdict",
        llmdictService: "chatgpt",
        chatgptModel: "gpt-4o-mini",
        secret_llmdict: "sk-dedicated-dict",
        extraServices: ["bing", "huoshanweb"],
      },
    });
    const http = createMockHttp((rec) => {
      if (rec.url.includes("openai.com")) {
        const body = JSON.parse(rec.body);
        assert.equal(rec.headers.Authorization, "Bearer sk-dedicated-dict");
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  word: "ephemeral",
                  phonetics: [{ label: "IPA", text: "/ɪˈfem.ər.əl/" }],
                  meanings: [{ pos: "adj.", defs: [`短暂的(${body.model})`] }],
                }),
              },
            },
          ],
        };
      }
      if (rec.url.includes("edge.microsoft.com")) {
        return [{ translations: [{ text: "常规句译" }] }];
      }
      if (rec.url.includes("127.0.0.1:60828")) {
        return "";
      }
      throw new Error(`Unexpected URL: ${rec.url}`);
    });
    const rt = R.createRuntime({ ctx, http, services: SVC });
    try {
      await rt.readSettings();

      // standaloneActive=true 下常规划词不触发幽灵 extraServices 并发
      rt.standaloneActive = true;
      const normalTask = await rt.startTask("Normal sentence from editor.", { auto: false });
      assert.equal(normalTask.status, "done");
      assert.equal(http.calls.filter((c) => c.url.includes("volcengine.com")).length, 0);
      assert.equal(normalTask.extraTasks?.length || 0, 0);

      // llmdict 独立密钥命中与模型变更缓存失效
      const d1 = await rt.translate("ephemeral", { from: "en", to: "zh-Hans" });
      assert.ok(d1.dict);
      assert.ok(d1.text.includes("gpt-4o-mini"));
      await rt.saveSettings({ chatgptModel: "gpt-4.1-mini" });
      const d2 = await rt.translate("ephemeral", { from: "en", to: "zh-Hans" });
      assert.equal(d2.fromCache, false);
      assert.ok(d2.text.includes("gpt-4.1-mini"));

      // Pot 200 空体不触发失败回退
      const pRes = await rt.translate("Send to Pot", { service: "pot", allowFallback: true });
      assert.ok(pRes.text.includes("Pot"));
      assert.equal(pRes.fallbackUsed, false);
    } finally {
      rt.dispose();
    }
  });

  it("v2.2.0 新增：PDF 断行自动合并 / 第二目标语言自动互译 / 词典与音频默认 Edge UA", async () => {
    // 1. mergePdfLineBreaks：合并句中硬换行与英文断词连字符，保留段落空行、列表、标题、代码块与公式块
    const pdfInput = [
      "# Alpine Dry Valleys",
      "",
      "In deeply incised alpine",
      "gorges, valley-bottom vege-",
      "tation stress drives inverted",
      "zones.",
      "Next sentence stays on new line.",
      "",
      "- first item",
      "- second item",
      "",
      "```js",
      "const a = 1",
      "const b = 2",
      "```",
      "",
      "$$",
      "E = mc^2",
      "F = ma",
      "$$",
    ].join("\n");
    const merged = T.mergePdfLineBreaks(pdfInput);
    assert.ok(merged.includes("In deeply incised alpine gorges, valley-bottom vegetation stress drives inverted zones."));
    assert.ok(merged.includes("zones.\nNext sentence stays on new line."));
    assert.ok(merged.includes("# Alpine Dry Valleys\n\n"));
    assert.ok(merged.includes("- first item\n- second item"));
    assert.ok(merged.includes("const a = 1\nconst b = 2"));
    assert.ok(merged.includes("E = mc^2\nF = ma"));

    // 2. 第二目标语言（同语自动互译）：默认译中文，手动选中中文句子时自动翻转译为英语；auto:true 时仍尊重 disabledLanguages
    const ctx = createMockCtx({
      settings: {
        translateService: "bing",
        sourceLanguage: "auto",
        targetLanguage: "zh-Hans",
        secondTargetLanguage: "en",
        disabledLanguages: "zh,zh-Hans,中文",
        mergeLineBreaks: true,
      },
    });
    const seenRequests = [];
    const http = createMockHttp((rec) => {
      seenRequests.push(rec);
      if (rec.url.includes("edge.microsoft.com")) {
        const u = new URL(rec.url);
        const body = JSON.parse(rec.body);
        return [{ translations: [{ text: `[${u.searchParams.get("to")}] ${body[0]}` }] }];
      }
      if (rec.url.includes("dict.youdao.com")) {
        return { ec: { word: [{ usphone: "test", trs: [{ tr: [{ l: { i: ["n. 测试"] } }] }] }] } };
      }
      throw new Error(`Unexpected URL: ${rec.url}`);
    });
    const rt = R.createRuntime({ ctx, http, services: SVC });
    try {
      await rt.readSettings();

      // 手动翻译中文 -> 自动翻转为 secondTargetLanguage ("en")
      const zhManual = await rt.translate("在深切的高寒峡谷中，谷底水分胁迫显著影响植被分布。", { auto: false });
      assert.equal(zhManual.to, "en");
      assert.ok(zhManual.text.startsWith("[en] "));

      // 自动划词中文 -> 仍被 disabledLanguages 拦截
      const zhAuto = await rt.translate("在深切的高寒峡谷中，谷底水分胁迫显著影响植被分布。", { auto: true });
      assert.equal(zhAuto.skipped, true);
      assert.equal(zhAuto.skipReason, "disabled_language");

      // 英文含 PDF 断行 -> 自动合并后再发请求
      const enPdf = await rt.translate("Valley-bottom vege-\ntation stress occurs\nhere.", { auto: false });
      assert.equal(enPdf.to, "zh-Hans");
      assert.ok(enPdf.text.includes("Valley-bottom vegetation stress occurs here."));

      // 词典请求默认携带现代 Edge User-Agent
      await rt.translate("ephemeral", { auto: false, allowDict: true, dictService: "youdaodict" });
      const dictReq = seenRequests.find((r) => r.url.includes("dict.youdao.com"));
      assert.ok(dictReq && /Edg\/\d+/.test(dictReq.headers["User-Agent"] || ""));
    } finally {
      rt.dispose();
    }
  });

  it("v2.2.1 新增：Markdown 选区语义分类守卫 + 图片/裸 URL 原子保护", () => {
    // 1. 不应弹窗的非文本内容全部拦截
    assert.deepEqual(
      { ok: T.classifySelectionContent("![|center|240](assets/pasted-2.webp)").translatable, kind: T.classifySelectionContent("![|center|240](assets/pasted-2.webp)").kind },
      { ok: false, kind: "image" }
    );
    assert.deepEqual(
      { ok: T.classifySelectionContent("![[figure-1.png|400]]").translatable, kind: T.classifySelectionContent("![[figure-1.png|400]]").kind },
      { ok: false, kind: "image" }
    );
    assert.equal(T.classifySelectionContent('<img src="a.png" width="200" />').translatable, false);
    assert.equal(T.classifySelectionContent("[![v2.2.1](https://img.shields.io/badge/v-2.2.1-red)](https://github.com)").kind, "image");
    assert.equal(T.classifySelectionContent("![Figure 1][fig-ref]").kind, "image");
    assert.equal(T.classifySelectionContent("$$\\frac{\\alpha}{\\beta} + \\sqrt{x}$$").kind, "math");
    assert.equal(T.classifySelectionContent("\\(E = mc^2\\)").kind, "math");
    assert.equal(T.classifySelectionContent("\\[\\int_0^1 f(x)\\,dx\\]").kind, "math");
    assert.equal(T.classifySelectionContent("$NDVI_{max} = 0.85$").translatable, false);
    assert.equal(T.classifySelectionContent("```python\nprint('hi')\n```").kind, "code");
    assert.equal(T.classifySelectionContent("`const x = 1`").translatable, false);
    assert.equal(T.classifySelectionContent("https://github.com/ChaoQiezi/morz-inktrans").kind, "url");
    assert.equal(T.classifySelectionContent("[https://morz.app](https://morz.app)").translatable, false);
    assert.equal(T.classifySelectionContent("[[2026-12-12]]").translatable, false);
    assert.equal(T.classifySelectionContent("---").translatable, false);
    assert.equal(T.classifySelectionContent("12345.67").translatable, false);

    // 2. 可译自然语言链接、可读双链别名与混合学术段落正常放行
    assert.equal(T.classifySelectionContent("[Alpine Dry Valleys](https://example.org/paper)").translatable, true);
    assert.equal(T.classifySelectionContent("[[paper-2026|Alpine Hydrology]]").translatable, true);
    const mixed = T.classifySelectionContent("Using $NDVI_{max}$ and ![fig](a.png), see [Morz](https://morz.app).");
    assert.equal(mixed.translatable, true);
    assert.equal(mixed.kind, "mixed");

    // 3. protectMarkdown 整块原子保护 Morz 图片、裸 URL 与 \(...\)/\[...\] LaTeX 公式
    const p = T.protectMarkdown(
      "See ![|center|240](assets/pasted.webp), \\(\\alpha + \\beta\\), \\[\\sum_i x_i\\], and visit https://morz.app/docs, plus [Dry Valley](https://example.org/dv)."
    );
    assert.ok(!p.text.includes("center"), "Morz image syntax should be atomically tokenized");
    assert.ok(!p.text.includes("\\alpha"), "\\(...\\) inline math should be protected");
    assert.ok(!p.text.includes("\\sum"), "\\[...\\] block math should be protected");
    assert.ok(!p.text.includes("https://morz.app"), "Bare URL should be protected");
    assert.ok(p.text.includes("[Dry Valley]("), "Readable link label should remain translatable");
    const restored = T.restoreMarkdown(
      p.text.replace("See", "查看").replace("and visit", "并访问").replace("Dry Valley", "干热河谷"),
      p.tokens
    );
    assert.ok(restored.includes("![|center|240](assets/pasted.webp)"));
    assert.ok(restored.includes("\\(\\alpha + \\beta\\)"));
    assert.ok(restored.includes("\\[\\sum_i x_i\\]"));
    assert.ok(restored.includes("https://morz.app/docs"));
    assert.ok(restored.includes("[干热河谷](https://example.org/dv)"));
  });

  it("v2.3.0 新增：PDF 文本深度清洗（连字/拆分连字/断词保护复合词/学术缩写/孤立页码/中文空格/引用括号）与 TXT 适配", () => {
    // 1. 连字展开 + 拆分连字修复 + 软连字符 + 英文断词 vs 真实复合词保护
    const messyEn =
      "An e\uFB00ective and signi fi cant\n" +
      "vege-\ntation index with self-\nattention and non-\nlinear\n" +
      "coe ffi cient in Smith et al.\nshowed Fig.\n3 results [ 1 , 2 ] .";
    const cleanEn = T.optimizePdfText(messyEn);
    assert.ok(cleanEn.includes("effective"), `expected ligature ff expanded: ${cleanEn}`);
    assert.ok(cleanEn.includes("significant"), `expected split ligature fi fixed: ${cleanEn}`);
    assert.ok(cleanEn.includes("vegetation"), `expected hyphen break joined: ${cleanEn}`);
    assert.ok(cleanEn.includes("self-attention"), `expected genuine compound hyphen preserved: ${cleanEn}`);
    assert.ok(cleanEn.includes("non-linear"), `expected non-linear preserved: ${cleanEn}`);
    assert.ok(cleanEn.includes("coefficient"), `expected split ffi fixed: ${cleanEn}`);
    assert.ok(cleanEn.includes("Smith et al. showed Fig. 3"), `expected academic abbrevs merged: ${cleanEn}`);
    assert.ok(cleanEn.includes("[1, 2]."), `expected citation brackets & period spacing normalized: ${cleanEn}`);

    // 2. 跨页孤立页码行过滤
    const crossPage = "The drought intensity increased substantially\nPage 12 of 34\nacross the alpine valley.";
    const cleanedPage = T.optimizePdfText(crossPage);
    assert.ok(!cleanedPage.includes("Page 12"), `expected isolated page number removed: ${cleanedPage}`);
    assert.ok(cleanedPage.includes("increased substantially across the alpine valley."));

    // 3. 中文 PDF 异常字间空格修复
    const messyZh = "在 高 寒 干 旱 峡 谷 区 域 ， 植 被 覆 盖 度 显 著 下 降 。";
    const cleanZh = T.optimizePdfText(messyZh);
    assert.equal(cleanZh, "在高寒干旱峡谷区域，植被覆盖度显著下降。");

    // 4. 纯文本 .txt 固定列宽硬换行合并
    const wrappedTxt = "Plain text line one without period\ncontinues on line two.\n\nSecond paragraph here.";
    const cleanTxt = T.optimizePlainText(wrappedTxt);
    assert.equal(cleanTxt, "Plain text line one without period continues on line two.\n\nSecond paragraph here.");
  });

  it("v2.3.0 新增：API 控制台直达链接注册表 + 原生 Schema 零 radio 溢出 + 长期使用温和咖啡提示状态机", async () => {
    const SL = I.serviceLinks;
    assert.ok(SL && typeof SL.getServiceConsoleInfo === "function");
    for (const id of ["youdaozhiyun", "baidu", "tencent", "aliyun", "qwenmt", "deeplfree", "chatgpt", "claude", "gemini", "libretranslate"]) {
      const info = SL.getServiceConsoleInfo(id);
      assert.ok(info && /^https:\/\//.test(info.url), `Missing console URL for ${id}`);
    }
    // CustomGPT 按已填 Endpoint 智能匹配对应平台控制台
    const dsInfo = SL.getServiceConsoleInfo("customgpt1", { customgpt1Endpoint: "https://api.deepseek.com/v1" });
    assert.ok(dsInfo.url.includes("deepseek.com"));
    const sfInfo = SL.getServiceConsoleInfo("customgpt2", { customgpt2Endpoint: "https://api.siliconflow.cn/v1" });
    assert.ok(sfInfo.url.includes("siliconflow.cn"));

    // 原生 Schema 彻底移除易溢位 radio 与重复单列设置，仅保留统一设置中心入口 + 密钥/帮助/支持按钮
    const schema = S.buildSettingsSchema(createMockCtx(), null, {});
    const radioFields = schema.filter((f) => f.type === "radio");
    assert.equal(radioFields.length, 0, `Unexpected radio fields: ${radioFields.map((f) => f.key).join(",")}`);
    assert.equal(schema.find((f) => f.key === "openSettingsCenter")?.type, "button");
    assert.equal(schema.find((f) => f.key === "openKeyManager")?.type, "button");
    assert.equal(schema.find((f) => f.key === "openHelp")?.type, "button");
    assert.equal(schema.find((f) => f.key === "supportAuthor")?.type, "button");
    assert.equal(S.DEFAULT_SETTINGS.cacheSize, 2000);
    assert.equal(S.DEFAULT_SETTINGS.cacheTtlDays, 90);
    assert.equal(S.normalizeSettings({ cacheSize: 99999, cacheTtlDays: -5 }, createMockCtx()).cacheSize, 20000);
    assert.equal(S.normalizeSettings({ cacheSize: 99999, cacheTtlDays: -5 }, createMockCtx()).cacheTtlDays, 0);

    // 长期使用温和咖啡提示状态机：严格满足天数/次数阈值、支持休眠与永久静默且全生命周期硬上限 2 次
    const ctx = createMockCtx();
    const rt = R.createRuntime({ ctx, http: createMockHttp(() => ({})), services: SVC });
    try {
      await rt.readSettings();
      const day0 = Date.UTC(2026, 0, 1, 10, 0, 0);
      // 第 1 天就算翻译 40 次也不打扰（需跨 >= 3 天）
      for (let i = 0; i < 40; i++) rt.recordCompletedTranslation(day0 + i * 1000);
      assert.equal(rt.checkSponsorPromptEligibility(day0 + 60_000).eligible, false);
      // 跨到第 4 天触发首次提醒
      const day4 = day0 + 4 * 86400_000;
      rt.recordCompletedTranslation(day4);
      assert.equal(rt.checkSponsorPromptEligibility(day4).eligible, true);
      // 展示一次并点「以后再说」-> 立刻休眠 30 天
      await rt.markSponsorPromptAction("shown", day4);
      await rt.markSponsorPromptAction("snooze", day4);
      assert.equal(rt.checkSponsorPromptEligibility(day4 + 10 * 86400_000).eligible, false);
      // 35 天后再累计 60 次翻译才可触发第 2 次
      const day40 = day4 + 35 * 86400_000;
      assert.equal(rt.checkSponsorPromptEligibility(day40).eligible, false);
      for (let i = 0; i < 60; i++) rt.recordCompletedTranslation(day40 + i * 1000);
      assert.equal(rt.checkSponsorPromptEligibility(day40 + 70_000).eligible, true);
      // 展示第 2 次后达到全生命周期硬上限（2次），永远不再打扰
      await rt.markSponsorPromptAction("shown", day40 + 70_000);
      assert.equal(rt.checkSponsorPromptEligibility(day40 + 200 * 86400_000).eligible, false);
      assert.equal(rt.checkSponsorPromptEligibility(day40 + 200 * 86400_000).reason, "max_shown");
      // 点「不再提示」同样永久静默
      await rt.markSponsorPromptAction("dismiss", day40);
      assert.equal(rt.getUsageStats().dismissedForever, true);
    } finally {
      rt.dispose();
    }
  });

  it("长效分片缓存：16 桶持久化与跨重启恢复 / v1→v2 无损迁移 / 滑动 TTL / 成本频次优先淘汰 / 语种与大小写桥接 / 批量局部命中 / 并发合并 / 导入导出", async () => {
    const C = I.cache;
    assert.ok(C && typeof C.createTranslationCache === "function");

    // 1. 文本规范化与词典首字母大写保护（排除全大写缩写）
    assert.equal(C.normalizeCacheText("  Hello   world.\r\n"), "Hello world.");
    assert.equal(C.getDictLowercaseFallback("Significant"), "significant");
    assert.equal(C.getDictLowercaseFallback("US"), null);
    assert.equal(C.getDictLowercaseFallback("API"), null);

    // 2. v1 单体 translation_cache 透明迁移至 v2 分片桶 + 跨重启完整读回
    const legacyKey = `bing\u0000S\u0000auto\u0000zh-Hans\u00000||1\u0000Legacy cached text.`;
    const ctxMig = createMockCtx({
      storage: {
        translation_cache: [[legacyKey, { text: "旧版迁移译文", dict: null, detectedFrom: "en" }]],
      },
    });
    const cacheMig = C.createTranslationCache({
      ctx: ctxMig,
      resolveTier: (id) => (id === "chatgpt" ? 2 : 0),
      normalizeLangCode: L.normalizeLangCode,
      guessLanguage: L.guessLanguage,
    });
    await cacheMig.load({ maxSize: 100, ttlDays: 90 });
    assert.equal(cacheMig.size, 1);
    assert.ok(ctxMig.storageStore.has(C.CACHE_META_STORAGE_KEY), "应已写入 cache_v2_meta");
    // auto -> 显式 en 双向桥接命中
    const hitByExplicit = cacheMig.get({
      service: "bing",
      isDict: false,
      from: "en",
      to: "zh-Hans",
      fp: "0||1",
      raw: "  Legacy   cached text.\r\n",
    });
    assert.equal(hitByExplicit?.text, "旧版迁移译文");
    assert.equal(hitByExplicit?.hitCount, 1);
    await cacheMig.persistNow();
    cacheMig.dispose();

    // 跨重启加载同一个 storageStore，验证条目与 hitCount/stats 完整保留
    const cacheReload = C.createTranslationCache({
      ctx: ctxMig,
      resolveTier: (id) => (id === "chatgpt" ? 2 : 0),
      normalizeLangCode: L.normalizeLangCode,
      guessLanguage: L.guessLanguage,
    });
    await cacheReload.load({ maxSize: 100, ttlDays: 90 });
    assert.equal(cacheReload.size, 1);
    assert.equal(cacheReload.getStats().totalHits, 1);
    cacheReload.dispose();

    // 3. 滑动 TTL 与成本/频次加权淘汰（付费引擎 + 高频条目优先于冷门免费条目留存）
    const ctxEvict = createMockCtx();
    const cacheEvict = C.createTranslationCache({
      ctx: ctxEvict,
      resolveTier: (id) => (id === "chatgpt" || id === "deeplpro" ? 2 : 0),
      normalizeLangCode: L.normalizeLangCode,
      guessLanguage: L.guessLanguage,
    });
    const t0 = Date.UTC(2026, 0, 1);
    cacheEvict.configure({ maxSize: 2, ttlDays: 30 });
    // 存入一条付费 LLM 结果（t0），再存入一条免费结果（t0 + 1天），再存入第三条（t0 + 2天）触发淘汰
    cacheEvict.set({ service: "chatgpt", isDict: false, from: "en", to: "zh-Hans", fp: "p", raw: "Paid sentence", text: "付费译文", now: t0 });
    cacheEvict.set({ service: "bing", isDict: false, from: "en", to: "zh-Hans", fp: "p", raw: "Cold free sentence", text: "冷门免费", now: t0 + 86400_000 });
    cacheEvict.set({ service: "bing", isDict: false, from: "en", to: "zh-Hans", fp: "p", raw: "Fresh free sentence", text: "最新免费", now: t0 + 2 * 86400_000 });
    assert.equal(cacheEvict.size, 2);
    // 付费条目因为 +45 天成本权重被保留，冷门免费条目被淘汰！
    assert.ok(cacheEvict.get({ service: "chatgpt", from: "en", to: "zh-Hans", fp: "p", raw: "Paid sentence", now: t0 + 20 * 86400_000 }));
    assert.equal(cacheEvict.get({ service: "bing", from: "en", to: "zh-Hans", fp: "p", raw: "Cold free sentence", now: t0 + 20 * 86400_000 }), null);
    // 滑动续期：上面在 t0+20d 访问过 Paid sentence，所以 t0+40d 时仍未过期（距上次访问仅 20 天 < 30 天），而 Fresh free sentence（距上次访问 38 天 > 30 天）已过期！
    assert.ok(cacheEvict.get({ service: "chatgpt", from: "en", to: "zh-Hans", fp: "p", raw: "Paid sentence", now: t0 + 40 * 86400_000 }));
    assert.equal(cacheEvict.get({ service: "bing", from: "en", to: "zh-Hans", fp: "p", raw: "Fresh free sentence", now: t0 + 40 * 86400_000 }), null);

    // 导出 / 导入合并往返
    const exported = cacheEvict.exportJson(t0 + 40 * 86400_000);
    const ctxImp = createMockCtx();
    const cacheImp = C.createTranslationCache({ ctx: ctxImp, resolveTier: (id) => (id === "chatgpt" ? 2 : 0) });
    cacheImp.configure({ maxSize: 100, ttlDays: 0 });
    const impRes = await cacheImp.importJson(exported, t0 + 40 * 86400_000);
    assert.equal(impRes.imported, 1);
    assert.equal(cacheImp.get({ service: "chatgpt", from: "en", to: "zh-Hans", fp: "p", raw: "Paid sentence", now: t0 + 500 * 86400_000 })?.text, "付费译文");
    cacheEvict.dispose();
    cacheImp.dispose();

    // 4. 运行时端到端：批量按句局部命中、手动 noCache 刷新缓存、testService 不污染缓存、并发在途去重、文档翻译 cacheHits
    let callCounter = 0;
    const ctxRt = createMockCtx({ settings: { translateService: "bing", dictService: "youdaodict", enableDict: true } });
    const httpRt = createMockHttp((rec) => {
      callCounter++;
      if (rec.url.includes("edge.microsoft.com")) {
        const items = JSON.parse(rec.body);
        return items.map((s) => ({
          detectedLanguage: { language: "en" },
          translations: [{ text: `v${callCounter}:${s}` }],
        }));
      }
      if (rec.url.includes("dict.youdao.com")) {
        const w = new URL(rec.url).searchParams.get("q");
        return {
          ec: { word: { "return-phrase": w, trs: [{ pos: "adj.", tran: "显著的" }] } },
        };
      }
      throw new Error(`Unexpected URL ${rec.url}`);
    });
    const rt = R.createRuntime({ ctx: ctxRt, http: httpRt, services: SVC });
    try {
      await rt.readSettings();

      // 4a. 批量翻译按句写入缓存 -> 全命中 0 请求 -> 局部命中只发缺失句！
      const b1 = await rt.translate({ text: "Alpha. Beta.", texts: ["Alpha.", "Beta."], service: "bing", to: "zh-Hans" });
      assert.equal(b1.fromCache, false);
      assert.equal(httpRt.calls.length, 1);

      const b2 = await rt.translate({ text: "Alpha. Beta.", texts: ["Alpha.", "Beta."], service: "bing", to: "zh-Hans" });
      assert.equal(b2.fromCache, true);
      assert.equal(b2.cacheHits, 2);
      assert.equal(httpRt.calls.length, 1, "批量全命中应零请求");

      const b3 = await rt.translate({ text: "Alpha. Gamma.", texts: ["Alpha.", "Gamma."], service: "bing", to: "zh-Hans" });
      assert.equal(b3.fromCache, false);
      assert.equal(b3.cacheHits, 1);
      assert.equal(httpRt.calls.length, 2);
      assert.deepEqual(JSON.parse(httpRt.calls[1].body), ["Gamma."], "部分命中时仅发送未命中句给远端 API");
      assert.equal(b3.texts[0], b1.texts[0]);
      assert.ok(b3.texts[1].includes("Gamma."));

      // 4b. 词典大小写回退："significant" 缓存后查 "Significant" 命中，查 "US" 不误命中
      const wd1 = await rt.translate("significant", { from: "en", to: "zh-Hans" });
      assert.equal(wd1.fromCache, false);
      const wd2 = await rt.translate("Significant", { from: "en", to: "zh-Hans" });
      assert.equal(wd2.fromCache, true);
      assert.equal(wd2.text, wd1.text);

      // 4c. noCache:true 跳过读取但将新译文回写刷新缓存；testService 不污染缓存
      const prevCalls = httpRt.calls.length;
      const fresh = await rt.translate("Alpha.", { service: "bing", to: "zh-Hans", noCache: true });
      assert.equal(fresh.fromCache, false);
      assert.equal(httpRt.calls.length, prevCalls + 1);
      const afterRefresh = await rt.translate("Alpha.", { service: "bing", to: "zh-Hans" });
      assert.equal(afterRefresh.fromCache, true);
      assert.equal(afterRefresh.text, fresh.text, "手动重试后缓存应刷新为最新译文");

      const sizeBeforeProbe = rt.getCacheStats().size;
      const probe = await rt.testService("bing");
      assert.equal(probe.ok, true);
      assert.equal(rt.getCacheStats().size, sizeBeforeProbe, "testService 连通性探测不应污染用户长效缓存");

      // 4d. 并发在途去重：同时发起两条相同翻译仅发 1 次网络请求，且取消其一不影响另一调用方
      let delayedCalls = 0;
      const httpSlow = {
        request: async () => {
          delayedCalls++;
          await new Promise((r) => setTimeout(r, 25));
          return {
            status: 200,
            ok: true,
            body: JSON.stringify([{ detectedLanguage: { language: "en" }, translations: [{ text: "合并译文" }] }]),
            headers: {},
          };
        },
        requestJson: async () => {
          delayedCalls++;
          await new Promise((r) => setTimeout(r, 25));
          return {
            status: 200,
            ok: true,
            data: [{ detectedLanguage: { language: "en" }, translations: [{ text: "合并译文" }] }],
            body: "",
            headers: {},
          };
        },
      };
      const rtCoal = R.createRuntime({ ctx: createMockCtx(), http: httpSlow, services: SVC });
      try {
        await rtCoal.readSettings();
        const ac1 = new AbortController();
        const p1 = rtCoal.translate("Concurrent identical sentence.", { service: "bing", to: "zh-Hans", signal: ac1.signal });
        const p2 = rtCoal.translate("Concurrent identical sentence.", { service: "bing", to: "zh-Hans" });
        ac1.abort();
        await assert.rejects(() => p1, { name: "AbortError" });
        const res2 = await p2;
        assert.equal(res2.text, "合并译文");
        assert.equal(delayedCalls, 1, "并发相同请求应合并为 1 次网络请求，且单调用方取消不误伤另一调用方");
      } finally {
        rtCoal.dispose();
      }

      // 4e. translateDocument 统计 cacheHits（二次翻译相同文档 100% 命中缓存）
      const docSample = "# Title\n\nAlpha.\n\nBeta.";
      const docRun = await rt.translateDocument({ content: docSample, service: "bing", to: "zh-Hans", mode: "pure" });
      assert.ok(docRun.cacheHits >= 2, `Expected >=2 cached blocks, got ${docRun.cacheHits}`);
    } finally {
      rt.dispose();
    }
  });
});
