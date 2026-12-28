import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import { bodyOf } from "../shared/review";
import type { Addressee, ReviewComment } from "../shared/review";
import { forAnother, pageHere } from "./comment-pulls";
import type { PullRead } from "./pull-context";

// Whose pull request the branch has, so far as it's known: `unread` until GitHub says, and `unknown`
// until it's known whether there's one.
export type Whose =
  | { kind: "unknown" | "none" }
  | { kind: "unread"; pullRequest: PullRequest }
  | { kind: "own" | "other"; pullRequest: PullRequest; read: ThreadsRead };

export function whoseOf({
  isKnown,
  pullRequest,
  read,
}: Pick<PullRead, "isKnown" | "pullRequest" | "read">): Whose {
  if (pullRequest === undefined) {
    return { kind: isKnown ? "none" : "unknown" };
  }

  return read === undefined
    ? { kind: "unread", pullRequest }
    : { kind: read.isOwn ? "own" : "other", pullRequest, read };
}

// What comments sent to an agent are taken out of: the review they'd be posted to someone else's pull
// request with. On the viewer's own, an agent's who they're for.
export function takenOutSaid(whose: Whose): string | undefined {
  return whose.kind === "other"
    ? `Taken out of your review of #${whose.pullRequest.number}`
    : undefined;
}

// The same of one sent by itself, which can be for another pull request than the branch has.
export function takenFrom(
  comment: Pick<ReviewComment, "pullRequest">,
  pull: Parameters<typeof whoseOf>[0],
): string | undefined {
  const other = forAnother(comment, pageHere(pull));

  return other === undefined
    ? takenOutSaid(whoseOf(pull))
    : `Taken out of what's ${other.toLowerCase()}`;
}

type Destination = "agent" | "post";

// Where the review can go: what its first button does, which Enter presses, and what the one beside it
// does, if there's one.
export interface Destinations {
  primary: Destination | undefined;
  secondary: Destination | undefined;
}

function toPull(agent: "agent" | undefined): Destinations {
  return { primary: "post", secondary: agent };
}

// The same, by whose pull request it's of, and whether it has comments, which an agent can be sent.
const destinations: Record<Whose["kind"], (agent: "agent" | undefined) => Destinations> = {
  unknown: (agent) => ({ primary: undefined, secondary: agent }),
  none: () => ({ primary: "agent", secondary: undefined }),
  own: (agent) => ({ primary: agent ?? "post", secondary: agent && "post" }),
  unread: toPull,
  other: toPull,
};

// Where a review whose message says nothing goes, with comments pending, or none. One of someone else's
// pull request goes to it, and Enter has it go to an agent only where it's known to be nobody else's: a
// review meant for a person doesn't reach an agent instead.
export function destinationsOf(whose: Whose["kind"], hasComments: boolean): Destinations {
  return destinations[whose](hasComments ? "agent" : undefined);
}

// Whom a message started now is for: whom the review's first button has it go to, once that's known.
export function startsTo(whose: Whose, { primary }: Destinations): Addressee | undefined {
  if (primary === "post") {
    return "pullRequest" in whose ? whose.pullRequest.number : undefined;
  }

  return primary;
}

// Whom the message that's kept is for, while it says something, once it's known whose pull request the
// branch has. One kept without that is for an agent, as each was in 2.0, and as its box says until then.
export function keptFor(
  { message, messageTo }: { message: string; messageTo: Addressee | undefined },
  whose: Whose["kind"],
): Addressee | undefined {
  return messageTo ?? (whose === "unknown" || bodyOf(message) === undefined ? undefined : "agent");
}

// Where a review goes whose message says something, for whom that's given: to them first, whatever's
// pending since it was started, and with no pull request, nowhere first where it's for one.
export function destinationsTo(
  messageTo: Addressee,
  whose: Whose,
  hasComments: boolean,
): Destinations {
  const post = "pullRequest" in whose ? "post" : undefined;

  return messageTo === "agent"
    ? { primary: "agent", secondary: post }
    : { primary: post, secondary: hasComments ? "agent" : undefined };
}
