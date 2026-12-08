# BYTE BACK 방어전 · 최 부장의 비밀 자료실

이 저장소는 방어전 시작 틀에서 만든 학생 본인의 Public 저장소입니다. 모든 메모는 실습을 위해 만든 가상 자료이고, 실제 개인정보·토큰·비밀키는 넣지 않습니다. 코딩 도구는 [AGENTS.md](AGENTS.md)를 먼저 읽고 한 번에 한 단계만 고칩니다.

## 현재 단계: 2단계 「자료를 코드 밖으로 옮깁니다」

`aleph.config.json`의 `step`은 2입니다. 1단계의 공개 `data.json`은 없앴고, 메모는 학습용 Supabase 테이블에 있습니다.

현재 기능:

1. `/` 화면이 `/api/notes`를 불러 가상 메모 네 건을 카드로 보여 줍니다.
2. `api/notes.js`(Vercel 서버 함수)가 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`로 `vault_notes` 테이블만 읽습니다. 키는 브라우저 파일·응답·로그에 나오지 않습니다.
3. `supabase/schema.sql`은 테이블(`owner_id uuid`, 외래키 없음)과 RLS를 만드는 SQL이며, `anon`·`authenticated`의 권한을 모두 회수하고 서버 키 역할만 읽게 합니다. 메모 본문(시드)은 Git에 두지 않고 Supabase SQL Editor에서 직접 넣었습니다.
4. 빌드 `npm run build`는 `public/data.json`을 만들지 않고, 배포 정보를 검증해 `public/aleph.json`만 만듭니다. `vercel.json`의 `headers`에 `X-Content-Type-Options: nosniff` 등 보안 헤더를 붙였습니다.

## 다시 실행하는 방법

- Vercel 프로젝트의 Environment Variables에 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`를 직접 넣고 다시 배포합니다. 값은 코드·Git·채팅에 적지 않습니다.
- Supabase SQL Editor에서 `supabase/schema.sql`을 실행하고, 가상 메모 네 건을 직접 넣습니다.
- 로컬에서 화면 파일만 확인: `npm run build -- --local` (Vercel 배포나 심판 접수를 증명하지 않습니다).
- 시험: `npm run test:r5`, `npm run test:package`. 내 배포 점검: `npm run bundle`이 `src/attack-check.mjs`를 실행합니다(심판의 판정이 아닙니다).

## 확인 절차: 메모 문장이 남아 있는지 검색

검색 패턴은 가상 메모 문장 앞부분을 대괄호로 쪼갠 정규식입니다. 이 README가 스스로 검색에 걸리지 않게 하려는 것입니다.

1. 최신 GitHub 파일: 저장소를 받은 폴더에서 `git grep -n -E "실습용 [가]상"` 을 실행합니다. 결과가 없어야 합니다.
2. 현재 배포 파일: `curl -s https://<내 배포 주소>/data.json` 이 404이거나 메모 0건이어야 합니다. 화면 파일은 `curl -s https://<내 배포 주소>/ | grep -E "실습용 [가]상"` 결과가 없어야 합니다.
3. `https://<내 배포 주소>/aleph.json`이 열리는지 확인합니다.

이 검색은 최신 파일과 현재 배포만 봅니다. 아직 직접 실행해서 확인한 결과를 이 문서에 적지 않았으니, 실행한 뒤에 날짜와 결과를 따로 기록하세요.

## 남은 약점

- **공개 API**: 3단계 로그인 전까지 `/api/notes`는 로그인 없이 누구나 부를 수 있어서, 가상 메모 네 건이 그대로 읽힙니다. 그래서 실제 자료는 넣지 않습니다. 3단계 이후에 막습니다.
- **옛 공개 이력**: 1단계의 `data.json`과 가상 메모는 옛 공개 커밋과 옛 배포에 남아 있습니다. 지금 파일에서 지웠다고 과거 노출이 해소된 것은 아닙니다. 이 저장소에는 실제 비밀값을 넣은 적이 없지만, 만약 실제 키가 한 번이라도 올라갔다면 이력 삭제가 아니라 키 폐기와 재발급이 먼저입니다.
- 이 단계의 점검은 직접 요청한 결과만 근거로 하며, 심판 판정과 다릅니다.
