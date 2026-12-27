import type { GitHubFailure } from "../shared/github";
import type { Unposted } from "../shared/posting";
import type { PullRequest } from "../shared/pull-request";
import type { ReviewComment } from "./comments";
import type { Severity, Told } from "./posting-told";
import { failureSaid, troubleSaid } from "./pull-said";
import { whereSaid } from "./thread-listing";

export type Named = Pick<PullRequest, "number" | "host">;

export function toPull({ number }: Pick<Named, "number">): string {
  return `pull request #${number}`;
}

type Stopped = Extract<Unposted, { kind: "stopped" }>;

// Why nothing was posted, where something stopped it, and what to do about it.
const stops: Record<
  Exclude<Stopped["why"], "unsettled">,
  (to: string, isSent: boolean) => string
> = {
  pending: (to) =>
    `Nothing was posted, as you have a review pending on ${to} on GitHub. Submit or discard it there first.`,
  elsewhere: () =>
    "Nothing was posted from here, as another client, or copy of Better Diff, is posting the review, or has.",
  missing: (to) =>
    `Nothing was posted, as the commits of ${to} aren't here, and couldn't be fetched. Try again once GitHub can be reached.`,
  changed: (to) =>
    `Nothing was posted, as ${to}, or the files here, changed meanwhile. Look at where the comments go now, and post them again.`,
  edited: (_to, isSent) =>
    isSent
      ? "Nothing was posted, as the review was sent to an agent meanwhile."
      : "Nothing was posted, as the review was changed meanwhile. Look it over, and post it again.",
  tooFast: () =>
    "GitHub is limiting how fast you post. Nothing was posted: try again in a few minutes.",
};

export function same(severity: Severity, said: string): Told {
  return { severity, said, toast: said };
}

// What GitHub says of a thread it no longer has, as one deleted since the pull request was read.
const threadGone = /\bcould not resolve to a node\b.*'PRRT_/iu;

// What GitHub says of a comment's line, or its file, that it has no place for, though git does.
const lineRefused = /\b(?:line|path) could not be resolved/iu;

// Why the review wasn't posted, where GitHub refused it, by the reason that gives, and where that's a
// comment's line, whose that is, which is known of one alone, or a thread's that's gone, what to do.
function refusedSaid(reason: string, { comments, into }: NotPosted): Told {
  if (threadGone.test(reason)) {
    return same(
      "error",
      "Nothing was posted, as a thread you reply to was deleted meanwhile. The rest can be posted again.",
    );
  }

  if (!lineRefused.test(reason)) {
    const said = "Nothing was posted, as GitHub refused the review";

    return { severity: "error", said: `${said}.`, toast: `${said}: ${reason}`, reason };
  }

  const [only, ...others] = comments;

  const said =
    only === undefined || others.length > 0
      ? "GitHub refused the line of one of the comments, and doesn't say which. Nothing was posted: delete the one it may be, or send the review to an agent instead."
      : `GitHub refused the comment's line, ${whereSaid({ target: only, path: only.path })}. Nothing was posted.`;

  return { ...same("error", said), ...(into !== undefined && { into }) };
}

// What to do for a review to be posted, where GitHub couldn't be asked to.
const unasked: Record<
  "missing" | "signedOut" | "unauthorized",
  (to: string, host: string) => string
> = {
  missing: (to) => `Nothing was posted. Install GitHub's CLI, \`gh\`, to post to ${to}.`,
  signedOut: (to, host) =>
    `Nothing was posted. Sign in with \`gh auth login --hostname ${host}\` to post to ${to}.`,
  unauthorized: (to) =>
    `Nothing was posted. Authorize your sign-in to GitHub for this organization to post to ${to}.`,
};

// What stopped the review from being posted, but where an earlier one isn't settled, which the review says
// for as long as it isn't.
function stoppedSaid(
  { why, url }: Stopped,
  { pullRequest, isSent = false }: NotPosted,
): Told | undefined {
  return why === "unsettled"
    ? undefined
    : {
        ...same("warning", stops[why](toPull(pullRequest), isSent)),
        url: url ?? undefined,
        isUntilRead: why === "pending",
      };
}

// What's said where GitHub couldn't be asked to post a review, or couldn't do it.
function failedSaid(
  failure: Exclude<GitHubFailure, { kind: "refused" }>,
  pullRequest: Named,
): Told {
  return "reason" in failure
    ? {
        ...same("error", `Nothing was posted: ${troubleSaid(failure)}.`),
        reason: failure.reason,
      }
    : {
        ...same("error", unasked[failure.kind](toPull(pullRequest), pullRequest.host)),
        ...(failure.kind === "unauthorized" && { url: failure.url }),
        isUntilRead: true,
      };
}

// What's said, until the pull request's read again, where it couldn't be read as it's to be asked whether to
// post a review to it: it couldn't be posted either.
export function unreadSaid(failure: GitHubFailure, pullRequest: Named): Told {
  const told =
    failure.kind === "refused"
      ? {
          ...same("error", `Nothing was posted: ${failureSaid(pullRequest, failure).said}.`),
          reason: failure.reason,
        }
      : failedSaid(failure, pullRequest);

  return { ...told, isUntilRead: true };
}

// What wasn't posted: a review to the pull request, with the comments, the branch that was into as it was
// last read, if that's known, and whether a review was sent to an agent while it was being posted.
interface NotPosted {
  pullRequest: Named;
  comments: readonly ReviewComment[];
  into?: string;
  isSent?: boolean;
}

// What's said of why nothing was posted, and what to do about it: nothing where an earlier one isn't
// settled.
export function unpostedSaid(why: Unposted, posted: NotPosted): Told | undefined {
  if (why.kind === "stopped") {
    return stoppedSaid(why, posted);
  }

  return why.kind === "refused"
    ? refusedSaid(why.reason, posted)
    : failedSaid(why, posted.pullRequest);
}
