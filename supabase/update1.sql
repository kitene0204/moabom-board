-- 모아봄 추가 기능 1: 방문자 권한(작성·댓글·보기·제출만)과 게시판 비밀번호
-- SQL Editor 에 붙여넣고 Run. 비밀번호를 고칠 필요 없어요.

drop function if exists public.md_get(text, text, text);
create or replace function public.md_get(p_code text, p_token text, p_pw text, p_pass text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v md_boards; t boolean := md_is_teacher(p_pw); only_mine boolean;
begin
  select * into v from md_boards where code = p_code;
  if v.id is null or (not t and coalesce((v.data->>'trashed')::boolean, false)) then return null; end if;
  if not t and coalesce(v.data->>'pass', '') <> '' and v.data->>'pass' is distinct from p_pass then
    if p_pass is not null then perform pg_sleep(1); end if;
    return jsonb_build_object('locked_by_pass', true);
  end if;
  only_mine := not t and coalesce(v.data->>'access', 'write') = 'submit';
  return jsonb_build_object(
    'teacher', t,
    'board', (case when t then v.data else v.data - 'pass' end) || jsonb_build_object('id', v.id, 'code', v.code, 'createdAt', v.created_at),
    'posts', coalesce((select jsonb_agg(p.data || jsonb_build_object(
        'id', p.id, 'createdAt', p.created_at, 'updatedAt', p.updated_at, 'approved', p.approved, 'mine', p.owner = p_token,
        'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author, 'body', c.body,
              'createdAt', c.created_at, 'approved', c.approved, 'mine', c.owner = p_token) order by c.created_at)
            from md_comments c where c.post_id = p.id and (t or c.approved or c.owner = p_token)), '[]'::jsonb),
        'reactions', coalesce((select jsonb_agg(jsonb_build_object('value', r.value, 'mine', r.owner = p_token))
            from md_reactions r where r.post_id = p.id), '[]'::jsonb)
      ) order by p.created_at)
      from md_posts p where p.board_id = v.id and (p.owner = p_token or t or (p.approved and not only_mine))), '[]'::jsonb));
end $$;

create or replace function public.md_post_save(p_code text, p_token text, p_pw text, p_post jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v md_boards; t boolean := md_is_teacher(p_pw); v_id uuid; v_need boolean; v_data jsonb;
begin
  select * into v from md_boards where code = p_code;
  if v.id is null or (not t and coalesce((v.data->>'trashed')::boolean, false)) then raise exception '게시판이 없어요'; end if;
  if not t and coalesce((v.data->>'locked')::boolean, false) then raise exception '지금은 게시판이 잠겨 있어요'; end if;
  if not t and coalesce(v.data->>'access', 'write') in ('read', 'comment') then raise exception '글쓰기가 꺼진 게시판이에요'; end if;
  if not t and coalesce(v.data->>'pass', '') <> '' and v.data->>'pass' is distinct from p_post->>'_pass' then raise exception '게시판 비밀번호가 필요해요'; end if;
  if length(coalesce(p_token, '')) < 16 then raise exception '잘못된 요청'; end if;
  if length(p_post::text) > 30000 then raise exception '글이 너무 길어요'; end if;
  v_data := p_post - 'id' - 'createdAt' - 'updatedAt' - 'approved' - 'mine' - 'comments' - 'reactions' - '_pass';
  v_need := not t and coalesce(v.data->>'moderation', 'none') = 'approve';
  if p_post->>'id' is null then
    if (select count(*) from md_posts where board_id = v.id) >= 2000 then raise exception '게시물이 너무 많아요'; end if;
    insert into md_posts(board_id, owner, data, approved, created_at)
      values (v.id, p_token, v_data, not v_need,
        case when t then coalesce((p_post->>'createdAt')::timestamptz, now()) else now() end)
      returning id into v_id;
  else
    update md_posts set data = data || v_data, updated_at = now(),
        approved = case when v_need and (v_data ?| array['subject','body','attach','author']) then false else approved end
      where id = (p_post->>'id')::uuid and board_id = v.id and (t or owner = p_token)
      returning id into v_id;
    if v_id is null then raise exception '내가 쓴 게시물만 바꿀 수 있어요'; end if;
  end if;
  return v_id;
end $$;

-- 보기 전용 게시판에는 댓글도 못 단다
create or replace function public.md_comment_add(p_token text, p_pw text, p_post uuid, p_author text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare t boolean := md_is_teacher(p_pw); d jsonb;
begin
  select b.data into d from md_posts p join md_boards b on b.id = p.board_id where p.id = p_post;
  if d is null then raise exception '게시물이 없어요'; end if;
  if not t and (coalesce((d->>'locked')::boolean, false) or coalesce((d->>'trashed')::boolean, false)
      or coalesce(d->>'access', 'write') = 'read' or not coalesce((d->>'comments')::boolean, true)) then
    raise exception '댓글을 쓸 수 없어요'; end if;
  if length(trim(p_body)) = 0 or length(p_body) > 2000 or length(coalesce(p_token,'')) < 16 then raise exception '댓글을 확인해 주세요'; end if;
  insert into md_comments(post_id, owner, author, body, approved)
    values (p_post, p_token, left(coalesce(p_author,''), 30), p_body, t or coalesce(d->>'moderation','none') <> 'approve');
end $$;

grant execute on function public.md_get(text, text, text, text) to anon, authenticated;

-- 파일 하나 50MB까지 (무료 요금제 최대)
update storage.buckets set file_size_limit = 52428800 where id = 'md-files';
notify pgrst, 'reload schema';
