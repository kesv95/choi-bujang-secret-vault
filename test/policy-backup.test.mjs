import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPolicy, diffPolicy, makeSnapshot, simulateAttack, verifySnapshot } from '../scripts/policy-backup.mjs';

const policy = () => buildPolicy({
  ruleIds: ['device_registered', 'step_up_required'],
  resourceZones: { memo: { resourceId: 'memo:item' } },
  allowedRoutes: ['GET /api/notes/:id'],
  restoreRoute: 'POST /api/notes/restore',
  schemaSql: 'create table x (a int);\n-- 주석\nrevoke all on table public.notes from anon;\nalter table public.notes enable row level security;',
});

test('정책 사본은 해시가 맞아야 쓸 수 있다', () => {
  const snapshot = makeSnapshot(policy());
  assert.equal(verifySnapshot(snapshot).ok, true);
  snapshot.policy.allowedRoutes.push('GET /api/notes');
  assert.equal(verifySnapshot(snapshot).ok, false);
  assert.equal(verifySnapshot(null).ok, false);
});

test('DB 정책 문장만 뽑는다', () => {
  assert.deepEqual(policy().dbPolicy, ['alter table public.notes enable row level security', 'revoke all on table public.notes from anon']);
});

test('시험 사본과 검증된 사본의 차이는 바뀐 한 줄만 나온다', () => {
  const verified = makeSnapshot(policy());
  const test = makeSnapshot(simulateAttack(verified.policy));
  assert.deepEqual(diffPolicy(verified.policy, test.policy), [{ part: 'allowedRoutes', change: '새로 생김', item: 'GET /api/notes' }]);
  assert.equal(diffPolicy(verified.policy, verified.policy).length, 0);
});
