-- Run against an empty, disposable PostgreSQL database:
-- psql -v ON_ERROR_STOP=1 -f tests/dashboardExtraStats.sql
begin;

create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;
create function public.is_admin() returns boolean language sql stable as $$
  select current_setting('test.admin', true) = 'yes'
$$;
create function public.is_season_volunteer(uuid) returns boolean language sql stable as $$
  select current_setting('test.volunteer', true) = 'yes'
    and $1 = '00000000-0000-0000-0000-000000000001'::uuid
$$;
create table public.profiles (id uuid, participant_role text, cohort_ids uuid[]);
create table public.roster_invites (id uuid, claimed_user_id uuid);
create table public.matches (cohort_id uuid, mentor_id uuid, mentor_invite_id uuid);
create table public.sessions_log (cohort_id uuid, mentor_id uuid, mentee_id uuid, session_type text);
create table public.participation_records (cohort_id uuid, mentee_id uuid);

\ir ../supabase/migrations/0061_dashboard_completion_and_groups.sql

insert into public.profiles values
  ('00000000-0000-0000-0000-000000000011', 'mentor', array['00000000-0000-0000-0000-000000000001'::uuid]),
  ('00000000-0000-0000-0000-000000000012', 'mentor', array['00000000-0000-0000-0000-000000000001'::uuid]),
  ('00000000-0000-0000-0000-000000000021', 'mentee', array['00000000-0000-0000-0000-000000000001'::uuid]),
  ('00000000-0000-0000-0000-000000000022', 'mentee', array['00000000-0000-0000-0000-000000000001'::uuid]);
insert into public.roster_invites values
  ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-000000000032', null);
insert into public.matches values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', null),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', null),
  ('00000000-0000-0000-0000-000000000001', null, '00000000-0000-0000-0000-000000000031'),
  ('00000000-0000-0000-0000-000000000001', null, '00000000-0000-0000-0000-000000000032'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000012', null);
insert into public.sessions_log values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', 'gratitude'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', 'mentorship'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000022', 'gratitude');
insert into public.participation_records values
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000021'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000021'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000022'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000022');

select set_config('test.uid', '00000000-0000-0000-0000-000000000011', true);
select set_config('test.admin', 'no', true);
select set_config('test.volunteer', 'yes', true);

do $$
begin
  if public.season_dashboard_extra_stats('00000000-0000-0000-0000-000000000001') <>
     '{"pair_groups": 2, "completed_mentors": 1, "completed_mentees": 1}'::jsonb then
    raise exception 'incorrect dashboard counts';
  end if;
  begin
    perform public.season_dashboard_extra_stats('00000000-0000-0000-0000-000000000002');
    raise exception 'another season should be forbidden';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.uid', '', true);
  begin
    perform public.season_dashboard_extra_stats('00000000-0000-0000-0000-000000000001');
    raise exception 'anonymous caller should be forbidden';
  exception when insufficient_privilege then null;
  end;
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000011', true);
  perform set_config('test.admin', 'yes', true);
  if public.season_dashboard_extra_stats('00000000-0000-0000-0000-000000000003') <>
     '{"pair_groups": 0, "completed_mentors": 0, "completed_mentees": 0}'::jsonb then
    raise exception 'empty season should return zero counts';
  end if;
end;
$$;
rollback;
