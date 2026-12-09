-- Verification script for Supabase RLS across Phase 2 & Phase 3 tables.
-- Run inside a rolled-back transaction in Supabase SQL Editor.
-- Replace the placeholder UUIDs below with two real auth.users IDs from your project
-- when testing interactively.

begin;

-- 1. Confirm RLS is enabled and forced on all user-private tables
select relname, relrowsecurity, relforcerowsecurity
from pg_class
where relname in ('profiles', 'projects', 'prompt_generations')
order by relname;

-- 2. Confirm private reference-images bucket settings
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'reference-images';

-- 3. Confirm policies exist for profiles, projects, prompt_generations, and storage.objects
select schemaname, tablename, policyname, cmd
from pg_policies
where tablename in ('profiles', 'projects', 'prompt_generations', 'objects')
order by schemaname, tablename, policyname;

-- 4. Example cross-user isolation & project ownership test (uncomment with real auth.users UUIDs):
-- select set_config('request.jwt.claims', '{"sub":"<USER_A_UUID>","role":"authenticated"}', true);
-- set local role authenticated;
-- insert into public.projects (user_id, title, product_name, product_category)
-- values ('<USER_A_UUID>', 'Test Campaign', 'Hydra Mist', 'Skincare & Beauty');
--
-- Switch to User B:
-- select set_config('request.jwt.claims', '{"sub":"<USER_B_UUID>","role":"authenticated"}', true);
-- select count(*) from public.projects; -- Expect 0
--
-- Attempt cross-user project reference from User B (must fail with RLS / 23503):
-- insert into public.prompt_generations (
--   user_id, project_id, title, product_name, product_category,
--   output_mode, target_tool, generated_output, provider_name, model_name
-- ) values (
--   '<USER_B_UUID>', '<USER_A_PROJECT_UUID>', 'Cross-user test', 'Hydra Mist',
--   'Skincare & Beauty', 'video_prompt', 'Sora', '{}'::jsonb, 'gemini', 'gemini-2.5-flash'
-- );

-- 5. Confirm anon role cannot query private tables
reset role;
set local role anon;
-- select * from public.projects;           -- Expect permission denied
-- select * from public.prompt_generations; -- Expect permission denied

rollback;
