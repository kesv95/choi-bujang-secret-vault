// 5단계: 로그인·로그아웃을 서버 한곳으로 모읍니다. 브라우저는 Supabase를 직접 부르지 않고,
// 이 함수가 Supabase Auth를 대신 호출합니다. 그래서 화면 코드에는 Supabase 공개 키가 없습니다.
// - access token은 응답 본문으로만 주고(브라우저 메모리에만 보관), refresh token은 JS가 읽을 수 없는
//   HttpOnly·Secure·SameSite=Strict 쿠키(Path=/api/auth)로만 보관합니다.
// - 공개 키는 환경변수 SUPABASE_PUBLISHABLE_KEY에서 읽습니다(비밀값은 아니지만 코드에 두지 않습니다).
const COOKIE = 'aleph_rt';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const send = (response, status, body) => response.status(status).json(body);

function readCookie(request, name) {
  for (const part of String(request.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try { return decodeURIComponent(rest.join('=')); } catch { return null; }
    }
  }
  return null;
}

function setRefreshCookie(response, token) {
  const value = token ? encodeURIComponent(token) : '';
  const age = token ? COOKIE_MAX_AGE : 0;
  response.setHeader('Set-Cookie',
    `${COOKIE}=${value}; Path=/api/auth; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`);
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; } catch { return false; }
}

async function supabaseAuth(path, { body, bearer } = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('missing_env');
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const upstream = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST', headers, body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  let data = null;
  try { data = await upstream.json(); } catch { /* 본문 없음 */ }
  return { ok: upstream.ok, status: upstream.status, data };
}

function sessionBody(data) {
  return { access_token: data.access_token, expires_in: data.expires_in, email: data.user?.email ?? null };
}

function failure(result, fallbackError) {
  const code = result.data?.error_code ?? result.data?.code ?? '';
  const status = result.status === 429 ? 429 : result.status >= 500 ? 502 : result.status === 400 || result.status === 422 ? 400 : 401;
  let message = result.data?.msg ?? result.data?.error_description ?? result.data?.message ?? '요청을 처리하지 못했습니다.';
  if (code === 'invalid_credentials') message = '이메일 또는 비밀번호가 맞지 않습니다.';
  if (code === 'email_not_confirmed') message = '이메일 확인이 아직 끝나지 않았습니다. 메일의 확인 링크를 눌러 주세요.';
  return { status, body: { error: fallbackError, message: String(message).slice(0, 200) } };
}

function credentials(request) {
  const input = request.body && typeof request.body === 'object' ? request.body : null;
  if (!input || typeof input.email !== 'string' || typeof input.password !== 'string'
      || !input.email.trim() || input.email.length > 254 || !input.password || input.password.length > 256) return null;
  return { email: input.email.trim(), password: input.password };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    return send(response, 405, { error: 'METHOD_NOT_ALLOWED' });
  }
  if (!sameOrigin(request)) return send(response, 403, { error: 'CROSS_ORIGIN_FORBIDDEN' });
  const action = typeof request.query?.action === 'string' ? request.query.action : '';
  try {
    if (action === 'login' || action === 'signup') {
      const body = credentials(request);
      if (!body) return send(response, 400, { error: 'INVALID_CREDENTIALS_INPUT', message: '이메일과 비밀번호를 확인해 주세요.' });
      const result = action === 'login'
        ? await supabaseAuth('token?grant_type=password', { body })
        : await supabaseAuth('signup', { body });
      if (!result.ok) {
        const f = failure(result, action === 'login' ? 'LOGIN_FAILED' : 'SIGNUP_FAILED');
        return send(response, f.status, f.body);
      }
      if (!result.data?.access_token || !result.data?.refresh_token) {
        return send(response, 200, { confirmation_required: true });
      }
      setRefreshCookie(response, result.data.refresh_token);
      return send(response, 200, sessionBody(result.data));
    }
    if (action === 'refresh') {
      const refreshToken = readCookie(request, COOKIE);
      if (!refreshToken) return send(response, 401, { error: 'NO_SESSION' });
      const result = await supabaseAuth('token?grant_type=refresh_token', { body: { refresh_token: refreshToken } });
      if (!result.ok || !result.data?.access_token || !result.data?.refresh_token) {
        setRefreshCookie(response, null);
        return send(response, 401, { error: 'SESSION_EXPIRED' });
      }
      setRefreshCookie(response, result.data.refresh_token);
      return send(response, 200, sessionBody(result.data));
    }
    if (action === 'logout') {
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/u.exec(request.headers.authorization ?? '');
      if (match) await supabaseAuth('logout?scope=local', { bearer: match[1] }).catch(() => null);
      setRefreshCookie(response, null);
      return send(response, 200, { ok: true });
    }
    return send(response, 404, { error: 'NOT_FOUND' });
  } catch (error) {
    console.error('auth proxy failed', error?.message === 'missing_env' ? 'missing_env' : 'upstream');
    return send(response, 502, { error: 'AUTH_UPSTREAM_FAILED', message: '로그인 서버에 연결하지 못했습니다.' });
  }
}
