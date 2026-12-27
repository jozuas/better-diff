import type {
  FileChanged,
  PullThread,
  ThreadChange,
  ThreadComment,
  ThreadPlace,
  ThreadsRead,
} from "../shared/pull-threads";
import { plainText } from "./plain-text";

// Who GitHub says wrote what an account that's gone did.
const gone = "ghost";

export function authorOf({ author }: Pick<ThreadComment, "author">): string {
  return author ?? gone;
}

// Whether the viewer wrote it, once it's known who that is.
export function isBy({ author }: Pick<ThreadComment, "author">, viewer?: string): boolean {
  return author === viewer;
}

// What shows of a comment hidden on GitHub, in place of what it says.
export function hiddenSaid(reason: string): string {
  return `Hidden as ${reason}`;
}

// That a thread's resolved, and by whom, where GitHub says.
export function resolvedSaid({ resolvedBy }: Pick<PullThread, "resolvedBy">): string {
  return resolvedBy === null ? "Resolved" : `Resolved by ${resolvedBy}`;
}

// How much of what a comment says is worth showing on one line.
const startShown = 200;

// The start of what's written as Markdown, on one line, without its marks.
export function startOf(body: string): string {
  return plainText(body).slice(0, startShown);
}

// The start of what a comment says, or of one hidden on GitHub, that it is.
export function commentStart({ body, hidden }: Pick<ThreadComment, "body" | "hidden">): string {
  return hidden === null ? startOf(body) : hiddenSaid(hidden);
}

type Commented = Pick<PullThread, "comments">;

// The start of what a thread's first comment says.
export function threadStart({ comments: [first] }: Commented): string {
  return first === undefined ? "" : commentStart(first);
}

// The last comment of a thread after its first that says something, or that GitHub hides, where it hides
// them all: none where there's only the first.
export function lastReply({ comments }: Commented): ThreadComment | undefined {
  const replies = comments.slice(1);

  return replies.findLast(({ hidden }) => hidden === null) ?? replies.at(-1);
}

// Who wrote a thread's first comment, as GitHub says.
export function firstOf({ comments: [first] }: Commented): Pick<ThreadComment, "author"> {
  return { author: first?.author ?? null };
}

// Who started a thread.
export function starterOf(thread: Commented): string {
  return authorOf(firstOf(thread));
}

// The thread's page on GitHub, which is its first comment's.
export function pageOf({ comments: [first] }: Commented): string {
  return first?.url ?? "";
}

// Whether GitHub says a thread's outdated, and has it on no line of the pull request any more.
function isGone({ isOutdated, position }: Pick<PullThread, "isOutdated" | "position">): boolean {
  return isOutdated && position.now === null;
}

const changes = {
  changed: { line: "Line changed", lines: "Lines changed", by: "Changed" },
  removed: { line: "Line removed", lines: "Lines removed", by: "Removed" },
} as const;

// That commits of the pull request that aren't here change the lines a thread's on.
const changedThere = "Changed on GitHub, not here yet";

// How the lines a thread was on have changed since, if they have.
function changeOf(place: ThreadPlace | undefined): ThreadChange | undefined {
  return place?.kind === "lines" ? place.change : undefined;
}

// How the thread's lines have been changed here, or its file has since an agent was sent it, where the
// pull request doesn't have that: by what isn't committed yet, or isn't pushed.
export function changedOnlyHere(place: ThreadPlace | undefined): FileChanged | undefined {
  const change = changeOf(place);
  const by = change === undefined ? place?.file : change.by;

  return by === null || by === "unpulled" ? undefined : by;
}

// What a thread's marked as for that, if it is.
export function onlyHereMark(place: ThreadPlace | undefined): string | undefined {
  const by = changedOnlyHere(place);
  const change = changeOf(place);

  if (by === undefined) {
    return undefined;
  }

  const changed = change === undefined ? "File changed" : changes[change.how].by;

  return `${changed}, not ${by === "uncommitted" ? "committed" : "pushed"}`;
}

// That the lines a thread was on have changed since, or that the pull request's own change of them isn't
// here yet.
function changeSaid({ how, by, was }: ThreadChange): string {
  if (by === "unpulled") {
    return changedThere;
  }

  return was.length === 1 ? changes[how].line : changes[how].lines;
}

// What a thread's marked as, if anything: how its lines have changed here, or else how its file has
// since an agent was sent it, where that's only here, or else that it's outdated,
// or while they're here as they were, and the pull request has commits that aren't, that those have
// changed them.
export function markOf(
  thread: Pick<PullThread, "isOutdated" | "position">,
  place: ThreadPlace | undefined,
  isBehind: boolean,
): string | undefined {
  const onlyHere = onlyHereMark(place);
  const change = changeOf(place);

  if (onlyHere !== undefined) {
    return onlyHere;
  }

  if (change !== undefined) {
    return changeSaid(change);
  }

  if (!isGone(thread)) {
    return undefined;
  }

  return place?.kind === "lines" && isBehind ? changedThere : "Outdated";
}

// What a thread's called, by who started it.
export function threadLabel(thread: Commented): string {
  return `Review thread by ${starterOf(thread)}`;
}

// Whether the viewer can't reply to a thread for the pull request's conversation being locked, as those who
// may write to its repository still can then.
export function isLockedTo(
  { canReply }: Pick<PullThread, "canReply">,
  read: Pick<ThreadsRead, "isLocked"> | undefined,
): boolean {
  return !canReply && read?.isLocked === true;
}

// What the button that resolves a thread, or unresolves it, says.
export function resolveLabel({ isResolved }: Pick<PullThread, "isResolved">): string {
  return isResolved ? "Unresolve" : "Resolve";
}

// What the same shows, where it's an icon.
export function resolveIcon({ isResolved }: Pick<PullThread, "isResolved">): string {
  return isResolved ? "CircleDot" : "CircleCheck";
}
