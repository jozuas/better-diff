import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { FocusedAt } from "./file-place";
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

// What moves focus in a panel, with what it's asked for noted: which comment or thread to move to, of
// which file, whether only the view of that file alone will do, which to show without, until when, and
// the files opened, as none of them shows.
function noted() {
  const done: unknown[] = [];

  const focus: Pick<KeyboardFocus, "toComment" | "showComment"> = {
    toComment: (key, file, open, alone = false) => {
      done.push(["to", key, file, alone]);
      open();
    },
    showComment: (key, file) => {
      done.push(["show", key, file]);

      return () => {
        done.push(["give up", key]);
      };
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

// As while focus is nowhere the files are.
function noFocus(): undefined {}

test("keys move focus from what was last visited to the next, opening the file whose diff shows it, and say whether there was one", () => {
  const { done, focus, onOpen } = noted();

  let listed: Visitable[] = [
    { key: 1, file: first, at: { path: "a.txt", line: 1 } },
    { key: "thread:1", file: second, at: { path: "b.txt", line: 1 } },
  ];

  const { onStep, onVisit } = visiting(focus, () => ({ listed, onOpen }), noFocus);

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

// Comments, each on the first line of its file, whose IDs are given with the files' paths.
function commentsIn(...files: readonly (readonly [key: number, path: string])[]): Visitable[] {
  return files.map(([key, path]) => ({
    key,
    file: { group: "modified", path },
    at: { path, line: 1 },
  }));
}

// What moves focus through those listed, from where it's said to be, and the keys of those it's asked
// to move to.
function moving(listed: readonly Visitable[]) {
  const { focus, onOpen } = noted();
  const asked: unknown[] = [];
  let focused: FocusedAt | undefined;

  const visits = visiting(
    {
      ...focus,
      toComment: (key) => {
        asked.push(key);
      },
    },
    () => ({ listed, onOpen }),
    () => focused,
  );

  return {
    asked,
    visits,
    onFocus: (path?: string, ...keys: string[]) => {
      focused = path === undefined ? undefined : { path, line: 0, keys };
    },
  };
}

test("keys move focus on from the file focus is in, in the order of the files, whichever was visited last, and from that while focus is in none", () => {
  const { asked, visits, onFocus } = moving(commentsIn([3, "c.txt"], [1, "a.txt"], [2, "b.txt"]));

  visits.onVisit(3);
  onFocus("b.txt");
  visits.onStep(1);
  visits.onVisit(2);
  onFocus("b.txt");
  visits.onStep(-1);
  visits.onVisit(1);
  onFocus();
  visits.onStep(1);

  expect(asked).toStrictEqual([2, 1, 2]);
});

test("keys pressed again before focus has moved go on from where it was asked to move", () => {
  const { asked, visits, onFocus } = moving(commentsIn([1, "a.txt"], [2, "b.txt"], [3, "c.txt"]));

  onFocus("a.txt");
  visits.onStep(1);
  visits.onStep(1);
  visits.onStep(1);
  visits.onStep(-1);

  expect(asked).toStrictEqual([1, 2, 3, 2]);

  asked.length = 0;
  visits.onVisit(2);
  visits.onStep(1);
  onFocus("a.txt", "thread:9");
  visits.onStep(1);
  onFocus("b.txt");
  visits.onStep(1);

  expect(asked).toStrictEqual([1, 1, 2]);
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

test("focus stays where it is once another's shown that leaves it there, before it could move to the first", () => {
  const { done, focus, onOpen } = noted();
  const reveal = revealer(focus, () => {});

  reveal(1, first, onOpen);
  reveal("thread:1", second, onOpen, false);
  vi.advanceTimersByTime(0);

  expect(done).toStrictEqual([
    ["open", first],
    ["open", second],
    ["show", "thread:1", second],
  ]);
});

test("a thread the sidebar reaches shows in its diff, which has as long to as it stands out for, with focus left where it is", () => {
  const { done, focus, onOpen } = noted();

  const reveal = revealer(focus, (revealing) => {
    done.push(["revealing", revealing?.key]);
  });

  reveal("thread:1", first, onOpen, false);
  vi.advanceTimersByTime(2999);

  const shown = [
    ["open", first],
    ["revealing", "thread:1"],
    ["show", "thread:1", first],
  ];

  expect(done).toStrictEqual(shown);

  vi.advanceTimersByTime(1);

  expect(done).toStrictEqual([...shown, ["revealing", undefined], ["give up", "thread:1"]]);
});
