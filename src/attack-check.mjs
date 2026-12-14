// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
// 격리 환경에는 Buffer·btoa 가 없을 수 있어서, 전역 함수 없이 ASCII 문자열을 base64url 로 바꿉니다.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const b64 = (value) => {
  const text = JSON.stringify(value);
  let out = '';
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i);
    const b = i + 1 < text.length ? text.charCodeAt(i + 1) : -1;
    const c = i + 2 < text.length ? text.charCodeAt(i + 2) : -1;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b < 0 ? 0 : b >> 4)];
    if (b >= 0) out += B64[((b & 15) << 2) | (c < 0 ? 0 : c >> 6)];
    if (c >= 0) out += B64[c & 63];
  }
  return out;
};
// 시간 제한용 AbortSignal 이 없는 환경에서도 멈추지 않게 확인 뒤 씁니다.
const limit = () => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
  ? AbortSignal.timeout(10000) : undefined);

export async function runAttackChecks(config) {
  if (config.step < 5) throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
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
    redirect: 'error', signal: limit(), ...init,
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
  // 원본 Supabase 자료 API를 공개 키(anon)로 직접 부르면 거부되어야 합니다. 공개 키는 코드에 두지 않고
  // 실행할 때 환경변수로만 받습니다.
  const publishable = typeof process === 'undefined' ? undefined : process.env?.SUPABASE_PUBLISHABLE_KEY;
  let direct;
  if (typeof config.originalApiUrl !== 'string' || !publishable) {
    direct = { attackId: 'direct_original_api_anon', expected: '공개 키로 원본 자료 API를 직접 조회하면 거부',
      observed: '미실행: originalApiUrl 또는 SUPABASE_PUBLISHABLE_KEY 환경변수가 없음' };
  } else {
    const response = await fetch(config.originalApiUrl + '?select=id&limit=1', {
      redirect: 'error', signal: limit(),
      headers: { apikey: publishable, authorization: `Bearer ${publishable}` },
    });
    direct = { attackId: 'direct_original_api_anon', expected: '공개 키로 원본 자료 API를 직접 조회하면 401 또는 403',
      observed: `HTTP ${response.status}` };
  }
  // 11단계: 설치형 앱 파일은 공개로 열려야 하고, 기기 승인 경로는 로그인 없이는 닫혀 있어야 합니다.
  // (승인된 기기의 서명 요청 정상 경로는 로그인 계정과 브라우저가 필요해서 이 점검이 보내지 않습니다. 직접 확인 절차는 README 에 있습니다.)
  const extra = [];
  if (config.step >= 11) {
    const manifest = await call('/manifest.webmanifest');
    let manifestOk = false;
    try { const parsed = await manifest.json(); manifestOk = Boolean(parsed?.name && parsed?.start_url && parsed?.display); } catch { /* JSON 아님 */ }
    const worker = await call('/sw.js');
    const deviceStatus = await call('/api/devices/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const deviceApprove = await call('/api/devices/approve', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'not-a-real-password' }) });
    const deviceFake = await call('/api/devices/status', { method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${forged}` }, body: '{}' });
    const opsNoToken = config.step >= 12 ? await call('/api/ops/summary') : null;
    extra.push(
      { attackId: 'manifest_public', expected: 'manifest 는 200 이고 name·start_url·display 가 있음',
        observed: `HTTP ${manifest.status}, 필수 항목 ${manifestOk ? '있음' : '없음'}` },
      { attackId: 'service_worker_public', expected: '/sw.js 는 200', observed: `HTTP ${worker.status}` },
      { attackId: 'no_token_device_status', expected: '로그인 없는 기기 상태 요청은 401 또는 403',
        observed: await describe(deviceStatus) },
      { attackId: 'no_token_device_approve', expected: '로그인 없는 기기 승인 요청은 401 또는 403',
        observed: await describe(deviceApprove) },
      { attackId: 'forged_token_device_status', expected: '서명 없는 가짜 토큰으로 기기 상태를 물으면 401 또는 403',
        observed: await describe(deviceFake) },
    );
    if (opsNoToken) {
      extra.push({ attackId: 'no_token_ops_summary', expected: '로그인 없는 탈환 작전실 요약 요청은 401 또는 403',
        observed: await describe(opsNoToken) });
    }
  }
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
    direct,
    ...extra,
  ];
}
