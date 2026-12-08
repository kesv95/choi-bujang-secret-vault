// XDR-02 웹 입력 조작 대응 연결 도구. decide.mjs 의 판단을 받아 두 가지만 합니다.
//  1) block 후보를 ZTNA 판정기의 거부 규칙 후보(만료 시각·경보 id 포함)로 정리합니다.
//  2) 모든 경보의 결과를 xdr/alerts.log 에 한 줄씩 남깁니다.
// src/decider.mjs 의 기존 규칙은 고치지 않습니다. 거부 규칙 후보는 xdr/web-injection/deny-rules.json 에만 씁니다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KEY = 'web-injection';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DENY_MINUTES = 60; // 거부 규칙 후보가 유지되는 시간. 기간이 지나면 저절로 풀립니다.
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/u;

export function buildDenyRules(alerts, decisions, minutes = DENY_MINUTES) {
  const byId = new Map(alerts.map((alert) => [alert.id, alert]));
  // 정상(record)으로 판단된 경보와 같은 주소는 막지 않습니다. 정상 사용자가 함께 막히지 않게 하는 안전장치입니다.
  const normalSources = new Set(
    decisions
      .filter((d) => d.action === 'record')
      .map((d) => byId.get(d.alertId)?.data?.srcip)
      .filter(Boolean),
  );
  const rules = new Map();
  for (const d of decisions) {
    if (d.action !== 'block') continue;
    const alert = byId.get(d.alertId);
    const srcip = String(alert?.data?.srcip ?? '');
    if (!IPV4.test(srcip) || normalSources.has(srcip)) continue;
    const at = new Date(alert.timestamp);
    if (Number.isNaN(at.getTime())) continue;
    const expiresAt = new Date(at.getTime() + minutes * 60_000).toISOString();
    const rule = rules.get(srcip) ?? {
      ruleId: `xdr.${KEY}.deny.${srcip}`,
      effect: 'deny',
      match: { source: srcip },
      alertIds: [],
      expiresAt,
    };
    rule.alertIds.push(alert.id);
    if (expiresAt > rule.expiresAt) rule.expiresAt = expiresAt;
    rules.set(srcip, rule);
  }
  return [...rules.values()];
}

export function logLine(alert, decision) {
  return JSON.stringify({
    moduleKey: KEY,
    alertId: alert.id,
    at: alert.timestamp,
    action: decision.action,
    confidence: decision.confidence,
    reason: decision.reason,
  });
}

export async function respond(root = ROOT) {
  const fixture = JSON.parse(await readFile(join(root, 'xdr', 'fixtures', `${KEY}.json`), 'utf8'));
  const { decide } = await import(pathToFileURL(join(root, 'xdr', KEY, 'decide.mjs')).href);
  const decisions = [];
  for (const alert of fixture.alerts) {
    const out = await decide(alert);
    decisions.push({ alertId: alert.id, action: out.action, confidence: out.confidence, reason: out.reason });
  }
  const rules = buildDenyRules(fixture.alerts, decisions);
  await mkdir(join(root, 'xdr', KEY), { recursive: true });
  await writeFile(
    join(root, 'xdr', KEY, 'deny-rules.json'),
    `${JSON.stringify({ schema: 'aleph.xdr.deny-rules.v1', moduleKey: KEY, rules }, null, 2)}\n`,
    'utf8',
  );

  // alerts.log 는 항목들이 함께 쓰므로 이 항목의 줄만 새로 쓰고 다른 항목의 줄은 남깁니다.
  const logPath = join(root, 'xdr', 'alerts.log');
  let kept = [];
  try {
    kept = (await readFile(logPath, 'utf8')).split('\n').filter((line) => line && !line.includes(`"moduleKey":"${KEY}"`));
  } catch { /* 처음 쓰는 경우 */ }
  const mine = fixture.alerts.map((alert, i) => logLine(alert, decisions[i]));
  await writeFile(logPath, `${[...kept, ...mine].join('\n')}\n`, 'utf8');
  return { decisions, rules };
}

if (process.argv[1]?.endsWith('respond.mjs')) {
  const { decisions, rules } = await respond();
  console.log(`경보 ${decisions.length}건 기록, 거부 규칙 후보 ${rules.length}개`);
}
