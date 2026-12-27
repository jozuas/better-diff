import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { remembered } from "../shared/placing";
import type { Versions } from "../shared/placing";
import { rewritten } from "../test/comments";
import { lineAt } from "../test/line-at";
import { squeezed } from "../test/squeezed";
import { reviewOf } from "./attachment";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

type Rewritten = typeof rewritten extends fc.Arbitrary<infer Files> ? Files : never;

type File = Rewritten["after"];

function contentsOf(lines: readonly string[]): Diff["contents"] {
  return lines.map((text) => ({ text, runs: [] }));
}

// The file's diffs, read with every line of the versions they go to: the worktree, for the unstaged
// one, and the index, for the staged one.
function readOf({ versions, diffs }: File) {
  return ({ diff }: CommentedFile) =>
    diff === "unstaged"
      ? { ...diffs.unstaged, contents: contentsOf(versions.worktree) }
      : { ...diffs.staged, contents: contentsOf(versions.index) };
}

// The versions as comments are placed in them.
function squeezedOf({ head, worktree }: File["versions"]): Versions {
  return { head: head.map(squeezed), worktree: worktree.map(squeezed) };
}

// A comment on the line at the index of the worktree's lines, with what tells its place there.
function commentOn(versions: File["versions"], index: number): ReviewComment {
  const on = { path: "a.txt", side: "new", ...lineAt(versions.worktree, index) } as const;

  return { ...remembered(on, squeezedOf(versions)), id: 1, body: "" };
}

// The line a comment on the one at the index of the worktree's lines is on once they're the others: the
// one with its text, or else HEAD's with it, as the diffs then show it removed, or else the last of
// those in its place, or the one before it, by its side, number and text, or none where there's none.
function expectedOn(lines: readonly string[], at: number, { head, worktree }: File["versions"]) {
  const text = lines[at] ?? "";
  const next = lines.slice(at + 1).find((line) => worktree.includes(line));
  const before = next === undefined ? worktree.length : worktree.indexOf(next);
  const instead = worktree[Math.max(0, before - 1)];

  const [found] = [
    { side: "new", text, among: worktree },
    { side: "old", text, among: head },
    { side: "new", text: instead, among: worktree },
  ].flatMap(({ side, text: said, among }) =>
    said !== undefined && among.includes(said) ? [[side, among.indexOf(said) + 1, said]] : [],
  );

  return found;
}

// What a review of a comment on the line picked of the worktree's lines sends of it once the
// worktree's changed, and what it's expected to, or that it's not sent, as it's no longer in its diffs,
// where there's no line for it. Neither where the worktree had no lines.
function sentAndExpected({ before, after }: Rewritten, picked: number) {
  const { worktree } = before.versions;

  if (worktree.length === 0) {
    return { sent: undefined, expected: undefined };
  }

  const at = picked % worktree.length;
  const review = reviewOf("/repository", [commentOn(before.versions, at)], readOf(after));
  const on = expectedOn(worktree, at, after.versions);

  return {
    sent: {
      on: review.attachments[0]?.comments.map(({ side, lineNumber, context }) => [
        side,
        lineNumber,
        context.targetLine.content,
      ]),
      unsent: review.unsent,
    },
    expected: on === undefined ? { on, unsent: ["gone"] } : { on: [on], unsent: [] },
  };
}

test("a comment on a line of the worktree is sent on the line it's on once the worktree changes, as lines are added and removed around it, and once it's removed, on that in HEAD, or on what's in its place", () => {
  fc.assert(
    fc.property(rewritten, fc.nat(), (files, picked) => {
      const { sent, expected } = sentAndExpected(files, picked);

      expect(sent).toStrictEqual(expected);
    }),
  );
});
