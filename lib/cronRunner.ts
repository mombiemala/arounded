import { NextResponse } from "next/server";

// Runs a set of cron job handlers in sequence, isolating failures so one
// broken job doesn't stop the rest, and returns a per-job report. Used by the
// consolidated /api/cron/* runners so the whole pipeline fits within the
// platform's cron-job count limit.

type Handler = (req: Request) => Promise<Response>;

type JobResult = {
  job: string;
  ok: boolean;
  ms: number;
  status?: number;
  body?: unknown;
  error?: string;
};

// An internal request that carries the cron secret, so each sub-handler's own
// cronUnauthorized() guard passes when the runner invokes it directly. When
// CRON_SECRET is unset the guard is a no-op and this is still harmless.
function internalRequest(): Request {
  const secret = process.env.CRON_SECRET;
  const url = secret
    ? `https://cron.internal/run?key=${encodeURIComponent(secret)}`
    : "https://cron.internal/run";
  return new Request(url, secret ? { headers: { authorization: `Bearer ${secret}` } } : undefined);
}

export async function runJobs(jobs: { name: string; handler: Handler }[]) {
  const results: JobResult[] = [];
  for (const { name, handler } of jobs) {
    const started = Date.now();
    try {
      const res = await handler(internalRequest());
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        /* non-JSON response */
      }
      results.push({ job: name, ok: res.ok, status: res.status, ms: Date.now() - started, body });
    } catch (e) {
      results.push({
        job: name,
        ok: false,
        ms: Date.now() - started,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return NextResponse.json({ ok: results.every((r) => r.ok), ran: results.length, results });
}
