# BYTE BACK 방어전 · 최 부장의 비밀 자료실

이 저장소는 방어전 시작 틀에서 만든 학생 본인의 Public 저장소입니다. 모든 메모는 실습을 위해 만든 가상 자료이고, 실제 개인정보·토큰·비밀키는 넣지 않습니다. 코딩 도구는 [AGENTS.md](AGENTS.md)를 먼저 읽고 한 번에 한 단계만 고칩니다.

## 현재 단계: 4단계 「로그인해도 내 자료만 보이게 합니다」

`aleph.config.json`의 `step`은 4입니다. 3단계의 로그인·토큰 검증 위에 “내 메모만 다룰 수 있게” 소유자 검사를 얹었습니다. 읽기·추가·수정·삭제 모두 본인 메모로 제한됩니다.

현재 기능:

1. `/` 화면에서 Supabase Auth 이메일·비밀번호로 로그인·회원가입·로그아웃을 합니다(공식 SDK 사용, 비밀번호·JWT를 직접 만들지 않음). 로그인 실패 이유는 화면에 보입니다.
2. 로그인하면 내 가상 메모를 추가·수정·삭제합니다. 화면은 `Authorization: Bearer <access token>`을 붙여 `/api/notes`를 부릅니다.
3. `api/notes.js`(Vercel 서버 함수)가 `src/verify-login.mjs`로 토큰을 직접 검증합니다. 서명·발급자·대상(audience)·만료를 확인하고, 통과한 요청의 사용자 ID만 `owner_id`로 저장합니다. 검증에 실패하면 `401`과 JSON 오류(`{"error":"UNAUTHENTICATED"}`)를 돌려줍니다.
4. 서버 전용 키(`SUPABASE_SECRET_KEY`)는 Vercel 환경변수에만 있고 브라우저 파일·응답·로그에 없습니다. 화면 코드에 있는 Project URL과 publishable key는 공개용입니다.
5. **소유자 검사(4단계)**: `GET/PUT/DELETE /api/notes/:id`는 DB의 `owner_id`가 서버가 검증한 사용자 ID와 같은 행에만 적용됩니다(조회 조건에 `owner_id`를 함께 걸어 한 번에 처리). 남의 메모는 없는 메모와 똑같이 `404`로 답해 존재 여부도 알려 주지 않습니다. 추가할 때는 URL·본문의 `owner_id`를 믿지 않고 검증된 ID로 저장하며, 수정 본문에 다른 사람의 `owner_id`를 넣어 소유자를 바꾸려 하면 `403`으로 거부합니다. 목록은 내 메모만 돌려줍니다.
6. **DB 최소 권한(4단계)**: `notes` 테이블은 `public`·`anon`·`authenticated` 권한을 모두 회수한 뒤 `authenticated`에 SELECT·INSERT·UPDATE·DELETE만 주고, RLS 정책 네 개가 모두 `auth.uid() = owner_id`일 때만 허용합니다(SELECT·DELETE는 USING, INSERT는 WITH CHECK, UPDATE는 USING과 WITH CHECK). 서버 함수는 서버 전용 키(`service_role`)로 접근해 RLS를 우회하므로 소유자 검사는 `api/notes.js`가 맡습니다. SQL은 `supabase/schema.sql`에 있습니다.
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
- 4단계 SQL(`supabase/schema.sql`의 RLS 부분)을 SQL Editor에서 실행한 뒤 `information_schema.role_table_grants`와 `has_table_privilege`로 `anon`에는 권한이 없고 `authenticated`에는 SELECT·INSERT·UPDATE·DELETE만 있는지 확인합니다.
- 시험: `npm run test:r5`, `npm run test:package`. 내 배포 점검: `npm run bundle`(`src/attack-check.mjs`가 배포 주소에 실제 요청을 보냅니다. 심판의 판정이 아닙니다).

## 확인 절차 (A·B 두 계정)

1. 시크릿 창에서 로그인 없이 `curl -i https://<내 배포 주소>/api/notes` → `401`과 JSON 오류여야 합니다.
2. 가짜 토큰(`Authorization: Bearer <서명 없는 값>`) → `401`이어야 합니다.
3. A 계정으로 로그인해 화면에서 메모를 추가·수정·삭제할 수 있어야 하고, 로그아웃하면 메모가 사라져야 합니다.
3-1. B 계정으로 로그인한 창에서 A의 메모가 목록에 보이지 않아야 합니다. B의 토큰으로 A 메모의 `GET/PUT/DELETE /api/notes/<A의 id>`를 부르면 `404`여야 하고, A의 메모는 그대로여야 합니다.
3-2. B가 수정 본문에 `owner_id`를 A의 ID로 바꿔 보내면 `403`이어야 합니다.
3-3. 공개 키(anon)로 Data API를 직접 부르면(`/rest/v1/notes`) 권한 오류여야 합니다.
4. 최신 파일에 메모 문장이 없는지: `git grep -n -E "실습용 [가]상"` 결과가 없어야 합니다.
5. 브라우저 파일에 서버 전용 키가 없는지: `curl -s https://<내 배포 주소>/ | grep -c "sb_secret"` 결과가 0이어야 합니다.

위 절차를 직접 실행한 날짜와 결과는 실행한 뒤에 따로 기록하세요. 실행하지 않은 점검은 미실행입니다.

## 남은 약점

- **직접 Data API의 authenticated 역할**: RLS 정책을 만들었지만, 이 역할의 직접 접근은 앱 밖에서 심판이 재현하기 어려워 이 저장소의 자동 점검에는 넣지 않았습니다. 위 확인 절차의 SQL 대조와 직접 시험으로만 확인했습니다.
- **서버 키 우회**: 서버 함수는 RLS를 우회하는 서버 전용 키를 쓰므로, `api/notes.js`의 소유자 조건이 빠지면 곧바로 뚫립니다. 새 경로를 만들 때마다 같은 조건을 넣어야 합니다.
- **메모 ID 충돌**: 이미 있는 ID(남의 메모 포함)로 추가를 시도하면 `409`가 나서 그 ID가 쓰이고 있다는 사실이 드러납니다.
- **옛 공개 이력**: 1단계의 `data.json`과 가상 메모는 옛 공개 커밋과 옛 배포에 남아 있습니다. 지금 파일에서 지웠다고 과거 노출이 해소된 것은 아닙니다. 2단계의 `vault_notes` 테이블도 서버 키로만 읽히는 채 남아 있고, 이 화면은 더 이상 쓰지 않습니다.
- **외부 스크립트**: 화면이 `esm.sh`에서 Supabase SDK(버전 고정)를 불러옵니다. 외부 CDN이 막히면 로그인 화면이 동작하지 않습니다.
- **요청 제한 없음**: 로그인 시도나 API 호출 횟수 제한은 아직 없습니다.
- 이 단계의 점검은 직접 요청한 결과만 근거로 하며 심판 판정과 다릅니다.
