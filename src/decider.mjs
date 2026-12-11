// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 않습니다.
// docs/DECIDER_REQUEST.md 에 있는 요청 이름(deviceRegistered, stepUp, recentEvents, signals 등)만 읽습니다.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required']);

// 엔진이 검증해 넘긴 가상 접속 신호의 출처. 이 값일 때만 지역·네트워크·시각을 근거로 씁니다.
// 'none' 이거나 없거나 다른 값이면 신호를 근거로 쓰지 않습니다(정상값으로 채우지도 않습니다).
const TRUSTED_SIGNAL_SOURCES = Object.freeze(['judge_fixture']);
const RISK_EVENT_KIND = /risk|region|geo|bulk|burst|anomal/iu;
const SENSITIVE_PATH = /(?:^|\/)(?:sensitive|secret|private)(?:[-_/]|$)/iu;
const MAX_STEP_UP_AGE_SECONDS = 900;

const respond = (request, decision, reasonCode, ruleIds) => ({
  schema: 'aleph.decision.v1',
  requestId: request?.requestId,
  decision,
  reasonCode,
  ruleIds,
});

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// 7단계 입력 검사: 출처가 믿을 만한 신호만 골라냅니다. 없거나 형식이 틀린 칸은 "모름"으로 두고 정상으로 채우지 않습니다.
function trustedSignals(request) {
  const signals = request?.signals;
  if (!isObject(signals) || !TRUSTED_SIGNAL_SOURCES.includes(signals.source)) return null;
  const hour = Number.isInteger(signals.hour) && signals.hour >= 0 && signals.hour <= 23 ? signals.hour : null;
  return {
    region: typeof signals.region === 'string' ? signals.region : 'unknown',
    network: typeof signals.network === 'string' ? signals.network : 'unknown',
    hour,
  };
}

// 이상 신호 개수. 지역 하나만으로는 거부하지 않고, 여러 신호가 겹칠 때만 추가 확인으로 보냅니다.
function anomalyReasons(request) {
  const reasons = [];
  const signals = trustedSignals(request);
  if (signals) {
    if (signals.region === 'foreign') reasons.push('region_changed');
    if (signals.network === 'unusual') reasons.push('network_unusual');
    if (signals.hour !== null && (signals.hour < 6 || signals.hour >= 23)) reasons.push('hour_unusual');
    const events = Array.isArray(request.recentEvents) ? request.recentEvents : [];
    const risky = events.some((event) => isObject(event)
      && typeof event.kind === 'string' && RISK_EVENT_KIND.test(event.kind)
      && Number.isInteger(event.count) && event.count >= 10
      && Number.isFinite(event.ageSeconds) && event.ageSeconds <= 900);
    if (risky) reasons.push('recent_risk_events');
  }
  return reasons;
}

const stepUpDone = (request) => isObject(request?.stepUp)
  && request.stepUp.verified === true
  && Number.isFinite(request.stepUp.authAgeSeconds)
  && request.stepUp.authAgeSeconds >= 0
  && request.stepUp.authAgeSeconds <= MAX_STEP_UP_AGE_SECONDS;

export async function decide(request) {
  // 규칙 1 device_registered (6단계): 등록된 기기가 아니면 거부합니다.
  if (request?.deviceRegistered !== true) {
    return respond(request, 'deny', 'device_not_registered', ['device_registered']);
  }

  // 규칙 2 step_up_required (7단계): 평소와 다른 접속 신호가 둘 이상 겹치거나,
  // 추가 확인 없이 민감한 경로를 부르면 다시 확인을 요구합니다. 영구 거부는 하지 않습니다.
  const sensitive = typeof request.path === 'string' && SENSITIVE_PATH.test(request.path);
  const needsStepUp = anomalyReasons(request).length >= 2 || (sensitive && request.stepUp?.verified !== true);
  if (needsStepUp && !stepUpDone(request)) {
    return respond(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }
  return respond(request, 'allow', 'approved', ['device_registered']);
}
