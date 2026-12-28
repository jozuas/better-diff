import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { repliesChangedBy } from "../shared/kept-replies";
import type { Reply, ReplyChange } from "../shared/replies";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { listedThreads } from "./pull-threads";
import {
  isReplying,
  repliedTo,
  repliesOf,
  repliesOn,
  replyKey,
  replySetAside,
  showsFolded,
  startedInRow,
  visitableReplies,
  writtenThere,
} from "./replying";
import type { Replies, Replying } from "./replying";

const page = "https://github.com/octo/sample/pull/12";

// The pull request's threads, of which the first, of two comments, is still to be resolved.
const read = threadsRead({
  url: page,
  threads: [
    pullThread({ comments: [threadComment(), threadComment({ id: "c2" })] }),
    pullThread({ id: "t2", isResolved: true }),
  ],
});

const replying: Replying = {
  pullRequest: page,
  thread: "t1",
  id: undefined,
  said: "",
  where: "line",
};

// A view's replies on the page's pull request, of a workspace that has these, which it changes at
// once, and what the view shows of them now, and the workspace has.
function viewOf(having: readonly Reply[], isRead = true) {
  let kept = having;
  let writing: Replying | undefined;
  let text = "";
  const changes: ReplyChange[] = [];

  function onChange(...made: ReplyChange[]): void {
    changes.push(...made);
    kept = repliesChangedBy(kept, made);
  }

  return {
    changes,
    kept: () => kept,
    now: (): Replies =>
      repliesOf({ replies: kept, onChange }, isRead ? read : undefined, {
        replying: writing,
        box: {
          written: () => text,
          onWrite: (now) => {
            text = now;
          },
          asks: false,
          onCancel: () => {
            writing = undefined;
          },
        },
        focus: { toListed: () => true },
        onStart: (next) => {
          writing = next;
          text = next.said;
        },
        onEnd: () => {
          writing = undefined;
        },
      }),
  };
}

// What's done in a view: a reply to a thread started, or the one at an index of all those pending to
// the threads edited, or deleted, with what's typed, and whether it's saved, with what was chosen of its
// thread or otherwise, left, or left for the next.
interface Step {
  kind: "reply" | "edit" | "delete";
  thread: string;
  at: number;
  text: string;
  ends: "save" | "otherwise" | "cancel" | "neither";
}

const step: fc.Arbitrary<Step> = fc.record({
  kind: fc.constantFrom("reply", "reply", "edit", "delete"),
  thread: fc.constantFrom("t1", "t2"),
  at: fc.nat({ max: 3 }),
  text: fc.oneof(
    fc.constantFrom(" ", "Done.", "  Why?\r\n\tNot é? "),
    fc.string({ unit: "binary" }),
  ),
  ends: fc.constantFrom("save", "save", "otherwise", "otherwise", "cancel", "neither"),
});

// What the view's to show of the replies, in the order they were made.
type Shown = Pick<Reply, "thread" | "body" | "resolves">;

// Does the step in the view, and gives what it's then to show, of what it was: what was typed,
// without whitespace at either end, where it's saved and says anything, which resolves its thread where
// that was asked, and can be, until that's taken back.
function shownAfter(
  view: ReturnType<typeof viewOf>,
  shown: readonly Shown[],
  { kind, thread, at, text, ends }: Step,
): readonly Shown[] {
  const reply = view.now().to(thread)[at];
  const its = shown.filter((each) => each.thread === thread)[at];
  const body = text.trim();

  if (kind === "reply") {
    view.now().onReply(thread, "line");
  } else if (reply === undefined) {
    return shown;
  } else if (kind === "delete") {
    view.now().onDelete(reply.id);

    return shown.filter((each) => each !== its);
  } else {
    view.now().onEdit(reply, "line");
  }

  view.now().onWrite(text);

  if (ends === "cancel") {
    view.now().onCancel();
  } else if (ends === "save") {
    view.now().onSave(view.now().written());
  } else if (ends === "otherwise") {
    (view.now().otherwise?.save ?? view.now().onSave)(view.now().written());
  }

  if (ends === "cancel" || ends === "neither" || body === "") {
    return shown;
  }

  const did = kind === "edit" && its?.resolves !== undefined;
  const resolves = ends === "otherwise" ? thread === "t1" && !did : did;
  const now = { thread, body, ...(resolves && { resolves: ["c1", "c2"] }) };

  return kind === "reply" ? [...shown, now] : shown.map((each) => (each === its ? now : each));
}

// What those of a thread say, of all that show, and which of its comments they were to resolve it after.
function saidTo(shown: readonly Shown[], thread: string): unknown[] {
  return shown.flatMap((each) => (each.thread === thread ? [[each.body, each.resolves]] : []));
}

test("replies are pending to their threads as they're written, edited and deleted, in the order they were made, each with an ID of its own, and those to another pull request's threads stay as they are", () => {
  const elsewhere = replyOf({ id: 5, pullRequest: "https://github.com/octo/sample/pull/13" });

  fc.assert(
    fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
      const view = viewOf([elsewhere]);
      let shown: readonly Shown[] = [];

      for (const each of steps) {
        shown = shownAfter(view, shown, each);
      }

      const { to, pending } = view.now();

      expect(["t1", "t2"].map((thread) => saidTo(to(thread), thread))).toStrictEqual(
        ["t1", "t2"].map((thread) => saidTo(shown, thread)),
      );
      expect(pending).toHaveLength(shown.length);
      expect(repliesOn({ replies: view.kept() }, elsewhere.pullRequest)).toStrictEqual([elsewhere]);
      expect(new Set(view.kept().map(({ id }) => id)).size).toBe(view.kept().length);
    }),
  );
});

test("one reply is written at a time, starting with nothing, or with what the reply edited says, until it's saved or left", () => {
  const view = viewOf([replyOf({ id: 3, body: "Done." })]);

  view.now().onReply("t1", "list");
  view.now().onWrite("Because");

  expect(view.now().replying).toStrictEqual({ ...replying, where: "list", fromRow: false });

  view.now().onEdit(replyOf({ id: 3, body: "Done." }), "line");

  expect([view.now().replying, view.now().written()]).toStrictEqual([
    { ...replying, id: 3, said: "Done." },
    "Done.",
  ]);

  view.now().onReply("t1", "line");

  expect(view.now().written()).toBe("");

  view.now().onCancel();

  expect(view.now().replying).toBeUndefined();
});

test("a reply started with focus on its thread's row in the sidebar is one focus goes back to the row from, and no other is", () => {
  const view = viewOf([replyOf()]);

  expect(startedInRow(view.now().replying)).toBe(false);

  view.now().onReply("t1", "line");

  expect(startedInRow(view.now().replying)).toBe(false);

  view.now().onReply("t2", "line", true);

  expect(startedInRow(view.now().replying)).toBe(true);

  view.now().onEdit(replyOf(), "line");

  expect(startedInRow(view.now().replying)).toBe(false);
});

test("an edit says what the reply said as it started, so that one changed meanwhile elsewhere stays as it is, and the edit's kept beside it, unfinished", () => {
  const view = viewOf([replyOf({ id: 3, body: "Now" })]);

  view.now().onEdit(replyOf({ id: 3, body: "Before" }), "line");
  view.now().onSave("After");

  expect(view.changes).toMatchObject([{ kind: "edit", id: 3, body: "After", said: "Before" }]);
  expect(view.kept()).toStrictEqual([
    replyOf({ id: 3, body: "Now" }),
    replyOf({ id: Number(view.kept().at(-1)?.id), body: "After", unfinished: true, lateOf: 3 }),
  ]);
});

test("while the pull request isn't read, or nothing's written, saving changes nothing, and there are no replies outside a panel", () => {
  const unread = viewOf([replyOf()], false);
  const idle = viewOf([]);

  unread.now().onReply("t1", "line");
  unread.now().onSave("Done.");
  idle.now().onSave("Done.");

  expect([unread.now().pending, unread.now().to("t1")]).toStrictEqual([[], []]);
  expect([unread.changes, idle.changes]).toStrictEqual([[], []]);

  const box = { written: () => "Done.", onWrite: () => {}, asks: false, onCancel: () => {} };
  const onEnd = vi.fn<() => void>();

  const focus = { toListed: () => true };
  const writing = { replying, box, focus, onStart: () => {}, onEnd };
  const outside = repliesOf(undefined, read, writing);

  outside.onSave("Done.");
  outside.onDelete(1);
  outside.onDiscard();

  expect([outside.pending, repliesOf(undefined, undefined, writing).pending]).toStrictEqual([
    [],
    [],
  ]);
  expect(onEnd.mock.calls).toStrictEqual([[]]);
});

test("a reply that's to resolve its thread says so, while the pull request's read", () => {
  const resolving = replyOf({ resolves: ["c1", "c2"] });
  const { noteOf } = viewOf([resolving]).now();
  const unread = viewOf([resolving], false).now();

  expect(noteOf(resolving)).toStrictEqual({ said: "Resolves once posted", isWarning: false });
  expect([noteOf(replyOf()), unread.noteOf(resolving)]).toStrictEqual([undefined, undefined]);
});

test("discarding the replies deletes all those to the pull request's threads, and no other's", () => {
  const other = replyOf({ id: 2, pullRequest: "https://github.com/octo/sample/pull/13" });
  const view = viewOf([replyOf({ id: 1 }), other, replyOf({ id: 3, thread: "t2" })]);

  view.now().onDiscard();

  expect(view.kept()).toStrictEqual([other]);
});

test("a reply's written to its own thread, where it was started, and a thread it's written to under its line shows whole, though it's folded", () => {
  expect(writtenThere(replying, "t1", "line")).toBe(replying);
  expect(writtenThere(replying, "t1", "list")).toBeUndefined();
  expect(writtenThere(replying, "t2", "line")).toBeUndefined();
  expect(
    [replying, { ...replying, id: 1 }, { ...replying, where: "list" as const }, undefined].map(
      (each) => [showsFolded(new Set(["t1"]), "t1", each), isReplying(each, "t1", "line")],
    ),
  ).toStrictEqual([
    [false, true],
    [false, false],
    [true, false],
    [true, false],
  ]);
  expect(showsFolded(new Set(["t2"]), "t1", { ...replying, thread: "t2" })).toBe(false);
});

const files = { modified: ["a.txt"], untracked: [], staged: [], committed: [] };

test("keys visit the replies in the order their threads are listed, each where its thread shows, but not in one that's folded", () => {
  const listed = listedThreads(
    [pullThread({ id: "t1" }), pullThread({ id: "t2" }), pullThread({ id: "t3" })],
    new Map([
      ["t1", { kind: "lines", on: [{ path: "a.txt", side: "new", line: 1 }] }],
      ["t2", { kind: "lines", on: [{ path: "a.txt", side: "new", line: 2 }] }],
    ]),
    files,
  );

  const { to } = viewOf([
    replyOf({ id: 1, thread: "t2" }),
    replyOf({ id: 2, thread: "t1" }),
    replyOf({ id: 3, thread: "t3" }),
    replyOf({ id: 4, thread: "t1" }),
  ]).now();

  const shown = { file: { group: "modified", path: "a.txt" }, at: { path: "a.txt", line: 1 } };

  expect(visitableReplies(listed, new Set(["t2"]), to)).toStrictEqual([
    { key: "reply:2", ...shown },
    { key: "reply:4", ...shown },
    { key: "reply:1", file: undefined, at: { path: "a.txt", line: 2 } },
    { key: "reply:3", file: undefined, at: { path: "a.txt", line: Number.MAX_SAFE_INTEGER } },
  ]);
  expect(replyKey(4)).toBe("reply:4");
});

test("a thread is replied to while a reply's pending to it on its pull request, or one's being written to it", () => {
  const kept = {
    replies: [replyOf({ id: 1 }), replyOf({ id: 2, thread: "t2", pullRequest: `${page}3` })],
  };

  expect(repliedTo(kept, page)).toStrictEqual(new Set(["t1"]));
  expect(repliedTo(kept, page, { ...replying, thread: "t3" })).toStrictEqual(new Set(["t1", "t3"]));
  expect(repliedTo(undefined, page, replying)).toStrictEqual(new Set(["t1"]));
});

test("what's written of a reply as another's started stays pending to its thread, unfinished, after those pending, but not of one that says nothing", () => {
  fc.assert(
    fc.property(fc.string({ unit: "binary" }), (text) => {
      const saved = [replyOf({ id: 3 })];
      const after = repliesChangedBy(saved, replySetAside(saved, replying, `[${text}]\n`));
      const { id, ...reply } = replyOf({ body: `[${text}]`, unfinished: true });

      expect(after).toStrictEqual([...saved, { ...reply, id: after.at(-1)?.id }]);
      expect(after.at(-1)?.id).not.toBe(id);
    }),
  );
  expect(replySetAside([], replying, " \r\n")).toStrictEqual([]);
});

test("an edit of a reply set aside leaves the reply saying what's written so far, unfinished, and resolving its thread if it did", () => {
  const resolving = replyOf({ id: 3, body: "Done.", resolves: ["c1"] });
  const edit = { ...replying, id: 3, said: "Done." };
  const changed = replySetAside([replyOf(), resolving], edit, "Done, bu");
  const aside = { ...resolving, body: "Done, bu", unfinished: true } as const;

  expect(repliesChangedBy([resolving], changed)).toStrictEqual([aside]);

  const view = viewOf([aside]);

  view.now().onEdit(aside, "line");
  view.now().onSave("Done, but");

  expect(view.kept().map(({ answers: _answers, ...reply }) => reply)).toStrictEqual([
    { ...resolving, body: "Done, but" },
  ]);
});
