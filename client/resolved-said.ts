import type { NotResolved } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import { failureSaid } from "./pull-said";
import type { ListedThread } from "./pull-threads";
import { writtenSaid } from "./resolves";
import type { ToResolve } from "./resolves";
import { authorOf } from "./thread-said";

function threadsSaid(count: number): string {
  return `${count} ${count === 1 ? "thread" : "threads"}`;
}

// What follows what's asked or said of a review's posting, of the threads its replies resolve with it, by
// what that `does` to them: nothing where they resolve none.
export function withThreads(does: "resolve" | "resolved", count: number): string {
  return count === 0 ? "" : `, and ${does} ${threadsSaid(count)}`;
}

// How many threads there are for each reason, each once, as they first come.
function byReason(reasons: readonly string[]): [why: string, count: number][] {
  return [...new Set(reasons)].map((why) => [why, reasons.filter((each) => each === why).length]);
}

// Which of the threads that the replies are to resolve won't be, and why, a line for each reason.
export function staysSaid(resolving: readonly ToResolve[]): string[] {
  const reasons = resolving.flatMap(({ by }) => (by === undefined ? [] : [writtenSaid(by)]));

  return byReason(reasons).map(([why, count]) => `${threadsSaid(count)} won't be resolved: ${why}`);
}

// How the thread's lines have been changed here, or its file has since an agent was sent it, where the
// pull request doesn't have that: by what isn't committed yet, or isn't pushed.
function changedHere(
  thread: string,
  threads: readonly Pick<ListedThread, "thread" | "place">[],
): ("uncommitted" | "unpushed")[] {
  const place = threads.find((each) => each.thread.id === thread)?.place;
  const change = place?.kind === "lines" ? place.change : undefined;
  const by = change === undefined ? place?.file : change.by;

  return by === "uncommitted" || by === "unpushed" ? [by] : [];
}

// How many of the threads that the replies are to resolve have been addressed only here, where nobody
// else sees that, and what to do first for them to.
export function onlyHereSaid(
  resolving: readonly ToResolve[],
  threads: readonly Pick<ListedThread, "thread" | "place">[],
): string[] {
  const changes = resolving.flatMap(({ thread, by }) =>
    by === undefined ? changedHere(thread, threads) : [],
  );

  if (changes.length === 0) {
    return [];
  }

  const are = changes.length === 1 ? "is" : "are";
  const first = changes.includes("uncommitted") ? "commit and push" : "push";

  return [
    `${threadsSaid(changes.length)} you're resolving ${are} changed only here: ${first} first`,
  ];
}

function whyOf(why: NotResolved["why"], pullRequest: Pick<PullRequest, "number" | "host">): string {
  if (why.kind === "written") {
    return writtenSaid(authorOf({ author: why.by }));
  }

  return why.kind === "refused" ? why.reason : failureSaid(pullRequest, why).said;
}

// Which of the threads weren't resolved, though the replies that were to resolve them were posted, and
// why, a sentence for each reason.
export function unresolvedSaid(
  unresolved: readonly NotResolved[],
  pullRequest: Pick<PullRequest, "number" | "host">,
): string[] {
  return byReason(unresolved.map(({ why }) => whyOf(why, pullRequest))).map(([why, count]) => {
    const said = `${threadsSaid(count)} ${count === 1 ? "wasn't" : "weren't"} resolved: ${why}`;

    return said.endsWith(".") ? said : `${said}.`;
  });
}
