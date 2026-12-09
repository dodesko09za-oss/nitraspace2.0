create table public.instagram_news (
  post_code text primary key check (post_code ~ '^[A-Za-z0-9_-]{1,64}$'),
  kind text not null check (kind in ('p', 'reel')),
  published_at timestamptz not null default now()
);
alter table public.instagram_news enable row level security;
revoke all on public.instagram_news from public, anon, authenticated;
grant select on public.instagram_news to anon, authenticated;
grant insert (post_code, kind), delete on public.instagram_news to authenticated;
create policy instagram_news_read on public.instagram_news for select to anon, authenticated using (true);
create policy instagram_news_add on public.instagram_news for insert to authenticated with check ((select public.is_admin()));
create policy instagram_news_remove on public.instagram_news for delete to authenticated using ((select public.is_admin()));
