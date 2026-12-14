import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEVICE_COOKIE, SIGNATURE_HEADER, bodyDigest, canonicalJson, createNonceCache, currentBucket, deviceCookieHeader,
  deviceSecretHash, newDeviceSecret, signRequest, signingKey, verifySignature,
} from '../src/device-gate.mjs';
import { createDevicesStore } from '../src/devices-store.mjs';
import { createDeviceService } from '../src/device-routes.mjs';

const SECRET = 'test-only-server-secret';
const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const DEVICE = '33333333-3333-4333-8333-333333333333';
const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);

// 브라우저가 하는 서명(public/index.html)을 같은 규칙으로 흉내 냅니다.
function clientSignature({ method, path, body, nowMs = NOW, nonce = 'AAAAAAAAAAAAAAAAAAAAAA', deviceId = DEVICE, userId = USER, secret = SECRET }) {
  const bucket = currentBucket(nowMs);
  const ts = String(Math.floor(nowMs / 1000));
  const key = signingKey(secret, { userId, deviceId, bucket });
  const sig = signRequest(key, { method, path, bodySha256: bodyDigest(body), ts, nonce, deviceId });
  return ['v1', ts, nonce, bucket, sig].join('.');
}
const check = (overrides = {}) => {
  const base = { method: 'PUT', path: '/api/notes/abc', body: { title: '제목', body: '내용' } };
  const signed = { ...base, ...overrides.signed };
  return verifySignature({
    header: clientSignature(signed), serverSecret: SECRET, userId: USER, deviceId: DEVICE, nowMs: NOW,
    method: base.method, path: base.path, body: base.body, ...overrides.server,
  });
};

test('정상 서명은 통과하고, 키 순서가 달라도 같은 본문이면 통과한다', () => {
  assert.deepEqual(check(), { ok: true });
  assert.deepEqual(check({ signed: { body: { body: '내용', title: '제목' } } }), { ok: true });
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] }), '{"a":[2,{"c":2,"d":1}],"b":1}');
});

test('서명이 없으면 SIGNATURE_REQUIRED, 모양이 틀리면 SIGNATURE_INVALID', () => {
  assert.equal(verifySignature({ header: undefined, serverSecret: SECRET, userId: USER, deviceId: DEVICE, method: 'GET', path: '/api/notes', nowMs: NOW }).code, 'SIGNATURE_REQUIRED');
  assert.equal(verifySignature({ header: '', serverSecret: SECRET, userId: USER, deviceId: DEVICE, method: 'GET', path: '/api/notes', nowMs: NOW }).code, 'SIGNATURE_REQUIRED');
  assert.equal(verifySignature({ header: 'v1.abc', serverSecret: SECRET, userId: USER, deviceId: DEVICE, method: 'GET', path: '/api/notes', nowMs: NOW }).code, 'SIGNATURE_INVALID');
});

test('서명한 뒤 경로를 바꾸면 거부된다', () => {
  assert.equal(check({ server: { path: '/api/notes/other-id' } }).code, 'SIGNATURE_INVALID');
});

test('서명한 뒤 본문을 바꾸면 거부된다', () => {
  assert.equal(check({ server: { body: { title: '제목', body: '바뀐 내용' } } }).code, 'SIGNATURE_INVALID');
  assert.equal(check({ server: { body: undefined } }).code, 'SIGNATURE_INVALID');
});

test('서명한 뒤 메서드를 바꾸거나 다른 기기·사용자 키로 서명하면 거부된다', () => {
  assert.equal(check({ server: { method: 'DELETE' } }).code, 'SIGNATURE_INVALID');
  assert.equal(check({ signed: { deviceId: '44444444-4444-4444-8444-444444444444' } }).code, 'SIGNATURE_INVALID');
  assert.equal(check({ signed: { userId: OTHER } }).code, 'SIGNATURE_INVALID');
  assert.equal(check({ signed: { secret: 'another-secret' } }).code, 'SIGNATURE_INVALID');
});

test('시각이 어긋났거나 키 구간이 지났거나 같은 nonce 를 다시 쓰면 거부된다', () => {
  assert.equal(check({ server: { nowMs: NOW + 61_000 } }).code, 'SIGNATURE_EXPIRED');
  assert.equal(check({ signed: { nowMs: NOW - 2 * 3600_000 }, server: { nowMs: NOW - 2 * 3600_000 + 5_000 } }).ok, true);
  const header = clientSignature({ method: 'PUT', path: '/api/notes/abc', body: { title: 't' }, nowMs: NOW - 2 * 3600_000 });
  assert.equal(verifySignature({ header, serverSecret: SECRET, userId: USER, deviceId: DEVICE, method: 'PUT', path: '/api/notes/abc',
    body: { title: 't' }, nowMs: NOW - 2 * 3600_000 + 3600_000 * 2 - 30_000 }).code, 'SIGNATURE_EXPIRED');
  const nonces = createNonceCache();
  const first = check({ server: { nonces } });
  const second = check({ server: { nonces } });
  assert.equal(first.ok, true);
  assert.equal(second.code, 'SIGNATURE_REPLAY');
});

test('쿠키는 HttpOnly·Secure·SameSite=Strict 이고, 지문은 모양이 맞는 값에만 만든다', () => {
  const secret = newDeviceSecret();
  assert.equal(secret.length, 43);
  const header = deviceCookieHeader(secret);
  assert.match(header, new RegExp(`^${DEVICE_COOKIE}=`, 'u'));
  assert.match(header, /HttpOnly/u);
  assert.match(header, /Secure/u);
  assert.match(header, /SameSite=Strict/u);
  assert.match(deviceCookieHeader(null), /Max-Age=0/u);
  assert.equal(deviceSecretHash('짧다'), null);
  assert.match(deviceSecretHash(secret), /^[0-9a-f]{64}$/u);
});

test('기기 저장소의 모든 질의에는 owner_id 조건이 붙는다', async () => {
  const calls = [];
  const chain = (name) => new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined;
      return (...args) => { calls.push(`${name}.${String(prop)}(${args.map((a) => (typeof a === 'object' ? 'obj' : a)).join(',')})`); return chain(name); };
    },
  });
  const store = createDevicesStore({ from: () => chain('devices') }).forOwner(USER);
  store.list(); store.findBySecret('h'); store.setStatus('id', 'approved'); store.touch('id');
  const text = calls.join('|');
  assert.equal((text.match(/eq\(owner_id,/gu) ?? []).length, 4);
  assert.throws(() => createDevicesStore({}).forOwner(''), /owner_required/u);
});

// ----- 서버 흐름: 메모리 위의 가짜 등록부 -----
function fakeDevices() {
  const rows = [];
  let counter = 0;
  const pick = ({ id, label, status, created_at, approved_at, last_seen_at }) => ({ id, label, status, created_at, approved_at, last_seen_at });
  return {
    rows,
    forOwner: (owner) => ({
      list: async () => ({ data: rows.filter((r) => r.owner === owner).map(pick) }),
      findBySecret: async (hash) => ({ data: rows.filter((r) => r.owner === owner && r.hash === hash).map(pick)[0] ?? null }),
      create: async ({ secretHash, label }) => {
        counter += 1;
        const row = { id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`, owner, hash: secretHash, label, status: 'pending',
          created_at: new Date(NOW).toISOString(), approved_at: null, last_seen_at: null };
        rows.push(row);
        return { data: pick(row) };
      },
      setStatus: async (id, status) => {
        const row = rows.find((r) => r.owner === owner && r.id === id);
        if (!row) return { data: null };
        row.status = status;
        return { data: pick(row) };
      },
      touch: async () => ({}),
    }),
  };
}

function harness() {
  const devices = fakeDevices();
  const db = { auth: { admin: { getUserById: async () => ({ data: { user: { email: 'tester@example.com' } } }) } } };
  const service = createDeviceService({ devices, db, serverSecret: SECRET, supabaseUrl: 'https://x.supabase.co', publishableKey: 'pk', nonces: createNonceCache() });
  return { devices, service };
}

async function call(service, who, action, { cookie, body, signature } = {}) {
  const headers = { host: 'app.test', cookie: cookie ?? '' };
  if (signature) headers[SIGNATURE_HEADER] = signature;
  const res = { headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, status(code) { this.code = code; return { json: (b) => { this.body = b; } }; } };
  await service.handle({ request: { method: 'POST', headers, body, query: {} }, response: res, who, action,
    send: (response, status, payload) => response.status(status).json(payload) });
  const set = res.headers['set-cookie'];
  return { status: res.code, body: res.body, cookie: set ? `${DEVICE_COOKIE}=${/aleph_dev=([^;]*)/u.exec(set)[1]}` : null };
}

const student = (userId) => Object.freeze({ kind: 'student', userId });

test('승인 전에는 자료 요청이 열리지 않고, 첫 기기는 비밀번호 확인 뒤에만 승인된다', async (t) => {
  const { service } = harness();
  const who = student(USER);
  const gateRequest = (cookie, signature) => service.gate({
    request: { headers: { cookie: cookie ?? '', ...(signature ? { [SIGNATURE_HEADER]: signature } : {}) } },
    who, method: 'GET', path: '/api/notes', body: undefined });

  assert.equal((await gateRequest()).error, 'DEVICE_NOT_APPROVED');

  const requested = await call(service, who, 'request', { body: { label: '내 노트북' } });
  assert.equal(requested.status, 200);
  assert.equal(requested.body.state, 'pending');
  assert.equal(requested.body.can_self_approve, true);
  assert.equal(requested.body.signing, undefined);
  const cookie = requested.cookie;
  assert.ok(cookie);
  const pending = await gateRequest(cookie);
  assert.equal(pending.error, 'DEVICE_NOT_APPROVED');
  assert.equal(pending.state, 'pending');

  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async (_url, init) => new Response('{}', { status: JSON.parse(init.body).password === 'right-password' ? 200 : 400 });
  const wrong = await call(service, who, 'approve', { cookie, body: { password: 'wrong' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, 'PASSWORD_NOT_CONFIRMED');
  assert.equal((await call(service, who, 'status', { cookie })).body.state, 'pending');
  const missing = await call(service, who, 'approve', { cookie, body: {} });
  assert.equal(missing.status, 401);

  const approved = await call(service, who, 'approve', { cookie, body: { password: 'right-password' } });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.state, 'approved');
  assert.ok(approved.body.signing.key);
  assert.equal(approved.body.signing.bucket, currentBucket());

  // 승인된 뒤에도 서명 없는 요청, 쿠키 없는 요청은 거부된다.
  assert.equal((await gateRequest(cookie)).error, 'SIGNATURE_REQUIRED');
  assert.equal((await gateRequest()).error, 'DEVICE_NOT_APPROVED');
  const signature = clientSignature({ method: 'GET', path: '/api/notes', body: undefined, nowMs: Date.now(), deviceId: approved.body.device_id });
  assert.equal((await gateRequest(cookie, signature)).ok, true);
  // 같은 서명을 다시 보내면 재사용으로 거부된다.
  assert.equal((await gateRequest(cookie, signature)).error, 'SIGNATURE_REPLAY');
  // 서명한 경로와 다른 경로로 보내면 거부된다.
  const other = clientSignature({ method: 'GET', path: '/api/notes/zzz', body: undefined, nowMs: Date.now(), deviceId: approved.body.device_id, nonce: 'BBBBBBBBBBBBBBBBBBBBBB' });
  assert.equal((await gateRequest(cookie, other)).error, 'SIGNATURE_INVALID');
});

test('두 번째 기기는 비밀번호만으로 승인되지 않고, 승인된 기기의 서명된 결정으로만 열린다', async (t) => {
  const { service } = harness();
  const who = student(USER);
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async () => new Response('{}', { status: 200 }); // 비밀번호는 항상 맞다고 가정

  const first = await call(service, who, 'request', { body: { label: '첫 기기' } });
  const approvedFirst = await call(service, who, 'approve', { cookie: first.cookie, body: { password: 'x' } });
  const second = await call(service, who, 'request', { body: { label: '새 폰' } });
  assert.equal(second.body.can_self_approve, false);
  const tried = await call(service, who, 'approve', { cookie: second.cookie, body: { password: 'x' } });
  assert.equal(tried.status, 403);
  assert.equal(tried.body.error, 'APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED');

  // 승인된 기기의 목록에 대기 중인 기기가 보인다.
  const listed = await call(service, who, 'status', { cookie: first.cookie });
  assert.equal(listed.body.devices.length, 1);
  assert.equal(listed.body.devices[0].status, 'pending');
  const target = listed.body.devices[0].id;
  assert.equal(JSON.stringify(listed.body).includes('secret'), false);

  const decide = (cookie, signature, id = target) => call(service, who, 'decide', { cookie, body: { id, decision: 'approve' }, signature });
  const unsigned = await decide(first.cookie, undefined);
  assert.equal(unsigned.status, 401);
  assert.equal(unsigned.body.error, 'SIGNATURE_REQUIRED');
  const untrusted = await decide(second.cookie, clientSignature({ method: 'POST', path: '/api/devices/decide', body: { id: target, decision: 'approve' }, nowMs: Date.now(), deviceId: target }));
  assert.equal(untrusted.status, 403);
  // 서명한 뒤 본문(대상 기기)을 바꾸면 거부된다.
  const forged = clientSignature({ method: 'POST', path: '/api/devices/decide', body: { id: target, decision: 'deny' }, nowMs: Date.now(), deviceId: approvedFirst.body.device_id });
  assert.equal((await decide(first.cookie, forged)).body.error, 'SIGNATURE_INVALID');
  const good = clientSignature({ method: 'POST', path: '/api/devices/decide', body: { id: target, decision: 'approve' }, nowMs: Date.now(), deviceId: approvedFirst.body.device_id, nonce: 'CCCCCCCCCCCCCCCCCCCCCC' });
  const done = await decide(first.cookie, good);
  assert.equal(done.status, 200);
  assert.equal((await call(service, who, 'status', { cookie: second.cookie })).body.state, 'approved');

  // 회수하면 그 기기는 다시 닫힌다. 자기 자신은 회수할 수 없다.
  const revoke = (id, nonce) => call(service, who, 'revoke', { cookie: first.cookie, body: { id },
    signature: clientSignature({ method: 'POST', path: '/api/devices/revoke', body: { id }, nowMs: Date.now(), deviceId: approvedFirst.body.device_id, nonce }) });
  assert.equal((await revoke(approvedFirst.body.device_id, 'DDDDDDDDDDDDDDDDDDDDDD')).status, 400);
  assert.equal((await revoke(target, 'EEEEEEEEEEEEEEEEEEEEEE')).status, 200);
  assert.equal((await call(service, who, 'status', { cookie: second.cookie })).body.state, 'revoked');
});

test('다른 사용자의 기기 쿠키는 내 기기로 인정되지 않고, 심판 토큰은 기기 흐름을 쓰지 않는다', async () => {
  const { service } = harness();
  const mine = await call(service, student(USER), 'request', { body: { label: '내 기기' } });
  const seenByOther = await call(service, student(OTHER), 'status', { cookie: mine.cookie });
  assert.equal(seenByOther.body.state, 'none');
  const judge = await call(service, Object.freeze({ kind: 'judge', userId: USER }), 'status', { cookie: mine.cookie });
  assert.equal(judge.status, 403);
  assert.equal(judge.body.error, 'DEVICE_FLOW_STUDENT_ONLY');
});
