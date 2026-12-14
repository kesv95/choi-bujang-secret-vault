import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { createNotesStore, contentHash } from '../src/notes-store.mjs';
import { createDevicesStore } from '../src/devices-store.mjs';
import { createDeviceService } from '../src/device-routes.mjs';
import { buildOpsSummary, policyStatus } from '../src/ops-summary.mjs';

// 3단계: 로그인한 사용자의 가상 메모 CRUD 서버 함수입니다.
// - 서버가 Authorization 토큰을 직접 검증합니다(src/verify-login.mjs).
// - 서버 전용 키는 환경변수에서만 읽고, 응답·로그에 넣지 않습니다.
// 4단계: 모든 읽기·수정·삭제는 DB의 owner_id가 검증된 사용자 ID와 같은 행에만 적용합니다.
// 남의 메모는 "없는 메모"와 똑같이 404로 답해 존재 여부도 알려 주지 않습니다.
// URL·본문의 owner_id는 믿지 않습니다. 추가할 때는 항상 검증된 ID를 owner_id로 저장합니다.
// 8단계: 이 함수가 다루는 자원은 메모 구역뿐입니다(자원 ID: memo:collection, memo:item). 요청 본문·화면 메뉴의
// role 같은 값은 읽지 않고, 접근은 검증된 토큰의 사용자 ID와 DB에 저장된 owner_id 대조로만 정합니다.
// 거부한 이유는 짧은 코드만 서버 로그에 남깁니다(토큰·메모 내용은 남기지 않습니다).
// 11단계: 로그인한 학생(브라우저)의 메모 요청은 서버가 승인한 기기의 쿠키와 그 기기가 서명한 요청(method·경로·본문 지문)이
// 모두 있어야 열립니다. 기기 승인 흐름은 /api/devices/:action(같은 함수의 ?device=)이 맡습니다(src/device-routes.mjs).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
let cached;

function runtime() {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('missing_env');
  const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  cached = {
    verify: createLoginVerifier({ config, supabaseSecretKey: key }),
    store: createNotesStore(db),
    deviceStore: createDevicesStore(db),
    devices: createDeviceService({
      devices: createDevicesStore(db), db, serverSecret: key, supabaseUrl: url,
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    }),
  };
  return cached;
}

const send = (response, status, body) => response.status(status).json(body);
const logDeny = (reason) => console.warn(`notes denied: ${reason}`);
// 10단계: 사본·감사 기록은 있으면 좋은 부가 동작이라, 실패해도 메모 요청 자체를 막지 않고 오류 코드만 로그에 남깁니다.
const safely = async (label, work) => {
  try {
    const result = await work();
    if (result?.error) console.error(`notes ${label} failed`, result.error.code ?? 'unknown');
  } catch {
    console.error(`notes ${label} failed`, 'exception');
  }
};

function readBody(request) {
  const raw = request.body;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* 아래에서 400으로 처리합니다. */ }
  }
  return null;
}

function checkFields(input, { requireTitle }) {
  const out = {};
  if (input.title !== undefined || requireTitle) {
    if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200) return null;
    out.title = input.title.trim();
  }
  if (input.body !== undefined) {
    if (typeof input.body !== 'string' || input.body.length > 5000) return null;
    out.body = input.body;
  }
  return out;
}

// 10단계: 한 건 백업(POST /api/notes/backup)과 한 건 복원(POST /api/notes/restore). 둘 다 로그인한 사용자의 자기 메모만 다룹니다.
// 복원은 만든 시점의 검증된 사본과 해시가 맞을 때만 그 메모 한 건을 되돌리고, 다른 메모와 감사 기록은 건드리지 않습니다.
async function handleAction({ request, response, notes, who, action }) {
  response.setHeader('X-Resource-Id', `memo:${action}`);
  if (action !== 'backup' && action !== 'restore') return send(response, 404, { error: 'NOT_FOUND' });
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
  }
  const input = readBody(request) ?? {};
  if (input.owner_id !== undefined && input.owner_id !== who.userId) {
    logDeny('owner_change');
    return send(response, 403, { error: 'OWNER_CHANGE_FORBIDDEN', message: '소유자는 바꿀 수 없습니다.' });
  }
  let target = input.id ?? input.noteId ?? input.note_id;
  if (target === undefined && action === 'restore') {
    // 대상을 안 적으면, 내 사본이 정확히 한 건일 때만 그 메모로 봅니다.
    const { data, error } = await notes.listBackups();
    if (!error && Array.isArray(data) && data.length === 1) target = data[0].note_id;
  }
  if (typeof target !== 'string' || !UUID.test(target)) return send(response, 400, { error: 'INVALID_NOTE_ID' });
  target = target.toLowerCase();
  const fail = (error) => {
    console.error(`notes ${action} failed`, error?.code ?? 'unknown');
    return send(response, 502, { error: 'NOTES_STORE_FAILED' });
  };

  if (action === 'backup') {
    const { data, error } = await notes.get(target);
    if (error) return fail(error);
    if (!data) {
      logDeny('not_owner_or_missing');
      return send(response, 404, { error: 'NOT_FOUND' });
    }
    const saved = await notes.saveBackup({ id: target, title: data.title, body: data.body });
    if (saved.error) return fail(saved.error);
    const hash = contentHash({ id: target, owner_id: who.userId, title: data.title, body: data.body });
    await safely('audit', () => notes.record('backup_taken', target, { content_sha256: hash }));
    return send(response, 200, { backed_up: true, id: target, owner_id: who.userId, content_sha256: hash });
  }

  const result = await notes.restore(target);
  if (result.error) {
    if (result.error.code === '23505') {
      logDeny('restore_id_in_use');
      await safely('audit', () => notes.record('restore_refused', target, { reason: 'id_in_use' }));
      return send(response, 409, { error: 'NOTE_ID_IN_USE' });
    }
    return fail(result.error);
  }
  if (result.status === 'no_backup') {
    logDeny('restore_no_backup');
    await safely('audit', () => notes.record('restore_refused', target, { reason: 'no_backup' }));
    return send(response, 404, { error: 'NO_BACKUP' });
  }
  if (result.status === 'backup_corrupt') {
    logDeny('restore_backup_corrupt');
    await safely('audit', () => notes.record('restore_refused', target, { reason: 'backup_corrupt' }));
    return send(response, 409, { error: 'BACKUP_CORRUPT' });
  }
  if (result.status === 'restore_mismatch') {
    logDeny('restore_mismatch');
    await safely('audit', () => notes.record('restore_refused', target, { reason: 'restore_mismatch', after_sha256: result.after_sha256 }));
    return send(response, 409, { error: 'RESTORE_MISMATCH' });
  }
  await safely('audit', () => notes.record('restore_applied', target, {
    status: result.status, before_sha256: result.before_sha256 ?? null, after_sha256: result.content_sha256 }));
  return send(response, 200, {
    restored: result.status === 'restored',
    changed: result.status === 'restored',
    id: result.id,
    owner_id: result.owner_id,
    content_sha256: result.content_sha256,
    backup_taken_at: result.taken_at,
    verified: { id: true, owner_id: true, content_sha256: true },
  });
}

// 12단계: 탈환 작전실 요약(GET /api/ops/summary). 승인된 기기의 서명된 요청만 받고, 내 계정의 기록만 셉니다.
async function handleOps({ request, response, rt, who, requestId, action }) {
  response.setHeader('X-Resource-Id', `ops:${action}`);
  if (action !== 'summary') return send(response, 404, { error: 'NOT_FOUND' });
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
  }
  try {
    const notes = rt.store.forOwner(who.userId);
    const [devices, backups, auditRows] = await Promise.all([
      rt.deviceStore.forOwner(who.userId).list(), notes.listBackups(), notes.listAuditEvents()]);
    for (const part of [devices, backups, auditRows]) if (part.error) throw new Error(part.error.code ?? 'store');
    let policy;
    try {
      // 파일 경로를 글자 그대로 적어야 Vercel 이 이 파일들을 서버 함수에 함께 넣습니다.
      policy = policyStatus({
        verified: JSON.parse(readFileSync(new URL('../policy/verified-policy.json', import.meta.url), 'utf8')),
        config: JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8')),
        schemaSql: readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'),
      });
    } catch {
      policy = { source: 'live_server_read', snapshotOk: false, reason: '정책 파일을 읽지 못했습니다.' };
    }
    const summary = await buildOpsSummary({
      devices: devices.data ?? [], backupCount: (backups.data ?? []).length,
      audit: auditRows.data ?? [], auditTruncated: (auditRows.data ?? []).length >= 1000, policy, requestId });
    return send(response, 200, summary);
  } catch (error) {
    console.error('ops summary failed', error?.message ?? 'unknown');
    return send(response, 502, { error: 'OPS_SUMMARY_FAILED' });
  }
}

export default async function handler(request, response) {
  // 12단계: 요청 ID를 응답 머리글로 돌려줘서, 시험 기록(docs/VERIFICATION_MATRIX.md)과 서버 로그를 이어 볼 수 있게 합니다.
  const requestId = String(request.headers['x-vercel-id'] ?? randomUUID()).slice(0, 80);
  response.setHeader('X-Request-Id', requestId);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  let rt;
  try {
    rt = runtime();
  } catch (error) {
    console.error('notes runtime init failed', error.message);
    return send(response, 500, { error: 'SERVER_NOT_CONFIGURED' });
  }
  const who = await rt.verify(request.headers.authorization);
  if (!who) {
    response.setHeader('WWW-Authenticate', 'Bearer');
    return send(response, 401, { error: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' });
  }
  const deviceAction = typeof request.query?.device === 'string' ? request.query.device : null;
  if (deviceAction !== null) return rt.devices.handle({ request, response, who, action: deviceAction, send });
  const opsAction = typeof request.query?.ops === 'string' ? request.query.ops : null;
  const action = typeof request.query?.action === 'string' ? request.query.action : null;
  if (who.kind === 'student') {
    // 11단계: 승인된 기기 + 서명. 서명에는 서버가 실제로 받은 경로(라우트에서 다시 만든 값)를 쓰므로,
    // 서명한 뒤 다른 메모 경로나 다른 동작으로 바꿔 보내면 계산이 맞지 않습니다.
    const queryId = typeof request.query?.id === 'string' ? request.query.id : null;
    const signedPath = opsAction !== null ? `/api/ops/${opsAction}` : action !== null ? `/api/notes/${action}` : queryId !== null ? `/api/notes/${queryId}` : '/api/notes';
    const gated = await rt.devices.gate({ request, who, method: request.method, path: signedPath, body: request.body });
    if (!gated.ok) {
      logDeny(`device_gate_${gated.error.toLowerCase()}`);
      response.setHeader('X-Resource-Id', 'device:gate');
      if (gated.status === 401) response.setHeader('WWW-Authenticate', 'Bearer');
      return send(response, gated.status, gated.state ? { error: gated.error, state: gated.state } : { error: gated.error });
    }
  }
  if (opsAction !== null) {
    if (who.kind !== 'student') return send(response, 403, { error: 'OPS_STUDENT_ONLY' });
    return handleOps({ request, response, rt, who, requestId, action: opsAction });
  }
  const notes = rt.store.forOwner(who.userId);
  if (action !== null) return handleAction({ request, response, notes, who, action });
  const id = typeof request.query?.id === 'string' ? request.query.id : null;
  response.setHeader('X-Resource-Id', id === null ? 'memo:collection' : 'memo:item');
  if (id !== null && !UUID.test(id)) {
    logDeny('bad_note_id');
    return send(response, 404, { error: 'NOT_FOUND' });
  }
  const fail = (error) => {
    console.error('notes store failed', error?.code ?? 'unknown');
    return send(response, 502, { error: 'NOTES_STORE_FAILED' });
  };

  if (id === null) {
    if (request.method === 'GET') {
      const { data, error } = await notes.list();
      return error ? fail(error) : send(response, 200, data);
    }
    if (request.method === 'POST') {
      const input = readBody(request);
      const fields = input && checkFields(input, { requireTitle: true });
      if (!fields || (input.id !== undefined && !UUID.test(String(input.id)))) {
        return send(response, 400, { error: 'INVALID_NOTE' });
      }
      const noteId = input.id !== undefined ? String(input.id).toLowerCase() : randomUUID();
      const { error } = await notes.create({ id: noteId, title: fields.title, body: fields.body ?? '' });
      if (error?.code === '23505') return send(response, 409, { error: 'NOTE_EXISTS' });
      if (error) return fail(error);
      // 10단계: 만든 시점의 내용을 검증된 사본으로 남깁니다. 이 사본이 복원의 기준입니다.
      await safely('backup', () => notes.saveBackup({ id: noteId, title: fields.title, body: fields.body ?? '' }));
      await safely('audit', () => notes.record('note_created', noteId, {
        content_sha256: contentHash({ id: noteId, owner_id: who.userId, title: fields.title, body: fields.body ?? '' }) }));
      return send(response, 201, { id: noteId });
    }
    response.setHeader('Allow', 'GET, POST');
    return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  if (request.method === 'GET') {
    const { data, error } = await notes.get(id);
    if (error) return fail(error);
    if (!data) logDeny('not_owner_or_missing');
    return data ? send(response, 200, data) : send(response, 404, { error: 'NOT_FOUND' });
  }
  if (request.method === 'PUT') {
    const input = readBody(request);
    // 소유자 변경 시도는 거부합니다(본문의 owner_id는 자기 ID와 같을 때만 무시하고 넘어갑니다).
    if (input && input.owner_id !== undefined && input.owner_id !== who.userId) {
      logDeny('owner_change');
      return send(response, 403, { error: 'OWNER_CHANGE_FORBIDDEN', message: '소유자는 바꿀 수 없습니다.' });
    }
    const fields = input && checkFields(input, { requireTitle: false });
    if (!fields || !Object.keys(fields).length) return send(response, 400, { error: 'INVALID_NOTE' });
    const { data, error } = await notes.update(id, fields);
    if (error) return fail(error);
    if (!data) logDeny('not_owner_or_missing');
    if (data) {
      await safely('audit', () => notes.record('note_updated', id, {
        content_sha256: contentHash({ id, owner_id: who.userId, title: data.title, body: data.body }) }));
    }
    return data ? send(response, 200, data) : send(response, 404, { error: 'NOT_FOUND' });
  }
  if (request.method === 'DELETE') {
    const { data, error } = await notes.remove(id);
    if (error) return fail(error);
    if (!data?.length) logDeny('not_owner_or_missing');
    if (data?.length) await safely('audit', () => notes.record('note_deleted', id));
    return data?.length ? send(response, 200, { id }) : send(response, 404, { error: 'NOT_FOUND' });
  }
  response.setHeader('Allow', 'GET, PUT, DELETE');
  return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
}
