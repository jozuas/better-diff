import * as fc from "fast-check";
import { assert, expect, test } from "vitest";

import type { ListPlace } from "./list-focus";
import { pullFocus } from "./pull-focus";
import type { PullPlace } from "./thread-sections";

const all: PullPlace[] = [
  "bar",
  "heading:reviews",
  "review:r1",
  "heading:waiting",
  "thread:t1",
  "reply:1",
  "thread:t2",
  "heading:resolved",
  "thread:t3",
];

// Where focus moves in a tab that lists the places, each of which takes focus while it shows.
function tab(shown: readonly PullPlace[] = all) {
  const moved: ListPlace[] = [];
  const focus = pullFocus();

  for (const place of all) {
    focus.add(place, {
      focus: () => {
        moved.push(place);
        focus.reached(place);
      },
    });
  }

  focus.lists({ shown, all });

  return { moved, focus };
}

test("the arrows go to the next place that shows, or the one before, and none from the ends, nor from one that isn't there", () => {
  const { focus } = tab();

  fc.assert(
    fc.property(fc.integer({ min: 0, max: all.length - 1 }), (at) => {
      const [place, ...after] = all.slice(at);

      assert(place !== undefined);

      expect(focus.stepFrom(place, 1)).toBe(after[0]);
      expect(focus.stepFrom(place, -1)).toBe(all.slice(0, at).at(-1));
    }),
  );
  expect([focus.stepFrom("thread:gone", 1), focus.stepFrom("thread:gone", -1)]).toStrictEqual([
    undefined,
    undefined,
  ]);
});

test("an arrow with Alt goes to the next section's heading, or the one before, which for what's in a section is its own", () => {
  const { focus } = tab();

  expect([focus.headingFrom("thread:t1", 1), focus.headingFrom("thread:t1", -1)]).toStrictEqual([
    "heading:resolved",
    "heading:waiting",
  ]);
  expect(focus.headingFrom("heading:waiting", 1)).toBe("heading:resolved");
  expect(focus.headingFrom("heading:waiting", -1)).toBe("heading:reviews");
  expect([focus.headingFrom("bar", 1), focus.headingFrom("bar", -1)]).toStrictEqual([
    "heading:reviews",
    undefined,
  ]);
  expect(focus.headingFrom("thread:t3", 1)).toBeUndefined();
});

test("focus is at the bar at first, and comes back to where it last was", () => {
  const { focus, moved } = tab();

  focus.toLast();
  focus.reached("thread:t2");
  focus.toLast();

  expect(moved).toStrictEqual(["bar", "thread:t2"]);
});

test("focus is at the bar at first wherever that's listed, and before anything is", () => {
  const { focus, moved } = tab([]);

  focus.lists({ shown: ["heading:reviews", "bar"], all: ["heading:reviews", "bar"] });
  focus.toLast();

  expect(moved).toStrictEqual(["bar"]);

  const unlisted = pullFocus();

  unlisted.add("bar", {
    focus: () => {
      moved.push("bar");
    },
  });
  unlisted.toLast();

  expect(moved).toStrictEqual(["bar", "bar"]);
});

test("focus comes back to the heading of the section what it was on is in, while that's collapsed", () => {
  const { focus, moved } = tab(
    all.filter((place) => !["thread:t1", "reply:1", "thread:t3"].includes(place)),
  );

  focus.toNearest("thread:t1");
  focus.toNearest("thread:t3");
  focus.toNearest("thread:t2");

  expect(moved).toStrictEqual(["heading:waiting", "heading:resolved", "thread:t2"]);
});

test("focus goes to a place that's listed at once, or to its section's heading while that's collapsed, and to one that's yet to be once it is", () => {
  const { focus, moved } = tab(all.filter((place) => place !== "thread:t3"));

  focus.toListed("thread:t1");
  focus.toListed("thread:t3");
  focus.toListed("reply:2");

  expect(moved).toStrictEqual(["thread:t1", "heading:resolved"]);

  focus.add("reply:2", {
    focus: () => {
      moved.push("reply:2");
    },
  });

  expect(moved.slice(2)).toStrictEqual(["reply:2"]);
});

test("once what focus was on is gone, it comes back to what has the place it had by then, as others before it had gone", () => {
  const { focus, moved } = tab();
  const unreviewed = all.filter((place) => !["heading:reviews", "review:r1"].includes(place));
  const without = unreviewed.filter((place) => place !== "thread:t1");

  focus.reached("thread:t1");
  focus.lists({ shown: unreviewed, all: unreviewed });
  focus.lists({ shown: without, all: without });
  focus.toLast();

  expect(moved).toStrictEqual(["reply:1"]);
});

test("once what focus was on is gone, it comes back to what has its place, or once that was the last, to what's then last", () => {
  const { focus, moved } = tab();
  const without = all.filter((place) => place !== "thread:t2");

  focus.reached("thread:t2");
  focus.lists({ shown: without, all: without });
  focus.toLast();

  expect(moved).toStrictEqual(["heading:resolved"]);

  focus.reached("thread:t3");

  const fewer = without.slice(0, -1);

  focus.lists({ shown: fewer, all: fewer });
  focus.toLast();

  expect(moved).toStrictEqual(["heading:resolved", "heading:resolved"]);
});

test("focus is never lost: wherever it was, and whatever shows then, it comes back to something that shows", () => {
  const some = fc.subarray(all.slice(1));

  const listing = fc.tuple(some, some).map(([shown, collapsed]) => {
    const isListed = new Set<PullPlace>(["bar", ...shown, ...collapsed]);

    return { shown: ["bar" as const, ...shown], all: all.filter((each) => isListed.has(each)) };
  });

  fc.assert(
    fc.property(
      fc.array(fc.tuple(listing, fc.constantFrom(...all)), { minLength: 1, maxLength: 6 }),
      listing,
      (steps, last) => {
        const { focus, moved } = tab();

        for (const [now, place] of steps) {
          focus.lists(now);
          focus.reached(place);
        }

        focus.lists(last);
        focus.toLast();

        expect(last.shown).toContain(moved.at(-1));
      },
    ),
  );
});

test("focus goes to the bar where there's nothing to come back to", () => {
  const { focus, moved } = tab();

  focus.lists({ shown: [], all: [] });
  focus.reached("thread:t1");
  focus.toLast();

  expect(moved).toStrictEqual(["bar"]);

  focus.lists({ shown: ["bar"], all: ["bar", "thread:t1"] });
  focus.toNearest("thread:t1");

  expect(moved).toStrictEqual(["bar", "bar"]);
});
