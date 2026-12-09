# Creator Bloom — AI UGC Prompt Studio

Creator Bloom is an AI-powered web application that generates detailed **text prompts** for external AI video-generation tools, alongside social media captions, hashtags, and reach-optimization suggestions across all product categories.

> **Current Stage — Phase 2 Complete (Auth, Profiles & Supabase Integration):**
> Phase 1 (landing page, pink/beige/white design system, FastAPI health check, proxy) and Phase 2 (Supabase PostgreSQL schema + RLS, email/password signup & login, logout, session persistence, password reset, Google OAuth architecture, protected routes, responsive user dashboard, and profile editing) are implemented and tested.
>
> Live AI prompt generation (Phase 3), image analysis (Phase 4), multilingual dialogue & saved prompt history (Phase 5+) are **not** implemented yet.

---

## Core Product Principles

- **Text Prompts Only:** Creator Bloom strictly outputs structured text prompts and social copy — it never generates images, videos, or audio files.
- **Category-Agnostic:** Built for every product category (skincare, consumer tech, home & kitchen, wellness, food & beverage, SaaS, pet care, fashion, and more).
- **Modular AI Provider Boundary:** AI integrations sit behind an abstract provider interface (`backend/app/providers/ai_base.py`).
- **Strict Supabase Security & RLS:** `SUPABASE_SERVICE_ROLE_KEY` is never exposed in frontend code. All user profile reads and updates pass the user's own Bearer JWT so PostgreSQL Row Level Security (`auth.uid() = id`) enforces ownership.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, React Router 6, `@supabase/supabase-js`
- **Backend:** Python, FastAPI, Pydantic Settings, HTTPX, Uvicorn
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth (with Row Level Security)

---

## Project Structure

```text
CreatorBloom/
├── .gitignore
├── README.md
├── supabase/
│   ├── README.md                           # Supabase migration & Google OAuth setup guide
│   ├── migrations/
│   │   └── 0001_create_profiles.sql        # profiles table, triggers, and owner-only RLS policies
│   └── tests/
│       └── verify_rls.sql                  # SQL RLS verification template
├── backend/
│   ├── .env.example
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                         # FastAPI app factory, CORS, router mounting
│   │   ├── api/
│   │   │   ├── deps.py                     # Bearer JWT verification & protected route dependency
│   │   │   └── v1/
│   │   │       ├── auth.py                 # Signup, login, refresh, logout, reset, OAuth URL, /me
│   │   │       ├── health.py               # GET /api/v1/health
│   │   │       ├── profiles.py             # GET & PATCH /api/v1/profiles/me (RLS enforced)
│   │   │       └── router.py               # v1 route aggregator
│   │   ├── core/
│   │   │   └── config.py                   # Typed environment settings
│   │   ├── db/
│   │   │   └── supabase.py                 # Supabase GoTrue + PostgREST async client
│   │   ├── providers/
│   │   │   └── ai_base.py                  # Abstract modular AI provider interface
│   │   └── schemas/
│   │       ├── auth.py                     # Auth request/response schemas & password rules
│   │       ├── health.py                   # Health response schema
│   │       └── profile.py                  # Profile read/update schemas (excludes immutable role/id)
│   └── tests/
│       ├── test_auth_and_profiles.py       # Auth, protected routes, RLS, & profile tests
│       └── test_health.py                  # Health endpoint tests
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── tsconfig.app.json
    ├── tsconfig.node.json
    ├── vite.config.ts                      # Proxies /api/* to FastAPI backend
    └── src/
        ├── App.tsx                         # React Router + AuthProvider + ProtectedRoute
        ├── main.tsx
        ├── vite-env.d.ts
        ├── lib/
        │   └── supabaseClient.ts           # Public anon-key Supabase client (when configured)
        ├── context/
        │   └── AuthContext.tsx             # Session persistence, token refresh, auth actions
        ├── components/
        │   ├── auth/
        │   │   ├── AuthStatusBanner.tsx    # Clear notice when Supabase env vars are unset
        │   │   └── ProtectedRoute.tsx      # Redirects unauthenticated visitors to /login
        │   ├── brand/
        │   │   ├── CreatorBloomLogo.tsx
        │   │   └── SystemStatusPill.tsx
        │   └── layout/
        │       ├── Footer.tsx
        │       └── Navbar.tsx
        ├── pages/
        │   ├── AuthCallbackPage.tsx        # Handles OAuth & email confirmation redirects
        │   ├── DashboardPage.tsx           # Protected user dashboard & profile editor
        │   ├── ForgotPasswordPage.tsx      # Request password reset email
        │   ├── LandingPage.tsx
        │   ├── LoginPage.tsx               # Email/password login + Google OAuth entry
        │   ├── ResetPasswordPage.tsx       # Complete password recovery
        │   └── SignupPage.tsx              # Email/password signup + validation
        ├── services/
        │   ├── apiClient.ts
        │   ├── authService.ts
        │   ├── healthService.ts
        │   └── profileService.ts
        └── styles/
            ├── global.css
            └── tokens.css                  # Pink, beige & white design system
```

---

## Feature Readiness Status

| Capability | Status | Notes |
| --- | --- | --- |
| Landing Page & Design System | Ready | Pink, beige & white palette, responsive layout |
| Backend Health Endpoint (`/api/v1/health`) | Ready | Reports live API & integration readiness |
| Protected Routes & Session Persistence | Ready | Frontend `<ProtectedRoute>` + FastAPI Bearer JWT check |
| Email Signup, Login, Logout & Password Reset | Awaiting Supabase Credentials | Requires `SUPABASE_URL` & `SUPABASE_ANON_KEY` |
| User Dashboard & Profile Editing (RLS) | Awaiting Supabase Credentials | Requires `0001_create_profiles.sql` applied in Supabase |
| Google OAuth Sign-In | Awaiting OAuth Credentials | Requires Google Cloud OAuth + `SUPABASE_GOOGLE_OAUTH_ENABLED=true` |

---

## Supabase & Google OAuth Setup Instructions

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Run [`supabase/migrations/0001_create_profiles.sql`](supabase/migrations/0001_create_profiles.sql) in **Supabase Dashboard → SQL Editor**.
3. Configure **Authentication → URL Configuration**:
   - Site URL: `http://localhost:5173`
   - Redirect URLs: `http://localhost:5173/auth/callback` and `http://localhost:5173/reset-password`
4. Copy your Project URL and Anon Key into `backend/.env` and `frontend/.env`:
   - `backend/.env`:
     ```env
     SUPABASE_URL="https://<your-project-ref>.supabase.co"
     SUPABASE_ANON_KEY="<your-supabase-anon-key>"
     SUPABASE_SERVICE_ROLE_KEY="<your-supabase-service-role-key>"
     FRONTEND_URL="http://localhost:5173"
     SUPABASE_GOOGLE_OAUTH_ENABLED=false
     ```
   - `frontend/.env`:
     ```env
     VITE_SUPABASE_URL="https://<your-project-ref>.supabase.co"
     VITE_SUPABASE_ANON_KEY="<your-supabase-anon-key>"
     ```
   > **Security Reminder:** Never put `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env` or any `VITE_*` variable.
5. *(Optional) Enable Google OAuth:* Follow [`supabase/README.md`](supabase/README.md) to connect Google Cloud OAuth credentials in Supabase Auth Providers and set `SUPABASE_GOOGLE_OAUTH_ENABLED=true` in `backend/.env`.

---

## Local Setup & Run Commands (Windows PowerShell)

### 1. Backend Setup & Run (Terminal 1)

```powershell
cd d:\CreatorBloom\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Run backend tests:

```powershell
cd d:\CreatorBloom\backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 2. Frontend Setup & Run (Terminal 2)

```powershell
cd d:\CreatorBloom\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Run frontend typecheck and production build:

```powershell
cd d:\CreatorBloom\frontend
npm run typecheck
npm run build
```
