import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { replyOf } from "../test/replies";
import { leftOrAsked, nothingWritten, writtenOf } from "./being-written";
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
const { pullRequest } = replyOf();
const reply: Replying = { pullRequest, thread: "t1", id: undefined, said: "", where: "line" };

function noFile(): undefined {}

// What starts one in a panel, with the draft given being written, and what's done as it does:
// whether a box shows the draft, or else which file does, if one does.
function view(
  draft: HeldDraft,
  { shows = false, fileOf = () => file }: Partial<DraftPlace> & { shows?: boolean } = {},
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

  const place: DraftPlace = {
    fileOf,
    isReading: () => false,
    onOpen: (opened) => {
      done.push(["open", opened]);
    },
    keys: {
      close: () => {
        done.push("close review");
      },
    },
    onPull: () => {
      done.push("show tab");
    },
  };

  return {
    done,
    now: () => now,
    start: starting(focus, store, (held) => {
      done.push(["aside", held, now.writing]);
    }),
    goOn: goingOn(focus, store, () => place),
  };
}

test("starting one has it be written, with focus in its box once it shows, or at once where it's the one there", () => {
  const { done, now, start } = view(nothingWritten);

  start(comment);
  expect(now()).toStrictEqual(writtenOf(comment, ""));

  start(comment);
  start(other);

  expect(done).toStrictEqual([
    ["back", "draft"],
    ["stay", "draft"],
    ["back", "draft"],
  ]);
  expect(now().writing).toBe(other);
});

test.each<[string, BeingWritten]>([
  ["a comment", comment],
  ["an edit", { ...comment, id: 1, said: "Why?" }],
  ["a reply", reply],
])(
  "starting another while %s is half written sets that aside, once the other's being written, with focus in its box",
  (_name, writing) => {
    const held = leftOrAsked(writtenOf(writing, "Half a thought"));
    const { done, now, start } = view(held, { shows: true });

    start(other);
    vi.runAllTimers();

    expect(done).toStrictEqual([
      ["aside", held, other],
      ["back", "draft"],
    ]);
    expect(now()).toStrictEqual(writtenOf(other, ""));
  },
);

test("going on with what's being written has focus in its box, with the review out of its way", () => {
  const draft = writtenOf(comment, "Half a thought");
  const { done, now, goOn } = view(draft, { shows: true });

  goOn();

  expect(done).toStrictEqual(["close review"]);

  vi.runAllTimers();

  expect(done).toStrictEqual(["close review", ["stay", "draft"]]);
  expect(now()).toBe(draft);
});

test("going on with what no box shows opens its file, or the pull request's tab, where it's written there", () => {
  const done = [comment, reply, { ...reply, where: "list" as const }].map((writing) => {
    const shown = view(writtenOf(writing, "Half a thought"));

    shown.goOn();
    vi.runAllTimers();

    return shown.done.slice(2);
  });

  const opens = [
    ["to", "draft", file],
    ["open", file],
  ];

  expect(done).toStrictEqual([opens, opens, ["show tab", ["sidebar", "draft", "pull"]]]);
});

test("going on with what no file shows, or with nothing, moves nothing", () => {
  const gone = view(writtenOf(comment, "Half a thought"), { fileOf: noFile });
  const none = view(nothingWritten);

  gone.goOn();
  none.goOn();
  vi.runAllTimers();

  expect([gone.done, none.done]).toStrictEqual([["close review", ["stay", "draft"]], []]);
});
