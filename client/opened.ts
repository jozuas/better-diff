import { openAfter } from "./groups";
import type { Changes, Hidden, Open } from "./groups";

// The changes as listed, of what a tab compared: its base and its head, as it keeps them.
export interface ListedOf {
  changes: Changes;
  compared: string;
}

// The changes, as listed of what the tab compares, once they're listed anew: other changes than
// those listed before.
export function listedAnew(
  changes: Changes | undefined,
  compared: string,
  listed: ListedOf | undefined,
): ListedOf | undefined {
  return changes === undefined || changes === listed?.changes ? undefined : { changes, compared };
}

// What to show once the changes are listed anew, as openAfter has it: once they're listed of
// another base or head than the tab compared, the first file the sidebar lists, as on opening
// Better Diff.
export function openedAfter(
  open: Open | undefined,
  listed: ListedOf | undefined,
  next: ListedOf,
  hidden: Hidden,
): Open | undefined {
  if (listed === undefined) {
    return openAfter(open, undefined, next.changes, hidden);
  }

  return listed.compared === next.compared
    ? openAfter(open, listed.changes, next.changes, hidden)
    : openAfter(undefined, undefined, next.changes, hidden);
}
