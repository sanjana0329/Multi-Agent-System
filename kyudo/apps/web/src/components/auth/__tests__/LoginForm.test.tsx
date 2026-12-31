import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/auth/LoginForm";

const email = () => screen.getByLabelText("E-mail");
const password = () => screen.getByLabelText("Password");
const signInButton = () => screen.getByRole("button", { name: "Sign in" });

describe("sign-in form", () => {
  it("has labelled fields the browser's password manager understands", () => {
    render(<LoginForm onSubmit={vi.fn()} />);

    expect(email()).toHaveAttribute("type", "email");
    expect(email()).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("type", "password");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
    expect(email()).toHaveFocus();
  });

  it("signs in only once both fields are filled, with the e-mail trimmed", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<LoginForm onSubmit={onSubmit} />);

    expect(signInButton()).toBeDisabled();
    await userEvent.type(email(), " demo@example.org ");
    expect(signInButton()).toBeDisabled();
    await userEvent.type(password(), "correct horse{Enter}");

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("demo@example.org", "correct horse");
  });

  it("locks the form while it waits for the server", async () => {
    render(<LoginForm onSubmit={() => new Promise(() => {})} />);

    await userEvent.type(email(), "demo@example.org");
    await userEvent.type(password(), "correct horse{Enter}");

    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    expect(email()).toBeDisabled();
    expect(screen.getByRole("form", { name: "Sign in" })).toHaveAttribute("aria-busy", "true");
  });

  it("says plainly what went wrong and lets the person try the password again", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("This e-mail and password do not match."));
    render(<LoginForm onSubmit={onSubmit} />);

    await userEvent.type(email(), "demo@example.org");
    await userEvent.type(password(), "guess{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("This e-mail and password do not match.");
    expect(email()).toHaveValue("demo@example.org");
    expect(password()).toHaveValue("");
    expect(password()).toHaveFocus();
  });

  it("can show the password while typing it", async () => {
    render(<LoginForm onSubmit={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password()).toHaveAttribute("type", "text");
    await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password()).toHaveAttribute("type", "password");
  });
});
