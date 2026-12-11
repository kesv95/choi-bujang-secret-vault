# BYTE BACK 방어전 · 최 부장의 비밀 자료실

이 저장소는 방어전 시작 틀에서 만든 학생 본인의 Public 저장소입니다. 모든 메모는 실습을 위해 만든 가상 자료이고, 실제 개인정보·토큰·비밀키는 넣지 않습니다. 코딩 도구는 [AGENTS.md](AGENTS.md)를 먼저 읽고 한 번에 한 단계만 고칩니다.

## 현재 단계: 8단계 「자료마다 갈 수 있는 구역을 나눕니다」

`aleph.config.json`의 `step`은 8입니다. 6단계 `device_registered`, 7단계 `step_up_required`는 그대로 두고 `resource_zones` 규칙을 더했습니다. `RULE_IDS`에는 구현한 세 규칙만 있습니다.

### 8단계 자원 구역 (`src/decider.mjs`의 `RESOURCE_ZONES`)

| 구역 | 자원 ID | 경로 모양 | 판정기 결과 |
|---|---|---|---|
| 메모 | `memo:item`(한 건), `memo:collection`(전체 목록) | `/notes/:id` | GET·PUT·DELETE 허용. 전체 목록(`/notes`, POST 포함)은 거부 |
| 반 공지 | `notice:class` | `/notices`, `/notices/:id` | GET만 허용. POST·PUT·PATCH·DELETE는 누구에게나 거부 |
| 강사 자료 | `instructor:material` | (없음) | 모두 거부 |

- 서비스와 경로 모양을 함께 봅니다. 알 수 없는 경로, 쿼리가 있는 메모 요청, 끝 슬래시·`//`·점 경로·인코딩 문자(`%`)·너무 깊은 경로, `route`가 `메서드 + 모양`과 다른 요청은 거부합니다(`route_not_allowed`). 허용하지 않는 메서드는 `method_not_allowed`, 공지 쓰기·강사 자료는 `resource_forbidden`입니다.
- `/notes/export`처럼 :id 자리에 오는 기능 이름(export, list, all, search …)은 자료 ID로 보지 않고 거부합니다. 자료 ID 형식은 UUID로 좁히지 않습니다(심판의 가상 요청이 UUID가 아닐 수 있습니다).
- 쿼리 내용으로 기능을 고르지 않습니다. `request.role`·`identity`·`device`는 읽지 않습니다. 강사의 공지 수정은 판정기가 아니라 서버의 관리 경로에서 다뤄야 하며, 이 저장소에는 아직 그 경로가 없습니다(미구현).
- **메모 주인 비교는 판정기가 아니라 `api/notes.js`가 합니다.** 검증된 토큰의 사용자 ID와 DB의 `owner_id`를 대조하고, 남의 메모는 404로 답합니다. 응답 헤더 `X-Resource-Id`로 `memo:collection`/`memo:item`을 구분하고, 거부 이유 코드(`not_owner_or_missing`, `owner_change`, `bad_note_id`)만 서버 로그에 남깁니다. 요청 본문의 `role`은 읽지 않습니다.
- `aleph.config.json`의 `allowedRoutes`는 판정기가 허용하는 메모 경로 `GET/PUT/DELETE /api/notes/:id` 세 개입니다. 이 목록에 없는 `/api/notes`(목록·생성)는 판정기가 거부하는 경로입니다. 화면은 지금 이 경로를 계속 쓰는데, 판정기는 아직 이 서버 함수 앞에 연결돼 있지 않습니다(미연결).
- 반 공지 경로(`/notices`)는 판정기에서만 허용 모양으로 정의했고, 이 저장소의 서버 함수는 아직 공지 API가 없습니다.

### 8단계 확인 순서

1. `npm install`, `npm run decider:test` → 4건 통과.
2. 가상 요청 직접 시험: 내 메모 읽기(허용), 메모 전체 목록(거부), 공지 쓰기(거부), 강사 자료(거부), `/notes/export`(거부).
3. 배포한 API에서 로그인 없이 `/api/notes/<UUID>`는 401, 다른 계정의 메모 ID는 404여야 합니다(4단계 A·B 계정 절차).
4. 위 명령은 가상 요청 연습이며 심판 판정이 아닙니다. 실행하지 않은 점검은 미실행입니다.

### 7단계 이하 규칙 (유지)

- 7단계 `step_up_required`: 엔진이 검증한 가상 접속 신호가 둘 이상 겹치면 추가 확인(`step_up`). 지역 하나만으로는 막지 않고, 재확인한 요청은 허용합니다. 실제 재로그인 차단은 미실행.
- 6단계 `device_registered`: `deviceRegistered`가 `true`일 때만 통과.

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
