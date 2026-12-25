import { cronUnauthorized } from "@/lib/cronAuth";
import { runJobs } from "@/lib/cronRunner";
import { GET as ingest } from "@/src/app/api/civic-events/ingest/route";
import { GET as scan } from "@/src/app/api/civic-events/scan/route";
import { GET as sendEmails } from "@/src/app/api/notifications/send-emails/route";
import { GET as sendPlaceSubs } from "@/src/app/api/place-subscriptions/send/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Consolidated daily civic pipeline, in dependency order: ingest new hearings,
// scan for time-based alerts, deliver the per-user email digest, then deliver
// the email-only (no-account) place-subscription digest. One scheduled job
// instead of several, to stay within the hosting plan's cron-job limit.
export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  return runJobs([
    { name: "civic-events/ingest", handler: ingest },
    { name: "civic-events/scan", handler: scan },
    { name: "notifications/send-emails", handler: sendEmails },
    { name: "place-subscriptions/send", handler: sendPlaceSubs },
  ]);
}
