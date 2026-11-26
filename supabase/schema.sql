-- ==========================================
-- 1. SCHOOLS MASTER LIST (With Acronyms)
-- ==========================================
create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  acronym text,
  aliases text, -- extra search keywords (e.g., old names or abbreviations)
  created_at timestamptz default now()
);

-- ==========================================
-- 2. PARTICIPANTS (Pre-listed Names + Walk-ins + AM/PM Attendance)
-- ==========================================
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  school_name text, -- Nullable! Populated when the participant checks in
  is_prelisted boolean default false,
  am_checked_in_at timestamptz,
  pm_checked_in_at timestamptz,
  created_at timestamptz default now()
);

-- ==========================================
-- 3. MENTIMETER / LIVE INTERACTION (Phase 2 Ready)
-- ==========================================
create table if not exists public.live_prompts (
  id uuid primary key default gen_random_uuid(),
  question_text text not null,
  prompt_type text not null check (prompt_type in ('poll', 'wordcloud', 'qa')),
  options jsonb default '[]'::jsonb,
  is_active boolean default false,
  created_at timestamptz default now()
);

create table if not exists public.live_responses (
  id uuid primary key default gen_random_uuid(),
  prompt_id uuid references public.live_prompts(id) on delete cascade,
  participant_id uuid references public.participants(id) on delete set null,
  response_text text not null,
  created_at timestamptz default now()
);

-- ==========================================
-- 4. ROW LEVEL SECURITY
-- ==========================================
alter table public.schools enable row level security;
alter table public.participants enable row level security;
alter table public.live_prompts enable row level security;
alter table public.live_responses enable row level security;

create policy "Allow public read schools" on public.schools for select using (true);
create policy "Allow public insert schools" on public.schools for insert with check (true);

create policy "Allow public read participants" on public.participants for select using (true);
create policy "Allow public insert participants" on public.participants for insert with check (true);
create policy "Allow public update participants" on public.participants for update using (true);

create policy "Allow public read prompts" on public.live_prompts for select using (true);
create policy "Allow public read responses" on public.live_responses for select using (true);
create policy "Allow public insert responses" on public.live_responses for insert with check (true);

-- ==========================================
-- 5. PLACEHOLDER SEED DATA (Separate Lists!)
-- ==========================================
insert into public.schools (name, acronym, aliases) values
  ('Catanduanes State University', 'CatSU', 'CSU Virac'),
  ('Catanduanes National High School', 'CNHS', 'Catanduanes High'),
  ('Bicol University', 'BU', 'BU Legazpi'),
  ('University of the Philippines Diliman', 'UP', 'UPD UP Diliman'),
  ('Ateneo de Naga University', 'AdNU', 'Ateneo Naga')
on conflict (name) do nothing;

-- Pre-listed names only (no school attached yet!)
insert into public.participants (full_name, is_prelisted) values
  ('Maria Clara Santos', true),
  ('Juan Miguel Dela Cruz', true),
  ('Angelica Mae Reyes', true),
  ('Mark Anthony Villanueva', true),
  ('Sofia Isabel Mendoza', true);