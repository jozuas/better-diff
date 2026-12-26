import { pendingWorld } from "./posting-cases";
import type { Came } from "./posting-cases";
import { explore } from "./posting-checker";
import type { Case, Found } from "./posting-checker";
import { wrongBy } from "./posting-checks";
import type { Expected } from "./posting-checks";
import { allHappened } from "./posting-world";
import type { Happening, World } from "./posting-world";

// What's tried in every way there is, and what's to hold of it, with one comment pending unless it's
// said what is.
export interface Tried
  extends
    Omit<Case<Came>, "world">,
    Partial<Omit<Expected, "known">>,
    Partial<Pick<World, "asMade">> {
  // What happened before it all.
  earlier?: readonly Happening[];
}

export async function tried({
  items = ["one"],
  earlier = [],
  asMade = [],
  ...given
}: Tried): Promise<Found> {
  const world = { ...allHappened(pendingWorld(items), earlier), asMade };
  const known = world.reviews.map(({ id }) => id);

  const found = await explore({ ...given, world }, wrongBy({ ...given, items, known }));

  return found;
}
