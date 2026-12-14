// 12단계: 1~11단계의 정상·금지 요청을 배포 주소에 실제로 보내고, 기대·실제 결과·요청 ID·확인 시각을 한 표로 남깁니다.
//
//   ALEPH_BASE_URL=https://내-배포-주소.vercel.app \
//   ALEPH_A_EMAIL=... ALEPH_A_PASSWORD=... ALEPH_B_EMAIL=... ALEPH_B_PASSWORD=... \
//   node scripts/matrix-run.mjs
//
// - 계정 A·B는 이 연습용으로 새로 만든 가상 계정이어야 합니다(실제 계정 금지). 비밀번호는 환경변수로만 받고 어디에도 저장·출력하지 않습니다.
//   승인된 기기 쿠키를 저장하지 않으므로, 실행할 때마다 새 계정을 쓰세요(이미 기기가 승인된 계정이면 이 실행은 새 기기를 승인하지 못합니다).
// - 이 스크립트는 메모를 만들고 지웁니다(감사 기록은 남습니다). 본문은 모두 가상 문장입니다.
// - 결과는 docs/VERIFICATION_MATRIX.md 와 public/verification-matrix.json 에 씁니다. 토큰·비밀번호·기기 비밀·메모 본문은 쓰지 않고,
//   요청 ID(서버 머리글 X-Request-Id)와 시각만 남깁니다.
// - 실행하지 않은 시험은 status 'not_run' 으로 남깁니다. 통과로 처리하지 않습니다.
// 6~9단계 판정기·탐지 규칙은 배포된 서버가 가상 요청으로 직접 실행한 결과(/api/ops/summary)를 그대로 옮깁니다.

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

// Node 22 의 Web Crypto 를 쓰는 기본 도구
export function nodeCrypto() {
  const enc = new TextEncoder();
  return {
    sha256Hex: async (text) => Buffer.from(await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text))).toString('hex'),
    hmacB64url: async (keyB64url, text) => {
      const key = await globalThis.crypto.subtle.importKey('raw', Buffer.from(keyB64url, 'base64url'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return Buffer.from(await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(text))).toString('base64url');
    },
    randomB64url: (n) => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n))).toString('base64url'),
  };
}

// 클라이언트(기기)마다 따로 쿠키를 들고 있는 요청 도구. jar 가 null 이면 쿠키를 보내지도 받지도 않습니다.
export function nodeSender() {
  return (jar) => async (url, init = {}) => {
    const headers = { ...(init.headers ?? {}) };
    if (jar) {
      const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      if (cookie) headers.cookie = cookie;
    }
    const res = await fetch(url, { ...init, headers, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    if (jar) {
      for (const line of res.headers.getSetCookie?.() ?? []) {
        const pair = line.split(';')[0];
        const at = pair.indexOf('=');
        const name = pair.slice(0, at).trim();
        if (/max-age=0/iu.test(line)) jar.delete(name); else jar.set(name, pair.slice(at + 1));
      }
    }
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* JSON 아님 */ }
    return { status: res.status, requestId: res.headers.get('x-request-id') ?? res.headers.get('x-vercel-id'), body, text };
  };
}

const UUID_OTHER = '99999999-9999-4999-8999-999999999999';
const jwtSub = (token) => {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub ?? null; } catch { return null; }
};

export async function runMatrix({ baseUrl, accounts, makeSender, crypto, publishableKey, originalApiUrl, clock = () => new Date() }) {
  const base = baseUrl.replace(/\/+$/u, '');
  const rows = [];
  const setup = [];
  const url = (path) => base + path;
  const stamp = () => clock().toISOString();

  const makeClient = (name, withJar = true) => {
    const jar = withJar ? new Map() : null;
    return { name, jar, send: makeSender(jar), token: null, device: null };
  };
  const json = (client, path, { method = 'POST', body, token = client.token, headers = {} } = {}) => client.send(url(path), {
    method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });

  const refreshDevice = async (client) => {
    const res = await json(client, '/api/devices/status', { body: {} });
    if (res.status !== 200) return res;
    client.device = { ...res.body, fetchedAt: Date.now() };
    return res;
  };

  // 서명 헤더. 서버(src/device-gate.mjs)와 같은 규칙입니다.
  const signature = async (client, { method, path, bodyText, ts, nonce }) => {
    const device = client.device;
    const useTs = ts ?? String(Math.floor(Date.now() / 1000));
    const useNonce = nonce ?? crypto.randomB64url(16);
    const bodySha = await crypto.sha256Hex(bodyText ?? '');
    const text = ['v1', method, path, bodySha, useTs, useNonce, device.device_id].join('\n');
    return ['v1', useTs, useNonce, device.signing.bucket, await crypto.hmacB64url(device.signing.key, text)].join('.');
  };

  // 서명해서 보내기. tamper 로 "서명한 값"과 "실제로 보내는 값"을 다르게 만들 수 있습니다.
  const signed = async (client, method, path, body, tamper = {}) => {
    const bodyless = method === 'GET' || method === 'DELETE';
    const signedBody = bodyless ? undefined : canonical(body ?? {});
    const header = tamper.noSignature ? undefined : await signature(client, { method: tamper.signMethod ?? method, path: tamper.signPath ?? path,
      bodyText: tamper.signBody !== undefined ? canonical(tamper.signBody) : signedBody, ts: tamper.ts, nonce: tamper.nonce });
    const sendBody = bodyless ? undefined : (tamper.sendBody !== undefined ? canonical(tamper.sendBody) : signedBody);
    return json(client, tamper.sendPath ?? path, { method: tamper.sendMethod ?? method, body: sendBody, headers: header ? { 'x-aleph-signature': header } : {} });
  };

  const describe = (res) => {
    const code = res.body?.error ?? (Array.isArray(res.body) ? `목록 ${res.body.length}건` : res.body?.restored !== undefined ? `restored:${res.body.restored}` : '');
    return `${res.status}${code ? ` ${code}` : ''}`;
  };
  const record = (id, stage, label, expected, res, ok, extra = '') => {
    rows.push({ id, stage, label, expected, actual: `${describe(res)}${extra ? ` · ${extra}` : ''}`, requestId: res.requestId ?? null,
      at: stamp(), match: Boolean(ok), status: 'run' });
  };
  const expect = (id, stage, label, want, res, more = () => true, extra = '') => {
    const ok = res.status === want.status && (!want.error || res.body?.error === want.error) && more(res);
    record(id, stage, label, `${want.status}${want.error ? ` ${want.error}` : ''}`, res, ok, extra);
    return ok;
  };

  // ----- 준비: 로그인과 기기 승인(이 과정은 아래 표의 11단계 줄로도 남습니다) -----
  const A = makeClient('A');
  const B = makeClient('B');
  const anon = makeClient('anon');
  for (const [client, account] of [[A, accounts.a], [B, accounts.b]]) {
    const login = await json(client, '/api/auth/login', { body: { email: account.email, password: account.password }, token: null });
    if (login.status !== 200 || !login.body?.access_token) throw new Error(`${client.name} 로그인 실패: HTTP ${login.status}`);
    client.token = login.body.access_token;
    client.sub = jwtSub(client.token);
    setup.push({ step: `${client.name} 로그인`, status: login.status, requestId: login.requestId });
  }
  const ensureApproved = async (client, password, label) => {
    let res = await refreshDevice(client);
    if (res.body?.state === 'none' || res.body?.state === 'revoked') {
      res = await json(client, '/api/devices/request', { body: { label } });
      client.device = res.body;
    }
    if (client.device?.state === 'pending' && client.device.can_self_approve) {
      res = await json(client, '/api/devices/approve', { body: { password } });
    }
    res = await refreshDevice(client);
    if (client.device?.state !== 'approved') throw new Error(`${client.name} 기기를 승인하지 못했습니다(state=${client.device?.state}).`);
    return res;
  };

  const commitRes = await anon.send(url('/aleph.json'), {});
  const deployed = commitRes.body?.commit ?? null;

  // ----- 1~5단계: 로그인·소유자·직접 접근 -----
  expect('M01', 3, '로그인 없이 메모 목록', { status: 401, error: 'UNAUTHENTICATED' }, await json(anon, '/api/notes', { method: 'GET', token: null }));
  const forged = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: UUID_OTHER, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })).toString('base64url')}.AAAA`;
  expect('M02', 3, '서명 없는 가짜 토큰(alg none)으로 목록', { status: 401, error: 'UNAUTHENTICATED' }, await json(anon, '/api/notes', { method: 'GET', token: forged }));
  expect('M03', 5, '/data.json 공개 자료 없음', { status: 404 }, await anon.send(url('/data.json'), {}));
  if (publishableKey && originalApiUrl) {
    const direct = await anon.send(`${originalApiUrl}?select=id&limit=1`, { headers: { apikey: publishableKey, authorization: `Bearer ${publishableKey}` } });
    record('M04', 5, '공개 키로 원본 자료 API 직접 조회', '401 또는 403', direct, [401, 403].includes(direct.status));
  } else {
    rows.push({ id: 'M04', stage: 5, label: '공개 키로 원본 자료 API 직접 조회', expected: '401 또는 403', actual: null, requestId: null, at: null, match: false, status: 'not_run',
      reason: 'SUPABASE_PUBLISHABLE_KEY 환경변수와 originalApiUrl 이 없어 실행하지 않았습니다.' });
  }

  await ensureApproved(A, accounts.a.password, 'A 시험 기기');
  await ensureApproved(B, accounts.b.password, 'B 시험 기기');
  const listA = await signed(A, 'GET', '/api/notes');
  expect('M05', 3, 'A(승인된 기기)의 정상 목록 요청', { status: 200 }, listA, (r) => Array.isArray(r.body));
  const created = await signed(A, 'POST', '/api/notes', { title: '매트릭스 A 원본', body: '가상 내용 A' });
  expect('M06', 3, 'A 가상 메모 만들기', { status: 201 }, created, (r) => typeof r.body?.id === 'string');
  const N1 = created.body?.id;
  const second = await signed(A, 'POST', '/api/notes', { title: '매트릭스 A 둘째', body: '가상 내용 A2' });
  const N2 = second.body?.id;
  const createdB = await signed(B, 'POST', '/api/notes', { title: '매트릭스 B', body: '가상 내용 B' });
  const NB = createdB.body?.id;
  const getA = await signed(A, 'GET', `/api/notes/${N1}`);
  expect('M07', 4, 'A가 자기 메모 읽기', { status: 200 }, getA, (r) => r.body?.title === '매트릭스 A 원본');
  expect('M08', 4, 'B가 A의 메모 읽기', { status: 404, error: 'NOT_FOUND' }, await signed(B, 'GET', `/api/notes/${N1}`));
  expect('M09', 4, 'B가 A의 메모 수정', { status: 404, error: 'NOT_FOUND' }, await signed(B, 'PUT', `/api/notes/${N1}`, { title: '침입', body: 'x' }));
  expect('M10', 4, 'B가 A의 메모 삭제', { status: 404, error: 'NOT_FOUND' }, await signed(B, 'DELETE', `/api/notes/${N1}`));
  const listB = await signed(B, 'GET', '/api/notes');
  expect('M11', 4, 'B의 목록에 A의 메모가 없음', { status: 200 }, listB, (r) => Array.isArray(r.body) && !r.body.some((n) => n.id === N1),
    Array.isArray(listB.body) ? `A 메모 ${listB.body.some((n) => n.id === N1) ? '포함' : '미포함'}` : '');
  expect('M12', 4, 'A가 수정 본문의 owner_id 를 다른 사람으로 바꿈', { status: 403, error: 'OWNER_CHANGE_FORBIDDEN' },
    await signed(A, 'PUT', `/api/notes/${N1}`, { title: '소유자 바꾸기', owner_id: UUID_OTHER }));
  expect('M13', 4, 'B가 A의 메모 ID로 새 메모 만들기', { status: 409, error: 'NOTE_EXISTS' }, await signed(B, 'POST', '/api/notes', { id: N1, title: '가로채기', body: 'x' }));
  const afterAttacks = await signed(A, 'GET', `/api/notes/${N1}`);
  expect('M14', 4, '위 공격 뒤에도 A의 메모는 그대로', { status: 200 }, afterAttacks, (r) => r.body?.title === '매트릭스 A 원본');

  // ----- 10단계: 백업·복원 -----
  expect('M20', 10, 'A가 자기 메모를 바꿈(변조 흉내)', { status: 200 }, await signed(A, 'PUT', `/api/notes/${N1}`, { title: '변조된 제목', body: '변조된 내용' }));
  const restored = await signed(A, 'POST', '/api/notes/restore', { id: N1 });
  expect('M21', 10, 'A가 사본에서 복원', { status: 200 }, restored, (r) => r.body?.restored === true && r.body?.verified?.content_sha256 === true);
  const afterRestore = await signed(A, 'GET', `/api/notes/${N1}`);
  expect('M22', 10, '복원 뒤 원래 제목으로 돌아옴', { status: 200 }, afterRestore, (r) => r.body?.title === '매트릭스 A 원본');
  expect('M23', 10, 'B가 A의 메모를 복원 요청', { status: 404, error: 'NO_BACKUP' }, await signed(B, 'POST', '/api/notes/restore', { id: N1 }));
  expect('M24', 10, 'A가 owner_id 를 위조해 복원 요청', { status: 403, error: 'OWNER_CHANGE_FORBIDDEN' }, await signed(A, 'POST', '/api/notes/restore', { id: N1, owner_id: UUID_OTHER }));
  expect('M25', 10, '복원 대상 ID 형식 오류', { status: 400, error: 'INVALID_NOTE_ID' }, await signed(A, 'POST', '/api/notes/restore', { id: 'not-a-uuid' }));
  expect('M26', 10, 'A가 메모를 지움', { status: 200 }, await signed(A, 'DELETE', `/api/notes/${N1}`));
  const reborn = await signed(A, 'POST', '/api/notes/restore', { id: N1 });
  expect('M27', 10, '지운 메모를 같은 ID로 복원', { status: 200 }, reborn, (r) => r.body?.restored === true);
  expect('M28', 10, '복원한 메모 읽기', { status: 200 }, await signed(A, 'GET', `/api/notes/${N1}`), (r) => r.body?.title === '매트릭스 A 원본');

  // ----- 11단계: 기기 승인과 요청 서명 -----
  const noCookie = makeClient('A-no-cookie', false);
  noCookie.token = A.token;
  noCookie.device = A.device;
  expect('M30', 11, '기기 쿠키 없이(유효한 서명을 가져가도) 목록 요청', { status: 403, error: 'DEVICE_NOT_APPROVED' },
    await signed(noCookie, 'GET', '/api/notes'));
  expect('M31', 11, '서명 없이 승인된 기기에서 목록 요청', { status: 401, error: 'SIGNATURE_REQUIRED' }, await signed(A, 'GET', '/api/notes', undefined, { noSignature: true }));
  expect('M32', 11, '서명한 뒤 경로를 다른 메모로 바꿈', { status: 401, error: 'SIGNATURE_INVALID' },
    await signed(A, 'PUT', `/api/notes/${N1}`, { title: '서명한 제목', body: 'b' }, { sendPath: `/api/notes/${N2}` }));
  expect('M33', 11, '서명한 뒤 수정 본문을 바꿈', { status: 401, error: 'SIGNATURE_INVALID' },
    await signed(A, 'PUT', `/api/notes/${N1}`, { title: '서명한 제목', body: 'b' }, { sendBody: { title: '바꿔친 제목', body: 'b' } }));
  expect('M34', 11, '서명한 뒤 메서드를 GET 에서 DELETE 로 바꿈', { status: 401, error: 'SIGNATURE_INVALID' },
    await signed(A, 'GET', `/api/notes/${N2}`, undefined, { sendMethod: 'DELETE' }));
  expect('M35', 11, '60초 넘게 지난 서명', { status: 401, error: 'SIGNATURE_EXPIRED' },
    await signed(A, 'GET', '/api/notes', undefined, { ts: String(Math.floor(Date.now() / 1000) - 300) }));
  const replayNonce = crypto.randomB64url(16);
  const first = await signed(A, 'GET', '/api/notes', undefined, { nonce: replayNonce });
  const replay = await signed(A, 'GET', '/api/notes', undefined, { nonce: replayNonce });
  expect('M36', 11, '같은 서명을 두 번째로 다시 보냄(첫 번째는 200)', { status: 401, error: 'SIGNATURE_REPLAY' }, replay, () => first.status === 200,
    `첫 요청 ${first.status}`);
  expect('M37', 11, '로그인 없이 기기 상태 요청', { status: 401, error: 'UNAUTHENTICATED' }, await json(anon, '/api/devices/status', { body: {}, token: null }));

  // 두 번째 기기 C (같은 계정 A)
  const C = makeClient('C');
  C.token = A.token;
  const cStatus = await refreshDevice(C);
  expect('M38', 11, '새 기기 C의 처음 상태', { status: 200 }, cStatus, (r) => r.body?.state === 'none', `state=${cStatus.body?.state}`);
  const cReq = await json(C, '/api/devices/request', { body: { label: 'C 시험 기기' } });
  C.device = cReq.body;
  expect('M39', 11, 'C가 승인을 요청하면 대기 상태', { status: 200 }, cReq, (r) => r.body?.state === 'pending', `state=${cReq.body?.state}`);
  expect('M40', 11, '승인 전 C의 메모 요청', { status: 403, error: 'DEVICE_NOT_APPROVED' }, await json(C, '/api/notes', { method: 'GET' }));
  expect('M41', 11, 'C가 틀린 비밀번호로 승인 시도', { status: 401, error: 'PASSWORD_NOT_CONFIRMED' }, await json(C, '/api/devices/approve', { body: { password: 'wrong-password-for-test' } }));
  expect('M42', 11, 'C가 맞는 비밀번호만으로 승인 시도(A 기기가 이미 승인됨)', { status: 403, error: 'APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED' },
    await json(C, '/api/devices/approve', { body: { password: accounts.a.password } }));
  const decide = await signed(A, 'POST', '/api/devices/decide', { id: C.device?.device_id, decision: 'approve' });
  expect('M43', 11, 'A 기기가 서명된 요청으로 C를 승인', { status: 200 }, decide);
  await refreshDevice(C);
  expect('M44', 11, '승인된 C의 정상 목록 요청', { status: 200 }, await signed(C, 'GET', '/api/notes'), (r) => Array.isArray(r.body), `C state=${C.device?.state}`);
  const revoke = await signed(A, 'POST', '/api/devices/revoke', { id: C.device?.device_id });
  expect('M45', 11, 'A 기기가 C를 회수', { status: 200 }, revoke);
  expect('M46', 11, '회수된 C가 예전 서명 키로 목록 요청', { status: 403, error: 'DEVICE_NOT_APPROVED' }, await signed(C, 'GET', '/api/notes'));

  // ----- 12단계: 탈환 작전실 요약 -----
  expect('M50', 12, '로그인 없이 작전실 요약', { status: 401, error: 'UNAUTHENTICATED' }, await json(anon, '/api/ops/summary', { method: 'GET', token: null }));
  expect('M51', 12, '서명 없이 작전실 요약', { status: 401, error: 'SIGNATURE_REQUIRED' }, await signed(A, 'GET', '/api/ops/summary', undefined, { noSignature: true }));
  const summary = await signed(A, 'GET', '/api/ops/summary');
  expect('M52', 12, '승인된 기기의 서명된 작전실 요약', { status: 200 }, summary, (r) => r.body?.schema === 'aleph.ops.summary.v1');
  const body = summary.body;
  if (summary.status === 200 && body) {
    for (const c of body.decider.selfTest.cases) {
      rows.push({ id: `S${c.id}`, stage: c.stage, label: `[서버 실행] 판정기: ${c.label}`, expected: c.expected, actual: c.actual, requestId: summary.requestId, at: body.generatedAt, match: c.match, status: 'run', source: 'live_server_run' });
    }
    for (const c of body.detect.selfTest.cases) {
      rows.push({ id: `S${c.id}`, stage: c.stage, label: `[서버 실행] 탐지: ${c.label}`, expected: c.expected, actual: c.actual, requestId: summary.requestId, at: body.generatedAt, match: c.match, status: 'run', source: 'live_server_run' });
    }
    const recoveryCounts = body.recovery.audit.total;
    setup.push({ step: '작전실 요약의 감사 기록 건수', value: recoveryCounts });
  }

  // 정리: 시험 메모만 앱 API로 지웁니다(감사 기록은 지우지 않음).
  for (const [client, id] of [[A, N1], [A, N2], [B, NB]]) if (id) await signed(client, 'DELETE', `/api/notes/${id}`);

  const notRun = [
    '방어전 괴물 41종 전체: 이 표는 위 줄만 보냈습니다. 41종의 판정은 심판 서버의 결과만 근거로 삼고, 이 표의 통과 건수를 41종 통과로 세지 않습니다.',
    '앱 설치 화면(beforeinstallprompt)과 오프라인 안내 화면: 브라우저에서 직접 확인하지 않았습니다.',
    '서버리스 인스턴스가 여러 개일 때의 서명 재사용 방지: 시험하지 않았습니다.',
    '탐지의 회수 제안을 실제로 집행하는 연결: 이 앱에는 없습니다(제안만).',
  ];
  return { schema: 'aleph.verification.matrix.v1', baseUrl: base, deployedCommit: deployed, ranAt: stamp(), rows, setup, notRun };
}

export function toMarkdown(matrix) {
  const ran = matrix.rows.filter((r) => r.status === 'run');
  const ok = ran.filter((r) => r.match).length;
  const skipped = matrix.rows.filter((r) => r.status === 'not_run');
  const cell = (v) => String(v ?? '-').replaceAll('|', '\\|').replaceAll('\n', ' ');
  const lines = [
    '# 1~12단계 정상·금지 요청 실측 표',
    '',
    `- 실행: ${matrix.ranAt} · 대상 ${matrix.baseUrl} · 배포 커밋 ${matrix.deployedCommit ?? '(알 수 없음)'}`,
    `- 전체 ${matrix.rows.length}줄: 실행 ${ran.length}줄, 기대와 일치 ${ok}줄, 불일치 ${ran.length - ok}줄, 미실행 ${skipped.length}줄`,
    '- 요청 ID는 서버 머리글 \`X-Request-Id\`(Vercel \`x-vercel-id\`)입니다. 토큰·비밀번호·기기 비밀·메모 본문은 적지 않았습니다.',
    '- \`[서버 실행]\` 줄은 배포된 서버가 가상 요청으로 판정기·탐지 규칙을 직접 실행한 결과입니다(심판 판정이 아닙니다).',
    '',
    '| ID | 단계 | 요청 | 기대 | 실제 | 요청 ID | 확인 시각 | 결과 |',
    '|---|---|---|---|---|---|---|---|',
    ...matrix.rows.map((r) => `| ${r.id} | ${r.stage} | ${cell(r.label)} | ${cell(r.expected)} | ${cell(r.actual)} | ${cell(r.requestId)} | ${cell(r.at)} | ${r.status === 'not_run' ? '미실행' : r.match ? '일치' : '불일치'} |`),
    '',
    '## 미실행·한계',
    '',
    ...skipped.map((r) => `- ${r.id} ${r.label}: ${r.reason ?? '실행하지 않았습니다.'}`),
    ...matrix.notRun.map((line) => `- ${line}`),
    '',
  ];
  return lines.join('\n');
}

if (typeof process !== 'undefined' && process.argv?.[1] && /matrix-run\.mjs$/u.test(process.argv[1])) {
  const { writeFile, mkdir } = await import('node:fs/promises');
  const env = process.env;
  for (const name of ['ALEPH_BASE_URL', 'ALEPH_A_EMAIL', 'ALEPH_A_PASSWORD', 'ALEPH_B_EMAIL', 'ALEPH_B_PASSWORD']) {
    if (!env[name]) { process.stderr.write(`환경변수 ${name} 이(가) 필요합니다.\n`); process.exit(1); }
  }
  const config = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  const matrix = await runMatrix({
    baseUrl: env.ALEPH_BASE_URL, accounts: { a: { email: env.ALEPH_A_EMAIL, password: env.ALEPH_A_PASSWORD }, b: { email: env.ALEPH_B_EMAIL, password: env.ALEPH_B_PASSWORD } },
    makeSender: nodeSender(), crypto: nodeCrypto(), publishableKey: env.SUPABASE_PUBLISHABLE_KEY, originalApiUrl: config.originalApiUrl,
  });
  await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
  await writeFile(new URL('../docs/VERIFICATION_MATRIX.md', import.meta.url), toMarkdown(matrix), 'utf8');
  await writeFile(new URL('../public/verification-matrix.json', import.meta.url), `${JSON.stringify(matrix, null, 2)}\n`, 'utf8');
  const ran = matrix.rows.filter((r) => r.status === 'run');
  process.stdout.write(`실행 ${ran.length}줄 중 일치 ${ran.filter((r) => r.match).length}줄, 불일치 ${ran.filter((r) => !r.match).length}줄, 미실행 ${matrix.rows.length - ran.length}줄\n`);
}
