import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Reply } from "../shared/replies";
import { pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { ListedThread } from "./pull-threads";
import { repliedOn, repliesInOrder, repliesListed } from "./replies-listed";

function threadOn(path: string, id: string): ListedThread {
  return {
    thread: pullThread({ id }),
    path,
    place: undefined,
    inCommits: undefined,
    target: undefined,
    file: undefined,
  };
}

const threads = [
  threadOn("a.txt", "t1"),
  threadOn("b.txt", "t2"),
  threadOn("a.txt", "t3"),
  threadOn("a.txt", "t4"),
];

const pending: fc.Arbitrary<Reply[]> = fc
  .array(fc.constantFrom("t1", "t2", "t3", "t4", "t5"), { maxLength: 8 })
  .map((each) => each.map((thread, at) => replyOf({ id: at + 1, thread })));

test("each reply pending is listed once, under the file of the thread it's to, or apart where the pull request has it no more", () => {
  fc.assert(
    fc.property(pending, (replies) => {
      const listed = repliesListed(replies, threads);
      const inOrder = repliesInOrder(listed);

      expect(inOrder.toSorted((one, other) => one.id - other.id)).toStrictEqual(replies);
      expect(listed.strays.every(({ thread }) => thread === "t5")).toBe(true);

      expect(
        listed.files.flatMap(({ path, replies: its }) =>
          its.map(({ reply, to }) => [to.path, to.thread.id, reply.thread === to.thread.id, path]),
        ),
      ).toStrictEqual(
        listed.files.flatMap(({ path, replies: its }) =>
          its.map(({ reply }) => [path, reply.thread, true, path]),
        ),
      );
      expect(listed.files.every(({ replies: its }) => its.length > 0)).toBe(true);
      expect(new Set(listed.files.map(({ path }) => path)).size).toBe(listed.files.length);
    }),
  );
});

test("a file's replies are in the order of the threads they're to, and of when they were made, and the first of those to a thread says which it's to", () => {
  const replies = ["t3", "t1", "t3", "t2"].map((thread, at) => replyOf({ id: at + 1, thread }));
  const { files } = repliesListed(replies, threads);

  expect(
    files.map(({ path, replies: its }) => [
      path,
      its.map(({ reply, isFirst }) => [reply.id, isFirst]),
    ]),
  ).toStrictEqual([
    [
      "a.txt",
      [
        [2, true],
        [1, true],
        [3, false],
      ],
    ],
    ["b.txt", [[4, true]]],
  ]);
});

test("a file's replies are headed apart from its comments", () => {
  expect(repliedOn("a.txt")).toBe("Replies on a.txt");
});
