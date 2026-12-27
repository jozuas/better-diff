import type { Reply } from "../shared/replies";
import type { ListedKey } from "./focus-into";
import type { PullSection, SectionName, ThreadSection } from "./groups";
import type { ListPlace } from "./list-focus";
import { threadKey } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { replyKey } from "./replying";
import type { Replies } from "./replying";
import { isHidden, isWaiting } from "./thread-turns";
import type { Reader } from "./thread-turns";

// The sections the pull request's tab lists its threads in, in their order.
export const threadSections: readonly ThreadSection[] = [
  "waiting",
  "unresolved",
  "resolved",
  "hidden",
];

const titles: Record<PullSection, string> = {
  reviews: "REVIEWS",
  waiting: "WAITING FOR YOU",
  unresolved: "UNRESOLVED",
  resolved: "RESOLVED",
  hidden: "HIDDEN",
};

// A section's heading, with how many it lists.
export function sectionHeading(section: PullSection, count: number): string {
  return `${titles[section]} (${count})`;
}

// The section a thread's in, by whose turn it is.
function sectionOf(thread: ListedThread["thread"], reader: Reader): ThreadSection {
  if (isHidden(thread)) {
    return "hidden";
  }

  if (isWaiting(thread, reader)) {
    return "waiting";
  }

  return thread.isResolved ? "resolved" : "unresolved";
}

// A thread kept in the section it was in as focus came to it, by its ID, until focus leaves it: in none
// where it wasn't listed then.
export interface HeldThread {
  id: string;
  section: ThreadSection | undefined;
}

// The thread to hold while the one with the ID has focus, if one does, given the one held before: the
// same while it's still that one.
export function heldOf(
  held: HeldThread | undefined,
  focused: string | undefined,
  listed: readonly ListedThread[],
  reader?: Reader,
): HeldThread | undefined {
  if (held?.id === focused) {
    return held;
  }

  const thread = listed.find((each) => each.thread.id === focused)?.thread;

  return focused === undefined
    ? undefined
    : {
        id: focused,
        section:
          thread === undefined || reader === undefined ? undefined : sectionOf(thread, reader),
      };
}

// The threads each section lists, in their order, but for one that's held where it was: none while
// nobody's known to read them.
export function threadsBySection(
  listed: readonly ListedThread[],
  reader?: Reader,
  held?: HeldThread,
): Record<ThreadSection, ListedThread[]> {
  const sections: Record<ThreadSection, ListedThread[]> = {
    waiting: [],
    unresolved: [],
    resolved: [],
    hidden: [],
  };

  if (reader === undefined) {
    return sections;
  }

  for (const each of listed) {
    const { thread } = each;
    const kept = held?.id === thread.id ? held.section : undefined;

    sections[kept ?? sectionOf(thread, reader)].push(each);
  }

  return sections;
}

// The threads a section shows: all it lists, or while it's collapsed, those a reply's pending to, so
// that no words of the viewer's are out of sight.
export function threadsShown(
  threads: readonly ListedThread[],
  isCollapsed: boolean,
  to: Replies["to"],
): ListedThread[] {
  return threads.filter(({ thread }) => !isCollapsed || to(thread.id).length > 0);
}

// The replies pending to threads that aren't listed, as one deleted on GitHub isn't.
export function straysOf(listed: readonly ListedThread[], pending: readonly Reply[]): Reply[] {
  const ids = new Set(listed.map(({ thread }) => thread.id));

  return pending.filter(({ thread }) => !ids.has(thread));
}

// Where focus can be in the tab: the bar at its top, a button of its notice, a section's heading, a
// review, by its ID on GitHub, a thread, or a reply pending to one.
export type PullPlace =
  | "bar"
  | `notice:${string}`
  | `heading:${PullSection}`
  | `review:${string}`
  | ListedKey;

// The places of the threads, each before those of the replies pending to it.
function placesOf(threads: readonly ListedThread[], to: Replies["to"]): PullPlace[] {
  const places: PullPlace[] = [];

  for (const { thread } of threads) {
    places.push(threadKey(thread), ...to(thread.id).map(({ id }) => replyKey(id)));
  }

  return places;
}

// What the tab lists: the notice's buttons, by their names, the reviews, by their IDs, the threads
// each section lists, and the replies whose thread's gone.
export interface PullListed {
  notice: readonly string[];
  reviews: readonly string[];
  sections: Readonly<Record<ThreadSection, readonly ListedThread[]>>;
  strays: readonly Reply[];
}

// The thread at the place, or the one the reply there is pending to, with that reply's key, if either.
export function reachedAt(
  place: ListPlace,
  listed: readonly ListedThread[],
  pending: readonly Reply[],
): { listed: ListedThread; reply: ListedKey | undefined } | undefined {
  const reply = pending.find(({ id }) => replyKey(id) === place);

  const thread = listed.find((each) =>
    reply === undefined ? threadKey(each.thread) === place : each.thread.id === reply.thread,
  );

  return thread === undefined
    ? undefined
    : { listed: thread, reply: reply === undefined ? undefined : replyKey(reply.id) };
}

// A section's heading's place, and those of what it shows, where it lists as many as that.
function headed(section: PullSection, count: number, shown: readonly PullPlace[]): PullPlace[] {
  return count === 0 ? [] : [`heading:${section}`, ...shown];
}

// The places in the tab, in their order, of what shows with the sections given collapsed.
export function pullPlaces(
  { notice, reviews, sections, strays }: PullListed,
  collapsed: readonly SectionName[],
  to: Replies["to"],
): PullPlace[] {
  const reviewed = reviews.map((id): PullPlace => `review:${id}`);

  return [
    "bar",
    ...notice.map((button): PullPlace => `notice:${button}`),
    ...headed("reviews", reviewed.length, collapsed.includes("reviews") ? [] : reviewed),
    ...threadSections.flatMap((section) => {
      const threads = sections[section];
      const shown = threadsShown(threads, collapsed.includes(section), to);

      return headed(section, threads.length, placesOf(shown, to));
    }),
    ...strays.map(({ id }) => replyKey(id)),
  ];
}
