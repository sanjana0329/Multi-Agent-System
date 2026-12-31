"use client";
// Owner: M06 Savita · Phase 3
/**
 * E-mail draft: read it, then approve it, edit and approve it, or reject it.
 * A decision only marks the card; nothing is sent until the whole review is confirmed.
 */
import type { JSX } from "react";
import type { Decision, EmailDraft } from "@/lib/contracts";
import { usePeople } from "@/lib/hooks/usePeople";
import { personName } from "@/lib/people";
import { ReviewCard } from "./ReviewCard";

export interface EmailDraftCardProps {
  draft: EmailDraft;
  /** Footnote numbers of the sources behind it. */
  footnotes?: string[];
  onDecide: (decision: Decision) => void;
}

export function EmailDraftCard(props: EmailDraftCardProps): JSX.Element {
  const { id, subject, to, body } = props.draft;
  const { people } = usePeople();
  return (
    <ReviewCard
      id={id}
      eyebrow={`To ${to.map((address) => personName(people, address)).join(", ")}`}
      title={subject}
      text={body}
      textLabel="E-mail text"
      rejectedWords="Rejected · will not be sent"
      footnotes={props.footnotes}
      onDecide={props.onDecide}
    />
  );
}
