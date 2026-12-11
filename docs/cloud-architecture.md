# PlanBench Cloud Architecture & Database Design

This document details the database schema, security model, and integration strategy for transitioning PlanBench from a purely local-first browser tool to a **hybrid local-first + cloud-synced platform** with a **"Try First, Save Free"** model.

The complete SQL definitions and Row Level Security (RLS) policies are in [`schema.sql`](./schema.sql).

---

## 1. Core Principles

1. **Zero Registration Friction (Try First):**
   - New visitors land directly in the planner (`planner.html`). They can create tasks, dependencies, milestones, and preview Gantt charts in browser storage (`localStorage`) without creating an account or logging in.
2. **Seamless Cloud Onboarding:**
   - When a user clicks **"Save to Cloud / Create Free Account"**, their active local plan is preserved in memory and automatically saved as their first cloud project upon successful sign-up / login.
3. **Multi-Platform Portability:**
   - The cloud database stores the identical JSON format exported by the offline "Save project file" feature (`format: "PlanBench project", version: 1`). Users can export to local disk or sync to the cloud with zero data loss.
4. **Strict Security & Privacy:**
   - PostgreSQL Row Level Security (RLS) ensures that users can only read, edit, and delete their own projects. Student and classroom work remains completely private.

---

## 2. Relational Schema Summary

### `public.profiles`
Extends Supabase/PostgreSQL `auth.users` with account attributes, subscription tiers, and plan allowances.
- `id` (UUID, PK) — References `auth.users.id`.
- `email` (TEXT) — User email.
- `display_name` (TEXT) — Preferred name or handle.
- `subscription_tier` (TEXT) — `'free'`, `'pro'`, or `'educator'` (default `'free'`).
- `max_cloud_projects` (INT) — Default `3` for free accounts; unlimited for paid tiers.
- `last_active_at`, `created_at`, `updated_at` (TIMESTAMPTZ).

### `public.projects`
Stores user project schedules and cached summary metrics.
- `id` (UUID, PK) — Random UUID.
- `user_id` (UUID, FK) — References `profiles.id`.
- `name` (TEXT) — Project title.
- `start_date` (DATE) — Project anchor date.
- `project_data` (JSONB) — Full PlanBench data payload (`tasks`, `dependencies`, `milestones`, `notes`).
- `task_count`, `milestone_count`, `duration_days` (INT) — Cached summary values for fast dashboard lists.
- `is_public` (BOOLEAN) — Toggle for read-only link sharing.
- `share_slug` (TEXT, UNIQUE) — Optional slug for sharing view-only links (`/share/:slug`).
- `is_archived` (BOOLEAN) — Soft delete/archive flag.

### `public.project_members`
Enables read-only or collaborative team access for student groups or instructor reviews.
- `project_id` (UUID, FK) — Target project.
- `user_id` (UUID, FK) — Collaborator profile.
- `role` (TEXT) — `'viewer'`, `'editor'`, or `'owner'`.

### `public.usage_events`
Lightweight event stream tracking product usage and conversion metrics without intrusive third-party trackers.
- `event_name` (TEXT) — E.g., `guest_plan_created`, `export_csv`, `export_pdf`, `cloud_sync_clicked`.
- `metadata` (JSONB) — Device/browser context.

---

## 3. Tier Comparison & Feature Limits

| Feature | Guest Mode (No Account) | Free Cloud Tier | Pro / Educator Tier |
| :--- | :--- | :--- | :--- |
| **Storage Location** | Browser `localStorage` | PostgreSQL Cloud Database | PostgreSQL Cloud Database |
| **Max Projects** | 1 active project in browser | Up to **3 active cloud projects** | **Unlimited projects** |
| **File Backups** | JSON import/export & CSV | JSON import/export & CSV | JSON, CSV, and High-Res PDF |
| **Cross-Device Sync** | Manual file transfer | Automatic on sign-in | Automatic real-time |
| **Sharing** | Share `.json` project files | View-only shareable link | Real-time multi-student editing & comments |
| **Price** | Free forever | **$0 / Free forever** | $5–$9/mo or educational institution license |

---

## 4. Integration Blueprint (Frontend Sync Flow)

```
[ New Visitor ] 
      │
      ▼
[ Builds plan in planner.html (localStorage) ]
      │
      ├──> [ Export CSV / Print PDF / Save .json (No account needed) ]
      │
      ▼ (Clicks "Save to Cloud")
[ Auth Modal: Email Magic Link / Google Sign-in ]
      │
      ▼
[ Auto-Sync Trigger: Saves current plan into public.projects ]
      │
      ▼
[ Dashboard view: list, reopen, or duplicate cloud projects ]
```
