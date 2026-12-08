import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploymentIdentity } from '../scripts/deployment-identity.mjs';
import { runAttackChecks } from '../src/attack-check.mjs';

const config = {
  step: 5,
  judgeIssuer: 'https://aleph-judge-production.up.railway.app/defense/judge',
  sampleMarker: 'SAMPLE_NOTE_1',
  publicAppUrl: 'https://student-defense.vercel.app',
};
const env = {
  VERCEL_GIT_PROVIDER: 'github',
  VERCEL_GIT_REPO_OWNER: 'Student-A',
  VERCEL_GIT_REPO_SLUG: 'aleph-defense',
  VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
  VERCEL_URL: 'student-defense-123.vercel.app',
};

test('build identity uses Vercel Git and deployment metadata', () => {
  assert.deepEqual(deploymentIdentity(env, config), {
    schema: 'aleph.defense.deployment.v1',
    step: 5,
    repoUrl: 'https://github.com/student-a/aleph-defense',
    commit: 'a'.repeat(40),
    publicAppUrl: 'https://student-defense-123.vercel.app',
    judgeIssuer: config.judgeIssuer,
    sampleMarker: config.sampleMarker,
  });
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_PROVIDER: undefined }, config));
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_COMMIT_SHA: 'short' }, config));
});

test('step 5 attack check sends no-token and forged-token requests and reads only status', async () => {
  const originalFetch = globalThis.fetch;
  const seen = [];
  try {
    globalThis.fetch = async (url, init = {}) => {
      const path = new URL(String(url)).pathname;
      seen.push(`${init.method ?? 'GET'} ${path} ${init.headers?.authorization ? 'token' : 'none'}`);
      if (path === '/data.json') return new Response('nf', { status: 404 });
      return new Response(JSON.stringify({ error: 'UNAUTHENTICATED' }), {
        status: 401, headers: { 'content-type': 'application/json' },
      });
    };
    const results = await runAttackChecks(config);
    assert.deepEqual(seen, ['GET /api/notes none', 'POST /api/notes none', 'GET /api/notes token',
      'PUT /api/notes/00000000-0000-4000-8000-000000000000 none',
      'DELETE /api/notes/00000000-0000-4000-8000-000000000000 none', 'GET /data.json none']);
    assert.match(results[0].observed, /HTTP 401, JSON 오류 문구 있음/u);
    assert.match(results[5].observed, /HTTP 404/u);
    assert.match(results[6].observed, /미실행/u);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
