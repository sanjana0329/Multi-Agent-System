"use client";
/**
 * Sign-in form as on the board: e-mail and password in white boxes, the full-width ink button.
 * Enter signs in. A refusal is shown as the server words it;
 * the e-mail stays, the password empties and gets the focus for the next try.
 */
import { type FormEvent, type JSX, useEffect, useId, useRef, useState } from "react";
import { BUTTON } from "@/components/inbox/ReviewCard";
import { ErrorState } from "@/components/ui/states";

const NOT_SIGNED_IN = "Signing in did not work. Please try again.";

/** The board's field: a white box with a hairline, radius 10. */
const FIELD =
  "block min-h-12 w-full rounded-[10px] border border-line bg-card px-3.5 text-base text-graphite transition-colors hover:border-faint focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 disabled:opacity-60";
const LABEL = "block text-sm text-muted";

export interface LoginFormProps {
  /** Signs in; rejects with a plain-language Error when the server refuses. */
  onSubmit: (email: string, password: string) => Promise<void>;
}

export function LoginForm({ onSubmit }: LoginFormProps): JSX.Element {
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const ready = email.trim() !== "" && password !== "" && !pending;

  useEffect(() => emailBox.current?.focus(), []);

  /** After a refusal the form unlocks; focus moves only once the field is enabled again. */
  useEffect(() => {
    if (error && !pending) passwordBox.current?.focus();
  }, [error, pending]);

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!ready) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(email.trim(), password);
    } catch (failure: unknown) {
      setError(failure instanceof Error && failure.message ? failure.message : NOT_SIGNED_IN);
      setPassword("");
      setPending(false);
    }
  }

  return (
    <form aria-label="Sign in" aria-busy={pending} onSubmit={(event) => void send(event)} noValidate>
      <label htmlFor={`${id}-email`} className={LABEL}>
        E-mail
      </label>
      <input
        id={`${id}-email`}
        ref={emailBox}
        type="email"
        autoComplete="username"
        spellCheck={false}
        value={email}
        disabled={pending}
        onChange={(event) => setEmail(event.target.value)}
        className={`${FIELD} mt-1.5`}
      />

      <div className="mt-[1.125rem] flex items-end justify-between">
        <label htmlFor={`${id}-password`} className={`${LABEL} pb-1.5`}>
          Password
        </label>
        <button
          type="button"
          aria-controls={`${id}-password`}
          onClick={() => setVisible((shown) => !shown)}
          className="min-h-11 px-1 text-sm text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
        >
          {visible ? "Hide password" : "Show password"}
        </button>
      </div>
      <input
        id={`${id}-password`}
        ref={passwordBox}
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        value={password}
        disabled={pending}
        onChange={(event) => setPassword(event.target.value)}
        className={FIELD}
      />

      {error ? (
        <div className="mt-5">
          <ErrorState message={error} />
        </div>
      ) : null}

      <button type="submit" disabled={!ready} className={`${BUTTON} mt-[1.875rem] w-full`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
