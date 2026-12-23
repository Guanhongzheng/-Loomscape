-- Shared space: creators publish local works to a cloud-readable space.
--
-- The local work payload is copied as JSON so another signed-in creator can
-- add a snapshot to their own local library. Shared rows are readable by any
-- authenticated cloud user; only the owner can publish, update or remove a row.

create table if not exists public.shared_works (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  source_project_id text not null check (
    char_length(source_project_id) between 1 and 160
  ),
  kind text not null check (kind in ('text', 'image', 'video', 'voice', 'story')),
  title text not null check (char_length(title) between 1 and 160),
  summary text check (summary is null or char_length(summary) <= 500),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, source_project_id)
);

create index if not exists shared_works_owner_updated_idx
  on public.shared_works (owner_id, updated_at desc);
create index if not exists shared_works_updated_idx
  on public.shared_works (updated_at desc);

create or replace function public.touch_shared_work()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists shared_works_touch on public.shared_works;
create trigger shared_works_touch
  before update on public.shared_works
  for each row execute function public.touch_shared_work();

alter table public.shared_works enable row level security;

drop policy if exists "shared_works_read_authenticated" on public.shared_works;
create policy "shared_works_read_authenticated"
  on public.shared_works for select to authenticated
  using (true);

drop policy if exists "shared_works_insert_own" on public.shared_works;
create policy "shared_works_insert_own"
  on public.shared_works for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "shared_works_update_own" on public.shared_works;
create policy "shared_works_update_own"
  on public.shared_works for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "shared_works_delete_own" on public.shared_works;
create policy "shared_works_delete_own"
  on public.shared_works for delete to authenticated
  using (owner_id = auth.uid());

revoke all on table public.shared_works from anon, authenticated;
grant select, insert, update, delete on table public.shared_works to authenticated;
grant all on table public.shared_works to service_role;

revoke all on function public.touch_shared_work() from public;
grant execute on function public.touch_shared_work() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shared_works'
    ) then
      alter publication supabase_realtime add table public.shared_works;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
