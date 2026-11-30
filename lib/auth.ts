/** Shared-password session helpers. The gate is disabled when APP_PASSWORD is empty. */

export const SESSION_COOKIE = "arise_session";

export async function sessionToken(password: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`arise:${password}`),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function gateEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD);
}

/** Only follow local, single-slash paths after login. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
