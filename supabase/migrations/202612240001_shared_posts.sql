-- Shared-space dynamics: short posts that may attach one of the author's
-- published works. Requires 202612230001_shared_space.sql.

create table if not exists public.shared_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  work_id uuid references public.shared_works(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shared_posts_updated_idx
  on public.shared_posts (updated_at desc);
create index if not exists shared_posts_owner_updated_idx
  on public.shared_posts (owner_id, updated_at desc);

create or replace function public.touch_shared_post()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists shared_posts_touch on public.shared_posts;
create trigger shared_posts_touch
  before update on public.shared_posts
  for each row execute function public.touch_shared_post();

alter table public.shared_posts enable row level security;

drop policy if exists "shared_posts_read_authenticated" on public.shared_posts;
create policy "shared_posts_read_authenticated"
  on public.shared_posts for select to authenticated
  using (true);

drop policy if exists "shared_posts_insert_own" on public.shared_posts;
create policy "shared_posts_insert_own"
  on public.shared_posts for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (
      work_id is null
      or exists (
        select 1 from public.shared_works work
        where work.id = shared_posts.work_id and work.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "shared_posts_update_own" on public.shared_posts;
create policy "shared_posts_update_own"
  on public.shared_posts for update to authenticated
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (
      work_id is null
      or exists (
        select 1 from public.shared_works work
        where work.id = shared_posts.work_id and work.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "shared_posts_delete_own" on public.shared_posts;
create policy "shared_posts_delete_own"
  on public.shared_posts for delete to authenticated
  using (owner_id = auth.uid());

revoke all on table public.shared_posts from anon, authenticated;
grant select, insert, update, delete on table public.shared_posts to authenticated;
grant all on table public.shared_posts to service_role;

revoke all on function public.touch_shared_post() from public;
grant execute on function public.touch_shared_post() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'shared_posts'
    ) then
      alter publication supabase_realtime add table public.shared_posts;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
