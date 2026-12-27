import { expect, test } from "vitest";

import { changesTo, pendingWorld, posts, settles } from "../test/posting-cases";
import type { Item } from "../test/posting-cases";
import { pendingIn } from "../test/posting-checks";
import { goThrough, reviewsIn } from "../test/posting-steps";
import type { Operation, World } from "../test/posting-world";

const items: Item[] = ["one", "message"];

// The moments a review's posted through until what it posted is cleared, by what's asked just after, as
// the nth of those.
const moments: [Operation["to"], number][] = [
  ["keeps", 1],
  ["keeps", 2],
  ["mine", 1],
  ["keep", 1],
  ["create", 1],
  ["keep", 2],
  ["keeps", 3],
  ["mine", 2],
  ["submit", 1],
  ["keeps", 4],
];

function bodiesIn({ reviews }: World): string[] {
  return reviews.map(({ body }) => body);
}

test.each(moments)(
  "what's typed after the message as it's being posted, just before the %s that's number %d, is all that pends of it, and that's said, and it can be posted then",
  async (to, nth) => {
    const typed = changesTo(items, "message\n\nAnd this");

    const { came, world } = await goThrough(posts("a", items), pendingWorld(items), {
      to,
      nth,
      happens: [typed],
    });

    expect(came).toMatchObject({ kind: "posted", comments: 1, since: "added" });
    expect(bodiesIn(world)).toStrictEqual(["message"]);
    expect(pendingIn(world)).toStrictEqual(["And this"]);

    const told = await goThrough(settles("b", 0, "a"), world);

    expect(told.came).toMatchObject({ came: { hasMessage: true, since: "added" } });
  },
);

test("a message changed otherwise once the review's being posted is posted as it was, and pends as it's been changed", async () => {
  const { came, world } = await goThrough(posts("a", items), pendingWorld(items), {
    to: "mine",
    happens: [changesTo(items, "Another")],
  });

  expect(came).toMatchObject({ kind: "posted", comments: 1, since: "changed" });
  expect(bodiesIn(world)).toStrictEqual(["message"]);
  expect(pendingIn(world)).toStrictEqual(["Another"]);
});

test("nothing's posted, or left on GitHub, where the message is gone before it's submitted", async () => {
  const { came, world } = await goThrough(posts("a", items), pendingWorld(items), {
    to: "mine",
    nth: 1,
    happens: [changesTo(items, " \n")],
  });

  expect(came).toMatchObject({ kind: "stopped", why: "changed" });
  expect(reviewsIn(world)).toStrictEqual([]);
  expect(pendingIn(world)).toStrictEqual(["one", " \n"]);
});

test("a message written as a review without one is being posted pends", async () => {
  const { came, world } = await goThrough(posts("a", ["one"]), pendingWorld(["one"]), {
    to: "mine",
    happens: [changesTo(["one"], "Hm")],
  });

  expect(came).toMatchObject({ kind: "posted", comments: 1, since: "added" });
  expect(bodiesIn(world)).toStrictEqual([""]);
  expect(pendingIn(world)).toStrictEqual(["Hm"]);
});

test("nothing's said to be written since in the message of a review that's posted as it is", async () => {
  const { came } = await goThrough(posts("a", items), pendingWorld(items));

  expect(came).toMatchObject({ kind: "posted" });
  expect(came).not.toHaveProperty("since");
});
