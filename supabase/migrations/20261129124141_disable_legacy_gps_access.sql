revoke execute on function public.set_profile_gps(double precision,double precision,double precision),
  public.clear_profile_gps(), public.my_gps_state(), public.discover_profiles_geo(text,integer)
from public, anon, authenticated;
revoke execute on function private.set_profile_gps(double precision,double precision,double precision),
  private.clear_profile_gps(), private.my_gps_state(), private.discover_profiles_geo(text,integer)
from public, anon, authenticated;
