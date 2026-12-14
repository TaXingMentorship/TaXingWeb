# Project Structure Guide

How TaXing Web is organised and why. Read this before working on the portal.

**Stack:** Next.js 15 (App Router) · React 19 · TypeScript · MUI v7 · React Query · Supabase (Postgres + Auth + Storage). Path alias `@/*` → `src/*`.

---

## Two apps, one Next project

### 1. Public marketing site

Routes `/`, `/about`, `/past-programs`, `/podcast`, `/join`. Static, no auth, English/bilingual.

- `src/components/sections/` — page-level sections (`HeroSection`, `VolunteersSection`, …)
- `src/components/common/` — shared UI (`AppBar`, `Card`, `SectionContainer`, `PodcastPlayer`, …)
- `src/data/` — all copy and content (`aboutContent.ts`, `pastPrograms.ts`, …)

The one exception to "static content lives in `src/data`" is the volunteer
acknowledgement list on `/about`, which reads Supabase — see **Volunteers** below.

**Convention:** text lives in `src/data`, not in components. For a content or design update, edit the data file first.

### 2. Mentorship portal

Routes `/portal/*`. Auth-gated, all copy in Simplified Chinese (她行 · Mentorship), backed by Supabase.

- `src/app/portal/` — pages
- `src/app/api/` — route handlers (admin operations, auth)
- `src/components/portal/` — portal components, with `board/` for the bulletin board
- `src/lib/portal/` — data access (`store.ts`, `uploads.ts`)
- `src/lib/supabase/` — client factories
- `supabase/migrations/` — schema and RLS policies

`PLAN.md` tracks the feature plan and phase status.

---

## Commands

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # ESLint
npm run build    # prebuild fetches the podcast feed, then next build
npm run start    # serve the production build
```

There is no test framework. `npm run lint` + `npm run build` are the verification gate.

**Stop the dev server before running `npm run build`.** Both write to `.next`; the production build overwrites the dev server's chunks and the running server dies with `Cannot find module './NNNN.js'` while every asset 404s. Recover with `rm -rf .next` and restart `npm run dev`.

`prebuild` (`scripts/fetchPodcast.mjs`) fetches the podcast RSS feed and writes `public/podcast.json`. It retries and keeps the existing file on failure, so a feed outage does not break the build.

---

## Environment

Copy `.env.example` → `.env.local` and fill in from the Supabase dashboard (Project Settings → API). Supabase variables are required for anything under `/portal`; the marketing pages render without them.

`SUPABASE_SERVICE_ROLE_KEY` and `PORTAL_ACTIVATION_CODE` are **server-only** and must never reach a client component.

Migrations in `supabase/migrations/` are applied by hand in the Supabase SQL editor — there is no CLI migration step in the build. Apply them in filename order, and let each one commit before running the next.

For nickname pronunciation, apply `0037_profile_name_pronunciation.sql` in both
production and preview databases **before deploying the frontend**. Confirm that
`public.profiles.name_pronunciation` exists and PostgREST can read it first:
profile saves and directory queries require this column. After deploying, verify
saving and clearing the optional pronunciation on 我的资料 and displaying it in
the directory cards and profile dialogs. The release owner must confirm migration
status; a successful frontend build does not prove that it has been applied.

### Deployment

The site runs on Vercel. **The same variables must also be set in the Vercel project, per environment** — Vercel scopes them to Production / Preview / Development separately, and Preview is the one people forget. A pull-request preview with no variables looks like this:

> Application error: a client-side exception has occurred while loading … (see the browser console for more information)

with `@supabase/ssr: Your project's URL and API key are required to create a Supabase client!` in the console. Every page fails, not just the portal, because the browser Supabase client is constructed in the shared `AppBar`.

`NEXT_PUBLIC_*` values are **inlined at build time**, so adding them to Vercel is not enough — the deployment has to be rebuilt (Redeploy) before they take effect.

`next build` succeeds without them. Only running the built app catches it:

```bash
npm run build && npm run start
```

Make that part of the check for anything deployment-related.

---

## Portal data flow

### Three Supabase clients

Picking the wrong one is the most common mistake in this codebase.

| Factory | Scope | Use for |
|---|---|---|
| `createClient()` in `src/lib/supabase/client.ts` | Browser, RLS enforced | `store.ts`, `uploads.ts` — all client-side reads and user-scoped writes |
| `createClient()` in `src/lib/supabase/server.ts` | Request-scoped, cookie-backed, RLS enforced | Server Components and Route Handlers acting *as the signed-in user* |
| `createPublicClient()` in `src/lib/supabase/server.ts` | Anonymous, no cookie, RLS enforced as `anon` | Public marketing pages (`/about` → `volunteers_public`) |
| `createServiceRoleClient()` in `src/lib/supabase/server.ts` | **Bypasses RLS**, server-only | Admin route handlers only |

### The `store.ts` seam

`src/lib/portal/store.ts` is the single data-access layer for the portal: async, Supabase-shaped CRUD over every table. The UI never calls Supabase directly.

- **Reads and user-scoped writes** go straight to the browser client, constrained by RLS.
- **Privileged writes** (roster/match CSV import, session logging, post and comment moderation) POST to `src/app/api/admin/*`. Those handlers validate with zod, authorize via `requireApiRole()` (`src/app/api/admin/_lib.ts`), then use the service-role client.

Keep this split: no service-role calls outside `src/app/api/**`, and new queries go in `store.ts` rather than in a page.

Errors thrown by `store.ts` are user-facing Chinese strings (`读取项目失败：…`). Admin handlers return `{ error: "…" }` with a 400/401/403 status.

---

## Auth and session

- **`src/middleware.ts`** (matches `/` and `/portal/*`) refreshes the Supabase cookie, sends unauthenticated users to `/portal/login?next=…`, sends users without a `profiles` row to `/portal/onboarding`, and forwards a `?code=` landing on `/` to `/portal/auth/callback`. The exception lists `PUBLIC_PORTAL_PATHS` and `PROFILE_OPTIONAL_PATHS` are at the top of the file.
- **`src/app/portal/layout.tsx`** resolves the user server-side via `getCurrentUser()` and seeds `PortalSessionProvider`. Client code reads `usePortalSession()` for `currentUser`, `role`, `isAdmin`, `isVolunteer`.
- **`src/lib/auth.ts`** — `requireRole()` throws `"UNAUTHENTICATED"` or `"FORBIDDEN"`; callers map that to a redirect (pages) or a status code (route handlers).
- **A `profiles` row exists only after the person signs in.** `claim_roster_invite` runs at onboarding, so between the import and their first login somebody has an invitation and nothing else — and every member-facing page reads `profiles`. `/portal/admin/roster` therefore ends with a 已邀请、待激活 list, across all seasons, or those people would be invisible everywhere.
- **Invite-only.** There is no self-registration. Admins CSV-import into `roster_invites`; a user activates through `/api/auth/first-time` with `PORTAL_ACTIVATION_CODE` (compared with a timing-safe hash) and then completes onboarding.

---

## Identity model

Identity is **composable**, not a single role enum. Migration `0004_composable_roles.sql` replaced the original `role` column (parts of `PLAN.md` still describe the old shape):

- `profiles.participant_role` — `'mentor' | 'mentee' | null`
- `profiles.is_admin`, `profiles.is_volunteer` — independent booleans

So someone can be a mentor *and* an admin, or a volunteer with no participant role. `UserRole` in `src/types/portal.ts` is `'admin' | ParticipantRole`; `requireRole` resolves `'admin'` against the flag and mentor/mentee against `participant_role`.

Users belong to many seasons through `profiles.cohort_ids uuid[]` — filter with `.contains("cohort_ids", [id])`.

Mentor↔mentee `matches` are admin-uploaded. Mentors may log sessions only for matched mentees; admins are unrestricted. This is enforced both in RLS and in the sessions route handler.

### 我的 mentorship 小组 (0040)

成员目录 shows the real account's matches for a selected season: mentors see all
their mentees; mentees see their mentor(s) and other mentees with the same mentor
in that season. This is unrelated to the bulletin board's 答疑组. Reads go through
`listMyMentorshipMatches` in `store.ts`; user/season-keyed queries and a separate
season picker prevent stale groups when switching accounts or seasons.

Apply `0040_mentorship_sibling_reads.sql` manually, in filename order, in production
and preview **before deploying this frontend**. The authenticated-only
`my_mentorship_mentor_ids` helper is SECURITY DEFINER to avoid recursive matches
RLS, has a fixed empty search path, and reads only `auth.uid()`'s mentee matches
in one of their own seasons. The additive SELECT policy grants only same-mentor,
same-season siblings, never all matches in a cohort. Existing involved/admin
reads and write/session policies are unchanged. Profile RLS and `visibleToMember`
still apply: unavailable/hidden profiles are placeholders, not bypassed. The
helper call fails explicitly if the migration is missing.

After manual deployment, verify with separate mentor and mentee accounts (persona
switching is presentation only): a mentor sees every own mentee; a mentee sees
their mentor and siblings, but a direct matches query cannot read unrelated
mentors' matches or siblings in another season. Verify a hidden profile stays
unavailable, switching season refreshes the group/dialog, and an account without
matches sees an explicit empty state. Admin 成员名单 → 配对关系 searches mentors
before paging, ten mentors per page; verify search/cohort reset and page clamping
after results shrink. A build/type check does not validate remote migration/RLS.

### Internal roster notes (0042)

Apply `0042_private_roster_notes.sql` in production and preview **before deploying
the new frontend**. Previously, `profiles.admin_notes` was hidden in the UI but
returned by profile reads: ordinary members could request it directly. The
migration copies every existing non-null value into `roster_notes`, then clears
only the successfully copied profile values within the same transaction. No notes
are discarded. The legacy profile column remains null; a trigger rejects future
non-null writes, including admin writes. The old roster frontend can no longer
save notes after the migration, so deploy the frontend promptly afterwards.

Notes remain **member-level, shared across seasons**, matching the existing model.
Admins can read them all. Volunteers can read/write a member's note only when they
are linked on the volunteer roster of a season that member belongs to
(`is_season_volunteer`, not the global flag alone). Thus someone who is both a
mentor/mentee and an authorized season volunteer has staff access; ordinary
participants cannot read even their own notes. Raw table SELECT uses the same RLS
boundary; direct INSERT/UPDATE/DELETE are not granted to clients. Authenticated-only
RPCs with fixed search paths check the real account, chosen season and target
membership on every read/write. Profile views, auth and public directory reads
never include the private table.

`/portal/admin/roster` has a dedicated volunteer view: their staffed seasons,
member contact/identity fields and notes, with search/paging. Hidden profiles are
available to that season's staff through `list_staff_roster`, not through a widened
public profile policy. Admin-only imports, identity edits, group assignment,
reviews, pending invitations and private activity records remain admin-only.
Notes use separate user/season-keyed React Query caches and `useRosterNotes`; do
not merge them into the shared profile cache. A failed save keeps the text and
shows an error on the cell.

Manual verification with distinct real accounts (not persona previews): preserve
an existing note through migration; admin and a linked season volunteer can read,
edit and clear it; ordinary mentor and mentee profile SELECTs return null notes,
private-table SELECT returns no rows, and notes/roster RPCs refuse access. A
volunteer from another season cannot open the chosen season or write for a member
outside it. Confirm mixed participant/staff behavior, season changes, save errors
and that existing admin actions remain available only to admins.

### Note threads and mentor recommendations (0043)

Notes are now a **thread of authored entries** (`roster_note_entries`), still
member-level and shared across seasons, so staff can tell who wrote what. 0043
copies each non-empty `roster_notes` value into one entry attributed to its last
editor (`updated_by`; null shows as 「早期备注」). `roster_notes` is kept as
history and no longer written by the UI. Apply `0046` right after the note-thread
UI deploys: it copies any `roster_notes` value the old UI saved after 0043 (one
with no matching entry text) and revokes `set_roster_note`. Entries are add/delete only: the author
(while they still staff a season of that member) or an admin can delete one.

`mentor_recommendations` holds one recommendation per recommender, mentor and
season, with an optional reason. `list_mentor_recommendations(cohort)` returns
**every season's** recommendations for the mentors in that season, so next
season's staff see 「往期 N」. Both tables have RLS on and no client grants:
reads and writes go only through the 0043 RPCs, which share the 0042 boundary
(`assert_roster_staff`: admin or `is_season_volunteer`).

The 备注 / 备注人 / 推荐 filters (`matchesNoteFilters` in `rosterEntries.ts`)
appear on both roster views; the volunteer view also gets 身份. Pending
invitations never match these filters. 备注人 is a multi-select built from the
season's actual authors (viewer first, then by entry count); none selected = all.

Hovering (or tapping / focusing) an author or recommender name shows a card:
avatar, identity, email, WeChat and this season's counts. The profiles come from
`list_roster_staff_authors(cohort)` (0044), which returns only people who wrote
a note or recommendation visible in that season, through `RosterAuthorsProvider`.
Without 0044 the names still render, just without the card.

### Nicknames

`profiles.full_name` (shown as 「昵称」) is the imported roster name and is locked for everyone but admins (migration `0021`): the `protect_profile_privileges` trigger raises `PROFILE_NAME_LOCKED`, and `claim_roster_invite` takes the name from the invite rather than the form. A member asks for a change from 我的资料 (`request_name_change`, reason required); an admin approves or rejects it from the card at the top of 成员名单 (`review_name_change`; a rejection needs a note). `name_change_requests` has no write policies — every write is one of those functions, plus `withdraw_name_change` and `mark_name_changes_seen`. The sidebar shows a count on 成员名单 for admins and a dot on 我的资料 for a requester with an unseen decision. `NameChangeField` follows the persona (a display lens), while the lock itself follows the real account.

A claimed invite carries the account's nickname, not the imported one (migration `0062`): `trg_profiles_sync_invite_names` copies every `profiles.full_name` change to the invites that account has claimed, and `trg_roster_invites_use_account_name` sets the name whenever an invite is (or becomes) claimed, including a returning member imported into a new season. Pairs, sessions and records made before activation point at the invite id and show `roster_invites.full_name`, so without this an approved rename did not reach 进度跟踪's pickers, 配对关系, 我的配对小组 or the CSV export. One way only: nothing writes an invite name back to a profile. Migration `0063` narrows both: only a change made by an admin (or with no signed-in user) is copied, so a member naming a blank profile cannot write to invites; and writing a different name onto an already-claimed invite raises `INVITE_NAME_FOLLOWS_ACCOUNT` instead of being silently reverted — change the account's nickname instead. Admins see past decisions under 查看改名记录 on 成员名单, 10 per page.

A mentor's 答疑组 sharing text — `profiles.qa_intro` (答疑组自我介绍, 「我是谁」) and `profiles.qa_topic` (本次分享的主题), migration `0052` — plus `profiles.can_help` (我能帮上什么, migration `0053`) are edited on 我的资料 (mentors only) and shown in `ProfileDialog` and the mentor CSV export. They are on `profiles`, not `mentor_group_members`, on purpose: they follow the person, so a returning mentor sees last season's text and only confirms or edits it. 我的资料 requires them (with 一句话简介, 领域, 可以帮助的 mentee 数量, 对 mentee 的期望, 擅长与不擅长的话题) for mentors — front-end only, no NOT NULL. `scripts/importMentorQa.mjs` seeded qa_topic / qa_intro once from the 答疑组活动汇总 workbook (preview by default, `--apply` writes, fills empty fields only).

A mentor's answer group (`mentor_group_members`, 0028) is shown read-only on 我的资料 by `MentorGroupField`, one line per season that has groups. It is locked by the table's admin-only write policy, not by the UI. The mentor asks for a move with `request_mentor_group_change` (target group and reason required, one open request per season); an admin decides from `MentorGroupChangeReviewCard` under the nickname card on 成员名单 (`review_mentor_group_change`; approval upserts the membership in the same transaction, a rejection needs a note). `mentor_group_change_requests` (0034) has no write policies — every write is one of those functions, plus `withdraw_mentor_group_change` and `mark_mentor_group_changes_seen`. The sidebar counts both kinds of request for admins and shows one shared dot on 我的资料.

### 成员收藏 (0036)

`profile_favorites(user_id, target_id)` is a private bookmark list: select/insert/delete policies all key on `auth.uid()`, so nobody else (admins and the bookmarked person included) can read it, and there is no UPDATE. It is written from the browser client under RLS, no API route. `useFavorites` keys on `realUser`, never the persona. A heart sits on each `DirectoryCard` (a sibling of the action area — a button cannot nest in a button) and in `ProfileDialog`; the directory has a 只看收藏 chip; `FavoritesCard` on the portal home lists them and renders nothing when empty. A bookmark is not tied to a season. Both the directory and the home strip filter with `visibleToMember`, so a person who is hidden or shares no season with the viewer drops out while the row stays.

**Blacklist (migration `0055`):** Apply the migration before deploying the frontend. Admins can add or remove a member in 成员名单; the dedicated 黑名单 filter includes people from other seasons so their history remains visible. Only the admin API can read `member_blacklist`. The route bans/unbans the Supabase Auth account (the ban is 100 years), then calls a service-only RPC to record the status and hide the profile atomically; removing the record restores the profile's previous visibility. If the record update fails the route attempts to restore the previous Auth ban, and reports a rollback failure explicitly for manual intervention. Existing JWTs can remain valid until expiry: the existing middleware/session checks sign banned users out on navigation or tab focus, but this is not immediate database-wide JWT revocation. Blacklisted profiles cannot set themselves visible while a token remains valid. Admins must first remove a target's admin role before banning them; self-bans are rejected. Directory, mentorship cards and favorites exclude the hidden profile, including for admins. This is account/email-based, not a way to identify someone using a different email.

**Lead-only volunteer notes (migration `0056`):** Group leads (`volunteer_seasons.is_lead`) and admins can write notes about a volunteer that the volunteer, mentors, mentees and ordinary volunteers can never read. Notes belong to the person (`volunteer_lead_notes.volunteer_id`), not a season, so they follow a returning volunteer into later seasons, with or without a portal account. Since `0057`, the leads of the **current season** — the newest cohort, in the order every season picker uses (`current_season_id()`: `starts_at desc nulls last, created_at desc`) — and admins may read/write notes about every volunteer of every season (`is_current_season_lead`, `can_lead_note_volunteer`). Someone who led an earlier season but is not a lead in the current one sees nothing; until a newer cohort is created, the newest one's leads keep access. Leads can see notes written about themselves (agreed). The table has RLS on and no client grants; everything goes through `list/add/update/delete_volunteer_lead_note` (author edits own, author or admin deletes). It is intentionally **not** in `volunteers_resolved` / `volunteers_public` — never add it there. Both gates refuse a blacklisted (`0055`) caller, so a token that is still valid cannot read notes. The UI is a 负责人备注 column on `/portal/volunteers` (amber, locked, labelled 仅负责人与管理员可见), gated on `realUser`, not the persona lens; the 已列入黑名单 tag is admin-only because only admins can read the blacklist. Blacklisting a person never deletes their notes. Apply `0056` and `0057` before deploying the frontend.

**Progress managers (migration `0058`):** On 进度跟踪 (`/portal/admin/sessions`), a season's *progress managers* — admins, any group lead (`is_lead`) of **that** season, and 人事组 members of that season (`can_manage_season_progress(cohort_id)`; blacklisted callers refused) — may edit and delete every `sessions_log` row and every mentee `participation_records` row of the season. Unlike `0057` this is per-season, not current-season-only. Session-log writes go through `/api/admin/sessions` (PATCH/DELETE check the function; a mentor who is not a manager still edits only rows where they are the mentor, as themselves). Managers rename/delete activity records through `/api/admin/participation`; they cannot replace a screenshot. `0058` widens only reads: `participation_select` and the `participation` storage select policy (`can_manage_participation_object(name)`). Mentees edit their own activity records (name and screenshot) through the browser client under the existing `participation_modify_own` policy. Ordinary volunteers keep read + add only. Apply `0058` before deploying the frontend.

**Progress reads and CSV export (`0060`):** Apply `0060_progress_reads_and_export.sql`
in production and preview before deploying. Volunteers linked to the selected
season's roster can read all its session logs and pairings (`0048`); `0060`
adds these reads again under separate policy names to cover environments where
`0048` was skipped. It also allows reading all mentee activity submissions and referenced
participation screenshots. Ordinary volunteers get no new edit/delete rights.
Participant personas retain their own-record views.

The CSV button exports **all** session logs (mentorship and gratitude) and
activity submissions for the selected season, regardless of UI filters or
pagination. Export is restricted to admins and `is_lead` volunteers **of that
season**; non-lead HR members may edit progress but cannot export. The
authenticated-only `can_export_season_progress` and `export_season_progress`
RPCs check the real account and reject blacklisted callers. The latter returns
one scalar JSON snapshot, avoiding PostgREST row caps; `/api/admin/sessions/export`
uses the request-scoped client, never a service-role bypass. CSV includes
participant/invite names, record IDs, type, date, activity/notes, screenshot
filename, submitter and UTC submission time, but no contacts, internal roster
notes, storage paths or signed URLs. Chinese CSV uses UTF-8 BOM, CRLF and the
existing formula-safe cell escaping.

Verify with distinct real accounts: ordinary season volunteers see submissions
but no editing/export controls; mentors/mentees retain their existing views;
season leads and admins export both record kinds, including unactivated invite
pairings and more than 1,000 records; another season's lead and non-lead HR
members receive 403 from the export endpoint and cannot call the export RPC.
Check filters/paging do not reduce the CSV, season changes recheck permissions,
and existing progress-manager and participant edit/delete behavior is unchanged.

**Screenshot paths (migration `0059`):** a `participation_records.screenshot_path` must be null or sit in the mentee's own folder (`<mentee_id>/…`, which is what `uploadParticipationScreenshot` writes) — enforced in `participation_insert_self` / `participation_modify_own`, and `can_manage_participation_object` only honours such paths, so a mentee cannot point a record at someone else's object. `0059` also restores the `is_mentee()` gate on reading your own folder. The manager DELETE in `/api/admin/participation` deletes the row first and then removes the screenshot (best-effort, own-folder paths only); a missing record and a forbidden one both return 403. Run the check query in the header of `0059` first, then apply `0059` before deploying the frontend.

`src/types/portal.ts` mirrors the database row shapes and is the contract between migrations, `store.ts` and the UI — change it in step with the migration.

---

## Seasons (cohorts)

`cohorts` is the organising axis of the whole portal: boards, roster imports, matches, session logs and participation records all carry a `cohort_id`.

Admins manage seasons at `/portal/admin/cohorts` — name, start/end dates, and the `bulletin_open` archive switch.

**There is deliberately no delete.** Eight tables cascade from `cohorts`, so removing one would wipe that season's entire history, and `profiles.cohort_ids` is a plain array that would be left holding dangling ids. Mistakes are fixed in SQL, where the destructive warning is explicit.

`listCohorts` returns newest season first (`starts_at` descending, nulls last). A season with no `starts_at` sorts to the bottom — always set the dates.

---

## Bulletin board

The season row lists **only seasons that already have a board**. The volunteer
backfill turned `cohorts` into eleven entries of which three have ever had one,
and the rest were tabs leading to the same empty state. Creating the *first*
board of a season still works: `BoardDialog` carries its own season
picker over the full list, because "which season am I reading" and "which season
is this new board for" are different questions.

`/portal/board` is a single tabbed page: a season row above a board row, addressed as `?cohort=<id>&board=<id>`. The old `/portal/board/[boardId]` route only redirects into it so existing links keep working. Components live in `src/components/portal/board/`.

The wall is CSS multi-column masonry and the emoji picker is hand-rolled — no `@mui/lab`, no picker library, matching the MUI-only stack.

**Boards are configured, not hardcoded.** Each row carries `allowed_categories`, `allow_anonymous`, `allow_comments`, `prompt` and `sort_order`, so a new kind of board (feedback wall, mentor Q&A, graduation wall) is a row an admin creates, not a code change. Admins can pin multiple boards in the edit dialog: the UI stores pinned boards at `sort_order = -1`, normal boards at `0`, and the existing list order puts every pinned board first.

Admins edit or delete a board from the page itself: the selected tab carries a pencil that opens `BoardDialog` in edit mode, and its 「删除留言板」 button leads to a confirmation. Both go through the browser client (`updateBoard` / `deleteBoard` in `store.ts`) — RLS `boards_admin_all` already grants admins UPDATE and DELETE on `bulletin_boards`, so unlike posts and comments no API route is involved. Deleting a board cascades to every post, comment and reaction on it, which the confirmation spells out. A board's season cannot be changed once it exists, because posts carry their own `cohort_id`.

### Mentor Q&A groups

A board with `use_groups` is a Q&A board (migration `0028`): its posts carry a `group_id`, and the page shows a group list beside the wall instead of one flat wall. Groups are per season (`mentor_groups`, with a 方向 label); each mentor sits in exactly one group per season (`mentor_group_members`, `unique (cohort_id, profile_id)`) but may answer in any of them. Admins seat mentors from 成员名单 (a 答疑组 column, bulk assign, and 管理答疑组) — both tables are written from the browser client under `*_admin_all` policies, like boards, so there is no API route.

- The open group lives in the URL as `?group=<id>` (or `__mine` for 「我的提问」, `__ungrouped` for 「未分组」). The default is the viewer's own group, else the first; a `?post=` link with no group opens that post's group. 「未分组」 lists posts with a null `group_id` — asked before the board had groups, or left when their group was deleted — and appears only when there are some, so no post becomes unreachable.
- Migration `0031` enforces in the database what the UI asks for: a post on a Q&A board must name a group of the board's season and a post elsewhere must not (insert trigger); a seat's group belongs to the same season (composite FK) and only mentors sit (trigger).
- Search is board-wide and client-side over the already-loaded posts and comments; group chips on the results are facets, not a scope switch. Inside a group there is no separate search box.
- Mentors may not comment anonymously on a grouped board — a trigger enforces it, and the UI hides the checkbox. That is what makes the `Mentor` badge on comments trustworthy; it only appears on non-anonymous comments by a profile whose `participant_role` is `mentor`.
- `board_notices` holds the board's single 留言须知 (`kind = 'guide'`, `group_id` null — it applies to every group) and 志愿者提醒 (`kind = 'reminder'`, also `group_id` null). `group_id` is unused by the UI. Admins, and the volunteers on the board's season's volunteer roster (`0032`, `is_season_volunteer()` — a `volunteer_seasons` row for that season linked to the account; `profiles.is_volunteer` has no season and does not count), write them; everyone reads. Expired reminders stay visible to those who can edit them. Dismissing a reminder is stored in `localStorage` only.
- **「你的提问有新评论」** (migration `0029`): `bulletin_post_reads` stores when the author last opened a post's comments, and `my_unread_comment_summary()` (SECURITY DEFINER, keyed on `auth.uid()`) returns the posts the viewer wrote **or commented on** that have comments by others newer than their baseline (migration `0030`: the later of their last open and their own latest comment; for a post they only commented on, never before their first comment). It returns no commenter identity, so it cannot unmask an anonymous comment; a user's own comments and hidden rows never count. Marking a post seen first refetches its comments and then sets `seen_at` to the newest comment actually loaded — a server timestamp — and `0031` clamps `seen_at` to `now()` and never moves it backwards, so neither a stale list nor a wrong device clock can swallow a reply. While a card's comments are open, any unread count it receives is marked seen this way, which also loads the new replies into the open thread. `useUnreadComments` feeds three places — the 留言板 badge in `PortalShell`, `BoardReplyCard` on the portal home, and the board itself (a red chip on the card, a count on 「我的提问」 and on the group). It polls every 10 s while the tab is visible (Realtime cannot push these rows: clients have no SELECT on the comment tables). It works on every board, not only Q&A ones, and keys on the **real** account, so persona switching cannot test it — use a second account.

### Who can do what

| | Read | Post / comment / react |
|---|---|---|
| Own season | yes | yes, if the board and season are open |
| Other seasons | yes | **no** |

Reading is open across all seasons (migration `0008`); the insert policies still require `cohort_id = any(current_cohort_ids())`, so a non-member browses a past season read-only. Writing is open to admins, participants **and volunteers** (migration `0015` added `is_volunteer()` to the three insert policies) — a volunteer-only account is a full member of the seasons in its `cohort_ids`. The UI mirrors this with `canParticipate = canPost && isMember` — admins are bound by it too. A board accepts posts, comments and reactions only when `board.is_open && cohort.bulletin_open`, and since migration `0020` the database enforces that (`bulletin_board_is_writable` / `bulletin_post_is_writable`) instead of leaving it to the UI — the season flag archives a whole season at once, for admins as well.

Post and comment text, and a board's description and prompt, render through `LinkifiedText`: bare `http(s)://` and `www.` URLs become links, nothing else does, and it never uses `innerHTML`.

Since migration `0007`, RLS allows **no** client-side UPDATE on `bulletin_posts` or `bulletin_comments`. Every flag change goes through `/api/admin/moderation`, which authorizes in code: `resolved` for the post's author or an admin; `pinned`, `hidden` and all comment changes for admins only. DELETE is unchanged — authors may still delete their own posts and comments. Do not add a client-side update path for these tables; extend the route instead.

**Authors can edit their own posts and comments** (migration `0023`, `edited_at` on both tables and both readable views). It is a `PATCH` to the same route with `action: "edit"` (`editPost` / `editComment` in `store.ts`). The route checks in code that the caller is the author — **admins get no exception**, they moderate but never reword — that they are still a member of the post's season in a writing role (`cohort_ids` plus admin / participant / volunteer, the rule 0015 puts on inserts), and that the board and season are still open (`is_open && bulletin_open`, the rule 0020 enforces for inserts). The service-role client skips RLS, so all of these are re-checked in the route. Editable: post title, text, category and colour; comment text. Anonymity and images are fixed at posting time, and content a moderator has hidden cannot be edited. A save that changes nothing does not set `edited_at`, so 「已编辑」 only appears after a real change. An anonymous author can edit because the readable views already return their own `author_id` to them.

### Anonymity

Anonymity is enforced in the database, not just in the UI (migration `0009`). Clients hold no SELECT on `bulletin_posts` or `bulletin_comments`; they read `bulletin_posts_readable` / `bulletin_comments_readable`, which null out `author_id` for anonymous rows unless you are the author or an admin.

| Viewer | `author_id` on an anonymous row |
|---|---|
| Admin | real value — moderation has to stay possible |
| The author | real value |
| Anyone else | `null` |

Consequences for anyone touching this code:

- `BulletinPost.author_id` and `BulletinComment.author_id` are `string | null`. Guard before looking a profile up.
- Inserts cannot use `.select()` to read the row back — there is no SELECT privilege. Refetch through the view.
- UPDATE and DELETE go through `/api/admin/moderation`, which uses the service-role client and authorizes in code (author or admin). A client-side filtered delete is no longer possible.
- The views are SECURITY DEFINER, so they bypass RLS and **their `WHERE` clause is the entire row boundary**. If you change who may read posts, change the view, not just the policies.

`profiles` remains cohort-scoped, so an author from another season cannot be resolved even when `author_id` is present. Render that case as `pastMemberName` (「往期成员」), never as `anonymousName` — conflating them would report a named post as anonymous.

`reactionEmojis` in `portalCopy.ts` must stay in sync with the check constraint on `bulletin_reactions.emoji`.

---

## Volunteers

`volunteers` is a **separate table from `profiles`**, and conflating the two is
the easy mistake here. A profile is a portal account; a volunteer is someone who
helped run a season, and almost none of them have an account — the 94 rows
backfilled from the retired `src/data/volunteers.ts` have no email at all.
`volunteers.profile_id` is the optional link for the ones who do.

The `/portal/directory` "志愿者" tab reads the roster, not the flag: it lists
the profiles whose linked volunteer record has a `volunteer_seasons` row for the
season shown. `profiles.is_volunteer` has no season, so a past volunteer who is
a mentor or mentee this season is not listed there.

### Shape

| Table | Holds |
|---|---|
| `volunteer_groups` | 运营组 / 项目组 / 人事组 / 战略组, plus any group an admin adds. Ordered by `sort_order` |
| `volunteers` | The person: name, optional email/WeChat/notes, `is_public`, optional `profile_id` |
| `volunteer_seasons` | `(volunteer_id, cohort_id, group_id)` — participation *and* group membership |

**Group membership hangs off the season, not the volunteer.** Someone in 运营组
for one season and 项目组 for the next has two rows, and both are kept. Any code
asking "which group is this person in" has to say *when*.

### Leads, and 战略组

One group per season — but 战略组 overlaps the others, because it is the group
leads plus whoever belongs to it directly. Rather than relax
`unique (volunteer_id, cohort_id)` and make every list answer "which group, of
possibly several", the overlap is modelled as what it is: a role.

- `volunteer_seasons.is_lead` — led their group that season
- `volunteer_groups.includes_leads` — this group also contains every lead

So a lead of 运营组 in 2026春季 appears under both 运营组 and 战略组 from a single
row. `includes_leads` is a **column, not a hardcoded name**: 战略组 has no special
status in the code, and a differently-named leadership group later is a row
edit. A lead must have a group — leading nothing is meaningless, and the import
rejects it (`LEAD_WITHOUT_GROUP`).

In the spreadsheet the marker lives inside the season cell —
`2026春季:运营组(负责人)` — because leadership is per season exactly like the
group. A separate column could only say "is a lead", never "led 运营组 in
2026春季".

Seasons reuse `cohorts`, the portal's organising axis, so the eight historical
volunteer seasons (2020冬季 … 2025夏季) are cohort rows. They carry `starts_at`
so they sort below the live seasons, and `bulletin_open = false`. They do show
up in admin cohort pickers.

### Deduplication

`name_key` and `email_key` are generated columns, each with a unique index.
Email is the primary dedup key and the name is the fallback, because email is
optional. The name index is what makes "no duplicate records" enforceable —
two genuinely different people with the same name need a distinguishing suffix,
which is already the convention in the legacy data (`Julie Spring` vs `julie`).

### Season names

`cohorts` holds two spellings: the portal's own seasons are `2025 春季` and
`2026 秋季` (with a space), the ones backfilled in `0011` are `2025夏季` and
`2024冬季` (without). Rather than renaming anyone's season, matching ignores
internal whitespace — `public.season_key()` (migration `0012`) is what the
import compares on, so either spelling finds the right season.

### Import

Members arrive through **one form**, `/portal/admin/import`, whichever kind they
are. The 身份 column routes each row:

| 身份 | Needs email | Result |
|---|---|---|
| 导师 / 学员 / 管理员 | yes | a `roster_invites` row — a portal account |
| 志愿者 | no | a `volunteers` row |
| both, or 志愿者 + 开通门户=是 | yes | both, from the one row |

The tables could not merge even if we wanted them to: `claim_roster_invite`
matches the signed-in user's email against `roster_invites.email`, so the
address *is* the activation mechanism — an invitation without one can never be
claimed. Most volunteers have no email, and neither `roster_invites` nor
`profiles` has anywhere to put a group.

**Granting access stays explicit.** A volunteer-only row creates an invitation
only when `开通门户` says so, so recording someone's email as a contact detail
never quietly hands them an account. Portal-only identities do imply one — a
导师 row with no invitation would be inert. The preview names, per row, exactly
what will happen, and counts the accounts about to be opened; that preview is a
safety control, not decoration.

The older `admin_import_volunteers` RPC (`0013`) is left in place — nothing
calls it now, but it is the fallback if the merged import ever has to be rolled
back.

`src/lib/portal/memberImport.ts` parses `.xlsx` (ExcelJS, **dynamically imported** so its ~1 MB stays
out of the bundle) and `.csv` (papaparse), then posts normalised rows to
`/api/admin/members/import` → `admin_import_members` (migration `0014`).

The RPC validates the entire file before writing anything and **returns every
failing row at once** — unlike `admin_import_roster`, which raises on the first
problem. A single conflict rejects the whole file, so a partial import is not a
reachable state. `p_dry_run` runs validation only; the UI always dry-runs first
and shows the preview before the admin confirms.

Blank cells never erase stored values on an update — clearing a field is done in
the dialog, where it is unambiguous.

### Linking to portal accounts

`volunteers.profile_id` ties a volunteer to their account. It is set
**automatically by email** — triggers on both tables (migration `0012`) keep it
current when either side's email changes, so a link cannot silently rot.

**A shared name is never enough.** Same name is a lead, not proof of same
person; that is the principle the import's `NAME_MISMATCH` check enforces, and
linking holds the same line. Name matches surface in
`/portal/admin/volunteers` for an admin to confirm one by one.

Reads go through `volunteers_resolved`, which coalesces the profile's
`full_name` / `email` / `wechat_number` / `avatar_url` over the volunteer row's
own. **The profile wins.** There is no two-way sync — nothing to conflict,
nothing to overwrite — and because resolution happens at read time the answer
cannot be stale. The volunteer row's own values remain as `own_*` columns, which
is what the edit dialog shows as the fallback while the linked fields are
read-only.

### Seasons reach the account

`volunteer_seasons` is the roster's record of participation, but 成员名单 and the
directory read `profiles.cohort_ids`. `claim_roster_invite` writes it at first
login, from the invites that exist then; after that two things keep it current.
Migration `0035` extends the `0018` trigger (`backfill_roster_invite_claim`): when
a new invite is claimed by an account that already exists — a returning mentor
or mentee re-imported into a new season — the invite's season is added to that
account, so an import now reaches the account for everyone, not only volunteers.
It adds the season only: the account keeps its single `participant_role`, so a
volunteer imported as a mentee gets the season but not the mentee identity —
an admin changes that on the web (see below). Migration `0025`
(`sync_volunteer_access`) does the same for volunteers: every `volunteer_seasons` row
guarantees a `roster_invites` row for that season and — if the volunteer has an
account — a `cohort_ids` entry. It also fires when a volunteer gains an email or
an account link, carrying over seasons recorded earlier. **Additive only:**
removing a season from the roster never removes it from the account, because
membership grants bulletin access. A volunteer with no email and no account has
nowhere to carry a season and is skipped. Both skip the write when a non-admin is
acting, because `protect_profile_privileges` forbids a non-admin changing
`cohort_ids`; imports run server-side or as an admin.

成员名单 and 已邀请、待激活 classify an invite against the accounts that exist with
one function, `classifyInvites` (`lib/portal/rosterEntries.ts`), so they cannot
disagree about a person: 待激活 (no account), 已激活 · 待填资料 (claimed, no profile
yet), 已有账号 · 不在本季名单 (account does not list the season — what an import
produced before `0035`), 不参与本次项目 (admin flag,
`roster_invites.not_participating`, `0033`). **Once an invite maps to an account**
(claimed, or unclaimed but matching by email), **the account decides who the
person is**: only its `cohort_ids` are checked, never the invite's identity, so
an identity changed on the web is never second-guessed by an old invite. The
roster table lists every account of the season with any identity — mentor,
mentee, admin or volunteer — so each one stays editable; completion (完成情况)
does not apply to rows without a mentor / mentee role.

Unlinking an email-matched volunteer is a no-op: the trigger relinks them
immediately, and correctly — the emails match. Unlink is only meaningful for a
link an admin confirmed by name.

`volunteers_resolved` is `security_invoker = true`, unlike the 0009 bulletin
views: it must run as the caller so the existing RLS on `volunteers` and
`profiles` still applies. It widens no access, it only joins what the caller can
already read.

### Self-service

A volunteer with a linked account sees a 志愿者信息 block on `/portal/me`
listing her seasons, and can change the **group** on each one. That is the
whole surface: adding or removing a season and the `is_lead` mark stay with
admins. The write goes through `set_my_volunteer_group()` (migration `0016`)
rather than an UPDATE policy — RLS cannot say "this column but not those" —
and every change lands in `volunteer_season_changes`, which admins see at the
bottom of the edit dialog. The block is keyed on `realUser`, not the persona.

### Public list

`/about` reads `volunteers_public`, a SECURITY DEFINER view with exactly two
meaningful columns (`full_name`, `seasons`) over rows where `is_public`. Since
0012 the name resolves through the linked profile, so renaming yourself in
我的资料 updates the public credit. The column list did not change and must not:
joining `profiles` must never become the route by which an email reaches a page
anonymous visitors can read. Contact
details cannot leak there because they are not columns of the view. The page
uses `createPublicClient()` — cookie-free, so the page stays statically rendered
with `revalidate = 3600` — and degrades to an empty state rather than throwing
if the read fails.

---

## Activity sub-items (子活动)

The 主线 / 支线 timeline on `/portal/activities` is still hardcoded — `src/data/activityTimeline.ts`, one row per entry with default `from` / `to` dates that admins can override (below) — but each row can carry 子活动 (migration `0038`, `activity_items`), shown nested inside the row. Every timeline row has a `key` (`qa_group`, `roundtable_w4`, …); a sub-item hangs under the row whose key equals its `parent_key`. There is no foreign key — the timeline lives in code — so **renaming a row's key orphans its sub-items**, and when the timeline is rewritten for a new season, new keys simply start empty. The timeline is pinned to one season (`TIMELINE_COHORT_ID`, 2026秋季), and its sub-items are read and written for that cohort only — not the newest cohort, which would change under the timeline as soon as the next season is created. Rewrite the rows and the id together.

A sub-item is one of two `kind`s:

- **`link`**: title, `url`, optional one-line summary — e.g. the 答疑组 Tencent sheet.
- **`session`**: `starts_at`, title (主题), optional summary, `meeting_url`, `recording_url`. The recording is usually added afterwards by editing.

**Sessions are placed by date, links by click.** A link stays under the row whose ＋ was clicked. A session goes to the row of the same series that covers its date (`placeSession`): rows of one recurring activity share a `series` (the two 圆桌分享会 rows are `roundtable`), so an 11/24 圆桌 added from the Week 4 row lands under Week 5–7, and the dialog says so before saving. A date no row of the series covers is refused. Row dates are program dates in `PROGRAM_TIME_ZONE` (Asia/Shanghai), and a session is placed by its date there (`programDay`), not in the editor's own zone — so re-saving a session from another time zone never moves it. A viewer abroad may therefore see a session near a row boundary dated one day outside the row's label; the time itself is always shown in their zone. Editing a session's date can move it.

A check constraint enforces the shape (a link has a `url`, a session a `starts_at`) and every link column must be `http(s)` with a host (`0039`; the dialog's `HTTP_URL` is the same rule). The dialog saves only the chosen kind's fields, and each row picks which kind the dialog opens on (`defaultKind`).

Everyone signed in reads. Admins and the season's volunteers (`is_season_volunteer`, the board-notice rule from `0032`) write, from the browser client — no API route. The UI shows a ＋ on every row and a pencil on every sub-item under the same rule as board notices, through the shared `useIsSeasonStaff` hook: `is_admin`, or the volunteer persona plus `isSeasonVolunteer`. Update and delete ask for the row back and fail loudly when none changed (RLS or a concurrent delete), instead of closing the dialog as if saved. Readers see nothing extra on rows without sub-items.

Within a row, links come first, then sessions as one line each (time · 主题 · links; the summary opens on ▾), grouped under a heading per day. Past sessions fold behind 已结束 N 场, and more than seven upcoming ones show the first five behind 展开其余 N 场 — a row like Office Hour carries dozens. A session is upcoming before `starts_at`, 进行中 for three hours after (there is no end time), then 已结束; the page re-evaluates this every minute. The meeting link disappears once it is past, and a past session with no recording reads 录屏整理中. A 接下来 card above the timeline lists the next four upcoming or live sessions across every row, with their meeting links. Times are entered and shown in the viewer's own time zone, printed once under the page header (days are grouped in that zone too). The row covering today is outlined and tagged 进行中; rows already over are dimmed and tagged 已结束.

**Calendar rows.** A row with `calendar: true` (Office Hour) shows its sessions on a Monday-first month grid on `md`+ (`ActivitySessionCalendar`), each entry time + short title (`shortSessionTitle` drops the leading 【…】 and 嘉宾：); clicking one opens a popover with the summary and links. A 日历 / 列表 switch on the row flips to the list; phones always get the list (CSS breakpoints). Days are the viewer's own, like the times.

**Meeting links and the 总表.** The meeting button names the app from the link's host (`meetingProvider`: 加入飞书会议 / 加入腾讯会议 / Zoom, else 会议链接). A row's first `link` sub-item is its 总表 (`rowSheetUrl`): upcoming sessions in that row with no `meeting_url` of their own show 查看飞书总表 pointing at it instead of 会议链接待更新 — the Office Hour links live in one Feishu sheet.

**Row dates are editable by admins (负责人) only** (migration `0041`, `activity_timeline_dates`). The code's `from` / `to` / `week` are defaults; an override row keyed by `(cohort_id, row_key)` replaces them for that season, and deleting it (恢复默认) restores them. `useTimelineRows` merges the two (`applyTimelineDates`, re-sorted by date), and everything that reads row dates — `placeSession`, `seriesRows`, the header span, row phases — takes that merged list, never `timelineRows` directly. Changing a row's dates does **not** move its 子活动, which hang by `parent_key`; the dates dialog counts sessions the new range would leave outside before saving. Unlike 子活动, season volunteers cannot change dates — the pencil (calendar icon) shows for `is_admin` only, and RLS is `is_admin()`.

---

## Dashboard (数据看板)

`/portal/admin/dashboard` (nav access `staff`) shows season-level counts for admins and that season's volunteers. Everything comes from one function, `season_dashboard_stats(cohort_id)` (migration `0047`, `security definer`, raises `FORBIDDEN` unless `is_admin()` or `is_season_volunteer`). Volunteers cannot read `roster_invites`, so the function returns **numbers only** — never a name, email or id. The season picker reads `list_roster_cohorts` (0042).

Definitions: 预计参与 = `roster_invites` rows; 实际参与 = 预计 − `not_participating`; 已激活 = actual rows with `claimed_user_id`; 激活率 = 已激活 ÷ 实际参与. 圆桌 / Office Hour counts are every `activity_items` session of the season by `parent_key` (`roundtable*`, `office_hour`), held or not. Volunteer group counts are a partition (own group, else 未分组), so they sum to the volunteer total. Pending (待激活) = 实际参与 − 已激活 per role; volunteer-only invites are not in the funnel. 已配对 = distinct mentees / mentors in `matches` who also have an account in the season. 1v1 `sessions_log` is deliberately not shown: it is unused in practice, so it would read as every mentee being idle. The volunteer ring stays a partition, so 战略组 shows only its direct members there; the line under it (`volunteers.leadership`, migration `0054`) counts direct members plus every lead of the groups flagged `includes_leads`, each person once. The Mentor 答疑组 session total is not in the database — it is a hand-entered constant in `src/data/dashboardStatic.ts`, shown only for the latest season in the picker. Mentee-side percentages use accounts in the season (`profiles.cohort_ids`), the funnel uses invites, so the two can differ slightly.

Migration `0061` adds `season_dashboard_extra_stats` with the same admin / season-volunteer access and aggregate-only output. 配对组数 counts distinct mentors in season matches, including pending invites (one mentor and their mentees form a group). 活动完成 follows the roster's current 全部完成 heuristic: a mentor has at least one session record; a mentee has both an activity record and a gratitude session. Each role's rate uses its season account count as denominator, and is undefined when that count is zero. Apply `0061` before deploying the dashboard.

---

## Tasks

Admin-assigned to-dos that show up as reminders in the portal (migration
`0017`): a 待办提醒 strip on `/portal`, a count badge on 我的任务 in the sidebar,
and `/portal/tasks` itself. Admins create them at `/portal/admin/tasks`.

`tasks` is the thing to do; `task_assignments` is one row per recipient,
addressed one of two ways:

- **Volunteers by record** (`volunteer_id`) — most volunteers have no account,
  and a task assigned before someone activates must be waiting for her
  afterwards. The assignee is resolved at read time through
  `volunteers.profile_id` (`is_my_assignment()`), so activation makes the task
  appear with no re-assignment. The create dialog counts recipients without an
  account for the same reason: a reminder nobody can see should not look sent.
  A 某季度全部志愿者 / 某季度的一个组 task is dynamic (migration `0024`):
  `tasks.audience_volunteers` plus the cohort (and `audience_group_id` for a group), with triggers on `tasks` and `volunteer_seasons` assigning
  everyone on that season's roster now and anyone added later (import or roster
  edit). Only hand-picked individuals stay a fixed snapshot.
- **Mentors and mentees by account** (`profile_id`) — they always have one.
  Cohort-wide mentor/mentee tasks also store `tasks.audience_roles`. Database
  triggers assign current matching profiles when the task is created and add
  assignments when a profile is created or later gains a matching role/cohort.
  Due dates do not limit this matching, so late joiners also receive overdue
  tasks. `sync_my_dynamic_task_assignments()` runs before the user's task read
  as an idempotent concurrency-safe catch-up; if it fails the read carries on
  with the assignments that already exist. Assignments are never revoked: a
  member who later leaves the cohort or changes role keeps tasks already given.

Writes follow the usual split. `/api/admin/tasks` creates task + recipients
(the dialog expands fixed volunteer/member selections client-side; dynamic
全部导师 / 全部学员 scopes are persisted and expanded in the database) and
deletes. Someone who is both a volunteer and a mentor
can be picked through either door; the route drops the `profile_id` copy when
the volunteer row links to the same account, so a person gets one assignment.
A recipient can only complete or reopen her own row, through
`set_my_task_done()`. Saving anything on `/portal/me` also closes pending tasks
whose `link` is `/portal/me` (`useCompleteTasksLinkingTo`); tasks pointing
elsewhere are closed by hand. Links are validated to be portal paths — a
reminder never leads off-site.

`useMyTasks` is the one query behind all three reader surfaces so the counts
agree; it is keyed on `realUser` because tasks are not a persona thing.

---

## Persona switching

A signed-in user can look at the portal through another identity: an admin can
preview 导师 / 学员 / 志愿者, and anyone holding more than one identity can move
between their own. The switcher sits in the sidebar; with one identity it hides
itself.

**It changes what is shown, never what is allowed.** RLS reads the real
`is_admin`, and `/api/admin/*` authorises through `requireApiRole()` against the
real profile. An admin previewing as 学员 keeps every privilege they had — the
sidebar is just quieter. That is why `PersonaBanner` sits at the top of the
content area for the whole time a preview is active: a hidden admin menu
otherwise reads as "this account is limited now", which it is not. Do not use it
to demonstrate permissions or to hand an account to someone else.

The mechanism is a projection in `PortalSessionProvider`:

| Field | Is |
|---|---|
| `currentUser` | the profile **with the persona's identity flags substituted** |
| `realUser` | the profile as stored |

Every page already reads `currentUser.is_admin` / `.participant_role`, and both
nav surfaces call `canAccessPortalNav(item, currentUser)` — so projecting one
object made the whole portal persona-aware without touching a page. Keep it that
way: a new page should read `currentUser`, and reach for `realUser` only to
render who the person actually is.

The sidebar keeps showing the real name and the real identity above the
switcher, so "who am I" and "what am I looking through" never get confused.

The choice lives in `sessionStorage` (not `localStorage`): a preview lens should
not silently survive into next week, and it is cleared on sign-out.

---

## Navigation

`src/data/portalNav.ts` is the single source of truth for portal navigation — used by both the sidebar (`PortalShell`) and the landing tiles (`/portal`). Add a page once, in that array. `access` is `"all" | "participant" | "admin"`, and `canAccessPortalNav()` applies it.

Nav filtering is presentation only. Every page also checks `is_admin` itself, and RLS is the real boundary.

---

## Storage

- `avatars` — public bucket, 2 MB cap
- `participation` — private bucket, 5 MB cap, read through short-lived signed URLs
- `bulletin` — private bucket, up to four source images per post

`src/lib/portal/uploads.ts` holds the size and MIME validation for all three.
It converts new avatars to 128 px WebP files (at most 50 KiB) and bulletin images to WebP files
with a 1200 px maximum dimension before upload. UUID object names are immutable,
so uploads use a one-year cache lifetime; changing an image must create a new
path rather than overwriting one. Reuse these helpers rather than calling
`supabase.storage` directly.

Avatars of other members render through `MemberAvatar`, which lazy-loads the
image; only the signed-in user's own avatar and single-profile views use the
plain MUI `Avatar`. Avatars uploaded before the WebP conversion were shrunk
once with `scripts/migrateAvatars.mjs` (see `scripts/avatar-migration/README.md`).

---

## Styling

`src/theme.ts` is the MUI theme (light mode only). `src/app/layout.tsx` wraps the tree in `AppRouterCacheProvider` from `@mui/material-nextjs` — **do not remove it**. Without it, Emotion injects `<style>` tags inline in the server-rendered component tree that the client never produces, and hydration fails on every page.

Responsive layout is done with CSS breakpoints (`sx={{ display: { xs: 'none', md: 'flex' } }}`), not by branching on `useMediaQuery`. The hook returns `false` on the server every time, which renders the wrong variant and then corrects it on the client.

---

## Known issues

- `src/lib/portal/mockData.ts` is a leftover from the prototype phase and is no longer imported anywhere. It is still type-checked, so it has to be kept in sync with `src/types/portal.ts` until it is deleted.
- `.github/workflows/pages.yml` still builds for GitHub Pages and uploads `out/`, which the current config does not produce. The site deploys on Vercel; the workflow is stale.
- The season badge in the portal sidebar (`portalCopy.prototypeBadge`) is a hardcoded string, not live data.
