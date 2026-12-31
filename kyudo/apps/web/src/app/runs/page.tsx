/** /runs: every run of the group, newest first, as a ruled table with what each one found. */
import type { Metadata } from "next";
import type { JSX } from "react";
import { RunsView } from "@/components/runs/RunsView";

export const metadata: Metadata = { title: "Runs" };

export default function RunsPage(): JSX.Element {
  return <RunsView />;
}
