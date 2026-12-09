-- Phase 3 Step 1 Migration: Studio Projects, Prompt Generations, Private Storage & RLS
-- Apply via Supabase Dashboard -> SQL Editor (after 0001_create_profiles.sql).
-- All records are strictly scoped to the authenticated owner via PostgreSQL RLS
-- using the user's own JWT (never requiring a service-role key).

-- 1. Ensure shared updated_at trigger helper exists
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 2. Projects table (organizes product briefs and optional reference image analysis)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),
  product_name text not null check (char_length(trim(product_name)) between 1 and 160),
  product_category text not null check (char_length(trim(product_category)) between 1 and 80),
  brand_name text not null default '' check (char_length(brand_name) <= 120),
  target_audience text not null default '' check (char_length(target_audience) <= 300),
  preferred_language text not null default 'en' check (char_length(trim(preferred_language)) between 2 and 16),
  reference_image_path text check (
    reference_image_path is null
    or reference_image_path like user_id::text || '/%'
  ),
  reference_analysis jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.projects is
  'User-owned product campaign workspaces for Creator Bloom AI UGC Prompt Studio.';

drop trigger if exists set_projects_updated_at on public.projects;
create trigger set_projects_updated_at
  before update on public.projects
  for each row
  execute function public.handle_updated_at();

create or replace function public.guard_projects_immutable_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_projects_immutable_fields on public.projects;
create trigger protect_projects_immutable_fields
  before update on public.projects
  for each row
  execute function public.guard_projects_immutable_fields();

create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);

create index if not exists projects_user_category_idx
  on public.projects (user_id, product_category);

-- 3. Prompt Generations table (text-only UGC prompts + Caption & Reach Optimizer history)
create table if not exists public.prompt_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  title text not null check (char_length(trim(title)) between 1 and 180),
  product_name text not null check (char_length(trim(product_name)) between 1 and 160),
  product_category text not null check (char_length(trim(product_category)) between 1 and 80),
  output_mode text not null check (
    output_mode in ('video_prompt', 'image_prompt', 'caption_pack', 'full_ugc_bundle')
  ),
  target_tool text not null check (char_length(trim(target_tool)) between 1 and 80),
  language text not null default 'en' check (char_length(trim(language)) between 2 and 16),
  input_brief jsonb not null default '{}'::jsonb,
  generated_output jsonb not null,
  provider_name text not null check (char_length(trim(provider_name)) between 1 and 60),
  model_name text not null check (char_length(trim(model_name)) between 1 and 120),
  token_usage jsonb not null default '{}'::jsonb,
  is_favorite boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

comment on table public.prompt_generations is
  'Saved text-only UGC prompts and Caption & Reach Optimizer outputs, strictly owner-scoped.';

drop trigger if exists set_prompt_generations_updated_at on public.prompt_generations;
create trigger set_prompt_generations_updated_at
  before update on public.prompt_generations
  for each row
  execute function public.handle_updated_at();

create or replace function public.guard_prompt_generations_immutable_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' then
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_prompt_generations_immutable_fields on public.prompt_generations;
create trigger protect_prompt_generations_immutable_fields
  before update on public.prompt_generations
  for each row
  execute function public.guard_prompt_generations_immutable_fields();

-- Enforce at database level that project_id can ONLY reference a project owned by the same user
create or replace function public.validate_prompt_generation_project_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.project_id is not null then
    if not exists (
      select 1
      from public.projects p
      where p.id = new.project_id
        and p.user_id = new.user_id
    ) then
      raise exception 'project_id must reference a project owned by the same user'
        using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_prompt_generation_project_owner on public.prompt_generations;
create trigger enforce_prompt_generation_project_owner
  before insert or update of project_id, user_id on public.prompt_generations
  for each row
  execute function public.validate_prompt_generation_project_owner();

create index if not exists prompt_generations_user_created_idx
  on public.prompt_generations (user_id, created_at desc);

create index if not exists prompt_generations_project_created_idx
  on public.prompt_generations (project_id, created_at desc)
  where project_id is not null;

create index if not exists prompt_generations_user_favorites_idx
  on public.prompt_generations (user_id, created_at desc)
  where is_favorite = true;

-- 4. Enable and force Row Level Security on projects & prompt_generations
alter table public.projects enable row level security;
alter table public.projects force row level security;

revoke all on public.projects from public;
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;
grant all on public.projects to service_role;

drop policy if exists "Users can view own projects" on public.projects;
create policy "Users can view own projects"
  on public.projects
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own projects" on public.projects;
create policy "Users can insert own projects"
  on public.projects
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own projects" on public.projects;
create policy "Users can update own projects"
  on public.projects
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own projects" on public.projects;
create policy "Users can delete own projects"
  on public.projects
  for delete
  to authenticated
  using (auth.uid() = user_id);

alter table public.prompt_generations enable row level security;
alter table public.prompt_generations force row level security;

revoke all on public.prompt_generations from public;
revoke all on public.prompt_generations from anon;
grant select, insert, update, delete on public.prompt_generations to authenticated;
grant all on public.prompt_generations to service_role;

drop policy if exists "Users can view own prompt generations" on public.prompt_generations;
create policy "Users can view own prompt generations"
  on public.prompt_generations
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own prompt generations" on public.prompt_generations;
create policy "Users can insert own prompt generations"
  on public.prompt_generations
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users can update own prompt generations" on public.prompt_generations;
create policy "Users can update own prompt generations"
  on public.prompt_generations
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users can delete own prompt generations" on public.prompt_generations;
create policy "Users can delete own prompt generations"
  on public.prompt_generations
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Private Supabase Storage bucket for reference product images (5 MiB, JPEG/PNG/WebP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reference-images',
  'reference-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- User-folder-scoped Storage RLS policies: paths must begin with {auth.uid()}/
drop policy if exists "Users can view own reference images" on storage.objects;
create policy "Users can view own reference images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own reference images" on storage.objects;
create policy "Users can upload own reference images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own reference images" on storage.objects;
create policy "Users can update own reference images"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own reference images" on storage.objects;
create policy "Users can delete own reference images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'reference-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
