import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread } from "../shared/pull-threads";
import { pullThread, threadComment } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { answeredIn, isAnsweredSince } from "./answered";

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

// Whether the viewer has answered the thread since it was sent with that comment its last, in a reply
// pending to the one with the ID since then, or in it.
function isAnsweredBy(thread: PullThread, last: string, [to, at]: [string, number]): boolean {
  const by = { viewer: "ada", answered: new Map([[to, at]]) };

  return isAnsweredSince(thread, { last, sent: 10 }, by);
}

test("a thread's answered since it was sent once the viewer has written after what was its last comment then, or saved a reply later, whoever else has written", () => {
  fc.assert(
    fc.property(said, fc.nat(4), ({ authors }, nth) => {
      const at = nth % authors.length;
      const comments = authors.map((author, id) => threadComment({ id: `c${id}`, author }));
      const thread = pullThread({ comments });
      const hasWritten = authors.slice(at + 1).includes("ada");

      expect(isAnsweredBy(thread, `c${at}`, ["t2", 20])).toBe(hasWritten);
      expect(
        [10, 11].map((then) => isAnsweredBy(thread, `c${at}`, [thread.id, then])),
      ).toStrictEqual([hasWritten, true]);
    }),
  );
});
