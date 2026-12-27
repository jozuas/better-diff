import type { PluginTheme } from "@getpaseo/plugin";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { TextInput as NativeTextInput } from "react-native";

import type { Addressee, ReviewChange } from "../shared/review";
import type { MessageText } from "./addressee-said";
import { Asked } from "./announcements";
import { caretIn, putCaret, useCaretAtEnd, useCaretKept } from "./caret";
import { isComposing } from "./comments";
import { KeyboardFocusContext } from "./focus";
import { FontSizesContext } from "./fonts";
import { caretAtEnd, caretAtStart, handled, heard } from "./key-events";
import type { Hint } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands, useKeys } from "./keyboard";
import { chordOf } from "./keymap";
import type { CommandIn } from "./keymap";
import { LeftBehindContext, TypingToContext } from "./left-behind";
import type { ListFocus } from "./list-focus";
import { messageCommand } from "./review-commands";
import { discardSaid } from "./review-text";
import type { PendingContents } from "./review-text";
import { shortcutText } from "./shortcuts";
import { TabStop } from "./tab-stop";
import { TextButton } from "./text-button";
import { onMac } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        to: {
          marginTop: 8,
          marginHorizontal: 12,
          marginBottom: 4,
          fontSize: fonts.small,
          color: theme.colors.foregroundMuted,
        },
        message: {
          marginHorizontal: 12,
          marginBottom: 4,
          padding: 8,
          borderWidth: 1,
          borderRadius: 6,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
        },
        // The box, rather than the input in it, shows it has focus.
        focused: { borderColor: theme.colors.accent },
        input: {
          minHeight: Math.round(2.5 * fonts.text),
          padding: 0,
          fontSize: fonts.text,
          color: theme.colors.foreground,
          outlineWidth: 0,
        },
      }),
    [theme, fonts],
  );
}

interface AddresseeProps {
  // Whom the message is for, or would be, started now, once that's known.
  messageTo: Addressee | undefined;
  // Has the review have the message set aside for the branch's pull request again.
  onTakeBack: (change: ReviewChange) => void;
}

// What hears whom what's typed is for, or nobody once it isn't typed on, so that it stays for them while it
// is, though the branch comes to have another pull request meanwhile. As the review opens, or its message is
// for another, the one set aside for the branch's pull request, if one is, is its own again.
function useTypingTo({ messageTo, onTakeBack }: AddresseeProps): (to?: Addressee) => void {
  const { takesBack } = useContext(LeftBehindContext);
  const typingTo = useContext(TypingToContext);
  const was = useRef<Addressee>(undefined);

  useLayoutEffect(
    () => () => {
      typingTo();
    },
    [typingTo],
  );
  useLayoutEffect(() => {
    const isAnother = was.current !== messageTo;

    was.current = messageTo;

    if (isAnother && takesBack !== undefined) {
      onTakeBack(takesBack);
    }
  }, [messageTo, takesBack, onTakeBack]);

  return typingTo;
}

interface MessageBoxProps extends MessageText, AddresseeProps {
  message: string;
  onMessage: (text: string) => void;
  // Presses the review's first button, or its second, or answers what it asks.
  onSubmit: (command: CommandIn<"review">) => void;
  // Moves focus on to what's under it.
  onList: () => void;
  // Whether anything the review says over it can be pressed, and what moves focus there.
  hasNotices: boolean;
  onNotices: () => void;
  // How many times text was started with a key elsewhere in the review.
  started: number;
  focus: Pick<ListFocus, "add">;
  hints: () => Hint[];
  theme: PluginTheme;
}

// The review's message: what an agent's asked with it, which Paseo's own diff asks where it's left
// empty, or the text it has on the pull request it's posted to, with focus, and the caret at its end,
// once the review opens, unless it opens for what's being written in it. Enter presses the review's
// first button, as Paseo's message box sends a message, and leaves focus here, as the keys that press
// them from anywhere in it do, and ↓ with the caret at its end moves focus on under it, and ↑ at its start
// to what's said over it. Text started with a key elsewhere in the review goes on at its end.
export function MessageBox({
  message,
  messageTo,
  onTakeBack,
  to,
  label,
  hint,
  onMessage,
  onSubmit,
  onList,
  hasNotices,
  onNotices,
  started,
  focus,
  hints,
  theme,
}: MessageBoxProps): ReactElement {
  const styles = useStyles(theme);
  const { isAwaited } = useContext(KeyboardFocusContext);
  const id = useId();
  const input = useRef<NativeTextInput>(null);
  const [focused, setFocused] = useState(false);
  const typingTo = useTypingTo({ messageTo, onTakeBack });

  // One written for a pull request that the branch doesn't have any more isn't what's submitted.
  function submit(command: CommandIn<"review">): void {
    typingTo();
    onSubmit(command);
  }

  const { onTyped, onCaret } = useCaretKept(id, message);

  useCaretAtEnd(id);

  // Once what was asked is gone, as focus goes back to where it was then.
  useEffect(() => {
    if (started > 0) {
      input.current?.focus();
      putCaret(id);
    }
  }, [started, id]);

  useLayoutEffect(
    () =>
      focus.add("message", {
        focus: () => {
          input.current?.focus();
        },
      }),
    [focus],
  );

  useKeys(
    id,
    (event) =>
      !isComposing(event) &&
      handled(heard("message", event, onMac()), (command) =>
        messageCommand(command, {
          isAtEnd: caretAtEnd(event.target),
          isUnderNotices: hasNotices && caretAtStart(event.target),
          onSubmit: () => {
            submit("submit");
          },
          onList,
          onNotices,
        }),
      ),
  );
  useCommands(id, "review", (command) => {
    submit(command);

    return true;
  });

  return (
    <>
      <Text style={styles.to}>{to}</Text>
      <View nativeID={id} style={[styles.message, focused && styles.focused]}>
        <Hinted focused={focused} hints={hints} />
        <TextInput
          ref={input}
          accessibilityLabel={label}
          placeholder={hint}
          placeholderTextColor={theme.colors.foregroundMuted}
          multiline
          autoFocus={!isAwaited("draft")}
          value={message}
          onChangeText={(text) => {
            typingTo(messageTo);
            onTyped(text);
            onMessage(text);
          }}
          onSelectionChange={({ nativeEvent: { selection } }) => {
            onCaret(selection);
          }}
          onFocus={() => {
            setFocused(true);
            typingTo(messageTo);
          }}
          onBlur={() => {
            setFocused(false);

            // Not as the page is left with focus in it.
            if (caretIn(id) === undefined) {
              typingTo();
            }
          }}
          style={styles.input}
        />
      </View>
    </>
  );
}

interface DiscardReviewProps {
  // Whether it asks for confirmation now.
  armed: boolean;
  // What's pending, which it deletes.
  pending: PendingContents;
  // Asks for it, or once it's confirmed, discards the review.
  onDiscard: () => void;
  disabled: boolean;
  theme: PluginTheme;
}

// Discards the comments and replies pending, and the message, on a second press, as discarding changes
// does.
export function DiscardReview({
  armed,
  pending,
  onDiscard,
  disabled,
  theme,
}: DiscardReviewProps): ReactElement {
  const { label, look, does, leaves } = discardSaid(armed, pending);

  return (
    <>
      <Asked asks={armed} question={label} />
      <TabStop does={does} leaves={leaves} among="footer">
        <TextButton
          label={label}
          accessibilityLabel={label}
          look={look}
          confirms
          disabled={disabled}
          onPress={onDiscard}
          shortcut={shortcutText(chordOf("reviewItem", "discardReview", onMac()), onMac())}
          theme={theme}
        />
      </TabStop>
    </>
  );
}
