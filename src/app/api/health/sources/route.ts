import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/cronAuth";
import { bearerToken, requireAdmin } from "@/lib/adminAuth";
import { runSourceChecks } from "@/lib/sourceChecks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Read-only health report of every external data source. Used by the admin
// health page (and callable by cron). Runs the live checks on demand.
export async function GET(request: Request) {
  // Allow the cron secret (for internal use) or an authenticated admin.
  const cronOk = cronUnauthorized(request) === null && (!!process.env.CRON_SECRET);
  if (!cronOk) {
    const admin = await requireAdmin(bearerToken(request));
    if (!admin) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const checks = await runSourceChecks();
  const unhealthy = checks.filter((c) => c.status !== "ok");
  return NextResponse.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    healthy: checks.length - unhealthy.length,
    total: checks.length,
    unhealthy: unhealthy.length,
    checks,
  });
}
