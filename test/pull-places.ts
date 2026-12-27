import type { RpcInput } from "@getpaseo/plugin";

import { placeComments } from "../server/comment-places";
import { placeThreads } from "../server/thread-places";
import { placeThreadsBetween } from "../server/threads-between";
import type { PullSide } from "../shared/github";
import { versionOf } from "../shared/placing";
import type { Version } from "../shared/placing";
import { commentPlacesRpc } from "../shared/posting";
import type { CommentPlace, PullPlace } from "../shared/posting";
import { threadPlacesRpc, threadsBetweenRpc } from "../shared/pull-threads";
import type { PlaceBetween, ThreadPlace, ThreadPosition } from "../shared/pull-threads";
import type { CommentTarget, MergeBase } from "../shared/review";
import { runGit } from "./repository";

// The commits a pull request is compared by, and the review's own merge base, if it has one, whose
// whitespace changes show unless they're to be hidden.
interface Compared {
  head: string;
  base: string;
  reviewBase?: MergeBase | null;
  hideWhitespace?: boolean;
}

function inputOf(directory: string, compared: Compared) {
  const { head, base, reviewBase = null, hideWhitespace = false } = compared;

  return { directory, head, base, reviewBase, hideWhitespace };
}

// Where a comment on each of the targets goes, in their order, as the RPC's schemas take and give it,
// or null while the pull request's commits aren't here.
export async function commentPlaces(
  directory: string,
  compared: Compared,
  targets: readonly CommentTarget[],
): Promise<(CommentPlace | undefined)[] | null> {
  const input: RpcInput<typeof commentPlacesRpc> = commentPlacesRpc.input.parse({
    ...inputOf(directory, compared),
    comments: targets.map((target, at) => ({ id: at + 1, body: "Why?", ...target })),
  });

  const { places } = commentPlacesRpc.output.parse(await placeComments(input));
  const byId = new Map(places);

  return places === null ? null : input.comments.map(({ id }) => byId.get(id));
}

// Where a thread at each of the positions is here, in their order, as the RPC's schemas take and give
// it.
export async function threadPlaces(
  directory: string,
  compared: Compared,
  positions: readonly ThreadPosition[],
): Promise<(ThreadPlace | undefined)[]> {
  const input: RpcInput<typeof threadPlacesRpc> = threadPlacesRpc.input.parse({
    ...inputOf(directory, compared),
    threads: positions.map((position, at) => ({ id: `T${at}`, position })),
  });

  const { places } = threadPlacesRpc.output.parse(await placeThreads(input));
  const byId = new Map(places);

  return input.threads.map(({ id }) => byId.get(id));
}

// Where a thread at each of the positions is in the diff between the two commits, in their order, as the
// RPC's schemas take and give it.
export async function threadsBetween(
  directory: string,
  { head, base, hideWhitespace = false }: Compared,
  between: { from: string | null; to: string },
  positions: readonly ThreadPosition[],
): Promise<(PlaceBetween | undefined)[]> {
  const input: RpcInput<typeof threadsBetweenRpc> = threadsBetweenRpc.input.parse({
    directory,
    head,
    base,
    hideWhitespace,
    ...between,
    threads: positions.map((position, at) => ({ id: `T${at}`, position })),
  });

  const { places } = threadsBetweenRpc.output.parse(await placeThreadsBetween(input));
  const byId = new Map(places);

  return input.threads.map(({ id }) => byId.get(id));
}

// The position of the thread a comment posted at the place makes, with none of where it was made.
export function threadAt({ path, side, line, start }: PullPlace): ThreadPosition {
  return {
    path,
    isFile: false,
    side,
    now: { line, start: start ?? null },
    made: null,
    text: null,
  };
}

// The numbers of the lines, from the first.
export function numbered(lines: readonly string[] = []): number[] {
  return lines.map((_, at) => at + 1);
}

// The numbers of as many lines from the first on.
function numbersFrom(first = "", count = "1"): number[] {
  return Array.from({ length: Number(count) }, (_, at) => Number(first) + at);
}

const hunkStart =
  /^@@ -(?<left>\d+)(?:,(?<leftCount>\d+))? \+(?<right>\d+)(?:,(?<rightCount>\d+))? @@/gmu;

// The diff between the two that git prints by its own defaults, whatever the user's config says.
export function printedDiff(repository: string, from: string, to: string): string {
  const defaults = ["diff.algorithm=myers", "diff.indentHeuristic=true", "diff.renameLimit=1000"];
  const options = ["--find-renames", "--unified=3", "--inter-hunk-context=0"];

  return runGit(repository, [
    ...defaults.flatMap((setting) => ["-c", setting]),
    "diff",
    ...options,
    from,
    to,
  ]);
}

// The numbers of the lines on each side that printedDiff shows.
export function shownBy(
  repository: string,
  from: string,
  to: string,
): Record<PullSide, ReadonlySet<number>> {
  const hunks = [...printedDiff(repository, from, to).matchAll(hunkStart)];

  return {
    LEFT: new Set(
      hunks.flatMap(({ groups }) => numbersFrom(groups?.["left"], groups?.["leftCount"])),
    ),
    RIGHT: new Set(
      hunks.flatMap(({ groups }) => numbersFrom(groups?.["right"], groups?.["rightCount"])),
    ),
  };
}

// The line of the version that a thread at the place shows on.
export function targetIn(
  place: ThreadPlace | undefined,
  version: Version,
): CommentTarget | undefined {
  return place?.kind === "lines" ? place.on.find((on) => versionOf(on) === version) : undefined;
}
