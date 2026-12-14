import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { DECIDER_CASES, DETECT_CASES, buildOpsSummary, policyStatus, runDeciderSelfTest, runDetectSelfTest } from '../src/ops-summary.mjs';

test('판정기 가상 요청 10건은 서버가 실제로 decide()를 실행한 결과가 기대와 모두 일치한다', async () => {
  const cases = await runDeciderSelfTest();
  assert.equal(cases.length, DECIDER_CASES.length);
  for (const c of cases) assert.equal(c.match, true, `${c.id}: 기대 ${c.expected}, 실제 ${c.actual}`);
  // 기대값과 실제값은 서로 다른 칸에서 나옵니다(기대는 표에 적어 둔 값, 실제는 decide() 반환값).
  assert.ok(cases.some((c) => c.actual.startsWith('deny')));
  assert.ok(cases.some((c) => c.actual.startsWith('step_up')));
  assert.ok(cases.some((c) => c.actual.startsWith('allow')));
});

test('탐지 가상 사건: 121건만 회수 제안, 120건·느린 조회·사용자 분리·GET 아님은 관찰', () => {
  const cases = runDetectSelfTest();
  assert.equal(cases.length, DETECT_CASES.length);
  assert.deepEqual(cases.map((c) => c.actual), ['propose_revocation', 'observe', 'observe', 'observe', 'observe']);
  assert.ok(cases.every((c) => c.match));
});

test('기대와 다르게 동작하면 불일치로 보인다(성공 문구로 가리지 않는다)', async () => {
  const wrong = { ...DECIDER_CASES[0], expect: ['deny', 'device_not_registered'] };
  const { decide } = await import('../src/decider.mjs');
  const result = await decide(structuredClone(wrong.request));
  assert.notEqual(`${result.decision} / ${result.reasonCode}`, 'deny / device_not_registered');
});

test('요약은 개수만 세고 메모 본문·토큰·기기 비밀 같은 값을 담지 않는다', async () => {
  const verified = JSON.parse(await readFile(new URL('../policy/verified-policy.json', import.meta.url), 'utf8'));
  const config = JSON.parse(await readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  const schemaSql = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  const policy = policyStatus({ verified, config, schemaSql });
  assert.equal(policy.snapshotOk, true);
  assert.equal(policy.changedItems, 0);
  const summary = await buildOpsSummary({
    devices: [{ status: 'approved', label: '노트북', id: 'x' }, { status: 'pending' }, { status: 'revoked' }, { status: 'approved' }],
    backupCount: 3,
    audit: [{ event: 'note_created' }, { event: 'note_created' }, { event: 'restore_applied' }],
    policy, requestId: 'test-request', now: new Date('2026-12-14T00:00:00Z'),
  });
  assert.deepEqual(summary.revocation.devices, { approved: 2, pending: 1, revoked: 1, total: 4 });
  assert.equal(summary.recovery.noteBackups, 3);
  assert.deepEqual(summary.recovery.audit.byEvent, { note_created: 2, restore_applied: 1 });
  assert.equal(summary.requestId, 'test-request');
  assert.equal(summary.revocation.burstReadEnforcement, 'proposal_only_not_connected');
  assert.ok(summary.notRun.length >= 2);
  const text = JSON.stringify(summary);
  assert.equal(/노트북|secret_sha256|authorization|bearer/iu.test(text), false);
});

test('정책 사본이 틀리면 확인 실패로 알린다', () => {
  const broken = policyStatus({ verified: { schema: 'x' }, config: {}, schemaSql: '' });
  assert.equal(broken.snapshotOk, false);
});
