-- Our Days 업데이트: 일기장 여러 개 (지호랑, 유림이랑 ...)
-- schema.sql, link.sql 다음에 한 번만 실행하세요. 지금까지 쓴 글은 첫 일기장으로 옮겨져요.

-- 1) 일기장과 일기장 멤버
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null default '우리 일기장' check (length(name) between 1 and 30),
  code text not null unique check (length(code) >= 4),
  created_at timestamptz not null default now()
);
alter table public.rooms enable row level security;

create table if not exists public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  uid uuid not null references public.members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (room_id, uid)
);
alter table public.room_members enable row level security;
-- 일기장 이름은 사람마다 따로 (비워두면 같이 쓰는 친구 이름으로 보여요)
alter table public.room_members add column if not exists label text not null default '';

-- 2) 지금까지의 일기장을 첫 번째 일기장으로 옮기기
insert into public.rooms (name, code)
select '우리 일기장', code from public.room
where not exists (select 1 from public.rooms);

insert into public.room_members (room_id, uid)
select (select id from public.rooms order by created_at limit 1), id from public.members
on conflict do nothing;

alter table public.posts add column if not exists room_id uuid references public.rooms(id) on delete cascade;
update public.posts set room_id = (select id from public.rooms order by created_at limit 1) where room_id is null;
alter table public.posts alter column room_id set not null;
create index if not exists posts_room_idx on public.posts(room_id, day);

grant select, insert, update, delete on public.rooms, public.room_members to authenticated;

-- 3) 도우미 함수
create or replace function public.in_room(r uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.room_members where room_id = r and uid = auth.uid())
$$;

create or replace function public.shares_room(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.room_members a join public.room_members b on a.room_id = b.room_id
    where a.uid = auth.uid() and b.uid = other)
$$;

-- 입장 코드로 일기장에 들어가기 (처음이면 멤버도 만들어요)
drop function if exists public.join_room(text, text);
create function public.join_room(p_code text, p_nick text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into r from public.rooms where code = trim(p_code);
  if r is null then raise exception 'wrong code'; end if;
  insert into public.members (id, nick) values (auth.uid(), left(coalesce(nullif(trim(p_nick), ''), '친구'), 16))
  on conflict (id) do nothing;
  insert into public.room_members (room_id, uid) values (r, auth.uid()) on conflict do nothing;
  return r;
end $$;

-- 새 일기장 만들기
create or replace function public.create_room(p_name text, p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if not public.is_member() then raise exception 'not member'; end if;
  if length(trim(p_code)) < 4 then raise exception 'short code'; end if;
  if exists (select 1 from public.rooms where code = trim(p_code)) then raise exception 'code taken'; end if;
  insert into public.rooms (name, code) values (coalesce(nullif(left(trim(p_name), 30), ''), '새 일기장'), trim(p_code)) returning id into r;
  insert into public.room_members (room_id, uid) values (r, auth.uid());
  return r;
end $$;

create or replace function public.rename_room(p_room uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.in_room(p_room) then raise exception 'not in room'; end if;
  update public.rooms set name = left(trim(p_name), 30) where id = p_room;
end $$;

create or replace function public.set_room_label(p_room uuid, p_label text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.room_members set label = left(trim(coalesce(p_label, '')), 30)
  where room_id = p_room and uid = auth.uid();
end $$;
revoke execute on function public.set_room_label(uuid, text) from public, anon;
grant execute on function public.set_room_label(uuid, text) to authenticated;

create or replace function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.room_members where room_id = p_room and uid = auth.uid();
end $$;

-- 계정 합치기도 일기장 멤버십을 옮기도록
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
  insert into public.room_members (room_id, uid) select room_id, auth.uid() from public.room_members where uid = old on conflict do nothing;
  update public.posts set author = auth.uid() where author = old;
  update public.comments set author = auth.uid() where author = old;
  delete from public.link_codes where uid = old;
  delete from public.members where id = old;
end $$;

revoke execute on function public.join_room(text, text) from public, anon;
revoke execute on function public.create_room(text, text) from public, anon;
revoke execute on function public.rename_room(uuid, text) from public, anon;
revoke execute on function public.leave_room(uuid) from public, anon;
grant execute on function public.join_room(text, text) to authenticated;
grant execute on function public.create_room(text, text) to authenticated;
grant execute on function public.rename_room(uuid, text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.in_room(uuid) to authenticated;
grant execute on function public.shares_room(uuid) to authenticated;

-- 4) 접근 규칙: 같은 일기장 사람끼리만
drop policy if exists r_read on public.rooms;
create policy r_read on public.rooms for select to authenticated using (public.in_room(id));

drop policy if exists rm_read on public.room_members;
create policy rm_read on public.room_members for select to authenticated using (public.in_room(room_id));

drop policy if exists m_read on public.members;
create policy m_read on public.members for select to authenticated using (id = auth.uid() or public.shares_room(id));

drop policy if exists p_read on public.posts;
drop policy if exists p_insert on public.posts;
drop policy if exists p_update on public.posts;
create policy p_read on public.posts for select to authenticated using (public.in_room(room_id));
create policy p_insert on public.posts for insert to authenticated with check (public.in_room(room_id) and author = auth.uid());
create policy p_update on public.posts for update to authenticated using (author = auth.uid()) with check (author = auth.uid() and public.in_room(room_id));

drop policy if exists c_read on public.comments;
drop policy if exists c_insert on public.comments;
create policy c_read on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and public.in_room(p.room_id)));
create policy c_insert on public.comments for insert to authenticated
  with check (author = auth.uid() and exists (select 1 from public.posts p where p.id = post_id and public.in_room(p.room_id)));

drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.posts p where p.img = name and public.in_room(p.room_id))
    or exists (select 1 from public.members m where m.img = name and public.shares_room(m.id))
  ));

do $$ begin
  alter publication supabase_realtime add table public.rooms, public.room_members;
exception when others then null; end $$;
