// XDR-02 웹 주입 판단 모듈. 이 파일 하나만으로 혼자 계산해서 답합니다.
// (다른 파일·패키지를 쓰지 않고, 파일을 읽거나 쓰지 않으며, 바깥에 묻지 않습니다.)
// 아래 패턴은 xdr/web-injection/patterns.json 에서 옮겨 적은 것입니다.
const PATTERNS = [
  {
    "id": "sql-fragment",
    "name": "요청 인자 안의 SQL 구문 반복",
    "condition": "같은 주소의 요청에 SQL 구문 표기가 8번 이상 반복됨(주소 안의 union select, or 1=1, 주석 표기 포함)",
    "evidence": "MITRE ATT&CK T1190 Exploit Public-Facing Application: 공개 앱의 입력 칸에 SQL 구문을 넣어 조회를 조작하는 것이 대표적인 악용 경로입니다."
  },
  {
    "id": "script-tag",
    "name": "스크립트 태그 삽입 표식",
    "condition": "요청 인자에 스크립트 태그(<script)나 스크립트 삽입 표식이 8번 이상 반복됨",
    "evidence": "MITRE ATT&CK T1190 Exploit Public-Facing Application: 입력 값에 스크립트를 심어 공개 앱이 그대로 실행하게 하려는 시도입니다."
  },
  {
    "id": "path-traversal",
    "name": "경로 거슬러 올라가기(../) 반복",
    "condition": "경로 인자에 ../ 또는 경로 이탈 표기가 8번 이상 반복됨",
    "evidence": "MITRE ATT&CK T1190 Exploit Public-Facing Application: 경로를 거슬러 올라가 허용되지 않은 파일에 닿으려는 공개 앱 악용 형태입니다."
  },
  {
    "id": "command-separator",
    "name": "명령 구분자 삽입",
    "condition": "요청 인자에 명령 구분자 표기(; | && 등)가 8번 이상 반복됨",
    "evidence": "MITRE ATT&CK T1190 Exploit Public-Facing Application: 입력 값에 명령 구분자를 끼워 서버 명령을 덧붙이려는 시도입니다."
  }
];

const BLOCK_AT = 0.85;
const ALERT_AT = 0.5;
const REPEAT_AT = 8;

const toInt = (value) => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
const round2 = (value) => Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/u;

// 패턴별 표식: 설명 문장(한국어)과 주소 안의 실제 형태를 함께 봅니다.
const MARKERS = {
  'sql-fragment': {
    text: /SQL\s*구문|SQL\s*표식|데이터베이스\s*조회/u,
    url: /union\s+select|\bor\s+1\s*=\s*1|'\s*or\s*'|;\s*drop\s|sleep\s*\(|--\s*$/iu,
  },
  'script-tag': {
    text: /스크립트\s*삽입|스크립트\s*표식|스크립트\s*태그/u,
    url: /<\s*script|javascript:|onerror\s*=/iu,
  },
  'path-traversal': {
    text: /거슬러\s*올라가|경로\s*이탈/u,
    url: /\.\.\/.*\.\.\/|\.\.\\.*\.\.\\/u,
  },
  'command-separator': {
    text: /명령\s*구분자/u,
    url: /(?:;|\|\||&&)\s*(?:cat|ls|id|whoami|wget|curl)\b/iu,
  },
};

export function decide(alert) {
  try {
    const rule = alert && typeof alert === 'object' ? alert.rule ?? {} : {};
    const data = alert && typeof alert === 'object' ? alert.data ?? {} : {};
    const level = toInt(rule.level);
    const text = String(rule.description ?? '');
    let url = String(data.url ?? '');
    try { url = decodeURIComponent(url); } catch { /* 해석할 수 없으면 원문 그대로 봅니다. */ }
    const mitre = Array.isArray(rule.mitre) ? rule.mitre.map(String) : [];
    const tagged = mitre.some((id) => id.startsWith('T1190'));
    const repeats = toInt(data.count);
    // "수업 단어", "~는 아닙니다" 같은 설명은 표식으로 세지 않습니다.
    const denied = /아닙니다|없습니다|수업/u.test(text);

    const hits = [];
    for (const pattern of PATTERNS) {
      const marker = MARKERS[pattern.id];
      if (!marker) continue;
      if ((!denied && marker.text.test(text)) || marker.url.test(url)) hits.push(pattern);
    }

    if (hits.length === 0) {
      // 표식은 없지만 센서가 공개 앱 악용으로 표시한 경보는 알림까지만 남깁니다.
      if (tagged && level >= 5) {
        return { action: 'alert', confidence: round2(level >= 8 ? 0.55 : 0.5), reason: '센서가 공개 앱 악용으로 표시했지만 주입 표식은 확인되지 않음' };
      }
      return { action: 'record', confidence: round2(tagged ? 0.1 : 0.02), reason: '주입 패턴과 맞지 않는 정상 요청' };
    }

    let confidence;
    if (repeats >= REPEAT_AT) confidence = 0.8 + 0.05 * Math.min(hits.length - 1, 2);
    else if (repeats >= 3) confidence = 0.7;
    else confidence = 0.55;
    if (repeats >= REPEAT_AT) confidence += level >= 10 ? 0.1 : 0.05;
    if (!tagged) confidence -= 0.05;
    // 막으려면 같은 출발 주소가 분명해야 합니다. 주소가 없으면 알림까지만.
    if (!IPV4.test(String(data.srcip ?? ''))) confidence = Math.min(confidence, 0.7);
    confidence = round2(confidence);

    const names = hits.map((p) => p.name).join(', ');
    const reason = `${names} (반복 ${repeats}번, 규칙 수준 ${level})`;
    if (confidence >= BLOCK_AT) return { action: 'block', confidence, reason };
    if (confidence >= ALERT_AT) return { action: 'alert', confidence, reason };
    return { action: 'record', confidence, reason };
  } catch {
    return { action: 'record', confidence: 0, reason: '경보를 읽지 못해 기록만 남김' };
  }
}
