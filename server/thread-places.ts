import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { LineOnSide } from "../shared/placing";
import type {
  ThreadChange,
  ThreadPlace,
  ThreadPosition,
  threadPlacesRpc,
} from "../shared/pull-threads";
import { placeRemoved } from "../shared/removed";
import type { CommentTarget } from "../shared/review";
import { hashOf, mergeBaseOf } from "./commits";
import { changesOnlyHere } from "./file-versions";
import { betweenIn, fileHere, keptAt, lineAt, linesHere, nthBetween } from "./lines-here";
import type { FileHere, LineHere, LinesHere, LocalVersion } from "./lines-here";
import { numberedFiles } from "./numbering";
import type { NumberedFile } from "./numbering";
import { apartOf } from "./pull-apart";
import { byCommit, findThreads } from "./thread-spots";
import type { FileInCommit, LineInCommit, ThreadSpot } from "./thread-spots";
import { linesAt } from "./version-lines";

// The versions, from the last, as a thread's shown in them.
const inTurn = ["worktree", "head", "mergeBase"] as const;

// The version's line that the thread's first has become there, or where it's gone, the first of those
// that have its place, if it comes before the line.
function firstIn({ version, between }: LineHere, line: number): LineOnSide | undefined {
  const first = (between && Math.min(between.before + 1, between.after)) ?? line;

  return first < line ? lineAt(version, first) : undefined;
}

function starting(line: LineOnSide, start: LineOnSide | undefined): Omit<CommentTarget, "path"> {
  return start === undefined ? line : { ...line, start };
}

// Whether a line comes after the first there, or isn't there to tell by.
function isAfter({ line }: LineHere, first: LineOnSide): boolean {
  return line === undefined || line.line > first.line;
}

// What a comment on the thread's lines would be on in each of the versions that has its last line:
// from its first line, if it has one, in the same version, or else in one before that, as a removed
// line is in HEAD where the last is in the worktree, or else from what has its place. Not from one that
// comes after the last here, as one on the other side of GitHub's diff can.
function targetsOf(path: string, lasts: LinesHere, firsts: LinesHere | undefined): CommentTarget[] {
  return inTurn.flatMap((version, at) => {
    const { line: last } = lasts[version];

    if (last === undefined) {
      return [];
    }

    const start = inTurn
      .slice(at)
      .flatMap((before) => {
        const first = firsts?.[before].line;

        return first !== undefined && isAfter(lasts[before], first) ? [first] : [];
      })
      .at(0);

    return [{ path, ...starting(last, start ?? (firsts && firstIn(firsts[version], last.line))) }];
  });
}

// What a comment would be on in the version that shows where the thread was, where its last line is
// gone from there: the last of the lines that have its place, from what has the place of the first, or
// where none do, the line before it, or at the start of the file, its first.
function insteadOf(path: string, last: LineHere, first: LineHere | undefined): CommentTarget[] {
  const { version, between } = last;

  const line =
    between && keptAt(between) === 0 ? lineAt(version, Math.max(1, between.after - 1)) : undefined;

  return line === undefined
    ? []
    : [{ path, ...starting(line, first && firstIn(first, line.line)) }];
}

// How many of the last lines a thread was on are shown with it.
const linesShown = 4;

// A line of a thread, in the commit GitHub has it in.
interface LineThen {
  number: number;
  text: string;
}

// The lines of a thread, on its last one's side, in the commit GitHub has them in, from the first to
// the last.
export function linesThen(
  { file, lines, line }: LineInCommit,
  first: LineInCommit | undefined,
): LineThen[] {
  const from = first?.file === file ? first.line : line;

  return lines.slice(from - 1, line).map((text, at) => ({ number: from + at, text }));
}

// Whether the version has the commit's lines as they are there, one after another.
function hasAll(version: LocalVersion, lines: readonly LineThen[]): boolean {
  const kept = lines.map(({ number }) => keptAt(betweenIn(version, number)));

  return kept.every((number, at) => number > 0 && number - at === kept[0]);
}

// The number of the version's line that the commit's was after, where it's removed, and nothing is in its
// place, or else false.
function removedAfter(version: LocalVersion, line: number): number | false | undefined {
  const between = betweenIn(version, line);

  return between && between.after - between.before === 1 && between.before;
}

// Whether the version has none of the commit's lines, and nothing in their place: whether they were all
// between the same two lines, which are now next to each other.
function hasNone(version: LocalVersion, lines: readonly LineThen[]): boolean {
  const after = new Set(lines.map(({ number }) => removedAfter(version, number)));

  return after.size === 1 && !after.has(false);
}

// What changed lines the pull request's commit has that HEAD hasn't, where one of the two has all of the
// other's commits.
type CommittedBy = "unpushed" | "unpulled" | null;

// A thread that's found, with its file here, and where its lines are in that.
interface Found {
  last: LineInCommit;
  first: LineInCommit | undefined;
  file: FileHere;
  lasts: LinesHere;
  firsts: LinesHere | undefined;
}

// How the thread's lines differ in the worktree, if they do, and that's known. Lines that the pull
// request itself removes, as those on its left mostly are, haven't changed since.
function changeOf(
  { last, first, file: { path, versions }, lasts, firsts }: Found,
  { side }: ThreadPosition,
  committedBy: CommittedBy,
): ThreadChange | undefined {
  const { worktree, head } = versions;
  const lines = linesThen(last, first);

  if (lasts.worktree.between === undefined || hasAll(worktree, lines)) {
    return undefined;
  }

  const inHead = hasAll(head, lines);

  if (side === "LEFT" && !inHead && lasts.mergeBase.line !== undefined) {
    return undefined;
  }

  return {
    how: hasNone(worktree, lines) ? "removed" : "changed",
    by: inHead ? "uncommitted" : committedBy,
    instead: [
      ...insteadOf(path, lasts.worktree, firsts?.worktree),
      ...insteadOf(path, lasts.head, firsts?.head),
    ],
    was: lines
      .slice(-linesShown)
      .map(({ number, text }) => ({ text, isKept: keptAt(betweenIn(worktree, number)) > 0 })),
  };
}

// Where a thread on the commit's line, which the worktree hasn't, comes among its lines: among those
// removed after the line before it, as the line shows there where another version has it, or else under
// the last of those in its place.
function orderOf(
  { worktree: { version, between } }: LinesHere,
  line: number,
  isOnLine: boolean,
): number | undefined {
  if (between === undefined || keptAt(between) > 0) {
    return undefined;
  }

  return isOnLine
    ? placeRemoved(between.before, nthBetween(version, between, line))
    : Math.max(1, between.after - 1);
}

// Gives the file of a commit GitHub has as it is here, if the review numbers its lines.
type FileOf = (file: FileInCommit) => FileHere | undefined;

function placeFound(
  found: Found,
  position: ThreadPosition,
  committedBy: CommittedBy,
): ThreadPlace | undefined {
  const { file, lasts, firsts } = found;
  const on = targetsOf(file.path, lasts, firsts);
  const change = changeOf(found, position, committedBy);

  if (on.length === 0 && (change?.instead ?? []).length === 0) {
    return undefined;
  }

  const order = orderOf(lasts, found.last.line, on.length > 0);

  return { kind: "lines", on, ...(change && { change }), ...(order !== undefined && { order }) };
}

function placeOf(
  { position, last, first, isMissing, files }: ThreadSpot,
  fileOf: FileOf,
  committedIn: (commit: string) => CommittedBy,
): ThreadPlace {
  const here = files.map(fileOf).find((file) => file?.isHere === true);
  const path = here?.path ?? null;

  function nowhere(why: Extract<ThreadPlace, { kind: "nowhere" }>["why"]): ThreadPlace {
    return { kind: "nowhere", why, path };
  }

  if (position.isFile) {
    return nowhere("file");
  }

  const gone = path === null ? "noFile" : "gone";

  if (last === undefined && isMissing) {
    return nowhere("missing");
  }

  if (last === undefined) {
    return nowhere(files.some(({ lines }) => lines === null) ? "unread" : gone);
  }

  // The line's file here, and where it is in that.
  function hereOf({ file: each, line }: LineInCommit) {
    const file = fileOf(each);

    return file && { file, lines: linesHere(file, line) };
  }

  const lastHere = hereOf(last);

  if (lastHere === undefined) {
    return nowhere("unread");
  }

  const { file, lines: lasts } = lastHere;
  const firstHere = first && hereOf(first);
  const firsts = firstHere?.file.path === file.path ? firstHere.lines : undefined;
  const found = { last, first, file, lasts, firsts };

  return placeFound(found, position, committedIn(last.file.commit)) ?? nowhere(gone);
}

// What changed lines of the pull request's commit that HEAD hasn't, if that commit's here, and one of
// the two has all of the other's commits, and has none that were taken off the other. Lines of any other
// commit could be changed by either.
async function readCommittedBy(
  directory: string,
  { pull, base }: Record<"pull" | "base", string>,
  head: string,
): Promise<(commit: string) => CommittedBy> {
  const { apart } =
    // Stryker disable next-line ConditionalExpression: only saves asking git, as HEAD has its own lines.
    pull === head ? { apart: null } : await apartOf(directory, { head: pull, base });

  const isEither = apart === null || apart.rewritten !== undefined;
  const common = isEither ? null : await mergeBaseOf(directory, pull, head);

  const by = new Map<string | null, CommittedBy>([
    [head, "unpulled"],
    [pull, "unpushed"],
  ]).get(common);

  return (commit) => (commit === pull ? (by ?? null) : null);
}

function filesOf(named: ReadonlyMap<string, NumberedFile>): NumberedFile[] {
  return [...named.values()];
}

// The file of a thread here, where its lines there haven't changed, or it's on none.
function unchangedIn(place: ThreadPlace): string | null {
  if (place.kind === "nowhere") {
    return place.path;
  }

  const on = place.change === undefined ? place.on[0] : undefined;

  return on?.path ?? null;
}

// Finds the threads' lines, and how the review numbers those of their files.
async function findNumbered(
  directory: string,
  commits: Parameters<typeof findThreads>[1],
  threads: Parameters<typeof findThreads>[2],
  local: Parameters<typeof numberedFiles>[2],
) {
  const spots = await findThreads(directory, commits, threads);
  const files = spots.flatMap(({ files: all, last, first }) => [...all, last?.file, first?.file]);
  const numbered = await numberedFiles(directory, byCommit(files), local);

  return { spots, numbered };
}

export async function placeThreads({
  directory,
  head: pull,
  base,
  threads,
  reviewBase,
  hideWhitespace,
}: RpcInput<typeof threadPlacesRpc>): Promise<RpcOutput<typeof threadPlacesRpc>> {
  const head = await hashOf(directory, "HEAD");

  if (head === undefined) {
    return {
      places: threads.map(({ id }) => [id, { kind: "nowhere", why: "unread", path: null }]),
    };
  }

  const local = { head, base: reviewBase?.commit, hideWhitespace };

  const [{ spots, numbered }, committedIn] = await Promise.all([
    findNumbered(directory, { pull, base }, threads, local),
    readCommittedBy(directory, { pull, base }, head),
  ]);

  const every = [...numbered.values()].flatMap(filesOf);

  const [inHead, inBase] = await Promise.all([
    linesAt(
      directory,
      head,
      every.map(({ headPath }) => headPath),
    ),
    linesAt(
      directory,
      reviewBase?.commit ?? head,
      every.map(({ basePath }) => basePath),
    ),
  ]);

  const known = { inHead, inBase };

  // By the commit GitHub has each in, and its path there.
  const here = new Map(
    [...numbered].flatMap(([commit, named]) =>
      [...named].map(([path, file]) => [`${commit}:${path}`, fileHere(file, known, reviewBase)]),
    ),
  );

  const placed = spots.map((spot) => ({
    id: spot.id,
    place: placeOf(spot, ({ commit, path }) => here.get(`${commit}:${path}`), committedIn),
  }));

  const then = new Map(threads.map(({ id, version }) => [id, version]));

  const changed = await changesOnlyHere(
    directory,
    { head, pull },
    placed.flatMap(({ id, place }) => {
      const path = unchangedIn(place);
      const version = then.get(id);

      return path === null || version === undefined ? [] : [{ id, path, version }];
    }),
  );

  return {
    places: placed.map(({ id, place }) => {
      const file = changed.get(id);

      return [id, file === undefined ? place : { ...place, file }];
    }),
  };
}
