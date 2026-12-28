-- Job Search Hub database. Paste all of this into Supabase > SQL Editor > Run.
-- Safe to run more than once.

create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','partner'))
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  role text not null,
  status text not null default 'Saved' check (status in
    ('Saved','Applied','Interviewing','Offer','Rejected','Withdrawn')),
  location text,
  applied_on date,
  url text,
  source text not null default 'Manual',
  needs_details boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Key: company + role. Rows still waiting for their details are exempt.
create unique index if not exists jobs_company_role_key
  on public.jobs (lower(trim(company)), lower(trim(role)))
  where not needs_details;
drop index if exists public.jobs_no_duplicates;

-- Kept apart from jobs so the partner's login can never receive it.
create table if not exists public.job_private (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  salary text, contact_name text, contact_email text, notes text, description text
);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  company text not null, name text not null, role text, email text, phone text,
  linkedin text, notes text, created_at timestamptz not null default now()
);
-- contacts.role is the contact's own job. applying_role is the role you are
-- applying to. company + applying_role matches company + role in jobs.
alter table public.contacts add column if not exists applying_role text;
create index if not exists contacts_company_role_key
  on public.contacts (lower(trim(company)), lower(trim(applying_role)));

create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  name text not null, company text, position text, url text, connected_on text
);

create table if not exists public.finds (
  id uuid primary key default gen_random_uuid(),
  company text not null, role text not null, location text, salary text,
  url text not null unique, source text, score int check (score between 0 and 100),
  reason text, state text not null default 'new' check (state in ('new','added','dismissed')),
  found_on date not null default current_date
);

create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('status','network')),
  job_id uuid references public.jobs(id) on delete cascade,
  new_status text check (new_status in
    ('Saved','Applied','Interviewing','Offer','Rejected','Withdrawn')),
  person text, person_role text, company text, linkedin text,
  reason text, draft text,
  source_ref text unique, -- e.g. a Gmail message id, so nothing is suggested twice
  state text not null default 'new' check (state in ('new','done','dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists public.agent_log (
  id uuid primary key default gen_random_uuid(),
  agent text not null, summary text not null, at timestamptz not null default now()
);

create table if not exists public.preferences (
  id int primary key default 1 check (id = 1),
  roles text, locations text, level text, min_salary text, avoid text, companies text,
  pause_scout boolean not null default false,
  pause_inbox boolean not null default false,
  pause_network boolean not null default false
);
insert into public.preferences (id) values (1) on conflict do nothing;

create or replace function public.touch() returns trigger language plpgsql
set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists jobs_touch on public.jobs;
create trigger jobs_touch before update on public.jobs
  for each row execute function public.touch();

-- When a job's company or role is corrected, its contacts follow it.
create or replace function public.move_contacts() returns trigger language plpgsql
set search_path = '' as $$ begin
  if not exists (select 1 from public.jobs j where j.id <> new.id
      and lower(trim(j.company)) = lower(trim(old.company)) and lower(trim(j.role)) = lower(trim(old.role))) then
    update public.contacts c set company = new.company, applying_role = new.role
      where lower(trim(c.company)) = lower(trim(old.company)) and lower(trim(c.applying_role)) = lower(trim(old.role));
  end if;
  return null; end $$;
drop trigger if exists jobs_move_contacts on public.jobs;
create trigger jobs_move_contacts after update of company, role on public.jobs
  for each row when (old.company is distinct from new.company or old.role is distinct from new.role)
  execute function public.move_contacts();

-- ---------- Who can see what ----------
create or replace function public.my_role() returns text language sql stable
security definer set search_path = '' as
$$ select role from public.members where user_id = auth.uid() $$;
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

do $$ declare t text; begin
  foreach t in array array['members','jobs','job_private','contacts','connections',
                           'finds','suggestions','agent_log','preferences'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    if t <> 'members' then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('create policy owner_all on public.%I for all to authenticated
        using ((select public.my_role()) = ''owner'')
        with check ((select public.my_role()) = ''owner'')', t);
    end if;
  end loop;
end $$;

-- The one thing the partner can do: read the job tracker.
drop policy if exists partner_reads_jobs on public.jobs;
create policy partner_reads_jobs on public.jobs for select to authenticated
  using ((select public.my_role()) = 'partner');

-- ---------- Partner's shareable link ----------
-- Anyone holding the link's secret can read the job list, and nothing else.
create table if not exists public.share (
  id int primary key default 1 check (id = 1),
  token text not null check (length(token) >= 40),
  created_at timestamptz not null default now()
);
alter table public.share enable row level security;
revoke all on public.share from anon, authenticated;
grant select, insert, update, delete on public.share to authenticated;
drop policy if exists owner_all on public.share;
create policy owner_all on public.share for all to authenticated
  using ((select public.my_role()) = 'owner') with check ((select public.my_role()) = 'owner');

create or replace function public.shared_jobs(p_token text) returns json language sql stable
security definer set search_path = '' as $$
  select case when exists (select 1 from public.share where token = p_token) then
    (select coalesce(json_agg(json_build_object('id', id, 'company', company, 'role', role, 'status', status,
      'location', location, 'applied_on', applied_on, 'url', url, 'needs_details', needs_details)), '[]'::json) from public.jobs)
  end $$;
revoke all on function public.shared_jobs(text) from public;
grant execute on function public.shared_jobs(text) to anon, authenticated;
