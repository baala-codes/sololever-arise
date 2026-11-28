"use client";

import { useActionState, useState } from "react";
import { submitMorningCheckin, type CheckinState } from "@/app/actions/checkin";

const initial: CheckinState = {};

const FIELD =
  "mt-1 h-9 w-full rounded-[2px] border border-line bg-panel px-2.5 text-[13px] text-fg outline-none placeholder:text-muted/60 focus:border-system/70";

function Scale({
  name,
  label,
  defaultValue = 3,
}: {
  name: string;
  label: string;
  defaultValue?: number;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="label">{label}</span>
        <span className="text-[10px] tabular-nums text-system">{value}/5</span>
      </div>
      <div className="mt-1.5 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setValue(n)}
            aria-pressed={value === n}
            className={`h-8 flex-1 rounded-[2px] border text-[11px] tabular-nums transition-colors ${
              value === n
                ? "border-system bg-system text-white"
                : "border-line bg-panel/70 text-muted hover:border-line2"
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

export function CheckinForm({ defaultSleep }: { defaultSleep: number }) {
  const [state, action, pending] = useActionState(submitMorningCheckin, initial);

  return (
    <form action={action} className="space-y-4 px-4 py-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Sleep hours</span>
          <input
            name="sleepHours"
            type="number"
            step="0.25"
            min={0}
            max={16}
            defaultValue={defaultSleep}
            required
            className={FIELD}
          />
        </label>
        <label className="block">
          <span className="label">Weight kg (optional)</span>
          <input
            name="weightKg"
            type="number"
            step="0.1"
            placeholder="—"
            className={FIELD}
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Scale name="sleepQuality" label="Sleep quality" />
        <Scale name="energy" label="Energy" />
        <Scale name="mood" label="Mood" />
      </div>

      <label className="block">
        <span className="label">Today&apos;s focus target</span>
        <input
          name="focusTarget"
          required
          minLength={3}
          maxLength={200}
          placeholder="One sentence. The single thing that matters today."
          className={FIELD}
        />
      </label>

      <fieldset>
        <legend className="label">Load</legend>
        <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
          {(
            [
              ["MINIMUM", "6h · streak safe"],
              ["STANDARD", "11h · default"],
              ["SPRINT", "13h+ · deadline"],
            ] as const
          ).map(([value, hint], i) => (
            <label
              key={value}
              className="cursor-pointer rounded-[2px] border border-line bg-panel/70 px-2.5 py-2 text-[11px] text-muted transition-colors has-[:checked]:border-system has-[:checked]:bg-system/10 has-[:checked]:text-system"
            >
              <input
                type="radio"
                name="load"
                value={value}
                defaultChecked={i === 1}
                className="sr-only"
              />
              <div className="font-medium tracking-[0.1em]">{value}</div>
              <div className="text-[9.5px] text-muted">{hint}</div>
            </label>
          ))}
        </div>
      </fieldset>

      {state.error ? (
        <p className="rounded-[2px] border border-danger/40 bg-danger/10 px-2 py-1.5 text-[11px] text-danger">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[2px] bg-system px-4 py-2.5 text-[12px] font-medium tracking-[0.08em] text-white transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Accepting…" : "Accept daily quest"}
      </button>
    </form>
  );
}
