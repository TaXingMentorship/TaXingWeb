-- Review follow-up to 0062 (PR #58). Replaces the two trigger functions only;
-- the triggers themselves and the 0062 backfill stay as they are.
--
-- 1. Only reviewed names reach invites. `protect_profile_privileges` (0021)
--    still lets a member name a profile whose name is blank. Claiming always
--    sets a name, so that should not happen, but if it does the self-chosen
--    name must not be copied onto invites (which only admins may write) by a
--    SECURITY DEFINER trigger. Sync only when an admin made the change
--    (review_name_change, a direct edit) or no user did (SQL editor, server).
--
-- 2. No silent revert. 0062 quietly put the account's name back when someone
--    wrote a different name onto a claimed invite, so the update looked
--    successful but changed nothing. Now such a write raises
--    INVITE_NAME_FOLLOWS_ACCOUNT; change the account's nickname instead. An
--    invite that is inserted already claimed, or becomes claimed, still takes
--    the account's name without complaint: that is the point of 0062.

create or replace function public.sync_claimed_invite_names()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(new.full_name), '') is not null
     and (auth.uid() is null or public.is_admin()) then
    update public.roster_invites
       set full_name = new.full_name
     where claimed_user_id = new.id
       and full_name is distinct from new.full_name;
  end if;
  return new;
end;
$$;

create or replace function public.use_account_name_for_claimed_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.claimed_user_id is null then
    return new;
  end if;

  select nullif(btrim(p.full_name), '') into v_name
    from public.profiles p
   where p.id = new.claimed_user_id;
  if v_name is null or new.full_name is not distinct from v_name then
    return new;
  end if;

  -- An explicit rename of an invite that was already claimed by this account.
  if tg_op = 'UPDATE'
     and old.claimed_user_id is not distinct from new.claimed_user_id
     and new.full_name is distinct from old.full_name then
    raise exception 'INVITE_NAME_FOLLOWS_ACCOUNT'
      using hint = 'This invite is claimed; its name follows the account. Change profiles.full_name instead.';
  end if;

  new.full_name := v_name;
  return new;
end;
$$;

revoke all on function public.sync_claimed_invite_names() from public;
revoke all on function public.use_account_name_for_claimed_invite() from public;
