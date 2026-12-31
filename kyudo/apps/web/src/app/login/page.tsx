"use client";
/**
 * /login: invite-only sign-in, as on the design board. A page of its own, without top bar and
 * footer: on the left the name in large serif, what Kyudo is, the 3D robot and Kyudo's two rules;
 * on the right the form. Afterwards the person returns to the page they wanted (`?next=`, only
 * paths inside Kyudo) with a full load, so the header shows who is in.
 */
import Link from "next/link";
import { type JSX, useEffect, useState } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { KyudoBot } from "@/components/brand/KyudoBot";
import { GoalRobot } from "@/components/goal/GoalRobot";
import { signIn } from "@/lib/api";
import { safeNext } from "@/lib/session";

export default function LoginPage(): JSX.Element {
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    document.title = "Sign in · Kyudo";
  }, []);

  async function signInAndReturn(email: string, password: string): Promise<void> {
    setSigningIn(true);
    try {
      await signIn(email, password);
    } catch (failure: unknown) {
      setSigningIn(false);
      throw failure;
    }
    window.location.assign(safeNext(new URLSearchParams(window.location.search).get("next")));
  }

  return (
    <main
      data-bare-page
      className="grid min-h-dvh grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,780fr)_minmax(0,660fr)]"
    >
      <section className="relative flex flex-col px-5 pt-8 pb-7 sm:px-10 sm:pt-12 lg:border-r lg:border-line lg:p-24">
        <div className="pointer-events-none absolute top-[7.5rem] right-14 hidden w-[21.875rem] lg:block">
          <GoalRobot thinking={signingIn} />
        </div>
        <KyudoBot size={48} className="lg:hidden" />
        <h1 className="relative mt-4 font-heading text-[2.75rem] leading-none font-semibold tracking-[-0.02em] text-ink lg:mt-[2.125rem] lg:text-[4.75rem]">
          Kyudo
        </h1>
        <p className="ky-aside relative mt-[1.125rem] max-w-[22ch] text-[1.125rem] leading-[1.4] text-muted sm:text-[1.25rem] lg:text-[1.5rem]">
          The research assistant of the VSR group.
        </p>
        <ul className="relative mt-auto hidden gap-2 pt-8 text-sm text-muted sm:grid">
          <li>Every fact keeps its source.</li>
          <li>Nothing is sent without your approval.</li>
        </ul>
      </section>

      <section className="border-t border-line px-5 pt-7 pb-12 sm:px-10 lg:border-t-0 lg:px-[6.875rem] lg:pt-[12.5rem]">
        <div className="max-w-[28rem] lg:max-w-none">
          <h2 className="font-heading text-[1.875rem] font-semibold text-ink">Sign in</h2>
          <div className="mt-6">
            <LoginForm onSubmit={signInAndReturn} />
          </div>
          <p className="mt-4 text-sm text-muted">No account yet? Ask the admin of your group.</p>
          <p className="mt-10 text-sm text-muted">
            <Link href="/about" className="link-draw inline-flex min-h-11 items-center text-ink">
              Legal notice and privacy
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
