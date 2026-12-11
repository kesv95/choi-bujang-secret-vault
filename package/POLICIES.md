# 검문소·탐지 규칙

실제로 구현한 규칙만 아래 표에 추가하세요. 규칙 이름, 단계, 어떤 요청을 막는지, 확인한 방법을 함께 적으세요.

| 규칙 | 단계 | 막는 공격 | 확인 방법 |
|---|---|---|---|
| device_registered | 6 | 등록되지 않은 기기로 오는 자료실 요청 | `decider:test`의 미등록 기기 가상 요청이 deny·device_not_registered |
| step_up_required | 7 | 평소와 다른 접속 신호가 겹치거나, 추가 확인 없이 민감 경로를 부르는 요청 | `decider:test`의 복합 이상 접속이 step_up, 다시 확인한 요청이 allow (가상 요청 연습, 실제 재로그인 차단은 미실행) |
| resource_zones | 8 | 다른 구역 자료(메모 전체 목록, 공지 쓰기, 강사 자료)와 알 수 없는 경로·기능 이름 경로 | 가상 요청 시험에서 내 메모 읽기는 allow, 목록·공지 쓰기·강사 자료·`/notes/export`는 deny. 메모 주인 비교는 `api/notes.js`(직접 요청 시험은 미실행) |
| burst_read (탐지, `src/detect.mjs`) | 9 | 같은 가명 사용자가 10분 안에 조회(GET)를 120건 넘게 하는 폭주(도플갱어의 긁어 가기) | `detect:test` 6건: 121건·200건은 propose_revocation, 120건·느린 조회·사용자 섞임은 observe (가상 사건 연습. 실제 회수는 미연결·미실행) |
| notes_restore (복원, `POST /api/notes/restore`) | 10 | 변조·삭제된 자기 메모 한 건을 검증된 사본(ID·소유자·내용 해시)에서만 되돌림. 사본 없음·해시 불일치·남의 ID는 거부 | `test:restore` 5건(가상 DB). 배포 주소의 직접 요청 시험은 README 순서대로 실행 전까지 미실행 |
| policy_backup (정책 사본, `scripts/policy-backup.mjs`) | 10 | 안전 정책이 바뀐 뒤 검증된 버전으로 되돌릴 때 해시·변경 범위를 확인 | `test:restore`의 정책 사본 3건. 운영 정책 파일은 읽기만 함 |

브라우저에서 버튼을 숨기는 것만으로 서버 접근이 차단됐다고 적지 마세요.
