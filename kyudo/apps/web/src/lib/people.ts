/** Names for people: the draft names them by id ("P3") or address; screens show the name. */
import type { Person } from "@/lib/contracts";

/** "P3" or "anna.mueller@example.org" → "Anna Müller"; anything unknown is shown as it is. */
export function personName(people: readonly Person[], idOrEmail: string): string {
  const key = idOrEmail.trim().toLowerCase();
  const person = people.find((p) => p.id.toLowerCase() === key || p.email.toLowerCase() === key);
  return person ? person.display_name : idOrEmail;
}
