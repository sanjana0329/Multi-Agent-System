"use client";

/** The people of the signed-in group, for `personName()`. In mock mode the demo group. */
import { useEffect, useState } from "react";
import { listPeople } from "@/lib/api";
import type { Person } from "@/lib/contracts";

export interface PeopleState {
  /** Everyone in the group; empty until loaded (screens then show ids as they are). */
  people: Person[];
  status: "loading" | "ready" | "error";
}

export function usePeople(): PeopleState {
  const [state, setState] = useState<PeopleState>({ people: [], status: "loading" });

  useEffect(() => {
    let active = true;
    listPeople()
      .then((people) => {
        if (active) setState({ people, status: "ready" });
      })
      .catch(() => {
        if (active) setState({ people: [], status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
