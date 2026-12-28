import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { CommittedFile } from "../shared/comparison";
import type { PlaceBetween, threadsBetweenRpc } from "../shared/pull-threads";
import { forward } from "../shared/versions";
import { readEach } from "./batches";
import { betweenOf, filesBetween } from "./committed";
import type { CommitFiles } from "./numbering";
import { numberedBy, pairsAt } from "./pairs";
import { linesThen } from "./thread-places";
import { byCommit, findThreads } from "./thread-spots";
import type { LineInCommit } from "./thread-spots";

// The path a commit has a line's file at, and the line's number there.
interface LineThere {
  path: string;
  line: number;
}

// Gives where the commit has the line, if it does.
type FindLine = (line: LineInCommit) => LineThere | undefined;

// Reads where the commit, or the tree of the worktree, with the object directories that have it, has
// lines of others' files.
async function readLines(
  directory: string,
  { to, stores }: { to: string; stores: readonly string[] },
  files: readonly CommitFiles[],
  hideWhitespace: boolean | undefined,
): Promise<FindLine> {
  const read = await readEach(files, async ({ commit, paths }) => {
    const ends = { from: commit, to, stores };
    const pairOf = await pairsAt(directory, ends, "from", paths, hideWhitespace);

    return paths.map((path) => [`${commit}:${path}`, pairOf(path)] as const);
  });

  const pairs = new Map(read.flat());

  return ({ file: { commit, path }, line }) => {
    const pair = pairs.get(`${commit}:${path}`);
    const hunks = numberedBy(pair);
    const there = hunks && forward(hunks, line);

    return there === undefined ? undefined : { path: pair?.to ?? path, line: there };
  };
}

// The path the file listed has in the commit on the side of the diff.
function pathOn({ path, renamedFrom }: CommittedFile, side: PlaceBetween["side"]): string {
  return side === "old" ? (renamedFrom ?? path) : path;
}

// The line on the side of the diff, where the commit on that has it, in one of the files listed.
function listedOn(
  side: PlaceBetween["side"],
  files: readonly CommittedFile[],
  at: LineThere | undefined,
): Omit<PlaceBetween, "isChanged"> | undefined {
  const file = files.find((each) => pathOn(each, side) === at?.path);

  return file && at && { path: file.path, side, line: at.line };
}

// Whether the commit has all of the lines from the first to the last, one after another: whether it has
// moved each of them as far.
function hasLines(
  last: LineInCommit,
  first: LineInCommit | undefined,
  find: FindLine | undefined,
): boolean {
  const moved = new Set(
    linesThen(last, first).map(({ number }) => {
      const there = find?.({ ...last, line: number });

      return there === undefined ? undefined : there.line - number;
    }),
  );

  return moved.size === 1 && !moved.has(undefined);
}

export async function placeThreadsBetween({
  directory,
  head: pull,
  base,
  threads,
  from,
  to,
  hideWhitespace,
}: RpcInput<typeof threadsBetweenRpc>): Promise<RpcOutput<typeof threadsBetweenRpc>> {
  const spots = await findThreads(directory, { pull, base }, threads);
  const on = byCommit(spots.map(({ last }) => last?.file));
  const between = await betweenOf(directory, from, to);
  const stores = between.alternates;

  const [files, inOld, inNew] = await Promise.all([
    filesBetween(directory, between),
    from === null ? undefined : readLines(directory, { to: from, stores }, on, hideWhitespace),
    readLines(directory, { to, stores }, on, hideWhitespace),
  ]);

  return {
    places: spots.flatMap(({ id, last, first }): [string, PlaceBetween][] => {
      if (last === undefined) {
        return [];
      }

      const place = listedOn("new", files, inNew(last)) ?? listedOn("old", files, inOld?.(last));
      const isChanged = hasLines(last, first, inOld) && !hasLines(last, first, inNew);

      return place === undefined ? [] : [[id, { ...place, isChanged }]];
    }),
  };
}
