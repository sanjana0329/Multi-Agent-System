"use client";
// Owner: M01 Shiv
/**
 * A GitLab issue Kyudo proposes for the demo project: approve, edit or reject it.
 * It is created in GitLab only after the whole review is confirmed.
 */
import type { JSX } from "react";
import type { Decision, IssueDraft } from "@/lib/contracts";
import { formatDay } from "@/lib/format";
import { ReviewCard } from "./ReviewCard";

/** A Markdown link "[label](https://…)". */
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

export interface IssueDraftCardProps {
  draft: IssueDraft;
  /** Footnote numbers of the sources behind it. */
  footnotes?: string[];
  onDecide: (decision: Decision) => void;
}

/** The description as people read it: Markdown links shown by their label only. */
export function readableDescription(markdown: string): string {
  return markdown.replace(MARKDOWN_LINK, "$1");
}

export function IssueDraftCard(props: IssueDraftCardProps): JSX.Element {
  const { id, title, description, due } = props.draft;
  return (
    <ReviewCard
      id={id}
      eyebrow={due ? `New GitLab issue · due ${formatDay(due)}` : "New GitLab issue"}
      title={title}
      text={description}
      textLabel="Issue description"
      renderText={readableDescription}
      rejectedWords="Rejected · will not be created"
      footnotes={props.footnotes}
      onDecide={props.onDecide}
    />
  );
}
