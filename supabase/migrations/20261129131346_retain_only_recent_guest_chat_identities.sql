create table private.nitra_guest_chat_identities (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null
);
revoke all on private.nitra_guest_chat_identities from public, anon, authenticated;

create function private.register_nitra_guest_chat_identity()
returns trigger
language plpgsql security definer set search_path = ''
as $registration$
begin
  if new.is_anonymous is true and new.raw_user_meta_data ->> 'nitra_purpose' = 'random_chat_v1' then
    insert into private.nitra_guest_chat_identities(user_id, created_at)
    values (new.id, new.created_at);
  end if;
  return new;
end;
$registration$;
revoke all on function private.register_nitra_guest_chat_identity() from public, anon, authenticated;
create trigger on_nitra_guest_chat_identity_created
after insert on auth.users
for each row execute function private.register_nitra_guest_chat_identity();

create function private.purge_nitra_guest_chat_identities()
returns bigint language sql set search_path = ''
as $cleanup$
  with removed as (
    delete from auth.users u
    using private.nitra_guest_chat_identities guest
    where u.id = guest.user_id
      and u.is_anonymous is true
      and guest.created_at < now() - interval '48 hours'
      and not exists (select 1 from public.school_chat_messages m where m.author_id = u.id)
      and not exists (select 1 from storage.objects o where o.owner_id = u.id::text)
    returning u.id
  )
  select count(*) from removed;
$cleanup$;
revoke all on function private.purge_nitra_guest_chat_identities() from public, anon, authenticated;

select cron.schedule('nitra-guest-chat-identity-retention','15 * * * *',
  $job$select private.purge_nitra_guest_chat_identities();$job$
);
