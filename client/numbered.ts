import type { RpcOutput } from "@getpaseo/plugin";

import type { committedDiffsRpc, committedNumberingRpc } from "../shared/comparison";
import type { diffRpc } from "../shared/diff";

type Diff = RpcOutput<typeof diffRpc>;

type Diffs = RpcOutput<typeof committedDiffsRpc>;

// How the review numbers the lines of committed files' diffs, by path, as read apart from them.
export type Numbered = RpcOutput<typeof committedNumberingRpc>["numbered"];

// The committed diff of the file at the path with how the review numbers its lines, where it
// numbers them, so that those HEAD has can be commented on.
export function numberedDiff<Read extends Diff>(
  diff: Read,
  path: string,
  numbered: Numbered,
): Read {
  const review = numbered.find(([numberedPath]) => numberedPath === path)?.[1];

  return review === undefined ? diff : { ...diff, review };
}

// The committed diffs read together, each with how the review numbers its lines, where it numbers
// them, but for those that couldn't be read.
export function numberedDiffs(read: Diffs, numbered: Numbered): Diffs {
  return {
    files: read.files.map((file) =>
      "error" in file ? file : numberedDiff(file, file.path, numbered),
    ),
  };
}
