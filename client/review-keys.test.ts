import { expect, test, vi } from "vitest";

import { commentCommand, reviewKeys } from "./review-keys";
import type { ReviewTargets } from "./review-keys";

test("the review opens with what last asked to open it, until it no longer does, and then nothing does", () => {
  const keys = reviewKeys();
  const first = vi.fn<() => void>();
  const second = vi.fn<() => void>();

  expect(keys.open()).toBe(false);

  const removeFirst = keys.addOpener(first);

  expect(keys.open()).toBe(true);

  const removeSecond = keys.addOpener(second);

  removeFirst();

  expect(keys.open()).toBe(true);

  removeSecond();

  expect(keys.open()).toBe(false);
  expect([first.mock.calls.length, second.mock.calls.length]).toStrictEqual([1, 1]);
});

test("the review closes with what last said how, while it does, and else nothing does", () => {
  const keys = reviewKeys();
  const close = vi.fn<() => void>();

  keys.close();

  const remove = keys.addCloser(close);

  keys.close();
  remove();
  keys.close();

  expect(close.mock.calls).toStrictEqual([[]]);
});

test("the review sent is restored with what does, apart from what opens the review, and else nothing is", () => {
  const keys = reviewKeys();
  const open = vi.fn<() => void>();
  const restore = vi.fn<() => void>();

  keys.addOpener(open);

  expect(keys.restore()).toBe(false);

  const remove = keys.addRestorer(restore);

  expect(keys.restore()).toBe(true);

  remove();

  expect(keys.restore()).toBe(false);
  expect([restore.mock.calls, open.mock.calls]).toStrictEqual([[[]], []]);
});

test("keys move through the comments with what does, and do nothing while it says there's none, or nothing does", () => {
  const keys = reviewKeys();
  const step = vi.fn<ReviewTargets["step"]>((by) => by === 1);

  expect(keys.step(1)).toBe(false);

  const remove = keys.addSteps(step);

  expect([keys.step(1), keys.step(-1)]).toStrictEqual([true, false]);

  remove();

  expect(keys.step(1)).toBe(false);
  expect(step.mock.calls).toStrictEqual([[1], [-1]]);
});

test("keys move through the threads with what does, apart from the comments, and do nothing while it says there's none, or nothing does", () => {
  const keys = reviewKeys();
  const step = vi.fn<ReviewTargets["step"]>(() => true);
  const stepThread = vi.fn<ReviewTargets["stepThread"]>((by) => by === 1);

  keys.addSteps(step);

  expect(keys.stepThread(1)).toBe(false);

  const remove = keys.addThreadSteps(stepThread);

  expect([keys.stepThread(1), keys.stepThread(-1)]).toStrictEqual([true, false]);

  remove();

  expect(keys.stepThread(1)).toBe(false);
  expect([step.mock.calls, stepThread.mock.calls]).toStrictEqual([[], [[1], [-1]]]);
});

test("a key sends the unresolved threads with what does, and does nothing while it says there's none, or nothing does", () => {
  const keys = reviewKeys();
  const send = vi.fn<ReviewTargets["sendThreads"]>().mockReturnValueOnce(true);

  expect(keys.sendThreads()).toBe(false);

  const remove = keys.addThreadSending(send.mockReturnValue(false));

  expect([keys.sendThreads(), keys.sendThreads()]).toStrictEqual([true, false]);

  remove();

  expect(keys.sendThreads()).toBe(false);
  expect(send).toHaveBeenCalledTimes(2);
});

test("a key sends the comment it's pressed on with what does, by its ID, and does nothing once nothing does", () => {
  const keys = reviewKeys();
  const send = vi.fn<(id: number) => void>();
  const remove = keys.addCommentSending(send);

  keys.sendComment(3);
  remove();
  keys.sendComment(4);

  expect(send.mock.calls).toStrictEqual([[3]]);
});

// What each command does with focus on a comment, or on one of its buttons, and whether it's said to
// do anything.
function commanded(command: Parameters<typeof commentCommand>[0], own: boolean, sends = true) {
  const done: string[] = [];

  function onSend(): void {
    done.push("send");
  }

  const handled = commentCommand(command, own, {
    onStep: (by) => {
      done.push(`step ${String(by)}`);

      return true;
    },
    onLines: () => {
      done.push("lines");
    },
    onEdit: () => {
      done.push("edit");
    },
    onDelete: () => {
      done.push("delete");
    },
    onSend: sends ? onSend : undefined,
  });

  return { done, handled };
}

test.each([
  ["nextComment", "step 1"],
  ["previousComment", "step -1"],
  ["toLines", "lines"],
  ["edit", "edit"],
  ["delete", "delete"],
  ["send", "send"],
] as const)("with focus on a comment, its key for %s does that: %s", (command, does) => {
  expect(commanded(command, true)).toStrictEqual({ done: [does], handled: true });
});

test("the key that sends a comment does nothing on one that goes to no agent by itself", () => {
  expect(commanded("send", true, false).done).toStrictEqual([]);
});

test("pressing Enter on one of a comment's buttons presses the button, rather than edit the comment, and its other keys do as they do on the comment", () => {
  expect(commanded("edit", false)).toStrictEqual({ done: [], handled: false });
  expect(commanded("delete", false)).toStrictEqual({ done: ["delete"], handled: true });
  expect(commanded("toLines", false)).toStrictEqual({ done: ["lines"], handled: true });
});
