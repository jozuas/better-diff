import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useLayoutEffect, useRef } from "react";
import { View } from "react-native";

import type { Reply } from "../shared/replies";
import { isUnfinished } from "../shared/unfinished";
import { ownFocus } from "./bar-focus";
import { CommentEditor } from "./comment-editor";
import type { DraftInput } from "./comment-editor";
import { useCommentStyles } from "./comment-styles";
import type { CommentKey } from "./focus-into";
import { useCommands } from "./keyboard";
import { replyDescribed } from "./pending-said";
import { PullThreadsContext } from "./pull-context";
import { replyKey, writtenThere } from "./replying";
import type { Replies, Replying } from "./replying";
import { editorSaid } from "./review-text";

// What moves focus among what shows where a thread does, its replies among it.
interface ReplyFocus {
  add: (reply: CommentKey, item: { focus: () => void }) => () => void;
  // Moves focus to the reply once it shows again, as once an edit of it ends.
  backTo: (reply: CommentKey) => void;
}

interface EditorProps {
  replies: Replies;
  focus: ReplyFocus;
  theme: PluginTheme;
}

interface EditedReplyProps extends EditorProps {
  reply: Reply;
  replying: Replying;
}

// Where the reply is edited, in its place, which keys that move focus to it move focus
// into. Focus goes back to the reply once it's saved or left.
export function EditedReply({
  reply,
  replying,
  replies,
  focus,
  theme,
}: EditedReplyProps): ReactElement {
  const key = replyKey(reply.id);
  const input = useRef<DraftInput>(null);
  const threads = useContext(PullThreadsContext);

  useLayoutEffect(
    () =>
      focus.add(key, {
        focus: () => {
          input.current?.focus();
        },
      }),
    [focus, key],
  );

  return (
    <CommentEditor
      review={replies}
      kept={replying.said}
      isUnfinished={isUnfinished(reply)}
      said={editorSaid.reply}
      described={replyDescribed(threads, replying.thread)}
      otherwise={replies.otherwise}
      onLeave={() => {
        focus.backTo(key);
      }}
      inputRef={input}
      theme={theme}
    />
  );
}

interface NewReplyProps extends Pick<EditorProps, "replies" | "theme"> {
  replying: Replying | undefined;
  onThread: () => void;
}

// Where a new reply is written, while one is. Focus goes back to the thread once it's saved or left.
function NewReply({ replying, replies, onThread, theme }: NewReplyProps): ReactElement | null {
  const threads = useContext(PullThreadsContext);

  return replying === undefined || replying.id !== undefined ? null : (
    <CommentEditor
      review={replies}
      said={editorSaid.reply}
      described={replyDescribed(threads, replying.thread)}
      otherwise={replies.otherwise}
      onLeave={onThread}
      theme={theme}
    />
  );
}

// The place whose keys a thread's are, by where it shows.
const places = { line: "thread", list: "threadItem" } as const;

interface OwnKeysProps {
  where: keyof typeof places;
  children: ReactNode;
  theme: PluginTheme;
}

// Has what's pending in a thread have keys and focus of its own: the thread hears none of its own keys
// from it, but Enter, which presses its buttons.
function OwnKeys({ where, children, theme }: OwnKeysProps): ReactElement {
  const styles = useCommentStyles(theme);
  const id = useId();

  useCommands(id, places[where], (command) => command !== "reply");

  return (
    <View
      nativeID={id}
      dataSet={ownFocus}
      style={styles.replies}
      onFocus={(event) => {
        event.stopPropagation();
      }}
    >
      {children}
    </View>
  );
}

interface PendingRepliesProps extends EditorProps {
  // The thread's, by its ID, and where it shows.
  thread: string;
  where: keyof typeof places;
  // Moves focus to the thread.
  onThread: () => void;
  // What shows one that isn't being edited.
  children: (reply: Reply) => ReactElement;
}

// The replies pending to the thread, in the order they were made, with the one being edited there in
// its place, and after them a new one being written there.
export function PendingReplies({
  thread,
  where,
  replies,
  onThread,
  children,
  ...editor
}: PendingRepliesProps): ReactElement | null {
  const replying = writtenThere(replies.replying, thread, where);
  const pending = replies.to(thread);

  return pending.length === 0 && replying === undefined ? null : (
    <OwnKeys where={where} theme={editor.theme}>
      {pending.map((reply) =>
        replying?.id === reply.id ? (
          <EditedReply
            key={reply.id}
            reply={reply}
            replying={replying}
            replies={replies}
            {...editor}
          />
        ) : (
          children(reply)
        ),
      )}
      <NewReply replying={replying} replies={replies} onThread={onThread} theme={editor.theme} />
    </OwnKeys>
  );
}
