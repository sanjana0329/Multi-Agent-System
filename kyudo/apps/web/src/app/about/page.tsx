/** /about: legal notice, privacy and the Planspiel disclaimer, set as on the design board. */
import type { Metadata } from "next";
import type { JSX } from "react";

export const metadata: Metadata = { title: "Legal notice and privacy" };

const PROJECT_URL = "https://gitlab.hrz.tu-chemnitz.de/vsr/edu/planspiel/ws2627/9bow-tech";

export default function AboutPage(): JSX.Element {
  return (
    <main className="w-full max-w-[68.75rem] px-5 pt-10 pb-20 text-base text-graphite sm:px-10 sm:pt-[3.75rem] lg:pl-[13.75rem]">
      <h1 className="font-heading text-[2.25rem] leading-[1.15] font-semibold text-ink sm:text-[2.75rem]">
        Legal notice and privacy
      </h1>

      <section aria-labelledby="project" className="mt-[2.125rem] max-w-[68ch] space-y-2.5">
        <h2 id="project" className="font-heading text-[1.375rem] font-semibold text-ink">
          A student project
        </h2>
        <p>
          Kyudo is built by the team 9Bow Tech in the Planspiel Web Engineering at TU Chemnitz, winter term 2026/27. It
          is a teaching project, not a commercial offer. The people, e-mail addresses and issues in the demo are
          invented.
        </p>
        <p>
          Contact the team through the{" "}
          <a
            href={PROJECT_URL}
            className="text-ink underline decoration-ink/40 decoration-1 underline-offset-4 hover:decoration-ink"
          >
            project on the TU Chemnitz GitLab
          </a>
          .
        </p>
      </section>

      <section aria-labelledby="ai" className="mt-[2.125rem] max-w-[68ch] space-y-2.5">
        <h2 id="ai" className="font-heading text-[1.375rem] font-semibold text-ink">
          An AI system
        </h2>
        <p>
          Kyudo uses large language models: the GWDG&apos;s SAIA service and, at agreed times, the research group&apos;s
          own server. Before any text reaches a model, names, e-mail addresses and matriculation numbers are replaced
          with placeholders.
        </p>
        <p>
          Every statement in a draft links to its source. Lines without a source are removed and listed. E-mails are
          sent only after a person approves them.
        </p>
      </section>

      <section aria-labelledby="data" className="mt-[2.125rem] max-w-[68ch] space-y-2.5">
        <h2 id="data" className="font-heading text-[1.375rem] font-semibold text-ink">
          What Kyudo stores
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Your account: e-mail address, display name and a hashed password.</li>
          <li>Your runs: the goal, what each agent found with its source, the draft and your decisions.</li>
          <li>Usage counts of the language models (time, model, success), never the text sent to them.</li>
          <li>Access tokens for connected sources, encrypted and read-only.</li>
        </ul>
        <p>
          Kyudo uses only the cookie needed to keep you signed in. Items sent from the audience page carry no names.
        </p>
      </section>
    </main>
  );
}
