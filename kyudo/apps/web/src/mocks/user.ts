/** The signed-in person in mock mode: the fictional demo account the API's seed also creates. */
import type { CurrentUser } from "@/lib/contracts";

export const demoUser: CurrentUser = {
  email: "demo@example.org",
  display_name: "Demo professor",
  group_name: "Demo research group",
};
