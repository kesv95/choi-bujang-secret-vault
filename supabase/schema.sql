-- 2단계: 학습용 Supabase 테이블. 가상 메모 본문은 이 파일에 넣지 않습니다.
-- 시드(가상 메모 네 건)는 Supabase SQL Editor에서 직접 넣었고 Git에는 남기지 않습니다.
create table if not exists public.vault_notes (
  id bigint generated always as identity primary key,
  owner_id uuid, -- 3~4단계에서 로그인 사용자와 연결할 칸. auth.users 외래키는 걸지 않습니다.
  title text not null,
  content text not null,
  created_at timestamptz not null default now()
);

alter table public.vault_notes enable row level security;

-- anon·authenticated(브라우저 쪽 역할)에는 어떤 권한도 주지 않습니다.
revoke all on public.vault_notes from anon, authenticated;
-- 서버 함수가 쓰는 서버 전용 키(service_role)만 읽을 수 있습니다.
grant select on public.vault_notes to service_role;
