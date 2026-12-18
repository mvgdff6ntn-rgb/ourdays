-- Our Days: Supabase 설정 SQL
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 Run 하세요.
-- 맨 아래 '입장 코드'를 꼭 원하는 값으로 바꾸세요 (길수록 안전해요).

-- 1) 입장 코드 (아무도 직접 읽을 수 없는 표)
create table if not exists public.room (
  id int primary key default 1 check (id = 1),
  code text not null
);
alter table public.room enable row level security;

-- 2) 멤버, 기록, 댓글
create table if not exists public.members (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  nick text not null default '',
  img text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author uuid not null default auth.uid() references public.members(id) on delete cascade,
  cat text not null check (cat in ('일기','독서','영화','식사')),
  body text not null default '' check (length(body) <= 5000),
  img text not null default '',
  day date not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author uuid not null default auth.uid() references public.members(id) on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists posts_day_idx on public.posts(day);
create index if not exists comments_post_idx on public.comments(post_id);

-- 3) 멤버인지 확인 / 입장 코드로 가입
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members where id = auth.uid())
$$;

create or replace function public.join_room(p_code text, p_nick text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.room where code = p_code) then
    raise exception 'wrong code';
  end if;
  insert into public.members (id, nick) values (auth.uid(), left(coalesce(p_nick, ''), 16))
  on conflict (id) do nothing;
end $$;

revoke execute on function public.join_room(text, text) from public, anon;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.is_member() to authenticated;

-- 테이블 사용 권한 (새 프로젝트는 자동으로 안 주어질 수 있어요)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.posts, public.comments to authenticated;
grant select, update on public.members to authenticated;

-- 4) 접근 규칙: 멤버만 읽고, 자기 것만 고치고 지움
alter table public.members enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;

drop policy if exists m_read on public.members;
drop policy if exists m_update on public.members;
create policy m_read on public.members for select to authenticated using (public.is_member());
create policy m_update on public.members for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists p_read on public.posts;
drop policy if exists p_insert on public.posts;
drop policy if exists p_update on public.posts;
drop policy if exists p_delete on public.posts;
create policy p_read on public.posts for select to authenticated using (public.is_member());
create policy p_insert on public.posts for insert to authenticated with check (public.is_member() and author = auth.uid());
create policy p_update on public.posts for update to authenticated using (author = auth.uid()) with check (author = auth.uid());
create policy p_delete on public.posts for delete to authenticated using (author = auth.uid());

drop policy if exists c_read on public.comments;
drop policy if exists c_insert on public.comments;
drop policy if exists c_delete on public.comments;
create policy c_read on public.comments for select to authenticated using (public.is_member());
create policy c_insert on public.comments for insert to authenticated with check (public.is_member() and author = auth.uid());
create policy c_delete on public.comments for delete to authenticated using (author = auth.uid());

-- 5) 사진 저장소 (비공개, 멤버만 볼 수 있음, 한 장 최대 5MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists photos_read on storage.objects;
drop policy if exists photos_insert on storage.objects;
drop policy if exists photos_delete on storage.objects;
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member());
create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- 6) 실시간 업데이트 (친구가 글을 쓰면 바로 보이게)
do $$ begin
  alter publication supabase_realtime add table public.posts, public.comments, public.members;
exception when others then null; end $$;

-- 7) ★ 입장 코드 정하기: '여기에-우리만-아는-코드' 를 바꾸세요 ★
insert into public.room (id, code) values (1, '여기에-우리만-아는-코드')
on conflict (id) do update set code = excluded.code;

-- 기기 연결(계정 합치기) 기능
create table if not exists public.link_codes (
  code text primary key,
  uid uuid not null references public.members(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.link_codes enable row level security;

create or replace function public.make_link_code() returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not public.is_member() then raise exception 'not member'; end if;
  delete from public.link_codes where uid = auth.uid() or expires_at < now();
  c := upper(substr(md5(gen_random_uuid()::text), 1, 6));
  insert into public.link_codes (code, uid, expires_at) values (c, auth.uid(), now() + interval '10 minutes');
  return c;
end $$;

create or replace function public.use_link_code(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare old uuid; o record;
begin
  if not public.is_member() then raise exception 'not member'; end if;
  select uid into old from public.link_codes where code = upper(trim(p_code)) and expires_at > now();
  if old is null then raise exception 'bad code'; end if;
  if old = auth.uid() then raise exception 'same device'; end if;
  select nick, img into o from public.members where id = old;
  update public.members set nick = coalesce(nullif(o.nick, ''), nick), img = coalesce(nullif(o.img, ''), img) where id = auth.uid();
  update public.posts set author = auth.uid() where author = old;
  update public.comments set author = auth.uid() where author = old;
  delete from public.link_codes where uid = old;
  delete from public.members where id = old;
end $$;

revoke execute on function public.make_link_code() from public, anon;
revoke execute on function public.use_link_code(text) from public, anon;
grant execute on function public.make_link_code() to authenticated;
grant execute on function public.use_link_code(text) to authenticated;

-- 합친 뒤에도 예전 기기에서 올린 사진을 지울 수 있게
drop policy if exists photos_delete on storage.objects;
create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.posts where img = name and author = auth.uid())
    or exists (select 1 from public.members where img = name and id = auth.uid())
  ));
