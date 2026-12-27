import type { ListedThread } from "./pull-threads";
import { sectionOf } from "./thread-sections";
import type { HeldThread } from "./thread-sections";
import type { Turns } from "./whose-turn";

// The threads to hold: the one that has focus, by its ID, if one does, and while all of them are to stay,
// those held before it. Given those there's something new in, by their IDs. The same list while it's of
// the same threads.
export function heldOf(
  held: readonly HeldThread[],
  { focused, stays }: { focused: string | undefined; stays: boolean },
  listed: readonly ListedThread[],
  news: ReadonlySet<string>,
  turns?: Turns,
): readonly HeldThread[] {
  const kept = stays ? held : held.filter(({ id }) => id === focused);

  if (focused === undefined || kept.some(({ id }) => id === focused)) {
    return kept.length === held.length ? held : kept;
  }

  const thread = listed.find((each) => each.thread.id === focused)?.thread;

  const section =
    thread === undefined || turns === undefined ? undefined : sectionOf(thread, turns);

  return [...kept, { id: focused, section, isNew: news.has(focused) }];
}
