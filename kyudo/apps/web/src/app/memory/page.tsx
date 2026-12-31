"use client";

// Owner: M01 Shiv
/**
 * /memory, from the top bar: opens the shared memory of the newest run. Without any run yet it
 * says so and offers to start one.
 */
import { useRouter } from "next/navigation";
import { type JSX, useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { ApiError, listRuns } from "@/lib/api";

type Found = { kind: "loading" } | { kind: "none" } | { kind: "error"; message: string };

export default function LatestMemoryPage(): JSX.Element {
  const router = useRouter();
  const [found, setFound] = useState<Found>({ kind: "loading" });

  const load = useCallback(() => {
    listRuns()
      .then((runs) => {
        const newest = [...runs].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
        if (newest) router.replace(`/memory/${encodeURIComponent(newest.id)}`);
        else setFound({ kind: "none" });
      })
      .catch((error: unknown) =>
        setFound({
          kind: "error",
          message: error instanceof ApiError ? error.message : "The runs could not be loaded. Please try again.",
        }),
      );
  }, [router]);
  useEffect(load, [load]);

  return (
    <main className="w-full flex-1 px-5 pt-5 sm:px-10">
      <h1 className="ky-display text-[2.125rem] text-ink">Shared memory</h1>
      <div className="mt-10 max-w-2xl">
        {found.kind === "loading" ? <LoadingState label="Opening the newest run's memory" rows={2} /> : null}
        {found.kind === "none" ? (
          <EmptyState title="No runs yet" action={{ href: "/goal", label: "Start a new goal" }}>
            Every run keeps what its agents found here, each fact with its source.
          </EmptyState>
        ) : null}
        {found.kind === "error" ? (
          <ErrorState
            message={found.message}
            onRetry={() => {
              setFound({ kind: "loading" });
              load();
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
