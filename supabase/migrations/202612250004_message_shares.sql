-- Share a saved creation or a conversation excerpt inside a direct/group chat.
-- Attachments live on the message row, so they inherit the existing message
-- RLS policy and are visible only to members of that conversation.

alter table public.messages
  add column if not exists attachment_kind text
  check (attachment_kind is null or attachment_kind in ('project', 'chat'));

alter table public.messages
  add column if not exists attachment jsonb;

alter table public.messages
  drop constraint if exists messages_attachment_pair_check;
alter table public.messages
  add constraint messages_attachment_pair_check
  check ((attachment_kind is null) = (attachment is null));

create or replace function public.send_shared_content(
  p_conversation_id uuid,
  p_kind text,
  p_title text,
  p_summary text,
  p_data jsonb
)
returns setof public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_summary text := btrim(coalesce(p_summary, ''));
  v_text text;
  v_attachment jsonb;
  v_message public.messages%rowtype;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;
  if p_kind not in ('project', 'chat') then
    raise exception 'invalid_attachment_kind';
  end if;
  if char_length(v_title) < 1 or char_length(v_title) > 120 then
    raise exception 'invalid_attachment_title';
  end if;
  if char_length(v_summary) > 500 then
    raise exception 'invalid_attachment_summary';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid_attachment';
  end if;
  if pg_column_size(p_data) > 1500000 then
    raise exception 'attachment_too_large';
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

  v_text := case
    when p_kind = 'project' then '分享了一件作品：'
    else '分享了一段对话：'
  end || v_title;
  v_attachment := jsonb_build_object(
    'kind', p_kind,
    'title', v_title,
    'summary', v_summary,
    'data', p_data
  );

  insert into public.messages (
    conversation_id,
    author_id,
    author_uid,
    author_handle,
    text,
    attachment_kind,
    attachment
  )
  values (
    p_conversation_id,
    v_me,
    v_profile.uid,
    left(coalesce(nullif(v_profile.display_name, ''), v_profile.handle), 80),
    v_text,
    p_kind,
    v_attachment
  )
  returning * into v_message;

  update public.conversations
  set updated_at = now()
  where id = p_conversation_id;

  return next v_message;
  return;
end;
$$;

-- A recalled shared message must not leave its snapshot readable.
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
      recalled_at = now(),
      attachment_kind = null,
      attachment = null
  where id = p_message_id;
end;
$$;

revoke all on function public.send_shared_content(uuid, text, text, text, jsonb) from public;
grant execute on function public.send_shared_content(uuid, text, text, text, jsonb) to authenticated, service_role;
revoke all on function public.recall_message(uuid) from public;
grant execute on function public.recall_message(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
