-- Volunteers read all progress submissions in their staffed seasons.
-- Export is narrower than progress editing: only admins and that season's
-- group leads, not ordinary volunteers or non-lead HR members.
begin;

create function public.can_read_season_progress(p_cohort_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and not exists (select 1 from public.member_blacklist b where b.profile_id = auth.uid())
    and public.is_season_volunteer(p_cohort_id);
$$;

-- Some environments never applied 0048. These additive policies cover that
-- gap while remaining compatible with environments where it is already live.
create policy sessions_select_season_volunteers on public.sessions_log
  for select to authenticated
  using (public.can_read_season_progress(cohort_id));

create policy matches_select_season_volunteers on public.matches
  for select to authenticated
  using (public.can_read_season_progress(cohort_id));

create policy participation_select_season_volunteers on public.participation_records
  for select to authenticated
  using (public.can_read_season_progress(cohort_id));

create function public.can_read_season_participation_object(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.participation_records r
    where r.screenshot_path = p_name
      and public.can_read_season_progress(r.cohort_id)
  );
$$;

create policy participation_select_season_volunteers on storage.objects
  for select to authenticated
  using (
    bucket_id = 'participation'
    and public.can_read_season_participation_object(name)
  );

create function public.can_export_season_progress(p_cohort_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and not exists (select 1 from public.member_blacklist b where b.profile_id = auth.uid())
    and (
      public.is_admin()
      or exists (
        select 1
        from public.volunteers v
        join public.volunteer_seasons vs on vs.volunteer_id = v.id
        where v.profile_id = auth.uid()
          and vs.cohort_id = p_cohort_id
          and vs.is_lead
      )
    );
$$;

-- A scalar JSON snapshot avoids PostgREST's row limit and exports both kinds
-- of records atomically. No contact details, private notes or storage URLs.
create function public.export_season_progress(p_cohort_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  season_name text;
  records jsonb;
begin
  if not public.can_export_season_progress(p_cohort_id) then
    raise exception 'PROGRESS_EXPORT_FORBIDDEN' using errcode = '42501';
  end if;

  select c.name into season_name from public.cohorts c where c.id = p_cohort_id;
  if not found then
    raise exception 'COHORT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.date desc, r.created_at desc, r.id), '[]'::jsonb)
  into records
  from (
    select s.id, s.session_type::text as record_type, s.session_date::text as date,
      coalesce(mentor.full_name, mentor_invite.full_name, s.mentor_id::text, s.mentor_invite_id::text, '') as mentor,
      coalesce(mentee.full_name, mentee_invite.full_name, s.mentee_id::text, s.mentee_invite_id::text, '') as mentee,
      ''::text as event_name, coalesce(s.notes, '') as notes,
      ''::text as screenshot_name,
      coalesce(author.full_name, s.created_by::text, '') as submitted_by,
      s.created_at
    from public.sessions_log s
    left join public.profiles mentor on mentor.id = s.mentor_id
    left join public.profiles mentee on mentee.id = s.mentee_id
    left join public.roster_invites mentor_invite on mentor_invite.id = s.mentor_invite_id
    left join public.roster_invites mentee_invite on mentee_invite.id = s.mentee_invite_id
    left join public.profiles author on author.id = s.created_by
    where s.cohort_id = p_cohort_id
    union all
    select p.id, 'participation'::text,
      (p.created_at at time zone 'UTC')::date::text,
      ''::text, coalesce(mentee.full_name, p.mentee_id::text),
      p.event_name, ''::text, coalesce(p.screenshot_name, ''),
      coalesce(mentee.full_name, p.mentee_id::text), p.created_at
    from public.participation_records p
    left join public.profiles mentee on mentee.id = p.mentee_id
    where p.cohort_id = p_cohort_id
  ) r;

  return jsonb_build_object('cohort_name', season_name, 'records', records);
end;
$$;

revoke all on function public.can_read_season_progress(uuid) from public, anon;
revoke all on function public.can_read_season_participation_object(text) from public, anon;
revoke all on function public.can_export_season_progress(uuid) from public, anon;
revoke all on function public.export_season_progress(uuid) from public, anon;
grant execute on function public.can_read_season_progress(uuid) to authenticated;
grant execute on function public.can_read_season_participation_object(text) to authenticated;
grant execute on function public.can_export_season_progress(uuid) to authenticated;
grant execute on function public.export_season_progress(uuid) to authenticated;

commit;
