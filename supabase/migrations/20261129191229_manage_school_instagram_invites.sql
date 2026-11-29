create table public.school_instagram_invites (
  school_id smallint primary key check (school_id between 1 and 22),
  invite_url text not null check (
    char_length(invite_url) <= 500 and
    invite_url ~ '^https://(ig[.]me/j/|(www[.])?instagram[.]com/direct/(t|join)/)[^/?#[:space:]]+'
  )
);

alter table public.school_instagram_invites enable row level security;
revoke all on public.school_instagram_invites from public, anon, authenticated;
grant select on public.school_instagram_invites to anon, authenticated;
grant insert, update, delete on public.school_instagram_invites to authenticated;

create policy school_invites_read on public.school_instagram_invites
for select to anon, authenticated using (true);

create policy school_invites_manage on public.school_instagram_invites
for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));
