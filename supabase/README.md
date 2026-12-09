# Supabase Database, Storage & Auth Setup for Creator Bloom

## 1. Apply Database Migrations & RLS Policies

Open your Supabase project dashboard and navigate to **SQL Editor**. Run the migrations in order:

### Migration 0001 (Phase 2 — Profiles)
Run [`migrations/0001_create_profiles.sql`](migrations/0001_create_profiles.sql).
- Creates `public.profiles` linked 1:1 to `auth.users(id)` with `ON DELETE CASCADE`.
- Adds `updated_at`, `handle_new_user()`, and `guard_profile_immutable_fields()` triggers.
- Enables and forces owner-only RLS (`auth.uid() = id`).

### Migration 0002 (Phase 3 — Studio Projects, Prompt Generations & Private Storage)
Run [`migrations/0002_create_studio_tables.sql`](migrations/0002_create_studio_tables.sql).
- Creates `public.projects` and `public.prompt_generations` with indexes, check constraints, and `updated_at` triggers.
- Enforces at the database level (via `validate_prompt_generation_project_owner()` trigger + RLS `WITH CHECK` policies) that `prompt_generations.project_id` can only reference a project owned by the same `user_id`.
- Enables and forces strict owner-only RLS (`auth.uid() = user_id`) and revokes all `anon`/`public` access.
- Creates a private `reference-images` Storage bucket (`public = false`, 5 MiB max, `image/jpeg`, `image/png`, `image/webp`) with `storage.objects` policies restricting access to `{auth.uid()}/...`.

### Verify Migration in Supabase SQL Editor
1. Check tables and RLS enabled/forced:
   ```sql
   select relname, relrowsecurity, relforcerowsecurity
   from pg_class
   where relname in ('profiles', 'projects', 'prompt_generations');
   ```
   All three rows should return `relrowsecurity = true` and `relforcerowsecurity = true`.
2. Check active policies on tables and Storage:
   ```sql
   select schemaname, tablename, policyname, cmd
   from pg_policies
   where tablename in ('profiles', 'projects', 'prompt_generations', 'objects')
   order by schemaname, tablename, cmd;
   ```
3. Check private `reference-images` bucket:
   ```sql
   select id, public, file_size_limit, allowed_mime_types
   from storage.buckets
   where id = 'reference-images';
   ```
   Confirm `public = false` and `file_size_limit = 5242880`.
4. (Optional) Use [`tests/verify_rls.sql`](tests/verify_rls.sql) inside a rolled-back transaction to verify cross-user isolation and cross-owner `project_id` rejection.

---

## 2. Configure Auth Redirect URLs

In **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:5173`
- **Additional Redirect URLs**:
  - `http://localhost:5173/auth/callback`
  - `http://localhost:5173/reset-password`

---

## 3. Configure Google OAuth

1. In Google Cloud Console, create an **OAuth 2.0 Client ID** (Web application).
2. Add your Supabase callback URI to **Authorized redirect URIs**:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
3. In Supabase Dashboard → **Authentication → Providers → Google**:
   - Enable Google and paste your Google **Client ID** and **Client Secret**.
4. In `backend/.env`, set:
   - `SUPABASE_GOOGLE_OAUTH_ENABLED=true`
