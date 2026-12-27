import type { Reply } from "../shared/replies";
import type { ListedKey } from "./focus-into";
import type { PullSection, SectionName, ThreadSection } from "./groups";
import type { ListPlace } from "./list-focus";
import { threadKey } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { replyKey, writtenThere } from "./replying";
import type { Replies } from "./replying";
import { isHidden } from "./thread-turns";
import { turnOn } from "./whose-turn";
import type { Turns } from "./whose-turn";

// The sections the pull request's tab lists its threads in, in their order.
export const threadSections: readonly ThreadSection[] = [
  "waiting",
  "withAgents",
  "unresolved",
  "resolved",
  "hidden",
];

const titles: Record<PullSection, string> = {
  reviews: "REVIEWS",
  waiting: "WAITING FOR YOU",
  withAgents: "WITH AGENTS",
  unresolved: "UNRESOLVED",
  resolved: "RESOLVED",
  hidden: "HIDDEN",
};

// A section's heading, with how many it lists, and how many of them there's something new in, where that's
// said there.
export function sectionHeading(section: PullSection, count: number, fresh = 0): string {
  const heading = `${titles[section]} (${count})`;

  return fresh === 0 ? heading : `${heading} · ${fresh} new`;
}

// The section a thread's in, by whose turn it is.
function sectionOf(thread: ListedThread["thread"], turns: Turns): ThreadSection {
  if (isHidden(thread)) {
    return "hidden";
  }

  const turn = turnOn(thread, turns);

  if (turn !== "other") {
    return turn === "agent" ? "withAgents" : "waiting";
  }

  return thread.isResolved ? "resolved" : "unresolved";
}

// A thread kept in the section it was in as focus came to it, by its ID, until focus leaves it: in none
// where it wasn't listed then. And whether there was something new in it then.
export interface HeldThread {
  id: string;
  section: ThreadSection | undefined;
  isNew: boolean;
}

// The thread to hold while the one with the ID has focus, if one does, given the one held before, and
// those there's something new in, by their IDs: the same while it's still that one.
export function heldOf(
  held: HeldThread | undefined,
  focused: string | undefined,
  listed: readonly ListedThread[],
  news: ReadonlySet<string>,
  turns?: Turns,
): HeldThread | undefined {
  if (held?.id === focused) {
    return held;
  }

  const thread = listed.find((each) => each.thread.id === focused)?.thread;

  return focused === undefined
    ? undefined
    : {
        id: focused,
        section: thread === undefined || turns === undefined ? undefined : sectionOf(thread, turns),
        isNew: news.has(focused),
      };
}

// The threads each section lists, in their order, but for one that's held where it was: none while
// nobody's known to read them.
export function threadsBySection(
  listed: readonly ListedThread[],
  turns?: Turns,
  held?: HeldThread,
): Record<ThreadSection, ListedThread[]> {
  const sections: Record<ThreadSection, ListedThread[]> = {
    waiting: [],
    withAgents: [],
    unresolved: [],
    resolved: [],
    hidden: [],
  };

  if (turns === undefined) {
    return sections;
  }

  for (const each of listed) {
    const { thread } = each;
    const kept = held?.id === thread.id ? held.section : undefined;

    sections[kept ?? sectionOf(thread, turns)].push(each);
  }

  return sections;
}

// The replies pending to the threads, and the one being written, if any.
type ThreadReplies = Pick<Replies, "to" | "replying">;

// The threads a section shows: all it lists, or while it's collapsed, those a reply's pending to, or
// being written to there, so that no words of the viewer's are out of sight.
export function threadsShown(
  threads: readonly ListedThread[],
  isCollapsed: boolean,
  { to, replying }: ThreadReplies,
): ListedThread[] {
  return threads.filter(
    ({ thread: { id } }) =>
      !isCollapsed || to(id).length > 0 || writtenThere(replying, id, "list") !== undefined,
  );
}

// The threads that replies are pending to and that aren't listed, by their IDs, as one deleted on
// GitHub isn't.
export function straysOf(listed: readonly ListedThread[], pending: readonly Reply[]): string[] {
  const ids = new Set(listed.map(({ thread }) => thread.id));

  return [...new Set(pending.map(({ thread }) => thread))].filter((thread) => !ids.has(thread));
}

// Whether the tab lists the thread, by its ID, or replies pending to it, as it's gone.
export function isInTab(
  id: string,
  listed: readonly ListedThread[],
  pending: readonly Reply[],
): boolean {
  return listed.some(({ thread }) => thread.id === id) || straysOf(listed, pending).includes(id);
}

// Where focus can be in the tab: the bar at its top, a button of its notice, a section's heading, a
// review, by its ID on GitHub, a thread, or a reply pending to one.
export type PullPlace =
  | "bar"
  | `notice:${string}`
  | `heading:${PullSection}`
  | `review:${string}`
  | ListedKey;

// The places of the replies pending to the thread, by its ID.
function repliesAt(thread: string, to: Replies["to"]): PullPlace[] {
  return to(thread).map(({ id }) => replyKey(id));
}

// The places of the threads, each before those of the replies pending to it.
function placesOf(threads: readonly ListedThread[], to: Replies["to"]): PullPlace[] {
  return threads.flatMap(({ thread }) => [threadKey(thread), ...repliesAt(thread.id, to)]);
}

// What the tab lists: the notice's buttons, by their names, the reviews, by their IDs, the threads
// each section lists, and those gone that replies are pending to, by their IDs.
export interface PullListed {
  notice: readonly string[];
  reviews: readonly string[];
  sections: Readonly<Record<ThreadSection, readonly ListedThread[]>>;
  strays: readonly string[];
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
  replies: ThreadReplies,
): PullPlace[] {
  const { to } = replies;
  const reviewed = reviews.map((id): PullPlace => `review:${id}`);

  return [
    "bar",
    ...notice.map((button): PullPlace => `notice:${button}`),
    ...headed("reviews", reviewed.length, collapsed.includes("reviews") ? [] : reviewed),
    ...threadSections.flatMap((section) => {
      const threads = sections[section];
      const shown = threadsShown(threads, collapsed.includes(section), replies);

      return headed(section, threads.length, placesOf(shown, to));
    }),
    ...strays.flatMap((thread) => repliesAt(thread, to)),
  ];
}
