alter table public.unreleased_tells add column drop_number bigint, add column title text check (char_length(title) <= 80);
with numbered as (select id, row_number() over (order by created_at, id) as n from public.unreleased_tells)
update public.unreleased_tells t set drop_number=n.n from numbered n where n.id=t.id;
alter table public.unreleased_tells alter column drop_number set not null;
alter table public.unreleased_tells alter column drop_number add generated always as identity;
select setval(pg_get_serial_sequence('public.unreleased_tells','drop_number'), coalesce(max(drop_number),1), count(*)>0) from public.unreleased_tells;
alter table public.unreleased_tells add constraint unreleased_tells_drop_number_key unique (drop_number);
grant insert(title) on public.unreleased_tells to authenticated;
