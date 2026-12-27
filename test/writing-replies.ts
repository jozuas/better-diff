import { repliesOf, replyDeleted, replySetAside } from "../client/replying";
import type { Replying } from "../client/replying";
import type { WrittenReplies } from "../client/workspace-replies";
import type { Reply, ReplyChange } from "../shared/replies";
import { replyOf } from "./replies";
import type { Done } from "./reviewing";

// What a user does to the replies pending as they show: `at` picks which, if it's of one.
export interface DoingReplies {
  kind: "add" | "edit" | "setAside" | "delete" | "discard";
  at: number;
  text: string;
}

const { nothing } = { nothing: undefined };

// What the user's saving of what's written of a reply changes, as its box does.
function saved(replies: readonly Reply[], replying: Replying, text: string): ReplyChange[] {
  const changes: ReplyChange[] = [];

  repliesOf(
    {
      replies,
      onChange: (...made) => {
        changes.push(...made);
      },
    },
    nothing,
    {
      replying,
      box: { written: () => text, onWrite: () => {}, asks: false, onCancel: () => {} },
      onStart: () => {},
      onEnd: () => {},
    },
  ).onSave(text);

  return changes;
}

// Has the user do it, with a text of its own by its number, and gives what comes of it.
export function replied(
  { value, change }: WrittenReplies,
  { kind, at, text: words }: DoingReplies,
  number: number,
): Done {
  const replies = value();
  const { pullRequest, thread } = replyOf();
  const text = `r${number}${words}.`;
  const picked = replies[at % Math.max(1, replies.length)];
  const where = "line" as const;

  if (kind === "discard") {
    void change(...replies.map(replyDeleted));

    return { gone: replies.map(({ body }) => body), made: [] };
  }

  if (kind === "add") {
    const writing = { pullRequest, thread, id: nothing, said: "", where };

    void change(...saved(replies, writing, text));

    return { gone: [], made: [text] };
  }

  if (picked === undefined) {
    return { gone: [], made: [] };
  }

  if (kind === "delete") {
    void change(replyDeleted(picked));

    return { gone: [picked.body], made: [] };
  }

  const writing = { ...picked, said: picked.body, where };
  const written = kind === "setAside" ? replySetAside : saved;

  void change(...written(replies, writing, text));

  return { gone: [picked.body], made: [text] };
}
