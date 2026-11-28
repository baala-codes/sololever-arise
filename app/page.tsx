import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { localDateKey, localMinutes, dateKeyToDbDate, dbDateToKey } from "@/lib/day";
import { getHunter, getOrCreateDay, HUNTER_ID } from "@/lib/day-service";
import { levelFromXp, rankOf } from "@/lib/xp";
import { addDaysKey } from "@/lib/heat";
import { durationLabel, TYPE_COLOR, TYPE_LABEL } from "@/lib/timetable";
import { getWeather } from "@/lib/weather";
import { StatusBar } from "@/components/status-bar";
import { NowCard } from "@/components/now-card";
import { QuestBoard } from "@/components/quest-board";
import { SystemPanel } from "@/components/system-panel";
import { FocusBars, type BarDay } from "@/components/focus-bars";
import { HabitHeatmaps, type HeatRow } from "@/components/habit-heatmap";
import { Clock } from "@/components/clock";

const WEEKDAYS = 7;
const HEAT_WEEKS = 26;

export default function Page() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-14 animate-pulse rounded-[14px] bg-panel/70" />
      <div className="h-16 animate-pulse rounded-[14px] bg-panel/70" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="h-64 animate-pulse rounded-[14px] bg-panel/70" />
        <div className="h-64 animate-pulse rounded-[14px] bg-panel/70" />
        <div className="h-64 animate-pulse rounded-[14px] bg-panel/70" />
      </div>
    </div>
  );
}

function daysLeftInYear(dateKey: string): number {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  const end = new Date(`${dateKey.slice(0, 4)}-12-31T00:00:00.000Z`);
  return Math.round((end.getTime() - d.getTime()) / 86_400_000);
}

async function Dashboard() {
  await connection();

  const todayKey = localDateKey();
  const minutesNow = localMinutes();

  const [hunter, day] = await Promise.all([getHunter(), getOrCreateDay(todayKey)]);

  const weekStartKey = addDaysKey(todayKey, -(WEEKDAYS - 1));
  const heatStartKey = addDaysKey(todayKey, -(HEAT_WEEKS * 7 + 7));

  const [habits, activeSession, weekLogs, history, workouts, weather] =
    await Promise.all([
      prisma.habitDef.findMany({
        orderBy: { order: "asc" },
        include: { logs: { where: { dayId: day.id } } },
      }),
      prisma.slotSession.findFirst({
        where: { dayId: day.id, endedAt: null },
        orderBy: { startedAt: "desc" },
      }),
      prisma.dayLog.findMany({
        where: { hunterId: HUNTER_ID, date: { gte: dateKeyToDbDate(weekStartKey) } },
        select: { date: true, focusMinutes: true, workTargetMin: true },
      }),
      prisma.dayLog.findMany({
        where: { hunterId: HUNTER_ID, date: { gte: dateKeyToDbDate(heatStartKey) } },
        select: {
          date: true,
          focusMinutes: true,
          workTargetMin: true,
          xpTotal: true,
          workouts: { select: { completedAt: true } },
          habitLogs: { select: { id: true } },
        },
      }),
      prisma.workout.findMany({ where: { date: dateKeyToDbDate(todayKey) } }),
      getWeather(),
    ]);

  const { level, into, needed } = levelFromXp(hunter.totalXp);
  const current = day.blocks.find((b) => minutesNow >= b.startMin && minutesNow < b.endMin) ?? null;
  const next = day.blocks.find((b) => b.startMin > minutesNow) ?? null;

  const habitDone = habits.filter((h) => h.logs.length > 0).length;
  const workoutDone = workouts.filter((w) => w.completedAt !== null).length;

  const weekByKey = new Map(weekLogs.map((d) => [dbDateToKey(d.date), d]));
  const week: BarDay[] = Array.from({ length: WEEKDAYS }, (_, i) => {
    const dateKey = addDaysKey(weekStartKey, i);
    const log = weekByKey.get(dateKey);
    return {
      dateKey,
      focusMin: log?.focusMinutes ?? 0,
      targetMin: log?.workTargetMin ?? day.workTargetMin,
    };
  });

  const focusRow: HeatRow = {
    label: "focus",
    hint: "days at target",
    days: new Map(
      history.map((d) => {
        const key = dbDateToKey(d.date);
        const ratio = d.workTargetMin > 0 ? d.focusMinutes / d.workTargetMin : 0;
        return [
          key,
          { ratio, title: `${key} · ${d.focusMinutes}m focus / ${d.workTargetMin}m · ${d.xpTotal} xp` },
        ];
      }),
    ),
  };

  const bodyRow: HeatRow = {
    label: "workout",
    hint: "splits cleared",
    days: new Map(
      history.map((d) => {
        const key = dbDateToKey(d.date);
        const cleared = d.workouts.filter((w) => w.completedAt !== null).length;
        return [key, { ratio: cleared / 2, title: `${key} · ${cleared}/2 workout splits` }];
      }),
    ),
  };

  const questRow: HeatRow = {
    label: "quests",
    hint: "days all cleared",
    days: new Map(
      history.map((d) => {
        const key = dbDateToKey(d.date);
        const ratio = habits.length > 0 ? d.habitLogs.length / habits.length : 0;
        return [key, { ratio, title: `${key} · ${d.habitLogs.length}/${habits.length} quests` }];
      }),
    ),
  };

  // Today's blocks, ranked by length — where the hours actually go.
  const ranked = [...day.blocks].sort((a, b) => b.endMin - b.startMin - (a.endMin - a.startMin));
  const topBlocks = ranked.slice(0, 6);
  const totalScheduled = ranked.reduce((sum, b) => sum + (b.endMin - b.startMin), 0);
  const segmentByType = Object.entries(
    ranked.reduce<Record<string, number>>((acc, b) => {
      acc[b.type] = (acc[b.type] ?? 0) + (b.endMin - b.startMin);
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  const report: string[] = [];
  if (habitDone > 0) report.push(`Cleared ${habitDone} of ${habits.length} quests`);
  if (day.focusMinutes > 0) report.push(`banked ${durationLabel(day.focusMinutes)} of focus`);
  if (workoutDone > 0) report.push(`finished ${workoutDone}/2 workout splits`);

  const reportText = report.length
    ? `${report.join(", ")}. ${
        day.focusMinutes >= day.workTargetMin
          ? "Work target cleared — the day is already banked."
          : `${durationLabel(Math.max(0, day.workTargetMin - day.focusMinutes))} of focus still on the clock.`
      }`
    : `Nothing logged yet today. ${current ? `"${current.title}" is on the clock` : "No block is running"} — start the timer and the numbers write themselves.`;

  const sleep =
    day.sleepHours !== null
      ? `${Math.floor(day.sleepHours)}h ${Math.round((day.sleepHours % 1) * 60)}m`
      : "—";

  const todayPretty = new Date(`${todayKey}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className="space-y-4">
      {/* ---------- header ---------- */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="panel px-4 py-3">
          <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-fg sm:text-[26px]">
            {todayPretty} <span className="text-muted/60">✳</span>{" "}
            <Clock className="font-normal text-muted" />
          </h1>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {todayKey.slice(0, 4)} · {daysLeftInYear(todayKey)} days left in the year ·{" "}
            <Link href="/checkin" className="hover:text-fg hover:underline">
              check-in
            </Link>
          </p>
        </div>

        <div className="panel min-w-[300px] px-4 py-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[11px] font-medium text-fg">
              {weather ? `${weather.place.toLowerCase()} weather` : "weather"}
            </span>
            <span className="text-[9px] text-muted/70">Open-Meteo</span>
          </div>
          {weather ? (
            <>
              <div className="mt-1.5 grid grid-cols-3 gap-x-4 gap-y-1 text-[10px] sm:grid-cols-7">
                <Metric label="now" value={`${weather.tempC}°c`} />
                <Metric label="high" value={`${weather.highC}°`} />
                <Metric label="low" value={`${weather.lowC}°`} />
                <Metric label="rain" value={`${weather.precipitationMm} mm`} />
                <Metric label="wind" value={`${weather.windKmh} km/h`} />
                <Metric label="sunrise" value={weather.sunrise} />
                <Metric label="sunset" value={weather.sunset} />
              </div>
              <div className="mt-1 text-[10px] text-muted">{weather.condition}</div>
            </>
          ) : (
            <div className="mt-1.5 text-[11px] text-muted">Conditions unavailable right now.</div>
          )}
        </div>
      </header>

      {/* ---------- strip ---------- */}
      <StatusBar
        handle={hunter.handle}
        level={level}
        rank={rankOf(level)}
        into={into}
        needed={needed}
        streak={hunter.streak}
        xpToday={day.xpTotal}
        focusMin={day.focusMinutes}
        workTarget={day.workTargetMin}
      />

      {/* ---------- grid ---------- */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <NowCard
            block={current}
            next={next}
            minutesNow={minutesNow}
            activeSessionId={activeSession?.id ?? null}
            focusTarget={day.focusTarget}
            load={day.load}
          />

          <SystemPanel title="Focus time" right="last 7 days">
            <FocusBars days={week} todayKey={todayKey} />
          </SystemPanel>

          <SystemPanel
            title="Daily report"
            right={
              <Link href="/report" className="hover:text-fg hover:underline">
                read report →
              </Link>
            }
          >
            <div className="px-4 py-3">
              <div className="label">{todayPretty}</div>
              <h3 className="mt-1 text-[15px] font-medium text-fg">Daily reflection</h3>
              <p className="mt-1.5 text-[12px] leading-relaxed text-fg/80">{reportText}</p>
            </div>
          </SystemPanel>
        </div>

        <div className="space-y-4">
          <SystemPanel title="Top work" right={`${durationLabel(totalScheduled)} scheduled`}>
            <div className="px-4 pt-3">
              <div className="flex h-2 w-full overflow-hidden rounded-full">
                {segmentByType.map(([type, min]) => (
                  <div
                    key={type}
                    style={{
                      width: `${(min / totalScheduled) * 100}%`,
                      background: TYPE_COLOR[type as keyof typeof TYPE_COLOR],
                    }}
                    title={`${TYPE_LABEL[type as keyof typeof TYPE_LABEL]} · ${durationLabel(min)}`}
                  />
                ))}
              </div>
            </div>
            <ul className="mt-2">
              {topBlocks.map((b) => {
                const min = b.endMin - b.startMin;
                const active = minutesNow >= b.startMin && minutesNow < b.endMin;
                return (
                  <li
                    key={b.id}
                    className={`flex items-center gap-2.5 border-b border-line/60 px-4 py-2 text-[12px] last:border-b-0 ${
                      active ? "bg-panel2/70" : ""
                    }`}
                  >
                    <span
                      className="size-2 shrink-0 rounded-[1px]"
                      style={{ background: TYPE_COLOR[b.type] }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-fg">{b.title}</span>
                    <span className="shrink-0 tabular-nums text-muted">{durationLabel(min)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[10px] text-muted">
              <span>{day.blocks.length} blocks today</span>
              <Link href="/timetable" className="hover:text-fg hover:underline">
                full timetable →
              </Link>
            </div>
          </SystemPanel>

          <SystemPanel title="Quests" right={`${habitDone}/${habits.length}`}>
            <QuestBoard
              habits={habits.map((h) => ({
                slug: h.slug,
                label: h.label,
                atMin: h.atMin,
                xp: h.xp,
                core: h.core,
                done: h.logs.length > 0,
              }))}
            />
          </SystemPanel>
        </div>

        <div className="space-y-4">
          <SystemPanel title="Habits" right={todayKey.slice(0, 4)}>
            <HabitHeatmaps rows={[focusRow, bodyRow, questRow]} todayKey={todayKey} />
          </SystemPanel>

          <SystemPanel
            title="Body & recovery"
            right={
              <Link href="/health" className="hover:text-fg hover:underline">
                view health →
              </Link>
            }
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3">
              <Stat label="sleep" value={sleep} />
              <Stat
                label="sleep score"
                value={day.sleepQuality !== null ? `${day.sleepQuality * 20}/100` : "—"}
              />
              <Stat label="energy" value={day.energy !== null ? `${day.energy}/5` : "—"} />
              <Stat
                label="weight"
                value={day.weightKg !== null ? `${day.weightKg} kg` : "—"}
              />
              <Stat label="workout" value={`${workoutDone}/2 splits`} />
            </div>
            <div className="border-t border-line px-4 py-2 text-[10px] text-muted">
              {workoutDone === 0
                ? "No split logged yet. Block A is upper body, block B is core."
                : `${workoutDone === 2 ? "Both splits cleared." : "One split left."} Log every set honestly.`}
            </div>
          </SystemPanel>

          <SystemPanel title="Shadow agents" right="buidl">
            <div className="px-4 py-3 text-[11px] text-muted">
              Agents dispatch from the 21:00 slot and run while you sleep.{" "}
              <Link href="/buidl" className="text-system hover:underline">
                open lanes →
              </Link>
            </div>
          </SystemPanel>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[8.5px] tracking-wide text-muted/80 lowercase">{label}</div>
      <div className="mt-0.5 text-[11px] tabular-nums text-fg">{value}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] text-muted lowercase">{label}</div>
      <div className="mt-0.5 text-[14px] tabular-nums text-fg">{value}</div>
    </div>
  );
}
