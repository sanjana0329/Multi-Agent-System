// Owner: M01 Shiv
/**
 * Each agent's own muted hue (tokens --ky-agent-*), so people can follow one agent through the
 * plan, its card, the live stage and the shared memory. Always shown next to the agent's icon
 * and name, never as the only signal. Class names are written out whole for Tailwind.
 */
import type { RunAgentName } from "@/lib/contracts";

export interface AgentHue {
  /** Text and icon colour. */
  text: string;
  /** A soft fill behind the icon. */
  soft: string;
  /** A solid fill, for small dots and bars. */
  solid: string;
  /** A faint wash (9 %), behind an agent window's title bar. */
  wash: string;
  /** The fill of an SVG shape (lanes on the run's time axis). */
  fill: string;
  /** The CSS token, for drawings that cannot use classes (3D). */
  token: string;
}

const HUES: Record<RunAgentName, AgentHue> = {
  coordinator: {
    text: "text-agent-coordinator",
    soft: "bg-agent-coordinator/14",
    solid: "bg-agent-coordinator",
    wash: "bg-agent-coordinator/9",
    fill: "fill-agent-coordinator",
    token: "--ky-agent-coordinator",
  },
  project: {
    text: "text-agent-project",
    soft: "bg-agent-project/14",
    solid: "bg-agent-project",
    wash: "bg-agent-project/9",
    fill: "fill-agent-project",
    token: "--ky-agent-project",
  },
  research: {
    text: "text-agent-research",
    soft: "bg-agent-research/14",
    solid: "bg-agent-research",
    wash: "bg-agent-research/9",
    fill: "fill-agent-research",
    token: "--ky-agent-research",
  },
  teaching: {
    text: "text-agent-teaching",
    soft: "bg-agent-teaching/16",
    solid: "bg-agent-teaching",
    wash: "bg-agent-teaching/9",
    fill: "fill-agent-teaching",
    token: "--ky-agent-teaching",
  },
  student: {
    text: "text-agent-student",
    soft: "bg-agent-student/16",
    solid: "bg-agent-student",
    wash: "bg-agent-student/9",
    fill: "fill-agent-student",
    token: "--ky-agent-student",
  },
  meeting: {
    text: "text-agent-meeting",
    soft: "bg-agent-meeting/14",
    solid: "bg-agent-meeting",
    wash: "bg-agent-meeting/9",
    fill: "fill-agent-meeting",
    token: "--ky-agent-meeting",
  },
  communication: {
    text: "text-agent-communication",
    soft: "bg-agent-communication/14",
    solid: "bg-agent-communication",
    wash: "bg-agent-communication/9",
    fill: "fill-agent-communication",
    token: "--ky-agent-communication",
  },
  paper_journey: {
    text: "text-agent-research",
    soft: "bg-agent-research/14",
    solid: "bg-agent-research",
    wash: "bg-agent-research/9",
    fill: "fill-agent-research",
    token: "--ky-agent-research",
  },
  evidence: {
    text: "text-agent-evidence",
    soft: "bg-agent-evidence/14",
    solid: "bg-agent-evidence",
    wash: "bg-agent-evidence/9",
    fill: "fill-agent-evidence",
    token: "--ky-agent-evidence",
  },
};

/** The agent's hue; an agent Kyudo does not know gets the quiet grey of the Evidence Checker. */
export function agentHue(agent: RunAgentName | (string & {})): AgentHue {
  return Object.hasOwn(HUES, agent) ? HUES[agent as RunAgentName] : HUES.evidence;
}
