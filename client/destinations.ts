import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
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

// Where a review with comments pending, or none, goes. One of someone else's pull request goes to it, and
// Enter has it go to an agent only where it's known to be nobody else's: a review meant for a person
// doesn't reach an agent instead.
export function destinationsOf(whose: Whose["kind"], hasComments: boolean): Destinations {
  return destinations[whose](hasComments ? "agent" : undefined);
}
