-- Grant the server-side service role its own privileges. Bypassing RLS is not
-- enough: PostgreSQL still requires table grants, and the public-schema helper
-- functions need EXECUTE for direct server use.

grant usage on schema public to service_role;

grant all on table public.profiles to service_role;
grant all on table public.contacts to service_role;
grant all on table public.conversations to service_role;
grant all on table public.conversation_members to service_role;
grant all on table public.messages to service_role;

grant execute on function public.is_conversation_member(uuid) to service_role;
grant execute on function public.is_conversation_admin(uuid) to service_role;
grant execute on function public.lookup_profile(text) to service_role;
grant execute on function public.ensure_direct_conversation(text) to service_role;
grant execute on function public.create_group_conversation(text, text[]) to service_role;
grant execute on function public.join_group_by_code(text) to service_role;
grant execute on function public.send_message(uuid, text) to service_role;
grant execute on function public.mark_conversation_read(uuid) to service_role;
grant execute on function public.set_group_announcement(uuid, text) to service_role;

notify pgrst, 'reload schema';
