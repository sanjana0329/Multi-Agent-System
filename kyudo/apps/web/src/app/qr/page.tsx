"use client";
// Owner: M07 Anisha · Phase 2
/**
 * /qr: the public audience page.
 * On a phone it shows one field to add an agenda item; with ?view=poster it is the
 * projector poster with the QR code and the places left, refreshed every few seconds.
 */
import { useSearchParams } from "next/navigation";
import { type JSX, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AudienceForm } from "@/components/qr/AudienceForm";
import { QrPoster } from "@/components/qr/QrPoster";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { ApiError, getQrStatus, submitQrItem } from "@/lib/api";
import type { QrStatus } from "@/lib/contracts";

/** How often the projector poster asks for the places left. */
const POSTER_REFRESH_MS = 5000;

type Loaded = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; status: QrStatus };

/** Plain words for a failed status request. */
function failureMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "The board could not be loaded. Please try again.";
}

/** Reads the intake status once, or every `refreshMs` when given; keeps the last good value on a failed refresh. */
function useQrStatus(refreshMs?: number): { loaded: Loaded; retry: () => void } {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true; // answers that arrive after the page closed are ignored
    const load = (): void => {
      getQrStatus().then(
        (status) => {
          if (active) setLoaded({ kind: "ready", status });
        },
        (error: unknown) => {
          if (active) {
            setLoaded((previous) =>
              previous.kind === "ready" ? previous : { kind: "error", message: failureMessage(error) },
            );
          }
        },
      );
    };
    load();
    const timer = refreshMs === undefined ? undefined : setInterval(load, refreshMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshMs, attempt]);

  const retry = useCallback(() => {
    setLoaded({ kind: "loading" });
    setAttempt((count) => count + 1);
  }, []);

  return { loaded, retry };
}

/** The browser's address never changes while the page is open, so there is nothing to subscribe to. */
function noSubscription(): () => void {
  return () => undefined;
}

/** This site's own /qr address: null while rendering on the server, known in the browser. */
function useAudienceUrl(): string | null {
  return useSyncExternalStore(
    noSubscription,
    () => `${window.location.origin}/qr`,
    () => null,
  );
}

/** Phone view, as on the design board: what the topic is for, one line, one button. */
function AudienceView(): JSX.Element {
  const { loaded, retry } = useQrStatus();
  return (
    <main className="mx-auto w-full max-w-xl px-5 pt-7 pb-14 sm:px-8 sm:pt-14">
      <p className="text-sm text-muted sm:text-base">Thursday&apos;s group meeting</p>
      <h1 className="mt-1.5 font-heading text-[1.875rem] leading-tight font-semibold text-ink sm:text-[2.5rem]">
        Add a topic
      </h1>
      <p className="mt-3 text-base text-graphite">One line is enough. Kyudo checks it before it goes on the agenda.</p>
      <div className="mt-8">
        {loaded.kind === "loading" ? <LoadingState label="Opening the board" rows={2} /> : null}
        {loaded.kind === "error" ? <ErrorState message={loaded.message} onRetry={retry} /> : null}
        {loaded.kind === "ready" && !loaded.status.open ? (
          <EmptyState title="Audience items are switched off right now.">
            The presenter opens the board during the live demo. Scan the code again then.
          </EmptyState>
        ) : null}
        {loaded.kind === "ready" && loaded.status.open && loaded.status.remaining <= 0 ? (
          <EmptyState title="Thanks – the board is full for this demo.">
            Watch the projector: the group goes through the items in a moment.
          </EmptyState>
        ) : null}
        {loaded.kind === "ready" && loaded.status.open && loaded.status.remaining > 0 ? (
          <AudienceForm onSubmit={submitQrItem} remaining={loaded.status.remaining} />
        ) : null}
      </div>
    </main>
  );
}

/** Projector view: a page of its own, the QR code on its card, the places left kept current. */
function PosterView(): JSX.Element {
  const { loaded, retry } = useQrStatus(POSTER_REFRESH_MS);
  const url = useAudienceUrl();
  if (loaded.kind === "ready" && loaded.status.open && url !== null) {
    return (
      <main data-bare-page>
        <QrPoster url={url} remaining={loaded.status.remaining} />
      </main>
    );
  }
  return (
    <main data-bare-page className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-10">
      <h1 className="font-heading text-[2.5rem] leading-tight font-semibold text-ink">
        Add a topic to Thursday&apos;s meeting
      </h1>
      <div className="mt-8">
        {loaded.kind === "error" ? <ErrorState message={loaded.message} onRetry={retry} /> : null}
        {loaded.kind === "loading" || (loaded.kind === "ready" && loaded.status.open) ? (
          <LoadingState label="Loading the QR code" rows={1} />
        ) : null}
        {loaded.kind === "ready" && !loaded.status.open ? (
          <EmptyState title="Audience items are switched off right now.">
            The QR code appears here as soon as the presenter opens the board.
          </EmptyState>
        ) : null}
      </div>
    </main>
  );
}

/** Chooses the view from the address: ?view=poster for the projector, the form otherwise. */
function QrViews(): JSX.Element {
  const poster = useSearchParams().get("view") === "poster";
  return poster ? <PosterView /> : <AudienceView />;
}

export default function QrPage(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <QrViews />
    </Suspense>
  );
}
