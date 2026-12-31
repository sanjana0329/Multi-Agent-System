import type * as SessionModule from "@/lib/session";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/shell/SiteHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { RunList } from "@/components/shell/RunList";
import { demoRuns } from "@/mocks/runs";
import { redirectToSignIn } from "@/lib/session";

const pathname = vi.hoisted(() => ({ value: "/goal" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
vi.mock("@/lib/session", async (original) => ({
  ...(await original<typeof SessionModule>()),
  redirectToSignIn: vi.fn(),
}));

describe("site header", () => {
  beforeEach(() => {
    pathname.value = "/goal";
  });

  it("offers a skip link before anything else", async () => {
    render(<SiteHeader />);
    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  });

  it("has New goal, Runs, Inbox and Shared memory and marks the current page", () => {
    render(<SiteHeader />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
    for (const name of ["New goal", "Runs", "Inbox", "Shared memory"]) {
      expect(within(nav).getByRole("link", { name })).toBeInTheDocument();
    }
    expect(within(nav).getByRole("link", { name: "New goal" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Runs" })).not.toHaveAttribute("aria-current");
  });

  it("marks Runs as current on a run page", () => {
    pathname.value = "/run/run-demo-001";
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("aria-current", "page");
  });

  it("marks Shared memory as current on a run's memory", () => {
    pathname.value = "/memory/run-demo-001";
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Shared memory" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Runs" })).not.toHaveAttribute("aria-current");
  });

  it("offers the same four pages in the account menu, for phones where the bar shows none", async () => {
    pathname.value = "/inbox/run-demo-001";
    render(<SiteHeader />);
    await userEvent.click(await screen.findByRole("button", { name: "Account" }));
    const pages = screen.getByRole("navigation", { name: "Pages" });
    expect(within(pages).getAllByRole("link")).toHaveLength(4);
    expect(within(pages).getByRole("link", { name: "Inbox" })).toHaveAttribute("aria-current", "page");
    expect(within(pages).getByRole("link", { name: "Shared memory" })).toHaveAttribute("href", "/memory");
  });

  it("links the wordmark home", () => {
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Kyudo, go to Goal" })).toHaveAttribute("href", "/goal");
  });

  it("opens and closes the user menu from the keyboard", async () => {
    render(<SiteHeader />);
    const button = screen.getByRole("button", { name: "Account" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Demo research group")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("switches between the light and the dark notebook", async () => {
    render(<SiteHeader />);
    const toggle = screen.getByRole("button", { name: "Dark mode" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("shows who is signed in, with their initials, name and group", async () => {
    render(<SiteHeader />);
    const button = await screen.findByRole("button", { name: "Account" });
    expect(await within(button).findByText("DP")).toBeInTheDocument();
    expect(within(button).getByText("Demo professor")).toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.getByText("Demo research group")).toBeVisible();
  });

  it("signs out and goes to the sign-in page", async () => {
    render(<SiteHeader />);
    await userEvent.click(await screen.findByRole("button", { name: "Account" }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(redirectToSignIn).toHaveBeenCalledOnce());
  });
});

describe("site footer", () => {
  it("says this is a student project and an AI system", () => {
    render(<SiteFooter />);
    expect(screen.getByText(/student project of the Planspiel Web Engineering/)).toBeInTheDocument();
    expect(screen.getByText(/Kyudo is an AI system/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Legal notice and privacy" })).toHaveAttribute("href", "/about");
  });
});

describe("run list", () => {
  it("shows a loading state first, then the runs with readable times", async () => {
    render(<RunList load={async () => demoRuns} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading runs");
    const first = await screen.findByRole("link", {
      name: /Review all open tasks and deadlines before the winter break/,
    });
    expect(first).toHaveAttribute("href", "/inbox/run-demo-001");
    expect(first).toHaveTextContent("Mon 14 Dec, 09:30");
    expect(first).toHaveTextContent("Waiting for your approval");
    expect(screen.getByRole("link", { name: /Which new papers/ })).toHaveAttribute("href", "/run/run-demo-000");
  });

  it("explains an empty list and where to start", async () => {
    render(<RunList load={async () => []} emptyText="No runs yet." />);
    expect(await screen.findByText("No runs yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set a goal" })).toHaveAttribute("href", "/goal");
  });

  it("shows the error and retries", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      if (calls === 1) throw new Error("Kyudo's server is not reachable. Check your connection and try again.");
      return demoRuns;
    };
    render(<RunList load={load} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Kyudo's server is not reachable");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: /Review all open tasks and deadlines before the winter break/ }),
    ).toBeInTheDocument();
  });
});
