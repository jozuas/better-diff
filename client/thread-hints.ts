import { elsewhere, hinted, listOf, needing, onThread, reviewing } from "./key-hints";
import type { BarKeys, Hint, ThreadActions } from "./key-hints";

// What a thread's keys act on under its line: whether it's folded, where it's resolved, as only a
// resolved one can be, whether it's long, and leaves some of it out, and which of the sidebar's tabs
// shows, if it has them.
interface ThreadKeys extends ThreadActions, BarKeys {
  folded: boolean;
  hasMore: boolean;
}

// The key that unfolds a thread that's folded, or shows all of a long one.
function unfolding({ folded, hasMore }: ThreadKeys, mac: boolean): Hint[] {
  if (folded) {
    return hinted("thread", ["unfold"], "Unfold", mac);
  }

  return hasMore ? hinted("thread", ["unfold"], "Show more", mac) : [];
}

// The key that folds a thread that's unfolded, where it can be, or while the sidebar lists it, moves back
// to its row there.
function folding({ isResolved, folded, list }: ThreadKeys, mac: boolean): Hint[] {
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
    ...reviewing(mac, { threads: others }),
    ...hinted("thread", ["toLines"], "Lines", mac),
    ...hinted("thread", ["onGitHub"], "GitHub", mac),
    ...elsewhere(mac),
  ];
}
