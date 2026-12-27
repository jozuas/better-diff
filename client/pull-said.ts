import type { GitHubFailure } from "../shared/github";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import type { PullRead } from "./pull-context";

type Named = Pick<PullRequest, "number" | "host">;

// What the review calls the pull request.
export function pullTitle({ number }: Pick<Named, "number">): string {
  return `Pull request #${number}`;
}

// Whether the pull request is still being read for the first time.
export function isReading({ read, failure }: Pick<PullRead, "read" | "failure">): boolean {
  return read === undefined && failure === undefined;
}

// What's said until it's read.
export function readingSaid({ number }: Pick<Named, "number">): string {
  return `Reading #${number}…`;
}

// What the pull request's tab calls it: its number, and once it's read, its title, and both.
export interface PullNamed {
  number: string;
  title: string;
  whole: string;
}

export function pullNamed(
  { number }: Pick<Named, "number">,
  read?: Pick<ThreadsRead, "title">,
): PullNamed {
  const title = read?.title ?? "";

  return { number: `#${number}`, title, whole: `#${number} ${title}`.trimEnd() };
}

// What keeps the pull request from being read, and what to do about it: with a command to run, or a page
// to go to, and why GitHub, or what asks it, says so, where it does.
export interface FailureSaid {
  said: string;
  advice: string;
  command?: string;
  page?: string;
  reason?: string;
}

// The same, by what GitHub's reached with, or answers.
export function failureSaid({ number, host }: Named, failure: GitHubFailure): FailureSaid {
  if (failure.kind === "missing") {
    return {
      said: "GitHub's CLI isn't installed",
      advice: "Pull requests are read with `gh`. Install it where Paseo's daemon runs.",
      page: "https://cli.github.com",
    };
  }

  if (failure.kind === "signedOut") {
    return {
      said: `Signed out of ${host}`,
      advice: "Sign in with GitHub's CLI where Paseo's daemon runs:",
      command: `gh auth login --hostname ${host}`,
    };
  }

  return failure.kind === "refused"
    ? {
        said: `GitHub doesn't show you #${number}`,
        advice: "Check that who `gh` is signed in as can see it.",
        reason: failure.reason,
      }
    : {
        said: "GitHub couldn't be reached",
        advice: "It's tried again every minute.",
        reason: failure.reason,
      };
}

// The buttons of what says so, by their names, in their order.
export function noticeButtons(failure?: Pick<FailureSaid, "command">): string[] {
  if (failure === undefined) {
    return [];
  }

  return failure.command === undefined ? ["retry"] : ["copy", "retry"];
}

// What a toast says once GitHub, or what asks it, refuses to resolve a thread of the pull request, or
// unresolve it, which then shows as it did, and why.
export function resolveRefused(
  { pullRequest, isResolved }: { pullRequest: Named; isResolved: boolean },
  failure: GitHubFailure,
): string {
  const said = isResolved ? "The thread wasn't resolved" : "The thread is still resolved";

  return `${said}: ${"reason" in failure ? failure.reason : failureSaid(pullRequest, failure).said}`;
}

// Whether there's a review to open for the pull request, though nothing's pending: once it's read, or
// it couldn't be, as the review says what to do about it.
export function isReviewable({
  pullRequest,
  read,
  failure,
}: Pick<PullRead, "pullRequest" | "read" | "failure">): boolean {
  return pullRequest !== undefined && (read !== undefined || failure !== undefined);
}

// When what shows of the pull request was read, where it couldn't be since: its time, and on another
// day than now, its date too.
export function asOfSaid(asked: number, now: number, locale?: string, timeZone?: string): string {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone }).format(asked);
  const day = date.format(asked);

  return day === date.format(now) ? `As of ${time}` : `As of ${day}, ${time}`;
}
