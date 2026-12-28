import { expect, test } from "vitest";

import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { repliesOf } from "./replying";
import type { Replying } from "./replying";

const { id: anew } = { id: undefined };

// What's written to a thread, as it starts, or as an edit of the reply with the ID.
function writing(thread: string, id: number | undefined = anew): Replying {
  return { pullRequest: replyOf().pullRequest, thread, id, said: "", where: "line" };
}

// The threads there are: one that can be resolved, which has its first comment, and eve's after, and one
// that's resolved.
const threads = [
  pullThread({ comments: [threadComment(), threadComment({ id: "c2", author: "eve" })] }),
  pullThread({ id: "t2", isResolved: true }),
];

const read = threadsRead({ url: replyOf().pullRequest, threads });
const { read: unread } = { read: undefined };

// The replies pending: one that isn't to resolve its thread, one that is, and one that was before eve
// wrote in it.
const plain = replyOf({ id: 1 });
const resolving = replyOf({ id: 2, resolves: ["c1", "c2"] });
const stale = replyOf({ id: 3, resolves: ["c1"] });

// The command that saves otherwise what's being written, if any does, as the pull request's read.
function otherwise(
  replying: Replying | undefined,
  pull: typeof read | undefined,
): string | undefined {
  return repliesOf({ replies: [plain, resolving, stale], onChange: () => {} }, pull, {
    replying,
    box: { written: () => "", onWrite: () => {}, asks: false, onCancel: () => {} },
    focus: { toListed: () => true },
    onStart: () => {},
    onEnd: () => {},
  }).otherwise?.command;
}

test("a reply can be saved to resolve its thread too, where that can be resolved, whatever others to it do, and an edit of one that won't any more as someone has written since", () => {
  expect(
    [writing("t1"), writing("t1", plain.id), writing("t1", stale.id)].map((each) =>
      otherwise(each, read),
    ),
  ).toStrictEqual(["saveAndResolve", "saveAndResolve", "saveAndResolve"]);
});

test("an edit of a reply that's to resolve its thread can be saved so that it doesn't", () => {
  expect(otherwise(writing("t1", resolving.id), read)).toBe("saveUnresolving");
});

test("a reply to a thread that's resolved, or gone, or one written while the pull request isn't read, can be saved only as it is", () => {
  expect(
    [writing("t2"), writing("t3"), undefined].map((each) => otherwise(each, read)),
  ).toStrictEqual([undefined, undefined, undefined]);
  expect(
    [writing("t1"), writing("t1", resolving.id)].map((each) => otherwise(each, unread)),
  ).toStrictEqual([undefined, undefined]);
});
