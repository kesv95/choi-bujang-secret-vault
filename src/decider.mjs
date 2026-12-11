// ALEPH SDP 엔진이 확인한 요청만 받는 학생 판정기입니다.
// 요청 본문의 userId, role, 기기 키, 토큰을 별도로 믿거나 저장하지 않습니다.
// docs/DECIDER_REQUEST.md 에 있는 요청 이름(deviceRegistered 등)만 읽습니다.
export const RULE_IDS = Object.freeze(['device_registered']);

const respond = (request, decision, reasonCode, ruleIds) => ({
  schema: 'aleph.decision.v1',
  requestId: request?.requestId,
  decision,
  reasonCode,
  ruleIds,
});

// 6단계 규칙 device_registered:
// 엔진이 "등록된 기기"로 확인한 요청(deviceRegistered === true)만 허용합니다.
// false 이거나 값이 없거나 true 가 아닌 모든 값은 거부합니다.
export async function decide(request) {
  if (request?.deviceRegistered === true) {
    return respond(request, 'allow', 'approved', ['device_registered']);
  }
  return respond(request, 'deny', 'device_not_registered', ['device_registered']);
}
