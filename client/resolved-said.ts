import type { NotResolved } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import type { Reply } from "../shared/replies";
import { failureSaid } from "./pull-said";
import type { ListedThread } from "./pull-threads";
import { writtenSaid } from "./resolves";
import type { ToResolve } from "./resolves";
import { listed } from "./review-text";
import { whereSaid } from "./thread-listing";
import { authorOf, changedOnlyHere } from "./thread-said";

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

// How many threads that are changed only here are named, where there are more.
const mostNamed = 3;

// Which of the threads that are answered have been changed only here, where nobody else sees that, and
// what to do first for them to.
export function onlyHereSaid(
  answered: readonly Pick<Reply, "thread">[],
  threads: readonly Pick<ListedThread, "thread" | "place" | "target" | "path">[],
): string[] {
  const changed = threads.filter(
    ({ thread, place }) =>
      changedOnlyHere(place) !== undefined && answered.some((each) => each.thread === thread.id),
  );

  if (changed.length === 0) {
    return [];
  }

  const names = [...new Set(changed.map(whereSaid))];

  const said =
    names.length > mostNamed ? `${threadsSaid(changed.length)} you're answering` : listed(names);

  const isUncommitted = changed.some(({ place }) => changedOnlyHere(place) === "uncommitted");
  const are = names.length === 1 ? "is" : "are";

  return [`${said} ${are} changed only here: ${isUncommitted ? "commit and push" : "push"} first`];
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
