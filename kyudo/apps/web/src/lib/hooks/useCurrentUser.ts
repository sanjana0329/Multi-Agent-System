"use client";

/** Who is signed in. In mock mode always the demo professor. */
import { useEffect, useState } from "react";
import { getCurrentUser } from "@/lib/api";
import type { CurrentUser } from "@/lib/contracts";

export type AccountStatus = "loading" | "signed-in" | "signed-out" | "error";

export interface CurrentUserState {
  /** The person, once known and signed in. */
  user: CurrentUser | null;
  status: AccountStatus;
}

export function useCurrentUser(): CurrentUserState {
  const [state, setState] = useState<CurrentUserState>({ user: null, status: "loading" });

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((user) => {
        if (active) setState({ user, status: user ? "signed-in" : "signed-out" });
      })
      .catch(() => {
        if (active) setState({ user: null, status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
