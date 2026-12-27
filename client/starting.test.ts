import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { draftList, isStillRead, nothingWritten, writtenOf } from "./being-written";
import type { BeingWritten, HeldDraft } from "./being-written";
import type { Editing } from "./comments";
import type { KeyboardFocus } from "./focus";
import type { FileInto } from "./focus-into";
import type { Replying } from "./replying";
import { goingOn, starting } from "./starting";
import type { DraftPlace } from "./starting";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const file: FileInto = { group: "modified", path: "a.txt" };

const comment: Editing = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const other: Editing = { ...comment, target: { ...comment.target, line: 9 } };
const edit: Editing = { ...comment, id: 1, said: "Why?" };
const inReview: Editing = { ...edit, where: "list" };
const reply: Replying = { thread: "t1", id: undefined, said: "", where: "line" };
const inTab: Replying = { ...reply, where: "list" };
const replyInReview: Replying = { ...reply, id: 1, said: "Done.", where: "review" };

const allRead = {
  threads: [],
  isReadingThreads: false,
  isReadingDiffs: false,
  listed: undefined,
};

function noFile(): undefined {}

function noList(): undefined {}

// What starts one in a panel, with the draft given being written, and what's done as it does:
// whether a box shows the draft, or else which file does, if one does.
function view(
  draft: HeldDraft,
  { shows = false, ...given }: Partial<DraftPlace> & { shows?: boolean },
) {
  const done: unknown[] = [];
  let now = draft;

  const focus: Pick<KeyboardFocus, "stayOnComment" | "backToComment" | "toComment" | "toSidebar"> =
    {
      stayOnComment: (key) => {
        done.push(["stay", key]);

        return shows;
      },
      backToComment: (key) => {
        done.push(["back", key]);
      },
      toComment: (key, opened, open) => {
        done.push(["to", key, opened]);
        open();
      },
      toSidebar: (place, tab) => {
        done.push(["sidebar", place, tab]);
      },
    };

  const store = {
    now: () => now,
    put: (next: HeldDraft) => {
      now = next;
    },
  };

  function placeNow(): DraftPlace {
    return {
      fileOf: () => file,
      isReading: (writing) => isStillRead(writing, allRead),
      listOf: (writing) => draftList(writing, () => true),
      onOpen: (opened) => {
        done.push(["open", opened]);
      },
      keys: {
        open: () => {
          done.push("open review");

          return true;
        },
        close: () => {
          done.push("close review");
        },
      },
      onPull: () => {
        done.push("show tab");
      },
      ...given,
    };
  }

  return {
    done,
    now: () => now,
    start: starting(focus, store, placeNow),
    goOn: goingOn(focus, store, placeNow),
  };
}

test("starting one has it be written, with focus in its box once it shows, or at once where it's the one there", () => {
  const { done, now, start } = view(nothingWritten, {});

  expect(start(comment)).toBe(true);
  expect(now()).toStrictEqual(writtenOf(comment, ""));

  start(comment);
  start(other);
  vi.runAllTimers();

  expect(done).toStrictEqual([
    ["back", "draft"],
    ["stay", "draft"],
    ["back", "draft"],
  ]);
  expect(now().writing).toBe(other);
});

test.each<[string, BeingWritten]>([
  ["a comment that's", comment],
  ["an edit", edit],
  ["a reply", reply],
])(
  "starting one that would lose %s written under its line goes to that at once, in its box, with the review out of its way, and has it ask",
  (_name, writing) => {
    const draft = writtenOf(writing, "Half a thought");
    const { done, now, start } = view(draft, { shows: true });

    expect(start(other)).toBe(false);
    expect(now()).toStrictEqual({ ...draft, losing: "asked" });
    expect(done).toStrictEqual(["close review"]);

    vi.runAllTimers();

    expect(done).toStrictEqual(["close review", ["stay", "draft"]]);
    expect(now()).toStrictEqual({ ...draft, losing: "asked" });
  },
);

test.each<[string, BeingWritten]>([
  ["a comment written under its line", comment],
  ["an edit written in the review, while that's closed", inReview],
  ["an edit of a reply written in the review, while that's closed", replyInReview],
  ["a reply written in its thread's row, while that doesn't show", inTab],
])("%s goes on under its line, in its file, once that's opened", (_name, writing) => {
  const draft = writtenOf(writing, "Half a thought");
  const { done, now, start } = view(draft, {});

  start(other);
  vi.runAllTimers();

  expect(done.filter((each) => each !== "close review")).toStrictEqual([
    ["stay", "draft"],
    ["to", "draft", file],
    ["open", file],
  ]);
  expect(now()).toStrictEqual({
    ...draft,
    writing: { ...writing, where: "line" },
    losing: "asked",
  });
});

test.each<[string, BeingWritten, string[]]>([
  ["an edit in the review, which stays open", inReview, []],
  ["an edit of a reply there, which it stays open for too", replyInReview, []],
  ["a reply in its thread's row, with the review closed", inTab, ["close review"]],
])("%s goes on there, while that shows it", (_name, writing, before) => {
  const draft = writtenOf(writing, "Half a thought");
  const { done, now, start } = view(draft, { shows: true });

  start(other);

  expect(now()).toStrictEqual({ ...draft, losing: "asked" });

  vi.runAllTimers();

  expect(done).toStrictEqual([...before, ["stay", "draft"]]);
  expect(now()).toStrictEqual({ ...draft, losing: "asked" });
});

test.each<[string, BeingWritten, unknown[]]>([
  ["an edit written under its line goes on in the review", edit, ["open review"]],
  ["one written in the review does too", inReview, ["open review"]],
  [
    "a reply written under its line goes on in its thread's row",
    reply,
    ["show tab", ["sidebar", "draft", "pull"]],
  ],
  ["one written in its thread's row does too", inTab, ["show tab", ["sidebar", "draft", "pull"]]],
])("while no diff shows the line, %s, once that shows", (_name, writing, after) => {
  const draft = writtenOf(writing, "Half a thought");
  const { done, now, start } = view(draft, { fileOf: noFile });

  expect(start(other)).toBe(false);
  expect(now().writing).toStrictEqual({ ...writing, where: "list" });

  vi.runAllTimers();

  expect(done.filter((each) => each !== "close review")).toStrictEqual([
    ["stay", "draft"],
    ...after,
  ]);
});

test("while no diff shows its line, an edit of a reply written in the review, since closed, goes on in its thread's row", () => {
  const draft = writtenOf(replyInReview, "Half a thought");
  const { done, now, start } = view(draft, { fileOf: noFile });

  expect(start(other)).toBe(false);

  vi.runAllTimers();

  expect(done).toStrictEqual([["stay", "draft"], "show tab", ["sidebar", "draft", "pull"]]);
  expect(now()).toStrictEqual({
    ...draft,
    writing: { ...replyInReview, where: "list" },
    losing: "asked",
  });
});

test("the review closes before what's being written goes on in the pull request's tab", () => {
  const { done, start } = view(writtenOf(reply, "Half a thought"), { fileOf: noFile });

  start(other);

  expect(done).toStrictEqual(["close review"]);
});

test("a draft whose file's diffs are still being read asks, where it is, rather than its words go on in the next, and an edit goes on in the review once no box shows it", () => {
  const reading = { fileOf: noFile, isReading: () => true };

  for (const writing of [comment, reply, edit]) {
    const draft = writtenOf(writing, "Half a thought");
    const { done, now, start } = view(draft, { ...reading, shows: true });

    expect(start(other)).toBe(false);

    vi.runAllTimers();

    expect(done).toStrictEqual(["close review", ["stay", "draft"]]);
    expect(now()).toStrictEqual({ ...draft, losing: "asked" });
  }

  const { done, now, start } = view(writtenOf(edit, "Half a thought"), reading);

  start(other);
  vi.runAllTimers();

  expect(done).toStrictEqual(["close review", ["stay", "draft"], "open review"]);
  expect(now()).toStrictEqual({ writing: inReview, text: "Half a thought", losing: "asked" });
});

test("while a draft shows nowhere, its words go on in one that's started, but starting an edit has the bar under the diff ask", () => {
  const nowhere = { fileOf: noFile, listOf: noList };

  for (const writing of [comment, reply]) {
    const draft = writtenOf(writing, "Half a thought");
    const { done, now, start } = view(draft, nowhere);

    expect(start(other)).toBe(true);
    expect(now()).toStrictEqual({ ...draft, writing: other });
    expect(done).toStrictEqual([["back", "draft"]]);
  }

  const { done, now, start } = view(writtenOf(comment, "Half a thought"), nowhere);

  start(inReview);
  vi.runAllTimers();

  expect(done).toStrictEqual(["close review", ["stay", "draft"]]);
  expect(now().writing).toStrictEqual(comment);
});

test("going on with what's being written has focus in its box, with the review out of its way, and asks nothing", () => {
  const draft = writtenOf(comment, "Half a thought");
  const { done, now, goOn } = view(draft, { shows: true });

  goOn();
  vi.runAllTimers();

  expect(done).toStrictEqual(["close review", ["stay", "draft"]]);
  expect(now()).toStrictEqual(draft);
});

test("going on with nothing being written does nothing", () => {
  const { done, now, goOn } = view(nothingWritten, {});

  goOn();
  vi.runAllTimers();

  expect(done).toStrictEqual([]);
  expect(now()).toBe(nothingWritten);
});
