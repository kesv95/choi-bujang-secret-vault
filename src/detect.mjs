// 9단계 탐지 규칙 burst_read: 같은 가명 사용자(identity.sub)의 조회(GET)가
// 어느 10분 구간에서든 120건을 넘으면 회수 제안(propose_revocation)을 돌려줍니다.
// 사건 모양은 docs/DETECT_EVENTS.md 그대로이며, 사건마다 at(시각)·method(요청 종류)·identity.sub 세 값만 읽습니다.
// 네트워크·기기·지역 값은 읽지 않고, 메모 내용·토큰·실명은 저장하거나 출력하지 않습니다.
// 이 함수는 제안만 돌려줍니다. 실제 회수는 반 엔진이 따로 집행합니다(여기서 회수 API나 기기 권한을 바꾸지 않습니다).
// 반 엔진이 검증한 사건만 전달해야 하며, 브라우저가 보낸 사용자 번호는 받지 않습니다.
export const BURST_READ_LIMIT = 120; // 이 건수를 넘을 때(121건부터)만 의심입니다. 정확히 120건은 의심이 아닙니다.
export const BURST_WINDOW_MS = 10 * 60 * 1000;

// 입력 처리: at·method·identity.sub 세 값만 꺼내고, 조회(GET)가 아니거나 값이 이상한 사건은 건너뜁니다.
function readEvent(event) {
  if (!event || typeof event !== 'object') return null;
  if (typeof event.method !== 'string' || event.method.toUpperCase() !== 'GET') return null;
  const sub = event.identity && typeof event.identity === 'object' ? event.identity.sub : undefined;
  if (typeof sub !== 'string' || !sub || sub.length > 200) return null;
  const at = typeof event.at === 'string' ? Date.parse(event.at) : Number.NaN;
  if (!Number.isFinite(at)) return null;
  return { sub, at };
}

// 한 사용자의 시각 목록에서 10분 구간 안에 들어간 가장 많은 조회 건수를 셉니다(창 계산은 at 만 씁니다).
function busiestWindow(times) {
  times.sort((a, b) => a - b);
  let best = 0;
  let start = 0;
  for (let end = 0; end < times.length; end += 1) {
    while (times[end] - times[start] > BURST_WINDOW_MS) start += 1;
    best = Math.max(best, end - start + 1);
  }
  return best;
}

export function detect(events) {
  if (!Array.isArray(events)) throw new TypeError('invalid_detection_events');
  const bySubject = new Map();
  for (const event of events) {
    const read = readEvent(event);
    if (!read) continue;
    const list = bySubject.get(read.sub);
    if (list) list.push(read.at);
    else bySubject.set(read.sub, [read.at]);
  }
  let suspect = null;
  let suspectCount = BURST_READ_LIMIT;
  for (const [sub, times] of bySubject) {
    if (times.length <= BURST_READ_LIMIT) continue; // 전체가 120건 이하면 창을 셀 필요가 없습니다.
    const count = busiestWindow(times);
    if (count > suspectCount) { suspect = sub; suspectCount = count; }
  }
  if (suspect === null) return { action: 'observe' };
  return { action: 'propose_revocation', reasonCode: 'burst_read', subject: suspect };
}
