import { replyDeleted, replySaved, replySetAside } from "../client/replying";
import type { WrittenReplies } from "../client/workspace-replies";
import { replyOf } from "./replies";
import type { Done } from "./reviewing";

// What a user does to the replies pending as they show: `at` picks which, if it's of one.
export interface DoingReplies {
  kind: "add" | "edit" | "setAside" | "delete" | "discard";
  at: number;
  text: string;
}

const { nothing } = { nothing: undefined };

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
    const made = replySaved(replies, writing, text, { resolves: nothing });

    void change(...(made === undefined ? [] : [made]));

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
  const set = replySetAside(replies, writing, text);
  const saved = replySaved(replies, writing, text, { resolves: nothing });

  void change(...(kind === "setAside" || saved === undefined ? set : [saved]));

  return { gone: [picked.body], made: [text] };
}
