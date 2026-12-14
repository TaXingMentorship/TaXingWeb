-- A claimed invite shows the account's nickname, not the imported one.
--
-- Once an invite is claimed the profile carries the person's identity (0014),
-- but `roster_invites.full_name` kept the name from the import. Pairs, sessions
-- and records made before activation point at the invite id, so 进度跟踪's
-- mentor/mentee pickers, 配对关系, 我的配对小组 and the CSV export (0060) all
-- showed the imported name. An approved nickname change (0021) only updated
-- `profiles.full_name`, so after 丽瑾 → 粒粒 she could not be found as 粒粒.
--
-- Rule: the linked profile wins, one way only (profile → invite), as with
-- volunteers (0012). Re-imports leave claimed invites alone (0014), so nothing
-- writes the old name back. The old name is not lost: name_change_requests
-- keeps it as old_name.
--
-- Preview before running (read-only): the invites this will rename.
--
--   select ri.id, c.name as season, ri.email,
--          ri.full_name as invite_name, p.full_name as account_name
--     from public.roster_invites ri
--     join public.profiles p on p.id = ri.claimed_user_id
--     join public.cohorts c on c.id = ri.cohort_id
--    where nullif(btrim(p.full_name), '') is not null
--      and ri.full_name is distinct from p.full_name
--    order by c.name, p.full_name;

-- ---------------------------------------------------------------------------
-- 1. A nickname change reaches every invite the account has claimed: an
--    approved request (review_name_change) or an admin's direct edit.
-- ---------------------------------------------------------------------------
create or replace function public.sync_claimed_invite_names()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if nullif(btrim(new.full_name), '') is not null then
    update public.roster_invites
       set full_name = new.full_name
     where claimed_user_id = new.id
       and full_name is distinct from new.full_name;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_claimed_invite_names() from public;

drop trigger if exists trg_profiles_sync_invite_names on public.profiles;
create trigger trg_profiles_sync_invite_names
  after update of full_name on public.profiles
  for each row
  when (new.full_name is distinct from old.full_name)
  execute function public.sync_claimed_invite_names();

-- ---------------------------------------------------------------------------
-- 2. An invite that is (or becomes) claimed takes the account's nickname,
--    including a returning member imported into a new season under an old
--    name. Named to sort after trg_roster_invites_backfill_claim (0018), which
--    fills claimed_user_id on insert: BEFORE triggers run in name order.
-- ---------------------------------------------------------------------------
create or replace function public.use_account_name_for_claimed_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.claimed_user_id is not null then
    select nullif(btrim(p.full_name), '') into v_name
      from public.profiles p
     where p.id = new.claimed_user_id;
    if v_name is not null then
      new.full_name := v_name;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.use_account_name_for_claimed_invite() from public;

drop trigger if exists trg_roster_invites_use_account_name on public.roster_invites;
create trigger trg_roster_invites_use_account_name
  before insert or update of claimed_user_id, full_name, email on public.roster_invites
  for each row execute function public.use_account_name_for_claimed_invite();

-- ---------------------------------------------------------------------------
-- 3. Existing rows: claimed invites whose name differs from the account's.
-- ---------------------------------------------------------------------------
update public.roster_invites ri
   set full_name = p.full_name
  from public.profiles p
 where p.id = ri.claimed_user_id
   and nullif(btrim(p.full_name), '') is not null
   and ri.full_name is distinct from p.full_name;
