import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, RefObject } from "react";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useBarFocus } from "./bar-focus";
import { FontSizesContext } from "./fonts";
import { InReviewContext } from "./hint-store";
import { Hinted } from "./key-strip";
import type { PostQuestion } from "./post-question";
import { confirmLabel } from "./posting-said";
import { hintsInReview } from "./review-hints";
import { TabStopsContext } from "./tab-stops";
import { TextButton } from "./text-button";
import { onMac, useLatest } from "./web";

const cancelling = { does: "Cancel", among: "footer" } as const;

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        asking: { gap: 8 },
        // Focus stays on it only until it can be answered.
        question: { gap: 2, outlineWidth: 0 },
        said: { fontSize: fonts.text, fontWeight: "600", color: theme.colors.foreground },
        warning: { fontSize: fonts.small, color: theme.colors.foreground },
        buttons: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 6,
        },
      }),
    [theme, fonts],
  );
}

export interface PostAskedProps {
  question: PostQuestion;
  // Whether it has shown for long enough to be read, before which nothing answers it.
  isReadable: boolean;
  // Whether it takes focus, as where the pointer pressed the button whose place it takes.
  takesFocus: boolean;
  onAnswer: () => void;
  onCancel: () => void;
  // Moves focus back to where it was asked from, as it goes with focus in it.
  onBack: () => void;
  theme: PluginTheme;
}

// Moves focus to the element once it's to have it.
function useFocusOnce(element: RefObject<View | null>, has: boolean): void {
  useLayoutEffect(() => {
    if (has) {
      element.current?.focus();
    }
  }, [element, has]);
}

// What's asked before the review's posted, in place of the footer's buttons, for as long as it takes.
// Focus in it goes back to where it was asked from as it goes.
export function PostAsked({
  question,
  isReadable,
  takesFocus,
  onAnswer,
  onCancel,
  onBack,
  theme,
}: PostAskedProps): ReactElement {
  const styles = useStyles(theme);
  const id = useId();
  const { focused, handlers } = useBarFocus(id);
  const cancel = useId();
  const { focused: onCancelButton, handlers: cancelHandlers } = useBarFocus(cancel);
  const review = useContext(InReviewContext);
  const said = useRef<View>(null);
  const confirm = useRef<View>(null);
  const label = confirmLabel(question.verdict);
  const latest = useLatest({ focused, onBack });

  useFocusOnce(said, takesFocus);
  useFocusOnce(confirm, takesFocus && isReadable);

  // Once the page is changed, as nothing on it hears focus come while it is.
  useEffect(
    () => () => {
      if (latest.current.focused) {
        latest.current.onBack();
      }
    },
    [latest],
  );

  return (
    <TabStopsContext value>
      <View nativeID={id} style={styles.asking} {...handlers}>
        <Hinted
          focused={focused}
          hints={() =>
            onCancelButton
              ? hintsInReview.button(cancelling, review, onMac())
              : hintsInReview.question(label, onMac())
          }
        />
        <View ref={said} role="alert" tabIndex={-1} style={styles.question}>
          <Text style={styles.said}>{question.said}</Text>
          {question.warnings.map((warning) => (
            <Text key={warning} style={styles.warning}>
              {warning}
            </Text>
          ))}
        </View>
        <View style={styles.buttons}>
          <View nativeID={cancel} {...cancelHandlers}>
            <TextButton
              label="Cancel"
              accessibilityLabel="Cancel posting"
              look="plain"
              disabled={false}
              onPress={onCancel}
              theme={theme}
            />
          </View>
          <TextButton
            buttonRef={confirm}
            label={label}
            accessibilityLabel={label}
            look="primary"
            disabled={!isReadable}
            onPress={onAnswer}
            theme={theme}
          />
        </View>
      </View>
    </TabStopsContext>
  );
}
