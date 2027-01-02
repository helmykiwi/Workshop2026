create function public.sisa_request_ai() returns boolean
language plpgsql security definer set search_path='' as $$
declare caller text:=sisa_private.identity();
begin
 if caller is null or coalesce(sisa_private.access_level(),'') not in ('admin','user') then
   raise exception 'Active profile required' using errcode='42501';
 end if;
 return public.sisa_allow_ai(caller);
end $$;
revoke all on function public.sisa_request_ai() from public, anon;
grant execute on function public.sisa_request_ai() to authenticated;
