import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfidenceMeter } from "@/components/ui/ConfidenceMeter";
import { SourceChip } from "@/components/ui/SourceChip";
import { StatusBadge } from "@/components/ui/StatusBadge";

describe("StatusBadge", () => {
  it.each([
    ["verified", "Verified"],
    ["not_checked", "Not checked"],
    ["no_source", "No source"],
    ["suspicious", "Suspicious"],
  ] as const)("shows %s as the word '%s' next to an icon", (status, word) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(screen.getByText(word)).toBeInTheDocument();
    const icon = container.querySelector("svg");
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });
});

describe("ConfidenceMeter", () => {
  it.each([
    [0.916, "92 %", "Confidence 92 percent"],
    [-0.3, "0 %", "Confidence 0 percent"],
    [1.4, "100 %", "Confidence 100 percent"],
  ])("shows %s as %s and is named '%s'", (value, shown, name) => {
    render(<ConfidenceMeter value={value} />);
    expect(screen.getByText(shown)).toBeInTheDocument();
    const meter = screen.getByRole("meter", { name });
    expect(meter).toHaveAttribute("aria-valuenow", shown.replace(" %", ""));
  });

  it("uses its own label in the accessible name", () => {
    render(<ConfidenceMeter value={0.2} label="Match" />);
    expect(screen.getByRole("meter", { name: "Match 20 percent" })).toBeInTheDocument();
  });
});

const CHIPS = [
  {
    kind: "gitlab",
    source: "GitLab",
    label: "Issue #14",
    href: "https://gitlab.example.org/vsr-demo/kyudo-demo/-/issues/14",
  },
  { kind: "arxiv", source: "arXiv", label: "2611.00128", href: "https://arxiv.example.org/abs/2611.00128" },
  { kind: "dblp", source: "DBLP", label: "P2's publications", href: "https://dblp.example.org/pid/p2" },
  { kind: "calendar", source: "Calendar", label: "Group meeting", href: "https://calendar.example.org/vsr-demo.ics" },
  { kind: "file", source: "File", label: "theses.yaml", href: "https://files.example.org/vsr-demo/theses.yaml" },
] as const;

describe("SourceChip", () => {
  it.each(CHIPS)("opens the $source source in a new tab without giving it access to Kyudo", (chip) => {
    render(<SourceChip href={chip.href} label={chip.label} kind={chip.kind} />);
    const link = screen.getByRole("link", { name: `${chip.label}, ${chip.source} (opens in a new tab)` });
    expect(link).toHaveAttribute("href", chip.href);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("draws a different icon for every source kind", () => {
    const icons = CHIPS.map((chip) => {
      const { container, unmount } = render(<SourceChip href={chip.href} label={chip.label} kind={chip.kind} />);
      const svg = container.querySelector("svg[aria-hidden='true']");
      const shape = svg?.innerHTML ?? "";
      unmount();
      return shape;
    });
    expect(icons.every((shape) => shape.length > 0)).toBe(true);
    expect(new Set(icons).size).toBe(CHIPS.length);
  });
});

describe("design tokens", () => {
  const files = ["StatusBadge.tsx", "ConfidenceMeter.tsx", "SourceChip.tsx"].map((name) => join(__dirname, "..", name));
  files.push(join(__dirname, "..", "..", "..", "app", "ui", "page.tsx"));

  it.each(files.map((file) => [basename(file), file]))("%s uses tokens, never raw hex or inline styles", (_, file) => {
    const code = readFileSync(file, "utf8");
    expect(code).not.toMatch(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/);
    expect(code).not.toMatch(/style=\{/);
  });
});
