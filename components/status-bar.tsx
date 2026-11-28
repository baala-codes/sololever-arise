"use client";

import { motion } from "framer-motion";

export function StatusBar({
  handle,
  level,
  rank,
  into,
  needed,
  streak,
  xpToday,
  focusMin,
  workTarget,
}: {
  handle: string;
  level: number;
  rank: string;
  into: number;
  needed: number;
  streak: number;
  xpToday: number;
  focusMin: number;
  workTarget: number;
}) {
  const ratio = Math.max(0, Math.min(1, needed > 0 ? into / needed : 0));
  const workRatio = Math.max(0, Math.min(1, workTarget > 0 ? focusMin / workTarget : 0));

  return (
    <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div className="flex items-baseline gap-2">
        <span className="label">lv</span>
        <span className="text-2xl leading-none font-semibold tabular-nums text-fg">
          {String(level).padStart(2, "0")}
        </span>
        <span className="ml-1 rounded-[2px] border border-line bg-panel2 px-1.5 py-0.5 text-[11px] font-semibold text-system">
          {rank}
        </span>
      </div>

      <div className="min-w-[150px] flex-1">
        <div className="flex items-baseline justify-between text-[10px] text-muted">
          <span>
            {handle} · xp to next level
          </span>
          <span className="tabular-nums">
            {into} / {needed}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line/80">
          <motion.div
            className="h-full origin-left rounded-full bg-system"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: ratio }}
            transition={{ type: "spring", stiffness: 180, damping: 24 }}
            style={{ width: "100%" }}
          />
        </div>
      </div>

      <div className="flex items-center gap-6 text-[11px]">
        <div className="text-right">
          <div className="label">today</div>
          <div className="tabular-nums text-ok">+{xpToday} xp</div>
        </div>
        <div className="text-right">
          <div className="label">streak</div>
          <div className="tabular-nums text-amber">{streak}d</div>
        </div>
        <div className="text-right">
          <div className="label">focus</div>
          <div className="tabular-nums">
            {focusMin}
            <span className="text-muted">/{workTarget}m</span>
          </div>
        </div>
        <div className="hidden text-right sm:block">
          <div className="label">work</div>
          <div className="tabular-nums">{Math.round(workRatio * 100)}%</div>
        </div>
      </div>
    </div>
  );
}
