import { repliesOf, replySetAside } from "../client/replying";
import type { Replying } from "../client/replying";
import type { WrittenReplies } from "../client/workspace-replies";
import { threadsRead } from "./pull-threads";
import { replyOf } from "./replies";
import type { Done } from "./reviewing";

// What a user does to the replies pending as they show: `at` picks which, if it's of one.
export interface DoingReplies {
  kind: "add" | "edit" | "setAside" | "delete" | "discard";
  at: number;
  text: string;
}

const { nothing } = { nothing: undefined };

function ignored(): void {}

// The replies pending as they show, as the one's written, if one is.
function shownBy({ value, change }: WrittenReplies, replying: Replying | undefined) {
  const kept = {
    replies: value(),
    onChange: (...changes: Parameters<typeof change>) => {
      void change(...changes);
    },
  };

  return repliesOf(kept, threadsRead({ url: replyOf().pullRequest, threads: [] }), {
    replying,
    box: { written: () => "", onWrite: ignored, asks: false, onCancel: ignored },
    focus: { toListed: () => true },
    onStart: ignored,
    onEnd: ignored,
  });
}

// Has the user do it, with a text of its own by its number, and gives what comes of it.
export function replied(
  written: WrittenReplies,
  { kind, at, text: words }: DoingReplies,
  number: number,
): Done {
  const replies = written.value();
  const text = `r${number}${words}.`;
  const picked = replies[at % Math.max(1, replies.length)];
  const where = "line";

  if (kind === "discard") {
    shownBy(written, nothing).onDiscard();

    return { gone: replies.map(({ body }) => body), made: [] };
  }

  if (kind === "add") {
    shownBy(written, { ...replyOf(), id: nothing, said: "", where }).onSave(text);

    return { gone: [], made: [text] };
  }

  if (picked === undefined) {
    return { gone: [], made: [] };
  }

  if (kind === "delete") {
    shownBy(written, nothing).onDelete(picked.id);

    return { gone: [picked.body], made: [] };
  }

  const replying = { ...picked, said: picked.body, where } as const;

  if (kind === "setAside") {
    void written.change(...replySetAside(replies, replying, text));
  } else {
    shownBy(written, replying).onSave(text);
  }

  return { gone: [picked.body], made: [text] };
}
