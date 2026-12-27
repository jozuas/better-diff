import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { CommittedFile } from "../shared/comparison";
import type { PlaceBetween, threadsBetweenRpc } from "../shared/pull-threads";
import { forward } from "../shared/versions";
import { readEach } from "./batches";
import { listCommittedFiles } from "./committed";
import type { CommitFiles } from "./numbering";
import { numberedBy, pairsAt } from "./pairs";
import { byCommit, findThreads } from "./thread-spots";
import type { LineInCommit } from "./thread-spots";

// The path a commit has a line's file at, and the line's number there.
interface LineThere {
  path: string;
  line: number;
}

// Gives where the commit has the line, if it does.
type FindLine = (line: LineInCommit) => LineThere | undefined;

// Reads where the commit has lines of others' files.
async function readLines(
  directory: string,
  to: string,
  files: readonly CommitFiles[],
  hideWhitespace: boolean | undefined,
): Promise<FindLine> {
  const read = await readEach(files, async ({ commit, paths }) => {
    const pairOf = await pairsAt(directory, { from: commit, to }, "from", paths, hideWhitespace);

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
): PlaceBetween | undefined {
  const file = files.find((each) => pathOn(each, side) === at?.path);

  return file && at && { path: file.path, side, line: at.line };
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

  const [{ files }, inOld, inNew] = await Promise.all([
    listCommittedFiles({ directory, from, to }),
    from === null ? undefined : readLines(directory, from, on, hideWhitespace),
    readLines(directory, to, on, hideWhitespace),
  ]);

  return {
    places: spots.flatMap(({ id, last }): [string, PlaceBetween][] => {
      const place =
        last && (listedOn("new", files, inNew(last)) ?? listedOn("old", files, inOld?.(last)));

      return place === undefined ? [] : [[id, place]];
    }),
  };
}
