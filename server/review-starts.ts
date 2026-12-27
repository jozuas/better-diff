import type { ReviewStart } from "../shared/snapshots";
import { mergeBaseOf } from "./commits";
import { git } from "./git";
import { postedFrom } from "./posted-from";
import { gitPathOf } from "./repository";
import { keepOnce, keptAs } from "./snapshots";
import type { Kept } from "./snapshots";
import { treeWith, versionIn, versionsInTree } from "./trees";

type Posted = Extract<ReviewStart, { commit: string }>;

// A commit as it left its base, and where the worktree's branch leaves that base now.
interface Moved {
  commit: string;
  left: string;
  leaves: string;
}

// Writes the commit's tree as it would be had its branch left the base where the worktree's does now,
// so that what the base has had since isn't taken for the branch's. A line both changed is as the
// commit has it, and so is a file they changed in ways that don't go together, as one deleted by one
// of them.
async function writeMoved(
  directory: string,
  { commit, left, leaves }: Moved,
  store: string,
): Promise<string> {
  const into = { store, alternates: [await gitPathOf(directory, "objects")] };

  const merged = await git(
    directory,
    "merge-tree",
    ["--strategy-option=theirs", `--merge-base=${left}`, leaves, commit],
    // Stryker disable next-line ArrayDeclaration: git merge-tree takes no paths here.
    [],
    into,
  );

  // The tree, and then the paths of the files that don't go together, each ending in a NUL.
  const [tree, ...conflicted] = merged.toString().replace(/\0$/u, "").split("\0");
  const versions = await versionsInTree(directory, commit, conflicted);

  const written = await treeWith(
    directory,
    String(tree),
    new Map(conflicted.map((path) => [path, versionIn(versions, path)])),
    into,
  );

  return written;
}

// The hash of what the revision names, which the repository has.
async function named(directory: string, revision: string): Promise<string> {
  const printed = await git(directory, "rev-parse", ["--verify", revision]);

  return printed.toString().trim();
}

// The last commit that both have in their histories, or nothing where they have none in common. The
// repository has both.
async function sharedBy(directory: string, one: string, other: string): Promise<string> {
  const shared = await mergeBaseOf(directory, one, other);

  // Stryker disable next-line StringLiteral: anything else that names no commit does as well.
  return shared ?? "";
}

// Where the worktree's HEAD, and the commit a review on GitHub is of, leave the base: of one posted from
// here, the commit HEAD was at then, as no more could be read here, and of a commit HEAD is yet to get
// to, HEAD itself, as all that's here was reviewed. But not where the pull request's branch is where HEAD
// is, and so has dropped what the commit had after that.
async function movedOf(
  directory: string,
  { review, commit: posted, base, head: there }: Posted,
): Promise<Moved> {
  const head = await named(directory, "HEAD");
  const reviewed = (await postedFrom(directory, review)) ?? posted;
  const isBehind = head !== there && (await sharedBy(directory, head, reviewed)) === head;
  const commit = isBehind ? head : reviewed;

  const [left, leaves] = await Promise.all([
    sharedBy(directory, commit, base),
    sharedBy(directory, head, base),
  ]);

  return { commit, left, leaves };
}

// The commit that a review on GitHub is of, kept as a worktree reviewed is, as it would be on the base
// as the worktree's branch has it now.
async function keepPosted(directory: string, posted: Posted): Promise<Kept | undefined> {
  const moved = await movedOf(directory, posted);
  const { commit, left, leaves } = moved;

  const kept = await keepOnce(directory, `posted-${commit}-${leaves}`, async (store) => {
    const tree =
      left === leaves
        ? await named(directory, `${commit}^{tree}`)
        : await writeMoved(directory, moved, store);

    return tree;
  });

  return kept;
}

// The first of the starts that what's changed since can be read from, and which it is, if one can: not
// a commit the repository hasn't, or one that git can't move to the base as it's now, as with git before
// 2.43.
export async function startFrom(
  directory: string,
  starts: readonly ReviewStart[],
  at = 0,
): Promise<{ start: number; reviewed: Kept } | undefined> {
  const start = starts[at];

  if (start === undefined) {
    return undefined;
  }

  const reviewed =
    "tree" in start
      ? await keptAs(directory, start.tree)
      : await keepPosted(directory, start).catch(() => {});

  if (reviewed) {
    return { start: at, reviewed };
  }

  const next = await startFrom(directory, starts, at + 1);

  return next;
}
