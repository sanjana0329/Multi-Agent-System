/** /inbox: every draft that waits for a decision, and what was decided before. */
import type { Metadata } from "next";
import type { JSX } from "react";
import { InboxView } from "@/components/inbox/InboxView";

export const metadata: Metadata = { title: "Inbox" };

export default function InboxIndexPage(): JSX.Element {
  return <InboxView />;
}
