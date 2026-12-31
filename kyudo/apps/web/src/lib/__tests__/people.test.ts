import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePeople } from "@/lib/hooks/usePeople";
import { personName } from "@/lib/people";
import { demoPeople } from "@/mocks/people";

describe("person names", () => {
  it("turns a person id into the name from the group list", () => {
    expect(personName(demoPeople, "P3")).toBe("Anna Müller");
  });

  it("turns an e-mail address into the name, whatever its case", () => {
    expect(personName(demoPeople, "Jonas.Becker@example.org")).toBe("Jonas Becker");
  });

  it("shows an unknown id or address as it is, never a guess", () => {
    expect(personName(demoPeople, "P9")).toBe("P9");
    expect(personName(demoPeople, "guest@example.org")).toBe("guest@example.org");
    expect(personName([], "P3")).toBe("P3");
  });
});

describe("usePeople", () => {
  it("loads the demo group in mock mode", async () => {
    const { result } = renderHook(() => usePeople());

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.people.map((p) => p.display_name)).toEqual([
      "Clara Weber",
      "Jonas Becker",
      "Anna Müller",
      "Lena Schmidt",
      "Khushal Senghani",
    ]);
  });
});
