// 密码学与编码工具（MD5、SHA-256、HMAC-SHA256/SHA1、AES-128-ECB、Google tk、Base64/UTF-8/Hex、UUID、RFC3986）
// 纯标准 Web / ES2022 ESM，无 Node 内置模块，无 eval / new Function。
// SHA-256 / HMAC-SHA256 / HMAC-SHA1 优先调用 Web Crypto (crypto.subtle)，不可用时自动走纯 JS 兜底。

const TEXT_ENCODER = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
const TEXT_DECODER = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null;

const HEX_CHARS = "0123456789abcdef";
const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_URL_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_REV = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_REV[B64_CHARS.charCodeAt(i)] = i;
}
B64_REV[45] = 62; // '-'
B64_REV[95] = 63; // '_'

// ───────────────────────── 基础编码与字节转换 ─────────────────────────

/**
 * 将字符串（或已有字节视图）转为 UTF-8 Uint8Array。
 */
export function utf8ToBytes(str) {
  if (str instanceof Uint8Array) return str;
  if (ArrayBuffer.isView(str)) {
    return new Uint8Array(str.buffer, str.byteOffset, str.byteLength);
  }
  if (str instanceof ArrayBuffer) {
    return new Uint8Array(str);
  }
  const s = String(str ?? "");
  if (TEXT_ENCODER) return TEXT_ENCODER.encode(s);

  // 无 TextEncoder 环境纯 JS UTF-8 兜底
  const out = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
      const lo = s.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return new Uint8Array(out);
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  return utf8ToBytes(input);
}

/**
 * 将 UTF-8 字节数组解码为字符串。
 */
export function bytesToUtf8(bytes) {
  const arr = asBytes(bytes);
  if (TEXT_DECODER) return TEXT_DECODER.decode(arr);

  let out = "";
  for (let i = 0; i < arr.length; ) {
    const b0 = arr[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < arr.length) {
      const b1 = arr[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < arr.length) {
      const b1 = arr[i++];
      const b2 = arr[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < arr.length) {
      const b1 = arr[i++];
      const b2 = arr[i++];
      const b3 = arr[i++];
      const cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      const u = cp - 0x10000;
      out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 0x3ff));
    } else {
      out += "\uFFFD";
    }
  }
  return out;
}

/**
 * 字节数组转小写十六进制字符串。
 */
export function bytesToHex(bytes) {
  const arr = asBytes(bytes);
  let hex = "";
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i];
    hex += HEX_CHARS[(b >>> 4) & 0x0f] + HEX_CHARS[b & 0x0f];
  }
  return hex;
}

/**
 * 字节数组转 Base64 字符串（纯 JS 实现，无大数组展开栈溢出）。
 */
export function bytesToBase64(bytes, urlSafe = false) {
  const arr = asBytes(bytes);
  const alphabet = urlSafe ? B64_URL_CHARS : B64_CHARS;
  const len = arr.length;
  let out = "";
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (arr[i] << 16) | (arr[i + 1] << 8) | arr[i + 2];
    out +=
      alphabet[(n >>> 18) & 63] +
      alphabet[(n >>> 12) & 63] +
      alphabet[(n >>> 6) & 63] +
      alphabet[n & 63];
  }
  const rem = len - i;
  if (rem === 1) {
    const n = arr[i];
    out += alphabet[(n >>> 2) & 63] + alphabet[(n & 3) << 4] + "==";
  } else if (rem === 2) {
    const n = (arr[i] << 8) | arr[i + 1];
    out += alphabet[(n >>> 10) & 63] + alphabet[(n >>> 4) & 63] + alphabet[(n & 15) << 2] + "=";
  }
  return out;
}

/**
 * Base64 字符串转字节数组（同时兼容标准 Base64、URL-safe Base64 及省略填充 '='）。
 */
export function base64ToBytes(b64) {
  const cleaned = String(b64 ?? "").replace(/\s+/g, "").replace(/=+$/, "");
  if (!cleaned) return new Uint8Array(0);
  const len = cleaned.length;
  if (len % 4 === 1) {
    throw new Error("Invalid Base64 string length");
  }
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  let i = 0;
  for (; i + 3 < len; i += 4) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const c2 = cleaned.charCodeAt(i + 2);
    const c3 = cleaned.charCodeAt(i + 3);
    const v0 = c0 < 128 ? B64_REV[c0] : -1;
    const v1 = c1 < 128 ? B64_REV[c1] : -1;
    const v2 = c2 < 128 ? B64_REV[c2] : -1;
    const v3 = c3 < 128 ? B64_REV[c3] : -1;
    if ((v0 | v1 | v2 | v3) < 0) {
      throw new Error("Invalid character in Base64 string");
    }
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outIdx++] = (n >>> 16) & 0xff;
    out[outIdx++] = (n >>> 8) & 0xff;
    out[outIdx++] = n & 0xff;
  }

  const rem = len - i;
  if (rem === 2) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const v0 = c0 < 128 ? B64_REV[c0] : -1;
    const v1 = c1 < 128 ? B64_REV[c1] : -1;
    if ((v0 | v1) < 0) throw new Error("Invalid character in Base64 string");
    out[outIdx++] = ((v0 << 2) | (v1 >>> 4)) & 0xff;
  } else if (rem === 3) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const c2 = cleaned.charCodeAt(i + 2);
    const v0 = c0 < 128 ? B64_REV[c0] : -1;
    const v1 = c1 < 128 ? B64_REV[c1] : -1;
    const v2 = c2 < 128 ? B64_REV[c2] : -1;
    if ((v0 | v1 | v2) < 0) throw new Error("Invalid character in Base64 string");
    const n = (v0 << 12) | (v1 << 6) | v2;
    out[outIdx++] = (n >>> 10) & 0xff;
    out[outIdx++] = (n >>> 2) & 0xff;
  }

  return out;
}

export function utf8ToBase64(str) {
  return bytesToBase64(utf8ToBytes(str));
}

export function base64ToUtf8(b64) {
  return bytesToUtf8(base64ToBytes(b64));
}

// ───────────────────────── RFC 1321 MD5（纯 JS）─────────────────────────

const MD5_S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

function rotl32(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

function rotr32(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

/**
 * 纯 JS RFC 1321 MD5，返回 32 位小写十六进制摘要。
 */
export function md5(str) {
  const bytes = asBytes(str);
  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;

  const view = new DataView(buf.buffer);
  const bitLenLo = (len << 3) >>> 0;
  const bitLenHi = Math.floor(len / 0x20000000) >>> 0;
  view.setUint32(paddedLen - 8, bitLenLo, true);
  view.setUint32(paddedLen - 4, bitLenHi, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotl32(sum, MD5_S[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return bytesToHex(out);
}

// ───────────────────────── SHA-256 & SHA-1（纯 JS 兜底）─────────────────────────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256BytesSync(data) {
  const bytes = asBytes(data);
  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;

  const view = new DataView(buf.buffer);
  const bitLenHi = Math.floor(len / 0x20000000) >>> 0;
  const bitLenLo = (len << 3) >>> 0;
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

function sha1BytesSync(data) {
  const bytes = asBytes(data);
  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;

  const view = new DataView(buf.buffer);
  const bitLenHi = Math.floor(len / 0x20000000) >>> 0;
  const bitLenLo = (len << 3) >>> 0;
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Uint32Array(80);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f;
      let k;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl32(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl32(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function hmacSync(hashFn, blockSize, key, data) {
  let keyBytes = asBytes(key);
  if (keyBytes.length > blockSize) {
    keyBytes = hashFn(keyBytes);
  }
  const oPad = new Uint8Array(blockSize);
  const iPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    const kb = i < keyBytes.length ? keyBytes[i] : 0;
    oPad[i] = kb ^ 0x5c;
    iPad[i] = kb ^ 0x36;
  }
  const dataBytes = asBytes(data);
  const innerInput = new Uint8Array(blockSize + dataBytes.length);
  innerInput.set(iPad, 0);
  innerInput.set(dataBytes, blockSize);
  const innerHash = hashFn(innerInput);

  const outerInput = new Uint8Array(blockSize + innerHash.length);
  outerInput.set(oPad, 0);
  outerInput.set(innerHash, blockSize);
  return hashFn(outerInput);
}

// ───────────────────────── Web Crypto 优先 + 纯 JS 兜底 ─────────────────────────

async function sha256Raw(data) {
  const bytes = asBytes(data);
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === "function") {
    try {
      const digest = await subtle.digest("SHA-256", bytes);
      return new Uint8Array(digest);
    } catch {
      // 非安全上下文等场景走纯 JS 兜底
    }
  }
  return sha256BytesSync(bytes);
}

async function hmacRaw(alg, hashFnSync, key, data) {
  const keyBytes = asBytes(key);
  const dataBytes = asBytes(data);
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.importKey === "function" && typeof subtle.sign === "function") {
    try {
      // RFC 2104 中空密钥与全零块等价；Web Crypto 拒绝 0 长度 raw HMAC key
      const importBytes = keyBytes.length > 0 ? keyBytes : new Uint8Array(1);
      const cryptoKey = await subtle.importKey(
        "raw",
        importBytes,
        { name: "HMAC", hash: { name: alg } },
        false,
        ["sign"]
      );
      const sig = await subtle.sign("HMAC", cryptoKey, dataBytes);
      return new Uint8Array(sig);
    } catch {
      // 不可用或受限时走纯 JS 兜底
    }
  }
  return hmacSync(hashFnSync, 64, keyBytes, dataBytes);
}

export async function sha256Hex(str) {
  return bytesToHex(await sha256Raw(str));
}

export async function sha256Base64(str) {
  return bytesToBase64(await sha256Raw(str));
}

export async function hmacSha256Raw(key, data) {
  return hmacRaw("SHA-256", sha256BytesSync, key, data);
}

export async function hmacSha256Hex(key, data) {
  return bytesToHex(await hmacSha256Raw(key, data));
}

export async function hmacSha256Base64(key, data) {
  return bytesToBase64(await hmacSha256Raw(key, data));
}

export async function hmacSha1Base64(key, data) {
  return bytesToBase64(await hmacRaw("SHA-1", sha1BytesSync, key, data));
}

// ───────────────────────── AES-128-ECB + PKCS7（纯 JS FIPS 197）─────────────────────────

const AES_SBOX = new Uint8Array(256);
const AES_INV_SBOX = new Uint8Array(256);
const AES_RCON = new Uint8Array(11);

function gfMul(a, b) {
  let p = 0;
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i++) {
    if (y & 1) p ^= x;
    const hi = x & 0x80;
    x = (x << 1) & 0xff;
    if (hi) x ^= 0x1b;
    y >>>= 1;
  }
  return p;
}

function gfPow(base, exp) {
  let res = 1;
  let b = base;
  let e = exp;
  while (e > 0) {
    if (e & 1) res = gfMul(res, b);
    b = gfMul(b, b);
    e >>>= 1;
  }
  return res;
}

// 按 FIPS 197 数学定义初始化 S-Box / InvS-Box / Rcon
(() => {
  for (let i = 0; i < 256; i++) {
    const inv = i === 0 ? 0 : gfPow(i, 254);
    const s =
      inv ^
      (((inv << 1) | (inv >>> 7)) & 0xff) ^
      (((inv << 2) | (inv >>> 6)) & 0xff) ^
      (((inv << 3) | (inv >>> 5)) & 0xff) ^
      (((inv << 4) | (inv >>> 4)) & 0xff) ^
      0x63;
    AES_SBOX[i] = s;
    AES_INV_SBOX[s] = i;
  }
  let rc = 1;
  for (let i = 1; i <= 10; i++) {
    AES_RCON[i] = rc;
    rc = gfMul(rc, 2);
  }
})();

function aes128ExpandKey(keyBytes) {
  if (keyBytes.length !== 16) {
    throw new Error(`AES-128 requires a 16-byte key, got ${keyBytes.length} bytes`);
  }
  const rk = new Uint8Array(176); // 11 * 16 bytes
  rk.set(keyBytes, 0);
  for (let i = 16; i < 176; i += 4) {
    let t0 = rk[i - 4];
    let t1 = rk[i - 3];
    let t2 = rk[i - 2];
    let t3 = rk[i - 1];
    if (i % 16 === 0) {
      const tmp = t0;
      t0 = AES_SBOX[t1] ^ AES_RCON[i >>> 4];
      t1 = AES_SBOX[t2];
      t2 = AES_SBOX[t3];
      t3 = AES_SBOX[tmp];
    }
    rk[i] = rk[i - 16] ^ t0;
    rk[i + 1] = rk[i - 15] ^ t1;
    rk[i + 2] = rk[i - 14] ^ t2;
    rk[i + 3] = rk[i - 13] ^ t3;
  }
  return rk;
}

function xtime(a) {
  return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
}

function aes128EncryptBlock(block, out, outOffset, rk) {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = block[i] ^ rk[i];

  for (let round = 1; round <= 10; round++) {
    // SubBytes
    for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];

    // ShiftRows
    let t = s[1];
    s[1] = s[5];
    s[5] = s[9];
    s[9] = s[13];
    s[13] = t;

    t = s[2];
    s[2] = s[10];
    s[10] = t;
    t = s[6];
    s[6] = s[14];
    s[14] = t;

    t = s[15];
    s[15] = s[11];
    s[11] = s[7];
    s[7] = s[3];
    s[3] = t;

    // MixColumns（第 10 轮省略）
    if (round < 10) {
      for (let c = 0; c < 16; c += 4) {
        const s0 = s[c];
        const s1 = s[c + 1];
        const s2 = s[c + 2];
        const s3 = s[c + 3];
        const x = s0 ^ s1 ^ s2 ^ s3;
        s[c] = s0 ^ x ^ xtime(s0 ^ s1);
        s[c + 1] = s1 ^ x ^ xtime(s1 ^ s2);
        s[c + 2] = s2 ^ x ^ xtime(s2 ^ s3);
        s[c + 3] = s3 ^ x ^ xtime(s3 ^ s0);
      }
    }

    // AddRoundKey
    const rkOff = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[rkOff + i];
  }

  out.set(s, outOffset);
}

function aes128DecryptBlock(block, out, outOffset, rk) {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = block[i] ^ rk[160 + i];

  for (let round = 9; round >= 0; round--) {
    // InvShiftRows
    let t = s[13];
    s[13] = s[9];
    s[9] = s[5];
    s[5] = s[1];
    s[1] = t;

    t = s[2];
    s[2] = s[10];
    s[10] = t;
    t = s[6];
    s[6] = s[14];
    s[14] = t;

    t = s[3];
    s[3] = s[7];
    s[7] = s[11];
    s[11] = s[15];
    s[15] = t;

    // InvSubBytes
    for (let i = 0; i < 16; i++) s[i] = AES_INV_SBOX[s[i]];

    // AddRoundKey
    const rkOff = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[rkOff + i];

    // InvMixColumns（第 0 轮省略）
    if (round > 0) {
      for (let c = 0; c < 16; c += 4) {
        const s0 = s[c];
        const s1 = s[c + 1];
        const s2 = s[c + 2];
        const s3 = s[c + 3];
        s[c] = gfMul(0x0e, s0) ^ gfMul(0x0b, s1) ^ gfMul(0x0d, s2) ^ gfMul(0x09, s3);
        s[c + 1] = gfMul(0x09, s0) ^ gfMul(0x0e, s1) ^ gfMul(0x0b, s2) ^ gfMul(0x0d, s3);
        s[c + 2] = gfMul(0x0d, s0) ^ gfMul(0x09, s1) ^ gfMul(0x0e, s2) ^ gfMul(0x0b, s3);
        s[c + 3] = gfMul(0x0b, s0) ^ gfMul(0x0d, s1) ^ gfMul(0x09, s2) ^ gfMul(0x0e, s3);
      }
    }
  }

  out.set(s, outOffset);
}

/**
 * 纯 JS AES-128-ECB + PKCS7 填充加密，返回 Base64 字符串（urlSafe=true 时将 +/ 替换为 -_）。
 */
export async function aes128EcbEncryptBase64(plainText, keyStr, urlSafe = false) {
  const keyBytes = asBytes(keyStr);
  const rk = aes128ExpandKey(keyBytes);
  const plainBytes = asBytes(plainText);

  const padLen = 16 - (plainBytes.length % 16);
  const padded = new Uint8Array(plainBytes.length + padLen);
  padded.set(plainBytes, 0);
  padded.fill(padLen, plainBytes.length);

  const cipher = new Uint8Array(padded.length);
  for (let off = 0; off < padded.length; off += 16) {
    aes128EncryptBlock(padded.subarray(off, off + 16), cipher, off, rk);
  }

  return bytesToBase64(cipher, Boolean(urlSafe));
}

/**
 * 纯 JS AES-128-ECB + PKCS7 去填充解密（兼容标准与 URL-safe Base64）。
 */
export async function aes128EcbDecryptBase64(b64Cipher, keyStr) {
  const keyBytes = asBytes(keyStr);
  const rk = aes128ExpandKey(keyBytes);
  const cipher = base64ToBytes(b64Cipher);

  if (cipher.length === 0 || cipher.length % 16 !== 0) {
    throw new Error(`Invalid AES-128-ECB ciphertext length: ${cipher.length}`);
  }

  const plain = new Uint8Array(cipher.length);
  for (let off = 0; off < cipher.length; off += 16) {
    aes128DecryptBlock(cipher.subarray(off, off + 16), plain, off, rk);
  }

  const padLen = plain[plain.length - 1];
  if (padLen < 1 || padLen > 16 || padLen > plain.length) {
    throw new Error("Invalid PKCS7 padding");
  }
  for (let i = plain.length - padLen; i < plain.length; i++) {
    if (plain[i] !== padLen) {
      throw new Error("Invalid PKCS7 padding");
    }
  }

  return bytesToUtf8(plain.subarray(0, plain.length - padLen));
}

// ───────────────────────── Google tk、随机盐、UUID v4、RFC3986 ─────────────────────────

const DEFAULT_GOOGLE_TKK = "448487.932609646";

function googleRl(a, b) {
  const t = "a";
  const Yb = "+";
  for (let c = 0; c < b.length - 2; c += 3) {
    let d = b.charAt(c + 2);
    d = d >= t ? d.charCodeAt(0) - 87 : Number(d);
    d = b.charAt(c + 1) === Yb ? a >>> d : a << d;
    a = b.charAt(c) === Yb ? (a + d) & 4294967295 : a ^ d;
  }
  return a;
}

/**
 * Google Translate `translate_a/single` 请求所需 tk 参数计算算法。
 */
export function googleTk(text, tkk = DEFAULT_GOOGLE_TKK) {
  const a = String(text ?? "");
  const parts = String(tkk || DEFAULT_GOOGLE_TKK).split(".");
  const b = Number(parts[0]) || 0;
  const e = [];

  for (let g = 0; g < a.length; g++) {
    let l = a.charCodeAt(g);
    if (l < 128) {
      e.push(l);
    } else if (l < 2048) {
      e.push((l >> 6) | 192, (l & 63) | 128);
    } else if (
      (l & 64512) === 55296 &&
      g + 1 < a.length &&
      (a.charCodeAt(g + 1) & 64512) === 56320
    ) {
      l = 65536 + ((l & 1023) << 10) + (a.charCodeAt(++g) & 1023);
      e.push((l >> 18) | 240, ((l >> 12) & 63) | 128, ((l >> 6) & 63) | 128, (l & 63) | 128);
    } else {
      e.push((l >> 12) | 224, ((l >> 6) & 63) | 128, (l & 63) | 128);
    }
  }

  let h = b;
  for (let f = 0; f < e.length; f++) {
    h += e[f];
    h = googleRl(h, "+-a^+6");
  }
  h = googleRl(h, "+-3^+b+-f");
  h ^= Number(parts[1]) || 0;
  if (h < 0) {
    h = (h & 2147483647) + 2147483648;
  }
  h %= 1e6;
  return `${h}.${h ^ b}`;
}

function getRandomBytes(len) {
  const out = new Uint8Array(len);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < len; i++) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

const SALT_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * 生成指定长度的字母数字随机盐字符串。
 */
export function randomSalt(len = 16) {
  const n = Math.max(0, Math.floor(Number(len) || 0));
  if (n === 0) return "";
  const alphabetLen = SALT_ALPHABET.length; // 62
  const maxValid = Math.floor(256 / alphabetLen) * alphabetLen; // 248，避免取模偏差
  let out = "";
  while (out.length < n) {
    const buf = getRandomBytes(Math.max(16, (n - out.length) * 2));
    for (let i = 0; i < buf.length && out.length < n; i++) {
      if (buf[i] < maxValid) {
        out += SALT_ALPHABET[buf[i] % alphabetLen];
      }
    }
  }
  return out;
}

/**
 * 生成 RFC 4122 UUID v4 字符串。
 */
export function uuidV4() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = getRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * 严格遵循 RFC 3986 的 URL 百分号编码（额外编码 ! ' ( ) *）。
 */
export function rfc3986Encode(str) {
  return encodeURIComponent(String(str ?? "")).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase()
  );
}
