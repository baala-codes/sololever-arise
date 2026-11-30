"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/app/actions/auth";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(login, {
    error: null,
  });

  return (
    <form action={formAction} className="panel mt-4 space-y-3 px-5 py-5">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="password" className="label">
          password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          className="mt-1.5 w-full rounded-[8px] border border-line bg-panel2/60 px-3 py-2 text-[14px] text-fg outline-none focus:border-system"
        />
      </div>
      {state.error ? <p className="text-[11px] text-danger">{state.error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-[8px] border border-line bg-panel2/80 px-3 py-2 text-[13px] font-semibold text-fg disabled:opacity-50"
      >
        {pending ? "checking…" : "enter"}
      </button>
    </form>
  );
}
