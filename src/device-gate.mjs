// 11단계: 기기 승인과 요청 서명의 계산을 한곳에 모았습니다. 이 파일은 node:crypto 만 쓰고 DB·네트워크에 닿지 않아서
// test/device-gate.test.mjs 로 그대로 시험할 수 있습니다.
//
// 기기 비밀은 서버가 만든 무작위 값이고, 브라우저에는 JS 가 읽을 수 없는 HttpOnly 쿠키로만 있습니다.
// 서버 DB에는 SHA-256 지문만 둡니다. 요청 서명 키는 서버 전용 비밀로 계산한 HMAC 값이며 브라우저 메모리에만 머뭅니다
// (localStorage·sessionStorage·IndexedDB·쿠키에 넣지 않습니다). 설치(PWA) 여부와 상관없이 서버가 승인한 기기만 서명 키를 받습니다.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const DEVICE_COOKIE = 'aleph_dev';
export const SIGNATURE_HEADER = 'x-aleph-signature';
export const SIGNATURE_WINDOW_SECONDS = 60; // 서명 시각이 서버 시각과 이 안에 있어야 합니다.
export const KEY_BUCKET_SECONDS = 3600; // 서명 키는 한 시간 단위로 바뀌고, 지금과 직전 구간만 받습니다.
const COOKIE_MAX_AGE = 60 * 60 * 24 * 180;
const B64URL = /^[A-Za-z0-9_-]+$/u;

export const sha256Hex = (value) => createHash('sha256').update(value).digest('hex');
export const newDeviceSecret = () => randomBytes(32).toString('base64url');

export function parseCookie(header, name) {
  for (const part of String(header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(rest.join('=')); } catch { return null; }
    }
  }
  return null;
}

// secret 이 없으면 쿠키를 지웁니다.
export function deviceCookieHeader(secret) {
  const value = secret ? encodeURIComponent(secret) : '';
  return `${DEVICE_COOKIE}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${secret ? COOKIE_MAX_AGE : 0}`;
}

// 쿠키에 든 값이 우리가 만든 모양일 때만 지문을 계산합니다(아니면 null).
export function deviceSecretHash(cookieValue) {
  return typeof cookieValue === 'string' && cookieValue.length === 43 && B64URL.test(cookieValue)
    ? sha256Hex(cookieValue) : null;
}

// 키를 정렬한 JSON. 브라우저와 서버가 같은 문자열로 지문을 만들기 위해 씁니다.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

// 본문이 없으면 빈 문자열의 지문, 있으면 정렬한 JSON 의 지문입니다.
export function bodyDigest(body) {
  if (body === undefined || body === null || body === '') return sha256Hex('');
  if (typeof body === 'string') {
    try { return sha256Hex(canonicalJson(JSON.parse(body))); } catch { return sha256Hex(body); }
  }
  return sha256Hex(canonicalJson(body));
}

export const currentBucket = (nowMs = Date.now()) => Math.floor(nowMs / 1000 / KEY_BUCKET_SECONDS);

export function signingKey(serverSecret, { userId, deviceId, bucket }) {
  if (typeof serverSecret !== 'string' || !serverSecret) throw new TypeError('missing_server_secret');
  return createHmac('sha256', serverSecret)
    .update(`aleph-request-signing|v1|${userId}|${deviceId}|${bucket}`).digest();
}

export function signingString({ method, path, bodySha256, ts, nonce, deviceId }) {
  return ['v1', String(method).toUpperCase(), path, bodySha256, ts, nonce, deviceId].join('\n');
}

export const signRequest = (key, parts) => createHmac('sha256', key).update(signingString(parts)).digest('base64url');

// 헤더 모양: v1.<시각>.<nonce>.<키 구간>.<서명>
export function parseSignature(header) {
  if (typeof header !== 'string' || header.length > 300) return null;
  const parts = header.split('.');
  if (parts.length !== 5 || parts[0] !== 'v1') return null;
  const [, ts, nonce, bucket, sig] = parts;
  if (!/^\d{10}$/u.test(ts) || !/^\d{1,8}$/u.test(bucket)
      || !B64URL.test(nonce) || nonce.length < 16 || nonce.length > 64
      || !B64URL.test(sig) || sig.length !== 43) return null;
  return { ts: Number(ts), tsText: ts, nonce, bucket: Number(bucket), sig };
}

// 한 번 쓴 nonce 를 시각 창 동안 기억합니다(서버 인스턴스 안에서만 — 한계는 README 에 적었습니다).
export function createNonceCache() {
  const seen = new Map();
  return {
    remember(id, expiresAtMs, nowMs = Date.now()) {
      for (const [key, until] of seen) if (until <= nowMs) seen.delete(key);
      if (seen.has(id)) return false;
      if (seen.size > 5000) return false;
      seen.set(id, expiresAtMs);
      return true;
    },
  };
}

const safeEqual = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// 서명이 없거나 틀리면 { ok:false, code } 입니다. method·path·본문 지문·시각·nonce·기기가 서명에 모두 들어 있어서
// 서명한 뒤에 경로나 본문, 메서드를 바꾸면 계산이 맞지 않습니다.
export function verifySignature({ header, serverSecret, userId, deviceId, method, path, body, nowMs = Date.now(), nonces }) {
  if (header === undefined || header === null || header === '') return { ok: false, code: 'SIGNATURE_REQUIRED' };
  const parsed = parseSignature(header);
  if (!parsed) return { ok: false, code: 'SIGNATURE_INVALID' };
  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - parsed.ts) > SIGNATURE_WINDOW_SECONDS) return { ok: false, code: 'SIGNATURE_EXPIRED' };
  const bucket = currentBucket(nowMs);
  if (parsed.bucket !== bucket && parsed.bucket !== bucket - 1) return { ok: false, code: 'SIGNATURE_KEY_EXPIRED' };
  const key = signingKey(serverSecret, { userId, deviceId, bucket: parsed.bucket });
  const expected = signRequest(key, { method, path, bodySha256: bodyDigest(body), ts: parsed.tsText, nonce: parsed.nonce, deviceId });
  if (!safeEqual(expected, parsed.sig)) return { ok: false, code: 'SIGNATURE_INVALID' };
  if (nonces && !nonces.remember(`${deviceId}:${parsed.nonce}`, (parsed.ts + SIGNATURE_WINDOW_SECONDS * 2) * 1000, nowMs)) {
    return { ok: false, code: 'SIGNATURE_REPLAY' };
  }
  return { ok: true };
}
