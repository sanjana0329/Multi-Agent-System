/** The fictional demo group for mock mode, exactly as in kyudo/data/fixtures/group.yaml. */
import type { Person } from "@/lib/contracts";

export const demoPeople: Person[] = [
  { id: "P1", display_name: "Clara Weber", role: "professor", email: "clara.weber@example.org" },
  { id: "P2", display_name: "Jonas Becker", role: "phd", email: "jonas.becker@example.org" },
  { id: "P3", display_name: "Anna Müller", role: "thesis_student", email: "anna.mueller@example.org" },
  { id: "P4", display_name: "Lena Schmidt", role: "student_assistant", email: "lena.schmidt@example.org" },
  { id: "P5", display_name: "Khushal Senghani", role: "thesis_student", email: "khushal.senghani@example.org" },
];
