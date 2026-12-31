// Owner: M01 Shiv
/**
 * One small line drawing per agent, as on the Pitch 2 slides: a target for the Coordinator
 * (Kyudo is Japanese archery), a magnifier for Research, a branch for Project and so on.
 * Always decoration next to the agent's written name, so screen readers skip it.
 */
import type { JSX, ReactNode } from "react";
import type { RunAgentName } from "@/lib/contracts";

export interface AgentIconProps {
  agent: RunAgentName | (string & {});
  className?: string;
}

const DRAWINGS: Record<RunAgentName, ReactNode> = {
  coordinator: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
    </>
  ),
  research: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
  project: (
    <>
      <circle cx="7" cy="5.5" r="2" />
      <circle cx="7" cy="18.5" r="2" />
      <circle cx="17" cy="7.5" r="2" />
      <path d="M7 7.5v9M17 9.5v1a4 4 0 0 1-4 4H9.5A2.5 2.5 0 0 0 7 17" />
    </>
  ),
  teaching: (
    <>
      <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z" />
      <path d="M12 6.5V19" />
    </>
  ),
  student: (
    <>
      <path d="M2.5 9.5L12 5l9.5 4.5L12 14z" />
      <path d="M6.5 11.5v4c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4M21.5 9.5v5" />
    </>
  ),
  meeting: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
      <circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  communication: (
    <>
      <rect x="3.5" y="6" width="17" height="12.5" rx="2.5" />
      <path d="M4.5 7.5l7.5 6 7.5-6" />
    </>
  ),
  paper_journey: (
    <>
      <path d="M20.5 3.5L3.5 10.5l6.5 3 3 6.5z" />
      <path d="M10 13.5l4-4" />
    </>
  ),
  evidence: (
    <>
      <path d="M12 3.5L5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </>
  ),
};

/** For an agent added later: a quiet rounded square with a dot. */
const UNKNOWN: ReactNode = (
  <>
    <rect x="5" y="5" width="14" height="14" rx="4" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </>
);

function isKnown(agent: string): agent is RunAgentName {
  return Object.hasOwn(DRAWINGS, agent);
}

export function AgentIcon({ agent, className }: AgentIconProps): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {isKnown(agent) ? DRAWINGS[agent] : UNKNOWN}
    </svg>
  );
}
