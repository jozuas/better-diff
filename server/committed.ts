import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

import type {
  CommittedFile,
  committedCountsRpc,
  committedDiffRpc,
  committedDiffsRpc,
  committedFilesRpc,
} from "../shared/comparison";
import { batchedFiles, readEach } from "./batches";
import { collapsed, generatedPaths } from "./collapse";
import { diffOf } from "./diff";
import { withEveryLine } from "./every-line";
import { changesFrom, hiding } from "./file-changes";
import type { Changes, Listing } from "./file-changes";
import { git } from "./git";
import { highlighted, highlightedTogether } from "./highlight";
import type { UnhighlightedDiff } from "./highlight";
import { isRename } from "./patch";
import { emptyTree } from "./repository";
import { uncommittedOf, uncommittedSince } from "./uncommitted";

// What a committed diff goes between, as `git diff` takes them.
async function revisionsOf(
  directory: string,
  from: string | null,
  to: string,
): Promise<readonly [string, string]> {
  return [from ?? (await emptyTree(directory)), to];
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
  const revisions = await revisionsOf(directory, from, to);
  const output = await git(directory, "diff-tree", revisions);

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

export async function countCommitted({
  directory,
  from,
  to,
}: RpcInput<typeof committedCountsRpc>): Promise<RpcOutput<typeof committedCountsRpc>> {
  const revisions = await revisionsOf(directory, from, to);
  const output = await git(directory, "diff-tree", ["--numstat", ...revisions]);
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
  revisions: readonly [string, string],
  file: CommittedFile,
): Promise<Changes> {
  const { path, renamedFrom } = file;
  const listing = listingOf(file);

  if (renamedFrom !== null) {
    const renamed = await git(directory, "diff", revisions, [renamedFrom, path]);

    if (isRename(renamed)) {
      return changesFrom(renamed, path, renamedFrom, listing);
    }
  }

  const diff = await git(directory, "diff", revisions, [path]);

  return changesFrom(diff, path, undefined, listing);
}

// The file's changes between the two, with their diff with whitespace changes hidden where they're
// to be hidden.
async function committedChanges(
  directory: string,
  revisions: readonly [string, string],
  file: CommittedFile,
  hideWhitespace: boolean | undefined,
): Promise<Changes> {
  const changes = await changesBetween(directory, revisions, file);
  const shown = await hiding(directory, file.path, changes, revisions, hideWhitespace);

  return shown;
}

type Review = NonNullable<RpcOutput<typeof committedDiffRpc>["review"]>;

// How the review numbers the lines of the committed diffs of the files at the paths, which go to the
// commit, by path, where that's asked for, as uncommittedOf has it, by their uncommitted changes as
// uncommittedSince reads them. None unless the commit is the one HEAD is at.
async function numberings(
  directory: string,
  commit: string,
  paths: readonly string[],
  hideWhitespace: boolean | undefined,
  commentable: boolean | undefined,
): Promise<Map<string, Review | undefined>> {
  if (commentable !== true) {
    return new Map();
  }

  const read = await uncommittedSince(directory, commit, paths, hideWhitespace);

  if (read === undefined) {
    return new Map();
  }

  return new Map(paths.map((path) => [path, uncommittedOf(read, path)]));
}

// The diff with how the review numbers its lines, where it does.
function numberedBy<D extends UnhighlightedDiff>(diff: D, review: Review | undefined): D {
  return review === undefined ? diff : { ...diff, review };
}

export async function readCommittedDiff({
  directory,
  from,
  to,
  file,
  expand,
  entire,
  hideWhitespace,
  commentable,
}: RpcInput<typeof committedDiffRpc>): Promise<RpcOutput<typeof committedDiffRpc>> {
  const revisions = await revisionsOf(directory, from, to);

  const [changes, generated, numbered] = await Promise.all([
    committedChanges(directory, revisions, file, hideWhitespace),
    expand === true ? undefined : generatedPaths(directory, [file.path]),
    numberings(directory, to, [file.path], hideWhitespace, commentable),
  ]);

  const version = { path: file.path, to: { commit: to } };
  const changed = diffOf(changes);

  // A read sends the lines of a diff without hunks only where it asks for every line.
  const shownLines =
    entire === true ? await withEveryLine(directory, version, changes, changed) : changed;

  const diff = numberedBy(shownLines, numbered.get(file.path));
  const shown = generated === undefined ? diff : collapsed(diff, generated.has(file.path));
  const read = await highlighted(shown, file.path, entire === true);

  return read;
}

// A file with its diff, or why it can't be read, which leaves the others to be read.
type ReadFile = { path: string; diff: UnhighlightedDiff } | { path: string; error: string };

// The diff of each of the files between the revisions, as listed, or why it can't be read.
async function committedDiffsOf(
  directory: string,
  revisions: readonly [string, string],
  files: readonly CommittedFile[],
  hideWhitespace: boolean | undefined,
): Promise<ReadFile[]> {
  const batched = await batchedFiles(
    directory,
    files.map((file) => ({ path: file.path, listing: listingOf(file) })),
    revisions,
    hideWhitespace,
  );

  const read = await readEach(files, async (file): Promise<ReadFile> => {
    const { path } = file;

    try {
      const changes =
        batched.get(path) ?? (await committedChanges(directory, revisions, file, hideWhitespace));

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
  commentable,
}: RpcInput<typeof committedDiffsRpc>): Promise<RpcOutput<typeof committedDiffsRpc>> {
  const revisions = await revisionsOf(directory, from, to);
  const paths = files.map(({ path }) => path);

  const [read, generated, numbered] = await Promise.all([
    committedDiffsOf(directory, revisions, files, hideWhitespace),
    generatedPaths(directory, paths),
    numberings(directory, to, paths, hideWhitespace, commentable),
  ]);

  const shown = await highlightedTogether((highlight) =>
    read.map(async (file) => {
      if ("error" in file) {
        return file;
      }

      const { path, diff } = file;

      const highlit = await highlight(
        collapsed(numberedBy({ ...diff, path }, numbered.get(path)), generated.has(path)),
        path,
        false,
      );

      return highlit;
    }),
  );

  return { files: shown };
}
