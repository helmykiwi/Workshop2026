-- Idempotent bucket provisioning. No client write policies are required.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('sisaniaga-photos','sisaniaga-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
