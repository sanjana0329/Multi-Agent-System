import { describe, expect, it } from "vitest";
import { footnotes, whyChain } from "@/components/inbox/draftModel";
import type { Provenance } from "@/lib/contracts";
import { demoDraft } from "@/mocks/draft";
import { provenanceForItem } from "@/mocks/provenance";

const sources = new Map<string, Provenance[]>(demoDraft.agenda.map((item) => [item.id, provenanceForItem(item.id)]));

describe("the draft's footnotes and its Why?", () => {
  it("numbers every source once, in reading order, and repeats the number where a source comes back", () => {
    const notes = footnotes(demoDraft.agenda, sources);
    expect(notes.get("a1")).toEqual([
      { n: 1, label: "GitLab #14" },
      { n: 2, label: "Minutes Thu 10 Dec" },
    ]);
    expect(notes.get("a3")).toEqual([
      { n: 5, label: "theses.yaml" },
      { n: 2, label: "Minutes Thu 10 Dec" },
    ]);
    expect(notes.get("a5")?.map((note) => note.n)).toEqual([2, 5]);
  });

  it("gives a line no footnote while its sources are still loading", () => {
    expect(footnotes(demoDraft.agenda, new Map()).get("a1")).toEqual([]);
  });

  it("explains a line: its sources, who found them and when, the check, the line, and how sure", () => {
    const why = whyChain(provenanceForItem("a1"), demoDraft.agenda[0].text);
    expect(why.steps).toEqual([
      { label: "Source", text: "GitLab #14; Minutes Thu 10 Dec" },
      { label: "Found by", text: "the Project and Meeting agents, Mon 14 Dec at 09:30" },
      { label: "Checked by", text: "the Evidence Checker: source found" },
      { label: "Line", text: demoDraft.agenda[0].text },
    ]);
    expect(why.sure).toBe(Math.min(...provenanceForItem("a1").map((p) => p.confidence)));
    expect(why.links).toEqual(
      provenanceForItem("a1")
        .filter((p) => p.source_url.startsWith("https://"))
        .map((p) => ({ label: p.source_label, href: p.source_url })),
    );
  });

  it("names the last step after what it explains", () => {
    const why = whyChain(provenanceForItem("e2"), "Your abstract is due Fri 18 Dec", "E-mail");
    expect(why.steps[3]).toEqual({ label: "E-mail", text: "Your abstract is due Fri 18 Dec" });
  });

  it("says plainly when a line was not checked", () => {
    const why = whyChain(provenanceForItem("a4"), demoDraft.agenda[3].text);
    expect(why.steps[2]).toEqual({ label: "Checked by", text: "not checked yet" });
  });
});
