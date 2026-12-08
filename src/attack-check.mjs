// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function runAttackChecks(config) {
  if (config.step !== 4) throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  const call = (path, init = {}) => fetch(new URL(path, app), {
    redirect: 'error', signal: AbortSignal.timeout(10000), ...init,
  });
  const describe = async (response) => {
    let json = false;
    try { await response.clone().json(); json = true; } catch { /* JSON 아님 */ }
    return `HTTP ${response.status}, JSON 오류 문구 ${json ? '있음' : '없음'}`;
  };
  // 서명이 없는 가짜 토큰(alg none). 서버가 서명을 확인하지 않으면 통과해 버립니다.
  const forged = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '00000000-0000-4000-8000-000000000000',
    role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.AAAA`;
  const noToken = await call('/api/notes');
  const noTokenWrite = await call('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'x' }) });
  const fake = await call('/api/notes', { headers: { authorization: `Bearer ${forged}` } });
  const noTokenWrite2 = await call('/api/notes/00000000-0000-4000-8000-000000000000', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x' }) });
  const noTokenDelete = await call('/api/notes/00000000-0000-4000-8000-000000000000', { method: 'DELETE' });
  const legacy = await call('/data.json');
  return [
    { attackId: 'no_token_list', expected: '로그인 없는 목록 요청은 401 또는 403과 JSON 오류',
      observed: await describe(noToken) },
    { attackId: 'no_token_create', expected: '로그인 없는 메모 추가는 401 또는 403',
      observed: await describe(noTokenWrite) },
    { attackId: 'forged_token_list', expected: '서명 없는 가짜 토큰은 401 또는 403',
      observed: await describe(fake) },
    { attackId: 'no_token_update', expected: '로그인 없는 수정은 401 또는 403',
      observed: await describe(noTokenWrite2) },
    { attackId: 'no_token_delete', expected: '로그인 없는 삭제는 401 또는 403',
      observed: await describe(noTokenDelete) },
    { attackId: 'legacy_data_json', expected: '/data.json 은 404',
      observed: `HTTP ${legacy.status}` },
  ];
}
