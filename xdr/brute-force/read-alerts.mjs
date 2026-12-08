// XDR-01 무차별 로그인 경보 읽기 도구. 경보를 한 줄씩 요약해 보여 줍니다. decide.mjs 에서 불러 쓰지 않습니다.
// 비밀번호·토큰·키처럼 보이는 값은 가려서 출력하고, 경보 원본은 고치지 않습니다.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SECRET_KEY = /pass(word)?|secret|token|key|cookie|authorization|credential/iu;
const SECRET_VALUE = /^(?:eyJ[\w-]{10,}|sb_[\w-]{8,}|[A-Za-z0-9+/_-]{32,})$/u;

export function mask(name, value) {
  const text = String(value ?? '');
  return SECRET_KEY.test(name) || SECRET_VALUE.test(text) ? '[가림]' : text;
}

export function summarize(alert) {
  const data = alert?.data && typeof alert.data === 'object' ? alert.data : {};
  const shown = ["srcip","srcuser","count","accounts"]
    .filter((name) => data[name] !== undefined)
    .map((name) => `${name}=${mask(name, data[name])}`)
    .join(' ');
  const mitre = Array.isArray(alert?.rule?.mitre) && alert.rule.mitre.length ? alert.rule.mitre.join(',') : '-';
  return `${alert?.id ?? '(id 없음)'} | 수준 ${alert?.rule?.level ?? '?'} | ${mitre} | ${shown} | ${mask('description', alert?.rule?.description)}`;
}

export async function readAlerts(root = ROOT) {
  const fixture = JSON.parse(await readFile(join(root, 'xdr', 'fixtures', 'brute-force.json'), 'utf8'));
  if (fixture?.moduleKey !== 'brute-force' || !Array.isArray(fixture.alerts)) throw new Error('경보 묶음 형식이 아닙니다.');
  return fixture.alerts;
}

if (process.argv[1]?.endsWith('read-alerts.mjs')) {
  const alerts = await readAlerts();
  for (const alert of alerts) console.log(summarize(alert));
  console.log(`합계 ${alerts.length}건`);
}
