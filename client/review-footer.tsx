import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useContext, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { unsendableSaid } from "./agent-items";
import { AgentMenu } from "./agent-menu";
import { useBarFocus } from "./bar-focus";
import type { Destinations } from "./destinations";
import type { Sending } from "./feedback-sending";
import { FontSizesContext } from "./fonts";
import { Hinted } from "./key-strip";
import type { ListFocus } from "./list-focus";
import type { PostQuestion } from "./post-question";
import { confirmLabel } from "./posting-said";
import { hintsInReview } from "./review-hints";
import { TextButton } from "./text-button";
import { onMac, useLatest } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        footer: {
          gap: 6,
          padding: 8,
          paddingLeft: 12,
          borderTopWidth: 1,
          borderColor: theme.colors.border,
        },
        buttons: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 6,
        },
        spacer: { flex: 1 },
        asking: { gap: 8 },
        // Focus stays on it only until it can be answered.
        question: { gap: 2, outlineWidth: 0 },
        note: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        said: { fontSize: fonts.text, fontWeight: "600", color: theme.colors.foreground },
        warning: { fontSize: fonts.small, color: theme.colors.foreground },
      }),
    [theme, fonts],
  );
}

interface QuestionProps {
  question: PostQuestion;
  // Whether it has shown for long enough to be read, before which nothing answers it.
  isReadable: boolean;
  // Whether it takes focus, as where the pointer pressed the button whose place it takes.
  takesFocus: boolean;
  onAnswer: () => void;
  onCancel: () => void;
  focus: ListFocus;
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
// Focus in it goes back to the button that asks as it goes.
function Question({
  question,
  isReadable,
  takesFocus,
  onAnswer,
  onCancel,
  focus,
  theme,
}: QuestionProps): ReactElement {
  const styles = useStyles(theme);
  const id = useId();
  const { focused, handlers } = useBarFocus(id);
  const said = useRef<View>(null);
  const confirm = useRef<View>(null);
  const label = confirmLabel(question.verdict);
  const latest = useLatest(focused);

  useFocusOnce(said, takesFocus);
  useFocusOnce(confirm, takesFocus && isReadable);

  useLayoutEffect(
    () => () => {
      if (latest.current) {
        focus.backTo("post");
      }
    },
    [latest, focus],
  );

  return (
    <View nativeID={id} style={styles.asking} {...handlers}>
      <Hinted focused={focused} hints={() => hintsInReview.postQuestion(label, onMac())} />
      <View ref={said} role="alert" tabIndex={-1} style={styles.question}>
        <Text style={styles.said}>{question.said}</Text>
        {question.warnings.map((warning) => (
          <Text key={warning} style={styles.warning}>
            {warning}
          </Text>
        ))}
      </View>
      <View style={styles.buttons}>
        <TextButton
          label="Cancel"
          accessibilityLabel="Cancel posting"
          look="plain"
          disabled={false}
          onPress={onCancel}
          theme={theme}
        />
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
  );
}

interface AgentButtonProps {
  sent: Sending;
  // What's said in the menu of what the agent gets, and doesn't.
  notes: readonly string[];
  look: "primary" | "plain";
  theme: PluginTheme;
}

// Asks which agent to send the review to, or whether to start a new one, from a menu of them.
function AgentButton({ sent, notes, look, theme }: AgentButtonProps): ReactElement {
  const { choice, button, onChoose, onSend } = sent;

  return (
    <>
      <TextButton
        buttonRef={button}
        label={"Send to agent\u2026"}
        accessibilityLabel={"Send to agent\u2026"}
        look={look}
        disabled={choice.unsendable}
        onPress={onChoose}
        theme={theme}
      />
      <AgentMenu
        shown={choice.shown}
        notes={notes}
        onChoose={onSend}
        onClose={choice.close}
        theme={theme}
      />
    </>
  );
}

interface PostButtonProps {
  label: string;
  look: "primary" | "plain";
  disabled: boolean;
  onPress: () => void;
  focus: ListFocus;
  theme: PluginTheme;
}

// Asks to post the review.
function PostButton({ label, focus, ...props }: PostButtonProps): ReactElement {
  const button = useRef<View>(null);

  useLayoutEffect(
    () =>
      focus.add("post", {
        focus: () => {
          button.current?.focus();
        },
      }),
    [focus],
  );

  return <TextButton buttonRef={button} label={label} accessibilityLabel={label} {...props} />;
}

interface FooterNoteProps {
  // What there is to say, of which it says the first.
  notes: readonly (string | undefined)[];
  theme: PluginTheme;
}

function FooterNote({ notes, theme }: FooterNoteProps): ReactElement | null {
  const styles = useStyles(theme);
  const note = notes.find((each) => each !== undefined);

  return note === undefined ? null : (
    <Text role="status" style={styles.note}>
      {note}
    </Text>
  );
}

interface ReviewFooterProps extends Destinations {
  // What there is on the left.
  children: ReactNode;
  sent: Sending;
  notes: AgentButtonProps["notes"];
  hasComments: boolean;
  needs: string | undefined;
  post: Pick<PostButtonProps, "label" | "disabled" | "onPress">;
  // What's asked before it's posted, while it is.
  question: Pick<QuestionProps, "isReadable" | "takesFocus" | "onAnswer" | "onCancel"> & {
    asked: PostQuestion | undefined;
  };
  // Whether what it's to ask is still being found out.
  isFinding: boolean;
  focus: ListFocus;
  theme: PluginTheme;
}

// Where the review can go, what it does first last, and what it needs for that, or why it can't go to an
// agent, or while it's to be posted, the question asked first.
export function ReviewFooter({
  primary,
  secondary,
  children,
  sent,
  notes,
  hasComments,
  needs,
  post,
  question: { asked, ...question },
  isFinding,
  focus,
  theme,
}: ReviewFooterProps): ReactElement {
  const styles = useStyles(theme);

  if (asked !== undefined) {
    return (
      <View style={styles.footer}>
        <Question question={asked} {...question} focus={focus} theme={theme} />
      </View>
    );
  }

  function buttonOf(
    destination: Destinations["primary"],
    look: "primary" | "plain",
  ): ReactElement | null {
    if (destination === undefined) {
      return null;
    }

    return destination === "agent" ? (
      <AgentButton key="agent" sent={sent} notes={notes} look={look} theme={theme} />
    ) : (
      <PostButton key="post" {...post} look={look} focus={focus} theme={theme} />
    );
  }

  return (
    <View style={styles.footer}>
      <FooterNote
        notes={[
          isFinding ? "Finding where your comments go\u2026" : undefined,
          needs,
          unsendableSaid(sent.choice.agents, hasComments),
        ]}
        theme={theme}
      />
      <View style={styles.buttons}>
        {children}
        <View style={styles.spacer} />
        {buttonOf(secondary, "plain")}
        {buttonOf(primary, "primary")}
      </View>
    </View>
  );
}
