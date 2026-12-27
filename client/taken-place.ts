import type { ReviewComment } from "./comments";
import type { CommentKey } from "./focus-into";
import { threadKey } from "./pull-threads";
import type { ListedThread } from "./pull-threads";

// A comment that had focus until it was gone, as once it's posted.
interface Gone {
  comment: Pick<ReviewComment, "path" | "body">;
  // Whether focus is still where it went from the comment.
  isResting: () => boolean;
}

// What moves focus on, from the lines a comment gone was on, to the thread of the pull request in its
// place.
export interface TakenPlace {
  // Waits for a thread in the place of the comment, rather than of the last one.
  await: (gone: Gone) => void;
  // Hears the threads the sidebar lists, each time they're others.
  list: (listed: readonly ListedThread[]) => void;
}

// The thread in the comment's place, of those the sidebar lists: one it didn't list as the comment
// went, by the IDs of those it did, on its file, that starts with what it said.
function inPlaceOf(
  { path, body }: Gone["comment"],
  before: ReadonlySet<string>,
  listed: readonly ListedThread[],
): ListedThread | undefined {
  return listed.find(
    (each) =>
      each.path === path && each.thread.comments[0]?.body === body && !before.has(each.thread.id),
  );
}

// Moves focus with `move` to the thread in the place of the last comment gone, once the sidebar
// lists it, unless focus has moved on by then.
export function takenPlace(move: (thread: CommentKey) => void): TakenPlace {
  let now: ReadonlySet<string> = new Set();
  let waiting: (Gone & { before: ReadonlySet<string> }) | undefined;

  return {
    await: (gone) => {
      waiting = { ...gone, before: now };
    },
    list: (listed) => {
      now = new Set(listed.map(({ thread }) => thread.id));

      if (waiting === undefined) {
        return;
      }

      const { comment, before, isResting } = waiting;
      const taker = inPlaceOf(comment, before, listed);

      if (taker === undefined) {
        return;
      }

      waiting = undefined;

      if (isResting()) {
        move(threadKey(taker.thread));
      }
    },
  };
}
