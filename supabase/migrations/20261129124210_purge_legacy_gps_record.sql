do $purge$
begin
  lock table private.profile_geo_locations in share row exclusive mode;
  if (select count(*) from private.profile_geo_locations) > 1 then
    raise exception 'Expected at most one legacy GPS record';
  end if;
  delete from private.profile_geo_locations where user_id is not null;
end;
$purge$;
