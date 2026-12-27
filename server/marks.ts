import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { Mark } from "../shared/review";
import type { markRpc, reviewedRpc } from "../shared/snapshots";
import { readEach } from "./batches";
import { readStatus } from "./changes";
import { hashOf } from "./commits";
import { changesIn, versionOfChanges } from "./file-changes";
import { git } from "./git";
import { gitPathOf } from "./repository";
import { startFrom } from "./review-starts";
import { diffedFrom, keptAs, nowStores, worktreeNow } from "./snapshots";
import type { Kept } from "./snapshots";
import { treeWith, versionIn, versionsInTree, versionsOf } from "./trees";
import type { Versions } from "./trees";

// What the version of a submodule starts with: its mode, as long as any other's.
const submodule = "160000 ";

// Each of the paths may be a submodule's, which leaving out the files in a directory at its path
// would leave out too.
async function versionsInIndex(directory: string, paths: readonly string[]): Promise<Versions> {
  const listed = await git(directory, "ls-files", ["--stage"], paths, { submodules: paths });

  return versionsOf(listed, 1);
}

// The versions of the files at the paths that the commit HEAD is at has: none while it has none.
async function versionsInHead(directory: string, paths: readonly string[]): Promise<Versions> {
  const commit = await hashOf(directory, "HEAD");

  if (commit === undefined) {
    return new Map();
  }

  const versions = await versionsInTree(directory, commit, paths);

  return versions;
}

function pathsOf(marks: readonly Mark[]): string[] {
  return [...new Set(marks.map(({ path }) => path))];
}

// Which versions the files marked since the review of the worktree kept as the tree go from, for
// what's changed in each since, by path: how each was marked last, but for one that's as it was
// marked, how it was before that, so that what a file's diff shows stays as the file is marked. None
// for one that wasn't marked before, or is as it was reviewed.
function versionsFrom(
  marks: readonly Mark[],
  kept: string,
  { reviewed, now }: { reviewed: Versions; now: Versions },
): Versions {
  return new Map(
    pathsOf(marks).flatMap((path) => {
      const made = marks.filter((each) => each.path === path && each.kept === kept);
      const standing = made.findIndex(({ version }) => version === versionIn(now, path));
      const last = (standing === -1 ? made : made.slice(0, standing)).at(-1);

      return last === undefined || versionIn(now, path) === versionIn(reviewed, path)
        ? []
        : [[path, last.version] as const];
    }),
  );
}

// Writes the tree of the worktree reviewed, but with each of the files as the version, for diffs to
// go from.
async function writeWith(
  directory: string,
  { kept, store, stores }: Kept,
  versions: Versions,
): Promise<string> {
  const alternates = [await gitPathOf(directory, "objects"), ...stores];
  const written = await treeWith(directory, kept, versions, { store, alternates });

  await diffedFrom(store, written);

  return written;
}

// What a diff of what's changed since the review goes from: the worktree reviewed, but with each
// file marked since as versionsFrom has it. Where how one was marked is gone, as git has pruned it,
// all that's changed since the review.
async function sinceMarked(
  directory: string,
  reviewed: Kept,
  marks: readonly Mark[],
  now: Versions,
): Promise<string> {
  const paths = pathsOf(marks);
  const { kept, stores } = reviewed;
  const was = await versionsInTree(directory, kept, paths, stores);
  const versions = versionsFrom(marks, kept, { reviewed: was, now });

  if (versions.size === 0) {
    return kept;
  }

  const from = await writeWith(directory, reviewed, versions).catch(() => kept);

  return from;
}

// The paths of the files that are in the versions as they were marked.
function markedIn(marks: readonly Mark[], versions: Versions): string[] {
  return pathsOf(marks.filter(({ path, version }) => version === versionIn(versions, path)));
}

const nothing: RpcOutput<typeof reviewedRpc> = {
  since: null,
  marked: { worktree: [], index: [], head: [] },
};

// What of the worktree has been reviewed, as it is now: the files as they were marked, and what the
// changes since the last review go between. Without a file marked, or a worktree reviewed that's
// still kept, the worktree isn't read.
export async function readReviewed({
  directory,
  starts,
  marks,
}: RpcInput<typeof reviewedRpc>): Promise<RpcOutput<typeof reviewedRpc>> {
  const from = await startFrom(directory, starts);

  if (from === undefined && marks.length === 0) {
    return nothing;
  }

  const paths = pathsOf(marks);
  const now = await worktreeNow(directory);

  const [worktree, index, head] = await Promise.all([
    versionsInTree(directory, now.tree, paths, now.stores),
    versionsInIndex(directory, paths),
    versionsInHead(directory, paths),
  ]);

  return {
    since:
      from === undefined
        ? null
        : {
            start: from.start,
            kept: from.reviewed.kept,
            from: await sinceMarked(directory, from.reviewed, marks, worktree),
            now: now.tree,
          },
    marked: {
      worktree: markedIn(marks, worktree),
      index: markedIn(marks, index),
      head: markedIn(marks, head),
    },
  };
}

type Marking = RpcInput<typeof markRpc>;

// The versions of the files at the paths that their diffs go to.
async function versionsShown(
  { directory, to }: Marking,
  paths: readonly string[],
): Promise<Versions> {
  if ("commit" in to) {
    const stores = await nowStores(directory);
    const committed = await versionsInTree(directory, to.commit, paths, stores);

    return committed;
  }

  if (to.side === "staged") {
    const staged = await versionsInIndex(directory, paths);

    return staged;
  }

  const { tree, stores } = await worktreeNow(directory);
  const unstaged = await versionsInTree(directory, tree, paths, stores);

  return unstaged;
}

// The paths of the files whose uncommitted diffs aren't those shown any more. A committed one never
// changes.
async function staleOf({ directory, to, files }: Marking): Promise<string[]> {
  if ("commit" in to) {
    return [];
  }

  const entries = await readStatus(directory);

  const stale = await readEach(files, async ({ path, version }) => {
    if (version === null) {
      return [];
    }

    const listed = entries.filter((entry) => entry.path === path);
    const changes = await changesIn(directory, listed, path, to.side, to.hideWhitespace);

    return versionOfChanges(changes) === version ? [] : [path];
  });

  return stale.flat();
}

// Keeps the content of each file of the versions beside the worktree reviewed, whether or not the
// repository has it too, so that it's still there once git has pruned what the repository has. A
// submodule has none.
async function keepContents(directory: string, { store }: Kept, versions: Versions): Promise<void> {
  const alternates = await nowStores(directory);

  await readEach([...versions.values()], async (version) => {
    if (!version.startsWith(submodule)) {
      const blob = version.slice(submodule.length);
      const input = await git(directory, "cat-file", ["blob", blob], [], { alternates });

      await git(directory, "hash-object", ["-w", "--stdin"], [], { input, store });
    }
  });
}

// A mark of the file as the version, since the review of the worktree kept, if one is.
function markOf(path: string, version: string, reviewed: Kept | undefined): Mark {
  return reviewed === undefined ? { path, version } : { path, version, kept: reviewed.kept };
}

// The marks of the files as they are in what their diffs go to, but for those whose uncommitted
// diffs have changed since they were shown. The versions are read before the diffs are again, so
// that one marked is as its diff showed it.
export async function markFiles(marking: Marking): Promise<RpcOutput<typeof markRpc>> {
  const { directory, kept, files } = marking;
  const paths = files.map(({ path }) => path);
  const versions = await versionsShown(marking, paths);
  const stale = await staleOf(marking);
  const reviewed = await keptAs(directory, kept);

  if (reviewed !== undefined) {
    await keepContents(directory, reviewed, versions);
  }

  return {
    marks: paths
      .filter((path) => !stale.includes(path))
      .map((path) => markOf(path, versionIn(versions, path), reviewed)),
    stale,
  };
}
