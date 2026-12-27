import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode, RefObject } from "react";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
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
import type { LinesOn } from "./marked-lines";
import type { PointerHandlers } from "./pointed";
import { threadKey } from "./pull-threads";
import { ShowBoxContext } from "./show-box";
import { ThreadFocusContext } from "./thread-focus";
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
  // The lines it's on, where they're several, to mark.
  on?: LinesOn | undefined;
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

// Marks the lines, while it's rendered.
function Marked({ marked, lines: { anchor, head, side } }: LinesOn): null {
  useEffect(() => marked.mark({ anchor, head, side }), [marked, anchor, head, side]);

  return null;
}

interface Standing {
  stands: boolean;
  pointer: Pick<PointerHandlers, "onPointerEnter" | "onPointerLeave">;
}

// Whether focus or the pointer is on a box, and what the box hears the pointer with.
function useStanding(focused: boolean): Standing {
  const [hovered, setHovered] = useState(false);

  return {
    stands: hovered || focused,
    pointer: {
      onPointerEnter: () => {
        setHovered(true);
      },
      onPointerLeave: () => {
        setHovered(false);
      },
    },
  };
}

interface MarkingProps {
  on: LinesOn | undefined;
  shown: CommentKey;
  // Whether focus or the pointer is on what's shown.
  stands: boolean;
}

// Marks the lines of what's shown while it has focus or the pointer, or its thread has focus in the
// sidebar.
function Marking({ on, shown, stands }: MarkingProps): ReactElement | null {
  const { subscribe, state } = useContext(ThreadFocusContext);

  const marks = useSyncExternalStore(subscribe, () => {
    const id = state();

    return stands || (id !== undefined && threadKey({ id }) === shown);
  });

  return on !== undefined && marks ? <Marked {...on} /> : null;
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
  on,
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
  const { stands, pointer } = useStanding(focused);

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
      {...pointer}
    >
      <Marking on={on} shown={shown} stands={stands} />
      <Hinted focused={focused} hints={hints} />
      {children}
    </View>
  );
}
