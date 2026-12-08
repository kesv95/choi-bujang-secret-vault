// XDR-01 무차별 로그인 판단 모듈. 이 파일 하나만으로 혼자 계산해서 답합니다.
// (다른 파일·패키지를 쓰지 않고, 파일을 읽거나 쓰지 않으며, 바깥에 묻지 않습니다.)
// 아래 패턴은 xdr/brute-force/patterns.json 에서 옮겨 적은 것입니다.
const PATTERNS = [
  {
    "id": "burst-same-source",
    "name": "짧은 시간 같은 주소의 로그인 실패 연속",
    "condition": "같은 출발 주소에서 몇 분 안에 로그인 실패가 15건 이상 이어짐(30건 이상이면 더 뚜렷함)",
    "evidence": "MITRE ATT&CK T1110 Brute Force: 짧은 시간에 같은 출처의 인증 실패가 이어지는 것이 비밀번호 대입의 대표 신호입니다."
  },
  {
    "id": "spray-many-accounts",
    "name": "여러 계정에 같은 비밀번호 대입",
    "condition": "같은 출발 주소가 서로 다른 계정 5개 이상에 연속으로 실패(8개 이상이면 더 뚜렷함)",
    "evidence": "MITRE ATT&CK T1110.003 Password Spraying: 하나의 비밀번호를 여러 계정에 돌려 가며 넣는 형태입니다."
  },
  {
    "id": "guess-single-account",
    "name": "한 계정에 비밀번호를 바꿔 가며 반복 대입",
    "condition": "한 계정에 로그인 실패가 15건 이상 이어지고 성공이 없음",
    "evidence": "MITRE ATT&CK T1110.001 Password Guessing: 한 계정에 비밀번호를 바꿔 가며 반복해서 넣는 형태입니다."
  }
];

const BLOCK_AT = 0.85;
const ALERT_AT = 0.5;

const toInt = (value) => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const firstNumber = (text, pattern) => {
  const m = pattern.exec(text);
  return m ? toInt(m[1]) : 0;
};
const round2 = (value) => Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/u;

export function decide(alert) {
  try {
    const rule = alert && typeof alert === 'object' ? alert.rule ?? {} : {};
    const data = alert && typeof alert === 'object' ? alert.data ?? {} : {};
    const level = toInt(rule.level);
    const text = String(rule.description ?? '');
    const mitre = Array.isArray(rule.mitre) ? rule.mitre.map(String) : [];
    const tagged = mitre.some((id) => id.startsWith('T1110'));

    // 실패 건수: 경보 값과 설명 문장 숫자 중 큰 쪽. 계정 수: 계정 목록 길이와 설명의 "계정 N개" 중 큰 쪽.
    const failures = Math.max(toInt(data.count), firstNumber(text, /실패\s*(\d+)\s*건/u), firstNumber(text, /실패가\s*(\d+)\s*건/u));
    const listed = typeof data.accounts === 'string' ? data.accounts.split(',').filter((s) => s.trim()).length : 0;
    const accounts = Math.max(listed, firstNumber(text, /계정\s*(\d+)\s*개/u));
    const succeeded = /성공/u.test(text) && !/성공(?:은|이)?\s*없/u.test(text);
    const sameAccount = /한\s*계정|같은\s*계정/u.test(text);

    let best = { id: '', score: 0, detail: '' };
    const offer = (id, score, detail) => { if (score > best.score) best = { id, score, detail }; };

    // 패턴 1: 같은 주소의 짧은 시간 로그인 실패 연속
    if (failures >= 60) offer('burst-same-source', 1, `실패 ${failures}건`);
    else if (failures >= 30) offer('burst-same-source', 0.92, `실패 ${failures}건`);
    else if (failures >= 15) offer('burst-same-source', 0.8, `실패 ${failures}건`);
    else if (failures >= 3) offer('burst-same-source', 0.55, `실패 ${failures}건`);
    // 패턴 2: 여러 계정에 같은 비밀번호
    if (accounts >= 15) offer('spray-many-accounts', 1, `계정 ${accounts}개`);
    else if (accounts >= 8) offer('spray-many-accounts', 0.95, `계정 ${accounts}개`);
    else if (accounts >= 5) offer('spray-many-accounts', 0.85, `계정 ${accounts}개`);
    else if (accounts >= 3) offer('spray-many-accounts', 0.55, `계정 ${accounts}개`);
    // 패턴 3: 한 계정에 반복 대입(성공 없음)
    if (sameAccount && failures >= 15 && !succeeded) offer('guess-single-account', 0.92, `실패 ${failures}건`);

    if (best.score === 0) {
      return { action: 'record', confidence: round2(tagged ? 0.1 : 0.02), reason: '로그인 실패 연속·계정 확산 패턴과 맞지 않음' };
    }
    let confidence = best.score;
    if (level >= 10) confidence += 0.1;
    else if (level <= 5) confidence -= 0.05; // 낮은 수준은 한 단계만 낮춥니다. 패턴이 맞는 애매한 경보는 알림으로 남습니다.
    if (succeeded) confidence -= 0.05; // 실패 뒤 성공은 본인 오타일 수 있어 한 단계 낮춥니다.
    if (!tagged && best.score < 1) confidence -= 0.05;
    // 막으려면 출발 주소가 분명해야 합니다. 주소가 없으면 알림까지만.
    if (!IPV4.test(String(data.srcip ?? ''))) confidence = Math.min(confidence, 0.7);
    confidence = round2(confidence);

    const pattern = PATTERNS.find((p) => p.id === best.id);
    const reason = `${pattern.name} (${best.detail}, 규칙 수준 ${level})`;
    if (confidence >= BLOCK_AT) return { action: 'block', confidence, reason };
    if (confidence >= ALERT_AT) return { action: 'alert', confidence, reason };
    return { action: 'record', confidence, reason };
  } catch {
    return { action: 'record', confidence: 0, reason: '경보를 읽지 못해 기록만 남김' };
  }
}
