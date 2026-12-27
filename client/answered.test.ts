import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { answeredIn } from "./answered";

// Who wrote each of a thread's comments, ada reading it, and when each of the replies pending to it was
// saved, after which of the comments, or one that's gone since.
const said = fc
  .array(fc.constantFrom("ada", "grace", null), { minLength: 1, maxLength: 5 })
  .chain((authors) =>
    fc.record({
      authors: fc.constant(authors),
      saved: fc.array(fc.record({ after: fc.nat(authors.length), at: fc.nat(20) }), {
        maxLength: 4,
      }),
    }),
  );

type Said = typeof said extends fc.Arbitrary<infer Each> ? Each : never;

// When the viewer last saved one that's after everything others have written, if any is.
function lastAnswer({ authors, saved }: Said): number | undefined {
  const times = saved
    .filter(
      ({ after }) =>
        after < authors.length && authors.slice(after + 1).every((author) => author === "ada"),
    )
    .map(({ at }) => at);

  return times.toSorted((one, other) => other - one)[0];
}

test("a thread's answered since the viewer last saved a reply that's pending to it, after everything others have written in it", () => {
  fc.assert(
    fc.property(said, (given) => {
      const { authors, saved } = given;
      const comments = authors.map((author, id) => threadComment({ id: `c${id}`, author }));

      const replies = saved.map(({ after, at }, id) =>
        replyOf({ id: id + 1, answers: { last: `c${after}`, at } }),
      );

      expect(answeredIn([pullThread({ comments })], replies, "ada").get("t1")).toBe(
        lastAnswer(given),
      );
    }),
  );
});

test("a reply answers its own thread alone, and none where it doesn't say what it answers", () => {
  const threads = ["t1", "t2", "t3"].map((id) => pullThread({ id }));
  const answers = { last: "c1", at: 5 };

  const replies = [
    replyOf({ thread: "t2", answers }),
    replyOf({ id: 2, thread: "t3" }),
    replyOf({ id: 3, thread: "gone", answers }),
  ];

  expect([...answeredIn(threads, replies, "ada")]).toStrictEqual([["t2", 5]]);
});
