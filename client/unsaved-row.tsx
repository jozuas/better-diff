import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useLayoutEffect, useRef } from "react";
import { View } from "react-native";

import { Description } from "./announcements";
import { useBarFocus } from "./bar-focus";
import { InReviewContext } from "./hint-store";
import { Hoverable } from "./hoverable";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import { itemCommand } from "./list-focus";
import type { ItemKeys, ListFocus } from "./list-focus";
import { useListedStyles } from "./listed-styles";
import { unfinishedMark } from "./unfinished";
import { UnfinishedMark } from "./unfinished-mark";
import { onMac, useInsetFocusRing } from "./web";

// What goes on with what's being written, in its box.
export interface GoingOn {
  onGoOn: () => void;
}

interface UnsavedRowProps extends GoingOn, Pick<ItemKeys, "order" | "onDiscard"> {
  focus: ListFocus;
  // What a screen reader says of it after that it isn't finished.
  described: string | undefined;
  // Where it is, and what it says.
  children: ReactNode;
  theme: PluginTheme;
}

// What's being written, as the review lists it before what's pending, as it isn't yet: a press, or its
// keys, go on with it in its box.
export function UnsavedRow({
  onGoOn,
  order,
  onDiscard,
  focus,
  described,
  children,
  theme,
}: UnsavedRowProps): ReactElement {
  const styles = useListedStyles(theme);
  const id = useId();
  const description = useId();
  const element = useRef<View>(null);
  const { focused, handlers } = useBarFocus(id);
  const review = useContext(InReviewContext);

  useLayoutEffect(
    () =>
      focus.add("draft", {
        focus: () => {
          element.current?.focus();
        },
      }),
    [focus],
  );

  useInsetFocusRing(id);
  useCommands(id, "reviewItem", (command, own) =>
    itemCommand(command, own, {
      place: "draft",
      order,
      focus,
      onShow: onGoOn,
      onEdit: onGoOn,
      onDelete: () => {},
      onDiscard,
    }),
  );

  return (
    <View
      ref={element}
      nativeID={id}
      tabIndex={0}
      role="group"
      accessibilityLabel={unfinishedMark}
      aria-describedby={description}
      style={styles.row}
      {...handlers}
    >
      <Hinted focused={focused} hints={() => hintsIn.unsavedItem(review, onMac())} />
      <Description id={description}>{described}</Description>
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel="Go on writing"
        style={styles.link}
        onPress={onGoOn}
      >
        {({ hovered }) => (
          <View style={[styles.content, hovered && styles.hovered]}>
            {children}
            <UnfinishedMark theme={theme} />
          </View>
        )}
      </Hoverable>
    </View>
  );
}
