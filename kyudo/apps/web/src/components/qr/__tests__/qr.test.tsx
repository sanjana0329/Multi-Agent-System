import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import QrPage from "@/app/qr/page";
import { AudienceForm } from "@/components/qr/AudienceForm";
import { QrPoster } from "@/components/qr/QrPoster";
import type * as Api from "@/lib/api";
import { getQrStatus } from "@/lib/api";

const view = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(view.query) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof Api>()),
  getQrStatus: vi.fn(),
}));

describe("AudienceForm", () => {
  it("counts characters and blocks sending over 140", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<AudienceForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole("textbox", { name: "Your topic" }));
    await user.paste("a".repeat(141));

    expect(screen.getByText("1 character too many")).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Add to the agenda" });
    expect(send).toBeDisabled();
    await user.click(send);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the server's refusal reason as-is and keeps the text", async () => {
    const user = userEvent.setup();
    const reason = "Please leave out links – just describe the topic.";
    const onSubmit = vi.fn().mockResolvedValue({ accepted: false, reason, remaining: 3 });
    render(<AudienceForm onSubmit={onSubmit} />);

    const field = screen.getByRole("textbox", { name: "Your topic" });
    await user.type(field, "See example.org/slides for the topic");
    await user.click(screen.getByRole("button", { name: "Add to the agenda" }));

    expect(onSubmit).toHaveBeenCalledWith("See example.org/slides for the topic");
    expect(await screen.findByRole("alert")).toHaveTextContent(reason);
    expect(field).toHaveValue("See example.org/slides for the topic");
  });

  it.each([
    ["the last place was taken", { accepted: true, reason: null, remaining: 0 }, "Your item is on the board."],
    [
      "intake is switched off",
      { accepted: false, reason: "Audience items are switched off right now.", remaining: 0 },
      "Audience items are switched off right now.",
    ],
  ])("closes the form when no places are left (%s)", async (_case, result, message) => {
    const user = userEvent.setup();
    render(<AudienceForm onSubmit={vi.fn().mockResolvedValue(result)} />);

    await user.type(screen.getByRole("textbox"), "Reading group schedule for January");
    await user.click(screen.getByRole("button", { name: "Add to the agenda" }));

    expect(await screen.findByRole("heading", { name: "The board is full" })).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to the agenda" })).not.toBeInTheDocument();
  });
});

describe("QrPoster", () => {
  it("renders a QR code for the given URL with the board's title and the places left", () => {
    render(<QrPoster url="https://kyudo.example.org/qr" remaining={3} />);

    const code = screen.getByRole("img", { name: "QR code that opens kyudo.example.org/qr" });
    expect(code.querySelectorAll("path").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 1, name: "Add a topic to Thursday's meeting" })).toBeInTheDocument();
    expect(screen.getByText(/Scan the code with your phone and write one line/)).toBeInTheDocument();
    expect(screen.getByText("kyudo.example.org/qr")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3 places left");
  });

  it("says one place in the singular", () => {
    render(<QrPoster url="https://kyudo.example.org/qr" remaining={1} />);
    expect(screen.getByRole("status")).toHaveTextContent("1 place left");
  });

  it("says the board is full when no places are left", () => {
    render(<QrPoster url="https://kyudo.example.org/qr" remaining={0} />);
    expect(screen.getByRole("status")).toHaveTextContent("The board is full");
  });
});

describe("AudienceForm places", () => {
  it("shows the places left under the button and counts down after a topic is added", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({ accepted: true, reason: null, remaining: 3 });
    render(<AudienceForm onSubmit={onSubmit} remaining={4} />);

    expect(screen.getByText("4 places left")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Your topic" }), "Room for the January workshop");
    await user.click(screen.getByRole("button", { name: "Add to the agenda" }));

    const done = await screen.findByRole("status");
    expect(within(done).getByRole("heading", { name: "Added to the agenda" })).toBeInTheDocument();
    expect(done).toHaveTextContent("3 places left for others");
  });

  it("asks for a topic, not a person, beside the field", () => {
    render(<AudienceForm onSubmit={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: "Your topic" })).toHaveAccessibleDescription(
      /describe a topic, not a person/i,
    );
  });
});

describe("/qr page", () => {
  beforeEach(() => {
    view.query = "";
    vi.mocked(getQrStatus).mockReset();
  });

  it("shows the form on a phone while the board is open", async () => {
    vi.mocked(getQrStatus).mockResolvedValue({ open: true, remaining: 4 });
    render(<QrPage />);
    expect(await screen.findByRole("textbox", { name: "Your topic" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Add a topic" })).toBeInTheDocument();
    expect(screen.getByText("Thursday's group meeting")).toBeInTheDocument();
    expect(screen.getByText("4 places left")).toBeInTheDocument();
  });

  it("says so right away when audience items are switched off", async () => {
    vi.mocked(getQrStatus).mockResolvedValue({ open: false, remaining: 5 });
    render(<QrPage />);
    expect(await screen.findByText("Audience items are switched off right now.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows the projector poster for this site's /qr address", async () => {
    view.query = "view=poster";
    vi.mocked(getQrStatus).mockResolvedValue({ open: true, remaining: 2 });
    render(<QrPage />);
    expect(await screen.findByRole("img", { name: "QR code that opens localhost:3000/qr" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 places left");
  });

  it("tells the room the board is switched off instead of full", async () => {
    view.query = "view=poster";
    vi.mocked(getQrStatus).mockResolvedValue({ open: false, remaining: 5 });
    render(<QrPage />);
    expect(await screen.findByText("Audience items are switched off right now.")).toBeInTheDocument();
    expect(screen.queryByText("The board is full")).not.toBeInTheDocument();
  });
});
