create function private.purge_inactive_anonymous_accounts()
returns bigint language sql set search_path = ''
as $cleanup$
  with removed as (delete from auth.users u where u.is_anonymous is true
  and greatest(u.created_at,u.last_sign_in_at)<now()-interval '7 days'
  and not exists(select 1 from auth.sessions s where s.user_id=u.id
    and greatest(s.created_at,s.updated_at,s.refreshed_at)>=now()-interval '7 days')
  and not exists(select 1 from private.nitra_guest_chat_identities g where g.user_id=u.id)
  and not exists(select 1 from public.profiles p where p.id=u.id)
  and not exists(select 1 from public.school_chat_messages m where m.author_id=u.id)
  and not exists(select 1 from public.nitra_guest_chat_claims c where c.member_id=u.id or c.peer_id=u.id)
  and not exists(select 1 from storage.objects o where o.owner_id=u.id::text) returning u.id)
  select count(*) from removed;
$cleanup$;
revoke all on function private.purge_inactive_anonymous_accounts() from public, anon, authenticated;
select cron.schedule('nitra-inactive-anonymous-accounts','25 3 * * *',
  $job$select private.purge_inactive_anonymous_accounts();$job$
);
