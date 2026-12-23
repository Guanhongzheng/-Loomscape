-- Friend requests: sending a follow/friend request must be accepted by the
-- recipient before a contact relationship and direct conversation are created.

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  requester_alias text check (requester_alias is null or char_length(requester_alias) <= 80),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (requester_id, recipient_id),
  check (requester_id <> recipient_id)
);

create index if not exists friend_requests_recipient_idx
  on public.friend_requests (recipient_id, status, created_at desc);
create index if not exists friend_requests_requester_idx
  on public.friend_requests (requester_id, status, created_at desc);

alter table public.friend_requests enable row level security;

-- Contacts are now created only by respond_friend_request. Direct writes would
-- let a client bypass the consent step.
drop policy if exists "contacts_owner_all" on public.contacts;
drop policy if exists "contacts_owner_read" on public.contacts;
create policy "contacts_owner_read"
  on public.contacts for select to authenticated
  using (owner_id = auth.uid());
revoke insert, update, delete on table public.contacts from authenticated;

drop policy if exists "friend_requests_read_participant" on public.friend_requests;
create policy "friend_requests_read_participant"
  on public.friend_requests for select to authenticated
  using (requester_id = auth.uid() or recipient_id = auth.uid());

revoke all on table public.friend_requests from anon, authenticated;
grant select on table public.friend_requests to authenticated;
grant all on table public.friend_requests to service_role;

create or replace function public.send_friend_request(
  p_uid text,
  p_alias text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_target uuid;
  v_alias text;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  if char_length(coalesce(p_alias, '')) > 80 then
    raise exception 'alias_too_long';
  end if;

  select p.id into v_target
  from public.profiles p
  where p.uid = upper(btrim(coalesce(p_uid, '')));

  if v_target is null then
    raise exception 'uid_not_found';
  end if;
  if v_target = v_me then
    raise exception 'cannot_add_self';
  end if;

  if exists (
    select 1
    from public.contacts c
    where (c.owner_id = v_me and c.contact_id = v_target)
       or (c.owner_id = v_target and c.contact_id = v_me)
  ) then
    raise exception 'already_friends';
  end if;

  if exists (
    select 1
    from public.friend_requests r
    where r.requester_id = v_target
      and r.recipient_id = v_me
      and r.status = 'pending'
  ) then
    raise exception 'incoming_request_pending';
  end if;

  v_alias := nullif(left(btrim(coalesce(p_alias, '')), 80), '');

  insert into public.friend_requests (
    requester_id,
    recipient_id,
    requester_alias,
    status,
    created_at,
    updated_at,
    responded_at
  )
  values (v_me, v_target, v_alias, 'pending', now(), now(), null)
  on conflict (requester_id, recipient_id) do update
    set status = 'pending',
        requester_alias = coalesce(excluded.requester_alias, public.friend_requests.requester_alias),
        created_at = now(),
        updated_at = now(),
        responded_at = null
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.respond_friend_request(
  p_request_id uuid,
  p_accept boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_request public.friend_requests%rowtype;
  v_requester_uid text;
  v_conversation uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  select * into v_request
  from public.friend_requests
  where id = p_request_id
    and recipient_id = v_me
    and status = 'pending'
  for update;

  if not found then
    raise exception 'request_not_found';
  end if;

  if not p_accept then
    update public.friend_requests
    set status = 'declined',
        responded_at = now(),
        updated_at = now()
    where id = p_request_id;
    return null;
  end if;

  -- The requester's nickname is the alias the requester chose for the target.
  insert into public.contacts (owner_id, contact_id, alias)
  values (v_request.requester_id, v_me, nullif(btrim(v_request.requester_alias), ''))
  on conflict (owner_id, contact_id) do update
    set alias = coalesce(excluded.alias, public.contacts.alias);

  -- Accepting creates the reciprocal contact.
  insert into public.contacts (owner_id, contact_id, alias)
  values (v_me, v_request.requester_id, null)
  on conflict (owner_id, contact_id) do nothing;

  update public.friend_requests
  set status = 'accepted',
      responded_at = now(),
      updated_at = now()
  where status = 'pending'
    and (
      (requester_id = v_request.requester_id and recipient_id = v_me)
      or (requester_id = v_me and recipient_id = v_request.requester_id)
    );

  select p.uid into v_requester_uid
  from public.profiles p
  where p.id = v_request.requester_id;

  if v_requester_uid is not null then
    v_conversation := public.ensure_direct_conversation(v_requester_uid);
  end if;

  return v_conversation;
end;
$$;

revoke all on function public.send_friend_request(text, text) from public;
revoke all on function public.respond_friend_request(uuid, boolean) from public;
grant execute on function public.send_friend_request(text, text) to authenticated, service_role;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friend_requests'
    ) then
      alter publication supabase_realtime add table public.friend_requests;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
