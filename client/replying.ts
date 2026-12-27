import { createContext } from "react";

import type { Reply, ReplyChange } from "../shared/replies";
import { bodyOf } from "../shared/review";
import { idAfter } from "./comments";
import type { ListedKey } from "./focus-into";
import type { WrittenNowhere } from "./placing";
import { placeOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import type { Visitable } from "./review-keys";
import type { ThreadOnLines } from "./under-line";

// The replies pending on the workspace, to threads of any of its pull requests, in the order they were
// made, and what changes them.
export interface KeptReplies {
  replies: readonly Reply[];
  onChange: (...changes: ReplyChange[]) => void;
}

// The panel's, and none outside it.
export const KeptRepliesContext = createContext<KeptReplies | undefined>(undefined);

// A reply being written to a thread, by its ID on GitHub: a new one, or an edit of the one with the id,
// with what that said as it started, at the thread's end, under its line, or where the sidebar lists it,
// or an edit where the review lists the reply.
export interface Replying {
  thread: string;
  id: number | undefined;
  said: string;
  where: "line" | "list" | "review";
  // Whether it was started with focus on the thread's row in the sidebar, which focus goes back to once
  // it's saved or left.
  fromRow?: boolean;
}

// The replies pending to the threads of the branch's pull request, and what writes them, one at a time,
// and none while a comment's written, as a comment is.
export interface Replies {
  // Those to the thread, by its ID.
  to: (thread: string) => readonly Reply[];
  // All of them, to any of its threads.
  pending: readonly Reply[];
  // The one being written, if any.
  replying: Replying | undefined;
  // Starts a new one, but where that's being written there already.
  onReply: (thread: string, where: Replying["where"], fromRow?: boolean) => void;
  onEdit: (reply: Reply, where: Replying["where"]) => void;
  // What's written of it, kept apart from where it's written, which goes while its thread shows
  // nowhere, and comes back with it.
  written: () => string;
  onWrite: (text: string) => void;
  onSave: (text: string) => void;
  onCancel: () => void;
  onDelete: (id: number) => void;
  // Deletes all of them.
  onDiscard: () => void;
}

// Outside the panel, and while the branch's pull request isn't read, there are none.
export const RepliesContext = createContext<Replies | undefined>(undefined);

// The replies pending to threads of the pull request with the page, as the workspace's branch may have
// had another when some were written.
export function repliesOn(replies: readonly Reply[], page: string | undefined): Reply[] {
  return replies.filter(({ pullRequest }) => pullRequest === page);
}

// What's being written there to the thread with the ID, if anything: under its line, where the sidebar
// lists it, or in the review.
export function writtenThere(
  replying: Replying | undefined,
  thread: string,
  where: Replying["where"],
): Replying | undefined {
  return replying?.thread === thread && replying.where === where ? replying : undefined;
}

// Whether what's being written was started with focus on its thread's row in the sidebar.
export function startedInRow(replying: Replying | undefined): boolean {
  return replying?.fromRow === true;
}

// Whether a new reply to the thread with the ID is being written there.
export function isReplying(
  replying: Replying | undefined,
  thread: string,
  where: Replying["where"],
): boolean {
  const written = writtenThere(replying, thread, where);

  return written !== undefined && written.id === undefined;
}

// Whether a thread of those folded shows as one line: but for while a reply's being written to it
// under its line.
export function showsFolded(
  folded: ReadonlySet<string>,
  thread: string,
  replying: Replying | undefined,
): boolean {
  return folded.has(thread) && writtenThere(replying, thread, "line") === undefined;
}

// What saves what's written as a reply on the page's pull request, if it says anything: a new one,
// after all those pending on the workspace, or an edit.
function replySaved(
  replies: readonly Reply[],
  page: string,
  { thread, id, said }: Pick<Replying, "thread" | "id" | "said">,
  text: string,
): ReplyChange | undefined {
  const body = bodyOf(text);

  if (body === undefined) {
    return undefined;
  }

  return id === undefined
    ? { kind: "add", reply: { id: idAfter(replies), pullRequest: page, thread, body } }
    : { kind: "edit", id, body, said };
}

// What the reply with the id takes focus as, and is shown as.
export function replyKey(id: number): ListedKey {
  return `reply:${id}`;
}

interface Writing {
  replying: Replying | undefined;
  // What's written of it, or of the comment being written.
  written: { current: string };
  // Has another be written, or none, in place of what's being written.
  onReplying: (replying?: Replying) => void;
}

// The replies of those the workspace keeps that are to the pull request with the page, with what
// writes them: none while there's no page, as while the pull request isn't read.
export function repliesOf(
  kept: KeptReplies | undefined,
  page: string | undefined,
  { replying, written, onReplying }: Writing,
): Replies {
  const replies = kept?.replies ?? [];
  const pending = repliesOn(replies, page);

  function start(next: Replying): void {
    written.current = next.said;
    onReplying(next);
  }

  return {
    to: (thread) => pending.filter((reply) => reply.thread === thread),
    pending,
    replying,
    onReply: (thread, where, fromRow = false) => {
      if (!isReplying(replying, thread, where)) {
        start({ thread, id: undefined, said: "", where, fromRow });
      }
    },
    onEdit: ({ thread, id, body }, where) => {
      start({ thread, id, said: body, where });
    },
    written: () => written.current,
    onWrite: (text) => {
      written.current = text;
    },
    onSave: (text) => {
      const change =
        page === undefined || replying === undefined
          ? undefined
          : replySaved(replies, page, replying, text);

      onReplying();

      if (change !== undefined) {
        kept?.onChange(change);
      }
    },
    onCancel: () => {
      onReplying();
    },
    onDelete: (id) => {
      kept?.onChange({ kind: "delete", id });
    },
    onDiscard: () => {
      kept?.onChange(...pending.map(({ id }): ReplyChange => ({ kind: "delete", id })));
    },
  };
}

// The replies pending to the threads as they're listed, as keys visit them, each in the diff that shows
// its thread, if one does, and it isn't folded there.
export function visitableReplies(
  listed: readonly ListedThread[],
  folded: ReadonlySet<string>,
  to: Replies["to"],
): Visitable[] {
  return listed.flatMap((each) =>
    to(each.thread.id).map(({ id }) => ({
      key: replyKey(id),
      file: folded.has(each.thread.id) ? undefined : each.file,
      at: placeOf(each),
    })),
  );
}

// What's being written under a line to a thread, if anything, while it shows under none, as the
// thread's on none now.
export function replyNowhere(
  replying: Replying | undefined,
  onLines: readonly ThreadOnLines[],
): WrittenNowhere | undefined {
  if (replying?.where !== "line" || onLines.some(({ thread }) => thread.id === replying.thread)) {
    return undefined;
  }

  return replying.id === undefined ? "reply" : "replyEdit";
}
