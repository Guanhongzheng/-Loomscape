-- Message actions:
--   recall: the author clears the text for everyone and marks the row recalled;
--   delete: a per-user hide row, so one participant can remove a message from
--           their own view without deleting it for the other participants.

alter table public.messages
  add column if not exists recalled_at timestamptz;

do $$
declare
  v_constraint text;
begin
  -- Drop the original char_length(text) check regardless of its generated name.
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.messages'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%char_length(text)%'
  loop
    execute format('alter table public.messages drop constraint %I', v_constraint);
  end loop;
end;
$$;

alter table public.messages
  add constraint messages_text_check
  check (recalled_at is not null or char_length(text) between 1 and 2000);

create table if not exists public.message_deletions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists message_deletions_user_idx
  on public.message_deletions (user_id, message_id);

alter table public.message_deletions enable row level security;

drop policy if exists "message_deletions_owner_read" on public.message_deletions;
create policy "message_deletions_owner_read"
  on public.message_deletions for select to authenticated
  using (user_id = auth.uid());

revoke all on table public.message_deletions from anon, authenticated;
grant select on table public.message_deletions to authenticated;
grant all on table public.message_deletions to service_role;

create or replace function public.recall_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_message public.messages%rowtype;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  select * into v_message
  from public.messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'message_not_found';
  end if;
  if v_message.author_id is distinct from v_me then
    raise exception 'not_message_author';
  end if;
  if not public.is_conversation_member(v_message.conversation_id) then
    raise exception 'not_a_member';
  end if;
  if v_message.recalled_at is not null then
    raise exception 'message_already_recalled';
  end if;

  update public.messages
  set text = '',
      recalled_at = now()
  where id = p_message_id;
end;
$$;

create or replace function public.hide_message(p_message_id uuid)
returns void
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

  select m.conversation_id into v_conversation
  from public.messages m
  where m.id = p_message_id;

  if v_conversation is null then
    raise exception 'message_not_found';
  end if;
  if not public.is_conversation_member(v_conversation) then
    raise exception 'not_a_member';
  end if;

  insert into public.message_deletions (message_id, user_id)
  values (p_message_id, v_me)
  on conflict (message_id, user_id) do nothing;
end;
$$;

revoke all on function public.recall_message(uuid) from public;
revoke all on function public.hide_message(uuid) from public;
grant execute on function public.recall_message(uuid) to authenticated, service_role;
grant execute on function public.hide_message(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
