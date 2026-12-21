-- Cloud social schema for Loomscape.
--
-- This migration is intentionally self-contained for a fresh Supabase project:
-- profiles are created by an auth.users trigger, all social writes go through
-- security-definer RPCs, and reads are protected by RLS membership checks.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  uid text not null unique check (uid ~ '^[A-Z0-9]{6,12}$'),
  handle text not null check (char_length(handle) between 1 and 40),
  display_name text check (display_name is null or char_length(display_name) <= 80),
  bio text check (bio is null or char_length(bio) <= 280),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.contacts (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  contact_id uuid not null references public.profiles(id) on delete cascade,
  alias text check (alias is null or char_length(alias) <= 80),
  created_at timestamptz not null default now(),
  primary key (owner_id, contact_id),
  check (owner_id <> contact_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  name text not null default '',
  code text unique check (
    code is null or (code = upper(code) and char_length(code) between 6 and 12)
  ),
  direct_key text unique,
  created_by uuid references public.profiles(id) on delete set null,
  announcement text check (announcement is null or char_length(announcement) <= 400),
  announcement_by uuid references public.profiles(id) on delete set null,
  announcement_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'direct' and name = '' and code is null and direct_key is not null)
    or
    (kind = 'group' and char_length(btrim(name)) between 1 and 80 and code is not null and direct_key is null)
  )
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_uid text not null,
  author_handle text not null check (char_length(author_handle) between 1 and 80),
  text text not null check (char_length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists conversations_created_at_idx
  on public.conversations (created_at desc);
create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id, conversation_id);
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);
create index if not exists contacts_contact_idx
  on public.contacts (contact_id);

-- ---------------------------------------------------------------------------
-- Profile lifecycle
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text;
begin
  loop
    v_uid := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.profiles where uid = v_uid);
  end loop;

  insert into public.profiles (id, uid, handle)
  values (
    new.id,
    v_uid,
    left(
      coalesce(
        nullif(btrim(coalesce(new.raw_user_meta_data ->> 'handle', '')), ''),
        nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
        '织者'
      ),
      40
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
as $$
begin
  new.id := old.id;
  new.uid := old.uid;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_guard_identity on public.profiles;
create trigger profiles_guard_identity
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Backfill auth users that existed before this migration. New users are handled
-- by the trigger above.
do $$
declare
  account record;
  candidate text;
  chosen text;
begin
  for account in
    select u.id, u.email, u.raw_user_meta_data
    from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
  loop
    chosen := null;
    while chosen is null loop
      candidate := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
      if not exists (select 1 from public.profiles where uid = candidate) then
        chosen := candidate;
      end if;
    end loop;

    insert into public.profiles (id, uid, handle)
    values (
      account.id,
      chosen,
      left(
        coalesce(
          nullif(btrim(coalesce(account.raw_user_meta_data ->> 'handle', '')), ''),
          nullif(split_part(coalesce(account.email, ''), '@', 1), ''),
          '织者'
        ),
        40
      )
    )
    on conflict (id) do nothing;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS helper functions. SECURITY DEFINER avoids recursive RLS checks when a
-- conversation_members policy asks whether the caller belongs to the row.
-- ---------------------------------------------------------------------------

create or replace function public.is_conversation_member(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members m
    where m.conversation_id = p_conversation_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_conversation_admin(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members m
    where m.conversation_id = p_conversation_id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  );
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.lookup_profile(p_uid text)
returns table (
  id uuid,
  uid text,
  handle text,
  display_name text,
  bio text,
  avatar_url text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.uid, p.handle, p.display_name, p.bio, p.avatar_url
  from public.profiles p
  where p.uid = upper(btrim(p_uid))
  limit 1;
$$;

create or replace function public.ensure_direct_conversation(p_uid text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_target uuid;
  v_key text;
  v_conversation uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  select p.id into v_target
  from public.profiles p
  where p.uid = upper(btrim(p_uid));

  if v_target is null then
    raise exception 'uid_not_found';
  end if;
  if v_target = v_me then
    raise exception 'cannot_message_self';
  end if;

  v_key := least(v_me::text, v_target::text) || ':' || greatest(v_me::text, v_target::text);

  insert into public.conversations (kind, name, direct_key, created_by)
  values ('direct', '', v_key, v_me)
  on conflict (direct_key) do update set direct_key = excluded.direct_key
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, v_me, 'member'), (v_conversation, v_target, 'member')
  on conflict (conversation_id, user_id) do nothing;

  return v_conversation;
end;
$$;

create or replace function public.create_group_conversation(
  p_name text,
  p_member_uids text[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_member_ids uuid[];
  v_code text;
  v_conversation uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'invalid_group_name';
  end if;

  select coalesce(array_agg(p.id order by p.id), array[]::uuid[])
  into v_member_ids
  from public.profiles p
  where p.id <> v_me
    and p.uid in (
      select distinct upper(btrim(u.uid))
      from unnest(coalesce(p_member_uids, array[]::text[])) as u(uid)
      where btrim(coalesce(u.uid, '')) <> ''
    );

  if coalesce(array_length(v_member_ids, 1), 0) > 49 then
    raise exception 'group_too_large';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.conversations where code = v_code);
  end loop;

  insert into public.conversations (kind, name, code, created_by)
  values ('group', v_name, v_code, v_me)
  returning id into v_conversation;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, v_me, 'owner');

  if coalesce(array_length(v_member_ids, 1), 0) > 0 then
    insert into public.conversation_members (conversation_id, user_id, role)
    select v_conversation, m.member_id, 'member'
    from unnest(v_member_ids) as m(member_id)
    on conflict (conversation_id, user_id) do nothing;
  end if;

  return v_conversation;
end;
$$;

create or replace function public.join_group_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conversation uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  select c.id into v_conversation
  from public.conversations c
  where c.kind = 'group' and c.code = upper(btrim(p_code));

  if v_conversation is null then
    raise exception 'group_not_found';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conversation, v_me, 'member')
  on conflict (conversation_id, user_id) do nothing;

  return v_conversation;
end;
$$;

create or replace function public.send_message(
  p_conversation_id uuid,
  p_text text
)
returns setof public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_text text := btrim(coalesce(p_text, ''));
  v_profile public.profiles%rowtype;
  v_message public.messages%rowtype;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;
  if char_length(v_text) < 1 or char_length(v_text) > 2000 then
    raise exception 'invalid_message';
  end if;
  if not exists (
    select 1
    from public.conversation_members m
    where m.conversation_id = p_conversation_id and m.user_id = v_me
  ) then
    raise exception 'not_a_member';
  end if;

  select * into v_profile from public.profiles where id = v_me;
  if not found then
    raise exception 'profile_not_found';
  end if;

  insert into public.messages (conversation_id, author_id, author_uid, author_handle, text)
  values (
    p_conversation_id,
    v_me,
    v_profile.uid,
    left(coalesce(nullif(v_profile.display_name, ''), v_profile.handle), 80),
    v_text
  )
  returning * into v_message;

  update public.conversations
  set updated_at = now()
  where id = p_conversation_id;

  return next v_message;
  return;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;

  update public.conversation_members
  set last_read_at = now()
  where conversation_id = p_conversation_id and user_id = auth.uid();
end;
$$;

create or replace function public.set_group_announcement(
  p_conversation_id uuid,
  p_text text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;
  if v_text is not null and char_length(v_text) > 400 then
    raise exception 'announcement_too_long';
  end if;
  if not exists (
    select 1
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    where m.conversation_id = p_conversation_id
      and m.user_id = v_me
      and m.role in ('owner', 'admin')
      and c.kind = 'group'
  ) then
    raise exception 'not_allowed';
  end if;

  update public.conversations
  set announcement = v_text,
      announcement_by = case when v_text is null then null else v_me end,
      announcement_at = case when v_text is null then null else now() end,
      updated_at = now()
  where id = p_conversation_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists "profiles_read_authenticated" on public.profiles;
create policy "profiles_read_authenticated"
  on public.profiles for select to authenticated
  using (true);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "contacts_owner_all" on public.contacts;
create policy "contacts_owner_all"
  on public.contacts for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "conversations_read_member" on public.conversations;
create policy "conversations_read_member"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id));

drop policy if exists "conversation_members_read_member" on public.conversation_members;
create policy "conversation_members_read_member"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));

drop policy if exists "messages_read_member" on public.messages;
create policy "messages_read_member"
  on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.contacts from anon, authenticated;
revoke all on table public.conversations from anon, authenticated;
revoke all on table public.conversation_members from anon, authenticated;
revoke all on table public.messages from anon, authenticated;

grant usage on schema public to authenticated, service_role;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.contacts to authenticated;
grant select on table public.conversations to authenticated;
grant select on table public.conversation_members to authenticated;
grant select on table public.messages to authenticated;
grant all on table public.profiles to service_role;
grant all on table public.contacts to service_role;
grant all on table public.conversations to service_role;
grant all on table public.conversation_members to service_role;
grant all on table public.messages to service_role;

revoke all on function public.is_conversation_member(uuid) from public;
revoke all on function public.is_conversation_admin(uuid) from public;
revoke all on function public.lookup_profile(text) from public;
revoke all on function public.ensure_direct_conversation(text) from public;
revoke all on function public.create_group_conversation(text, text[]) from public;
revoke all on function public.join_group_by_code(text) from public;
revoke all on function public.send_message(uuid, text) from public;
revoke all on function public.mark_conversation_read(uuid) from public;
revoke all on function public.set_group_announcement(uuid, text) from public;

grant execute on function public.is_conversation_member(uuid) to authenticated, service_role;
grant execute on function public.is_conversation_admin(uuid) to authenticated, service_role;
grant execute on function public.lookup_profile(text) to authenticated, service_role;
grant execute on function public.ensure_direct_conversation(text) to authenticated, service_role;
grant execute on function public.create_group_conversation(text, text[]) to authenticated, service_role;
grant execute on function public.join_group_by_code(text) to authenticated, service_role;
grant execute on function public.send_message(uuid, text) to authenticated, service_role;
grant execute on function public.mark_conversation_read(uuid) to authenticated, service_role;
grant execute on function public.set_group_announcement(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
    ) then
      alter publication supabase_realtime add table public.conversations;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members'
    ) then
      alter publication supabase_realtime add table public.conversation_members;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
