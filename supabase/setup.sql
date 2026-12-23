-- 모아봄 저장 공간 만들기
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여넣고 Run.
-- 맨 아래 '선생님 비밀번호' 줄의 글자만 바꿔서 실행하세요.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.md_config (id int primary key default 1 check (id = 1), pw_hash text not null);
create table if not exists public.md_boards (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.md_posts (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.md_boards(id) on delete cascade,
  owner text not null,
  data jsonb not null default '{}'::jsonb,
  approved boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.md_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.md_posts(id) on delete cascade,
  owner text not null,
  author text not null default '',
  body text not null,
  approved boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.md_reactions (
  post_id uuid not null references public.md_posts(id) on delete cascade,
  owner text not null,
  value text not null,
  primary key (post_id, owner)
);
create index if not exists md_posts_board on public.md_posts(board_id);
create index if not exists md_comments_post on public.md_comments(post_id);

-- 표는 직접 못 읽고 못 쓴다. 아래 함수로만 드나든다.
alter table public.md_config enable row level security;
alter table public.md_boards enable row level security;
alter table public.md_posts enable row level security;
alter table public.md_comments enable row level security;
alter table public.md_reactions enable row level security;
revoke all on public.md_config, public.md_boards, public.md_posts, public.md_comments, public.md_reactions from anon, authenticated;

create or replace function public.md_is_teacher(p_pw text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare ok boolean;
begin
  if p_pw is null or p_pw = '' then return false; end if;
  select pw_hash = crypt(p_pw, pw_hash) into ok from md_config where id = 1;
  if not coalesce(ok, false) then perform pg_sleep(1); end if;
  return coalesce(ok, false);
end $$;

create or replace function public.md_need_teacher(p_pw text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not md_is_teacher(p_pw) then raise exception '선생님 비밀번호가 맞지 않아요'; end if;
end $$;

create or replace function public.md_check(p_pw text) returns boolean
language sql security definer set search_path = public as $$ select md_is_teacher(p_pw) $$;

create or replace function public.md_boards_list(p_pw text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform md_need_teacher(p_pw);
  return coalesce((select jsonb_agg(b.data || jsonb_build_object('id', b.id, 'code', b.code, 'createdAt', b.created_at,
      'count', (select count(*) from md_posts p where p.board_id = b.id),
      'pending', (select count(*) from md_posts p where p.board_id = b.id and not p.approved))
    order by b.created_at desc) from md_boards b), '[]'::jsonb);
end $$;

create or replace function public.md_board_save(p_pw text, p_board jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v md_boards; v_code text; v_data jsonb := p_board - 'id' - 'code' - 'createdAt' - 'count' - 'pending';
begin
  perform md_need_teacher(p_pw);
  if p_board->>'id' is null then
    loop
      v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit when not exists (select 1 from md_boards where code = v_code);
    end loop;
    insert into md_boards(code, data) values (v_code, v_data) returning * into v;
  else
    v_code := p_board->>'code';
    if v_code is not null and v_code !~ '^[a-z0-9_-]{4,40}$' then raise exception '주소는 영어 소문자·숫자·-_ 4~40자예요'; end if;
    if exists (select 1 from md_boards where code = v_code and id <> (p_board->>'id')::uuid) then raise exception '이미 쓰고 있는 주소예요'; end if;
    update md_boards set data = v_data, code = coalesce(v_code, code) where id = (p_board->>'id')::uuid returning * into v;
  end if;
  return v.data || jsonb_build_object('id', v.id, 'code', v.code, 'createdAt', v.created_at);
end $$;

create or replace function public.md_board_delete(p_pw text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform md_need_teacher(p_pw);
  delete from md_boards where id = p_id;
end $$;

create or replace function public.md_get(p_code text, p_token text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v md_boards; t boolean := md_is_teacher(p_pw);
begin
  select * into v from md_boards where code = p_code;
  if v.id is null or (not t and coalesce((v.data->>'trashed')::boolean, false)) then return null; end if;
  return jsonb_build_object(
    'teacher', t,
    'board', v.data || jsonb_build_object('id', v.id, 'code', v.code, 'createdAt', v.created_at),
    'posts', coalesce((select jsonb_agg(p.data || jsonb_build_object(
        'id', p.id, 'createdAt', p.created_at, 'updatedAt', p.updated_at, 'approved', p.approved, 'mine', p.owner = p_token,
        'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author, 'body', c.body,
              'createdAt', c.created_at, 'approved', c.approved, 'mine', c.owner = p_token) order by c.created_at)
            from md_comments c where c.post_id = p.id and (t or c.approved or c.owner = p_token)), '[]'::jsonb),
        'reactions', coalesce((select jsonb_agg(jsonb_build_object('value', r.value, 'mine', r.owner = p_token))
            from md_reactions r where r.post_id = p.id), '[]'::jsonb)
      ) order by p.created_at)
      from md_posts p where p.board_id = v.id and (t or p.approved or p.owner = p_token)), '[]'::jsonb));
end $$;

create or replace function public.md_post_save(p_code text, p_token text, p_pw text, p_post jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v md_boards; t boolean := md_is_teacher(p_pw); v_id uuid; v_need boolean; v_data jsonb;
begin
  select * into v from md_boards where code = p_code;
  if v.id is null or (not t and coalesce((v.data->>'trashed')::boolean, false)) then raise exception '게시판이 없어요'; end if;
  if not t and coalesce((v.data->>'locked')::boolean, false) then raise exception '지금은 게시판이 잠겨 있어요'; end if;
  if length(coalesce(p_token, '')) < 16 then raise exception '잘못된 요청'; end if;
  if length(p_post::text) > 30000 then raise exception '글이 너무 길어요'; end if;
  v_data := p_post - 'id' - 'createdAt' - 'updatedAt' - 'approved' - 'mine' - 'comments' - 'reactions';
  v_need := not t and coalesce(v.data->>'moderation', 'none') = 'approve';
  if p_post->>'id' is null then
    if (select count(*) from md_posts where board_id = v.id) >= 2000 then raise exception '게시물이 너무 많아요'; end if;
    insert into md_posts(board_id, owner, data, approved,
        created_at) values (v.id, p_token, v_data, not v_need,
        case when t then coalesce((p_post->>'createdAt')::timestamptz, now()) else now() end)
      returning id into v_id;
  else
    update md_posts set data = data || v_data, updated_at = now(),
        -- 내용을 바꾸면 다시 승인받는다 (자리만 옮기면 그대로)
        approved = case when v_need and (v_data ?| array['subject','body','attach','author']) then false else approved end
      where id = (p_post->>'id')::uuid and board_id = v.id and (t or owner = p_token)
      returning id into v_id;
    if v_id is null then raise exception '내가 쓴 게시물만 바꿀 수 있어요'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.md_post_delete(p_token text, p_pw text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t boolean := md_is_teacher(p_pw);
begin
  delete from md_posts where id = p_id and (t or owner = p_token);
end $$;

create or replace function public.md_approve(p_pw text, p_id uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform md_need_teacher(p_pw);
  if p_kind = 'comment' then update md_comments set approved = true where id = p_id;
  else update md_posts set approved = true where id = p_id; end if;
end $$;

create or replace function public.md_comment_add(p_token text, p_pw text, p_post uuid, p_author text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare t boolean := md_is_teacher(p_pw); d jsonb;
begin
  select b.data into d from md_posts p join md_boards b on b.id = p.board_id where p.id = p_post;
  if d is null then raise exception '게시물이 없어요'; end if;
  if not t and (coalesce((d->>'locked')::boolean, false) or coalesce((d->>'trashed')::boolean, false) or not coalesce((d->>'comments')::boolean, true)) then
    raise exception '댓글을 쓸 수 없어요'; end if;
  if length(trim(p_body)) = 0 or length(p_body) > 2000 or length(coalesce(p_token,'')) < 16 then raise exception '댓글을 확인해 주세요'; end if;
  insert into md_comments(post_id, owner, author, body, approved)
    values (p_post, p_token, left(coalesce(p_author,''), 30), p_body, t or coalesce(d->>'moderation','none') <> 'approve');
end $$;

create or replace function public.md_comment_delete(p_token text, p_pw text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t boolean := md_is_teacher(p_pw);
begin
  delete from md_comments where id = p_id and (t or owner = p_token);
end $$;

create or replace function public.md_react(p_token text, p_pw text, p_post uuid, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare t boolean := md_is_teacher(p_pw); d jsonb;
begin
  if length(coalesce(p_token,'')) < 16 then raise exception '잘못된 요청'; end if;
  select b.data into d from md_posts p join md_boards b on b.id = p.board_id where p.id = p_post;
  if d is null then raise exception '게시물이 없어요'; end if;
  if not t and (coalesce((d->>'locked')::boolean, false) or coalesce((d->>'trashed')::boolean, false)
      or coalesce(d->>'reaction', 'like') in ('none', 'grade')) then raise exception '반응을 남길 수 없어요'; end if;
  if p_value is null or p_value = '' then
    delete from md_reactions where post_id = p_post and owner = p_token;
  else
    insert into md_reactions(post_id, owner, value) values (p_post, p_token, left(p_value, 8))
      on conflict (post_id, owner) do update set value = excluded.value;
  end if;
end $$;

revoke execute on function public.md_is_teacher(text), public.md_need_teacher(text) from public, anon, authenticated;
grant execute on function public.md_check(text), public.md_boards_list(text), public.md_board_save(text, jsonb),
  public.md_board_delete(text, uuid), public.md_get(text, text, text), public.md_post_save(text, text, text, jsonb),
  public.md_post_delete(text, text, uuid), public.md_approve(text, uuid, text),
  public.md_comment_add(text, text, uuid, text, text), public.md_comment_delete(text, text, uuid),
  public.md_react(text, text, uuid, text) to anon, authenticated;

-- 사진·파일 보관함 (한 파일 20MB까지)
insert into storage.buckets (id, name, public, file_size_limit) values ('md-files', 'md-files', true, 20971520)
  on conflict (id) do update set public = true, file_size_limit = 20971520;
drop policy if exists "md_files_upload" on storage.objects;
create policy "md_files_upload" on storage.objects for insert to anon, authenticated with check (bucket_id = 'md-files');

-- ▼▼▼ 선생님 비밀번호: 아래 한 줄의 '여기에비밀번호' 만 8글자 이상으로 바꾸세요 ▼▼▼
do $$
declare p text := '여기에비밀번호';
begin
  if p like '여기에%' or length(p) < 8 then
    raise exception '비밀번호를 8글자 이상으로 바꾼 뒤 다시 Run 하세요';
  end if;
  insert into public.md_config(id, pw_hash) values (1, extensions.crypt(p, extensions.gen_salt('bf')))
    on conflict (id) do update set pw_hash = excluded.pw_hash;
end $$;
