// Owner: M06 Savita · Phase 3 (the notebook draft sheet: M01 Shiv)
"use client";

/**
 * /inbox/[id]: the person decides. The draft opens as a notebook sheet (see DraftReview): the
 * agenda with "Why is this here?" beside every line, each e-mail and GitLab issue on its own tab,
 * then one confirmation. Until that confirmation every decision can still change, and nothing is
 * sent.
 */
import { useParams, useSearchParams } from "next/navigation";
import { type JSX, Suspense, useCallback, useEffect, useState } from "react";
import { DraftReview } from "@/components/inbox/DraftReview";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { ApiError, getDraft, getRun } from "@/lib/api";
import type { Draft, RunDetail } from "@/lib/contracts";

type Loaded =
  { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; draft: Draft; detail: RunDetail | null };

/** The page frame. The run id is only known in the browser, so the content waits inside Suspense. */
export default function InboxPage(): JSX.Element {
  return (
    <main>
      <h1 className="sr-only">Review the draft</h1>
      <Suspense fallback={<Waiting />}>
        <InboxContent />
      </Suspense>
    </main>
  );
}

function Waiting(): JSX.Element {
  return (
    <div className="px-5 pt-[1.875rem] sm:px-10 lg:pl-[7.5rem]">
      <LoadingState label="Loading the draft" rows={2} />
    </div>
  );
}

/** Reads the run id (and the draft to open first) from the address and loads the draft. */
function InboxContent(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const item = useSearchParams()?.get("item") ?? null;
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });

  const load = useCallback(() => {
    Promise.all([getDraft(id), getRun(id).catch(() => null)])
      .then(([draft, detail]) => setLoaded({ kind: "ready", draft, detail }))
      .catch((error: unknown) =>
        setLoaded({
          kind: "error",
          message: error instanceof ApiError ? error.message : "This draft could not be loaded. Please try again.",
        }),
      );
  }, [id]);

  useEffect(load, [load]);

  if (loaded.kind === "loading") return <Waiting />;
  if (loaded.kind === "error") {
    return (
      <div className="px-5 pt-[1.875rem] sm:px-10 lg:pl-[7.5rem]">
        <ErrorState
          message={loaded.message}
          onRetry={() => {
            setLoaded({ kind: "loading" });
            load();
          }}
        />
      </div>
    );
  }
  return (
    <DraftReview
      runId={id}
      draft={loaded.draft}
      run={loaded.detail?.run ?? null}
      plan={loaded.detail?.plan ?? null}
      initialTab={item}
    />
  );
}
