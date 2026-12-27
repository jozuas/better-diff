import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { collapsedSections } from "../test/committed-changes";
import { handedNote } from "../test/handed";
import { pullThread, pullThreads, threadComment } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { ThreadSection } from "./groups";
import type { ListPlace } from "./list-focus";
import { listedThreads } from "./pull-threads";
import {
  heldOf,
  isInTab,
  pullPlaces,
  reachedAt,
  sectionHeading,
  straysOf,
  threadsBySection,
  threadSections,
  threadsShown,
} from "./thread-sections";
import type { PullListed, PullPlace } from "./thread-sections";
import type { Turns } from "./whose-turn";

const reader = fc.record({
  viewer: fc.constantFrom("ada", "grace"),
  isOwn: fc.boolean(),
  notes: fc
    .uniqueArray(fc.constantFrom("t1", "t2", "t3"))
    .map((ids) => new Map(ids.map((id) => [id, handedNote()]))),
});

const listed = pullThreads.map((threads) => listedThreads(threads, new Map()));

// Replies pending, each with an ID of its own, to the threads, or to one that's gone.
const pending = fc
  .array(fc.constantFrom("t1", "t2", "t3", "gone"), { maxLength: 6 })
  .map((threads) => threads.map((thread, at) => replyOf({ id: at + 1, thread })));

function repliesTo(replies: readonly Reply[]) {
  return (thread: string) => replies.filter((reply) => reply.thread === thread);
}

const asAda = { viewer: "ada", isOwn: false, notes: new Map() };

const none: ReadonlySet<string> = new Set();

// A thread of each section, as ada reads them, who wrote in the one that waits for her.
const waiting = pullThread({
  id: "waiting",
  comments: [threadComment(), threadComment({ author: "grace", written: 1 })],
});

const unresolved = pullThread({ id: "unresolved", comments: [threadComment({ author: "bob" })] });
const resolved = pullThread({ id: "resolved", isResolved: true, resolvedBy: "ada" });
const hidden = pullThread({ id: "hidden", comments: [threadComment({ hidden: "spam" })] });

// The section ada finds the thread in.
function sectionOf(thread: PullThread, turns: Turns = asAda): ThreadSection | undefined {
  const sections = threadsBySection(listedThreads([thread], new Map()), turns);

  return threadSections.find((section) => sections[section].length > 0);
}

test("a thread's in the section of whose turn it is, resolved ones apart, and ones GitHub hides all of last", () => {
  expect([waiting, unresolved, resolved, hidden].map((each) => sectionOf(each))).toStrictEqual([
    "waiting",
    "unresolved",
    "resolved",
    "hidden",
  ]);
  expect(threadSections).toStrictEqual([
    "waiting",
    "withAgents",
    "unresolved",
    "resolved",
    "hidden",
  ]);
  expect(sectionOf({ ...hidden, isResolved: true })).toBe("hidden");
});

test("on the viewer's own pull request, a thread an agent has is in a section of its own, and back in the one that waits for them once it's finished with it", () => {
  const own = { ...asAda, isOwn: true, notes: new Map([[unresolved.id, handedNote()]]) };
  const finished = new Map([[unresolved.id, handedNote({ standing: "finished" })]]);

  expect([
    sectionOf(unresolved, own),
    sectionOf(unresolved, { ...own, notes: finished }),
    sectionOf(unresolved, { ...own, isOwn: false }),
  ]).toStrictEqual(["withAgents", "waiting", "unresolved"]);
});

test("a resolved thread someone wrote in after the viewer waits for them, rather than being out of sight with the resolved ones", () => {
  expect(sectionOf({ ...waiting, isResolved: true, resolvedBy: "octo" })).toBe("waiting");
});

test("each thread's listed once, in its section, those of a section in the order they're all listed in", () => {
  fc.assert(
    fc.property(listed, reader, (threads, reads) => {
      const sections = threadsBySection(threads, reads);

      expect(threadSections.map((section) => sections[section])).toStrictEqual(
        threadSections.map((section) =>
          threads.filter((each) => threadsBySection([each], reads)[section].length > 0),
        ),
      );

      for (const section of threadSections) {
        const indexes = sections[section].map((each) => threads.indexOf(each));

        expect(indexes).toStrictEqual(indexes.toSorted((one, other) => one - other));
      }

      expect(threadSections.flatMap((section) => sections[section])).toHaveLength(threads.length);
    }),
  );
});

test("no thread's listed while nobody's known to read them", () => {
  expect(threadsBySection(listedThreads([pullThread()], new Map()))).toStrictEqual({
    waiting: [],
    withAgents: [],
    unresolved: [],
    resolved: [],
    hidden: [],
  });
});

test("a thread with focus stays in the section it was in as focus came to it, though it's resolved there, until focus leaves it", () => {
  function sectionsWith(isResolved: boolean, held: ReturnType<typeof heldOf>): ThreadSection[] {
    const now = threadsBySection(
      listedThreads([{ ...waiting, isResolved, resolvedBy: "ada" }, unresolved], new Map()),
      asAda,
      held,
    );

    return threadSections.filter((section) =>
      now[section].some(({ thread }) => thread.id === waiting.id),
    );
  }

  const before = listedThreads([waiting, unresolved], new Map());
  const after = listedThreads([{ ...waiting, isResolved: true, resolvedBy: "ada" }], new Map());
  const held = heldOf(undefined, waiting.id, before, none, asAda);

  expect([held, heldOf(held, waiting.id, after, none, asAda)]).toStrictEqual([
    { id: waiting.id, section: "waiting", isNew: false },
    held,
  ]);
  expect([sectionsWith(false, held), sectionsWith(true, held)]).toStrictEqual([
    ["waiting"],
    ["waiting"],
  ]);

  const left = heldOf(held, undefined, after, none, asAda);

  expect(left).toBeUndefined();
  expect(sectionsWith(true, left)).toStrictEqual(["resolved"]);
  expect(sectionsWith(true, heldOf(held, unresolved.id, before, none, asAda))).toStrictEqual([
    "resolved",
  ]);
});

test("a thread that isn't listed as focus comes to it, or while nobody's known to read it, is held in no section, and shows in its own once it is", () => {
  const threads = listedThreads([waiting], new Map());

  expect(heldOf(undefined, "gone", threads, none, asAda)).toStrictEqual({
    id: "gone",
    section: undefined,
    isNew: false,
  });

  const unread = heldOf(undefined, waiting.id, threads, none);

  expect(unread).toStrictEqual({ id: waiting.id, section: undefined, isNew: false });
  expect(threadsBySection(threads, asAda, unread).waiting).toStrictEqual(threads);
});

test("a thread's held with whether there was something new in it as focus came to it", () => {
  const threads = listedThreads([waiting, unresolved], new Map());
  const held = heldOf(undefined, waiting.id, threads, new Set([waiting.id]), asAda);

  expect(held?.isNew).toBe(true);
  expect(heldOf(held, waiting.id, threads, none, asAda)?.isNew).toBe(true);
  expect(heldOf(held, unresolved.id, threads, new Set([waiting.id]), asAda)?.isNew).toBe(false);
});

test("a collapsed section shows only the threads a reply's pending to, so that no words of the viewer's are out of sight", () => {
  fc.assert(
    fc.property(listed, pending, (threads, replies) => {
      const having = { to: repliesTo(replies), replying: undefined };
      const answered = new Set(replies.map(({ thread }) => thread));

      expect(threadsShown(threads, false, having)).toStrictEqual(threads);
      expect(threadsShown(threads, true, having)).toStrictEqual(
        threads.filter(({ thread }) => answered.has(thread.id)),
      );
    }),
  );
});

test.each<["list" | "line", string[]]>([
  ["list", ["resolved"]],
  ["line", []],
])(
  "a collapsed section shows the thread a reply's being written to in its row, though not under its line: in the %s",
  (where, shown) => {
    const threads = listedThreads([unresolved, resolved], new Map());
    const replying = { ...replyOf(), thread: resolved.id, id: undefined, said: "", where };

    expect(
      threadsShown(threads, true, { to: () => [], replying }).map(({ thread }) => thread.id),
    ).toStrictEqual(shown);
  },
);

test("the tab lists the pull request's threads, and those gone that replies are pending to", () => {
  const threads = listedThreads([waiting, unresolved], new Map());
  const replies = [replyOf({ thread: "gone" })];

  expect(
    ["unresolved", "gone", "resolved"].map((id) => isInTab(id, threads, replies)),
  ).toStrictEqual([true, true, false]);
});

test("a section's heading says how many it lists, and how many of them there's something new in, if any", () => {
  expect(sectionHeading("resolved", 3, 1)).toBe("RESOLVED (3) · 1 new");
  expect(sectionHeading("resolved", 3, 0)).toBe("RESOLVED (3)");
  expect(
    [...threadSections, "reviews" as const].map((each) => sectionHeading(each, 2)),
  ).toStrictEqual([
    "WAITING FOR YOU (2)",
    "WITH AGENTS (2)",
    "UNRESOLVED (2)",
    "RESOLVED (2)",
    "HIDDEN (2)",
    "REVIEWS (2)",
  ]);
});

const everything: fc.Arbitrary<{ shown: PullListed; replies: readonly Reply[] }> = fc
  .record({
    threads: listed,
    reads: reader,
    replies: pending,
    reviews: fc.uniqueArray(fc.constantFrom("r1", "r2", "r3")),
    notice: fc.constantFrom([], ["retry"], ["copy", "retry"]),
  })
  .map(({ threads, reads, replies, reviews, notice }) => ({
    replies,
    shown: {
      notice,
      reviews,
      sections: threadsBySection(threads, reads),
      strays: straysOf(threads, replies),
    },
  }));

// Those of the places in the others' order.
function among(places: readonly PullPlace[], others: readonly PullPlace[]): PullPlace[] {
  return others.filter((place) => places.includes(place));
}

test("keys go through all the tab shows once each, in one order whatever's collapsed, every pending reply among it", () => {
  fc.assert(
    fc.property(everything, collapsedSections, ({ shown, replies }, collapsed) => {
      const having = { to: repliesTo(replies), replying: undefined };
      const places = pullPlaces(shown, collapsed, having);
      const all = pullPlaces(shown, [], having);

      expect(new Set(all).size).toBe(all.length);
      expect(among(places, all)).toStrictEqual(places);
      expect(places.filter((place) => place.startsWith("reply:")).toSorted()).toStrictEqual(
        replies.map(({ id }) => `reply:${id}`).toSorted(),
      );
      expect(among(places, all).filter((place) => place.startsWith("heading:"))).toStrictEqual(
        all.filter((place) => place.startsWith("heading:")),
      );
    }),
  );
});

test("keys go from the bar through what keeps the pull request from being read, the reviews and the threads by section, each thread before the replies pending to it, and those whose thread's gone last, by thread", () => {
  const replies = [
    replyOf({ id: 1, thread: "gone" }),
    replyOf({ id: 5, thread: "gone too" }),
    replyOf({ id: 6, thread: "gone" }),
    replyOf({ id: 2, thread: "resolved" }),
    replyOf({ id: 3, thread: "waiting" }),
    replyOf({ id: 4, thread: "waiting" }),
  ];

  const threads = listedThreads([hidden, resolved, unresolved, waiting], new Map());

  const shown = {
    notice: ["copy", "retry"],
    reviews: ["r1", "r2"],
    sections: threadsBySection(threads, asAda),
    strays: straysOf(threads, replies),
  };

  const having = { to: repliesTo(replies), replying: undefined };

  expect(pullPlaces(shown, ["resolved", "hidden"], having)).toStrictEqual([
    "bar",
    "notice:copy",
    "notice:retry",
    "heading:reviews",
    "review:r1",
    "review:r2",
    "heading:waiting",
    "thread:waiting",
    "reply:3",
    "reply:4",
    "heading:unresolved",
    "thread:unresolved",
    "heading:resolved",
    "thread:resolved",
    "reply:2",
    "heading:hidden",
    "reply:1",
    "reply:6",
    "reply:5",
  ]);
  expect(pullPlaces({ ...shown, notice: [] }, ["reviews"], having).slice(0, 3)).toStrictEqual([
    "bar",
    "heading:reviews",
    "heading:waiting",
  ]);
});

test("a section that lists nothing has no heading to move to, nor has a pull request nobody's reviewed", () => {
  const nothing = {
    notice: [],
    reviews: [],
    sections: threadsBySection([], asAda),
    strays: [],
  };

  expect(pullPlaces(nothing, [], { to: () => [], replying: undefined })).toStrictEqual(["bar"]);
});

test("the thread reached at a place is the one there, or the one the reply there is pending to, with that reply, and there's none at any other", () => {
  const threads = listedThreads([waiting, unresolved], new Map());
  const replies = [replyOf({ id: 7, thread: "waiting" }), replyOf({ id: 8, thread: "gone" })];

  const elsewhere: ListPlace[] = ["bar", "heading:waiting", "reply:8", "reply:9", "thread:gone"];

  function reached(place: ListPlace) {
    const at = reachedAt(place, threads, replies);

    return [at?.listed.thread.id, at?.reply];
  }

  expect(reached("thread:unresolved")).toStrictEqual(["unresolved", undefined]);
  expect(reached("reply:7")).toStrictEqual(["waiting", "reply:7"]);
  expect(elsewhere.flatMap(reached).filter((each) => each !== undefined)).toStrictEqual([]);
});
