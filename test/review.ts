import type { RpcOutput } from "@getpaseo/plugin";

import { reviewOf } from "../client/attachment";
import type { CommentTarget } from "../client/comments";
import type { ReviewAttachment } from "../client/located";
import type { CommentedFile } from "../client/numbering";
import type { diffRpc } from "../shared/diff";
import { diffKind, reviewed } from "./comments";

type Diff = RpcOutput<typeof diffRpc>;

type Context = ReviewAttachment["comments"][number]["context"];

type Read = Pick<Diff, "hunks" | "review" | "kind"> & Partial<Pick<Diff, "contents">>;

// A diff that changes nothing, as the file's other diff does unless it's partly staged, read with
// what the review numbers its lines by.
export const unchanged: Read = { kind: "unchanged", hunks: [], review: reviewed };

// The diffs of a file that has changes only on the diff's side, read with what the review numbers
// their lines by.
export function onlyIn(
  diff: Pick<Diff, "hunks"> & Partial<Pick<Diff, "contents">>,
  side: CommentedFile["diff"],
): (each: CommentedFile) => Read {
  return (each: CommentedFile) =>
    each.diff === side ? { kind: diffKind(diff.hunks), ...diff, review: reviewed } : unchanged;
}

const others = { unstaged: "staged", staged: "unstaged" } as const;

type Unreviewed = Partial<Read> & Pick<Read, "hunks">;

// The file's diff, read with what the review numbers its lines by where it wasn't: its own hunks
// and those of the file's other diff.
function withReview(file: CommentedFile, read: Unreviewed, other: Unreviewed | undefined): Read {
  const otherHunks = other?.hunks ?? [];

  const [staged, unstaged] =
    file.diff === "staged" ? [read.hunks, otherHunks] : [otherHunks, read.hunks];

  return {
    ...read,
    kind: read.kind ?? diffKind(read.hunks),
    review: read.review ?? { path: file.path, staged, unstaged },
  };
}

// The file's diffs, each read with what the review numbers its lines by, where it wasn't, as
// withReview has it.
export function readWith(
  diffOf: (file: CommentedFile) => Unreviewed | undefined,
): (file: CommentedFile) => Read | undefined {
  return (file) => {
    const read = diffOf(file);

    return read === undefined
      ? undefined
      : withReview(file, read, diffOf({ ...file, diff: others[file.diff] }));
  };
}

// What a comment on the target is sent with, as a review of the diff, unstaged or else staged, sends
// it, if the diff has its line, where the file's other diff changes nothing.
export function contextOf(
  diff: Pick<Diff, "hunks">,
  target: CommentTarget,
  side: CommentedFile["diff"] = "unstaged",
): Context | undefined {
  return reviewOf("/repository", [{ ...target, id: 1, body: "" }], onlyIn(diff, side))
    .attachments[0]?.comments[0]?.context;
}
