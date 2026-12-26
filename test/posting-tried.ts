import { pendingWorld } from "./posting-cases";
import type { Came } from "./posting-cases";
import { explore } from "./posting-checker";
import type { Case, Found } from "./posting-checker";
import { wrongBy } from "./posting-checks";
import type { Expected } from "./posting-checks";

// What's tried in every way there is, and what's to hold of it, with one comment pending unless it's
// said what is.
export interface Tried extends Omit<Case<Came>, "world">, Partial<Expected> {}

export async function tried({ items = ["one"], ...given }: Tried): Promise<Found> {
  const found = await explore(
    { ...given, world: pendingWorld(items) },
    wrongBy({ ...given, items }),
  );

  return found;
}
