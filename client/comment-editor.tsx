import type { PluginTheme } from "@getpaseo/plugin";
import { TextInput } from "@getpaseo/plugin/client/ui";
import type { ReactElement, Ref } from "react";
import { useId, useState } from "react";
import { View } from "react-native";
import type { TextInput as NativeTextInput } from "react-native";

import { bodyOf } from "../shared/review";
import { useCaretAtEnd } from "./caret";
import { useCommentStyles } from "./comment-styles";
import { editorKey, editorKeyUp } from "./comments";
import type { CommentTarget } from "./comments";
import { draftSaid, losesWords } from "./drafts";
import { hintsIn } from "./key-hints";
import { Hinted } from "./key-strip";
import { useKeyUp, useKeys } from "./keyboard";
import { RangeLabel } from "./pending-card";
import type { Review } from "./review-context";
import { editorSaid } from "./review-text";
import type { EditorSaid } from "./review-text";
import { TextButton } from "./text-button";
import { ignoreTypedOn } from "./typed-keys";
import { onMac } from "./web";

export interface CommentEditorProps {
  // What's written of it, and what keeps, saves and leaves it.
  review: Pick<Review, "written" | "onWrite" | "onSave" | "onCancel">;
  // The lines the comment written is on now, where it's written: a reply has its thread's.
  target?: CommentTarget;
  // What it said as it was kept, of one that's edited rather than new.
  kept?: string | undefined;
  // What it's called, and its buttons.
  said?: EditorSaid;
  // Moves focus on from it, before it's saved or left, as it's gone then.
  onLeave: () => void;
  inputRef?: Ref<NativeTextInput> | undefined;
  theme: PluginTheme;
}

// Where a comment, or a reply, is written, with focus once it shows: its button, or Enter, as in
// Paseo's message box, saves it, unless it's only whitespace, and Cancel, or Escape, as in Paseo's
// own diff, leaves it, once it's asked whether to discard what's written, where that would be lost,
// which writing more takes back. It starts with what's written of the comment, which is what the
// comment edited says, or nothing for a new one, until something else is written.
export function CommentEditor({
  review,
  target,
  kept,
  said = editorSaid.comment,
  onLeave,
  inputRef,
  theme,
}: CommentEditorProps): ReactElement {
  const styles = useCommentStyles(theme);
  const [text, setText] = useState(review.written);
  const [focused, setFocused] = useState(false);
  const [asks, setAsks] = useState(false);
  const id = useId();
  const saveable = bodyOf(text) !== undefined;
  const draft = { kept, text };
  const { saves, leaves } = draftSaid(said, draft, asks);

  useCaretAtEnd(id);

  function save(): void {
    onLeave();
    review.onSave(text);
  }

  function leave(): void {
    onLeave();
    review.onCancel();
  }

  // Leaves it, once it's been asked whether to, where that loses what's written.
  function cancel(): void {
    if (!asks && losesWords(draft)) {
      setAsks(true);
    } else {
      leave();
    }
  }

  useKeys(id, (event) => {
    if (editorKey(event) !== "save") {
      return false;
    }

    if (saveable) {
      save();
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
      <Hinted focused={focused} hints={() => hintsIn.editor(saves, asks, onMac())} />
      <RangeLabel target={target} theme={theme} />
      <TextInput
        ref={inputRef}
        accessibilityLabel={said.label}
        placeholder={said.placeholder}
        placeholderTextColor={theme.colors.foregroundMuted}
        multiline
        autoFocus
        value={text}
        onChangeText={(changed) => {
          setText(changed);
          setAsks(false);
          review.onWrite(changed);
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
        <TextButton
          label={leaves.label}
          accessibilityLabel={leaves.name}
          onPress={cancel}
          look={leaves.look}
          confirms={losesWords(draft)}
          disabled={false}
          theme={theme}
        />
        <TextButton
          label={saves}
          accessibilityLabel={said.save}
          look="primary"
          disabled={!saveable}
          onPress={save}
          theme={theme}
        />
      </View>
    </View>
  );
}
