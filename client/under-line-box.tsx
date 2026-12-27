import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useContext, useId, useLayoutEffect } from "react";
import { View } from "react-native";

import { useBarFocus } from "./bar-focus";
import { useCommentStyles } from "./comment-styles";
import { KeyboardFocusContext } from "./focus";
import type { CommentKey } from "./focus-into";
import { useMovesOn } from "./focus-return";
import type { Hint } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import type { CommandIn } from "./keymap";
import { visitMark } from "./marked";
import { ShowBoxContext } from "./show-box";
import type { Revealing } from "./visiting";

interface UnderLineBoxProps<In extends "comment" | "thread"> {
  // What it takes focus as, and is shown as.
  shown: CommentKey;
  label: string;
  // The ID of what else is said of it, if there's anything.
  describedBy?: string | undefined;
  // Its element.
  box: RefObject<View | null>;
  // What the view's been asked to show, if anything, and what hears that focus is on this.
  visits: { revealing: Revealing | undefined; onVisit: (key: CommentKey) => void };
  // Where its keys are, what does what one gives there, and says whether it did anything, and what
  // the strip of keys says of them.
  place: In;
  onCommand: (command: CommandIn<In>, own: boolean) => boolean;
  // Moves focus on from it, where it had it as it went, as once it's posted, unless a diff still shows
  // it, as in another place.
  onGone: () => void;
  hints: () => Hint[];
  children: ReactNode;
  theme: PluginTheme;
}

// What its box looks like, by where its keys are: a comment's, or a reply's, are pending.
const edges = { comment: "unsent", thread: "sent" } as const;

// Around a comment, a reply or a thread, under its line, which keys move focus to, and which has keys
// of its own then. What the view's been asked to show stands out, and the view scrolls to show it.
export function UnderLineBox<In extends "comment" | "thread">({
  shown,
  label,
  describedBy,
  box,
  visits: { revealing, onVisit },
  place,
  onCommand,
  onGone,
  hints,
  children,
  theme,
}: UnderLineBoxProps<In>): ReactElement {
  const styles = useCommentStyles(theme);
  const id = useId();
  const focus = useContext(KeyboardFocusContext);
  const showBox = useContext(ShowBoxContext);
  const { focused, handlers } = useBarFocus(id);
  const revealed = revealing?.key === shown;

  useLayoutEffect(
    () =>
      focus.addComment(shown, {
        focus: () => {
          box.current?.focus();
          showBox(id);
        },
        back: () => {
          box.current?.focus();
        },
      }),
    [focus, shown, box, id, showBox],
  );

  useMovesOn(id, () => {
    if (!focus.stayOnComment(shown)) {
      onGone();
    }
  });

  useLayoutEffect(() => {
    if (revealed) {
      showBox(id);
    }
  }, [revealed, id, showBox]);

  useCommands(id, place, onCommand);

  return (
    <View
      ref={box}
      nativeID={id}
      dataSet={visitMark(shown)}
      tabIndex={-1}
      role="group"
      accessibilityLabel={label}
      aria-describedby={describedBy}
      style={[styles.box, styles[edges[place]], revealed && styles.focused]}
      onFocus={() => {
        handlers.onFocus();
        onVisit(shown);
      }}
      onBlur={handlers.onBlur}
    >
      <Hinted focused={focused} hints={hints} />
      {children}
    </View>
  );
}
