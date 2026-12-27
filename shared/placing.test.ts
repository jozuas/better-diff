import * as fc from "fast-check";
import { expect, test } from "vitest";

import { lineText, uniqueLines } from "../test/line-texts";
import { squeezed } from "../test/squeezed";
import { isRead, placeOf, placedIn, remembered } from "./placing";
import type { Versions } from "./placing";
import type { Anchor, CommentTarget } from "./review";

type Side = CommentTarget["side"];

const sides = fc.constantFrom<Side>("old", "new");

// What tells the line at the index of the lines apart from the others: its text, and those of up
// to three lines either side of it.
function anchorIn(lines: readonly string[], index: number): Anchor {
  return {
    text: lines[index] ?? "",
    before: lines.slice(Math.max(0, index - 3), index),
    after: lines.slice(index + 1, index + 4),
  };
}

// A comment on the line at the index of the lines, on the side, with what tells it apart there.
function commentOn(lines: readonly string[], index: number, side: Side = "new"): CommentTarget {
  return { path: "a.txt", side, line: index + 1, anchor: anchorIn(lines, index) };
}

// Versions of a file with the lines in the one a comment on the side is on a line of, the
// worktree for the new side and HEAD for the old one, and none known of the other.
function versionsWith(lines: readonly string[], side: Side = "new"): Versions {
  return side === "new"
    ? { head: null, worktree: lines.map(squeezed) }
    : { head: lines.map(squeezed), worktree: null };
}

// A version's lines, each with text no other has, one of them commented on, and the lines added
// before and after each of them, and whether each is kept, as they're changed around it.
const changedAround = uniqueLines("line", { minLength: 1 }).chain((lines) =>
  fc.record({
    lines: fc.constant(lines),
    at: fc.nat(lines.length - 1),
    added: fc.array(uniqueLines("added", { maxLength: 3 }), {
      minLength: lines.length + 1,
      maxLength: lines.length + 1,
    }),
    kept: fc.array(fc.boolean(), { minLength: lines.length, maxLength: lines.length }),
    side: sides,
  }),
);

type ChangedAround = typeof changedAround extends fc.Arbitrary<infer Changed> ? Changed : never;

// The number of the last line before the first of those from the index on that are still there, or of
// the last, but never less than the first.
function lineBefore(changed: readonly string[], from: readonly string[]): number {
  const next = from.map((line) => changed.indexOf(line)).find((index) => index !== -1);

  return Math.max(1, next ?? changed.length);
}

// The version's lines once lines are added and removed around the one commented on, and where the
// comment is then: on the line with its text, or once that's removed, on the last of those in its
// place, or the one before it, or on none, once they're all removed.
function changedAndExpected({ lines, at, added, kept, side }: ChangedAround) {
  const changed = lines.flatMap((line, index) => [
    ...(added[index] ?? []).map((text) => `${String(index)} ${text}`),
    ...(kept[index] === true ? [line] : []),
  ]);

  const now = changed.indexOf(lines[at] ?? "") + 1;
  const comment = remembered(commentOn(lines, at, side), versionsWith(lines, side));
  const line = now === 0 ? lineBefore(changed, lines.slice(at + 1)) : now;

  return {
    placed: placedIn(comment, versionsWith(changed, side)),
    expected: changed.length === 0 ? undefined : { ...comment, line },
  };
}

test("a comment follows its line, whose text no other line has, as lines are added and removed around it, and while its line is removed it's on what's in its place", () => {
  fc.assert(
    fc.property(changedAround, (changed) => {
      const { placed, expected } = changedAndExpected(changed);

      expect(placed).toStrictEqual(expected);
    }),
  );
});

test("a comment on a line of the version it was made in is on its line, whatever the other lines say", () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom("a", "b", "}", ""), { minLength: 1, maxLength: 12 }),
      fc.nat(),
      (lines, picked) => {
        const comment = commentOn(lines, picked % lines.length);

        expect(placedIn(comment, versionsWith(lines))).toBe(comment);
      },
    ),
  );
});

const onX = commentOn(["a", "x", "b"], 1);

test("a comment's line is told apart from others with its text by the lines next to it", () => {
  expect(placedIn(onX, versionsWith(["c", "x", "d", "a", "x", "b"]))?.line).toBe(5);
  expect(placedIn(onX, versionsWith(["c", "x", "d", "e", "a", "x", "c"]))?.line).toBe(6);
  expect(
    placedIn(
      commentOn(["a", "x", "b", "c", "a", "x", "b"], 5),
      versionsWith(["a", "x", "b", "c", "a", "x", "b"]),
    )?.line,
  ).toBe(6);
  expect(
    placedIn({ ...onX, line: 6 }, versionsWith(["a", "x", "b", "c", "c", "x", "d"]))?.line,
  ).toBe(2);
});

test("of lines with a comment's line's text and as many of the lines next to it, the comment's on the one nearest where it was", () => {
  const twice = versionsWith(["a", "x", "b", "c", "a", "x", "b"]);

  expect(placedIn(onX, versionsWith(["a", "x", "c", "c", "a", "x", "c"]))?.line).toBe(2);
  expect(placedIn({ ...onX, line: 3 }, twice)?.line).toBe(2);
  expect(placedIn({ ...onX, line: 5 }, twice)?.line).toBe(6);
});

test("a comment whose line's gone from between those next to it isn't on another with its text, further on", () => {
  const comment = commentOn(["a", "}", "b", "c"], 1);

  expect(placedIn(comment, versionsWith(["a", "b", "c", "}"]))?.line).toBe(1);
  expect(placedIn(comment, versionsWith(["a", "x", "y", "b", "c", "}"]))?.line).toBe(3);
});

// A comment on the line at the index of the lines, started where none of the lines next to it
// showed, as on a line alone in its part of the diff: a file's last line, after its last hunk.
function commentAlone(lines: readonly string[], index: number): CommentTarget {
  return {
    path: "a.txt",
    side: "new",
    line: index + 1,
    anchor: { text: lines[index] ?? "", before: [], after: [] },
  };
}

test("a comment started where none of the lines next to its line showed is on its line of the version it was made in, whatever the other lines say", () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom("a", "b", "}", ""), { minLength: 1, maxLength: 12 }),
      fc.nat(),
      (lines, picked) => {
        const comment = commentAlone(lines, picked % lines.length);

        expect(placedIn(comment, versionsWith(lines))).toBe(comment);
      },
    ),
    { examples: [[["a", "}", "b", "}"], 3]] },
  );
});

test("a comment started where none of the lines next to its line showed is on the line with its text nearest where it was, or while none has it, on the one at its number, or the last", () => {
  const comment = commentAlone(["a", "b", "}"], 2);

  expect(placedIn(comment, versionsWith(["}", "a", "b", "}"]))?.line).toBe(4);
  expect(placedIn(comment, versionsWith(["}", "a", "b", "c", "d", "}"]))?.line).toBe(1);
  expect(placedIn(comment, versionsWith(["a", "b", "c", "d"]))?.line).toBe(3);
  expect(placedIn(comment, versionsWith(["a", "b"]))?.line).toBe(2);
});

// A version's lines, each with text no other has, without whitespace, with whitespace around each.
function respaced(lines: readonly string[], space: string): [string[], string[]] {
  const unique = lines.map((text, at) => `${String(at)}:${text}`);

  return [unique, unique.map((text) => `${space}${squeezed(text)}${space}`)];
}

test("a comment follows its line though its whitespace, or that of the lines next to it, changes, as Hide whitespace has it unchanged", () => {
  fc.assert(
    fc.property(
      fc.array(lineText, { minLength: 1, maxLength: 8 }),
      fc.nat(),
      fc.constantFrom(" ", "\t", "\r"),
      (lines, picked, space) => {
        const [unique, spaced] = respaced(lines, space);
        const comment = commentOn(unique, picked % unique.length);

        expect(placedIn(comment, versionsWith(spaced))).toBe(comment);
      },
    ),
  );
});

test.each([
  ["a non-breaking space", "\u00A0"],
  ["an em space", "\u2003"],
  ["a vertical tab", "\v"],
  ["a form feed", "\f"],
])(
  "a comment's line has changed once %s in it becomes a space, as git's --ignore-all-space doesn't ignore it, so Hide whitespace has it changed",
  (_, space) => {
    const comment = commentOn(["a", `x${space}y`, "b"], 1);

    expect(placeOf(comment, versionsWith(["a", "x y", "b"]))?.change?.how).toBe("changed");
  },
);

const lines = ["a", "b", "c", "d"];

// A comment on the worktree's line with "c", from HEAD's with "a".
const onSeveral = {
  ...commentOn(lines, 2),
  start: { side: "old", line: 1, anchor: anchorIn(lines, 0) },
} as const;

test("a comment on several lines is on the lines its first and last are", () => {
  expect(
    placedIn(onSeveral, { head: ["z", ...lines], worktree: ["y", "y", ...lines] }),
  ).toStrictEqual({
    ...onSeveral,
    line: 5,
    start: { ...onSeveral.start, line: 2 },
  });
  expect(placedIn(onSeveral, { head: lines, worktree: lines })).toBe(onSeveral);
  expect(placedIn(onSeveral, { head: ["z", ...lines], worktree: lines })).toStrictEqual({
    ...onSeveral,
    start: { ...onSeveral.start, line: 2 },
  });
});

test("a comment on several lines is on the line its last is, though its first hasn't moved", () => {
  expect(placedIn(onSeveral, { head: lines, worktree: ["y", ...lines] })).toStrictEqual({
    ...onSeveral,
    line: 4,
  });
});

test("a comment on several lines is on what's in the place of its first, or its last, while that's removed", () => {
  const { start: _, ...last } = onSeveral;

  expect(placedIn(onSeveral, { head: ["b", "c", "d"], worktree: lines })).toStrictEqual({
    ...last,
    start: { side: "new", line: 1, anchor: onSeveral.start.anchor },
  });
  expect(placedIn(onSeveral, { head: null, worktree: ["a", "b", "x", "y", "d"] })).toStrictEqual({
    ...last,
    line: 4,
    start: { side: "new", line: 1, anchor: onSeveral.start.anchor },
  });
});

// A comment on the worktree's lines from the one at the index `from` of the lines to the one at the
// index `to`, each with what tells it apart there.
function commentFrom(texts: readonly string[], from: number, to: number): CommentTarget {
  return {
    ...commentOn(texts, to),
    start: { side: "new", line: from + 1, anchor: anchorIn(texts, from) },
  };
}

test("a comment on several lines of one version follows them, its first before its last", () => {
  const comment = commentFrom(lines, 1, 2);

  expect(placedIn(comment, versionsWith(["y", ...lines]))).toStrictEqual({
    ...comment,
    line: 4,
    start: { ...comment.start, line: 3 },
  });
});

test("a comment on several lines of one version is on the last alone while nothing before that has the place of its first", () => {
  const { start: _, ...last } = commentFrom(lines, 1, 2);

  expect(placedIn(commentFrom(lines, 1, 2), versionsWith(["a", "c"]))).toStrictEqual({
    ...last,
    line: 2,
  });
});

const fewTexts = fc.constantFrom("x", "y", "}");

// A version's lines, few texts among them, so that several lines have the same, a later one of them
// to comment on up to, and an earlier one from, as `from` has it, and the version's lines once
// they're changed.
const severalChanged = fc.array(fewTexts, { minLength: 2, maxLength: 6 }).chain((texts) =>
  fc.record({
    texts: fc.constant(texts),
    from: fc.nat(),
    to: fc.integer({ min: 1, max: texts.length - 1 }),
    changed: fc.array(fewTexts, { maxLength: 6 }),
  }),
);

// Whether the comment is on lines whose first isn't before its last.
function isOutOfOrder(placed: CommentTarget | undefined): boolean {
  return placed?.start !== undefined && placed.start.line >= placed.line;
}

test("a comment on several lines of one version is never on lines whose first isn't before its last, however the version changes", () => {
  fc.assert(
    fc.property(severalChanged, ({ texts, from, to, changed }) => {
      const placed = placedIn(commentFrom(texts, from % to, to), versionsWith(changed));

      expect(isOutOfOrder(placed)).toBe(false);
    }),
    { examples: [[{ texts: ["y", "x", "y"], from: 1, to: 2, changed: ["y", "x"] }]] },
  );
});

test("a comment on several lines of the worktree never goes from one the uncommitted changes add to one they remove, which a diff shows before it", () => {
  fc.assert(
    fc.property(
      severalChanged,
      fc.array(fewTexts, { maxLength: 6 }),
      ({ texts, from, to, changed }, head) => {
        const placed = placedIn(commentFrom(texts, from % to, to), { head, worktree: changed });

        expect([placed?.start?.side, placed?.side]).not.toStrictEqual(["new", "old"]);
      },
    ),
  );
});

test("a comment from a line of HEAD to one of the worktree is on them whichever's number is greater, as lines of different versions come in no order", () => {
  const comment = {
    ...commentOn(["p", "q", "r", "s", "t"], 4),
    start: { side: "old", line: 4, anchor: anchorIn(lines, 3) },
  } as const;

  expect(placedIn(comment, { head: lines, worktree: ["s", "t"] })).toStrictEqual({
    ...comment,
    line: 2,
  });
});

const path = "a.txt";

const plain: CommentTarget = {
  path,
  side: "new",
  line: 3,
  start: { side: "old", line: 1 },
};

test("a comment kept from before comments had what tells their lines apart stays on its line", () => {
  expect(placedIn(plain, { head: ["x"], worktree: ["x"] })).toBe(plain);
});

test("a comment on a version none of whose lines are known, as a binary file, or from one, is on none, or on the last of its lines alone where only that's known", () => {
  const comment = commentOn(["a", "b"], 1, "old");

  expect(placedIn(comment, versionsWith(["a", "b"], "new"))).toBeUndefined();
  expect(placedIn(plain, { head: ["x"], worktree: null })).toBeUndefined();
  expect(placedIn(plain, versionsWith(["x"]))).toStrictEqual({ path, side: "new", line: 3 });
});

// No versions, as while a file's diffs aren't both read.
function notKnown(): Versions | undefined {
  return undefined;
}

test("no comment is known to be on any line until its file's versions are", () => {
  expect(placedIn(plain, notKnown())).toBeUndefined();
  expect(placedIn(commentOn(["a", "b"], 1), notKnown())).toBeUndefined();
  expect(isRead(plain, notKnown())).toBe(false);
});
