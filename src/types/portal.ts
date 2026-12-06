export type ParticipantRole = "mentor" | "mentee";
export type UserRole = "admin" | ParticipantRole;

export type BulletinCategory =
  | "wish"
  | "thanks"
  | "growth"
  | "question"
  | "feedback"
  | "expectation"
  | "reflection"
  | "other";

export type BulletinColor =
  | "default"
  | "yellow"
  | "pink"
  | "blue"
  | "green"
  | "purple"
  | "orange";

export type SessionType = "mentorship" | "gratitude";

export type BulletinBoard = {
  id: string;
  cohort_id: string;
  name: string;
  description: string | null;
  is_open: boolean;
  /** null means every category is allowed on this board. */
  allowed_categories: BulletinCategory[] | null;
  allow_anonymous: boolean;
  allow_comments: boolean;
  /** Prompt shown in the composer and the empty state. */
  prompt: string | null;
  sort_order: number;
  /** Q&A boards: posts belong to a mentor group (migration 0028). */
  use_groups: boolean;
  created_at: string;
};

export type Cohort = {
  id: string;
  name: string;
  starts_at: string | null;
  ends_at: string | null;
  bulletin_open: boolean;
  created_at: string;
};

export type Profile = {
  id: string;
  participant_role: ParticipantRole | null;
  is_admin: boolean;
  is_volunteer: boolean;
  cohort_ids: string[];
  full_name: string | null;
  /** Optional guide for saying the member's name aloud. */
  name_pronunciation?: string | null;
  email: string | null;
  wechat_number: string | null;
  bio: string | null;
  field: string | null;
  background: string | null;
  interests: string[];
  linkedin: string | null;
  avatar_url: string | null;
  visible: boolean;
  // Mentor-only fields
  years_experience: string | null;
  mentee_capacity: string | null;
  mentee_expectations: string | null;
  topics: string | null;
  /** 答疑组 sharing: topic outline and self-introduction (migration 0052). Carried across seasons. */
  qa_topic?: string | null;
  qa_intro?: string | null;
  /** 我能帮上什么 — required mentor field (migration 0053). */
  can_help?: string | null;
  // Mentee-only field
  help_needed: string | null;
  /** Legacy column; always null after 0042. Internal notes live in roster_notes. */
  admin_notes: null;
  created_at: string;
  updated_at: string;
};

export type RosterNote = {
  profile_id: string;
  notes: string | null;
  updated_at: string;
  updated_by: string | null;
};

/** One authored entry in a member's internal note thread (migration 0043). */
export type RosterNoteEntry = {
  id: string;
  profile_id: string;
  /** null for notes carried over from roster_notes with no recorded editor. */
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
  /** Set when the author edited the entry (0045). */
  edited_at?: string | null;
};

/** A lead-only note about a volunteer (0056). Never shown to the volunteer or to mentors/mentees. */
export type VolunteerLeadNote = {
  id: string;
  volunteer_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
};

/** Someone who wrote a roster note or recommendation, for the author card (0044). */
export type RosterStaffAuthor = Pick<
  Profile,
  | "id"
  | "full_name"
  | "avatar_url"
  | "email"
  | "wechat_number"
  | "participant_role"
  | "is_admin"
  | "is_volunteer"
>;

/** A season staff member's recommendation of a mentor (migration 0043). */
export type MentorRecommendation = {
  id: string;
  mentor_id: string;
  cohort_id: string;
  cohort_name: string;
  recommender_id: string;
  recommender_name: string | null;
  reason: string | null;
  created_at: string;
  updated_at: string;
};

/** A member's private bookmark of another member (migration 0036). */
export type ProfileFavorite = {
  user_id: string;
  target_id: string;
  created_at: string;
};

export type Match = {
  id: string;
  cohort_id: string;
  mentor_id: string | null;
  mentee_id: string | null;
  mentor_invite_id: string | null;
  mentee_invite_id: string | null;
  created_at: string;
};

export type RosterInvite = {
  id: string;
  cohort_id: string;
  email: string;
  full_name: string | null;
  participant_role: ParticipantRole | null;
  is_admin: boolean;
  is_volunteer: boolean;
  invited_at: string;
  claimed_user_id: string | null;
  not_participating: boolean;
};

export type SessionRosterInvite = Pick<
  RosterInvite,
  "id" | "cohort_id" | "full_name" | "email" | "participant_role" | "claimed_user_id"
>;

export type BulletinPost = {
  id: string;
  cohort_id: string;
  board_id: string;
  /**
   * null when the row is anonymous and you are neither its author nor an
   * admin — the 0009 views mask it before it leaves the database.
   */
  author_id: string | null;
  category: BulletinCategory;
  title: string | null;
  body: string;
  /**
   * Enforced in the database since migration 0009: the readable views null out
   * `author_id` for everyone except the author and admins.
   */
  is_anonymous: boolean;
  color: BulletinColor;
  pinned: boolean;
  resolved: boolean;
  /** Storage paths in the `bulletin` bucket, not URLs — sign them to display. */
  image_paths: string[];
  hidden: boolean;
  created_at: string;
  /** null until the author first changes the text. */
  edited_at: string | null;
  /** The mentor group the post was asked in; null on boards without groups. */
  group_id: string | null;
};

export type BulletinComment = {
  id: string;
  post_id: string;
  cohort_id: string;
  /** Masked to null for anonymous rows — see BulletinPost.author_id. */
  author_id: string | null;
  body: string;
  is_anonymous: boolean;
  hidden: boolean;
  created_at: string;
  /** null until the author first changes the text. */
  edited_at: string | null;
};

export type BulletinReaction = {
  id: string;
  post_id: string;
  cohort_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type SessionLog = {
  id: string;
  cohort_id: string;
  mentor_id: string | null;
  mentee_id: string | null;
  mentor_invite_id: string | null;
  mentee_invite_id: string | null;
  session_type: SessionType;
  session_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type ParticipationRecord = {
  id: string;
  cohort_id: string;
  mentee_id: string;
  event_name: string;
  screenshot_name: string | null;
  screenshot_url: string | null;
  screenshot_path: string | null;
  created_at: string;
};

/** Authorized snapshot returned by export_season_progress (0060). */
export type ProgressExport = {
  cohort_name: string;
  records: {
    id: string;
    record_type: SessionType | "participation";
    date: string;
    mentor: string;
    mentee: string;
    event_name: string;
    notes: string;
    screenshot_name: string;
    submitted_by: string;
    created_at: string;
  }[];
};

// --- Volunteers ------------------------------------------------------------

export type VolunteerGroup = {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  /** Automatically contains every lead, not only its own members. */
  includes_leads: boolean;
  created_at: string;
};

/**
 * A person who has helped run a season. Distinct from `Profile`: almost no
 * volunteer has a portal account, and `profile_id` is the optional link for the
 * ones who do.
 *
 * `name_key` and `email_key` are database-generated and read-only — they are
 * the deduplication keys the Excel import matches on (email first, name second).
 */
export type Volunteer = {
  id: string;
  full_name: string;
  name_key: string;
  email: string | null;
  email_key: string | null;
  wechat_number: string | null;
  notes: string | null;
  /** Whether this volunteer appears in the public /about acknowledgement list. */
  is_public: boolean;
  profile_id: string | null;
  created_at: string;
  updated_at: string;
};

/** Group membership is per season, so moving groups is recorded, not overwritten. */
export type VolunteerSeason = {
  id: string;
  volunteer_id: string;
  cohort_id: string;
  group_id: string | null;
  /**
   * Led their group that season. Groups flagged `includes_leads` (战略组) list
   * every lead alongside their own members, which is how one person can be in a
   * working group and the leadership group at once without needing two rows.
   */
  is_lead: boolean;
  created_at: string;
};

/** What `listVolunteers()` returns — the volunteer with its seasons joined in. */
export type VolunteerWithSeasons = Volunteer & {
  seasons: VolunteerSeason[];
};

/**
 * The two columns `volunteers_public` exposes to signed-out visitors. Contact
 * details are absent from the view itself, not filtered out here.
 */
export type PublicVolunteer = {
  id: string;
  full_name: string;
  seasons: string[];
};

/**
 * Which identity the portal is being *viewed as*.
 *
 * This is a presentation lens, not a permission level: RLS and
 * `requireApiRole()` both read the real profile, so previewing as a mentee does
 * not remove an admin's access to anything. See the Persona section of
 * STRUCTURE.md.
 */
export type Persona = "admin" | "mentor" | "mentee" | "volunteer";

/**
 * A volunteer with the linked portal profile already applied — what
 * `volunteers_resolved` returns (migration 0012).
 *
 * `full_name` / `email` / `wechat_number` come from the profile when the
 * volunteer is linked to one, and from the volunteer row otherwise. The
 * `own_*` fields are the volunteer row's own stored values, so the edit dialog
 * can show what it would fall back to if the link were removed.
 */
export type ResolvedVolunteer = {
  id: string;
  profile_id: string | null;
  full_name: string;
  email: string | null;
  wechat_number: string | null;
  avatar_url: string | null;
  notes: string | null;
  is_public: boolean;
  own_full_name: string;
  own_email: string | null;
  own_wechat_number: string | null;
  name_key: string;
  email_key: string | null;
  created_at: string;
  updated_at: string;
};

export type ResolvedVolunteerWithSeasons = ResolvedVolunteer & {
  seasons: VolunteerSeason[];
};

/**
 * One self-service group change, written by `set_my_volunteer_group`
 * (migration 0016). Admin-readable only; there is no client-side insert.
 */
export type VolunteerSeasonChange = {
  id: string;
  volunteer_id: string;
  cohort_id: string;
  old_group_id: string | null;
  new_group_id: string | null;
  changed_by: string;
  changed_at: string;
};

// --- Tasks -----------------------------------------------------------------

/** An admin-assigned to-do that shows up as a reminder in the portal (migration 0017). */
export type Task = {
  id: string;
  title: string;
  description: string | null;
  /** Portal path the reminder links to, e.g. `/portal/me`. */
  link: string | null;
  due_on: string | null;
  cohort_id: string | null;
  /** Non-empty for a cohort-wide audience that also applies to future members. */
  audience_roles: ParticipantRole[];
  /** True for a season-wide volunteer audience that also applies to future volunteers. */
  audience_volunteers: boolean;
  /** With audience_volunteers: only this group (and its leads, if the group includes them). */
  audience_group_id: string | null;
  created_by: string | null;
  created_at: string;
  /** Last time the content (title, description, link, due date) was edited. */
  updated_at: string;
};

/**
 * One recipient of a task. Addressed by volunteer record so a task assigned
 * before the person activates her account is still waiting afterwards;
 * `profile_id` is the direct form for mentors and mentees.
 */
export type TaskAssignment = {
  id: string;
  task_id: string;
  volunteer_id: string | null;
  profile_id: string | null;
  completed_at: string | null;
  created_at: string;
  /** Last time this person was (re-)alerted; a new assignment starts at its creation. */
  notified_at: string;
  /** Last time this person opened 我的任务. Null until then. */
  seen_at: string | null;
};

/** What `listMyTasks()` returns — the assignment with its task joined in. */
export type MyTask = TaskAssignment & { task: Task };

/** What `listTasksWithAssignments()` returns for the admin view. */
export type TaskWithAssignments = Task & { assignments: TaskAssignment[] };

export type NameChangeStatus = "pending" | "approved" | "rejected";

/**
 * A member's request to change their nickname (`profiles.full_name`). Nicknames
 * are locked to the imported roster name (migration 0021); an admin approves or
 * rejects, and a rejection always carries a note.
 */
export type NameChangeRequest = {
  id: string;
  profile_id: string;
  old_name: string;
  requested_name: string;
  reason: string;
  status: NameChangeStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  /** Null until the requester has seen the decision. */
  requester_seen_at: string | null;
  created_at: string;
};

/** One answer group of a season, e.g. 产品经理 组2 (migration 0028). */
export type MentorGroup = {
  id: string;
  cohort_id: string;
  /** 方向, the heading groups are listed under. */
  direction: string | null;
  name: string;
  sort_order: number;
  created_at: string;
};

/** A mentor's seat in a group. One per mentor per season. */
export type MentorGroupMember = {
  id: string;
  cohort_id: string;
  group_id: string;
  profile_id: string;
  created_at: string;
};

export type MentorGroupChangeStatus = "pending" | "approved" | "rejected";

/**
 * A mentor's request to move to another answer group (migration 0034). Only an
 * admin can change `mentor_group_members`; approving moves the mentor, and a
 * rejection always carries a note.
 */
export type MentorGroupChangeRequest = {
  id: string;
  cohort_id: string;
  profile_id: string;
  /** Null when the mentor had no group at the time. */
  from_group_id: string | null;
  to_group_id: string;
  reason: string;
  status: MentorGroupChangeStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  /** Null until the requester has seen the decision. */
  requester_seen_at: string | null;
  created_at: string;
};

export type BoardNoticeKind = "guide" | "reminder";

/** 留言须知 (guide, one group) or 志愿者提醒 (reminder, group_id null = whole board). */
export type BoardNotice = {
  id: string;
  board_id: string;
  group_id: string | null;
  kind: BoardNoticeKind;
  body: string;
  created_by: string | null;
  created_at: string;
  expires_at: string | null;
};

/** 子活动 under a timeline row on /portal/activities (migration 0038). */
export type ActivityItemKind = "link" | "session";

export type ActivityItem = {
  id: string;
  cohort_id: string;
  /** The `key` of the hardcoded timeline row this hangs under. */
  parent_key: string;
  kind: ActivityItemKind;
  title: string;
  /** Required for sessions, null for links. */
  starts_at: string | null;
  summary: string | null;
  /** Required for links, null for sessions. */
  url: string | null;
  meeting_url: string | null;
  recording_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * An admin's override of one timeline row's dates and week label for one
 * season (migration 0041). Rows without one use the defaults in code.
 */
export type ActivityTimelineDates = {
  cohort_id: string;
  /** The `key` of the hardcoded timeline row. */
  row_key: string;
  /** `YYYY-MM-DD`, inclusive, in PROGRAM_TIME_ZONE. */
  from_day: string;
  to_day: string;
  week_label: string;
  updated_by: string | null;
  updated_at: string;
};

/** One of the viewer's own posts with comments by others they have not opened (migration 0029). */
export type UnreadPostSummary = {
  post_id: string;
  board_id: string;
  cohort_id: string;
  group_id: string | null;
  title: string | null;
  body: string;
  unread_count: number;
  last_comment_at: string;
};

/** Aggregate numbers behind /portal/admin/dashboard (migration 0047). No member identities. */
export type DashboardFunnel = {
  /** Imported into roster_invites. */
  expected: number;
  /** Of those, marked 不参与 by an admin. */
  excluded: number;
  /** Not excluded and already claimed by an account. */
  activated: number;
};

export type DashboardStats = {
  funnel: Partial<Record<ParticipantRole, DashboardFunnel>>;
  /** Accounts in the season per role, independent of invites. */
  accounts: Partial<Record<ParticipantRole, number>>;
  volunteers: {
    total: number;
    leads: number;
    no_group: number;
    groups: { name: string; count: number }[];
    /** The group that includes its leads (战略组), counted with them (0054). Absent before 0054. */
    leadership?: { name: string; count: number } | null;
  };
  activities: {
    roundtable_total: number;
    office_hour_total: number;
  };
  mentoring: {
    paired_mentees: number;
    mentors_with_mentee: number;
  };
  extra: {
    pair_groups: number;
    completed_mentors: number;
    completed_mentees: number;
  };
  board: { posts: number; comments: number };
};
