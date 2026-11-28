import { Suspense } from "react";
import { connection } from "next/server";
import { getOrCreateDay } from "@/lib/day-service";
import { normalizeUpdates } from "@/lib/checkin";
import { UpdatesForm } from "@/components/updates-form";

export default function Page() {
  return (
    <Suspense fallback={<div className="panel h-48 animate-pulse" />}>
      <Checkin />
    </Suspense>
  );
}

async function Checkin() {
  await connection();
  const day = await getOrCreateDay();
  const updates = normalizeUpdates(day.updates);

  return (
    <div className="mx-auto max-w-3xl">
      <UpdatesForm updates={updates} />
    </div>
  );
}
