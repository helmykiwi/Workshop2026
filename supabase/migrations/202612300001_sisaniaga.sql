create table public.sisa_records (
 kind text not null, id text not null, data jsonb not null check(jsonb_typeof(data)='object'),
 primary key(kind,id)
);
alter table public.sisa_records enable row level security;
revoke all on public.sisa_records from public,anon,authenticated;
grant all on public.sisa_records to service_role;
grant select on public.sisa_records to authenticated,anon;
create schema if not exists sisa_private;
create function sisa_private.identity() returns text language sql stable security definer set search_path='' as $$
 select coalesce(u.raw_app_meta_data->>'sisa_id',u.id::text) from auth.users u
 join auth.sessions s on u.id=s.user_id and s.id::text=auth.jwt()->>'session_id'
 where u.id=auth.uid() and (u.banned_until is null or u.banned_until<now())
$$;
create function sisa_private.access_level() returns text language sql stable security definer set search_path='' as $$
 select case when coalesce(data->>'status','active')='active' then coalesce(data->>'role','user') else 'blocked' end
 from public.sisa_records where kind='users' and id=sisa_private.identity()
$$;
create policy browse on public.sisa_records for select to anon,authenticated using(kind in ('categories','listings'));
create policy members on public.sisa_records for select to authenticated using(
 (kind='users' and id=(select sisa_private.identity())) or
 (select sisa_private.access_level())='admin' or
 ((select sisa_private.access_level())='user' and (
 kind in ('groupBuys','buyerPreferences','businessLocations') or
 (kind='orders' and (select sisa_private.identity()) in (data->>'sellerId',data->>'buyerId')) or
 (kind='enquiries' and (select sisa_private.identity()) in (data->>'senderId',data->>'recipientId')) or
 (kind='savedReports' and data->>'ownerId'=(select sisa_private.identity())))));
create function public.sisa_write(k text,i text,op text,p jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare u text:=sisa_private.identity(); lvl text:=sisa_private.access_level();
 a boolean:=coalesce(lvl='admin',false); old jsonb; d jsonb; stock jsonb; rem numeric; qty numeric; sid text;
begin
 if u is null or lvl='blocked' or (lvl is null and k<>'users') or i is null or length(i) not between 1 and 128 or jsonb_typeof(p) is distinct from 'object' or op not in ('add','set','update','delete','reserve','change','join') or op is null then raise exception 'Denied';end if;
 select data into old from public.sisa_records where kind=k and id=i for update;
 if old is null and op in ('update','join','change','delete') or old is not null and op in ('reserve','add') then raise exception 'Stale record';end if;
 d:=coalesce(old,'{}')||p;
 if k='orders' and op in ('reserve','change') then
  sid:=coalesce(old->>'listingId',p->>'listingId');
  select data into stock from public.sisa_records where kind='listings' and id=sid for update;
  qty:=(p->>'quantity')::numeric;
  if op='reserve' then
   if stock is null or stock->>'status' is distinct from 'available' or stock->>'sellerId'=u or
     exists(select 1 from unnest(array['price','name','unit','sellerId','category','condition','location']) f where stock->f is distinct from p->'expected'->f)
   then raise exception 'Stock changed';end if;
   rem:=(stock->>'remainingQuantity')::numeric-qty;
   d:=jsonb_build_object('listingId',sid,'buyerId',u,'buyerName',(select data->>'name' from public.sisa_records where kind='users' and id=u),
    'sellerId',stock->>'sellerId','sellerName',stock->>'business','unit',stock->>'unit','itemName',stock->>'name','category',stock->>'category',
    'unitPrice',stock->'price','status','confirmed','createdAt',jsonb_build_object('seconds',extract(epoch from now())));
  else
   if old->>'status' is distinct from 'confirmed' or not coalesce(u in(old->>'buyerId',old->>'sellerId'),false) or
    coalesce(p->>'status','confirmed') not in ('confirmed','completed','cancelled') or (p->>'status'='completed' and old->>'sellerId'<>u)
   then raise exception 'Denied';end if;
   d:=old||jsonb_build_object('status',coalesce(p->>'status','confirmed'));
   qty:=case when d->>'status'='confirmed' then coalesce(qty,(old->>'quantity')::numeric) else (old->>'quantity')::numeric end;
   rem:=(stock->>'remainingQuantity')::numeric+(old->>'quantity')::numeric-case when d->>'status'='cancelled' then 0 else qty end;
  end if;
  if qty is null or qty<=0 or qty::text in ('NaN','Infinity') or rem<0 or (rem is null and d->>'status'='confirmed') then raise exception 'Invalid stock';end if;
  update public.sisa_records set data=stock||jsonb_build_object('remainingQuantity',rem,'status',case when rem>0 then 'available' else 'sold' end) where kind='listings' and id=sid;
  d:=d||jsonb_build_object('quantity',qty,'total',qty*(d->>'unitPrice')::numeric);
 elsif k='users' and op in ('set','update') and (i=u or a) then
  if i=u then d:=(d-'role'-'status'-'email')||jsonb_build_object('role',coalesce(old->>'role','user'),'status',coalesce(old->>'status','active'),'email',auth.jwt()->>'email');end if;
 elsif k='listings' and (a or (d->>'sellerId'=u and (old is null or old->>'sellerId'=u))) then
  if op<>'delete' then
   qty:=(d->>'quantity')::numeric;
   rem:=qty-coalesce((old->>'quantity')::numeric-(old->>'remainingQuantity')::numeric,0);
   if qty is null or qty<=0 or rem<0 or jsonb_typeof(d->'quantity') is distinct from 'number' or jsonb_typeof(d->'price') is distinct from 'number' or (d->>'price')::numeric<0 then raise exception 'Invalid listing';end if;
   d:=d||jsonb_build_object('remainingQuantity',rem,'status',case when rem>0 then 'available' else 'sold' end);
  end if;
 elsif k='groupBuys' and op='join' and old->>'status'='open' then
  d:=case when old->'memberIds' ? u then old else jsonb_set(old,'{memberIds}',coalesce(old->'memberIds','[]')||jsonb_build_array(u)) end;
 elsif (k='categories' and a) or (k='groupBuys' and a) or
 (k in ('groupBuys','savedReports','buyerPreferences') and d->>'ownerId'=u and (old is null or old->>'ownerId'=u) and (k<>'buyerPreferences' or i=u))
 or (k='businessLocations' and i=u) or (k='enquiries' and d->>'senderId'=u and (old is null or old->>'senderId'=u)) then null;
 elsif k='enquiries' and old->>'recipientId'=u and op='update' and p-'read'='{}' then null;
 else raise exception 'Denied';end if;
 if op='delete' then delete from public.sisa_records where kind=k and id=i;
 elsif old is null then insert into public.sisa_records values(k,i,d);
 else update public.sisa_records set data=d where kind=k and id=i; end if;
end $$;
revoke all on function public.sisa_write(text,text,text,jsonb) from public,anon;
grant execute on function public.sisa_write(text,text,text,jsonb) to authenticated;
