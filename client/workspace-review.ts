import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { LastReviewed, Told } from "../shared/kept-review";
import { changedBy, noReview, reviewChange } from "../shared/review";
import type { Mark, Review, ReviewChange, ReviewComment, reviewChangeRpc } from "../shared/review";
import { debounced } from "./debounce";

// What tells a view from every other, on this client and the host's others.
function newWriter(): string {
  return `${Date.now()}-${Math.random()}`;
}

// What a view sends the server at once: writes of its own, in turn.
type Sent = Omit<RpcInput<typeof reviewChangeRpc>, "workspace">;

// The review as a view shows it, with what changes it.
export interface ReviewState {
  comments: readonly ReviewComment[];
  message: string;
  // The worktree as the last review was sent of it, or that there's none, once it's known.
  reviewed: LastReviewed | undefined;
  // The files marked as reviewed.
  marks: readonly Mark[];
  onChange: (...changes: ReviewChange[]) => void;
}

// A view's review of the workspace, as the plugin's server has the workspace keep it.
export interface Reviewing {
  // What tells the view's writes from others'.
  writer: string;
  // What the view shows, the same until it changes, with the same marks until those do, and what
  // hears that it has, until the function it gives is called.
  value: () => Review;
  subscribe: (listener: () => void) => () => void;
  // Makes the changes, which show at once, and resolves once the workspace keeps them.
  change: (...changes: ReviewChange[]) => Promise<void>;
  // Sends at once, as the page goes away, as once Paseo reloads, what would otherwise wait its
  // turn: the writes the workspace hasn't kept yet, the one under way too, as it may never reach
  // the server, and the changes made since, all together. The server makes each once, and the view
  // sends them again in turn, should the page stay.
  leave: () => void;
  // Hears what the workspace keeps of the review.
  told: (told: Told) => void;
}

interface Keeping {
  writer: string;
  // Sends writes to the server, which answers once the workspace keeps them.
  send: (sent: Sent) => Promise<void>;
  // Hears that a change couldn't be kept.
  failed: () => void;
}

// How many milliseconds after a write couldn't be kept it's tried again.
const retryAfter = 5000;

interface Written {
  write: number;
  changes: ReviewChange[];
  kept: (() => void)[];
}

// The review as the view was last told the workspace keeps it, with the view's own changes it
// hasn't been told of yet made after it, in the order the view made them. The view's told only of
// what the workspace keeps, with how many of the view's writes are made in it, so what it's told of
// is never taken back, and a write shows over it until the view's told of it, whether the server's
// answer or what the view's told reaches it first. The view sends its changes to the server one
// write at a time, in turn, the changes made while one is under way together in the next, so that
// the server makes them in the order the view made them. Whatever it sends has every write it
// hasn't heard is kept, from the first, as what it sends at once as the page goes away has the one
// under way with the one after it, so that the workspace keeps a write only with those before it,
// whichever of what's sent the host can't keep. The server makes each view's write after those that
// reached it before, so a change of another view's shows, under this view's own, once the view's
// told of it, and once it's told of this view's too, they're as the workspace keeps them, as on
// every other view. A write that can't be kept still shows, says so, and is tried again every five
// seconds, without saying so again, until it's kept, or at once with the next change, which says so
// again where it fails.
function reviewing({ writer, send, failed }: Keeping): Reviewing {
  const listeners = new Set<() => void>();
  let heard = noReview;
  // The writes not yet kept, in turn, and those the view hasn't been told of yet.
  const unkept: Written[] = [];
  let unseen: Written[] = [];
  // The changes made since the last write started, and what hears that they're kept.
  let unsent: ReviewChange[] = [];
  let unsentKept: (() => void)[] = [];
  let written = 0;
  let sending = false;
  const retrying = debounced(retryAfter);
  let shown = noReview;

  function show(): void {
    const next = changedBy(heard, [...unseen.flatMap(({ changes }) => changes), ...unsent]);

    if (JSON.stringify(next) !== JSON.stringify(shown)) {
      const same = JSON.stringify(next.marks) === JSON.stringify(shown.marks);

      shown = { ...next, marks: same ? shown.marks : next.marks };

      for (const listener of listeners) {
        listener();
      }
    }
  }

  // Has the changes made since the last write started make the next write, if there are any.
  function writeUnsent(): void {
    if (unsent.length === 0) {
      return;
    }

    written += 1;

    const next = { write: written, changes: unsent, kept: unsentKept };

    unsent = [];
    unsentKept = [];
    unkept.push(next);
    unseen.push(next);
  }

  // The writes not yet kept, in turn, or else one of the changes made since.
  function nextWrites(): Written[] {
    if (unkept.length === 0) {
      writeUnsent();
    }

    return [...unkept];
  }

  async function sendWrites(writes: readonly Written[]): Promise<void> {
    await send({ writer, writes: writes.map(({ write, changes }) => ({ write, changes })) });
  }

  // Sends the writes without hearing whether they're kept, as the page goes away.
  async function sendLeaving(writes: readonly Written[]): Promise<void> {
    try {
      await sendWrites(writes);
    } catch {
      // Sent again in turn, should the page stay.
    }
  }

  async function sendNext(again: boolean): Promise<void> {
    const next = sending ? [] : nextWrites();

    if (next.length === 0) {
      return;
    }

    sending = true;

    try {
      await sendWrites(next);
      unkept.splice(0, next.length);
      sending = false;

      for (const kept of next.flatMap((write) => write.kept)) {
        kept();
      }

      void sendNext(false);
    } catch {
      sending = false;

      if (!again) {
        failed();
      }

      retrying.set(() => {
        void sendNext(true);
      });
    }
  }

  return {
    writer,
    value: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    change: async (...changes) => {
      if (changes.length === 0) {
        return;
      }

      // As the server reads them, so that the view shows what it will.
      const read = changes.map((change) => reviewChange.parse(change));

      const typed = read.some((change) => change.kind === "message" && change.said === undefined);

      // A message typed takes the place of those typed before that haven't been sent yet.
      unsent = [...unsent.filter((change) => !typed || change.kind !== "message"), ...read];
      show();

      await new Promise<void>((resolve) => {
        unsentKept.push(resolve);
        void sendNext(false);
      });
    },
    told: ({ taken, review }) => {
      heard = review;
      unseen = unseen.filter(({ write }) => write > taken);
      show();
    },
    leave: () => {
      writeUnsent();

      if (unkept.length > 0) {
        void sendLeaving(unkept);
      }
    },
  };
}

// What a view sends its writes to the plugin's server with, and hears that a change couldn't be
// kept with.
export interface Sending {
  change: (input: RpcInput<typeof reviewChangeRpc>) => Promise<RpcOutput<typeof reviewChangeRpc>>;
  failed: () => void;
}

// A view's review of the workspace, as reviewing has it, of a writer of its own, sending its
// writes, and hearing those that couldn't be kept, with the latest of what does each.
export function reviewingThrough(
  workspace: string,
  latest: { readonly current: Sending },
): Reviewing {
  return reviewing({
    writer: newWriter(),
    send: async (sent) => {
      await latest.current.change({ workspace, ...sent });
    },
    failed: () => {
      latest.current.failed();
    },
  });
}

// What a workspace's row in Paseo's sidebar says of that many comments pending.
export function badgeLabel(count: number): string {
  return count === 1 ? "1 comment" : `${count} comments`;
}
