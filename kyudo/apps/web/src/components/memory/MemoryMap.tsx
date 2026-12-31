"use client";

// Owner: M01 Shiv
/**
 * The shared memory as a map, read left to right: sources, the facts taken from them, and where
 * each fact was used. Choosing a fact lights its whole path (the lines between the columns turn
 * ink); everything else steps back. On a phone the three columns stack, without lines.
 */
import { type JSX, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { agentHue } from "@/components/brand/agentHue";
import { type MemoryModel, chainOf } from "@/components/memory/memoryModel";
import type { Provenance } from "@/lib/contracts";
import { agentLabel } from "@/lib/format";

export interface MemoryMapProps {
  model: MemoryModel;
  selected: string | null;
  /** The facts that exist at the replay's moment. */
  visible: Set<string>;
  provenance: Record<string, Provenance>;
  onSelect: (factId: string) => void;
}

interface Link {
  key: string;
  d: string;
  lit: boolean;
  dashed: boolean;
}

const USE_KIND = { agenda: "Agenda", email: "E-mail", issue: "GitLab issue", none: "Kept for later runs" } as const;

export function MemoryMap({ model, selected, visible, provenance, onSelect }: MemoryMapProps): JSX.Element {
  const chain = chainOf(model, selected);
  const frame = useRef<HTMLDivElement>(null);
  const links = useLinks(frame, model, chain, visible);
  const step = (id: string) => (selected === null || chain.has(id) ? "" : "opacity-50");
  const lit = (id: string) => (chain.has(id) ? "border-ink shadow-[0_0_0_1px_var(--ky-ink)]" : "border-line");
  const used = model.uses.filter((use) => use.kind !== "none");

  return (
    <div ref={frame} className="relative px-5 py-[1.375rem] sm:px-9">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden size-full overflow-visible lg:block"
      >
        {links.map((link) => (
          <path
            key={link.key}
            d={link.d}
            className={[
              "fill-none transition-[stroke] duration-250",
              link.lit ? "stroke-ink [stroke-width:2.4]" : "stroke-line [stroke-width:1.6]",
              link.dashed ? "[stroke-dasharray:5_5]" : "",
            ].join(" ")}
          />
        ))}
      </svg>

      <div className="relative grid gap-8 lg:grid-cols-[14.375rem_minmax(0,21.25rem)_14.375rem] lg:justify-between lg:gap-12">
        <Column title={`Sources (${model.sources.length})`} label="Sources">
          {model.sources.map((source) => {
            const hue = agentHue(source.agents[0] ?? "coordinator");
            return (
              <li
                key={source.id}
                data-node={source.id}
                className={`rounded-sm border bg-card px-3 py-[9px] text-[13px] leading-[1.35] text-muted transition-opacity duration-250 ${lit(source.id)} ${step(source.id)}`}
              >
                <small className="mb-0.5 flex items-center gap-1.5 text-xs">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${hue.solid}`} />
                  Read by {source.agents.map((agent) => agentLabel(agent)).join(" and ") || "no agent"}
                </small>
                <b className="block text-[14.5px] font-medium text-graphite">{source.label}</b>
                {source.factIds.length} {source.factIds.length === 1 ? "fact" : "facts"}
              </li>
            );
          })}
        </Column>

        <Column title={`Facts (${model.facts.length})`} label="Facts">
          {model.facts.map((fact) => {
            const hue = agentHue(fact.agent ?? "coordinator");
            const sure = provenance[fact.id]?.confidence;
            const shown = visible.has(fact.id);
            return (
              <li
                key={fact.id}
                data-node={fact.id}
                className={`transition-[opacity,translate] duration-300 ease-ky ${shown ? step(fact.id) : "pointer-events-none translate-y-1 opacity-0"}`}
              >
                <button
                  type="button"
                  aria-pressed={selected === fact.id}
                  tabIndex={shown ? 0 : -1}
                  onClick={() => onSelect(fact.id)}
                  className={[
                    "press flex w-full gap-2.5 rounded-sm border bg-card px-3 py-2.5 text-left transition-[border-color,box-shadow] duration-200",
                    selected === fact.id
                      ? "border-ink shadow-[0_0_0_1px_var(--ky-ink),var(--ky-shadow-card)]"
                      : "border-line hover:border-line-strong",
                  ].join(" ")}
                >
                  <span className="ky-badge mt-0.5">{fact.number}</span>
                  <span className="min-w-0">
                    <b className="block font-heading text-base leading-[1.3] font-normal text-graphite">{fact.label}</b>
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${hue.solid}`} />
                      {fact.agent ? agentLabel(fact.agent) : "Unknown agent"}
                      {sure !== undefined ? (
                        <>
                          <svg aria-hidden="true" viewBox="0 0 44 4" className="ml-1.5 h-1 w-11 rounded-full">
                            <rect width="44" height="4" className="fill-line" />
                            <rect width={44 * sure} height="4" className="fill-ink" />
                          </svg>
                          <span className="tabular-nums">
                            <span className="sr-only">How sure: </span>
                            {sure.toFixed(2)}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </Column>

        <Column title={`Used in (${used.length})`} label="Used in" className="lg:pt-24">
          {model.uses.map((use) => (
            <li
              key={use.id}
              data-node={use.id}
              className={[
                "rounded-sm border px-3 py-[9px] text-[13px] leading-[1.35] text-muted transition-opacity duration-250",
                use.kind === "none" ? "border-dashed" : "bg-card",
                lit(use.id),
                step(use.id),
              ].join(" ")}
            >
              <small className="mb-0.5 block text-xs">{USE_KIND[use.kind]}</small>
              <b
                className={`block font-heading text-base leading-[1.3] font-medium ${use.kind === "none" ? "text-muted" : "text-ink"}`}
              >
                {use.kind === "none" ? `${use.factIds.length} not used yet` : use.title}
              </b>
            </li>
          ))}
        </Column>
      </div>
    </div>
  );
}

function Column(props: { title: string; label: string; className?: string; children: ReactNode }): JSX.Element {
  return (
    <section className={props.className}>
      <h2 className="ky-aside mb-2 text-[1.0625rem] text-muted">{props.title}</h2>
      <ul aria-label={props.label} className="flex flex-col gap-3">
        {props.children}
      </ul>
    </section>
  );
}

/**
 * The curved lines between the columns, measured from where the cards really are, so they stay
 * joined when the window changes size. The lit path is drawn last, on top.
 */
function useLinks(
  frame: RefObject<HTMLDivElement | null>,
  model: MemoryModel,
  chain: Set<string>,
  visible: Set<string>,
): Link[] {
  const [links, setLinks] = useState<Link[]>([]);
  const chainKey = [...chain].join(",");
  const visibleKey = [...visible].join(",");

  useLayoutEffect(() => {
    const root = frame.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const origin = root.getBoundingClientRect();
      const box = (id: string) => {
        const node = root.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return {
          left: rect.left - origin.left,
          right: rect.right - origin.left,
          middle: rect.top - origin.top + rect.height / 2,
        };
      };
      const curve = (from: string, to: string, dashed: boolean): Link | null => {
        const a = box(from);
        const b = box(to);
        if (!a || !b) return null;
        const bend = Math.max(30, (b.left - a.right) / 2);
        return {
          key: `${from}>${to}`,
          d: `M${a.right} ${a.middle}C${a.right + bend} ${a.middle},${b.left - bend} ${b.middle},${b.left} ${b.middle}`,
          lit: chain.has(from) && chain.has(to),
          dashed,
        };
      };
      const drawn: Link[] = [];
      for (const fact of model.facts) {
        if (!visible.has(fact.id)) continue;
        const ends: [string, string][] = fact.sourceId ? [[fact.sourceId, fact.id]] : [];
        const targets = fact.usedIn.length > 0 ? [...new Set(fact.usedIn.map((use) => use.useId))] : ["use-none"];
        for (const target of targets) ends.push([fact.id, target]);
        for (const [from, to] of ends) {
          const link = curve(from, to, to === "use-none");
          if (link) drawn.push(link);
        }
      }
      setLinks([...drawn.filter((link) => !link.lit), ...drawn.filter((link) => link.lit)]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
    // The keys say when the path or the visible facts changed; the sets are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, model, chainKey, visibleKey]);

  return links;
}
