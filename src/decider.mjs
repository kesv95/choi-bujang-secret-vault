// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 않습니다.
// docs/DECIDER_REQUEST.md 에 있는 요청 이름(deviceRegistered, stepUp, recentEvents, signals 등)만 읽습니다.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required', 'resource_zones']);

// 8단계: 자원 구역. 판정기는 서비스·메서드·정확한 경로 모양만 봅니다(쿼리 내용·역할·소유자는 보지 않습니다).
//  memo        메모 한 건(/notes/:id)       GET·PUT·DELETE 허용. 소유자 비교는 api/notes.js 가 합니다.
//  notice      반 공지(/notices, /notices/:id)  읽기(GET)만 허용. 쓰기는 누구에게나 거부합니다.
//  instructor  강사 자료                    판정기에서는 모두 거부합니다(강사 공지 수정은 서버의 관리 경로에서 다룹니다).
export const RESOURCE_ZONES = Object.freeze({
  memo: Object.freeze({ resourceId: 'memo:item', pattern: '/notes/:id', methods: Object.freeze(['GET', 'PUT', 'DELETE']) }),
  notice: Object.freeze({ resourceId: 'notice:class', pattern: '/notices[/:id]', methods: Object.freeze(['GET']) }),
  instructor: Object.freeze({ resourceId: 'instructor:material', pattern: '(없음)', methods: Object.freeze([]) }),
});

// :id 와 같은 깊이에 올 수 있는 기능 이름은 자료 ID 로 보지 않습니다. (ID 형식 자체는 UUID 로 좁히지 않습니다.)
const RESERVED_IDS = new Set(['export', 'import', 'list', 'all', 'search', 'new', 'batch', 'bulk', 'download',
  'backup', 'admin', 'me', 'count', 'stats', 'sync', 'restore', 'share', 'public']);
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/u;
const INSTRUCTOR_NAME = /^(?:instructor|instructors|teacher|teachers|staff|admin|trainer)$/iu;
const NOTICE_NAME = /^(?:notice|notices|announcement|announcements)$/iu;
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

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

const idOk = (id) => SAFE_ID.test(id) && !RESERVED_IDS.has(id.split('.')[0].toLowerCase());

// 경로를 구역과 모양으로 나눕니다. 이상한 경로(쿼리·인코딩·점 경로·빈 칸·끝 슬래시)는 null 입니다.
function classify(request) {
  const { path: rawPath, method } = request;
  if (typeof rawPath !== 'string' || typeof method !== 'string') return null;
  if (!/^\/[A-Za-z0-9._~\/-]*$/u.test(rawPath) || rawPath.includes('//') || rawPath.endsWith('/') && rawPath !== '/') return null;
  const segments = rawPath.slice(1).split('/');
  if (segments[0].toLowerCase() === 'api') segments.shift();
  if (!segments.length || segments.some((part) => part === '' || part === '.' || part === '..')) return null;
  const [head, ...rest] = segments;
  const service = typeof request.service === 'string' ? request.service.toLowerCase() : '';
  if (INSTRUCTOR_NAME.test(head) || INSTRUCTOR_NAME.test(service)) return { zone: 'instructor' };
  if (NOTICE_NAME.test(head) || NOTICE_NAME.test(service)) {
    if (!NOTICE_NAME.test(head) || (service && !NOTICE_NAME.test(service))) return null;
    if (rest.length === 0) return { zone: 'notice', shape: '/notices' };
    if (rest.length === 1 && idOk(rest[0])) return { zone: 'notice', shape: '/notices/:id' };
    return null;
  }
  if (head.toLowerCase() === 'notes' && service === 'notes') {
    if (rest.length === 1 && idOk(rest[0])) return { zone: 'memo', shape: '/notes/:id' };
    return { zone: 'memo', shape: 'collection_or_unknown' };
  }
  return null;
}

// 규칙 3 resource_zones (8단계): 구역과 모양, 메서드가 맞는 요청만 통과시킵니다. 모르는 요청은 거부합니다.
function zoneVerdict(request) {
  const found = classify(request);
  if (!found) return { deny: 'route_not_allowed' };
  if (found.zone === 'instructor') return { deny: 'resource_forbidden' };
  const method = request.method;
  if (found.zone === 'notice') {
    if (method === 'GET') return { ok: true };
    return { deny: WRITE_METHODS.has(method) ? 'resource_forbidden' : 'method_not_allowed' };
  }
  if (found.shape !== '/notes/:id') return { deny: 'route_not_allowed' };
  if (!RESOURCE_ZONES.memo.methods.includes(method)) return { deny: 'method_not_allowed' };
  if (request.queryLength !== 0) return { deny: 'route_not_allowed' };
  if (typeof request.route === 'string' && request.route.replace(/^(\S+) \/api\//u, '$1 /') !== `${method} /notes/:id`) {
    return { deny: 'route_not_allowed' };
  }
  return { ok: true };
}

export async function decide(request) {
  // 규칙 1 device_registered (6단계): 등록된 기기가 아니면 거부합니다.
  if (request?.deviceRegistered !== true) {
    return respond(request, 'deny', 'device_not_registered', ['device_registered']);
  }

  // 규칙 3 resource_zones (8단계): 자원 구역·모양·메서드가 맞지 않으면 거부합니다.
  const zone = zoneVerdict(request);
  if (zone.deny) return respond(request, 'deny', zone.deny, ['device_registered', 'resource_zones']);

  // 규칙 2 step_up_required (7단계): 평소와 다른 접속 신호가 둘 이상 겹치거나,
  // 추가 확인 없이 민감한 경로를 부르면 다시 확인을 요구합니다. 영구 거부는 하지 않습니다.
  const sensitive = typeof request.path === 'string' && SENSITIVE_PATH.test(request.path);
  const needsStepUp = anomalyReasons(request).length >= 2 || (sensitive && request.stepUp?.verified !== true);
  if (needsStepUp && !stepUpDone(request)) {
    return respond(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }
  return respond(request, 'allow', 'approved', ['device_registered']);
}
