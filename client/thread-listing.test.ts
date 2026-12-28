import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import { pullThread, threadComment } from "../test/pull-threads";
import type { CommentTarget } from "./comments";
import type { ListedThread } from "./pull-threads";
import {
  hunkEnd,
  lineSaid,
  marksOf,
  repliesSaid,
  resolvingSaid,
  rowLabel,
  rowTint,
  threadName,
  unfoldedIn,
  whereRead,
  wholeWhere,
  whereParts,
  whereSaid,
} from "./thread-listing";
import { markOf } from "./thread-said";

const target = { path: "src/a.txt", side: "new", line: 3 } as const;
const lineRange = { ...target, start: { side: "new", line: 1 } } as const;

// Ada reads them, with all of the pull request's commits here.
const reading = { viewer: "ada", isBehind: false };

// A thread of src/a.txt, on the line, or lines, or until it's known where it is, on none.
function listedAt(at: ListedThread["target"], given: Partial<ListedThread> = {}): ListedThread {
  return {
    thread: pullThread(),
    path: "src/a.txt",
    place: at === undefined ? undefined : { kind: "lines", on: [at] },
    inCommits: undefined,
    target: at,
    file: undefined,
    ...given,
  };
}

const unplaced = listedAt(target, { place: undefined });

function nowhere(why: Extract<ListedThread["place"], { kind: "nowhere" }>["why"]): ListedThread {
  return listedAt(undefined, { place: { kind: "nowhere", why, path: null } });
}

test("a row says its thread's file by name, and its line, or lines, where it's on any, and whole, the file's path", () => {
  const said = [target, lineRange, undefined].map((at) => {
    const listed = listedAt(at);

    return [whereSaid(listed), wholeWhere(listed)];
  });

  expect(said).toStrictEqual([
    ["a.txt:3", "src/a.txt:3"],
    ["a.txt:1\u20133", "src/a.txt:1\u20133"],
    ["a.txt", "src/a.txt"],
  ]);
  expect(whereSaid({ path: "a.txt", target: undefined })).toBe("a.txt");
});

test("where a thread is, is cut short in its file's name, but for how that ends, and not in its line", () => {
  expect(whereParts({ path: "src/rate-limiter.test.ts", target: lineRange })).toStrictEqual({
    start: "rate-limiter",
    end: ".test.ts",
    line: ":1\u20133",
  });
  expect(whereParts({ path: "Notes of the day.txt", target: undefined })).toStrictEqual({
    start: "Notes of the",
    end: " day.txt",
    line: "",
  });
  expect(whereParts({ path: "a.txt", target: undefined })).toStrictEqual({
    start: "",
    end: "a.txt",
    line: "",
  });
});

test("the parts of where a thread is are all of it, with no character in two of them, and the first ends in no space, which wouldn't show", () => {
  const characters = new Intl.Segmenter("en", { granularity: "grapheme" });

  const path = fc
    .array(filePath, { minLength: 1, maxLength: 4 })
    .map((names) => names.join("e\u0301 "));

  const on = fc.option(fc.constantFrom(target, lineRange), { nil: undefined });

  fc.assert(
    fc.property(fc.record({ path, target: on }), (listed) => {
      const { start, end, line } = whereParts(listed);
      const name = listed.path.slice(listed.path.lastIndexOf("/") + 1);

      expect(`${start}${end}`).toBe(name);
      expect(`${start}${end}${line}`).toBe(whereSaid(listed));
      expect(start).toBe(start.trimEnd());
      expect(characters.segment(name).containing(start.length)?.index).toBe(start.length);
      expect([...characters.segment(end.trimStart())].length).toBeLessThanOrEqual(8);
    }),
  );
});

test.each([
  ["file", "On the file"],
  ["gone", "Its line is gone"],
  ["noFile", "The file isn't here"],
  ["missing", "Its commit couldn't be fetched"],
  ["unread", "Its file couldn't be read"],
] as const)("a thread without a line here, as for %s, says why", (why, said) => {
  expect(marksOf(nowhere(why), "unresolved", reading)).toStrictEqual([said]);
});

test("a thread says whether it's resolved where the others of its section aren't as it is", () => {
  const resolved = listedAt(target, { thread: pullThread({ isResolved: true }) });
  const open = listedAt(target);
  const sections = ["waiting", "unresolved", "resolved"] as const;

  expect(sections.map((section) => marksOf(resolved, section, reading))).toStrictEqual([
    ["Resolved"],
    ["Resolved"],
    [],
  ]);
  expect(sections.map((section) => marksOf(open, section, reading))).toStrictEqual([
    [],
    [],
    ["Unresolved"],
  ]);
});

test("a thread the viewer started that someone else resolved without a word says who did, in any section, and one resolved with a word, or by the viewer, says nothing more", () => {
  const silently = pullThread({ isResolved: true, resolvedBy: "grace" });
  const reads = ["resolved", "unresolved"] as const;

  expect(
    reads.map((section) => marksOf(listedAt(target, { thread: silently }), section, reading)),
  ).toStrictEqual([["Resolved by grace, no reply"], ["Resolved by grace, no reply"]]);

  const others = [
    { ...silently, comments: [threadComment(), threadComment({ author: "grace" })] },
    { ...silently, resolvedBy: "ada" },
  ];

  expect(
    others.flatMap((thread) => marksOf(listedAt(target, { thread }), "resolved", reading)),
  ).toStrictEqual([]);
  expect(
    rowLabel(listedAt(target, { thread: silently }), "resolved", { ...reading, isNew: true }),
  ).toBe("ada on line 3 of src/a.txt: Why?, new, Resolved by grace, no reply");
});

test("a thread the pull request has moved on from says it's outdated, after what else it says", () => {
  const { position } = pullThread();

  const gone = pullThread({
    isResolved: true,
    isOutdated: true,
    position: { ...position, now: null },
  });

  expect(marksOf({ thread: gone, place: nowhere("gone").place }, "waiting", reading)).toStrictEqual(
    ["Resolved", "Its line is gone", "Outdated"],
  );
});

test("a thread whose lines have changed since says so in its row as it does under them, and beside that it's resolved", () => {
  const place: ListedThread["place"] = {
    kind: "lines",
    on: [],
    change: {
      how: "changed",
      by: "uncommitted",
      was: [{ text: "const a = 1;", isKept: false }],
      instead: [],
    },
  };

  const thread = pullThread();

  expect(markOf(thread, place, false)).toBe("Changed, not committed");
  expect(marksOf({ thread, place }, "unresolved", reading)).toStrictEqual([
    "Changed, not committed",
  ]);
  expect(
    marksOf({ thread: pullThread({ isResolved: true }), place }, "waiting", reading),
  ).toStrictEqual(["Resolved", "Changed, not committed"]);
});

test("a thread with answers says who wrote the last, how it starts, and how many comments there are", () => {
  const thread = pullThread({
    comments: [threadComment(), threadComment({ author: "grace", body: "Good **catch**" })],
  });

  expect(repliesSaid(thread)).toStrictEqual({
    author: "grace",
    start: "Good catch",
    count: "2 comments",
  });
  expect(repliesSaid(pullThread({ comments: [threadComment()] }))).toBeUndefined();
});

test("a row's read aloud as all that it shows, with its file's whole path", () => {
  const thread = pullThread({
    isResolved: true,
    comments: [
      threadComment({ author: "grace", body: "Use `SCAN`" }),
      threadComment({ author: "ada", body: "**It** does" }),
    ],
  });

  expect(rowLabel(listedAt(target, { thread }), "waiting", { ...reading, isNew: true })).toBe(
    "grace on line 3 of src/a.txt: Use SCAN, 2 comments, the last by ada: It does, new, Resolved",
  );

  const one = pullThread({ comments: [threadComment({ author: "grace", body: "Why?" })] });

  expect(
    rowLabel(listedAt(lineRange, { thread: one }), "unresolved", { ...reading, isNew: false }),
  ).toBe("grace on lines 1\u20133 of src/a.txt: Why?");
  expect(
    rowLabel(listedAt(undefined, { thread: one }), "unresolved", { ...reading, isNew: false }),
  ).toBe("grace on src/a.txt: Why?");
});

// An unresolved thread for each of who started it, on a line of its own.
function startedBy(...authors: readonly string[]): ListedThread[] {
  return authors.map((author, at) =>
    listedAt(
      { ...target, line: at + 1 },
      { thread: pullThread({ id: author, comments: [threadComment({ author })] }) },
    ),
  );
}

test("a thread's called by which of the unresolved ones it is, who started it, where it is, and how many comments it has", () => {
  const listed = startedBy("ada", "bob", "grace");
  const [, second = unplaced, third = unplaced] = listed;
  const answered = pullThread({ comments: [threadComment(), threadComment({ id: "c2" })] });

  expect(threadName(second.thread, listed)).toBe(
    "Unresolved thread 2 of 3 by bob, line 2 of src/a.txt, 1 comment",
  );
  expect(threadName(third.thread, [...listed.slice(0, 2), { ...third, target: lineRange }])).toBe(
    "Unresolved thread 3 of 3 by grace, lines 1\u20133 of src/a.txt, 1 comment",
  );
  expect(threadName(answered, [listedAt(undefined, { thread: answered })])).toBe(
    "Unresolved thread 1 of 1 by ada, src/a.txt, 2 comments",
  );
});

test("where a thread is says that its lines are removed, unless only some of them are, as those before what's in their place", () => {
  const removed = { ...target, side: "old" } as const;
  const from = { side: "old", line: 1 } as const;

  const said = [
    removed,
    { ...removed, start: from },
    { ...target, start: from },
    { ...removed, start: { side: "new", line: 1 } } as const,
  ].map((at) => whereRead(listedAt(at)));

  expect(said).toStrictEqual([
    "removed line 3 of src/a.txt",
    "removed lines 1\u20133 of src/a.txt",
    "lines \u22121 to +3 of src/a.txt",
    "lines +1 to \u22123 of src/a.txt",
  ]);
});

test.each<[CommentTarget, string, string]>([
  [{ ...target, side: "old" }, ":3 (removed)", "\u22123"],
  [{ ...target, side: "old", start: { side: "old", line: 1 } }, ":1\u20133 (removed)", "1\u20133"],
  [{ ...target, start: { side: "old", line: 1 } }, ":\u22121 to +3", "\u22121 to +3"],
  [{ ...target, side: "old", start: { side: "new", line: 1 } }, ":+1 to \u22123", "+1 to \u22123"],
])(
  "a row says that its thread's line, or all of its lines, are removed, and the review marks the number of one that is",
  (at, after, number) => {
    const listed = listedAt(at);

    expect([whereSaid(listed), wholeWhere(listed)]).toStrictEqual([
      `a.txt${after}`,
      `src/a.txt${after}`,
    ]);
    expect(lineSaid(listed)).toBe(number);
  },
);

test("a line of the old version that the diff doesn't show removed isn't said to be, as an unchanged one", () => {
  expect(whereRead(listedAt({ ...target, side: "old" }), false)).toBe("line 3 of src/a.txt");
  expect(whereRead(listedAt(target), true)).toBe("removed line 3 of src/a.txt");
});

test("a thread that's resolved, or that GitHub hides, is called so, without a number, and one that's not listed, without a place", () => {
  const listed = startedBy("bob");
  const resolved = pullThread({ id: "t9", isResolved: true });
  const hidden = pullThread({ id: "t9", comments: [threadComment({ hidden: "spam" })] });

  expect(threadName(resolved, [...listed, listedAt(target, { thread: resolved })])).toBe(
    "Resolved thread by ada, line 3 of src/a.txt, 1 comment",
  );
  expect(threadName(hidden, listed)).toBe("Hidden thread by ada, 1 comment");
});

test("resolving a thread, or unresolving it, says so, with how many are unresolved then", () => {
  const listed = startedBy("ada", "bob");
  const [first = unplaced] = listed;
  const resolved = { ...first.thread, isResolved: true };

  expect(resolvingSaid(first.thread, listed)).toBe("Thread resolved, 1 unresolved");
  expect(resolvingSaid(resolved, [{ ...first, thread: resolved }, ...listed.slice(1)])).toBe(
    "Thread unresolved, 2 unresolved",
  );
});

test("a row's tinted while it's the current one, whether or not the pointer's over it, and more faintly while it's only that", () => {
  expect([
    rowTint(true, true),
    rowTint(true, false),
    rowTint(false, true),
    rowTint(false, false),
  ]).toStrictEqual(["current", "current", "hovered", "plain"]);
});

test("a thread unfolds in its row where no diff shows it, once that's known", () => {
  const shown = { group: "modified", path: "src/a.txt" } as const;

  expect([true, false].map((isUnfolded) => unfoldedIn(nowhere("file"), isUnfolded))).toStrictEqual([
    true,
    false,
  ]);
  expect(unfoldedIn(listedAt(target, { file: shown }), true)).toBeUndefined();
  expect(unfoldedIn(unplaced, true)).toBeUndefined();
});

test("of the lines GitHub shows with a thread, its last four show, the one it's on being the last, and never the hunk's header", () => {
  const hunk = fc.array(fc.constantFrom(" a", "+b", "-c", "+@@ d @@", " "), {
    minLength: 1,
    maxLength: 8,
  });

  fc.assert(
    fc.property(
      hunk,
      fc.constantFrom("", "@@ -1,8 +1,8 @@\n", "@@ -1 +1 @@ read()\n"),
      (shown, header) => {
        const ending = hunkEnd(`${header}${shown.join("\n")}`).split("\n");

        expect(ending).toHaveLength(Math.min(4, shown.length));
        expect(shown.slice(-ending.length)).toStrictEqual(ending);
      },
    ),
  );
  expect(hunkEnd("@@ -1 +1 @@")).toBe("");
});
