-- ============================================================================
-- FoodBridge AI (FOOD AI) — Supabase Migration 004: Storage Buckets & Policies
-- Buckets: food-images (5MB limit), organization-logos (5MB limit)
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('food-images', 'food-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('organization-logos', 'organization-logos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read for food images & organization logos
drop policy if exists "Public read food images and logos" on storage.objects;
create policy "Public read food images and logos"
  on storage.objects for select
  using (bucket_id in ('food-images', 'organization-logos'));

-- Authenticated users can ONLY upload inside their own user folder: <auth.uid()>/filename
drop policy if exists "Users upload own food images and logos" on storage.objects;
create policy "Users upload own food images and logos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users update own uploads" on storage.objects;
create policy "Users update own uploads"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users delete own uploads" on storage.objects;
create policy "Users delete own uploads"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('food-images', 'organization-logos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
