-- Additional dashboard aggregates, with the same access boundary as 0047.
-- Completion follows the existing 成员名单 heuristic for season accounts.
create or replace function public.season_dashboard_extra_stats(p_cohort_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null
     or not (public.is_admin() or public.is_season_volunteer(p_cohort_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'pair_groups', (
      select count(distinct case
        when coalesce(m.mentor_id, ri.claimed_user_id) is not null
          then 'profile:' || coalesce(m.mentor_id, ri.claimed_user_id)::text
        else 'invite:' || m.mentor_invite_id::text
      end)
      from public.matches m
      left join public.roster_invites ri on ri.id = m.mentor_invite_id
      where m.cohort_id = p_cohort_id
    ),
    'completed_mentors', (
      select count(*)
      from public.profiles p
      where p.participant_role = 'mentor'
        and p.cohort_ids @> array[p_cohort_id]
        and exists (
          select 1 from public.sessions_log s
          where s.cohort_id = p_cohort_id and s.mentor_id = p.id
        )
    ),
    'completed_mentees', (
      select count(*)
      from public.profiles p
      where p.participant_role = 'mentee'
        and p.cohort_ids @> array[p_cohort_id]
        and exists (
          select 1 from public.participation_records r
          where r.cohort_id = p_cohort_id and r.mentee_id = p.id
        )
        and exists (
          select 1 from public.sessions_log s
          where s.cohort_id = p_cohort_id and s.mentee_id = p.id
            and s.session_type = 'gratitude'
        )
    )
  ) into result;

  return result;
end;
$$;

revoke all on function public.season_dashboard_extra_stats(uuid) from public, anon;
grant execute on function public.season_dashboard_extra_stats(uuid) to authenticated;
