import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useLayoutEffect, useRef } from "react";
import { View } from "react-native";

import type { IconFace, ItemFace } from "./actions";
import { Description } from "./announcements";
import { useBarFocus } from "./bar-focus";
import { DeleteButton } from "./delete-button";
import type { CommentKey } from "./focus-into";
import { useMovesOnItself } from "./focus-return";
import { InReviewContext } from "./hint-store";
import { IconButton } from "./icon-button";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import { chordOf } from "./keymap";
import { afterDeleted, itemCommand } from "./list-focus";
import type { ItemKeys, ListFocus, MessageKey } from "./list-focus";
import { useListedStyles } from "./listed-styles";
import { deleteButton } from "./questions";
import type { Questions } from "./questions";
import { SendButton } from "./send-button";
import { nameTip, shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { onMac, useInsetFocusRing } from "./web";

interface ItemButtonProps {
  face: ItemFace;
  // How its key is written, if it has one.
  shortcut?: string | undefined;
  onPress: () => void;
  theme: PluginTheme;
}

// One of the buttons but the one that deletes it: an icon, whose name shows with its key once the pointer
// rests on it, or what it does in words.
function ItemButton({ face, shortcut, onPress, theme }: ItemButtonProps): ReactElement {
  const styles = useListedStyles(theme);

  if (face.icon === undefined) {
    return (
      <View style={styles.button}>
        <TextButton
          label={face.does}
          accessibilityLabel={face.label}
          onPress={onPress}
          look="bare"
          disabled={false}
          shortcut={shortcut}
          theme={theme}
        />
      </View>
    );
  }

  return (
    <IconButton
      label={face.label}
      icon={face.icon}
      shortcut={nameTip(face.does, shortcut)}
      onPress={onPress}
      theme={theme}
    />
  );
}

export interface ListedPendingProps extends Pick<
  ItemKeys,
  "order" | "onShow" | "onSend" | "onDiscard"
> {
  place: CommentKey | MessageKey;
  // Whether it's by a thread's row in the sidebar, or in the review.
  where: "list" | "review";
  label: string;
  // What's said of it after what it's called.
  described: string | undefined;
  // Its first button, which edits it, or, where it's only to be read, copies it, one more where it has one,
  // and the one that deletes it, after the one that sends it to an agent, by itself, where that does.
  first: ItemFace;
  second?: (ItemFace & { onPress: () => void }) | undefined;
  face: IconFace;
  focus: ListFocus;
  questions: Questions;
  // Does what the first says, with its key or its button.
  onFirst: () => void;
  onDelete: () => void;
  // Moves focus on from it as it goes, where that isn't to what takes its place.
  onGone?: (() => void) | undefined;
  // What it says, and where it is.
  children: ReactNode;
  theme: PluginTheme;
}

// What's not yet sent as it's listed, a comment in the review, or a reply under its thread's row, with
// buttons that edit it, there in the list, and delete it once confirmed. With focus on it, keys do as they do, show it in its diff,
// discard the review, and move focus to what's listed after it and before it, and as they delete it,
// on to what takes its place, or where it has it go.
export function ListedPending({
  place,
  where,
  label,
  described,
  first,
  second,
  face,
  order,
  focus,
  questions,
  onShow,
  onFirst,
  onSend,
  onDelete,
  onDiscard,
  onGone,
  children,
  theme,
}: ListedPendingProps): ReactElement {
  const styles = useListedStyles(theme);
  const id = useId();
  const description = useId();
  const element = useRef<View>(null);
  const { focused, handlers } = useBarFocus(id);
  const review = useContext(InReviewContext);
  const button = deleteButton(where, place);

  function moveOn(): void {
    if (onGone === undefined) {
      focus.to(afterDeleted(order, place));
    } else {
      onGone();
    }
  }

  useLayoutEffect(
    () =>
      focus.add(place, {
        focus: () => {
          element.current?.focus();
        },
      }),
    [focus, place],
  );

  useInsetFocusRing(id);
  useMovesOnItself(id, moveOn);
  useCommands(id, "reviewItem", (command, own) =>
    itemCommand(command, own, {
      place,
      order,
      focus,
      onShow,
      onEdit: onFirst,
      onSend,
      onDelete: () => {
        questions.ask(button, () => {
          moveOn();
          onDelete();
        });
      },
      onDiscard,
    }),
  );

  return (
    <View
      ref={element}
      nativeID={id}
      tabIndex={where === "review" ? 0 : -1}
      role="group"
      accessibilityLabel={label}
      aria-describedby={description}
      style={styles.row}
      {...handlers}
    >
      <Hinted
        focused={focused}
        hints={() =>
          hintsIn.reviewItem(
            {
              does: first.does,
              button,
              shows: onShow !== undefined,
              sends: onSend !== undefined,
              review: where === "review" ? review : undefined,
            },
            onMac(),
          )
        }
      />
      <Description id={description}>{described}</Description>
      {children}
      <ItemButton
        face={first}
        shortcut={shortcutText(chordOf("reviewItem", "edit", onMac()), onMac())}
        onPress={onFirst}
        theme={theme}
      />
      {second === undefined ? null : (
        <ItemButton face={second} onPress={second.onPress} theme={theme} />
      )}
      <SendButton place="reviewItem" onSend={onSend} theme={theme} />
      <DeleteButton
        button={button}
        face={face}
        shortcut={nameTip(
          "Delete",
          shortcutText(chordOf("reviewItem", "delete", onMac()), onMac()),
        )}
        onDelete={onDelete}
        questions={questions}
        theme={theme}
      />
    </View>
  );
}
