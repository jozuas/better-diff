import * as fc from "fast-check";
import { expect, test } from "vitest";

import { handedNote, otherNote } from "../test/handed";
import { pullThread, threadComment } from "../test/pull-threads";
import { listedThreads } from "./pull-threads";
import { describedBy, failedBut, failedToSend, partId, sentSaid, unsentOf } from "./unsent";
import type { Failed } from "./unsent";

const comments = [threadComment({ id: "c1" }), threadComment({ id: "c2", author: "grace" })];
const threads = ["t1", "t2", "t3"].map((id) => pullThread({ id, comments }));
const listed = listedThreads(threads, new Map());

const none: ReadonlyMap<string, number> = new Map();

const { nothing } = { nothing: undefined };

// Those listed with the IDs, as they were to be sent, by themselves, or together.
function failing(ids: readonly string[], given: Partial<Omit<Failed, "threads">> = {}): Failed {
  return failedToSend(
    { threads: listed.filter(({ thread }) => ids.includes(thread.id)) },
    { said: "Couldn't send: Refused.", at: 1000, isOfAll: false, ...given },
  );
}

const alone = failing(["t1"]);
const together = failing(["t2", "t3"], { said: "Couldn't send both: Refused.", isOfAll: true });

test("a thread that couldn't be sent from itself says why, and those that couldn't be sent together have it said of them all, not of each", () => {
  expect(unsentOf([alone, together], listed, none)).toStrictEqual({
    threads: new Map([["t1", "Couldn't send: Refused."]]),
    all: "Couldn't send both: Refused.",
  });
  expect(unsentOf([], listed, none)).toStrictEqual({ threads: new Map(), all: nothing });
});

test("of several tries to send threads together, the last says why", () => {
  const first = failing(["t1"], { said: "First", isOfAll: true });
  const last = failing(["t2"], { said: "Last", isOfAll: true });

  expect(unsentOf([first, last], listed, none).all).toBe("Last");
});

// Whether it's still said that the first two couldn't be sent, together, once they're as given.
function isSaid(given: Parameters<typeof pullThread>[0], answered = none): boolean {
  const now = [pullThread({ id: "t1", comments }), pullThread({ id: "t2", comments, ...given })];
  const both = failing(["t1", "t2"], { isOfAll: true });

  return unsentOf([both], listedThreads(now, new Map()), answered).all !== undefined;
}

test("that's said until one of them is resolved, or gone, or written in since, by anyone, or in a reply that's pending", () => {
  expect(isSaid({})).toBe(true);
  expect(isSaid({ isResolved: true })).toBe(false);
  expect(isSaid({ id: "gone" })).toBe(false);
  expect(isSaid({ comments: [...comments, threadComment({ id: "c3" })] })).toBe(false);
  expect([1000, 1001].map((at) => isSaid({}, new Map([["t2", at]])))).toStrictEqual([true, false]);
});

test("once threads are sent again, no try that had any of them is said to have failed, and the others are", () => {
  const ids = fc.subarray(["t1", "t2", "t3"], { minLength: 1 });

  fc.assert(
    fc.property(fc.array(ids, { maxLength: 5 }), ids, (tries, again) => {
      const sent = listed.filter(({ thread }) => again.includes(thread.id));
      const others = tries.filter((each) => again.every((id) => !each.includes(id)));

      expect(
        failedBut(
          tries.map((each) => failing(each)),
          { threads: sent },
        ),
      ).toStrictEqual(others.map((each) => failing(each)));
    }),
  );
});

test("a thread's described by each part of what's said of sending it, while there's something to say: of the agent it was last sent to, or why it couldn't be sent, or both", () => {
  const note = handedNote();

  const sends = {
    notes: new Map([
      ["t1", note],
      ["t2", note],
    ]),
    unsent: {
      threads: new Map([
        ["t2", "Refused."],
        ["t3", "Refused."],
      ]),
    },
  };

  const ids = ["t1", "t2", "t3", "t4"].map((id) => ({ id }));

  expect(ids.map((thread) => sentSaid(sends, thread))).toStrictEqual([
    { note, why: nothing },
    { note, why: "Refused." },
    { note: nothing, why: "Refused." },
    nothing,
  ]);
  expect(ids.map((thread) => describedBy(sends, thread, "said"))).toStrictEqual([
    "said-0",
    "said-0 said-why",
    "said-why",
    nothing,
  ]);
});

test("a thread's described by how long an agent has had it, or since when it's over, after what's said of that agent, and before what's said of the others that still have it", () => {
  const note = handedNote({ since: 1000, others: [otherNote("a2"), otherNote("a3")] });

  const sends = {
    notes: new Map([["t1", note]]),
    unsent: { threads: new Map([["t1", "Refused."]]) },
  };

  expect(describedBy(sends, { id: "t1" }, "said")).toBe(
    ["said-0", "said-since", "said-1", "said-2", "said-why"].join(" "),
  );
  expect([partId("said", 0), partId("said", "since")]).toStrictEqual(["said-0", "said-since"]);
});
