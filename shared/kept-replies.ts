import type { RpcInput } from "@getpaseo/plugin";
import { z } from "zod";

import type { Metadata } from "./kept-review";
import { takenOf, takenWrites, unmadeOf } from "./kept-writes";
import { changedOf, keptOf, withoutOne } from "./late-edits";
import { reply } from "./replies";
import type { Reply, ReplyChange, replyChangeRpc } from "./replies";
import { asUnfinished, isUnfinished } from "./unfinished";

// The key of a workspace's metadata its replies are kept under, apart from its review's, as a version
// of the plugin that knows of no replies keeps only what it knows of a review.
const key = "better-diff.replies";

// A workspace's replies as its metadata keeps them, in the order of their ids, which is the order
// they were made in, with the numbers of the writes made in them.
const kept = z.object({ replies: z.array(reply), taken: takenWrites });

export type KeptReplies = z.infer<typeof kept>;

const nothingKept: KeptReplies = { replies: [], taken: [] };

// The replies a workspace's metadata keeps, or none where it keeps none, or the workspace has no
// metadata. Those this version of the plugin can't read, as some a later version kept, are
// `unreadable`, rather than none, as the next change would then be kept in place of them.
export function repliesKeptIn(metadata: Metadata | undefined): KeptReplies | "unreadable" {
  const keeps = metadata?.[key];

  if (keeps === undefined) {
    return nothingKept;
  }

  return kept.safeParse(keeps).data ?? "unreadable";
}

// How many replies are pending on a workspace with the metadata, as far as they can be read.
export function repliesPendingIn(metadata: Metadata): number {
  const keeps = repliesKeptIn(metadata);

  return keeps === "unreadable" ? 0 : keeps.replies.length;
}

// What of a workspace's metadata keeps the replies, as the workspace's metadata is set.
export function keepingReplies(now: KeptReplies): Record<typeof key, KeptReplies> {
  return { [key]: now };
}

function byId(one: Reply, other: Reply): number {
  return one.id - other.id;
}

type Edit = Extract<ReplyChange, { kind: "edit" }>;

// The reply once it's edited, which resolves its thread, answers what's in it, and is unfinished, only
// where the edit says so.
function editedAs(
  { id, pullRequest, thread }: Reply,
  { body, resolves, answers, ...edit }: Edit,
): Reply {
  const now = {
    id,
    pullRequest,
    thread,
    body,
    ...(resolves && { resolves }),
    ...(answers && { answers }),
  };

  return isUnfinished(edit) ? asUnfinished(now) : now;
}

// The replies with the one made after them, unless one has its id.
function added(replies: readonly Reply[], made: Reply): readonly Reply[] {
  return replies.some(({ id }) => id === made.id) ? replies : [...replies, made].toSorted(byId);
}

// What a late edit is kept as, which answers nothing until it's finished.
function keptAs(late: Reply, { resolves }: Edit): Reply {
  const { resolves: _resolves, ...rest } = late;

  return resolves === undefined ? rest : { ...rest, resolves };
}

// The replies once one's edited, or with the edit, where that came late, as a review's comments are.
function edited(replies: readonly Reply[], change: Edit): readonly Reply[] {
  const of = changedOf(replies, change);

  if (of === undefined) {
    const late = keptOf(replies, change);

    return late === undefined ? replies : added(replies, keptAs(late, change));
  }

  const now =
    of.id === change.id ? editedAs(of, change) : keptAs({ ...of, body: change.body }, change);

  return replies.map((each) => (each === of ? now : each));
}

// The replies once the change is made.
function changed(replies: readonly Reply[], change: ReplyChange): readonly Reply[] {
  if (change.kind === "add") {
    return added(replies, change.reply);
  }

  return change.kind === "delete" ? withoutOne(replies, change) : edited(replies, change);
}

// The replies once the changes are made, one after another.
export function repliesChangedBy(
  current: readonly Reply[],
  changes: readonly ReplyChange[],
): Reply[] {
  let now = current;

  for (const change of changes) {
    now = changed(now, change);
  }

  return [...now];
}

type Sent = Omit<RpcInput<typeof replyChangeRpc>, "workspace">;

// What a workspace keeps of its replies once a view's writes are made in them, one after another, but
// for those it keeps already: undefined where it keeps them all, as where they're sent again.
export function repliesWrittenBy(before: KeptReplies, sent: Sent): KeptReplies | undefined {
  const unmade = unmadeOf(before, sent);

  return (
    unmade && { replies: repliesChangedBy(before.replies, unmade.changes), taken: unmade.taken }
  );
}

// What a view is told of the replies a workspace keeps, as Paseo tells every client of the
// workspace's metadata: the replies, and how many of the view's own writes are made in them. Nothing
// of those that can't be read.
export interface ToldReplies {
  taken: number;
  replies: readonly Reply[];
}

export function repliesToldIn(
  metadata: Metadata | undefined,
  writer: string,
): ToldReplies | undefined {
  const now = repliesKeptIn(metadata);

  return now === "unreadable" ? undefined : { taken: takenOf(now, writer), replies: now.replies };
}
