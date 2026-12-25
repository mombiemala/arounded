import crypto from "crypto";

// Signs/verifies a per-user unsubscribe token so the one-click unsubscribe link
// in emails works without the user being signed in. The service-role key is a
// server-only secret and always present where these routes run.
function secret(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? "arounded-fallback-secret";
}

function sign(userId: string): string {
  return crypto.createHmac("sha256", secret()).update(userId).digest("hex").slice(0, 32);
}

export function makeUnsubToken(userId: string): string {
  return `${userId}.${sign(userId)}`;
}

export function verifyUnsubToken(token: string): string | null {
  const dot = token.indexOf(".");
  if (dot < 0) return null;
  const userId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(userId);
  if (sig.length !== expected.length) return null;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? userId : null;
  } catch {
    return null;
  }
}

// Place-subscription tokens (email-only alerts, no account). A single token is
// scoped by purpose so a confirm link can't be replayed as an unsubscribe link
// or vice-versa. Signs the subscription row id; verify returns the id or null.
function signScoped(scope: string, id: string): string {
  return crypto.createHmac("sha256", secret()).update(`${scope}:${id}`).digest("hex").slice(0, 32);
}

function makeScopedToken(scope: string, id: string): string {
  return `${id}.${signScoped(scope, id)}`;
}

function verifyScopedToken(scope: string, token: string): string | null {
  const dot = token.indexOf(".");
  if (dot < 0) return null;
  const id = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = signScoped(scope, id);
  if (sig.length !== expected.length) return null;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? id : null;
  } catch {
    return null;
  }
}

export const makeSubConfirmToken = (id: string) => makeScopedToken("subconfirm", id);
export const verifySubConfirmToken = (token: string) => verifyScopedToken("subconfirm", token);
export const makeSubUnsubToken = (id: string) => makeScopedToken("subunsub", id);
export const verifySubUnsubToken = (token: string) => verifyScopedToken("subunsub", token);
