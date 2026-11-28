"use client";

import { useState, useTransition } from "react";
import { toggleDailyUpdate } from "@/app/actions/checkin";
import {
  DM_CHANNELS,
  MAILBOXES,
  PODCASTS,
  PRACTICE,
  isChecked,
  type DailyUpdates,
  type UpdateField,
} from "@/lib/checkin";

function Tick({
  field,
  label,
  checked,
  onToggle,
}: {
  field: UpdateField;
  label: string;
  checked: boolean;
  onToggle: (field: UpdateField) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onToggle(field)}
      className={`group inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[11.5px] transition-colors ${
        checked
          ? "border-system/60 bg-system/10 text-system"
          : "border-line/70 bg-panel/40 text-muted hover:border-line2 hover:text-fg"
      }`}
    >
      <span
        aria-hidden
        className={`grid size-3.5 shrink-0 place-items-center rounded-[2px] border text-[9px] leading-none ${
          checked
            ? "border-system bg-system text-white"
            : "border-line2 text-transparent group-hover:border-muted"
        }`}
      >
        ✓
      </span>
      <span className="leading-none">{label}</span>
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 px-5 py-3">
      <span className="w-12 shrink-0 pt-1.5 text-[10px] uppercase tracking-[0.12em] text-muted/80">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

export function UpdatesForm({ updates }: { updates: DailyUpdates }) {
  const [items, setItems] = useState(updates);
  const [, startTransition] = useTransition();

  function toggle(field: UpdateField) {
    setItems((prev) => {
      if (field.startsWith("dm_")) {
        return { ...prev, dm: { ...prev.dm, [field.slice(3)]: !isChecked(prev, field) } };
      }
      if (field.startsWith("mail_")) {
        return { ...prev, mail: { ...prev.mail, [field.slice(5)]: !isChecked(prev, field) } };
      }
      return { ...prev, [field]: !isChecked(prev, field) };
    });
    startTransition(async () => {
      await toggleDailyUpdate(field);
    });
  }

  const fields: UpdateField[] = [
    ...DM_CHANNELS.map((c) => `dm_${c.key}` as UpdateField),
    ...MAILBOXES.map((m) => `mail_${m.key}` as UpdateField),
    ...PRACTICE.map((p) => p.key),
  ];
  const total = fields.length;
  const done = fields.filter((f) => isChecked(items, f)).length;

  return (
    <section className="panel overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-shadow" />
          <h2 className="truncate text-[13px] font-medium text-fg"># check-in daily</h2>
        </div>
        <div className="shrink-0 text-[10.5px] tabular-nums text-muted">
          {done} / {total} ticked
        </div>
      </header>

      <div className="divide-y divide-line/50">
        <Row label="dm">
          {DM_CHANNELS.map((c) => {
            const field = `dm_${c.key}` as UpdateField;
            return (
              <Tick
                key={field}
                field={field}
                label={c.key}
                checked={isChecked(items, field)}
                onToggle={toggle}
              />
            );
          })}
        </Row>

        <Row label="mail">
          {MAILBOXES.map((m) => {
            const field = `mail_${m.key}` as UpdateField;
            return (
              <Tick
                key={field}
                field={field}
                label={m.key}
                checked={isChecked(items, field)}
                onToggle={toggle}
              />
            );
          })}
        </Row>

        <Row label="media">
          {PRACTICE.map((p) => {
            const label = p.key === "cryptoPodcast" ? "crypto_podcast" : p.key;
            return (
              <Tick
                key={p.key}
                field={p.key}
                label={label}
                checked={isChecked(items, p.key)}
                onToggle={toggle}
              />
            );
          })}
          <span className="text-[10.5px] text-muted/70">
            &#123; {PODCASTS.join(" ")} &#125;
          </span>
        </Row>
      </div>

      <footer className="border-t border-line px-5 py-2 text-[10px] text-muted/60">
        tap an item to tick it · saved automatically
      </footer>
    </section>
  );
}
