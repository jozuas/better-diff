import type { FoldedNow } from "./folds";
import {
  elsewhere,
  hinted,
  listOf,
  needing,
  onItsFile,
  onThread,
  reviewing,
  withoutSwap,
} from "./key-hints";
import type { BarKeys, Hint, ItsFileKeys, ThreadActions } from "./key-hints";

// What a thread's keys act on under its line: whether it's folded, where it's resolved, as only a
// resolved one can be, whether it's long, and leaves some of it out, what its comments have folded, and
// which of the sidebar's tabs shows, if it has them, and whether it's on its file as a whole, and so on
// none of its lines.
interface ThreadKeys extends ThreadActions, BarKeys, ItsFileKeys, FoldedNow {
  folded: boolean;
  hasMore: boolean;
  isOnFile: boolean;
}

// The key that unfolds a thread that's folded, or shows all of a long one, and what its comments have folded.
function unfolding({ folded, hasMore, hasFolded }: ThreadKeys, mac: boolean): Hint[] {
  if (folded) {
    return hinted("thread", ["unfold"], "Unfold", mac);
  }

  return hasMore || hasFolded ? hinted("thread", ["unfold"], "Show more", mac) : [];
}

// The key that folds again what its comments have folded, or a thread that's unfolded, where it can be, or while the sidebar lists it, moves back
// to its row there.
function folding({ isResolved, folded, hasUnfolded, list }: ThreadKeys, mac: boolean): Hint[] {
  if (hasUnfolded && !folded) {
    return hinted("thread", ["fold"], "Fold", mac);
  }

  if (list === "pull") {
    return hinted("thread", ["fold"], listOf(list), mac);
  }

  return isResolved && !folded ? hinted("thread", ["fold"], "Fold", mac) : [];
}

// The keys that work with focus on a thread of the pull request, under its line, as `hintsIn` has those of
// other places.
export function threadHints(thread: ThreadKeys, mac: boolean): Hint[] {
  // From a resolved one, any unresolved one is another.
  const others = thread.isResolved ? "threads" : "otherThreads";

  return [
    ...onThread("thread", thread, mac),
    ...unfolding(thread, mac),
    ...folding(thread, mac),
    ...needing(others, hinted("thread", ["nextThread", "previousThread"], "Move", mac)),
    ...withoutSwap(reviewing(mac, { threads: others })),
    ...onItsFile(thread, mac),
    ...hinted("thread", ["toLines"], thread.isOnFile ? "File bar" : "Lines", mac),
    ...hinted("thread", ["onGitHub"], "GitHub", mac),
    ...withoutSwap(elsewhere(mac)),
  ];
}
