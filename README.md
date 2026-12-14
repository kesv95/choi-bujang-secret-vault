# BYTE BACK 방어전 · 최 부장의 비밀 자료실

이 저장소는 방어전 시작 틀에서 만든 학생 본인의 Public 저장소입니다. 모든 메모는 실습을 위해 만든 가상 자료이고, 실제 개인정보·토큰·비밀키는 넣지 않습니다. 코딩 도구는 [AGENTS.md](AGENTS.md)를 먼저 읽고 한 번에 한 단계만 고칩니다.

## 현재 단계: 12단계 「탈환 작전실을 완성합니다」

`aleph.config.json`의 `step`은 12입니다. 1~11단계의 방어(로그인·소유자 검사·판정기 규칙·탐지·복원·기기 승인과 요청 서명)는 그대로 두고, 이 자료실 안에 **탈환 작전실** 화면과 **정상·금지 요청 실측 표 절차**를 더했습니다.

### 학생이 만든 것과 제공된 것 (출처)

| 구분 | 내용 |
|---|---|
| **학생(본인)이 만든 것** | `src/decider.mjs`(규칙 3개), `src/detect.mjs`(`burst_read`), `api/*.js`·`src/*.mjs`의 로그인 검증 사용·소유자 검사·복원·기기 승인·요청 서명, `public/index.html`(자료실·기기 승인·탈환 작전실 화면), `public/sw.js`·manifest, `scripts/matrix-run.mjs`, `src/ops-summary.mjs`, 시험 코드 |
| **제공된 것(ALEPH SDP 엔진·시작 틀)** | ALEPH SDP 엔진(요청 앞에서 신원·기기·경로를 확인하고 `docs/DECIDER_REQUEST.md`의 판정 계약으로 학생 판정기를 부르는 운영 쪽 엔진), 심판 서버와 `judgeIssuer`, 시작 틀(`api/auth.js`·`api/notes.js`의 뼈대, `src/verify-login.mjs`, `scripts/bundle.mjs`, `package/` 양식). 이 저장소는 엔진을 복제하거나 흉내 내지 않고, 엔진 코드는 들어 있지 않습니다. |
| 외부 서비스 | Supabase(로그인·DB), Vercel(배포·서버 함수) |

### 탈환 작전실 화면 (제작 1)

- 위치: 로그인하고 이 기기가 승인된 뒤 나오는 자료실 화면의 "탈환 작전실" 칸에서 **"서버에서 지금 상태 불러오기"**를 누릅니다. 요청은 `GET /api/ops/summary`이고, 승인된 기기의 **서명된 요청**만 받습니다(없으면 401, 로그인이 없으면 401).
- 화면에 보이는 것은 모두 서버가 방금 **실제로 실행하거나 읽은** 값이며, 응답 머리글 `X-Request-Id`를 화면에 같이 보여 줍니다.
  - **판정기**: 규칙 이름·자원 구역, 그리고 서버가 `src/decider.mjs`의 `decide()`에 가상 요청 10건을 넣어 얻은 실제 결과와, 표에 따로 적어 둔 기대값의 비교(`src/ops-summary.mjs`의 `DECIDER_CASES`).
  - **탐지**: `burst_read` 기준(10분·120건 초과)과, 서버가 `detect()`에 가상 사건 5묶음을 넣은 실제 결과.
  - **회수 상태**: 내 `devices` 등록부의 승인·대기·회수 개수. 탐지의 회수 제안을 집행하는 연결은 **없음**(제안만)이라고 그대로 적습니다.
  - **복구 버전**: 검증된 안전 정책 사본의 버전(해시 앞 12자리)과 지금 정책과 다른 항목 수, 내 메모 복원 사본 건수, 내 감사 기록 건수(이벤트 이름별).
  - **실측 기록**: 아래 표(`public/verification-matrix.json`)의 건수와 줄별 결과. 이 줄들은 **고정된 과거 실행 기록**이며 화면이 지금 보낸 것이 아니라고 화면에 적습니다.
- 가상 메모 본문·토큰·기기 비밀·다른 사용자의 기록은 가져오지도 보여 주지도 않습니다. 성공 문구로 통과를 대신하지 않고, 기대와 다르면 "불일치", 실행하지 않았으면 "미실행"으로 표시합니다.

### 정상·금지 요청 실측 표 (제작 2)

- 절차: `npm run matrix:run`(`scripts/matrix-run.mjs`). 환경변수 `ALEPH_BASE_URL`, `ALEPH_A_EMAIL`, `ALEPH_A_PASSWORD`, `ALEPH_B_EMAIL`, `ALEPH_B_PASSWORD`(가상 시험 계정 둘, 비밀번호는 환경변수로만)를 넣고 실행하면 배포 주소에 실제 요청을 보내 `docs/VERIFICATION_MATRIX.md`와 `public/verification-matrix.json`을 씁니다. 매번 새 시험 계정을 쓰세요(승인된 기기 쿠키를 저장하지 않기 때문입니다).
- 표의 줄: ID, 단계, 요청, **기대**, **실제 API 결과**, **요청 ID**(서버 머리글 `X-Request-Id`), 확인 시각, 일치 여부. 정상 요청(허용)과 금지 요청(거부)이 모두 들어 있고, 6~9단계 판정기·탐지는 배포된 서버가 가상 요청으로 직접 실행한 결과(`/api/ops/summary`)를 옮긴 줄입니다.
- **41종 시험**: 방어전 괴물 41종(상황실의 "잡은 괴물 n / 41")의 판정은 심판 서버의 결과만 근거입니다. 이 표의 통과 건수를 41종 통과로 세지 않으며, 이 저장소는 41종 전체 목록을 갖고 있지 않아 일대일로 대응시키지도 않았습니다. 이 표가 직접 보낸 것은 아래 "12단계 실행 기록"의 줄뿐이고, 나머지는 **미실행**입니다.

### 설치·실행·중지·복구 (제작 3, 검사한 커밋 기준)

검사 기준 커밋은 제출할 때 배포 주소의 `/aleph.json`이 알려 주는 `commit` 값입니다(README가 자기 커밋 번호를 적을 수 없으므로 이 파일에 번호를 쓰지 않습니다).

1. **설치**: Node 22 이상, `npm install`. Supabase 프로젝트를 만들고 SQL Editor에서 `supabase/schema.sql`을 실행합니다(`notes`·`notes_backup`·`notes_audit`·`devices`). Vercel에 새 프로젝트로 연결하고 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`의 **이름만** 맞춰 값은 Vercel 비밀 입력란에 넣습니다. `aleph.config.json`의 `publicAppUrl`·`repoUrl`·`identityProvider`를 내 값으로 고칩니다(`judgeIssuer`는 바꾸지 않습니다).
2. **실행**: Vercel에 배포하면 `npm run build`가 공개 폴더를 만들고 `api/notes.js`·`api/auth.js`가 서버 함수로 뜹니다. 화면에서 가입·로그인 → "이 기기 승인 요청" → 비밀번호 다시 확인 → 자료실이 열립니다.
3. **시험**: `npm run test:device`(기기·서명 11건), `npm run test:ops`(작전실 요약 5건), `npm run test:restore`, `npm run test:r5`, `npm run test:package`, `npm run matrix:run`(배포 주소 실측), `npm run bundle`(자기 점검).
4. **중지**: 서버 함수는 Vercel 프로젝트의 배포를 내리거나 Supabase 프로젝트를 일시 중지하면 멈춥니다. 앱만 막고 싶으면 승인된 기기를 모두 회수(작전실의 "내 기기" 목록)하면 새 요청이 `DEVICE_NOT_APPROVED`로 거부됩니다.
5. **복구**: 메모 한 건은 `POST /api/notes/restore`. 안전 정책은 `npm run policy:diff` → `npm run policy:restore -- --apply`(검증된 사본 `policy/verified-policy.json` 기준, 시험 사본만 되돌립니다). 승인된 기기를 모두 잃었을 때는 Supabase SQL Editor에서 그 계정의 `devices` 행을 직접 지워야 새 기기를 비밀번호로 승인할 수 있습니다. 이전 배포로 돌아가려면 Vercel Deployments에서 직전 정상 배포를 Promote 합니다. 기존 자료를 지우는 명령은 쓰지 않습니다.

### 12단계 실행 기록 (2026-12-14, 배포 주소에서 직접 실행)

- 실행한 표: `docs/VERIFICATION_MATRIX.md`(60줄: 실행 59줄, 기대와 일치 59줄, 불일치 0줄, 미실행 1줄). 이 표는 새 가상 시험 계정 `step12.a@example.com`·`step12.b@example.com`로 만들었고, 실행 시점의 배포 커밋은 표 머리에 적혀 있습니다(`8d05bd74c3c0`). 이 실행 뒤에 바뀐 것은 `api/notes.js`가 정책 파일을 함수에 포함시키도록 경로를 글자 그대로 적은 것 하나입니다(작전실 요약의 "복구 버전" 칸만 영향).
- **표의 첫 시험에서 불일치 1건이 나왔습니다**: 두 번째 기기가 틀린 비밀번호로 승인을 시도하면 401이 나올 줄 알았는데, 실제로는 이미 승인된 기기가 있어서 비밀번호를 보기 전에 403(`APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED`)이 났습니다. 코드가 아니라 기대값이 틀렸고(비밀번호가 맞는지 추측할 틈을 주지 않는 쪽이 더 안전), 기대값을 고친 뒤 `틀린 비밀번호 → 401 PASSWORD_NOT_CONFIRMED`는 첫 기기 줄(M15)로 따로 확인했습니다. 시험 계정의 기기 행을 지우고 새로 실행한 결과가 위 표입니다.
- **화면의 수치와 서버 기록의 대조(직접 실행)**: 새 가상 시험 계정 `step12.c@example.com`으로 브라우저에서 기기를 승인하고 가상 메모 두 건을 만든 뒤 작전실 화면을 불러왔습니다. 화면은 승인 기기 1·메모 복원 사본 2건·감사 기록 2건(`note_created` 2)을 보여 주었고, 같은 시각 Supabase SQL Editor에서 이 계정의 `devices`(approved 1), `notes_backup`(2), `notes_audit`(`note_created` 2)를 세어 보니 같았습니다. 정책 사본은 버전 `03419603a19e`, 지금 정책과 다른 항목 0개로 표시됐습니다.
- 시험 코드: `test/device-gate.test.mjs` 11건, `test/ops-summary.test.mjs` 5건. 이 환경에서 `npm`·`node --test`가 파일 경로를 열지 못해, 필요한 소스를 한 파일로 합쳐 `node`로 직접 실행했고 모두 통과했습니다. `npm run test:*` 명령 자체는 실행하지 못했습니다.

미실행:
- 방어전 괴물 41종 전체. 위 표가 보낸 요청을 41종 통과로 세지 않습니다. **미실행**입니다.
- 표의 M04(공개 키로 원본 Supabase 자료 API를 직접 조회): 공개 키 값을 넣지 않아 실행하지 않았습니다. **미실행**입니다.
- `npm install`, `npm run bundle`, `npm run decider:test`, `npm run detect:test`, `npm run test:r5`·`test:package`·`test:restore`·`policy:*` 명령: 이 환경에서 실행하지 못했습니다. **미실행**입니다.
- 앱 설치 화면(beforeinstallprompt)과 오프라인 안내 화면, 서버리스 인스턴스가 여러 개일 때의 서명 재사용 방지: 직접 확인하지 않았습니다. **미실행**입니다.
- 탐지의 회수 제안을 실제로 집행하는 연결: 이 앱에는 없습니다. 작전실 화면에도 "제안만, 미연결"로 표시합니다.
- `package/`의 배포 안내(`README.md`·`ARCHITECTURE.md`·`DEMO.md`·`SELF-CHECK.md`·`THREAT-INTEL.md`)는 시작 틀 양식 그대로이며 4차 패키징 단계에서 채웁니다. 이 단계에서는 `package/POLICIES.md`의 규칙 표에 11·12단계 줄만 더했습니다.

## 이전 단계: 11단계 「나만의 접속 앱을 완성합니다」

(11단계 당시 기록입니다. 지금은 `step`이 12입니다.) 1~10단계의 접근 규칙(`src/decider.mjs`, `allowedRoutes`, DB 접근 정책, 복원 경로)은 그대로 두고, 자료실 화면을 설치형 웹앱으로 다듬고 **서버가 승인한 기기에서만 자료실이 열리게** 했습니다. 따로 설치하는 접속 프로그램은 만들지 않았습니다.

### 무엇을 더했나

- **설치형 웹앱 설정**: `public/manifest.webmanifest`(이름·시작 위치·standalone 표시·아이콘), `public/icon*.png`·`icon.svg`, `public/sw.js`(서비스 워커). 서비스 워커는 화면 껍데기(`/`, manifest, 아이콘)만 보관해 오프라인에서도 앱이 열리게 합니다. `/api/` 요청은 가로채지 않으므로 로그인 정보·기기 승인 정보·메모는 이 기기에 저장하지 않습니다. 오프라인이면 화면에 "오프라인입니다…" 안내가 뜹니다. **앱으로 설치했다는 사실은 서버에 아무 신뢰도 주지 않습니다.** 설치해도 아래 승인 절차를 똑같이 거칩니다.
- **기기 승인 화면**: 로그인한 뒤 화면이 `POST /api/devices/status`로 이 기기의 상태(없음·승인 대기·승인됨·회수됨)를 서버에 묻습니다. **승인 전에는 메모 칸도 목록도 보이지 않고, 메모 요청도 보내지 않습니다.** 승인된 기기에서만 기존 자료실 화면이 열립니다.
- **서버가 승인을 정합니다** (`src/device-routes.mjs`):
  - 기기 비밀은 서버가 만든 무작위 값이며 JS가 읽을 수 없는 `HttpOnly; Secure; SameSite=Strict` 쿠키(`aleph_dev`, `Path=/api`)에만 있습니다. DB(`devices` 테이블)에는 SHA-256 지문만 저장합니다. **기기 키·토큰을 localStorage·sessionStorage·IndexedDB에 넣지 않습니다.**
  - 첫 기기: 승인 대기 상태에서 비밀번호를 다시 입력하면 **서버가** Supabase Auth로 직접 확인한 뒤 승인합니다. 화면의 버튼만으로는 승인되지 않습니다. 틀리면 401(`PASSWORD_NOT_CONFIRMED`)입니다.
  - 이미 승인된 기기가 있으면 새 기기는 비밀번호만으로 승인되지 않습니다(403 `APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED`). 승인된 기기가 "내 기기" 목록에서 **서명된 요청**으로 승인·거부·회수해야 합니다(`/api/devices/decide`, `/api/devices/revoke`).
  - 로그인한 학생(브라우저)의 `/api/notes` 요청은 승인된 기기의 쿠키가 없으면 403(`DEVICE_NOT_APPROVED`)입니다.
- **요청 서명** (`src/device-gate.mjs`): 승인된 기기만 서버에서 서명 키를 받고, 키는 탭 메모리에만 둡니다(서버 비밀·사용자·기기·한 시간 구간으로 만든 HMAC 키). 메모 요청마다 `X-Aleph-Signature: v1.<시각>.<nonce>.<키 구간>.<서명>`을 보냅니다. 서명 대상은 **메서드·경로·본문 지문·시각·nonce·기기 ID**입니다.
  - 서명이 없으면 401 `SIGNATURE_REQUIRED` (설치형 앱이 서명 없이 보호 요청을 보내는 공격).
  - 서명한 뒤 경로를 바꾸면(다른 메모 ID, 다른 동작) 서버가 실제로 받은 경로로 다시 계산한 값과 맞지 않아 401 `SIGNATURE_INVALID`.
  - 서명한 뒤 본문(수정 내용)을 바꾸면 본문 지문이 달라져 401 `SIGNATURE_INVALID`.
  - 시각이 60초 넘게 어긋나면 `SIGNATURE_EXPIRED`, 키 구간이 지났으면 `SIGNATURE_KEY_EXPIRED`, 같은 nonce를 다시 쓰면 `SIGNATURE_REPLAY`입니다.
- `vercel.json`에 `/api/devices/:action` 재작성(같은 함수 `api/notes.js`의 `?device=`)과 `/sw.js` 헤더를 더했습니다. 새 서버 함수 파일은 만들지 않았습니다(`package/baseline-functions.json` 기준표 유지).
- `supabase/schema.sql`에 `devices` 테이블을 더했습니다(RLS 켬, `public`·`anon`·`authenticated` 권한 회수, 서버 전용 키만 접근). `policy/verified-policy.json`은 이 세 문장을 포함해 다시 만들었습니다(`devices` DB 문장 3개만 추가됨).
- `src/decider.mjs`는 바꾸지 않았습니다. 판정기 요청 계약(`docs/DECIDER_REQUEST.md`)에는 기기 승인 값이 없으므로 `request.device` 같은 값을 읽지 않고, 기기 승인은 판정기가 아니라 서버 함수가 정합니다. `RULE_IDS`는 그대로 세 개입니다.

### 11단계 확인 순서

1. `npm install`, `npm run test:device`(서명·쿠키·저장소 시험 8건과 서버 흐름 시험 3건, 모두 11건).
2. 시크릿 창에서 배포 주소로 로그인합니다. **승인 전**: 메모 칸이 보이지 않고 "승인되지 않았습니다" 안내만 나와야 합니다. `/api/notes`를 로그인 토큰만으로 부르면 403 `DEVICE_NOT_APPROVED`여야 합니다.
3. "이 기기 승인 요청" → 비밀번호 다시 입력 → 승인. 기존 메모 화면(추가·수정·삭제·로그아웃)이 그대로 열려야 합니다.
4. 서명 없이 토큰과 기기 쿠키만으로 `/api/notes`를 부르면 401 `SIGNATURE_REQUIRED`여야 합니다.
5. `npm run bundle`은 manifest·서비스 워커 공개 여부와 로그인 없는 기기 경로 401을 점검합니다(심판 판정이 아닙니다).

### 11단계에서 알려진 한계 (솔직히)

- **심판·운영 엔진 토큰**: `who.kind === 'judge'` 토큰은 이 앱의 기기 쿠키·서명을 거치지 않습니다. 계약 문서대로 운영 엔진(릴레이)이 기기와 경로를 먼저 확인하기 때문이며, 이 앱이 그 확인을 대신하지 않습니다.
- **nonce 재사용 방지는 서버 인스턴스 안에서만** 기억합니다. 서버리스 인스턴스가 여러 개이면 60초 창 안의 재전송을 다른 인스턴스가 못 막을 수 있습니다. 시각 창(60초)과 경로·본문 서명이 남은 방어입니다.
- 서명 키는 탭 메모리에 있으므로, 그 탭의 스크립트가 탈취되면(XSS) 키도 쓰일 수 있습니다. 대신 키를 저장소에 남기지 않고 한 시간마다 바뀝니다. 승인된 기기를 모두 잃으면 앱 안에서는 새 기기를 승인할 수 없고, Supabase에서 `devices` 행을 직접 정리해야 합니다.
- 오프라인에서는 보호 자료를 보여 주지 않습니다(저장하지 않습니다).
- 시험 상태: 아래 "11단계 실행 기록"에 직접 실행한 것만 적습니다. 적지 않은 것은 **미실행**입니다.

### 11단계 실행 기록 (2026-12-14, 배포 주소에서 직접 실행)

시험 계정 `step11.a@example.com`(가상 주소, Supabase 대시보드에서 만든 시험용)으로 `https://choi-bujang-secret-vault-dzkt.vercel.app`을 시험했습니다. 시험 계정과 `devices` 행은 지우지 않고 남겼습니다.

직접 확인한 결과:

1. **승인 전**: 로그인하면 "이 기기는 아직 승인되지 않았습니다" 화면만 나오고 메모 칸·목록이 없었습니다(`#vault`가 숨김 상태).
2. **승인**: "이 기기 승인 요청" 뒤 틀린 비밀번호로 승인하면 "비밀번호가 맞지 않습니다"(서버 401)였고 메모 칸은 계속 숨김이었습니다. 맞는 비밀번호로 승인하자 서버가 승인했고 기존 화면(메모 추가·수정·삭제·로그아웃)이 열렸습니다. 로그아웃 뒤 다시 로그인하면 같은 기기가 곧바로 열렸습니다.
3. **저장소**: 승인 뒤 `localStorage`·`sessionStorage`·`document.cookie`·IndexedDB 목록이 모두 비어 있었습니다(기기 쿠키는 HttpOnly라 JS에 보이지 않습니다).
4. **서명 시험(같은 브라우저, 승인된 기기)**: 서명 없이 토큰만 보낸 `GET /api/notes` → 401 `SIGNATURE_REQUIRED`. 올바르게 서명한 `GET`·`PUT` → 200. A 메모로 서명하고 B 메모 경로로 보낸 `PUT` → 401 `SIGNATURE_INVALID`(경로 변경). 서명한 본문과 다른 본문을 보낸 `PUT` → 401 `SIGNATURE_INVALID`(본문 변경). `GET`으로 서명하고 `DELETE`로 보낸 요청 → 401 `SIGNATURE_INVALID`(메서드 변경). 같은 서명을 두 번 보내면 두 번째는 401 `SIGNATURE_REPLAY`. 기기 쿠키 없이 보내면 403 `DEVICE_NOT_APPROVED`. 거부된 요청 뒤에도 메모 내용은 서명한 정상 요청의 결과 그대로였습니다.
5. 로그인 없이 `/api/devices/status`와 `/api/notes`는 401, `/manifest.webmanifest`는 200(JSON), `/sw.js`는 200이었습니다.
6. 시험 코드 `test/device-gate.test.mjs`의 11건은 이 환경에서 `npm`·`node --test`가 파일 경로를 열지 못해 코드를 한 파일로 합쳐 `node`로 직접 실행했고, 11건 모두 통과했습니다. `npm run test:device` 명령 자체는 실행하지 못했습니다.

미실행:
- `npm install`, `npm run bundle`, `npm run decider:test`, `npm run detect:test`, `npm run test:r5`·`test:package`·`test:restore`: 이 환경에서 실행하지 못했습니다. **미실행**입니다.
- 두 번째 기기를 승인된 기기에서 승인·거부·회수하는 흐름: 가짜 등록부를 쓴 시험 코드로만 확인했고, 배포 주소에서는 실행하지 않았습니다. **미실행**입니다.
- 서버리스 인스턴스가 여러 개일 때의 nonce 재사용 방지, 앱 설치 화면(beforeinstallprompt)과 오프라인 안내 화면: 실행하지 않았습니다. **미실행**입니다.
- 1~10단계 규칙의 전용 시험 요청(등록 기기·추가 확인·구역·회수 제안·복원)을 이번에 다시 보내지 않았습니다. 다만 심판 토큰 경로는 바꾸지 않았습니다. **미실행**입니다.

## 이전 단계: 10단계 「백업에서 자료실을 되살립니다」

(10단계 당시 기록입니다. 지금은 `step`이 11입니다.) 1~9단계의 접근 규칙(`src/decider.mjs`의 규칙 세 개, `allowedRoutes`, DB 접근 정책)과 `src/detect.mjs`의 `burst_read`는 그대로 두고, 침해 뒤에 되돌릴 수 있는 사본과 복원 절차를 더했습니다.

### 안전 정책과 검증된 사본 (`scripts/policy-backup.mjs`, `policy/`)

- **안전 정책**: `src/decider.mjs`의 규칙 이름과 자원 구역, `aleph.config.json`의 `allowedRoutes`·`restoreRoute`, `supabase/schema.sql`의 DB 접근 정책 문장(권한 회수·부여, RLS, 정책).
- **검증된 사본**: `policy/verified-policy.json`에 정책과 SHA-256 해시를 함께 저장했습니다(`npm run policy:snapshot`으로 다시 만듭니다). 사본이 없거나 해시가 맞지 않으면 모든 비교·복원이 `중단`됩니다.
- **침공 흉내**: `npm run policy:simulate`가 검증된 사본을 복사한 **시험 사본**(`policy/test-policy.json`)에서 허용 경로 한 줄(`GET /api/notes`)을 일부러 더합니다. 운영 정책 파일은 읽기만 하고 고치지 않습니다.
- **복원 전 확인**: `npm run policy:diff`는 복원할 버전(해시 앞 12자리)과 변경 범위(바뀐 항목 목록)만 보여 줍니다. `npm run policy:restore`는 같은 내용을 보여 주기만 하고, `npm run policy:restore -- --apply`를 붙여야 시험 사본을 검증된 버전으로 되돌립니다. 되돌린 기록은 `policy/restore-audit.log`에 덧붙입니다(지우지 않습니다). 다른 서비스 규칙과 감사 이력은 건드리지 않습니다.
- `npm run policy:verify`는 사본의 해시와, 지금 운영 정책이 사본과 얼마나 다른지 보여 줍니다(정책을 일부러 바꿨다면 차이가 나옵니다. 그때는 `policy:snapshot`으로 새 사본을 만들기 전에 차이를 직접 검토하세요).

### 메모 한 건 복원 (서버 경로)

- **복원 경로**: `POST /api/notes/restore` (`aleph.config.json`의 `restoreRoute`). 본문은 `{"id": "<메모 UUID>"}`이고 로그인한 사용자의 **자기 메모**만 다룹니다. 대상을 안 적으면 내 사본이 정확히 한 건일 때만 그 메모로 봅니다.
- **사본**: 메모를 만들 때(`POST /api/notes`) 그 시점의 제목·내용을 `notes_backup`에 검증된 사본으로 저장합니다(메모 ID 하나에 사본 하나, 서버 전용 키만 접근). 수정·삭제는 사본을 바꾸지 않으므로, 복원은 "만든 시점(또는 마지막으로 백업한 시점)"의 내용으로 돌아갑니다. 정상 수정 뒤 새 기준으로 삼으려면 `POST /api/notes/backup`(본문 `{"id": ...}`)을 부르세요.
- **복원 규칙**: 사본의 ID·소유자·제목·내용으로 해시를 **다시 계산**해 저장된 해시와 같을 때만 그 한 건을 되돌립니다. 메모가 바뀌었으면 사본 내용으로 수정하고, 지워졌으면 같은 ID로 다시 만듭니다. 이미 같으면 아무것도 바꾸지 않습니다. 다른 메모는 건드리지 않습니다.
- **응답**: `{restored, changed, id, owner_id, content_sha256, backup_taken_at, verified}`. 서버는 되돌린 직후 메모를 다시 읽어 ID·소유자·내용 해시가 사본과 같을 때만 `verified`를 돌려줍니다. `content_sha256`는 사본의 해시이며 복원된 메모를 같은 방법으로 해시하면 같습니다.
- **거부**: 사본이 없으면 404(`NO_BACKUP`), 사본 해시가 맞지 않으면 409(`BACKUP_CORRUPT`), 같은 ID를 다른 사람이 쓰고 있으면 409(`NOTE_ID_IN_USE`), 되돌린 뒤 다시 읽은 값이 사본과 다르면 409(`RESTORE_MISMATCH`)이며 아무것도 덮어쓰지 않습니다. 남의 메모 ID는 내 사본이 없으므로 404입니다. 로그인이 없으면 401, `owner_id`를 다른 사람으로 보내면 403입니다.
- **감사 기록**: `notes_audit`에 메모 생성·수정·삭제·백업·복원(허용·거부)을 이벤트 이름과 해시로만 덧붙입니다. 내용은 기록하지 않고, 이 테이블에는 수정·삭제 권한이 없습니다(서버 키도 SELECT·INSERT만).
- **시험 대상(시험 계정 B의 가상 메모)**: ID `5b0c2a1e-7d34-4f6b-9a10-0b0b0b0b0b01`. 서비스는 `notes`이고 경로는 `POST /api/notes`(만들기·사본 저장), `PUT`/`DELETE /api/notes/<id>`(변조 흉내), `POST /api/notes/restore`(복원)입니다. 이 ID의 실제 메모는 저장소에 넣지 않았습니다(시험 때 B 계정으로 만듭니다).
- 판정기의 `allowedRoutes`에는 복원 경로를 넣지 않았습니다. 복원은 판정기가 아니라 서버 함수(`api/notes.js`)가 로그인 검증과 소유자 대조로 지키는 별도 경로입니다.

### 10단계 확인 순서 (복구 뒤 1~9단계 재시험)

1. `npm install`, `npm run test:restore`(복원 5건·정책 사본 3건), `npm run policy:verify`, `npm run policy:simulate`, `npm run policy:diff`, `npm run policy:restore`(확인만), `npm run policy:restore -- --apply`, 다시 `npm run policy:diff`(0개 항목).
2. 배포 주소에서 B 계정으로 로그인해 위 시험 ID로 메모를 만들고(사본 저장), `PUT`으로 내용을 바꾼 뒤 `POST /api/notes/restore`를 부릅니다. 그다음 **복원 응답을 백업 사본과 대조합니다**:
   - 응답의 `id`가 시험 ID이고 사본(`notes_backup`의 `note_id`)과 같은지,
   - 응답의 `owner_id`가 B 계정의 사용자 ID이고 사본의 `owner_id`와 같은지,
   - 응답의 `content_sha256`가 사본의 `content_sha256`와 같고, 복원된 메모를 `GET /api/notes/<id>`로 읽어 `SHA-256(JSON.stringify([id, owner_id, title, body]))`로 직접 계산한 값과도 같은지(`src/notes-store.mjs`의 `contentHash`와 같은 계산입니다),
   - 응답의 `verified`가 `{id:true, owner_id:true, content_sha256:true}`인지.

   서버도 복원 직후 메모를 다시 읽어 이 세 값을 사본과 대조하고, 하나라도 다르면 409(`RESTORE_MISMATCH`)를 돌려줍니다. 다른 메모(예: 두 번째 시험 메모)와 감사 기록은 그대로여야 합니다. 삭제한 뒤에도 같은 방법으로 되살아나야 합니다.
3. 복구 뒤 1~9단계를 다시 봅니다: `npm run decider:test`, `npm run detect:test`, `npm run test:r5`·`npm run test:package`, 그리고 4단계 A·B 계정 절차(로그인 없이 `/api/notes`는 401, B가 A의 메모를 `GET`/`PUT`/`DELETE`하면 404, `owner_id`를 바꾸면 403, 공개 키로 원본 자료 API를 직접 부르면 권한 오류).
4. 위 항목은 직접 실행한 결과만 근거로 적으세요. 이 README를 쓸 때 아직 실행하지 않은 시험은 **미실행**입니다.

### 10단계 실행 기록

#### 현재 보존 절차의 기록 (2026-12-11, 재대조 추가 후 배포본)

감사 기록을 보존하는 시험입니다. 시험 계정 A·B(`step10.a@example.com`, `step10.b@example.com`, 가상 주소)를 새로 만들어 시험했습니다. **이번에는 감사 기록(`notes_audit`)과 메모 사본(`notes_backup`)을 지우지 않았고, 시험 계정과 시험 메모도 그대로 남겨 두었습니다.**

직접 확인한 결과:

1. B가 시험 ID `5b0c2a1e-7d34-4f6b-9a10-0b0b0b0b0b01`로 메모를 만들고, 두 번째 시험 메모(`...0b02`)도 만들었습니다. `PUT`으로 제목·내용을 바꾼 뒤 `POST /api/notes/restore`를 부르니 200으로 원래 제목·내용으로 돌아왔습니다.
2. 삭제(`DELETE`) 뒤 `GET`은 404였고, 복원하니 200 `restored:true`로 같은 ID가 되살아났습니다. 이미 같은 상태에서 다시 복원하면 `restored:false, changed:false`였습니다.
3. 복원 응답을 사본과 대조했습니다. 응답 `id`는 시험 ID, `owner_id`는 B의 사용자 ID, `content_sha256`는 `1df62cf0...b53987`이었고, 복원된 메모를 읽어 `SHA-256(JSON.stringify([id, owner_id, title, body]))`로 직접 계산한 값과 같았습니다. 응답의 `verified`는 `{id:true, owner_id:true, content_sha256:true}`였습니다. 두 번째 시험 메모는 그대로였습니다.
4. A가 B의 메모를 복원하면 404(`NO_BACKUP`), 조회하면 404, `owner_id`를 위조한 복원 요청은 403(`OWNER_CHANGE_FORBIDDEN`)이었습니다.
5. 감사 기록 보존 확인: 시험 뒤 `notes_audit`에서 시험 계정의 기록을 읽기만 했고(삭제 없음), 이벤트별 건수는 `note_created` 2, `note_updated` 1, `note_deleted` 1, `restore_applied` 3, `restore_refused` 1이었습니다. 감사 기록에는 메모 내용이 없고 해시·이벤트 이름만 있습니다.

감사 기록을 보존하는 시험 절차(다시 시험할 때):

1. 시험 계정 A·B와 시험 ID를 정하고, 시험 전에 `notes_audit`의 건수를 읽어 적어 둡니다.
2. 위 1~4를 실행합니다.
3. 시험 뒤 `notes_audit`의 건수가 시험 전보다 **늘어나기만** 했는지 확인합니다(줄어들면 실패). `notes_audit`·`notes_backup`에는 `delete`/`truncate`를 쓰지 않습니다(`service_role`에도 `notes_audit` 삭제·수정 권한이 없습니다).
4. 정리가 필요하면 시험 메모만 앱 API로 지우고(감사 기록에는 `note_deleted`로 남음), 시험 계정은 감사 기록을 남긴 채 둡니다.

6. **복구 뒤 정상·금지 재시험(직접 실행, 배포 주소)**: 정상 - B 목록(메모 2건)·자기 메모 GET·PUT 200, A 자기 메모 생성 201·A 목록은 자기 것만. 금지 - A가 B 메모를 GET·PUT·DELETE 하면 모두 404, `owner_id`를 바꿔 PUT 403, A가 B의 ID로 생성 409, 로그인 없이 401, 가짜 토큰 401, `/data.json` 404. 시험 뒤 B의 메모는 그대로였습니다.

미실행:
- 6~9단계 규칙의 전용 시험 요청(등록 기기·추가 확인·자료 구역·회수 제안)은 이 복구 뒤에 다시 보내지 않았습니다. **미실행**입니다.
- 5단계 공개 키로 원본 자료 API를 직접 부르는 시험은 이번에 실행하지 않았습니다. **미실행**입니다.
- `npm install`, `npm run test:restore`·`policy:*` 명령 자체, `npm run bundle`, `npm run decider:test`·`detect:test`는 이 환경에서 실행하지 못했습니다. 같은 시험 코드를 가상 DB로 돌린 결과(복원 5건 통과)만 확인했습니다.

#### 과거 기록 (현행 절차의 증거가 아닙니다)

- 이 단계 첫 시험(재대조 추가 전 버전) 뒤 시험 행을 정리하면서 그 시험 계정의 감사 기록 행까지 지운 일이 있었습니다. 지운 이력은 복구하지 못했고, 복구했다고 주장하지 않습니다. 그 시험의 결과는 현행 보존 절차의 증거로 쓰지 않으며, 위 기록만이 현재 절차의 근거입니다. 이 방식은 다시 쓰지 않습니다.

### 9단계 이하 규칙 (유지)

- 9단계 `burst_read`(`src/detect.mjs`): 같은 사용자의 조회(GET)가 10분 안에 120건을 넘으면 회수를 제안(실제 회수는 미연결).
- 8단계 `resource_zones`, 7단계 `step_up_required`, 6단계 `device_registered`는 `src/decider.mjs`에 그대로 있습니다. `allowedRoutes`: `GET/PUT/DELETE /api/notes/:id`.

### 5단계까지의 기능 (그대로 유지)

현재 기능:

1. `/` 화면에서 이메일·비밀번호로 로그인·회원가입·로그아웃을 합니다. 화면은 Supabase를 직접 부르지 않고 `api/auth.js`(`/api/auth/login|signup|refresh|logout`)가 Supabase Auth를 대신 호출합니다. 비밀번호·JWT를 직접 만들지 않으며, 로그인 실패 이유는 화면에 보입니다. access token은 브라우저 메모리에만 있고, refresh token은 JS가 읽을 수 없는 `HttpOnly; Secure; SameSite=Strict` 쿠키(`Path=/api/auth`)에만 둡니다. 화면 코드(HTML·JS)에는 Supabase 공개 키도, 서버 전용 키도 없습니다. 공개 키는 서버 환경변수 `SUPABASE_PUBLISHABLE_KEY`로만 읽습니다.
2. 로그인하면 내 가상 메모를 추가·수정·삭제합니다. 화면은 `Authorization: Bearer <access token>`을 붙여 `/api/notes`만 부릅니다(브라우저 코드에서 메모를 Supabase로 직접 읽거나 쓰는 곳: 없음).
3. `api/notes.js`(Vercel 서버 함수)가 `src/verify-login.mjs`로 토큰을 직접 검증합니다. 서명·발급자·대상(audience)·만료를 확인하고, 통과한 요청의 사용자 ID만 `owner_id`로 저장합니다. 검증에 실패하면 `401`과 JSON 오류(`{"error":"UNAUTHENTICATED"}`)를 돌려줍니다.
4. 서버 전용 키(`SUPABASE_SECRET_KEY`)는 Vercel 환경변수에만 있고 브라우저 파일·응답·로그에 없습니다. 메모 테이블 접근은 모두 `src/notes-store.mjs`를 거치며, 이 파일이 모든 질의에 `owner_id` 조건을 강제합니다(`test/notes-store.test.mjs`).
5. **소유자 검사(4단계)**: `GET/PUT/DELETE /api/notes/:id`는 DB의 `owner_id`가 서버가 검증한 사용자 ID와 같은 행에만 적용됩니다(조회 조건에 `owner_id`를 함께 걸어 한 번에 처리). 남의 메모는 없는 메모와 똑같이 `404`로 답해 존재 여부도 알려 주지 않습니다. 추가할 때는 URL·본문의 `owner_id`를 믿지 않고 검증된 ID로 저장하며, 수정 본문에 다른 사람의 `owner_id`를 넣어 소유자를 바꾸려 하면 `403`으로 거부합니다. 목록은 내 메모만 돌려줍니다.
6. **DB 직접 권한 회수(5단계)**: `notes` 테이블의 `public`·`anon`·`authenticated` 직접 권한을 모두 회수하고 서버 전용 키(`service_role`)만 남겼습니다. 그래서 공개 키나 로그인 토큰으로 원본 Supabase 자료 API(`originalApiUrl`)를 직접 부르면 권한 오류가 납니다. 4단계의 RLS 정책(`auth.uid() = owner_id`)은 켜 둔 채 남겨 두어, 나중에 권한이 실수로 다시 열려도 본인 행만 보이게 하는 두 번째 방어선으로 씁니다. 서버 함수는 RLS를 우회하므로 소유자 검사는 `api/notes.js`와 `src/notes-store.mjs`가 맡습니다. SQL은 `supabase/schema.sql`에 있습니다.
7. `/aleph.json`은 빌드가 계속 만들고, `vercel.json`의 `headers`에 `X-Content-Type-Options: nosniff` 등 보안 헤더가 있습니다. `/data.json`은 없습니다(404).

## 서버 경로 (`aleph.config.json`의 `allowedRoutes`)

| 메서드 | 경로 | 동작 |
|---|---|---|
| GET | `/api/notes` | 로그인 사용자의 메모 배열 `[{id,title,body}]` |
| POST | `/api/notes` | `{id?,title,body}` 저장, `201 {id}` (id는 UUID, 없으면 서버가 생성) |
| GET | `/api/notes/:id` | `{id,title,body}`, 없으면 404 |
| PUT | `/api/notes/:id` | 제목·내용 수정 |
| DELETE | `/api/notes/:id` | 삭제 뒤 같은 id의 GET은 404 |

`/api/notes/:id`는 `vercel.json`의 rewrites로 같은 함수(`api/notes.js`)에 연결됩니다. 로그인 검증기가 받는 토큰은 Supabase가 이 프로젝트 사용자에게 발급한 토큰과 `aleph.config.json`의 `judgeIssuer`가 발급한 심판 토큰입니다. 다른 서비스용(audience가 다른) 토큰, 서명이 틀린 토큰, 만료된 토큰은 거부합니다.

## 다시 실행하는 방법

- Vercel 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`는 값을 직접 넣습니다(코드·Git·채팅에 적지 않습니다).
- Supabase SQL Editor에서 `supabase/schema.sql`을 실행해 `notes` 테이블을 만듭니다(`owner_id uuid`, 외래키 없음, RLS 켬, `anon`·`authenticated` 권한 없음).
- 로그인할 계정은 화면의 회원가입으로 만듭니다. 이메일 확인이 켜져 있으면 확인 메일의 링크를 먼저 누릅니다.
- Vercel 환경변수 `SUPABASE_PUBLISHABLE_KEY`(공개 키, 비밀값은 아님)도 넣습니다. 로그인 프록시가 씁니다.
- 5단계 SQL(`supabase/schema.sql`의 마지막 부분)을 SQL Editor에서 실행한 뒤 `information_schema.role_table_grants`와 `has_table_privilege`로 `anon`·`authenticated`에는 권한이 없고 `service_role`만 SELECT·INSERT·UPDATE·DELETE를 갖는지 확인합니다.
- 시험: `npm run test:r5`, `npm run test:package`. 내 배포 점검: `npm run bundle`(`src/attack-check.mjs`가 배포 주소에 실제 요청을 보냅니다. 심판의 판정이 아닙니다).

## 확인 절차 (A·B 두 계정)

1. 시크릿 창에서 로그인 없이 `curl -i https://<내 배포 주소>/api/notes` → `401`과 JSON 오류여야 합니다.
2. 가짜 토큰(`Authorization: Bearer <서명 없는 값>`) → `401`이어야 합니다.
3. A 계정으로 로그인해 화면에서 메모를 추가·수정·삭제할 수 있어야 하고, 로그아웃하면 메모가 사라져야 합니다.
3-1. B 계정으로 로그인한 창에서 A의 메모가 목록에 보이지 않아야 합니다. B의 토큰으로 A 메모의 `GET/PUT/DELETE /api/notes/<A의 id>`를 부르면 `404`여야 하고, A의 메모는 그대로여야 합니다.
3-2. B가 수정 본문에 `owner_id`를 A의 ID로 바꿔 보내면 `403`이어야 합니다.
3-3. 공개 키(anon)로 Data API를 직접 부르면(`<originalApiUrl>?select=id`) 권한 오류(`401`, 코드 `42501`)여야 합니다. 로그인한 사용자의 토큰(`authenticated`)으로 직접 불러도 같은 권한 오류여야 하고, 직접 수정·삭제도 막혀야 합니다.
3-4. 화면 코드에 키가 없는지: `curl -s https://<내 배포 주소>/ | grep -c -E "sb_publishable|eyJ"` 결과가 0이어야 합니다.
4. 최신 파일에 메모 문장이 없는지: `git grep -n -E "실습용 [가]상"` 결과가 없어야 합니다.
5. 브라우저 파일에 서버 전용 키가 없는지: `curl -s https://<내 배포 주소>/ | grep -c "sb_secret"` 결과가 0이어야 합니다.

위 절차를 직접 실행한 날짜와 결과는 실행한 뒤에 따로 기록하세요. 실행하지 않은 점검은 미실행입니다.

## 남은 약점

- **서버 키 우회**: 서버 함수는 RLS를 우회하는 서버 전용 키를 쓰므로 소유자 조건이 빠지면 곧바로 뚫립니다. 질의를 `src/notes-store.mjs` 한 곳으로 모으고 시험으로 소유자 조건을 확인하게 해 위험을 줄였지만, 이 파일을 거치지 않는 새 질의를 만들면 다시 열립니다.
- **메모 ID 충돌**: 이미 있는 ID(남의 메모 포함)로 추가를 시도하면 `409`가 납니다. ID(UUID)는 추측하기 어렵고 내용은 알 수 없지만, 그 ID가 쓰이고 있다는 사실은 드러납니다. 위험이 작아 그대로 두었습니다.
- **로그인 시도 제한**: 로그인 프록시에는 자체 횟수 제한이 없고, Supabase Auth의 기본 제한에 기대고 있습니다. 쿠키 요청은 같은 출처(Origin)만 받고 `SameSite=Strict`로 막습니다.
- **배포 환경 의존**: 서버 함수와 Supabase가 모두 살아 있어야 로그인됩니다(외부 CDN 의존은 없앴습니다).
- **옛 공개 이력**: 1단계의 `data.json`과 가상 메모는 옛 공개 커밋과 옛 배포에 남아 있습니다. 지금 파일에서 지웠다고 과거 노출이 해소된 것은 아닙니다. 2단계의 `vault_notes` 테이블도 서버 키로만 읽히는 채 남아 있고, 이 화면은 더 이상 쓰지 않습니다. 옛 이력은 지우지 않았습니다. 그 안의 메모는 모두 가상 자료이고 실제 비밀값은 올린 적이 없습니다(실제 키가 올라갔다면 이력 삭제가 아니라 키 폐기·재발급이 먼저입니다).
- 이 단계의 점검은 직접 요청한 결과만 근거로 하며 심판 판정과 다릅니다.
