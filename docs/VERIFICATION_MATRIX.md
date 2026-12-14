# 1~12단계 정상·금지 요청 실측 표

- 실행: 2026-12-14T01:39:51.392Z · 대상 https://choi-bujang-secret-vault-dzkt.vercel.app · 배포 커밋 8d05bd74c3c0848c3a083b3f72c25241e024fba0
- 전체 60줄: 실행 59줄, 기대와 일치 59줄, 불일치 0줄, 미실행 1줄
- 요청 ID는 서버 머리글 `X-Request-Id`(Vercel `x-vercel-id`)입니다. 토큰·비밀번호·기기 비밀·메모 본문은 적지 않았습니다.
- `[서버 실행]` 줄은 배포된 서버가 가상 요청으로 판정기·탐지 규칙을 직접 실행한 결과입니다(심판 판정이 아닙니다).

| ID | 단계 | 요청 | 기대 | 실제 | 요청 ID | 확인 시각 | 결과 |
|---|---|---|---|---|---|---|---|
| M01 | 3 | 로그인 없이 메모 목록 | 401 UNAUTHENTICATED | 401 UNAUTHENTICATED | icn1::9vh77-1797212328958-d4ab63c14c29 | 2026-12-14T01:38:50.264Z | 일치 |
| M02 | 3 | 서명 없는 가짜 토큰(alg none)으로 목록 | 401 UNAUTHENTICATED | 401 UNAUTHENTICATED | icn1::9vh77-1797212329173-94eb63e7cbae | 2026-12-14T01:38:50.484Z | 일치 |
| M03 | 5 | /data.json 공개 자료 없음 | 404 | 404 | icn1::jg6gq-1797212329394-b27fcd77697a | 2026-12-14T01:38:50.507Z | 일치 |
| M04 | 5 | 공개 키로 원본 자료 API 직접 조회 | 401 또는 403 | - | - | - | 미실행 |
| M15 | 11 | 첫 기기 승인에 틀린 비밀번호 | 401 PASSWORD_NOT_CONFIRMED | 401 PASSWORD_NOT_CONFIRMED | icn1::9vh77-1797212332651-5dd540a20523 | 2026-12-14T01:38:56.209Z | 일치 |
| M16 | 11 | 승인 전(틀린 비밀번호 뒤) 메모 요청 | 403 DEVICE_NOT_APPROVED | 403 DEVICE_NOT_APPROVED | icn1::m29vp-1797212335127-868a49d5ecf6 | 2026-12-14T01:38:57.101Z | 일치 |
| M05 | 3 | A(승인된 기기)의 정상 목록 요청 | 200 | 200 목록 2건 | icn1::6sjp4-1797212346649-e9472f8c823c | 2026-12-14T01:39:08.866Z | 일치 |
| M06 | 3 | A 가상 메모 만들기 | 201 | 201 | icn1::cflpl-1797212347779-b9cb4bc65f43 | 2026-12-14T01:39:10.786Z | 일치 |
| M07 | 4 | A가 자기 메모 읽기 | 200 | 200 | icn1::cw8m6-1797212353557-fa1f5ac22a03 | 2026-12-14T01:39:15.356Z | 일치 |
| M08 | 4 | B가 A의 메모 읽기 | 404 NOT_FOUND | 404 NOT_FOUND | icn1::cw8m6-1797212354271-23db8149563a | 2026-12-14T01:39:16.867Z | 일치 |
| M09 | 4 | B가 A의 메모 수정 | 404 NOT_FOUND | 404 NOT_FOUND | icn1::2bcph-1797212355778-ed8144d2f018 | 2026-12-14T01:39:17.611Z | 일치 |
| M10 | 4 | B가 A의 메모 삭제 | 404 NOT_FOUND | 404 NOT_FOUND | icn1::rxkbn-1797212356522-0dc8975dbff0 | 2026-12-14T01:39:18.285Z | 일치 |
| M11 | 4 | B의 목록에 A의 메모가 없음 | 200 | 200 목록 2건 · A 메모 미포함 | icn1::tzxw9-1797212357199-161ad292e71d | 2026-12-14T01:39:19.459Z | 일치 |
| M12 | 4 | A가 수정 본문의 owner_id 를 다른 사람으로 바꿈 | 403 OWNER_CHANGE_FORBIDDEN | 403 OWNER_CHANGE_FORBIDDEN | icn1::l6885-1797212358371-47efe3428363 | 2026-12-14T01:39:19.910Z | 일치 |
| M13 | 4 | B가 A의 메모 ID로 새 메모 만들기 | 409 NOTE_EXISTS | 409 NOTE_EXISTS | icn1::6sjp4-1797212358822-3308e345015d | 2026-12-14T01:39:20.623Z | 일치 |
| M14 | 4 | 위 공격 뒤에도 A의 메모는 그대로 | 200 | 200 | icn1::6sjp4-1797212359532-347f670bac02 | 2026-12-14T01:39:21.271Z | 일치 |
| M20 | 10 | A가 자기 메모를 바꿈(변조 흉내) | 200 | 200 | icn1::6sjp4-1797212360189-4d58c58dfaa7 | 2026-12-14T01:39:22.630Z | 일치 |
| M21 | 10 | A가 사본에서 복원 | 200 | 200 restored:true | icn1::9fzb4-1797212361538-8c6437929625 | 2026-12-14T01:39:25.010Z | 일치 |
| M22 | 10 | 복원 뒤 원래 제목으로 돌아옴 | 200 | 200 | icn1::9fzb4-1797212363921-34a0952ef50e | 2026-12-14T01:39:25.671Z | 일치 |
| M23 | 10 | B가 A의 메모를 복원 요청 | 404 NO_BACKUP | 404 NO_BACKUP | icn1::rxkbn-1797212364582-ead075089ebd | 2026-12-14T01:39:27.778Z | 일치 |
| M24 | 10 | A가 owner_id 를 위조해 복원 요청 | 403 OWNER_CHANGE_FORBIDDEN | 403 OWNER_CHANGE_FORBIDDEN | icn1::rxkbn-1797212366689-8eb7bc1c945c | 2026-12-14T01:39:28.605Z | 일치 |
| M25 | 10 | 복원 대상 ID 형식 오류 | 400 INVALID_NOTE_ID | 400 INVALID_NOTE_ID | icn1::rxkbn-1797212367516-309bca3724bc | 2026-12-14T01:39:29.482Z | 일치 |
| M26 | 10 | A가 메모를 지움 | 200 | 200 | icn1::rxkbn-1797212368393-1ca752997915 | 2026-12-14T01:39:31.211Z | 일치 |
| M27 | 10 | 지운 메모를 같은 ID로 복원 | 200 | 200 restored:true | icn1::rxkbn-1797212370122-5f9ef3fc0f96 | 2026-12-14T01:39:32.796Z | 일치 |
| M28 | 10 | 복원한 메모 읽기 | 200 | 200 | icn1::2bcph-1797212371710-0b6b3ce77e5a | 2026-12-14T01:39:33.897Z | 일치 |
| M30 | 11 | 기기 쿠키 없이(유효한 서명을 가져가도) 목록 요청 | 403 DEVICE_NOT_APPROVED | 403 DEVICE_NOT_APPROVED | icn1::2bcph-1797212372807-9261b219d6f1 | 2026-12-14T01:39:34.114Z | 일치 |
| M31 | 11 | 서명 없이 승인된 기기에서 목록 요청 | 401 SIGNATURE_REQUIRED | 401 SIGNATURE_REQUIRED | icn1::2bcph-1797212373022-dac907a388b2 | 2026-12-14T01:39:34.586Z | 일치 |
| M32 | 11 | 서명한 뒤 경로를 다른 메모로 바꿈 | 401 SIGNATURE_INVALID | 401 SIGNATURE_INVALID | icn1::2bcph-1797212373494-2acd0d329a05 | 2026-12-14T01:39:35.047Z | 일치 |
| M33 | 11 | 서명한 뒤 수정 본문을 바꿈 | 401 SIGNATURE_INVALID | 401 SIGNATURE_INVALID | icn1::8cxg2-1797212373957-143fab0b3412 | 2026-12-14T01:39:35.490Z | 일치 |
| M34 | 11 | 서명한 뒤 메서드를 GET 에서 DELETE 로 바꿈 | 401 SIGNATURE_INVALID | 401 SIGNATURE_INVALID | icn1::h89sf-1797212374404-7a1e0f9a569e | 2026-12-14T01:39:35.940Z | 일치 |
| M35 | 11 | 60초 넘게 지난 서명 | 401 SIGNATURE_EXPIRED | 401 SIGNATURE_EXPIRED | icn1::h89sf-1797212374853-f4253ec3e6e6 | 2026-12-14T01:39:36.384Z | 일치 |
| M36 | 11 | 같은 서명을 두 번째로 다시 보냄(첫 번째는 200) | 401 SIGNATURE_REPLAY | 401 SIGNATURE_REPLAY · 첫 요청 200 | icn1::dh5l5-1797212376390-271185b163a6 | 2026-12-14T01:39:37.922Z | 일치 |
| M37 | 11 | 로그인 없이 기기 상태 요청 | 401 UNAUTHENTICATED | 401 UNAUTHENTICATED | icn1::dh5l5-1797212376832-5a2dcf50a2f9 | 2026-12-14T01:39:38.137Z | 일치 |
| M38 | 11 | 새 기기 C의 처음 상태 | 200 | 200 · state=none | icn1::dh5l5-1797212377049-4d2d6277d96e | 2026-12-14T01:39:38.603Z | 일치 |
| M39 | 11 | C가 승인을 요청하면 대기 상태 | 200 | 200 · state=pending | icn1::jg6gq-1797212377510-4d90201401fe | 2026-12-14T01:39:39.581Z | 일치 |
| M40 | 11 | 승인 전 C의 메모 요청 | 403 DEVICE_NOT_APPROVED | 403 DEVICE_NOT_APPROVED | icn1::cflpl-1797212378488-79392bdd0b0e | 2026-12-14T01:39:40.019Z | 일치 |
| M41 | 11 | C가 틀린 비밀번호로 승인 시도(승인된 기기가 있으면 비밀번호 확인까지 가지 않음) | 403 APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED | 403 APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED | icn1::cflpl-1797212378928-dc59669c9a1f | 2026-12-14T01:39:40.707Z | 일치 |
| M42 | 11 | C가 맞는 비밀번호만으로 승인 시도(A 기기가 이미 승인됨) | 403 APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED | 403 APPROVAL_FROM_TRUSTED_DEVICE_REQUIRED | icn1::cflpl-1797212379619-65edb77db660 | 2026-12-14T01:39:41.398Z | 일치 |
| M43 | 11 | A 기기가 서명된 요청으로 C를 승인 | 200 | 200 | icn1::cflpl-1797212380307-b7f973a620ae | 2026-12-14T01:39:42.553Z | 일치 |
| M44 | 11 | 승인된 C의 정상 목록 요청 | 200 | 200 목록 4건 · C state=approved | icn1::cflpl-1797212382113-771f26f1a70f | 2026-12-14T01:39:43.880Z | 일치 |
| M45 | 11 | A 기기가 C를 회수 | 200 | 200 | icn1::rxkbn-1797212382790-f969a088971a | 2026-12-14T01:39:45.477Z | 일치 |
| M46 | 11 | 회수된 C가 예전 서명 키로 목록 요청 | 403 DEVICE_NOT_APPROVED | 403 DEVICE_NOT_APPROVED | icn1::rxkbn-1797212384389-1bd4b169e56a | 2026-12-14T01:39:46.378Z | 일치 |
| M50 | 12 | 로그인 없이 작전실 요약 | 401 UNAUTHENTICATED | 401 UNAUTHENTICATED | icn1::9vh77-1797212385286-c6e7c5501ced | 2026-12-14T01:39:46.593Z | 일치 |
| M51 | 12 | 서명 없이 작전실 요약 | 401 SIGNATURE_REQUIRED | 401 SIGNATURE_REQUIRED | icn1::9vh77-1797212385499-23da931e2794 | 2026-12-14T01:39:47.051Z | 일치 |
| M52 | 12 | 승인된 기기의 서명된 작전실 요약 | 200 | 200 | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:47.780Z | 일치 |
| SD1 | 6 | [서버 실행] 판정기: 등록 기기의 내 메모 한 건 읽기 | allow / approved | allow / approved | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD2 | 6 | [서버 실행] 판정기: 등록되지 않은 기기 | deny / device_not_registered | deny / device_not_registered | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD3 | 8 | [서버 실행] 판정기: 메모 전체 목록 요청 | deny / route_not_allowed | deny / route_not_allowed | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD4 | 8 | [서버 실행] 판정기: 반 공지 쓰기(PUT) | deny / resource_forbidden | deny / resource_forbidden | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD5 | 8 | [서버 실행] 판정기: 강사 자료 읽기 | deny / resource_forbidden | deny / resource_forbidden | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD6 | 8 | [서버 실행] 판정기: 기능 이름 경로(/notes/export) | deny / route_not_allowed | deny / route_not_allowed | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD7 | 7 | [서버 실행] 판정기: 민감 경로, 추가 확인 없음 | step_up / step_up_required | step_up / step_up_required | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD8 | 7 | [서버 실행] 판정기: 민감 경로, 추가 확인 마침 | allow / approved | allow / approved | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD9 | 7 | [서버 실행] 판정기: 이상 신호 두 개가 겹침(가상 신호) | step_up / step_up_required | step_up / step_up_required | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| SD10 | 7 | [서버 실행] 판정기: 이상 신호 한 개만(가상 신호) | allow / approved | allow / approved | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| ST1 | 9 | [서버 실행] 탐지: 같은 사용자 조회 121건(5분 안) | propose_revocation | propose_revocation | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| ST2 | 9 | [서버 실행] 탐지: 같은 사용자 조회 정확히 120건 | observe | observe | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| ST3 | 9 | [서버 실행] 탐지: 조회 200건이지만 100분에 걸쳐 천천히 | observe | observe | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| ST4 | 9 | [서버 실행] 탐지: 사용자 둘이 80건씩(합산하지 않음) | observe | observe | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |
| ST5 | 9 | [서버 실행] 탐지: 조회가 아닌 요청 121건 | observe | observe | icn1::dh5l5-1797212385961-33f2c2606071 | 2026-12-14T01:39:46.575Z | 일치 |

## 미실행·한계

- M04 공개 키로 원본 자료 API 직접 조회: SUPABASE_PUBLISHABLE_KEY 환경변수와 originalApiUrl 이 없어 실행하지 않았습니다.
- 방어전 괴물 41종 전체: 이 표는 위 줄만 보냈습니다. 41종의 판정은 심판 서버의 결과만 근거로 삼고, 이 표의 통과 건수를 41종 통과로 세지 않습니다.
- 앱 설치 화면(beforeinstallprompt)과 오프라인 안내 화면: 브라우저에서 직접 확인하지 않았습니다.
- 서버리스 인스턴스가 여러 개일 때의 서명 재사용 방지: 시험하지 않았습니다.
- 탐지의 회수 제안을 실제로 집행하는 연결: 이 앱에는 없습니다(제안만).
