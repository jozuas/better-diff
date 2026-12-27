import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import { heldOf } from "./held-threads";
import { listedThreads } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import type { HeldThread } from "./thread-sections";

const ids = ["t1", "t2", "t3"];
const asAda = { viewer: "ada", isOwn: false, notes: new Map(), answered: new Map(), seen: [] };
const none: ReadonlySet<string> = new Set();

// The threads, by grace, those with the IDs resolved by ada.
function threadsWith(resolved: readonly string[]): ListedThread[] {
  return listedThreads(
    ids.map((id) =>
      pullThread({
        id,
        comments: [threadComment({ author: "grace" })],
        isResolved: resolved.includes(id),
        resolvedBy: "ada",
      }),
    ),
    new Map(),
  );
}

// Where focus is as something changes, whether what's listed is to stay then, and which threads are
// resolved, and have something new in them.
const moment = fc.record({
  focused: fc.option(fc.constantFrom(...ids), { nil: undefined }),
  stays: fc.boolean(),
  resolved: fc.subarray(ids),
  news: fc.subarray(ids),
});

type Moment = typeof moment extends fc.Arbitrary<infer Value> ? Value : never;

// What holds the thread after the last of the moments, if anything does: it as it was as focus came to it,
// if since then all's stayed where it is, or focus has been on it.
function heldAfter(moments: readonly Moment[], id: string): HeldThread[] {
  const lost = moments.findLastIndex(({ focused, stays }) => !stays && focused !== id);
  const since = moments.slice(lost + 1).find(({ focused }) => focused === id);

  return since === undefined
    ? []
    : [
        {
          id,
          section: since.resolved.includes(id) ? "resolved" : "unresolved",
          isNew: since.news.includes(id),
        },
      ];
}

test("a thread's held, in the section it was in as focus came to it, and as new as it was, until focus has left it and nothing's to stay where it is", () => {
  fc.assert(
    fc.property(fc.array(moment, { minLength: 1, maxLength: 8 }), (moments) => {
      let held: readonly HeldThread[] = [];

      for (const { focused, stays, resolved, news } of moments) {
        held = heldOf(held, { focused, stays }, threadsWith(resolved), new Set(news), asAda);
      }

      expect(held.toSorted((one, other) => one.id.localeCompare(other.id))).toStrictEqual(
        ids.flatMap((id) => heldAfter(moments, id)),
      );
    }),
  );
});

test("what's held is the same list while it's of the same threads, so that nothing shows again for it", () => {
  const threads = threadsWith([]);
  const one = heldOf([], { focused: "t1", stays: false }, threads, none, asAda);
  const two = heldOf(one, { focused: "t2", stays: true }, threads, none, asAda);

  expect(heldOf(one, { focused: "t1", stays: false }, threadsWith(["t1"]), none, asAda)).toBe(one);
  expect(heldOf(two, { focused: "t1", stays: true }, threads, none, asAda)).toBe(two);
  expect(heldOf(two, { focused: undefined, stays: true }, threads, none, asAda)).toBe(two);
  expect(two.map(({ id }) => id)).toStrictEqual(["t1", "t2"]);
});

test("a thread that isn't listed as focus comes to it, or while nobody's known to read it, is held in no section", () => {
  const on = { focused: "gone", stays: false };

  expect(heldOf([], on, threadsWith([]), none, asAda)).toStrictEqual([
    { id: "gone", section: undefined, isNew: false },
  ]);
  expect(heldOf([], { ...on, focused: "t1" }, threadsWith([]), none)).toStrictEqual([
    { id: "t1", section: undefined, isNew: false },
  ]);
});
