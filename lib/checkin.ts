export const DM_CHANNELS = [
  { key: "linkedin", label: "LinkedIn" },
  { key: "twitter", label: "Twitter" },
  { key: "discord", label: "Discord" },
  { key: "telegram", label: "Telegram" },
] as const;

export const MAILBOXES = [
  { key: "main", label: "main" },
  { key: "cit", label: "cit" },
  { key: "code", label: "code" },
  { key: "codes", label: "codes" },
  { key: "solana", label: "solana" },
  { key: "elonbala", label: "elonbala" },
] as const;

export const PRACTICE = [
  { key: "leetcode", label: "LeetCode" },
  { key: "codeforces", label: "Codeforces" },
  { key: "cryptoPodcast", label: "Crypto podcast" },
] as const;

export const PODCASTS = ["@empirepod", "@LightspeedpodHQ"] as const;

export type DailyUpdates = {
  dm: Record<string, boolean>;
  mail: Record<string, boolean>;
  leetcode: boolean;
  codeforces: boolean;
  cryptoPodcast: boolean;
};

export const UPDATE_FIELDS = [
  ...DM_CHANNELS.map((c) => `dm_${c.key}`),
  ...MAILBOXES.map((m) => `mail_${m.key}`),
  ...PRACTICE.map((p) => p.key),
] as const;

export type UpdateField = (typeof UPDATE_FIELDS)[number];

export function isUpdateField(value: string): value is UpdateField {
  return (UPDATE_FIELDS as readonly string[]).includes(value);
}

function checked(value: unknown): boolean {
  return value === true || (typeof value === "number" && value > 0);
}

/** Anything read back from the JSON column, or nothing at all, becomes a full shape. */
export function normalizeUpdates(raw: unknown): DailyUpdates {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const group = (key: "dm" | "mail") => {
    const value = source[key];
    return (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  };
  const updates: DailyUpdates = {
    dm: {},
    mail: {},
    leetcode: checked(source.leetcode),
    codeforces: checked(source.codeforces),
    cryptoPodcast: checked(source.cryptoPodcast),
  };
  for (const channel of DM_CHANNELS) updates.dm[channel.key] = checked(group("dm")[channel.key]);
  for (const box of MAILBOXES) updates.mail[box.key] = checked(group("mail")[box.key]);
  return updates;
}

export function isChecked(updates: DailyUpdates, field: string): boolean {
  if (field.startsWith("dm_")) return updates.dm[field.slice(3)] ?? false;
  if (field.startsWith("mail_")) return updates.mail[field.slice(5)] ?? false;
  if (field === "leetcode" || field === "codeforces" || field === "cryptoPodcast") {
    return updates[field];
  }
  return false;
}

export function toggleValue(updates: DailyUpdates, field: string): DailyUpdates {
  const next: DailyUpdates = { ...updates, dm: { ...updates.dm }, mail: { ...updates.mail } };
  if (field.startsWith("dm_")) next.dm[field.slice(3)] = !next.dm[field.slice(3)];
  else if (field.startsWith("mail_")) next.mail[field.slice(5)] = !next.mail[field.slice(5)];
  else if (field === "leetcode" || field === "codeforces" || field === "cryptoPodcast") {
    next[field] = !next[field];
  }
  return next;
}
