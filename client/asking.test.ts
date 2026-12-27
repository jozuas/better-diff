import * as fc from "fast-check";
import { expect, test } from "vitest";

import { askedNow, askPressed, questionShown } from "./asking";
import type { Askable, Asking } from "./asking";

const key = fc.constantFrom("a", "b");

const askable = fc.oneof(
  fc.constantFrom<Askable>("never", "finding"),
  key.map((each) => ({ key: each })),
);

// What can happen to the question: what it would ask changes, or it's pressed, once it can have been
// read, or before that, or it's taken back.
type Step =
  | { kind: "becomes"; now: Askable }
  | { kind: "press"; isReadable: boolean }
  | { kind: "cancel" };

const step = fc.oneof(
  { weight: 2, arbitrary: askable.map((now): Step => ({ kind: "becomes", now })) },
  { weight: 4, arbitrary: fc.boolean().map((isReadable): Step => ({ kind: "press", isReadable })) },
  { weight: 1, arbitrary: fc.constant<Step>({ kind: "cancel" }) },
);

// Runs the steps, and says of each post which question it answered, by the one that showed then.
function answered(steps: readonly Step[]): { shown: unknown; now: Askable }[] {
  const posts: { shown: unknown; now: Askable }[] = [];
  let asking: Asking = "nothing";
  let now: Askable = "never";

  for (const each of steps) {
    if (each.kind === "becomes") {
      ({ now } = each);
      asking = askedNow(asking, now);
    } else if (each.kind === "cancel") {
      asking = "nothing";
    } else {
      const shown = questionShown(asking, now);
      const pressed = askPressed(asking, now, each.isReadable);

      ({ asking } = pressed);

      if (pressed.posts) {
        posts.push({ shown, now });
      }
    }
  }

  return posts;
}

test("nothing's posted but by an answer to a question that showed, which asked of just what would be", () => {
  fc.assert(
    fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
      for (const { shown, now } of answered(steps)) {
        expect(now).toStrictEqual({ key: shown });
      }
    }),
    {
      examples: [
        [
          [
            { kind: "becomes", now: { key: "a" } },
            { kind: "press", isReadable: true },
            { kind: "press", isReadable: true },
          ],
        ],
      ],
    },
  );
});

test("pressing asks, and pressing again answers it, but not before it can have been read", () => {
  const review = { key: "a" };
  const { asking } = askPressed("nothing", review, true);

  expect(asking).toStrictEqual(review);
  expect(questionShown(asking, review)).toBe("a");
  expect(askPressed(asking, review, false)).toStrictEqual({ asking, posts: false });
  expect(askPressed(asking, review, true)).toStrictEqual({ asking: "nothing", posts: true });
});

test("pressing while it isn't known what would be posted asks as soon as it is", () => {
  const { asking } = askPressed("nothing", "finding", true);

  expect(asking).toBe("soon");
  expect(askPressed(asking, "finding", true)).toStrictEqual({ asking: "soon", posts: false });
  expect(askedNow(asking, "finding")).toBe("soon");
  expect(askedNow(asking, { key: "a" })).toStrictEqual({ key: "a" });
});

test("pressing asks nothing where nothing can be posted", () => {
  expect(askPressed("nothing", "never", true)).toStrictEqual({ asking: "nothing", posts: false });
  expect(askPressed({ key: "a" }, "never", true)).toStrictEqual({
    asking: "nothing",
    posts: false,
  });
  expect(askedNow("soon", "never")).toBe("nothing");
});

test("the question goes once it would be another, or nothing can be posted, and stays as it was while it's found out", () => {
  const asking = { key: "a" };

  expect(askedNow(asking, { key: "a" })).toBe(asking);
  expect(askedNow(asking, { key: "b" })).toBe("nothing");
  expect(askedNow(asking, "never")).toBe("nothing");
  expect(askedNow(asking, "finding")).toBe(asking);
  expect(askedNow("nothing", { key: "a" })).toBe("nothing");
});

test("no question shows but the one asked, while that's the one to ask", () => {
  expect(
    (["never", "finding", { key: "b" }] as const).map((now) => questionShown({ key: "a" }, now)),
  ).toStrictEqual([undefined, undefined, undefined]);
  expect(
    (["nothing", "soon"] as const).map((asking) => questionShown(asking, { key: "a" })),
  ).toStrictEqual([undefined, undefined]);
});

test("pressing where another question would be asked asks that", () => {
  expect(askPressed({ key: "a" }, { key: "b" }, true)).toStrictEqual({
    asking: { key: "b" },
    posts: false,
  });
});
