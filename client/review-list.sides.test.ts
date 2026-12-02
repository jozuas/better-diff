import type { RpcOutput } from "@getpaseo/plugin";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import type { CommentedFile } from "./numbering";
import { reviewList } from "./review-list";

type Diff = RpcOutput<typeof diffRpc>;

type Read = Pick<Diff, "kind" | "hunks" | "contents" | "review">;

type Line = Diff["hunks"][number]["lines"][number];

function lineOf(kind: Line["kind"], text: string): Line {
  return { kind, text, newline: true, runs: [] };
}

function contentsOf(lines: readonly string[]): Diff["contents"] {
  return lines.map((text) => ({ text, runs: [] }));
}

type Unreviewed = Omit<Read, "review">;

// A diff of `a.txt` that changes its second line, read with every line of the version it goes to.
const changing: Unreviewed = {
  kind: "text",
  hunks: [
    {
      oldStart: 1,
      newStart: 1,
      lines: [
        lineOf("context", "one"),
        lineOf("removed", "two"),
        lineOf("added", "TWO"),
        lineOf("context", "three"),
      ],
    },
  ],
  contents: contentsOf(["one", "TWO", "three"]),
};

// A diff of `a.txt` that changes nothing, read with every line of the version it goes to.
function unchangedWith(lines: readonly string[]): Unreviewed {
  return { kind: "unchanged", hunks: [], contents: contentsOf(lines) };
}

const kinds = changing.hunks.map(({ oldStart, newStart, lines }) => ({
  oldStart,
  newStart,
  lines: lines.map(({ kind }) => ({ kind })),
}));

// The diffs of `a.txt` where only those on the side change it, and with how the review numbers
// their lines.
function changedOn(side: CommentedFile["diff"]): (file: CommentedFile) => Read {
  const review =
    side === "staged"
      ? { path: "a.txt", staged: kinds, unstaged: [] }
      : { path: "a.txt", staged: [], unstaged: kinds };

  const reads = {
    staged: side === "staged" ? changing : unchangedWith(["one", "two", "three"]),
    unstaged: side === "unstaged" ? changing : unchangedWith(["one", "TWO", "three"]),
  };

  return ({ diff }) => ({ ...reads[diff], review });
}

const onThree = { path: "a.txt", side: "new", line: 3, id: 1, body: "" } as const;

test.each(["staged", "unstaged"] as const)(
  "a comment on an unchanged line of a file changed only in its %s diff is listed in that diff, though the other, which changes nothing, has the line too",
  (side) => {
    const [listed] = reviewList([onThree], changedOn(side));

    expect(listed?.comments[0]?.placed).toMatchObject({ diff: side, line: { text: "three" } });
  },
);

test("a comment on a line of a file neither of whose diffs changes it, as one without uncommitted changes, is listed in its unstaged diff", () => {
  const review = { path: "a.txt", staged: [], unstaged: [] };
  const read = { ...unchangedWith(["one", "two", "three"]), review };
  const [listed] = reviewList([onThree], () => read);

  expect(listed?.comments[0]?.placed).toMatchObject({ diff: "unstaged", line: { text: "three" } });
});
