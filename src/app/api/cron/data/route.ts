import { cronUnauthorized } from "@/lib/cronAuth";
import { runJobs } from "@/lib/cronRunner";
import { GET as smokeUpdate } from "@/src/app/api/smoke/update/route";
import { GET as dataCentersUpdate } from "@/src/app/api/data-centers/update/route";
import { GET as dailyLog } from "@/src/app/api/conditions/daily-log/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Consolidated daily "data layers" cron: NOAA smoke, FracTracker data centers,
// and saved-place condition history. One scheduled job instead of three, to
// stay within the hosting plan's cron-job limit.
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  return runJobs([
    { name: "smoke/update", handler: smokeUpdate },
    { name: "data-centers/update", handler: dataCentersUpdate },
    { name: "conditions/daily-log", handler: dailyLog },
  ]);
}
