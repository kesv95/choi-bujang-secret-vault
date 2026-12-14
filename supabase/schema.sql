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

-- 3단계: 로그인한 사용자의 가상 메모. id는 UUID, owner_id는 서버가 검증한 사용자 ID입니다.
-- owner_id에 auth.users 외래키를 걸지 않습니다(심판 토큰의 사용자는 auth.users에 없습니다).
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notes_owner_idx on public.notes (owner_id);

alter table public.notes enable row level security;
revoke all on public.notes from anon, authenticated;
grant select, insert, update, delete on public.notes to service_role;

-- 4단계: RLS와 최소 권한. 서버 함수는 service_role 키로 접근하므로 RLS를 우회하며,
-- 소유자 검사는 api/notes.js가 맡습니다. 아래는 직접 Data API 접근에 대한 두 번째 방어선입니다.
revoke all on table public.notes from public, anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;
grant select, insert, update, delete on table public.notes to service_role;

alter table public.notes enable row level security;
drop policy if exists notes_select_own on public.notes;
drop policy if exists notes_insert_own on public.notes;
drop policy if exists notes_update_own on public.notes;
drop policy if exists notes_delete_own on public.notes;
create policy notes_select_own on public.notes for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy notes_insert_own on public.notes for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy notes_update_own on public.notes for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy notes_delete_own on public.notes for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- 5단계: 직접 접근 길 닫기. 브라우저는 /api(Vercel 서버 함수)로만 메모를 다룹니다.
-- 메모 테이블의 PUBLIC·anon·authenticated 직접 권한을 모두 회수하고, 서버 전용 키(service_role)만 남깁니다.
-- (RLS와 위 정책은 켜 둔 채 남겨 두어, 나중에 실수로 권한이 다시 열려도 본인 행만 보이게 하는 두 번째 방어선이 됩니다.)
revoke all on table public.notes from public, anon, authenticated;
grant select, insert, update, delete on table public.notes to service_role;

-- 10단계: 메모 한 건 복원용 사본(notes_backup)과 덧붙이기 전용 감사 기록(notes_audit).
-- 둘 다 서버 전용 키(service_role)만 접근합니다. 메모 내용은 사본에만 있고, 감사 기록에는 해시와 이벤트 이름만 남깁니다.
create table if not exists public.notes_backup (
  note_id uuid primary key,
  owner_id uuid not null,
  title text not null,
  body text not null default '',
  content_sha256 text not null,
  taken_at timestamptz not null default now()
);
create index if not exists notes_backup_owner_idx on public.notes_backup (owner_id);

create table if not exists public.notes_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event text not null,
  note_id uuid,
  owner_id uuid not null,
  detail text not null default '{}'
);
create index if not exists notes_audit_owner_idx on public.notes_audit (owner_id, at);

alter table public.notes_backup enable row level security;
alter table public.notes_audit enable row level security;
revoke all on table public.notes_backup from public, anon, authenticated;
revoke all on table public.notes_audit from public, anon, authenticated;
grant select, insert, update on table public.notes_backup to service_role;
-- 감사 기록은 읽기와 덧붙이기만 허용합니다(수정·삭제 권한 없음).
grant select, insert on table public.notes_audit to service_role;
-- 감사 기록과 사본 테이블은 비우기(truncate)·참조·트리거 권한도 주지 않습니다.
revoke truncate, references, trigger on table public.notes_audit from service_role;
revoke truncate, references, trigger on table public.notes_backup from service_role;
revoke usage on sequence public.notes_audit_id_seq from public, anon, authenticated;
grant usage, select on sequence public.notes_audit_id_seq to service_role;

-- 11단계: 기기 등록부. 브라우저(기기)가 승인을 요청하면 pending 으로 들어가고, 서버가 확인한 뒤에만 approved 가 됩니다.
-- 기기 비밀은 저장하지 않고 SHA-256 지문(secret_sha256)만 둡니다. 서버 전용 키(service_role)만 접근합니다.
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  secret_sha256 text not null,
  label text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'revoked')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  last_seen_at timestamptz,
  unique (owner_id, secret_sha256)
);
create index if not exists devices_owner_idx on public.devices (owner_id, created_at);

alter table public.devices enable row level security;
revoke all on table public.devices from public, anon, authenticated;
grant select, insert, update on table public.devices to service_role;
