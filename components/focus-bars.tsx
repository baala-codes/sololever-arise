export type BarDay = {
  dateKey: string;
  focusMin: number;
  targetMin: number;
};

function hourLabel(min: number): string {
  return `${Math.round((min / 60) * 10) / 10}h`;
}

/** Seven-day focus bar chart, target-relative. */
export function FocusBars({ days, todayKey }: { days: BarDay[]; todayKey: string }) {
  const maxMin = Math.max(60, ...days.map((d) => Math.max(d.focusMin, d.targetMin)));
  const ticks = [maxMin, Math.round(maxMin / 2), 0];
  const avg = days.length
    ? Math.round(days.reduce((sum, d) => sum + d.focusMin, 0) / days.length)
    : 0;

  return (
    <div className="px-4 pt-3 pb-3">
      <div className="flex gap-2">
        <div className="flex flex-col justify-between pb-5 text-[9px] tabular-nums text-muted/80">
          {ticks.map((t) => (
            <span key={t}>{hourLabel(t)}</span>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 items-end justify-between gap-2 pb-5">
          {days.map((day) => {
            const h = day.focusMin > 0 ? Math.max(4, Math.round((day.focusMin / maxMin) * 120)) : 3;
            const targetH = Math.round((day.targetMin / maxMin) * 120);
            const hit = day.targetMin > 0 && day.focusMin >= day.targetMin;
            return (
              <div key={day.dateKey} className="group relative flex flex-1 flex-col items-center">
                <div className="relative flex h-[120px] w-full items-end justify-center">
                  <div
                    className="absolute inset-x-0 border-t border-dashed border-line2/70"
                    style={{ bottom: targetH }}
                    aria-hidden
                  />
                  <div
                    className="w-full max-w-9 rounded-t-[2px]"
                    style={{
                      height: h,
                      background: hit
                        ? "var(--color-ok)"
                        : day.focusMin > 0
                          ? "color-mix(in srgb, var(--color-system) 70%, #cfd8cf)"
                          : "var(--color-line2)",
                      opacity: day.focusMin > 0 ? 1 : 0.45,
                    }}
                    title={`${day.dateKey} · ${day.focusMin}m focus / ${day.targetMin}m target`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2">
        <div className="w-[26px]" />
        <div className="flex flex-1 justify-between gap-2">
          {days.map((day) => (
            <div
              key={day.dateKey}
              className={`flex-1 text-center text-[10px] ${
                day.dateKey === todayKey ? "font-semibold text-fg" : "text-muted"
              }`}
            >
              {new Date(`${day.dateKey}T00:00:00.000Z`).toLocaleDateString("en-GB", {
                weekday: "short",
                timeZone: "UTC",
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-line pt-2 text-[10px] text-muted">
        <span>
          {avg === 0
            ? "no focus logged this week — start a slot"
            : days[days.length - 1]?.targetMin
              ? "dashed line = target"
              : "no target set"}
        </span>
        <span>
          avg <span className="tabular-nums text-fg">{hourLabel(avg)}</span> / day
        </span>
      </div>
    </div>
  );
}
