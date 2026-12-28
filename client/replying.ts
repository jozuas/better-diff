import { createContext } from "react";

import type { PullThread, ThreadsRead } from "../shared/pull-threads";
import type { Reply, ReplyChange } from "../shared/replies";
import { bodyOf } from "../shared/review";
import { asUnfinished } from "../shared/unfinished";
import { idAfter } from "./comments";
import type { DraftBox, SavesOtherwise } from "./drafts";
import type { ListedKey } from "./focus-into";
import { placeOf } from "./pull-threads";
import type { ListedThread } from "./pull-threads";
import { isResolvable, isToResolve, replyNote } from "./resolves";
import type { Visitable } from "./review-keys";
import type { Note } from "./review-text";
import type { TabFocus } from "./tab-focus";
import { lastOf } from "./thread-turns";

// The replies pending on the workspace, to threads of any of its pull requests, in the order they were
// made, and what changes them.
export interface KeptReplies {
  replies: readonly Reply[];
  onChange: (...changes: ReplyChange[]) => void;
}

// The panel's, and none outside it.
export const KeptRepliesContext = createContext<KeptReplies | undefined>(undefined);

// A reply being written to a thread, by its ID on GitHub, of the pull request with the page: a new one,
// or an edit of the one with the id, with what that said as it started, at the thread's end, under its
// line, or where the sidebar lists it, or an edit where the review lists the reply.
export interface Replying {
  pullRequest: string;
  thread: string;
  id: number | undefined;
  said: string;
  where: "line" | "list" | "review";
  // Whether it was started with focus on the thread's row in the sidebar, which focus goes back to once
  // it's left, or to the reply's own under that, once it's saved.
  fromRow?: boolean;
}

// The replies pending to the threads of the branch's pull request, and what writes them, one at a
// time, and none while a comment's written, as a comment is. Starting or editing one sets aside what's
// being written, where that would be lost.
export interface Replies extends DraftBox {
  // Those to the thread, by its ID.
  to: (thread: string) => readonly Reply[];
  // All of them, to any of its threads.
  pending: readonly Reply[];
  // The one being written, if any.
  replying: Replying | undefined;
  onReply: (thread: string, where: Replying["where"], fromRow?: boolean) => void;
  onEdit: (reply: Reply, where: Replying["where"]) => void;
  // Saves it, an edited one with what was chosen of its thread, so that it resolves that, or doesn't.
  onSave: (text: string) => void;
  // How else what's being written can be saved: so that it resolves its thread once it's posted, where it
  // can, or doesn't any more, where it's to.
  otherwise: SavesOtherwise | undefined;
  // What one that's to resolve its thread says of that.
  noteOf: (reply: Reply) => Note | undefined;
  onDelete: (id: number) => void;
  // Deletes all of them.
  onDiscard: () => void;
}

// Outside the panel, and while the branch's pull request isn't read, there are none.
export const RepliesContext = createContext<Replies | undefined>(undefined);

const noReplies: readonly Reply[] = [];

// All the replies kept, the same until they're others.
export function repliesKept(kept: Pick<KeptReplies, "replies"> | undefined): readonly Reply[] {
  return kept?.replies ?? noReplies;
}

// The replies pending to threads of the pull request with the page, of those kept, as the workspace's
// branch may have had another when some were written.
export function repliesOn(
  kept: Pick<KeptReplies, "replies"> | undefined,
  page: string | undefined,
): Reply[] {
  return repliesKept(kept).filter(({ pullRequest }) => pullRequest === page);
}

// The IDs of the threads of the pull request with the page that replies are pending to, of those kept,
// or being written to.
export function repliedTo(
  kept: Pick<KeptReplies, "replies"> | undefined,
  page: string | undefined,
  replying?: Replying,
): ReadonlySet<string> {
  const written = replying === undefined ? [] : [replying];

  return new Set([...repliesOn(kept, page), ...written].map(({ thread }) => thread));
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

// What saves what's written as a reply, if it says anything: a new one, after all those pending on the
// workspace, or an edit, which `resolves` its thread, while it has just the comments given, by their
// IDs, or doesn't, and which answers all that's in that, where it's given, or where what it edits doesn't
// say what it said any more, a new one, unfinished.
function replySaved(
  replies: readonly Reply[],
  { pullRequest, thread, id, said }: Replying,
  text: string,
  { resolves, to }: { resolves: Reply["resolves"]; to?: PullThread | undefined },
): Extract<ReplyChange, { kind: "add" | "edit" }> | undefined {
  const body = bodyOf(text);

  if (body === undefined) {
    return undefined;
  }

  const more = {
    ...(resolves && { resolves }),
    ...(to && { answers: { last: lastOf(to), at: Date.now() } }),
  };

  const made = { id: idAfter(replies), pullRequest, thread };

  return id === undefined
    ? { kind: "add", reply: { ...made, body, ...more } }
    : { kind: "edit", id, body, said, instead: made, ...more };
}

// What sets aside what's written of a reply, as another comment or reply is started: the same as saving
// it, but for it's not finished then, and answers nothing until it is. An edit resolves the thread if the
// reply did.
export function replySetAside(
  replies: readonly Reply[],
  replying: Replying,
  text: string,
): ReplyChange[] {
  const edited = replies.find(({ id }) => id === replying.id);
  const change = replySaved(replies, replying, text, { resolves: edited?.resolves });

  if (change === undefined) {
    return [];
  }

  return change.kind === "add"
    ? [{ kind: "add", reply: asUnfinished(change.reply) }]
    : [asUnfinished(change)];
}

// What deletes the reply, as it shows.
export function replyDeleted({ id, body }: Reply): ReplyChange {
  return { kind: "delete", id, said: body };
}

// What the reply with the id takes focus as, and is shown as.
export function replyKey(id: number): ListedKey {
  return `reply:${id}`;
}

interface Writing {
  replying: Replying | undefined;
  box: DraftBox;
  // What moves focus to a reply in the sidebar.
  focus: Pick<TabFocus, "toListed">;
  onStart: (next: Replying) => void;
  // Has nothing be written any more.
  onEnd: () => void;
}

// The replies of those the workspace keeps that are to the pull request, as its threads were last read,
// with what writes them: none while it isn't read.
export function repliesOf(
  kept: KeptReplies | undefined,
  pull: Pick<ThreadsRead, "url" | "threads" | "viewer"> | undefined,
  { replying, box, focus, onStart, onEnd }: Writing,
): Replies {
  const page = pull?.url;
  const pending = repliesOn(kept, page);

  function threadOf(id: string | undefined): PullThread | undefined {
    return pull?.threads.find((thread) => thread.id === id);
  }

  // Saves what's written, which resolves its thread where it's given the comments that has, and moves focus
  // to a new one in the sidebar, where it was started there.
  function save(text: string, resolves?: Reply["resolves"]): void {
    onEnd();

    if (kept !== undefined && replying !== undefined) {
      const to = threadOf(replying.thread);
      const change = replySaved(kept.replies, replying, text, { resolves, to });

      if (change !== undefined) {
        kept.onChange(change);
      }

      if (change?.kind === "add" && (replying.where === "list" || startedInRow(replying))) {
        focus.toListed(replyKey(change.reply.id));
      }
    }
  }

  // The reply being edited, as it's pending.
  const edited = pending.find(({ id }) => id === replying?.id);

  function savesOtherwise(): SavesOtherwise | undefined {
    if (isToResolve(edited, pull)) {
      return { command: "saveUnresolving", save };
    }

    const thread = threadOf(replying?.thread);

    if (thread === undefined || !isResolvable(thread)) {
      return undefined;
    }

    const seen = thread.comments.map(({ id }) => id);

    return {
      command: "saveAndResolve",
      save: (text) => {
        save(text, seen);
      },
    };
  }

  return {
    ...box,
    to: (thread) => pending.filter((reply) => reply.thread === thread),
    pending,
    replying,
    onReply: (thread, where, fromRow = false) => {
      if (page !== undefined) {
        onStart({ pullRequest: page, thread, id: undefined, said: "", where, fromRow });
      }
    },
    onEdit: ({ pullRequest, thread, id, body }, where) => {
      onStart({ pullRequest, thread, id, said: body, where });
    },
    otherwise: savesOtherwise(),
    noteOf: (reply) => (pull === undefined ? undefined : replyNote(reply, pull)),
    onSave: (text) => {
      save(text, edited?.resolves);
    },
    onDelete: (id) => {
      kept?.onChange(...pending.filter((each) => each.id === id).map(replyDeleted));
    },
    onDiscard: () => {
      kept?.onChange(...pending.map(replyDeleted));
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
