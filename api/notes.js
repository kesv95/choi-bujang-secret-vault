import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { createNotesStore } from '../src/notes-store.mjs';

// 3단계: 로그인한 사용자의 가상 메모 CRUD 서버 함수입니다.
// - 서버가 Authorization 토큰을 직접 검증합니다(src/verify-login.mjs).
// - 서버 전용 키는 환경변수에서만 읽고, 응답·로그에 넣지 않습니다.
// 4단계: 모든 읽기·수정·삭제는 DB의 owner_id가 검증된 사용자 ID와 같은 행에만 적용합니다.
// 남의 메모는 "없는 메모"와 똑같이 404로 답해 존재 여부도 알려 주지 않습니다.
// URL·본문의 owner_id는 믿지 않습니다. 추가할 때는 항상 검증된 ID를 owner_id로 저장합니다.
// 8단계: 이 함수가 다루는 자원은 메모 구역뿐입니다(자원 ID: memo:collection, memo:item). 요청 본문·화면 메뉴의
// role 같은 값은 읽지 않고, 접근은 검증된 토큰의 사용자 ID와 DB에 저장된 owner_id 대조로만 정합니다.
// 거부한 이유는 짧은 코드만 서버 로그에 남깁니다(토큰·메모 내용은 남기지 않습니다).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
let cached;

function runtime() {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('missing_env');
  const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  cached = {
    verify: createLoginVerifier({ config, supabaseSecretKey: key }),
    store: createNotesStore(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })),
  };
  return cached;
}

const send = (response, status, body) => response.status(status).json(body);
const logDeny = (reason) => console.warn(`notes denied: ${reason}`);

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

export default async function handler(request, response) {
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
  const notes = rt.store.forOwner(who.userId);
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
      return error ? fail(error) : send(response, 201, { id: noteId });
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
    return data ? send(response, 200, data) : send(response, 404, { error: 'NOT_FOUND' });
  }
  if (request.method === 'DELETE') {
    const { data, error } = await notes.remove(id);
    if (error) return fail(error);
    if (!data?.length) logDeny('not_owner_or_missing');
    return data?.length ? send(response, 200, { id }) : send(response, 404, { error: 'NOT_FOUND' });
  }
  response.setHeader('Allow', 'GET, PUT, DELETE');
  return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
}
