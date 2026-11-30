import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { gateEnabled, safeNext } from "@/lib/auth";

export const metadata = { title: "ARISE — access" };

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <div className="font-brand text-base font-semibold tracking-[0.28em] text-fg">ARISE</div>
      <div className="label mt-1">system · access gate</div>
      <Suspense fallback={<div className="panel mt-4 h-40 animate-pulse" />}>
        <Gate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Gate({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;

  return (
    <>
      <p className="mt-4 text-[12px] leading-relaxed text-muted">
        {gateEnabled()
          ? "[ SYSTEM ] This instance is password protected. Enter the shared password to continue."
          : "[ SYSTEM ] No APP_PASSWORD is configured — access is already open."}
      </p>
      <LoginForm next={safeNext(next)} />
    </>
  );
}
