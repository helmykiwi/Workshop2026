create function public.sisa_account(target text) returns uuid language sql security definer set search_path='' as $$
 select id from auth.users where coalesce(raw_app_meta_data->>'sisa_id',id::text)=target
$$;
revoke all on function public.sisa_account(text) from public,authenticated,anon;
grant execute on function public.sisa_account(text) to service_role;
create table sisa_private.usage (uid text primary key,day date,hits int);
alter table sisa_private.usage enable row level security;
create function public.sisa_allow_ai(target text) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
 insert into sisa_private.usage as r values(target,current_date,1) on conflict(uid) do update set day=current_date,hits=case when r.day=current_date then r.hits+1 else 1 end returning hits into n;
 return n<=20;
end $$;
revoke all on function public.sisa_allow_ai(text) from public,authenticated,anon;
grant execute on function public.sisa_allow_ai(text) to service_role;
create function public.sisa_cleanup(target text) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.sisa_records where (kind in ('users','buyerPreferences','businessLocations') and id=target) or (kind='listings' and data->>'sellerId'=target) or (kind in ('groupBuys','savedReports') and data->>'ownerId'=target);
 delete from sisa_private.usage where uid=target;
end $$;
revoke all on function public.sisa_cleanup(text) from public,authenticated,anon;
grant execute on function public.sisa_cleanup(text) to service_role;
