import { cronUnauthorized } from "@/lib/cronAuth";
import { runJobs } from "@/lib/cronRunner";
import { GET as smokeUpdate } from "@/src/app/api/smoke/update/route";
import { GET as dataCentersUpdate } from "@/src/app/api/data-centers/update/route";
import { GET as tagCounties } from "@/src/app/api/data-centers/tag-counties/route";
import { GET as dailyLog } from "@/src/app/api/conditions/daily-log/route";
import { GET as healthSweep } from "@/src/app/api/health/sweep/route";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Consolidated daily "data layers" cron: NOAA smoke, FracTracker data centers,
// saved-place condition history, then a health sweep of every external source
// (runs last so it checks the freshly-updated state). One scheduled job instead
// of several, to stay within the hosting plan's cron-job limit.
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  return runJobs([
    { name: "smoke/update", handler: smokeUpdate },
    { name: "data-centers/update", handler: dataCentersUpdate },
    { name: "data-centers/tag-counties", handler: tagCounties },
    { name: "conditions/daily-log", handler: dailyLog },
    { name: "health/sweep", handler: healthSweep },
  ]);
}
