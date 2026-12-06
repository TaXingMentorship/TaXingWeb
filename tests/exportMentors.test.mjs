import assert from "node:assert/strict";
import test from "node:test";
import { portalCopy, sessionTypeLabels } from "../src/data/portalCopy.ts";
import {
  buildMentorsCsv,
  canExportMentors,
  csvCell,
  exportFileName,
  buildProgressCsv,
  progressExportFileName,
} from "../src/lib/portal/exportMentors.ts";

const copy = portalCopy.directoryExport;

const mentor = (extra = {}) => ({
  id: "m1",
  participant_role: "mentor",
  is_admin: false,
  is_volunteer: false,
  cohort_ids: ["fall"],
  full_name: "Ann",
  email: "ann.secret@example.com",
  wechat_number: "ann_wechat_id",
  admin_notes: "internal note: do not share",
  bio: "Loves systems",
  field: "后端",
  background: "ex-Big Co",
  interests: ["AI", "Infra"],
  linkedin: "https://linkedin.com/in/ann",
  avatar_url: "https://cdn.example.com/a.png",
  visible: true,
  years_experience: "8 年",
  mentee_capacity: "2",
  mentee_expectations: "主动沟通",
  topics: "擅长：架构；不擅长：设计",
  help_needed: null,
  created_at: "",
  updated_at: "",
  ...extra,
});
const entry = (extra = {}, rest = {}) => ({ profile: mentor(extra), groupName: "产品经理 组2", ...rest });

test("csv: UTF-8 BOM first, CRLF line ends, one header plus one row per mentor", () => {
  const csv = buildMentorsCsv([entry(), entry({ id: "m2", full_name: "Bo" })], copy);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines.length, 4); // header + 2 rows + the empty piece after the last CRLF
  assert.equal(lines[3], "");
  assert.ok(lines[0].startsWith(copy.fields.name + "," + copy.fields.field));
});

test("csv: the header is the ProfileDialog fields, in order", () => {
  const header = buildMentorsCsv([], copy).slice(1).split("\r\n")[0];
  assert.equal(
    header,
    [
      "name", "field", "bio", "background", "yearsExperience", "canHelp", "menteeCapacity",
      "menteeExpectations", "topics", "qaIntro", "qaTopic", "interests", "group", "linkedin",
    ].map((k) => csvCell(copy.fields[k])).join(","),
  );
});

test("csv: a row carries the group, the joined interests and LinkedIn", () => {
  const row = buildMentorsCsv([entry()], copy).slice(1).split("\r\n")[1];
  assert.ok(row.includes("产品经理 组2"));
  assert.ok(row.includes("AI、Infra"));
  assert.ok(row.includes("https://linkedin.com/in/ann"));
});

test("csv: commas, quotes and line breaks are escaped", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(csvCell("line1\r\nline2"), '"line1\r\nline2"');
  assert.equal(csvCell(" padded "), '" padded "');
  const csv = buildMentorsCsv([entry({ bio: 'one, two\n"three"' })], copy);
  assert.ok(csv.includes('"one, two\n""three"""'));
});

test("csv: a member-written cell cannot run as an Excel formula", () => {
  assert.equal(csvCell("=HYPERLINK(\"http://evil\")"), `"'=HYPERLINK(""http://evil"")"`);
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("@sum"), "'@sum");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("3 - 2"), "3 - 2"); // only a leading character matters
});

test("csv: an empty field is an empty cell, so the columns stay aligned", () => {
  const csv = buildMentorsCsv(
    [entry({ bio: null, linkedin: null, interests: [], topics: "   " }, { groupName: null })],
    copy,
  );
  const row = csv.slice(1).split("\r\n")[1];
  assert.equal(row.split(",").length, 14); // none of the values here contain commas
});

test("no contact details anywhere in the file", () => {
  const csv = buildMentorsCsv([entry()], copy);
  for (const secret of ["ann.secret@example.com", "ann_wechat_id", "internal note", "mailto:"]) {
    assert.ok(!csv.includes(secret), `csv leaked ${secret}`);
  }
  // the header names no contact column either
  assert.ok(!/邮箱|微信|email|wechat/i.test(csv.split("\r\n")[0]));
  // and the avatar's remote address is not exported
  assert.ok(!csv.includes("cdn.example.com"));
});

test("canExportMentors: admins, and volunteers of the season, only", () => {
  const season = new Set(["vol"]);
  assert.equal(canExportMentors({ isAdmin: true, userId: "x", seasonVolunteerIds: season }), true);
  assert.equal(canExportMentors({ isAdmin: false, userId: "vol", seasonVolunteerIds: season }), true);
  assert.equal(canExportMentors({ isAdmin: false, userId: "mentor", seasonVolunteerIds: season }), false);
  assert.equal(canExportMentors({ isAdmin: false, userId: "mentee", seasonVolunteerIds: new Set() }), false);
  assert.equal(canExportMentors({ isAdmin: false, userId: null, seasonVolunteerIds: season }), false);
  assert.equal(canExportMentors({ isAdmin: false, userId: undefined, seasonVolunteerIds: season }), false);
});

test("file name: season and local date, safe characters only", () => {
  assert.equal(exportFileName("2026 秋季", "2026-10-12"), "导师信息-2026秋季-20261012.csv");
  assert.equal(exportFileName("a/b:c", "2026-01-02"), "导师信息-abc-20260102.csv");
});

test("buildNamesCsv: header + one name per line, escaped", async () => {
  const { buildNamesCsv, namesFileName } = await import("../src/lib/portal/exportMentors.ts");
  assert.equal(buildNamesCsv(["小明", "=x"], "昵称"), "﻿昵称\r\n小明\r\n'=x\r\n");
  assert.equal(namesFileName("2026 秋季", "感谢赠言已完成", "2026-11-01"), "名单-2026秋季-感谢赠言已完成-20261101.csv");
});

const progressRecord = (extra = {}) => ({
  id: "s1",
  record_type: "mentorship",
  date: "2026-12-05",
  mentor: "导师",
  mentee: "学员",
  event_name: "",
  notes: "",
  screenshot_name: "",
  submitted_by: "志愿者",
  created_at: "2026-12-05T09:00:00+08:00",
  ...extra,
});
const progressCsv = (records) => buildProgressCsv(
  { cohort_name: "2026秋季", records }, portalCopy.progressExport, sessionTypeLabels,
);

test("progress CSV includes every session type and participation, with consistent columns and UTC time", () => {
  const csv = progressCsv([
    progressRecord({ mentor: "待激活导师", notes: "完成交流" }),
    progressRecord({ id: "s2", record_type: "gratitude", notes: "谢谢你" }),
    progressRecord({
      id: "p1", record_type: "participation", mentor: "", event_name: "工作坊",
      screenshot_name: "截图.png", submitted_by: "学员",
    }),
  ]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines.length, 5);
  for (const line of lines.slice(0, -1)) assert.equal(line.split(",").length, 11);
  assert.ok(lines[1].includes("待激活导师"));
  assert.ok(lines[1].includes(sessionTypeLabels.mentorship));
  assert.ok(lines[2].includes(sessionTypeLabels.gratitude));
  assert.ok(lines[3].includes("活动参与"));
  assert.ok(lines[3].includes("工作坊"));
  assert.ok(lines[3].includes("截图.png"));
  assert.ok(lines[1].endsWith("2026-12-05T01:00:00.000Z"));
});

test("progress CSV preserves multiline notes and escapes member-written formulas", () => {
  const csv = progressCsv([progressRecord({ notes: 'one, two\n"three"', mentee: "=SUM(1)" })]);
  assert.ok(csv.includes('"one, two\n""three"""'));
  assert.ok(csv.includes("'=SUM(1)"));
});

test("progress CSV is header-only for an empty season and never truncates at 1,000 rows", () => {
  assert.equal(progressCsv([]).split("\r\n").length, 2);
  const csv = progressCsv(Array.from({ length: 1205 }, (_, i) => progressRecord({ id: `s${i}` })));
  assert.equal(csv.split("\r\n").length, 1207);
  assert.ok(csv.includes(",s1204,"));
});

test("progress CSV excludes private fields and uses a safe season filename", () => {
  const csv = progressCsv([progressRecord({
    email: "private@example.com", admin_notes: "private-note",
    screenshot_path: "private/path", screenshot_url: "https://private.example.com",
  })]);
  for (const value of ["private@example.com", "private-note", "private/path", "private.example.com"]) {
    assert.ok(!csv.includes(value));
  }
  assert.equal(progressExportFileName("2026 秋/季", "2026-12-05"), "进度记录-2026秋季-20261205.csv");
});
