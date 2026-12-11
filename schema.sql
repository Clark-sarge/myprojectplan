-- =============================================================================
-- PlanBench Database Schema & Security Architecture
-- Target: PostgreSQL / Supabase
-- Pattern: Local-First / Try-First with Seamless Cloud Sync
-- =============================================================================

-- Ensure necessary extensions
create extension if not exists "uuid-ossp";

-- -----------------------------------------------------------------------------
-- 1. PROFILES & SUBSCRIPTIONS
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text not null,
  display_name text,
  avatar_url text,
  subscription_tier text not null default 'free' 
    check (subscription_tier in ('free', 'pro', 'educator')),
  max_cloud_projects int not null default 3,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  last_active_at timestamp with time zone default timezone('utc'::text, now()) not null
);

comment on table public.profiles is 'User profile, tier allowances, and account metadata.';

-- -----------------------------------------------------------------------------
-- 2. PROJECTS (Cloud-saved plans)
-- -----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  name text not null check (char_length(trim(name)) > 0),
  description text default '',
  start_date date not null,
  
  -- Full project data snapshot matching PlanBench client model (tasks, deps, wbs, milestones)
  -- Allows 1:1 seamless roundtrip between browser localStorage/JSON backup and cloud
  project_data jsonb not null default '{
    "tasks": [],
    "format": "PlanBench project",
    "version": 1
  }'::jsonb,
  
  -- Cached summary metrics for fast dashboard rendering without loading full task trees
  task_count int not null default 0,
  milestone_count int not null default 0,
  duration_days int not null default 0,
  
  -- Sharing & Access
  is_public boolean not null default false,
  share_slug text unique, -- for read-only view link sharing: /share/:slug
  is_archived boolean not null default false,
  
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

comment on table public.projects is 'Stored project plans with full JSONB payload and summary metrics.';
create index if not exists idx_projects_user_id on public.projects(user_id);
create index if not exists idx_projects_share_slug on public.projects(share_slug) where share_slug is not null;

-- -----------------------------------------------------------------------------
-- 3. PROJECT COLLABORATORS (Future Pro / Team Sharing)
-- -----------------------------------------------------------------------------
create table if not exists public.project_members (
  id uuid default gen_random_uuid() primary key,
  project_id uuid references public.projects(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  role text not null default 'viewer' check (role in ('viewer', 'editor', 'owner')),
  invited_email text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (project_id, user_id)
);

comment on table public.project_members is 'Project access grants for collaboration.';
create index if not exists idx_project_members_user on public.project_members(user_id);

-- -----------------------------------------------------------------------------
-- 4. USAGE EVENTS & CONVERSION TRACKING
-- -----------------------------------------------------------------------------
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  guest_session_id text, -- tracks anonymous conversion funnel from guest -> registered
  event_name text not null, -- 'guest_plan_created', 'export_pdf', 'export_csv', 'cloud_sync_clicked', 'account_created'
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

comment on table public.usage_events is 'Lightweight product analytics and funnel tracking.';
create index if not exists idx_usage_events_event on public.usage_events(event_name);
create index if not exists idx_usage_events_created on public.usage_events(created_at);

-- -----------------------------------------------------------------------------
-- 5. AUTOMATIC TIMESTAMP & PROFILE TRIGGER
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$ language plpgsql security definer;

-- Trigger whenever auth.users signs up
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = timezone('utc'::text, now());
  return new;
end;
$$ language plpgsql;

create trigger set_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.usage_events enable row level security;

-- PROFILES RLS
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- PROJECTS RLS
create policy "Owners can view own projects"
  on public.projects for select
  using (
    auth.uid() = user_id 
    or is_public = true 
    or exists (
      select 1 from public.project_members
      where project_members.project_id = projects.id
      and project_members.user_id = auth.uid()
    )
  );

create policy "Enforce project quota on insert"
  on public.projects for insert
  with check (
    auth.uid() = user_id
    and (
      select count(*) 
      from public.projects 
      where user_id = auth.uid() and not is_archived
    ) < (
      select coalesce(max_cloud_projects, 3) 
      from public.profiles 
      where id = auth.uid()
    )
  );

create policy "Owners and editors can update projects"
  on public.projects for update
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.project_members
      where project_members.project_id = projects.id
      and project_members.user_id = auth.uid()
      and project_members.role in ('editor', 'owner')
    )
  );

create policy "Owners can delete projects"
  on public.projects for delete
  using (auth.uid() = user_id);

-- USAGE EVENTS RLS (Anyone authenticated can insert their telemetry, admins can view)
create policy "Users can insert telemetry events"
  on public.usage_events for insert
  with check (auth.uid() = user_id or user_id is null);
