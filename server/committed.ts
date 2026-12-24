import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

import type {
  CommittedFile,
  committedCountsRpc,
  committedDiffRpc,
  committedDiffsRpc,
  committedFilesRpc,
  committedNumberingRpc,
} from "../shared/comparison";
import { batchedFiles, readEach } from "./batches";
import { collapsed, generatedPaths } from "./collapse";
import { diffOf } from "./diff";
import { withEveryLine } from "./every-line";
import { changesFrom, hiding } from "./file-changes";
import type { Between, Changes, Listing } from "./file-changes";
import { git } from "./git";
import { highlighted, highlightedTogether } from "./highlight";
import type { UnhighlightedDiff } from "./highlight";
import { isRename } from "./patch";
import { emptyTree } from "./repository";
import { storesFrom } from "./snapshots";
import { uncommittedOf, uncommittedSince } from "./uncommitted";

// What a committed diff goes between: two commits, or the trees of the worktree as it was reviewed
// and as it is since.
async function betweenOf(
  directory: string,
  from: string | null,
  to: string,
): Promise<Required<Between>> {
  const start = from ?? (await emptyTree(directory));

  return { options: [start, to], alternates: await storesFrom(directory, start) };
}

// The mode git has for a submodule, at the commit it's at.
const submoduleMode = "160000";

const printed = z.string();

// The files `git diff-tree` lists: for each, its modes, blobs and status, then its path, and for a
// renamed one, whose status starts with R, the path it was renamed from before it.
function* filesOf(fields: ArrayIterator<string>): Generator<CommittedFile> {
  for (const field of fields) {
    const parts = field.split(" ");
    const status = parts[4];

    if (status !== undefined) {
      const renamedFrom = status.startsWith("R") ? printed.parse(fields.next().value) : null;
      const path = printed.parse(fields.next().value);

      yield {
        path,
        renamedFrom,
        submodule: parts[0] === `:${submoduleMode}` || parts[1] === submoduleMode,
      };
    }
  }
}

export async function listCommittedFiles({
  directory,
  from,
  to,
}: RpcInput<typeof committedFilesRpc>): Promise<RpcOutput<typeof committedFilesRpc>> {
  const { options, alternates } = await betweenOf(directory, from, to);
  const output = await git(directory, "diff-tree", options, [], { alternates });

  return { files: [...filesOf(output.toString().split("\0").values())] };
}

// A count of lines, as `git diff --numstat` prints it: `-` for a binary file's, of none.
const lineCount = z.string().transform((count) => (count === "-" ? 0 : Number(count)));

// How many lines a file's diff adds and removes, then its path, or for a renamed one, nothing.
const fileCount = z.tuple([lineCount, lineCount], z.string());

// What `git diff-tree --numstat` prints of each file: how many lines it adds and how many it
// removes, then its path, or for a renamed one, nothing, and its two paths in the fields after.
function* fileCountsOf(
  fields: ArrayIterator<string>,
): Generator<{ added: number; removed: number }> {
  for (const field of fields) {
    const counted = fileCount.safeParse(field.split("\t"));

    if (counted.success) {
      const [added, removed, ...path] = counted.data;

      if (path.join("\t") === "") {
        fields.next();
        fields.next();
      }

      yield { added, removed };
    }
  }
}

// The option that has `git diff-tree`, which doesn't read diff.algorithm, diff as `git diff` does,
// by the algorithm it sets, if it sets one. Not `git diff --numstat` itself: the patch its whole
// files take would print after the counts, and before git 2.42, --no-patch hid the counts too.
async function algorithmOf(directory: string): Promise<string[]> {
  const output = await git(directory, "config", ["--get", "diff.algorithm"]);

  // With a newline after it, where it's set.
  return output.length === 0 ? [] : [`--diff-algorithm=${output.toString().slice(0, -1)}`];
}

export async function countCommitted({
  directory,
  from,
  to,
}: RpcInput<typeof committedCountsRpc>): Promise<RpcOutput<typeof committedCountsRpc>> {
  const [{ options, alternates }, algorithm] = await Promise.all([
    betweenOf(directory, from, to),
    algorithmOf(directory),
  ]);

  const output = await git(directory, "diff-tree", ["--numstat", ...algorithm, ...options], [], {
    alternates,
  });

  const files = [...fileCountsOf(output.toString().split("\0").values())];

  let added = 0;
  let removed = 0;

  for (const file of files) {
    added += file.added;
    removed += file.removed;
  }

  return { files: files.length, added, removed };
}

// How a committed file's changes are read, as git status's listing says an uncommitted one's are.
function listingOf({ renamedFrom, submodule }: CommittedFile): Listing {
  return {
    original: renamedFrom ?? undefined,
    untracked: false,
    // Stryker disable next-line BooleanLiteral: only an action on a file reads it, and nothing acts on a committed one.
    intentToAdd: false,
    repository: submodule ? "submodule" : undefined,
  };
}

// The file's changes between the two: a rename's where the file is listed as renamed, and git still
// pairs its two paths. A submodule's shows without lines, whatever git prints of it.
async function changesBetween(
  directory: string,
  { options, alternates }: Between,
  file: CommittedFile,
): Promise<Changes> {
  const { path, renamedFrom } = file;
  const listing = listingOf(file);

  if (renamedFrom !== null) {
    const renamed = await git(directory, "diff", options, [renamedFrom, path], { alternates });

    if (isRename(renamed)) {
      return changesFrom(renamed, path, renamedFrom, listing);
    }
  }

  const diff = await git(directory, "diff", options, [path], { alternates });

  return changesFrom(diff, path, undefined, listing);
}

// The file's changes between the two, with their diff with whitespace changes hidden where they're
// to be hidden.
async function committedChanges(
  directory: string,
  between: Between,
  file: CommittedFile,
  hideWhitespace: boolean | undefined,
): Promise<Changes> {
  const changes = await changesBetween(directory, between, file);
  const shown = await hiding(directory, file.path, changes, between, hideWhitespace);

  return shown;
}

// How the review numbers the lines of the committed diffs of the files at the paths, which go to the
// commit, by path, as uncommittedOf has it, by their uncommitted changes as uncommittedSince reads
// them. Of none unless the commit is the one HEAD is at.
export async function readNumbering({
  directory,
  to,
  paths,
  hideWhitespace,
}: RpcInput<typeof committedNumberingRpc>): Promise<RpcOutput<typeof committedNumberingRpc>> {
  const read = await uncommittedSince(directory, to, paths, hideWhitespace);

  if (read === undefined) {
    return { numbered: [] };
  }

  return {
    numbered: paths.flatMap((path) => {
      const review = uncommittedOf(read, path);

      return review === undefined ? [] : [[path, review]];
    }),
  };
}

export async function readCommittedDiff({
  directory,
  from,
  to,
  file,
  expand,
  entire,
  hideWhitespace,
}: RpcInput<typeof committedDiffRpc>): Promise<RpcOutput<typeof committedDiffRpc>> {
  const between = await betweenOf(directory, from, to);

  const [changes, generated] = await Promise.all([
    committedChanges(directory, between, file, hideWhitespace),
    expand === true ? undefined : generatedPaths(directory, [file.path]),
  ]);

  const version = { path: file.path, to: { commit: to, alternates: between.alternates } };
  const changed = diffOf(changes);

  // A read sends the lines of a diff without hunks only where it asks for every line.
  const shownLines =
    entire === true ? await withEveryLine(directory, version, changes, changed) : changed;

  const shown =
    generated === undefined ? shownLines : collapsed(shownLines, generated.has(file.path));

  const read = await highlighted(shown, file.path, entire === true);

  return read;
}

// A file with its diff, or why it can't be read, which leaves the others to be read.
type ReadFile = { path: string; diff: UnhighlightedDiff } | { path: string; error: string };

// The diff of each of the files between the two, as listed, or why it can't be read.
export async function committedDiffsOf(
  directory: string,
  between: Between,
  files: readonly CommittedFile[],
  hideWhitespace: boolean | undefined,
): Promise<ReadFile[]> {
  const batched = await batchedFiles(
    directory,
    files.map((file) => ({ path: file.path, listing: listingOf(file) })),
    between,
    hideWhitespace,
  );

  const read = await readEach(files, async (file): Promise<ReadFile> => {
    const { path } = file;

    try {
      const changes =
        batched.get(path) ?? (await committedChanges(directory, between, file, hideWhitespace));

      return { path, diff: diffOf(changes) };
    } catch (error) {
      return { path, error: String(error) };
    }
  });

  return read;
}

export async function readCommittedDiffs({
  directory,
  from,
  to,
  files,
  hideWhitespace,
}: RpcInput<typeof committedDiffsRpc>): Promise<RpcOutput<typeof committedDiffsRpc>> {
  const between = await betweenOf(directory, from, to);
  const paths = files.map(({ path }) => path);

  const [read, generated] = await Promise.all([
    committedDiffsOf(directory, between, files, hideWhitespace),
    generatedPaths(directory, paths),
  ]);

  const shown = await highlightedTogether((highlight) =>
    read.map(async (file) => {
      if ("error" in file) {
        return file;
      }

      const { path, diff } = file;

      const highlit = await highlight(
        collapsed({ ...diff, path }, generated.has(path)),
        path,
        false,
      );

      return highlit;
    }),
  );

  return { files: shown };
}
