import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { repliesChangedBy } from "../shared/kept-replies";
import type { Reply, ReplyChange } from "../shared/replies";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { replySetAside, repliesOf } from "./replying";
import type { Replying } from "./replying";

const now = Date.UTC(2026, 11, 1);

beforeEach(() => {
  vi.useFakeTimers({ now });
});

afterEach(() => {
  vi.useRealTimers();
});

const page = replyOf().pullRequest;

const read = threadsRead({
  url: page,
  threads: [pullThread({ comments: [threadComment(), threadComment({ id: "c2" })] })],
});

// A reply being written to the thread, or an edit of the one with the ID.
function replyingTo(thread: string, id?: number): Replying {
  return { pullRequest: page, thread, id, said: "Done.", where: "line" };
}

// What the replies say, and answer, once what's written to a thread is saved: as a new reply, or an edit
// of the one with the ID.
function savedTo(thread: string, id?: number): unknown[] {
  const replies = id === undefined ? [] : [replyOf({ id })];
  let kept: readonly Reply[] = replies;

  function onChange(...made: ReplyChange[]): void {
    kept = repliesChangedBy(replies, made);
  }

  repliesOf({ replies, onChange }, read, {
    replying: replyingTo(thread, id),
    box: { written: () => "", onWrite: () => {}, asks: false, onCancel: () => {} },
    focus: { toListed: () => true },
    onStart: () => {},
    onEnd: () => {},
  }).onSave("After");

  return kept.map(({ body, answers }) => [body, answers]);
}

test("a reply that's saved, or edited, answers all that's in its thread then", () => {
  const answered = [["After", { last: "c2", at: now }]];

  expect(savedTo("t1")).toStrictEqual(answered);
  expect(savedTo("t1", 1)).toStrictEqual(answered);
});

test("one to a thread that's gone says nothing of what it answers", () => {
  const { nothing } = { nothing: undefined };

  expect(savedTo("gone")).toStrictEqual([["After", nothing]]);
});

test("one set aside while it's half written answers nothing, whatever the reply it edits did", () => {
  const answered = replyOf({ id: 1, answers: { last: "c2", at: 5 } });
  const { nothing } = { nothing: undefined };

  const after = repliesChangedBy(
    [answered],
    [
      ...replySetAside([answered], replyingTo("t1", 1), "Done, bu"),
      ...replySetAside([answered], replyingTo("t1"), "And"),
    ],
  );

  expect(after.map(({ body, answers }) => [body, answers])).toStrictEqual([
    ["Done, bu", nothing],
    ["And", nothing],
  ]);
});
