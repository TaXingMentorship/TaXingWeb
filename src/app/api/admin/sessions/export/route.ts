import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { buildProgressCsv } from "@/lib/portal/exportMentors";
import { portalCopy, sessionTypeLabels } from "@/data/portalCopy";
import type { ProgressExport } from "@/types/portal";
import { databaseError, invalidBody } from "../../_lib";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "请先登录。" }, { status: 401 });
  if (!user.profile) {
    return NextResponse.json({ error: "没有权限导出进度记录。" }, { status: 403 });
  }
  const parsed = z.uuid().safeParse(new URL(request.url).searchParams.get("cohortId"));
  if (!parsed.success) return invalidBody("项目 ID 无效。");

  const client = await createClient();
  // The RPC checks the real caller's season leadership, even for direct calls.
  const { data, error } = await client.rpc("export_season_progress", {
    p_cohort_id: parsed.data,
  });
  if (error) {
    if (error.code === "42501") {
      return NextResponse.json({ error: "仅本期负责人和管理员可以导出。" }, { status: 403 });
    }
    return databaseError("导出进度记录", error.message);
  }
  if (!data) return databaseError("导出进度记录", "empty snapshot");

  return new NextResponse(buildProgressCsv(data as ProgressExport, portalCopy.progressExport, sessionTypeLabels), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="progress.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
