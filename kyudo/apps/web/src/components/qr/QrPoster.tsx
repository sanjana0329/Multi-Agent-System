"use client";
// Owner: M07 Anisha · Phase 2 (the board's poster: M01 Shiv)
/**
 * Projector poster for the /qr page, as on the design board: on the left the logo, the request in
 * large serif, one line on what happens and the places left as a big number; on the right the QR
 * code on a white card, big enough to scan from the back of the room, and the address to type.
 */
import type { JSX } from "react";
import { QRCodeSVG } from "qrcode.react";
import { KyudoBot } from "@/components/brand/KyudoBot";

/** The address without "https://" and a trailing slash, easy to read aloud and type. */
function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** The big number and its words: "7" "places left", "1" "place left", or a calm closed note. */
function PlacesLeft({ remaining }: { remaining: number }): JSX.Element {
  return (
    <p
      role="status"
      className="mt-10 flex items-baseline gap-3.5 font-heading text-[3rem] leading-none font-semibold text-ink tabular-nums lg:mt-[3.75rem] lg:text-[4rem]"
    >
      {remaining <= 0 ? (
        <span className="text-[2rem] lg:text-[2.5rem]">The board is full</span>
      ) : (
        <>
          {remaining}{" "}
          <span className="font-sans text-[1.25rem] font-normal text-muted">
            {remaining === 1 ? "place left" : "places left"}
          </span>
        </>
      )}
    </p>
  );
}

export interface QrPosterProps {
  /** The audience page the code opens. */
  url: string;
  /** Free places left on the board. */
  remaining: number;
}

export function QrPoster(props: QrPosterProps): JSX.Element {
  const address = shortUrl(props.url);
  const full = props.remaining <= 0;
  return (
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,780fr)_minmax(0,660fr)]">
      <section className="px-5 py-10 sm:px-10 lg:p-[5.625rem]">
        <p className="flex items-center gap-2.5 font-heading text-[1.625rem] leading-none font-semibold text-ink">
          <KyudoBot size={32} />
          Kyudo
        </p>
        <h1 className="mt-12 max-w-[16ch] font-heading text-[2.75rem] leading-[1.06] font-semibold tracking-[-0.02em] text-ink lg:mt-[4.375rem] lg:text-[4rem]">
          Add a topic to Thursday&apos;s meeting
        </h1>
        <p className="mt-5 max-w-[34ch] text-[1.25rem] text-graphite">
          Scan the code with your phone and write one line. Kyudo checks every topic before it goes on the agenda.
        </p>
        <PlacesLeft remaining={props.remaining} />
      </section>
      <section
        aria-label="QR code"
        className="flex flex-col items-center border-t border-line bg-card px-5 py-10 sm:px-10 lg:border-t-0 lg:border-l lg:p-[5.625rem]"
      >
        <div className="aspect-square w-full max-w-[25rem] rounded-[18px] bg-logo-face p-[1.375rem] shadow-card">
          <QRCodeSVG
            value={props.url}
            level="M"
            marginSize={0}
            fgColor="currentColor"
            bgColor="transparent"
            role="img"
            aria-label={`QR code that opens ${address}`}
            className={`size-full text-print-ink ${full ? "opacity-25" : ""}`}
          />
        </div>
        <p className="mt-10 w-full max-w-[32rem] text-center text-base text-muted">
          No camera? Open <span className="font-medium break-all text-ink">{address}</span>
        </p>
      </section>
    </div>
  );
}
