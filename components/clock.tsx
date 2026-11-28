"use client";

import { useClock } from "@/lib/use-clock";
import { APP_TZ } from "@/lib/day";

/** Live clock in the app timezone. Renders nothing until hydration. */
export function Clock({ className = "" }: { className?: string }) {
  const now = useClock();
  if (!now) return <span className={className}>--:--:--</span>;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(now));

  return <span className={`tabular-nums ${className}`}>{parts}</span>;
}
