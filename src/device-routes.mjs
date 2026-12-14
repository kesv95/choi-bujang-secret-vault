// 11단계: 기기 승인 흐름과, 메모 요청 앞에 서는 "승인된 기기 + 서명" 검사입니다.
// 승인 여부를 정하는 곳은 서버뿐입니다. 화면의 버튼은 요청만 보내고, 서버가 아래 조건을 확인한 뒤에만 승인합니다.
//  - 첫 기기: 로그인 상태에서 비밀번호를 서버가 다시 확인(Supabase Auth)해야 승인됩니다.
//  - 다른 기기: 이미 승인된 기기가 서명한 요청으로 승인하거나 거부합니다(비밀번호만으로는 승인되지 않습니다).
// 이 파일의 함수는 로그인을 확인한 학생 토큰(who.kind === 'student')에만 적용합니다. 심판 토큰은 ALEPH 엔진이
// 기기를 먼저 확인하므로(docs/DECIDER_REQUEST.md) 이 앱의 기기 쿠키를 쓰지 않습니다.
import {
  DEVICE_COOKIE, SIGNATURE_HEADER, KEY_BUCKET_SECONDS, createNonceCache, currentBucket, deviceCookieHeader,
  deviceSecretHash, newDeviceSecret, parseCookie, signingKey, verifySignature,
} from './device-gate.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const MAX_PENDING = 5;
const TOUCH_AFTER_MS = 10 * 60 * 1000;
const ACTIONS = new Set(['status', 'request', 'approve', 'decide', 'revoke']);

const cleanLabel = (value) => {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/gu, ' ').replace(/\s+/gu, ' ').trim() : '';
  return (text || '이름 없는 기기').slice(0, 60);
};

function readBody(request) {
  const raw = request.body;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* 빈 본문으로 봅니다. */ }
  }
  return {};
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; } catch { return false; }
}

export function createDeviceService({ devices, db, serverSecret, supabaseUrl, publishableKey, nonces = createNonceCache() }) {
  const lookup = async (ownerId, request) => {
    const secret = parseCookie(request.headers.cookie, DEVICE_COOKIE);
    const hash = deviceSecretHash(secret);
    if (!hash) return { secret: null, hash: null, device: null };
    const { data, error } = await devices.forOwner(ownerId).findBySecret(hash);
    return { secret, hash, device: data ?? null, error };
  };

  // 메모 요청 앞의 검사: 승인된 기기의 쿠키와, 그 기기가 서명한 요청이 모두 있어야 합니다.
  async function gate({ request, who, method, path, body }) {
    const found = await lookup(who.userId, request);
    if (found.error) {
      console.error('device lookup failed', found.error.code ?? 'unknown');
      return { ok: false, status: 502, error: 'DEVICE_STORE_FAILED' };
    }
    if (!found.device || found.device.status !== 'approved') {
      return { ok: false, status: 403, error: 'DEVICE_NOT_APPROVED', state: found.device?.status ?? 'none' };
    }
    const bodyless = method === 'GET' || method === 'HEAD' || method === 'DELETE';
    const checked = verifySignature({
      header: request.headers[SIGNATURE_HEADER], serverSecret, userId: who.userId, deviceId: found.device.id,
      method, path, body: bodyless ? undefined : body, nonces,
    });
    if (!checked.ok) return { ok: false, status: 401, error: checked.code };
    const seen = found.device.last_seen_at ? Date.parse(found.device.last_seen_at) : 0;
    if (!Number.isFinite(seen) || Date.now() - seen > TOUCH_AFTER_MS) {
      devices.forOwner(who.userId).touch(found.device.id).then(() => {}, () => {});
    }
    return { ok: true, device: found.device };
  }

  async function confirmPassword(userId, password) {
    if (typeof password !== 'string' || !password || password.length > 256) return false;
    const { data, error } = await db.auth.admin.getUserById(userId);
    const email = data?.user?.email;
    if (error || !email || !supabaseUrl || !publishableKey) return false;
    try {
      const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers: { apikey: publishableKey, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(8000),
      });
      return response.ok;
    } catch { return false; }
  }

  // 화면에 돌려주는 상태. 승인된 기기에만 서명 키와 다른 기기 목록을 줍니다.
  async function view(ownerId, device) {
    const { data: list, error } = await devices.forOwner(ownerId).list();
    if (error) return { error };
    const rows = Array.isArray(list) ? list : [];
    const approved = rows.filter((row) => row.status === 'approved');
    const body = {
      state: device?.status ?? 'none',
      device_id: device?.id ?? null,
      label: device?.label ?? null,
      can_self_approve: device?.status === 'pending' && approved.length === 0,
    };
    if (device?.status === 'approved') {
      const bucket = currentBucket();
      body.signing = {
        key: signingKey(serverSecret, { userId: ownerId, deviceId: device.id, bucket }).toString('base64url'),
        bucket,
        valid_seconds: (bucket + 1) * KEY_BUCKET_SECONDS - Math.floor(Date.now() / 1000),
      };
      body.devices = rows.filter((row) => row.id !== device.id && row.status !== 'revoked')
        .map(({ id, label, status, created_at: createdAt }) => ({ id, label, status, created_at: createdAt }));
    }
    return { body };
  }

  async function handle({ request, response, who, action, send }) {
    response.setHeader('X-Resource-Id', `device:${action}`);
    if (who.kind !== 'student') return send(response, 403, { error: 'DEVICE_FLOW_STUDENT_ONLY' });
    if (!ACTIONS.has(action)) return send(response, 404, { error: 'NOT_FOUND' });
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
    }
    if (!sameOrigin(request)) return send(response, 403, { error: 'CROSS_ORIGIN_FORBIDDEN' });
    const store = devices.forOwner(who.userId);
    const input = readBody(request);
    const fail = (error) => {
      console.error(`device ${action} failed`, error?.code ?? 'unknown');
      return send(response, 502, { error: 'DEVICE_STORE_FAILED' });
    };
    const respondWith = async (device) => {
      const out = await view(who.userId, device);
      return out.error ? fail(out.error) : send(response, 200, out.body);
    };

    const found = await lookup(who.userId, request);
    if (found.error) return fail(found.error);
    let device = found.device;

    if (action === 'status') return respondWith(device);

    if (action === 'request') {
      if (device && device.status !== 'revoked') return respondWith(device);
      const { data: list, error } = await store.list();
      if (error) return fail(error);
      if ((list ?? []).filter((row) => row.status === 'pending').length >= MAX_PENDING) {
        return send(response, 429, { error: 'TOO_MANY_PENDING_DEVICES' });
      }
      // 회수된 기기는 같은 비밀을 다시 쓰지 않고 새 비밀로 처음부터 요청합니다.
      const secret = device || !found.secret ? newDeviceSecret() : found.secret;
      const created = await store.create({ secretHash: deviceSecretHash(secret), label: cleanLabel(input.label) });
      if (created.error) return fail(created.error);
      response.setHeader('Set-Cookie', deviceCookieHeader(secret));
      return respondWith(created.data);
    }

    if (action === 'approve') {
      if (!device || device.status !== 'pending') return send(response, 409, { error: 'NO_PENDING_DEVICE' });
      const { data: list, error } = await store.list();
      if (error) return fail(error);
      if ((list ?? []).some((row) => row.status === 'approved')) {
        return send(response, 403, { error: 'APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED',
          message: '이미 승인된 기기가 있습니다. 승인된 기기에서 이 기기를 승인해 주세요.' });
      }
      if (!(await confirmPassword(who.userId, input.password))) {
        console.warn('device approve denied: password_not_confirmed');
        return send(response, 401, { error: 'PASSWORD_NOT_CONFIRMED', message: '비밀번호가 맞지 않습니다.' });
      }
      const updated = await store.setStatus(device.id, 'approved');
      if (updated.error || !updated.data) return fail(updated.error);
      device = updated.data;
      return respondWith(device);
    }

    // decide / revoke: 승인된 기기가 서명한 요청만 받습니다.
    if (!device || device.status !== 'approved') {
      return send(response, 403, { error: 'DEVICE_NOT_APPROVED', state: device?.status ?? 'none' });
    }
    const checked = verifySignature({
      header: request.headers[SIGNATURE_HEADER], serverSecret, userId: who.userId, deviceId: device.id,
      method: 'POST', path: `/api/devices/${action}`, body: input, nonces,
    });
    if (!checked.ok) return send(response, 401, { error: checked.code });
    const target = typeof input.id === 'string' && UUID.test(input.id) ? input.id.toLowerCase() : null;
    if (!target || target === device.id) return send(response, 400, { error: 'INVALID_DEVICE_ID' });
    const { data: list, error } = await store.list();
    if (error) return fail(error);
    const row = (list ?? []).find((item) => item.id === target);
    if (!row) return send(response, 404, { error: 'NOT_FOUND' });
    if (action === 'decide') {
      if (row.status !== 'pending') return send(response, 409, { error: 'NOT_PENDING' });
      const decision = input.decision === 'approve' ? 'approved' : input.decision === 'deny' ? 'revoked' : null;
      if (!decision) return send(response, 400, { error: 'INVALID_DECISION' });
      const updated = await store.setStatus(target, decision);
      if (updated.error || !updated.data) return fail(updated.error);
    } else {
      const updated = await store.setStatus(target, 'revoked');
      if (updated.error || !updated.data) return fail(updated.error);
    }
    return respondWith(device);
  }

  return Object.freeze({ gate, handle });
}
