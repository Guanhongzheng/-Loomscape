-- Remove a friend in both directions. The direct conversation history is kept
-- so either member can still return to it if they become friends again.

create or replace function public.remove_friend(p_uid text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_target uuid;
begin
  if v_me is null then
    raise exception 'authentication_required';
  end if;

  select p.id into v_target
  from public.profiles p
  where p.uid = upper(btrim(coalesce(p_uid, '')));

  if v_target is null then
    raise exception 'uid_not_found';
  end if;
  if v_target = v_me then
    raise exception 'cannot_remove_self';
  end if;

  delete from public.contacts
  where (owner_id = v_me and contact_id = v_target)
     or (owner_id = v_target and contact_id = v_me);

  delete from public.friend_requests
  where status = 'pending'
    and (
      (requester_id = v_me and recipient_id = v_target)
      or (requester_id = v_target and recipient_id = v_me)
    );
end;
$$;

revoke all on function public.remove_friend(text) from public;
grant execute on function public.remove_friend(text) to authenticated, service_role;

-- Contact removals/additions should reach the other device without a manual
-- refresh. Realtime still applies the per-owner RLS policy.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'contacts'
    ) then
      alter publication supabase_realtime add table public.contacts;
    end if;
  end if;
end;
$$;

notify pgrst, 'reload schema';
