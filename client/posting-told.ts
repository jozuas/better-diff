import { unresolvedOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";

// How what's said matters: that it's done, that something's to be looked at, that it failed, or that
// something's awaited.
export type Severity = "done" | "warning" | "error" | "waiting";

// What the review says at its top of sending or posting it.
export interface ReviewNotice {
  severity: Severity;
  said: string;
  // What GitHub says of it, if that's to be said too.
  reason?: string;
  // The page to go to for it, if there's one.
  url?: string | undefined;
  // Whether there's something to try again.
  retries?: boolean;
  // How many comments it says still pend, and which threads that replies posted were to resolve it says
  // aren't, by GitHub's IDs.
  left?: number;
  unresolved?: readonly string[];
  // Whether it's of a review the viewer has pending on GitHub, or of an agent it was sent to.
  isOfPending?: boolean;
  isOfAgent?: boolean;
}

// What came of sending or posting the review: what the review says of it, and what a toast does where
// the review's closed, which has to say of what.
export interface Told extends ReviewNotice {
  toast: string;
}

const variants = { done: "success", warning: "warning", error: "error", waiting: "info" } as const;

interface ToastOptions {
  variant: (typeof variants)[Severity];
  durationMs: number;
}

const severities = { success: "done", warning: "warning", error: "error" } as const;

// What came of sending the review to an agent.
export function agentTold({
  message,
  variant,
}: {
  message: string;
  variant: keyof typeof severities;
}): Told {
  return { severity: severities[variant], said: message, toast: message, isOfAgent: true };
}

// How a toast shows: long enough to be read, which is four seconds, and one more for each 40 characters
// over 60.
export function toastOptions({ severity, toast }: Told): ToastOptions {
  return {
    variant: variants[severity],
    durationMs: 4000 + 25 * Math.max(0, toast.length - 60),
  };
}

// What a toast says of it, if one does, and what the review goes on saying of it as it's opened again.
interface Saying {
  toasts: Told[];
  last: Told | undefined;
}

// The review says it itself while it shows, and else a toast does, after which the review says all but
// what's done, which leaves nothing to do.
export function sayingOf(told: Told, showsReview: boolean): Saying {
  return {
    toasts: showsReview ? [] : [told],
    last: showsReview || told.severity !== "done" ? told : undefined,
  };
}

// Whether the review's open: from each time it's told it's opened until what that returns is called.
export interface Openness {
  isOpen: () => boolean;
  open: () => () => void;
}

export function openness(): Openness {
  let isOpen = false;

  return {
    isOpen: () => isOpen,
    open: () => {
      isOpen = true;

      return () => {
        isOpen = false;
      };
    },
  };
}

// What a notice's still so by: how many comments are pending, whether the viewer's known to have a review
// pending on GitHub, and which of the pull request's threads, by their IDs, are resolved.
export interface ReviewNow {
  comments: number;
  hasPending: boolean;
  resolved: ReadonlySet<string>;
}

// Those of the threads the notice says aren't resolved that still aren't, as they're listed.
export function stillUnresolved(
  { unresolved }: ReviewNotice,
  listed: readonly ListedThread[],
): ListedThread[] {
  const said = new Set(unresolved);

  return unresolvedOf(listed).filter(({ thread }) => said.has(thread.id));
}

// Whether what the notice is about is still so: as many comments pending as it says do, or more, or any
// of the threads unresolved that it says are, and no review pending on GitHub known of, which is what the
// review says then.
export function isStill(
  { left = 0, unresolved = [], isOfPending = false }: ReviewNotice,
  { comments, hasPending, resolved }: ReviewNow,
): boolean {
  const isLeft = left > 0 && comments >= left;
  const isUnresolved = unresolved.some((thread) => !resolved.has(thread));

  return (isLeft || isUnresolved || left + unresolved.length === 0) && !(isOfPending && hasPending);
}
