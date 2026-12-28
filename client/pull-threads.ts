import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";
import type { FileChanged, PlaceBetween, PullThread, ThreadPlace } from "../shared/pull-threads";
import type { CommentTarget } from "./comments";
import type { Between } from "./committed-files";
import type { FilePlace } from "./file-place";
import type { FileInto, ListedKey } from "./focus-into";
import type { GroupName } from "./groups";
import { versionOf } from "./numbering";
import type { Version } from "./numbering";
import type { Visitable } from "./review-keys";
import type { Opens } from "./review-list";
import { isUnresolved } from "./thread-turns";
import { startedAt } from "./under-line";
import type { LinesPlace, ThreadOnFile, ThreadOnLines } from "./under-line";

// The commits, or the range of them, selected in Commits, and where the diffs of those have each of
// the threads whose line they have, by its ID.
export interface InCommits {
  between: Between;
  places: ReadonlyMap<string, PlaceBetween>;
}

// The commits selected in Commits, if any are, and what's changed since the last review, or since
// threads were last sent, if that's known, each with the threads its diffs have.
export interface ThreadsIn {
  commits?: InCommits | undefined;
  since?: InCommits | undefined;
}

// A thread of the pull request, as the sidebar lists it: the path of its file here, or where that
// isn't here, on GitHub, where it's placed here, once it is, and in the diffs of the commits selected,
// if they have its line, the lines it's listed at, if it's on any, and the file whose diff shows it,
// as what's selected in Commits has a group list it, if one does.
export interface ListedThread {
  thread: PullThread;
  path: string;
  place: ThreadPlace | undefined;
  inCommits: ThreadOnLines["inCommits"];
  target: CommentTarget | undefined;
  file: FileInto | undefined;
}

// What the thread takes focus as, and is shown as.
export function threadKey({ id }: Pick<PullThread, "id">): ListedKey {
  return `thread:${id}`;
}

// The versions of a file a thread's listed at a line of, the first that has it.
const versions: readonly Version[] = ["worktree", "head", "mergeBase"];

// The groups whose diffs of a file have a line of each version, the first that lists it first: one of
// the worktree is in what's unstaged, or where all of the file is staged, in that, one that's only
// in HEAD, as uncommitted changes remove it, in what's staged, or else unstaged, and either in the
// branch's, where the uncommitted changes leave the file as it is, and one only the merge base has,
// in that alone.
const groupsOf: Record<Version, readonly GroupName[]> = {
  worktree: ["modified", "untracked", "staged", "committed"],
  head: ["staged", "modified", "committed"],
  mergeBase: ["committed"],
};

// The file whose diff has the line, as a group lists it, of those that may, if one does: for one of the
// merge base, only where the branch's diffs go from that.
function fileOf(
  target: CommentTarget,
  opens: Opens,
  mayList: (group: GroupName) => boolean = () => true,
): FileInto | undefined {
  if (target.base !== undefined && target.base.commit !== opens.from) {
    return undefined;
  }

  const { path } = target;

  const group = groupsOf[versionOf(target)].find(
    (name) => mayList(name) && opens[name].includes(path),
  );

  if (group === undefined) {
    return undefined;
  }

  return group === "committed" ? { group, path, shows: "commits" } : { group, path };
}

// The same, of the diffs of what's selected in Commits now, if one of those has the thread: of the
// branch's, which has HEAD's lines, and those of the merge base it goes from, of the changes since the
// last review, which has the worktree's, or of the commits selected, where the thread's on a line of
// theirs, or on a file of any of them as a whole.
function fileNow(
  targets: readonly CommentTarget[],
  inCommits: Pick<PlaceBetween, "path"> | undefined,
  { now, from }: Opens,
): FileInto | undefined {
  if (now === undefined) {
    return undefined;
  }

  const { selected, files } = now;

  const shown = targets.find(
    (target) =>
      (selected === "commits" && (versionOf(target) === "head" || target.base?.commit === from)) ||
      (selected === "sinceReview" && versionOf(target) === "worktree"),
  );

  const path = files.find((file) => file === (shown?.path ?? inCommits?.path));

  return path === undefined ? undefined : { group: "committed", path, shows: selected };
}

// The file whose diff likely has the line, as a group lists it, while it's still being read which does:
// the first that has its version.
export function likelyFile(
  target: CommentTarget,
  opens: Opens | undefined,
  isReading: boolean,
): FileInto | undefined {
  return isReading && opens !== undefined ? fileOf(target, opens) : undefined;
}

// The lines a thread shows under, each in the version of the file that has it: its own, from the
// worktree's on, and then, where those are gone, those in their place.
function linesOf({ on, change }: LinesPlace): CommentTarget[] {
  return [
    ...versions.flatMap((version) => on.filter((target) => versionOf(target) === version)),
    ...(change?.instead ?? []),
  ];
}

// What changed the lines of a thread here, where that's known, or else its file since an agent was sent
// it, where either has changed here.
function changedBy({ change, file }: LinesPlace): FileChanged | null | undefined {
  if (change === undefined) {
    return file;
  }

  return change.by === "unpulled" ? undefined : change.by;
}

// The file whose diff shows how the lines of the thread with the ID have changed here, or else its file
// has, where they have, and what's selected in Commits shows the thread without that: of what's changed
// since the last review, or else of the uncommitted changes, where it's those that changed them, or else
// of the branch's. Any commits that change its file may be what changed that, but not uncommitted changes.
function fileChanged(
  id: string,
  place: ThreadPlace | undefined,
  opens: Opens,
  { commits, since }: ThreadsIn,
): FileInto | undefined {
  if (place?.kind !== "lines") {
    return undefined;
  }

  const by = changedBy(place);

  if (by === undefined) {
    return undefined;
  }

  const isUncommitted = by === "uncommitted";
  const isOfFile = place.change === undefined;
  const inCommits = commits?.places.get(id);
  const inSince = since?.places.get(id);

  const isInCommits = inCommits !== undefined && (isOfFile ? !isUncommitted : inCommits.isChanged);

  if (isInCommits || (isUncommitted && opens.now === undefined)) {
    return undefined;
  }

  if (inSince !== undefined && (isOfFile || inSince.isChanged)) {
    return { group: "committed", path: inSince.path, shows: "sinceReview" };
  }

  const [file] = linesOf(place).flatMap(
    (target) => fileOf(target, opens, (group) => (group !== "committed") === isUncommitted) ?? [],
  );

  return file && isUncommitted ? { ...file, shows: "uncommitted" } : file;
}

// Whether a thread's on a file as a whole, and the path the file has here, if it's here.
function wholeFileOf(place: ThreadPlace | undefined): { path: string | null } | undefined {
  return place?.kind === "nowhere" && place.why === "file" ? { path: place.path } : undefined;
}

// The files whose diffs show a thread on a file as a whole, the one to open first: as what's selected in
// Commits lists it, but where uncommitted changes have changed it since an agent was sent the thread,
// and then as a group does.
function wholeFiles(place: ThreadPlace | undefined, opens: Opens): (FileInto | undefined)[] {
  const path = wholeFileOf(place)?.path ?? undefined;

  return path === undefined
    ? []
    : [
        place?.file === "uncommitted" ? undefined : fileNow([], { path }, opens),
        fileOf({ path, side: "new", line: 1 }, opens),
      ];
}

function listedAt(
  thread: PullThread,
  place: ThreadPlace | undefined,
  opens: Opens | undefined,
  shown: ThreadsIn,
): ListedThread {
  const elsewhere = place?.kind === "nowhere" ? place.path : null;
  const targets = place?.kind === "lines" ? linesOf(place) : [];
  const [target] = targets;
  const { commits } = shown;
  const inCommits = commits?.places.get(thread.id);

  const files =
    opens === undefined
      ? []
      : [
          fileChanged(thread.id, place, opens, shown),
          fileNow(targets, inCommits, opens),
          ...targets.map((each) => fileOf(each, opens)),
          ...wholeFiles(place, opens),
        ].flatMap((file) => file ?? []);

  return {
    thread,
    path: target?.path ?? elsewhere ?? thread.position.path,
    place,
    inCommits: commits && inCommits && { ...inCommits, between: commits.between },
    target,
    file: files[0],
  };
}

function byText(one: string, other: string): number {
  return Number(one > other) - Number(one < other);
}

// Where the thread is among those of its file: by where it is among the worktree's lines, or else the
// line it's listed at, before them all where it's on the file as a whole, and after them where it's on
// none.
function lineOf({ place, target }: ListedThread): number {
  if (wholeFileOf(place) !== undefined) {
    return 0;
  }

  const order = place?.kind === "lines" ? place.order : undefined;

  return order ?? target?.line ?? Number.MAX_SAFE_INTEGER;
}

// Where the thread is, in the file whose diff shows it, if one does.
export function placeOf(listed: ListedThread): FilePlace {
  return { path: listed.file?.path ?? listed.path, line: lineOf(listed) };
}

// The pull request's threads, as the sidebar lists them, by where each is here, by its ID, and the
// files the groups list, once they are, and where it is in the commits selected in Commits, and in what's
// changed since the last review: by file, by its path, and in the order of the file's lines, those on
// the file as a whole first and those on none last, and on one line in the order they were started.
export function listedThreads(
  threads: readonly PullThread[],
  places: ReadonlyMap<string, ThreadPlace>,
  opens?: Opens,
  shown: ThreadsIn = {},
): ListedThread[] {
  return threads
    .map((thread) => listedAt(thread, places.get(thread.id), opens, shown))
    .toSorted(
      (one, other) =>
        byText(one.path, other.path) ||
        lineOf(one) - lineOf(other) ||
        (one.target?.line ?? 0) - (other.target?.line ?? 0) ||
        startedAt(one.thread) - startedAt(other.thread),
    );
}

// Whether the lines of any of the threads, by where each is here, have changed, or its file has since an
// agent was sent it.
export function hasChanged(places: ReadonlyMap<string, ThreadPlace>): boolean {
  return [...places.values()].some(
    (place) => place.kind === "lines" && (place.change ?? place.file) !== undefined,
  );
}

// Those of the threads that are still to be resolved.
export function unresolvedOf(listed: readonly ListedThread[]): ListedThread[] {
  return listed.filter(({ thread }) => isUnresolved(thread));
}

// The same, as keys visit them, each where a diff shows it.
export function visitableThreads(listed: readonly ListedThread[]): Visitable[] {
  return unresolvedOf(listed).map((each) => ({
    key: threadKey(each.thread),
    file: each.file,
    at: placeOf(each),
  }));
}

// The IDs of the threads that are folded: the resolved ones, but for those a reply is pending to, or
// as each was last folded or unfolded, by its ID.
export function foldedOf(
  listed: readonly ListedThread[],
  folds: ReadonlyMap<string, boolean>,
  replied: ReadonlySet<string>,
): ReadonlySet<string> {
  return new Set(
    listed.flatMap(({ thread: { id, isResolved } }) =>
      isResolved && (folds.get(id) ?? !replied.has(id)) ? [id] : [],
    ),
  );
}

// The threads on each of the lines here they show under. Those that aren't resolved have their lines
// show, though they're unchanged ones outside the hunks, and of the resolved ones, only those held,
// by their IDs.
export function threadsOnLines(
  listed: readonly ListedThread[],
  held: ReadonlySet<string>,
): ThreadOnLines[] {
  return listed.flatMap(({ thread, place, inCommits }) =>
    place?.kind === "lines"
      ? linesOf(place).map((target) => ({
          thread,
          place,
          inCommits,
          target,
          holdsLines: !thread.isResolved || held.has(thread.id),
        }))
      : [],
  );
}

// The threads on files here as a whole, in the order they're listed.
export function threadsOnFiles(listed: readonly ListedThread[]): ThreadOnFile[] {
  return listed.flatMap(({ thread, place }) => {
    const path = wholeFileOf(place)?.path ?? undefined;

    return place === undefined || path === undefined ? [] : [{ thread, place, path }];
  });
}

// Those of the threads on the file whose diff it is, which its group lists at the path: at the one the
// uncommitted changes have it at, once that's read, though a commit has it at another.
export function threadsOnFile(
  path: string,
  { review }: Pick<RpcOutput<typeof diffRpc>, "review">,
  threads: readonly ThreadOnFile[] = [],
): ThreadOnFile[] {
  const at = review?.path ?? path;

  return threads.filter((each) => each.path === at);
}

// Whether one of the threads has the unchanged lines it's on show in the file at the path.
export function holdsLinesOf(threads: readonly ThreadOnLines[], path: string): boolean {
  return threads.some(({ target, holdsLines }) => holdsLines && target.path === path);
}
