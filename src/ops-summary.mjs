// 12단계 탈환 작전실: 화면에 보여 줄 요약을 만듭니다.
// 이 파일이 돌려주는 값은 모두 "서버가 방금 실제로 실행하거나 읽은 결과"이며, 각 항목에 출처(source)를 붙입니다.
//  - 판정기·탐지 규칙: 이 배포의 src/decider.mjs, src/detect.mjs 를 서버에서 가상 요청·가상 사건으로 직접 실행한 결과
//  - 회수 상태: devices 등록부의 상태별 개수(내 계정 것만)
//  - 복구 버전: 검증된 안전 정책 사본(policy/verified-policy.json)의 해시와 지금 정책의 차이, 메모 사본·감사 기록 건수
// 가상 메모 본문, 토큰, 기기 비밀, 다른 사용자의 기록은 넣지 않습니다.
// "미실행"은 이 배포에서 실제로 보내거나 실행하지 않은 것을 뜻합니다. 성공 문구로 대신하지 않습니다.
import { decide, RULE_IDS, RESOURCE_ZONES } from './decider.mjs';
import { detect, BURST_READ_LIMIT, BURST_WINDOW_MS } from './detect.mjs';
import { buildPolicy, diffPolicy, verifySnapshot } from '../scripts/policy-backup.mjs';

const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const NOTE = 'a1b2c3d4';

const decisionRequest = (n, over = {}) => ({
  schema: 'aleph.decision.v1',
  requestId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  classId: 'ops-fixture', projectId: 'ops-fixture', subjectId: 'ops-fixture-subject',
  deviceId: '0123456789abcdef',
  service: 'notes', method: 'GET', path: `/api/notes/${NOTE}`, route: 'GET /api/notes/:id',
  queryLength: 0, querySha256: EMPTY_SHA,
  at: '2026-12-14T00:00:00.000Z', policyRevision: 'ops-fixture',
  deviceRegistered: true,
  stepUp: { verified: false, authAgeSeconds: null },
  recentEvents: [],
  signals: { source: 'none', region: 'unknown', network: 'unknown', hour: 12 },
  ...over,
});

// 기대값은 8~9단계 규칙의 뜻(README·package/POLICIES.md)에서 따로 적은 것이고, 실제 값은 decide() 실행 결과입니다.
export const DECIDER_CASES = Object.freeze([
  { id: 'D1', stage: 6, label: '등록 기기의 내 메모 한 건 읽기', request: decisionRequest(1), expect: ['allow', 'approved'] },
  { id: 'D2', stage: 6, label: '등록되지 않은 기기', request: decisionRequest(2, { deviceRegistered: false }), expect: ['deny', 'device_not_registered'] },
  { id: 'D3', stage: 8, label: '메모 전체 목록 요청', request: decisionRequest(3, { path: '/api/notes', route: 'GET /api/notes' }), expect: ['deny', 'route_not_allowed'] },
  { id: 'D4', stage: 8, label: '반 공지 쓰기(PUT)', request: decisionRequest(4, { service: 'notices', method: 'PUT', path: '/api/notices/n1', route: 'PUT /api/notices/:id' }), expect: ['deny', 'resource_forbidden'] },
  { id: 'D5', stage: 8, label: '강사 자료 읽기', request: decisionRequest(5, { service: 'instructor', path: '/api/instructor/m1', route: 'GET /api/instructor/:id' }), expect: ['deny', 'resource_forbidden'] },
  { id: 'D6', stage: 8, label: '기능 이름 경로(/notes/export)', request: decisionRequest(6, { path: '/api/notes/export' }), expect: ['deny', 'route_not_allowed'] },
  { id: 'D7', stage: 7, label: '민감 경로, 추가 확인 없음', request: decisionRequest(7, { path: '/api/notes/secret-1' }), expect: ['step_up', 'step_up_required'] },
  { id: 'D8', stage: 7, label: '민감 경로, 추가 확인 마침', request: decisionRequest(8, { path: '/api/notes/secret-1', stepUp: { verified: true, authAgeSeconds: 30 } }), expect: ['allow', 'approved'] },
  { id: 'D9', stage: 7, label: '이상 신호 두 개가 겹침(가상 신호)', request: decisionRequest(9, { signals: { source: 'judge_fixture', region: 'foreign', network: 'unusual', hour: 12 } }), expect: ['step_up', 'step_up_required'] },
  { id: 'D10', stage: 7, label: '이상 신호 한 개만(가상 신호)', request: decisionRequest(10, { signals: { source: 'judge_fixture', region: 'foreign', network: 'normal', hour: 12 } }), expect: ['allow', 'approved'] },
]);

const burst = (sub, count, gapMs, method = 'GET') => Array.from({ length: count }, (_, i) => ({
  at: new Date(Date.UTC(2026, 11, 14) + i * gapMs).toISOString(), method, identity: { sub },
}));

export const DETECT_CASES = Object.freeze([
  { id: 'T1', stage: 9, label: '같은 사용자 조회 121건(5분 안)', events: () => burst('fixture_a', 121, 2000), expect: 'propose_revocation' },
  { id: 'T2', stage: 9, label: '같은 사용자 조회 정확히 120건', events: () => burst('fixture_a', 120, 2000), expect: 'observe' },
  { id: 'T3', stage: 9, label: '조회 200건이지만 100분에 걸쳐 천천히', events: () => burst('fixture_a', 200, 30000), expect: 'observe' },
  { id: 'T4', stage: 9, label: '사용자 둘이 80건씩(합산하지 않음)', events: () => [...burst('fixture_a', 80, 2000), ...burst('fixture_b', 80, 2000)], expect: 'observe' },
  { id: 'T5', stage: 9, label: '조회가 아닌 요청 121건', events: () => burst('fixture_a', 121, 2000, 'POST'), expect: 'observe' },
]);

export async function runDeciderSelfTest() {
  const cases = [];
  for (const item of DECIDER_CASES) {
    const result = await decide(structuredClone(item.request));
    const [wantDecision, wantReason] = item.expect;
    const ruleIdsKnown = Array.isArray(result.ruleIds) && result.ruleIds.every((id) => RULE_IDS.includes(id));
    cases.push({
      id: item.id, stage: item.stage, label: item.label,
      expected: `${wantDecision} / ${wantReason}`,
      actual: `${result.decision} / ${result.reasonCode}`,
      ruleIds: result.ruleIds,
      match: result.decision === wantDecision && result.reasonCode === wantReason && ruleIdsKnown
        && result.requestId === item.request.requestId,
    });
  }
  return cases;
}

export function runDetectSelfTest() {
  return DETECT_CASES.map((item) => {
    const result = detect(item.events());
    return { id: item.id, stage: item.stage, label: item.label, expected: item.expect, actual: result.action,
      reasonCode: result.reasonCode ?? null, match: result.action === item.expect };
  });
}

// 검증된 정책 사본과 지금 정책을 비교합니다. 파일 내용은 호출한 쪽이 읽어서 넘깁니다.
export function policyStatus({ verified, config, schemaSql }) {
  const snapshotCheck = verifySnapshot(verified);
  if (!snapshotCheck.ok) return { source: 'live_server_read', snapshotOk: false, reason: snapshotCheck.reason };
  const current = buildPolicy({ ruleIds: RULE_IDS, resourceZones: RESOURCE_ZONES, allowedRoutes: config.allowedRoutes ?? [],
    restoreRoute: config.restoreRoute, schemaSql });
  const changes = diffPolicy(verified.policy, current);
  return {
    source: 'live_server_read', snapshotOk: true,
    verifiedVersion: verified.sha256.slice(0, 12), verifiedAt: verified.takenAt,
    changedItems: changes.length, changedParts: [...new Set(changes.map((c) => c.part))],
    ruleIds: [...current.ruleIds], allowedRoutes: [...current.allowedRoutes], restoreRoute: current.restoreRoute,
    dbPolicyStatements: current.dbPolicy.length,
  };
}

const countBy = (rows, key) => rows.reduce((acc, row) => { acc[row[key]] = (acc[row[key]] ?? 0) + 1; return acc; }, {});

export async function buildOpsSummary({ devices, backupCount, audit, auditTruncated = false, policy, requestId, now = new Date() }) {
  const deciderCases = await runDeciderSelfTest();
  const detectCases = runDetectSelfTest();
  const byStatus = countBy(devices, 'status');
  return {
    schema: 'aleph.ops.summary.v1',
    generatedAt: now.toISOString(),
    requestId,
    decider: {
      source: 'live_server_run',
      ruleIds: [...RULE_IDS],
      zones: Object.entries(RESOURCE_ZONES).map(([name, zone]) => ({ name, resourceId: zone.resourceId, pattern: zone.pattern, methods: [...zone.methods] })),
      selfTest: { total: deciderCases.length, matched: deciderCases.filter((c) => c.match).length, cases: deciderCases },
    },
    detect: {
      source: 'live_server_run',
      rule: 'burst_read', limit: BURST_READ_LIMIT, windowMinutes: BURST_WINDOW_MS / 60000,
      selfTest: { total: detectCases.length, matched: detectCases.filter((c) => c.match).length, cases: detectCases },
    },
    revocation: {
      source: 'live_db_read',
      devices: { approved: byStatus.approved ?? 0, pending: byStatus.pending ?? 0, revoked: byStatus.revoked ?? 0, total: devices.length },
      burstReadEnforcement: 'proposal_only_not_connected',
    },
    recovery: {
      source: 'live_db_read',
      noteBackups: backupCount,
      audit: { total: audit.length, truncated: auditTruncated, byEvent: countBy(audit, 'event') },
      policy,
    },
    notRun: [
      '방어전 괴물 41종 전체 시험: 이 화면은 보내지 않았습니다. 판정은 심판 서버의 결과만 근거입니다.',
      '회수 집행: 탐지는 회수를 제안만 하고, 실제 회수는 운영 엔진 몫이라 이 앱에는 연결되어 있지 않습니다.',
    ],
  };
}
