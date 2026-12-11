// 10단계: 안전 정책의 검증된 사본을 만들고, 시험용 사본과의 차이를 보고, 검증된 사본으로 시험 사본을 되돌리는 도구입니다.
// 안전 정책 = 1~9단계의 접근 규칙: src/decider.mjs 의 규칙 이름·자원 구역, aleph.config.json 의 allowedRoutes·restoreRoute,
// supabase/schema.sql 의 DB 접근 정책(권한 회수·RLS·정책 문장).
// 실제 운영 정책 파일(src/decider.mjs, aleph.config.json, supabase/schema.sql)은 읽기만 하고 절대 고치지 않습니다.
//
//   node scripts/policy-backup.mjs snapshot   현재 정책으로 검증된 사본 policy/verified-policy.json 을 만듭니다
//   node scripts/policy-backup.mjs verify     검증된 사본의 해시가 맞는지, 지금 정책과 같은지 확인합니다
//   node scripts/policy-backup.mjs simulate   검증된 사본을 복사해 규칙 한 줄을 일부러 바꾼 시험 사본 policy/test-policy.json 을 만듭니다
//   node scripts/policy-backup.mjs diff       검증된 사본과 시험 사본의 차이(복원할 버전·변경 범위)만 보여 줍니다
//   node scripts/policy-backup.mjs restore    무엇이 바뀌는지 보여 주기만 합니다. --apply 를 붙여야 시험 사본을 되돌립니다
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SNAPSHOT_SCHEMA = 'aleph.policy.snapshot.v1';

// 키 순서와 상관없이 같은 내용이면 같은 글자가 되게 만듭니다(해시를 안정적으로 하기 위해서입니다).
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
export const hashPolicy = (policy) => createHash('sha256').update(canonical(policy)).digest('hex');

// schema.sql 에서 접근 정책에 해당하는 문장(권한 회수·부여, RLS 켜기, 정책 만들기)만 뽑아 공백을 정리합니다.
export function dbPolicyStatements(sql) {
  return sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').split(';')
    .map((statement) => statement.replace(/\s+/gu, ' ').trim())
    .filter((statement) => /^(revoke|grant|create policy|alter table .* enable row level security)/iu.test(statement));
}

export function buildPolicy({ ruleIds, resourceZones, allowedRoutes, restoreRoute, schemaSql }) {
  return {
    ruleIds: [...ruleIds].sort(),
    resourceZones: JSON.parse(JSON.stringify(resourceZones ?? {})),
    allowedRoutes: [...allowedRoutes].sort(),
    restoreRoute: restoreRoute ?? null,
    dbPolicy: [...new Set(dbPolicyStatements(schemaSql))].sort(),
  };
}

export function makeSnapshot(policy, now = new Date()) {
  return { schema: SNAPSHOT_SCHEMA, takenAt: now.toISOString(), policy, sha256: hashPolicy(policy) };
}

// 사본이 없거나 형식이 틀리거나 해시가 맞지 않으면 이유를 돌려줍니다. 이 경우 복원·비교를 모두 중단합니다.
export function verifySnapshot(snapshot) {
  if (!snapshot || snapshot.schema !== SNAPSHOT_SCHEMA || !snapshot.policy || typeof snapshot.sha256 !== 'string') {
    return { ok: false, reason: '검증된 사본이 없거나 형식이 맞지 않습니다.' };
  }
  if (hashPolicy(snapshot.policy) !== snapshot.sha256) return { ok: false, reason: '사본의 해시가 맞지 않습니다(사본이 바뀌었습니다).' };
  return { ok: true };
}

// 두 정책의 차이를 항목별로 셉니다. 바뀐 부분만 나옵니다.
export function diffPolicy(base, other) {
  const changes = [];
  const compareList = (name, a, b) => {
    for (const item of a) if (!b.includes(item)) changes.push({ part: name, change: '사라짐', item });
    for (const item of b) if (!a.includes(item)) changes.push({ part: name, change: '새로 생김', item });
  };
  compareList('ruleIds', base.ruleIds, other.ruleIds);
  compareList('allowedRoutes', base.allowedRoutes, other.allowedRoutes);
  compareList('dbPolicy', base.dbPolicy, other.dbPolicy);
  if (base.restoreRoute !== other.restoreRoute) {
    changes.push({ part: 'restoreRoute', change: '바뀜', item: `${base.restoreRoute} -> ${other.restoreRoute}` });
  }
  if (canonical(base.resourceZones) !== canonical(other.resourceZones)) {
    changes.push({ part: 'resourceZones', change: '바뀜', item: '자원 구역 정의가 다릅니다' });
  }
  return changes;
}

// 시험용 침공 흉내: 허용 경로에 전체 목록 한 줄을 일부러 더합니다(규칙 한 줄만 바뀝니다).
export function simulateAttack(policy) {
  const copy = JSON.parse(JSON.stringify(policy));
  copy.allowedRoutes = [...new Set([...copy.allowedRoutes, 'GET /api/notes'])].sort();
  return copy;
}

export async function collectPolicy(root) {
  const decider = await import(pathToFileURL(join(root, 'src', 'decider.mjs')).href);
  const config = JSON.parse(await readFile(join(root, 'aleph.config.json'), 'utf8'));
  const schemaSql = await readFile(join(root, 'supabase', 'schema.sql'), 'utf8');
  return buildPolicy({ ruleIds: decider.RULE_IDS, resourceZones: decider.RESOURCE_ZONES, allowedRoutes: config.allowedRoutes ?? [],
    restoreRoute: config.restoreRoute, schemaSql });
}

const readJson = async (file) => {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
};

export async function run(command, { root, apply = false, out = (line) => process.stdout.write(`${line}\n`) }) {
  const verifiedFile = join(root, 'policy', 'verified-policy.json');
  const testFile = join(root, 'policy', 'test-policy.json');
  const show = (changes) => {
    if (!changes.length) out('바뀐 항목이 없습니다.');
    for (const c of changes) out(`  [${c.part}] ${c.change}: ${c.item}`);
  };

  if (command === 'snapshot') {
    const snapshot = makeSnapshot(await collectPolicy(root));
    await mkdir(dirname(verifiedFile), { recursive: true });
    await writeFile(verifiedFile, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
    out(`검증된 사본을 만들었습니다. 버전(해시) ${snapshot.sha256.slice(0, 12)}`);
    return { ok: true };
  }

  const verified = await readJson(verifiedFile);
  const check = verifySnapshot(verified);
  if (!check.ok) {
    out(`중단: ${check.reason}`);
    return { ok: false };
  }
  const version = verified.sha256.slice(0, 12);

  if (command === 'verify') {
    out(`검증된 사본 해시가 맞습니다. 버전 ${version}`);
    const now = makeSnapshot(await collectPolicy(root));
    show(diffPolicy(verified.policy, now.policy));
    return { ok: true };
  }
  if (command === 'simulate') {
    const test = makeSnapshot(simulateAttack(verified.policy));
    await mkdir(dirname(testFile), { recursive: true });
    await writeFile(testFile, `${JSON.stringify(test, null, 2)}\n`, 'utf8');
    out('시험 사본을 만들었습니다(운영 정책은 그대로입니다).');
    return { ok: true };
  }

  const test = await readJson(testFile);
  if (!test || !test.policy) {
    out('중단: 시험 사본(policy/test-policy.json)이 없습니다. 먼저 simulate 를 실행하세요.');
    return { ok: false };
  }
  const changes = diffPolicy(verified.policy, test.policy);
  out(`복원할 버전: ${version}`);
  out(`변경 범위(시험 사본 -> 검증된 사본): ${changes.length}개 항목`);
  show(changes);
  if (command === 'diff') return { ok: true, changes };
  if (command === 'restore') {
    if (!apply) {
      out('아직 아무것도 바꾸지 않았습니다. 위 항목을 확인한 뒤 --apply 를 붙여 다시 실행하세요.');
      return { ok: true, applied: false, changes };
    }
    await writeFile(testFile, `${JSON.stringify(verified, null, 2)}\n`, 'utf8');
    // 복원 기록은 덧붙이기만 합니다. 지우거나 다시 쓰지 않습니다.
    await appendFile(join(root, 'policy', 'restore-audit.log'),
      `${JSON.stringify({ at: new Date().toISOString(), restoredVersion: verified.sha256, changedItems: changes.length })}\n`, 'utf8');
    out('시험 사본을 검증된 버전으로 되돌렸습니다. 다른 서비스 규칙과 감사 기록은 그대로입니다.');
    return { ok: true, applied: true, changes };
  }
  out('명령: snapshot | verify | simulate | diff | restore [--apply]');
  return { ok: false };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const result = await run(process.argv[2], { root, apply: process.argv.includes('--apply') });
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`정책 사본 도구 첫 오류: ${error.message}\n`);
    process.exitCode = 1;
  }
}
