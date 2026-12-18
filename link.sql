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
