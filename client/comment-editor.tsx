import type { PluginTheme } from "@getpaseo/plugin";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useContext, useId, useLayoutEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { TextInput as NativeTextInput } from "react-native";

import { bodyOf } from "../shared/review";
import { Description } from "./announcements";
import { AnnouncerContext } from "./announcer";
import { useCaretAtEnd } from "./caret";
import { useCommentStyles } from "./comment-styles";
import { editorKeyUp } from "./comments";
import type { CommentTarget } from "./comments";
import { draftSaid, losesWords, resolvesOnce, savedBy } from "./drafts";
import type { DraftBox, DraftSaid, SavesOtherwise } from "./drafts";
import { KeyboardFocusContext } from "./focus";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useKeyUp, useKeys } from "./keyboard";
import { chordOf, chordText } from "./keymap";
import { RangeLabel } from "./pending-card";
import { commentDescribed } from "./pending-said";
import { PlaceNotesContext } from "./place-notes";
import { PullReadContext } from "./pull-context";
import type { Review } from "./review-context";
import { commentSaid, goesSaid, savedSaid } from "./review-text";
import type { EditorSaid } from "./review-text";
import { shortcutText } from "./shortcuts";
import { TextButton } from "./text-button";
import { ignoreTypedOn } from "./typed-keys";
import { nothingFocused, onMac } from "./web";

export interface CommentEditorProps {
  // What's written of it, and what keeps, saves and leaves it.
  review: Pick<Review, keyof DraftBox | "onSave">;
  // The lines the comment written is on now, where it's written: a reply has its thread's.
  target?: CommentTarget;
  // What's said of the box after what it's called, of one without lines of its own.
  described?: string | undefined;
  // That those lines have changed since it was started, or made, where they have.
  changed?: ReactNode;
  // What it said as it was kept, of one that's edited rather than new.
  kept?: string | undefined;
  // What it's called, and its buttons, of what isn't a comment.
  said?: EditorSaid;
  // How else a reply can be saved.
  otherwise?: SavesOtherwise | undefined;
  // Moves focus on from it, before it's saved or left, as it's gone then.
  onLeave: () => void;
  inputRef?: RefObject<NativeTextInput | null>;
  theme: PluginTheme;
}

// Has the box take focus as it's started, and whenever focus moves to what's being written, and as
// it shows where another was that had focus, as its line moves to another diff, but not as it comes
// back while focus is elsewhere. Gives what's to have the box, as given, or else its own.
function useDraftInput(
  given: RefObject<NativeTextInput | null> | undefined,
): RefObject<NativeTextInput | null> {
  const own = useRef<NativeTextInput>(null);
  const input = given ?? own;
  const focus = useContext(KeyboardFocusContext);

  useLayoutEffect(() => {
    function toInput(): void {
      input.current?.focus();
    }

    const remove = focus.addComment("draft", { focus: toInput });

    if (nothingFocused()) {
      toInput();
    }

    return remove;
  }, [focus, input]);

  return input;
}

interface SaveButtonsProps extends Pick<DraftSaid, "saves" | "otherwise"> {
  // What the first is called, and does.
  name: string;
  plainly: SavesOtherwise["save"];
  disabled: boolean;
  onSave: (save: SavesOtherwise["save"]) => void;
  theme: PluginTheme;
}

// What saves what's written, and what saves a reply otherwise, where there's another way.
function SaveButtons({
  saves,
  otherwise,
  name,
  plainly,
  disabled,
  onSave,
  theme,
}: SaveButtonsProps): ReactElement {
  return (
    <>
      {otherwise === undefined ? null : (
        <TextButton
          label={otherwise.does}
          accessibilityLabel={otherwise.does}
          look="plain"
          disabled={disabled}
          onPress={() => {
            onSave(otherwise.save);
          }}
          shortcut={shortcutText(chordOf("reply", otherwise.command, onMac()), onMac())}
          theme={theme}
        />
      )}
      <TextButton
        label={saves}
        accessibilityLabel={name}
        look="primary"
        disabled={disabled}
        onPress={() => {
          onSave(plainly);
        }}
        shortcut={chordText({ key: "Enter" }, onMac())}
        theme={theme}
      />
    </>
  );
}

interface GoesToProps {
  said: EditorSaid;
  theme: PluginTheme;
}

// Where what's written goes, beside what saves it, which stays where it is: what there is to say of where
// the comment does on the pull request, if anything, and else what's said of any.
function GoesTo({ said, theme }: GoesToProps): ReactElement {
  const styles = useCommentStyles(theme);
  const { written } = useContext(PlaceNotesContext);
  const { read } = useContext(PullReadContext);

  return (
    <Text selectable={false} numberOfLines={1} style={styles.goes}>
      {goesSaid(said, written, read)}
    </Text>
  );
}

// What the box says, as it's given, or else as a comment's.
function useSaid(given: EditorSaid | undefined): EditorSaid {
  const pull = useContext(PullReadContext);

  return given ?? commentSaid(pull);
}

// Where a comment, or a reply, is written, with focus once it's started: its button, or Enter, as
// in Paseo's message box, saves it, unless it's only whitespace, as another of a reply's, or its key,
// does otherwise, so that it resolves its thread too, or doesn't any more, and Cancel, or Escape, as in
// Paseo's own diff, leaves it, once it's asked whether to discard what's written, where that would
// be lost, which writing more takes back. It starts with what's written of the comment, which is
// what the comment edited says, or nothing for a new one, until something else is written.
export function CommentEditor({
  review,
  target,
  described,
  changed,
  kept,
  said: given,
  otherwise: another,
  onLeave,
  inputRef,
  theme,
}: CommentEditorProps): ReactElement {
  const styles = useCommentStyles(theme);
  const input = useDraftInput(inputRef);
  const said = useSaid(given);
  const [text, setText] = useState(review.written);
  const [focused, setFocused] = useState(false);
  const { asks } = review;
  const id = useId();
  const on = useId();
  const { say } = useContext(AnnouncerContext);
  const saveable = bodyOf(text) !== undefined;
  const draft = { kept, text };
  const { saves, otherwise, leaves } = draftSaid(said, draft, asks, another);

  useCaretAtEnd(id);

  function save(as: SavesOtherwise["save"]): void {
    onLeave();
    as(text);
    say(savedSaid(said, resolvesOnce(as, otherwise)));
  }

  // Leaves it, once it's asked whether to discard what's written, where that would be lost.
  function cancel(): void {
    if (asks || !losesWords(draft)) {
      onLeave();
    }

    review.onCancel();
  }

  useKeys(id, (event) => {
    const pressed = savedBy(event, onMac(), { plainly: review.onSave, otherwise, saveable });

    if (pressed === undefined) {
      return false;
    }

    if (pressed.save !== undefined) {
      save(pressed.save);
      ignoreTypedOn(event.timeStamp);
    }

    return true;
  });

  // Kept from the review the comment may be edited in, which closes once Escape is released.
  useKeyUp(id, (event) => {
    if (editorKeyUp(event) === "cancel") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  });

  return (
    <View nativeID={id} style={[styles.box, focused && styles.focused]}>
      <Hinted focused={focused} hints={() => hintsIn.editor(saves, asks, onMac(), otherwise)} />
      <Description id={on}>
        {target === undefined ? described : commentDescribed(target)}
      </Description>
      <RangeLabel target={target} theme={theme} />
      {changed}
      <TextInput
        ref={input}
        accessibilityLabel={said.label}
        aria-describedby={on}
        placeholder={said.placeholder}
        placeholderTextColor={theme.colors.foregroundMuted}
        multiline
        value={text}
        onChangeText={(written) => {
          setText(written);
          review.onWrite(written);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        style={styles.input}
      />
      <View style={styles.buttons}>
        <GoesTo said={said} theme={theme} />
        <TextButton
          label={leaves.label}
          accessibilityLabel={leaves.name}
          onPress={cancel}
          look={leaves.look}
          confirms={losesWords(draft)}
          disabled={false}
          theme={theme}
        />
        <SaveButtons
          saves={saves}
          otherwise={otherwise}
          name={said.save}
          plainly={review.onSave}
          disabled={!saveable}
          onSave={save}
          theme={theme}
        />
      </View>
    </View>
  );
}
