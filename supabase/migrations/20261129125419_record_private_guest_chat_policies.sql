create table if not exists public.nitra_guest_chat_claims (
  room_id uuid not null,
  member_id uuid not null default auth.uid(),
  peer_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (room_id, member_id)
);
alter table public.nitra_guest_chat_claims enable row level security;
revoke all on public.nitra_guest_chat_claims from public, anon, authenticated;
grant insert (room_id, peer_id) on public.nitra_guest_chat_claims to authenticated;
drop policy if exists guest_chat_insert_own on public.nitra_guest_chat_claims;
create policy guest_chat_insert_own on public.nitra_guest_chat_claims
for insert to authenticated with check (
  member_id = (select auth.uid()) and peer_id <> member_id
  and (select auth.jwt()->>'is_anonymous') = 'true'
);

create or replace function private.can_join_guest_chat(topic text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.nitra_guest_chat_claims a
    join public.nitra_guest_chat_claims b
      on b.room_id = a.room_id and b.member_id = a.peer_id and b.peer_id = a.member_id
    where a.member_id = (select auth.uid())
      and (select auth.jwt()->>'is_anonymous') = 'true'
      and a.room_id::text = split_part(topic, ':', 2)
      and topic = format('guest-chat:%s:%s:%s', a.room_id,
        least(a.member_id, a.peer_id), greatest(a.member_id, a.peer_id))
      and least(a.created_at, b.created_at) > now() - interval '12 hours'
  );
$$;
revoke all on function private.can_join_guest_chat(text) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.can_join_guest_chat(text) to authenticated;

create or replace function public.guest_chat_ready(room_topic text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.can_join_guest_chat(room_topic); $$;
revoke all on function public.guest_chat_ready(text) from public, anon, authenticated;
grant execute on function public.guest_chat_ready(text) to authenticated;

drop policy if exists guest_chat_realtime_read on realtime.messages;
create policy guest_chat_realtime_read on realtime.messages
for select to authenticated using (
  extension in ('broadcast','presence')
  and private.can_join_guest_chat((select realtime.topic()))
);
drop policy if exists guest_chat_realtime_write on realtime.messages;
create policy guest_chat_realtime_write on realtime.messages
for insert to authenticated with check (
  extension in ('broadcast','presence')
  and private.can_join_guest_chat((select realtime.topic()))
);
drop policy if exists guest_chat_realtime_read_guard on realtime.messages;
create policy guest_chat_realtime_read_guard on realtime.messages as restrictive
for select to authenticated using (
  split_part((select realtime.topic()), ':', 1) <> 'guest-chat'
  or private.can_join_guest_chat((select realtime.topic()))
);
drop policy if exists guest_chat_realtime_write_guard on realtime.messages;
create policy guest_chat_realtime_write_guard on realtime.messages as restrictive
for insert to authenticated with check (
  split_part((select realtime.topic()), ':', 1) <> 'guest-chat'
  or private.can_join_guest_chat((select realtime.topic()))
);
drop policy if exists guest_chat_realtime_anon_read_guard on realtime.messages;
create policy guest_chat_realtime_anon_read_guard on realtime.messages as restrictive
for select to anon using (split_part((select realtime.topic()), ':', 1) <> 'guest-chat');
drop policy if exists guest_chat_realtime_anon_write_guard on realtime.messages;
create policy guest_chat_realtime_anon_write_guard on realtime.messages as restrictive
for insert to anon with check (split_part((select realtime.topic()), ':', 1) <> 'guest-chat');
