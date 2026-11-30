-- LinkedIn Scheduler: run this once in the Supabase SQL Editor
-- (Dashboard -> SQL Editor -> New query -> paste -> Run).
--
-- It creates the two tables the app needs and a public storage
-- bucket called post-images for post pictures.
--
-- Row level security is turned on for both tables with no public
-- policies. That is on purpose: the app only talks to these tables
-- with the service role key, which bypasses row level security, and
-- only from the server. Nobody can read or write them from a browser.

create table if not exists public.scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  image_url text,
  scheduled_for timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'published', 'failed')),
  linkedin_post_id text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists scheduled_posts_due_idx
  on public.scheduled_posts (status, scheduled_for);

create table if not exists public.linkedin_tokens (
  id uuid primary key default gen_random_uuid(),
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  member_id text not null,
  member_urn text not null,
  member_name text,
  created_at timestamptz not null default now()
);

alter table public.scheduled_posts enable row level security;
alter table public.linkedin_tokens enable row level security;

-- Storage bucket for post pictures. Public, so the app can show the
-- pictures and LinkedIn can be sent them at publish time.
insert into storage.buckets (id, name, public)
values ('post-images', 'post-images', true)
on conflict (id) do nothing;

-- Anyone can view pictures in the bucket. Uploads only happen with
-- the service role key, which bypasses row level security.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read post-images'
  ) then
    create policy "Public read post-images"
      on storage.objects for select
      using (bucket_id = 'post-images');
  end if;
end $$;
