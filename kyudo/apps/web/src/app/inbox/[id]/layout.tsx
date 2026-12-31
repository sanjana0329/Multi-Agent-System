/**
 * Gives the draft review its tab title ("Inbox · Kyudo"), so the page itself can be a client
 * component with buttons (client components cannot export metadata).
 */
import type { Metadata } from "next";
import type { JSX } from "react";

export const metadata: Metadata = { title: "Inbox" };

export default function InboxDraftLayout({ children }: LayoutProps<"/inbox/[id]">): JSX.Element {
  return <>{children}</>;
}
