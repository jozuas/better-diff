import type { GitHubFailure } from "../shared/github";
import type { PullRequest, Unasked } from "../shared/pull-request";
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

// What went wrong where GitHub couldn't do what it was asked, though it might once it's asked again, and
// when to, and when it's asked for the pull request again.
const troubles = {
  limited: {
    said: "GitHub is limiting how often you can ask",
    again: "Try again later",
    // GitHub says itself for how long, which can be longer than a minute.
    advice: "It's read again once GitHub allows that.",
  },
  failed: {
    said: "GitHub had an error",
    again: "Try again later",
    advice: "It's tried again every minute.",
  },
  unanswered: {
    said: "GitHub couldn't be reached",
    again: "Try again",
    advice: "It's tried again every minute.",
  },
} as const;

type Trouble = Extract<GitHubFailure, { kind: keyof typeof troubles }>;

// The same, as is said of what was asked of it.
export function troubleSaid({ kind }: Pick<Trouble, "kind">): string {
  const { said, again } = troubles[kind];

  return `${said}. ${again}`;
}

// What keeps the pull request from being read, and what to do about it: with a command to run, or a page
// to go to, by its name, and why GitHub, or what asks it, says so, where it does.
export interface FailureSaid {
  said: string;
  advice: string;
  command?: string;
  page?: { name: string; url: string };
  reason?: string;
}

const cliPage = "https://cli.github.com";

function signingIn(host: string): string {
  return `gh auth login --hostname ${host}`;
}

// What to do for the pull request of a branch to show, that's on GitHub, where `gh` can't ask for it: a
// command to run, or without one, the page to get `gh` from.
export function toSeePull({ kind, host }: Unasked): {
  said: string;
  command?: string;
  page: string;
} {
  return kind === "missing"
    ? {
        said: "Install `gh`, GitHub's CLI, where Paseo's daemon runs, to see this branch's pull request here:",
        page: cliPage,
      }
    : {
        said: "Sign in to `gh` where Paseo's daemon runs to see this branch's pull request here:",
        command: signingIn(host),
        page: cliPage,
      };
}

// The same, by what GitHub's reached with, or answers.
export function failureSaid({ number, host }: Named, failure: GitHubFailure): FailureSaid {
  if (failure.kind === "missing") {
    return {
      said: "GitHub's CLI isn't installed",
      advice: "Pull requests are read with `gh`. Install it where Paseo's daemon runs.",
      page: { name: cliPage, url: cliPage },
    };
  }

  if (failure.kind === "signedOut") {
    return {
      said: `Signed out of ${host}`,
      advice: "Sign in with GitHub's CLI where Paseo's daemon runs:",
      command: signingIn(host),
    };
  }

  if (failure.kind === "unauthorized") {
    return {
      said: "Your sign-in to GitHub needs to be authorized for this organization",
      advice: "The organization uses single sign-on. Authorize `gh` for it, then try again:",
      page: { name: "Authorize on GitHub", url: failure.url },
    };
  }

  return failure.kind === "refused"
    ? {
        said: `GitHub doesn't show you #${number}`,
        advice: "Check that who `gh` is signed in as can see it.",
        reason: failure.reason,
      }
    : {
        said: troubles[failure.kind].said,
        advice: troubles[failure.kind].advice,
        reason: failure.reason,
      };
}

// The buttons of the notices over what the pull request's tab lists, by their names, in their order: those
// of what says so, where it couldn't be read, what copies the command that brings the branch here and on
// GitHub together, where one does, and what shows the changes since the viewer's review, where there are
// any.
export function noticeButtons(
  failure: Pick<FailureSaid, "command"> | undefined,
  { hasCommand, hasSince }: Record<"hasCommand" | "hasSince", boolean>,
): string[] {
  return [
    ...(failure?.command === undefined ? [] : ["copy"]),
    ...(failure === undefined ? [] : ["retry"]),
    ...(hasCommand ? ["pull"] : []),
    ...(hasSince ? ["since"] : []),
  ];
}

// Why something asked of GitHub of the pull request wasn't done: as GitHub says, where it refused that, and
// else in words that say what to do about it.
function whySaid(pullRequest: Named, failure: GitHubFailure): string {
  if (failure.kind === "refused") {
    return failure.reason;
  }

  return "reason" in failure ? troubleSaid(failure) : failureSaid(pullRequest, failure).said;
}

// What a toast says once GitHub, or what asks it, refuses to resolve a thread of the pull request, or
// unresolve it, which then shows as it did, and why.
export function resolveRefused(
  { pullRequest, isResolved }: { pullRequest: Named; isResolved: boolean },
  failure: GitHubFailure,
): string {
  const said = isResolved ? "The thread wasn't resolved" : "The thread is still resolved";

  return `${said}: ${whySaid(pullRequest, failure)}`;
}

// Whether there's a review to open for the pull request, though nothing's pending: once it's read, or
// it couldn't be, as the review says what to do about it, and where there was one of the pull request the
// branch had, while its own is read.
export function isReviewable(
  { pullRequest, read, failure }: Pick<PullRead, "pullRequest" | "read" | "failure">,
  was = false,
): boolean {
  return pullRequest !== undefined && (was || read !== undefined || failure !== undefined);
}

// When what shows of the pull request was read, where it couldn't be since: its time, and on another
// day than now, its date too.
export function asOfSaid(asked: number, now: number, locale?: string, timeZone?: string): string {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone }).format(asked);
  const day = date.format(asked);

  return day === date.format(now) ? `As of ${time}` : `As of ${day}, ${time}`;
}
