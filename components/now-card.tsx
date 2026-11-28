import Link from "next/link";
import { startSession } from "@/app/actions/session";
import { SystemPanel } from "@/components/system-panel";
import { minutesToLabel, TYPE_COLOR, TYPE_LABEL, type BlockType } from "@/lib/timetable";

export type CardBlock = {
  id: string;
  title: string;
  subtitle: string | null;
  startMin: number;
  endMin: number;
  type: BlockType;
  slotProfile: string;
  doneAt: Date | null;
};

export function NowCard({
  block,
  next,
  minutesNow,
  activeSessionId,
  focusTarget,
  load,
}: {
  block: CardBlock | null;
  next: CardBlock | null;
  minutesNow: number;
  activeSessionId: string | null;
  focusTarget: string | null;
  load: string;
}) {
  if (!block) {
    return (
      <SystemPanel title="Right now" accent={TYPE_COLOR.SLEEP}>
        <div className="px-4 py-8 text-center text-xs text-muted">
          Nothing scheduled at {minutesToLabel(minutesNow)}.
          <br />
          <Link href="/timetable" className="mt-2 inline-block text-system hover:underline">
            open the timetable →
          </Link>
          {next ? (
            <p className="mt-3 text-[11px] text-fg/70">
              Next: {minutesToLabel(next.startMin)} · {next.title}
            </p>
          ) : null}
        </div>
      </SystemPanel>
    );
  }

  const total = Math.max(1, block.endMin - block.startMin);
  const elapsed = Math.min(total, Math.max(0, minutesNow - block.startMin));
  const pct = Math.round((elapsed / total) * 100);
  const remaining = Math.max(0, block.endMin - minutesNow);
  const runnable = block.slotProfile !== "NONE";

  async function start() {
    "use server";
    if (!block) return;
    await startSession(block.id);
  }

  return (
    <SystemPanel
      title="Right now"
      accent={TYPE_COLOR[block.type]}
      right={TYPE_LABEL[block.type]}
    >
      <div className="px-4 pt-3 pb-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] tabular-nums text-muted">
            {minutesToLabel(block.startMin)}–{minutesToLabel(block.endMin)}
          </span>
          <span className="text-[10px] text-muted">
            {remaining}m left · {load} load
          </span>
        </div>

        <h3 className="mt-1 text-[19px] leading-tight font-semibold text-fg">{block.title}</h3>
        {block.subtitle ? <p className="mt-1 text-xs text-muted">{block.subtitle}</p> : null}

        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-line/80">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: TYPE_COLOR[block.type] }} />
        </div>

        {focusTarget ? (
          <p className="mt-3 border-l-2 border-line2 pl-2 text-[11px] text-fg/80">
            <span className="text-muted">focus: </span>
            {focusTarget}
          </p>
        ) : null}

        <div className="mt-4 flex items-stretch gap-2">
          {activeSessionId ? (
            <Link
              href={`/focus/${activeSessionId}`}
              className="flex-1 rounded-[2px] bg-system px-3 py-2 text-center text-[12px] font-medium text-white transition-opacity hover:opacity-90"
            >
              Resume session →
            </Link>
          ) : runnable ? (
            <form action={start} className="flex-1">
              <button
                type="submit"
                className="w-full rounded-[2px] bg-system px-3 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90"
              >
                Start session ▶
              </button>
            </form>
          ) : (
            <div className="flex-1 rounded-[2px] border border-line px-3 py-2 text-center text-[11px] text-muted">
              No timer — ritual block
            </div>
          )}
          <Link
            href="/focus"
            className="rounded-[2px] border border-line px-3 py-2 text-[11px] text-muted transition-colors hover:text-fg"
          >
            All slots
          </Link>
        </div>

        {next ? (
          <div className="mt-3 flex items-center gap-2 border-t border-line pt-2 text-[11px] text-muted">
            <span>Next</span>
            <span className="tabular-nums">{minutesToLabel(next.startMin)}</span>
            <span className="truncate text-fg/70">{next.title}</span>
          </div>
        ) : null}
      </div>
    </SystemPanel>
  );
}
