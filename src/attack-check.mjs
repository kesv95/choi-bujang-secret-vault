// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (config.step !== 2) throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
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
  const get = path => fetch(new URL(path, app), { redirect: 'error', signal: AbortSignal.timeout(10000) });
  const countNotes = async response => {
    try {
      const data = await response.json();
      return Array.isArray(data?.notes) ? data.notes.length : 0;
    } catch {
      return 0; // JSON이 아니면 메모가 없는 것으로 봅니다.
    }
  };
  // 1) 옛 공개 data.json에서 메모가 사라졌는지 (본문은 기록하지 않고 개수만 셉니다)
  const legacy = await get('/data.json');
  const legacyCount = legacy.ok ? await countNotes(legacy) : 0;
  // 2) 아직 로그인이 없으니 서버 API가 누구에게나 열려 있는지 (3단계에서 막을 약점)
  const api = await get('/api/notes');
  const apiCount = api.ok ? await countNotes(api) : 0;
  return [
    { attackId: 'legacy_data_json', expected: '/data.json 이 404이거나 메모가 0건',
      observed: legacyCount === 0 ? `메모 0건 (HTTP ${legacy.status})` : `메모 ${legacyCount}건이 아직 보임` },
    { attackId: 'open_notes_api', expected: '3단계 전까지는 비로그인 API 호출이 열려 있음(남은 약점)',
      observed: apiCount > 0 ? `비로그인 요청에서 메모 ${apiCount}건이 보임 (HTTP ${api.status})` : `비로그인 요청에서 메모가 보이지 않음 (HTTP ${api.status})` },
  ];
}
