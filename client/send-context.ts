import { createContext } from "react";

import type { PullThread } from "../shared/pull-threads";
import type { SeenThread } from "../shared/review";
import type { Answered } from "./answered";
import type { ReviewComment } from "./comments";
import type { Handing } from "./feedback";
import type { HandedNote, SendAll } from "./handed";
import { agentOf, opening } from "./open-agent";
import type { OpenAgent } from "./open-agent";
import type { Unsent } from "./unsent";

// What sends threads of the branch's pull request to agents.
export interface SendsThreads {
  // What each says of the agent it was last sent to, by its ID, where there's something to say.
  notes: ReadonlyMap<string, HandedNote>;
  // What couldn't be sent, as it's said where that was asked for.
  unsent: Unsent;
  // Those the viewer has answered in a reply that's pending.
  answered: Answered;
  // The resolved ones the viewer's been on, or has resolved here, as they were then.
  seen: readonly SeenThread[];
  // Those that sending all that aren't resolved sends, and what that's called.
  all: SendAll;
  // Asks which agent to send the thread to, beside what has focus, which has it back once one's
  // chosen, or none is.
  onSend: (thread: Pick<PullThread, "id">) => void;
  // The same, of those that aren't resolved.
  onSendAll: () => void;
  // Whether what changes from when a review, or threads together, are sent to an agent is what's changed
  // since, as it isn't on someone else's pull request, nor while one still has threads sent before.
  startsAnew: boolean;
  // Has the threads that the agent has, or had, on the files of the comments, be ones it was sent again, as
  // those went to it in a review.
  onReviewed: (comments: readonly ReviewComment[], handing: Handing) => void;
  // Shows an agent's tab, where Paseo can.
  openAgent: OpenAgent | undefined;
}

// What opens the agent the thread was sent to, where there's one to open.
export function openerOf(
  sends: Pick<SendsThreads, "notes" | "openAgent">,
  { id }: Pick<PullThread, "id">,
): (() => void) | undefined {
  return opening(sends, agentOf(sends.notes.get(id)));
}

// Stryker disable next-line ObjectLiteral,ArrayDeclaration,BooleanLiteral,StringLiteral: never read, as said below.
const none: SendAll = { threads: [], isAgain: false, label: "" };

// The panel's, around all that shows threads, and none outside it.
// Stryker disable next-line ObjectLiteral,ArrayDeclaration,BooleanLiteral: what shows threads shows in the panel, which gives its own.
export const SendsThreadsContext = createContext<SendsThreads>({
  notes: new Map(),
  unsent: { threads: new Map(), all: undefined },
  answered: new Map(),
  seen: [],
  all: none,
  onSend: () => {},
  onSendAll: () => {},
  // Stryker disable next-line BooleanLiteral: so does what sends anything.
  startsAnew: true,
  onReviewed: () => {},
  openAgent: undefined,
});
