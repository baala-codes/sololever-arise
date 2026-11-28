import { addDaysKey, heatColor, weekdayIndex } from "@/lib/heat";

export type HeatRow = {
  label: string;
  /** dateKey -> ratio 0..1 plus a tooltip describing the day. */
  days: Map<string, { ratio: number; title: string }>;
  hint: string;
};

const WEEKS = 20;
const CELL = 10;
const GAP = 3;
const LABEL_W = 56;

/** One thin 26-week strip per habit, weeks as columns, Mon at the top. */
export function HabitHeatmaps({ rows, todayKey }: { rows: HeatRow[]; todayKey: string }) {
  const todayWeekday = weekdayIndex(todayKey);
  const startKey = addDaysKey(todayKey, -(todayWeekday + (WEEKS - 1) * 7));

  const columns = Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDaysKey(startKey, w * 7 + d)),
  );

  const monthLabels: { col: number; label: string }[] = [];
  columns.forEach((col, i) => {
    const first = col[0];
    const prev = i > 0 ? columns[i - 1][0] : null;
    const month = new Date(`${first}T00:00:00.000Z`).toLocaleDateString("en-GB", {
      month: "short",
      timeZone: "UTC",
    });
    const prevMonth = prev
      ? new Date(`${prev}T00:00:00.000Z`).toLocaleDateString("en-GB", {
          month: "short",
          timeZone: "UTC",
        })
      : null;
    if (month !== prevMonth) monthLabels.push({ col: i, label: month });
  });

  return (
    <div className="overflow-x-auto px-4 pt-2 pb-3">
      <div style={{ marginLeft: LABEL_W + 8 }}>
        <div className="relative mb-1 h-3">
          {monthLabels.map((m) => (
            <span
              key={`${m.col}-${m.label}`}
              className="absolute text-[9px] text-muted/80"
              style={{ left: m.col * (CELL + GAP) }}
            >
              {m.label}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <div
              className="shrink-0 text-[11px] leading-tight text-muted"
              style={{ width: LABEL_W }}
            >
              {row.label}
            </div>
            <div className="flex" style={{ gap: GAP }}>
              {columns.map((col, ci) => (
                <div key={ci} className="flex flex-col" style={{ gap: GAP }}>
                  {col.map((dateKey) => {
                    const cell = row.days.get(dateKey);
                    const future = dateKey > todayKey;
                    const today = dateKey === todayKey;
                    return (
                      <div
                        key={dateKey}
                        className="rounded-[1px] border"
                        style={{
                          width: CELL,
                          height: CELL,
                          background: future ? "transparent" : heatColor(cell?.ratio ?? 0),
                          borderColor: today
                            ? "var(--color-fg)"
                            : future
                              ? "var(--color-line)"
                              : "transparent",
                          opacity: future ? 0.25 : 1,
                        }}
                        title={cell?.title ?? `${dateKey} · no log`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1 border-t border-line pt-2">
        {rows.map((row) => {
          const atTarget = [...row.days.entries()].filter(
            ([key, v]) => key <= todayKey && v.ratio >= 1,
          ).length;
          return (
            <div key={row.label} className="flex items-baseline justify-between gap-3">
              <span className="text-[10px] text-muted">{row.label}</span>
              <span className="text-[10px] tabular-nums text-fg">
                {atTarget} <span className="text-muted">{row.hint}</span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-[9px] text-muted">
        <span>less</span>
        {[0, 0.3, 0.55, 0.8, 1].map((r) => (
          <span key={r} className="size-2 rounded-[1px]" style={{ background: heatColor(r) }} />
        ))}
        <span>more</span>
        <span className="ml-auto">last {WEEKS} weeks</span>
      </div>
    </div>
  );
}
