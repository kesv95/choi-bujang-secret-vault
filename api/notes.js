import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';

// 3단계: 로그인한 사용자의 가상 메모 CRUD 서버 함수입니다.
// - 서버가 Authorization 토큰을 직접 검증합니다(src/verify-login.mjs).
// - 서버 전용 키는 환경변수에서만 읽고, 응답·로그에 넣지 않습니다.
// - 주의: 아직 소유자 검사는 하지 않습니다. 로그인한 B가 A의 메모 ID를 알면 /:id 경로로 접근할 수
//   있습니다. 이 허점은 4단계에서 고칩니다(README 참고).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const COLUMNS = 'id,title,body';
let cached;

function runtime() {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('missing_env');
  const config = JSON.parse(readFileSync(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  cached = {
    verify: createLoginVerifier({ config, supabaseSecretKey: key }),
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
  return cached;
}

const send = (response, status, body) => response.status(status).json(body);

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
  const id = typeof request.query?.id === 'string' ? request.query.id : null;
  if (id !== null && !UUID.test(id)) return send(response, 404, { error: 'NOT_FOUND' });
  const fail = (error) => {
    console.error('notes store failed', error?.code ?? 'unknown');
    return send(response, 502, { error: 'NOTES_STORE_FAILED' });
  };

  if (id === null) {
    if (request.method === 'GET') {
      const { data, error } = await rt.db.from('notes').select(COLUMNS)
        .eq('owner_id', who.userId).order('created_at', { ascending: true });
      return error ? fail(error) : send(response, 200, data);
    }
    if (request.method === 'POST') {
      const input = readBody(request);
      const fields = input && checkFields(input, { requireTitle: true });
      if (!fields || (input.id !== undefined && !UUID.test(String(input.id)))) {
        return send(response, 400, { error: 'INVALID_NOTE' });
      }
      const noteId = input.id !== undefined ? String(input.id).toLowerCase() : randomUUID();
      const { error } = await rt.db.from('notes')
        .insert({ id: noteId, owner_id: who.userId, title: fields.title, body: fields.body ?? '' });
      if (error?.code === '23505') return send(response, 409, { error: 'NOTE_EXISTS' });
      return error ? fail(error) : send(response, 201, { id: noteId });
    }
    response.setHeader('Allow', 'GET, POST');
    return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  if (request.method === 'GET') {
    const { data, error } = await rt.db.from('notes').select(COLUMNS).eq('id', id).maybeSingle();
    if (error) return fail(error);
    return data ? send(response, 200, data) : send(response, 404, { error: 'NOT_FOUND' });
  }
  if (request.method === 'PUT') {
    const input = readBody(request);
    const fields = input && checkFields(input, { requireTitle: false });
    if (!fields || !Object.keys(fields).length) return send(response, 400, { error: 'INVALID_NOTE' });
    const { data, error } = await rt.db.from('notes')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', id).select(COLUMNS).maybeSingle();
    if (error) return fail(error);
    return data ? send(response, 200, data) : send(response, 404, { error: 'NOT_FOUND' });
  }
  if (request.method === 'DELETE') {
    const { data, error } = await rt.db.from('notes').delete().eq('id', id).select('id');
    if (error) return fail(error);
    return data?.length ? send(response, 200, { id }) : send(response, 404, { error: 'NOT_FOUND' });
  }
  response.setHeader('Allow', 'GET, PUT, DELETE');
  return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
}
