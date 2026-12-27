import * as fc from "fast-check";
import { expect, test } from "vitest";

import { askedNow, askPressed, isToAsk, questionShown } from "./asking";
import type { Askable, Asking } from "./asking";

const key = fc.constantFrom("a", "b");

const askable = fc.oneof(
  fc.constantFrom<Askable>("never", "finding"),
  key.map((each) => ({ key: each })),
);

// What can happen to the question: what it would ask changes, while the pull request is being read or not,
// or it has been read again to ask, or it's pressed, once it can have been read, or before that, or it's
// taken back.
type Step =
  | { kind: "becomes"; now: Askable; isReading: boolean }
  | { kind: "read" }
  | { kind: "press"; isReadable: boolean }
  | { kind: "cancel" };

const step = fc.oneof(
  {
    weight: 2,
    arbitrary: fc.record(
      { kind: fc.constant("becomes" as const), now: askable, isReading: fc.boolean() },
      { noNullPrototype: true },
    ),
  },
  { weight: 3, arbitrary: fc.constant<Step>({ kind: "read" }) },
  { weight: 4, arbitrary: fc.boolean().map((isReadable): Step => ({ kind: "press", isReadable })) },
  { weight: 1, arbitrary: fc.constant<Step>({ kind: "cancel" }) },
);

// Runs the steps, and says of each post which question it answered, by the one that showed then.
function answered(steps: readonly Step[]): { shown: unknown; now: Askable }[] {
  const posts: { shown: unknown; now: Askable }[] = [];
  let asking: Asking = "nothing";
  let now: Askable = "never";
  let isReading = false;

  for (const each of steps) {
    if (each.kind === "becomes") {
      ({ now, isReading } = each);
    } else if (each.kind === "read") {
      asking = asking === "reading" ? "soon" : asking;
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

    asking = askedNow(asking, now, isReading);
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
            { kind: "becomes", now: { key: "a" }, isReading: false },
            { kind: "press", isReadable: true },
            { kind: "read" },
            { kind: "press", isReadable: true },
          ],
        ],
      ],
    },
  );
});

const review = { key: "a" };

test("pressing asks once the pull request has been read again, and pressing again answers it, but not before it can have been read", () => {
  expect(askPressed("nothing", review, true)).toStrictEqual({ asking: "reading", posts: false });
  expect(askedNow("reading", review, false)).toBe("reading");
  expect(askedNow("soon", review, false)).toStrictEqual(review);
  expect(askPressed(review, review, false)).toStrictEqual({ asking: review, posts: false });
  expect(askPressed(review, review, true)).toStrictEqual({ asking: "nothing", posts: true });
});

test("what's asked once it's known what would be posted isn't asked before, nor while what's known may change", () => {
  expect(askPressed("nothing", "finding", true)).toStrictEqual({ asking: "reading", posts: false });
  expect(askedNow("soon", "finding", false)).toBe("soon");
  expect(askedNow("soon", review, true)).toBe("soon");
  expect(askedNow("soon", review, false)).toStrictEqual(review);
});

test("pressing again before it's asked leaves it to be", () => {
  expect(
    (["reading", "soon"] as const).map((asking) => askPressed(asking, review, true)),
  ).toStrictEqual([
    { asking: "reading", posts: false },
    { asking: "soon", posts: false },
  ]);
  expect((["nothing", "reading", "soon", review] as const).map(isToAsk)).toStrictEqual([
    false,
    true,
    true,
    false,
  ]);
});

test("pressing asks nothing where nothing can be posted", () => {
  expect(askPressed("nothing", "never", true)).toStrictEqual({ asking: "nothing", posts: false });
  expect(askPressed({ key: "a" }, "never", true)).toStrictEqual({
    asking: "nothing",
    posts: false,
  });
  expect(askedNow("soon", "never", false)).toBe("nothing");
  expect(askedNow("soon", "never", true)).toBe("nothing");
});

test("the question goes once it would be another, or nothing can be posted, and stays as it was while it's found out, or the pull request's read again", () => {
  const asking = { key: "a" };

  expect([false, true].map((isReading) => askedNow(asking, { key: "a" }, isReading))).toStrictEqual(
    [asking, asking],
  );
  expect(askedNow(asking, { key: "b" }, false)).toBe("nothing");
  expect(askedNow(asking, "never", false)).toBe("nothing");
  expect(askedNow(asking, "finding", false)).toBe(asking);
  expect(askedNow("nothing", { key: "a" }, false)).toBe("nothing");
});

test("no question shows but the one asked, while that's the one to ask", () => {
  expect(
    (["never", "finding", { key: "b" }] as const).map((now) => questionShown({ key: "a" }, now)),
  ).toStrictEqual([undefined, undefined, undefined]);
  expect(
    (["nothing", "reading", "soon"] as const).map((asking) => questionShown(asking, { key: "a" })),
  ).toStrictEqual([undefined, undefined, undefined]);
});

test("pressing where another question would be asked asks anew", () => {
  expect(askPressed({ key: "a" }, { key: "b" }, true)).toStrictEqual({
    asking: "reading",
    posts: false,
  });
});
