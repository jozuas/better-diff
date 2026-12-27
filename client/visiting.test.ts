import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { KeyboardFocus } from "./focus";
import type { OpenFile } from "./groups";
import type { Visitable } from "./review-keys";
import { revealer, toWritten, visiting } from "./visiting";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const first: OpenFile = { group: "modified", path: "a.txt" };
const second: OpenFile = { group: "staged", path: "b.txt" };

// What moves focus in a panel, with what it's asked for noted: which comment or thread, of which file,
// whether only the view of that file alone will do, and the files opened, as none of them shows.
function noted() {
  const done: unknown[] = [];

  const focus: Pick<KeyboardFocus, "toComment"> = {
    toComment: (key, file, open, alone = false) => {
      done.push(["to", key, file, alone]);
      open();
    },
  };

  return {
    done,
    focus,
    onOpen: (file: OpenFile) => {
      done.push(["open", file]);
    },
  };
}

test("keys move focus from what was last visited to the next, opening the file whose diff shows it, and say whether there was one", () => {
  const { done, focus, onOpen } = noted();

  let listed: Visitable[] = [
    { key: 1, file: first },
    { key: "thread:1", file: second },
  ];

  const { onStep, onVisit } = visiting(focus, () => ({ listed, onOpen }));

  expect([onStep(1), onStep(1)]).toStrictEqual([true, true]);
  expect(done).toStrictEqual([
    ["to", 1, first, false],
    ["open", first],
    ["to", "thread:1", second, false],
    ["open", second],
  ]);

  done.length = 0;
  onVisit(1);
  onStep(1);

  expect(done[0]).toStrictEqual(["to", "thread:1", second, false]);

  listed = [];
  done.length = 0;

  expect([onStep(1), done]).toStrictEqual([false, []]);
});

test("the review shows a comment or a thread in the view of its file alone, which it opens, with focus once the review has closed, and it stands out for three seconds", () => {
  const { done, focus, onOpen } = noted();

  const reveal = revealer(focus, (revealing) => {
    done.push(["revealing", revealing?.key]);
  });

  reveal("thread:1", first, onOpen);

  expect(done).toStrictEqual([
    ["open", first],
    ["revealing", "thread:1"],
  ]);

  vi.advanceTimersByTime(2999);

  expect(done.slice(2)).toStrictEqual([["to", "thread:1", first, true]]);

  vi.advanceTimersByTime(1);

  expect(done.slice(3)).toStrictEqual([["revealing", undefined]]);
});

test("one shown while another stands out stands out for three seconds of its own, though it's the same one again", () => {
  const { focus, onOpen } = noted();
  const standing: unknown[] = [];

  const reveal = revealer(focus, (revealing) => {
    standing.push(revealing?.key);
  });

  reveal(1, first, onOpen);
  vi.advanceTimersByTime(2000);
  reveal(1, first, onOpen);
  vi.advanceTimersByTime(2999);

  expect(standing).toStrictEqual([1, 1]);

  vi.advanceTimersByTime(1);

  expect(standing).toStrictEqual([1, 1, undefined]);
});

test("focus moves to a new comment once it's saved, unless its key started it, and not to one edited", () => {
  const backToComment = vi.fn<KeyboardFocus["backToComment"]>();
  const comment = { id: 7, path: "a.txt", side: "new" as const, line: 1, body: "Why?" };

  toWritten({ backToComment }, { kind: "edit", id: 3, body: "Why?" }, false);
  toWritten({ backToComment }, { kind: "add", comment }, true);

  expect(backToComment).not.toHaveBeenCalled();

  toWritten({ backToComment }, { kind: "add", comment }, false);

  expect(backToComment.mock.calls).toStrictEqual([[7]]);
});
