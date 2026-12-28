import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { unsendableSaid } from "./agent-items";
import { AgentMenu } from "./agent-menu";
import type { Destinations } from "./destinations";
import type { Sending } from "./feedback-sending";
import { isOnDisabled } from "./focus-return";
import { FontSizesContext } from "./fonts";
import { useCommands } from "./keyboard";
import { chordOf } from "./keymap";
import type { CommandIn } from "./keymap";
import { moveIn } from "./list-focus";
import type { ListFocus, ListPlace } from "./list-focus";
import { PostAsked } from "./post-asked";
import type { PostAskedProps } from "./post-asked";
import type { PostQuestion } from "./post-question";
import { sendLabel } from "./review-submits";
import { shortcutText } from "./shortcuts";
import { TabStop } from "./tab-stop";
import { focusLastStop } from "./tab-stops";
import { TextButton } from "./text-button";
import { onMac } from "./web";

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
        note: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
      }),
    [theme, fonts],
  );
}

// How the button of one of the review's destinations looks, and how its key is written.
interface Which {
  look: "primary" | "plain";
  shortcut: string | undefined;
}

const looks: Record<CommandIn<"review">, Which["look"]> = {
  submit: "primary",
  submitOther: "plain",
};

interface AgentButtonProps extends Which {
  sent: Sending;
  // What's said in the menu of what the agent gets, and doesn't.
  notes: readonly string[];
  onText: () => void;
  focus: ListFocus;
  theme: PluginTheme;
}

// Asks which agent to send the review to, or whether to start a new one, from a menu of them. As that
// closes by itself, focus goes to the message, as the button it's from can't have it then.
function AgentButton({
  sent,
  notes,
  onText,
  focus,
  theme,
  ...which
}: AgentButtonProps): ReactElement {
  const { choice, button, onChoose, onSend } = sent;
  const { isTaken, close } = choice;

  useEffect(() => {
    if (isTaken) {
      close();
      focus.to("message");
    }
  }, [isTaken, close, focus]);

  return (
    <>
      <TabStop does={sendLabel} among="footer">
        <TextButton
          buttonRef={button}
          label={sendLabel}
          accessibilityLabel={sendLabel}
          disabled={choice.unsendable}
          onPress={onChoose}
          theme={theme}
          {...which}
        />
      </TabStop>
      <AgentMenu
        shown={choice.shown}
        notes={notes}
        onChoose={onSend}
        onText={onText}
        onClose={choice.close}
        theme={theme}
      />
    </>
  );
}

interface PostButtonProps extends Which {
  label: string;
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

  return (
    <TabStop does={label} among="footer">
      <TextButton buttonRef={button} label={label} accessibilityLabel={label} {...props} />
    </TabStop>
  );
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
  // Hears text started with a key in the menu of agents.
  onText: () => void;
  post: Pick<PostButtonProps, "label" | "disabled" | "onPress">;
  // What's asked before it's posted, while it is.
  question: Omit<PostAskedProps, "question" | "theme"> & { asked: PostQuestion | undefined };
  // Whether what it's to ask is still being found out.
  isFinding: boolean;
  // The places in the review after its message, in their order, of which this is one, while it has anything
  // to press, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  theme: PluginTheme;
}

// Has keys move focus to the last of the buttons in the review's footer, with the id, that can be pressed,
// and back from any of them to what's over it.
function useFooterKeys(id: string, order: readonly ListPlace[], focus: ListFocus): void {
  useLayoutEffect(
    () =>
      focus.add("footer", {
        focus: () => {
          focusLastStop(id);
        },
      }),
    [focus, id],
  );
  useCommands(id, "footer", () => {
    moveIn({ place: "footer", order, focus }, -1);

    return true;
  });
}

// Has focus move to the message once the button it's on, in the footer with the id, can't be pressed any
// more, and so can't have it.
function useLeavesDisabled(id: string, focus: ListFocus): void {
  useLayoutEffect(() => {
    if (isOnDisabled(id)) {
      focus.to("message");
    }
  });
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
  onText,
  post,
  question: { asked, ...question },
  isFinding,
  order,
  focus,
  theme,
}: ReviewFooterProps): ReactElement {
  const styles = useStyles(theme);
  const id = useId();

  useFooterKeys(id, order, focus);
  useLeavesDisabled(id, focus);

  if (asked !== undefined) {
    return (
      <View nativeID={id} style={styles.footer}>
        <PostAsked question={asked} {...question} theme={theme} />
      </View>
    );
  }

  function buttonOf(
    destination: Destinations["primary"],
    command: CommandIn<"review">,
  ): ReactElement | null {
    if (destination === undefined) {
      return null;
    }

    const which: Which = {
      look: looks[command],
      shortcut: shortcutText(chordOf("review", command, onMac()), onMac()),
    };

    return destination === "agent" ? (
      <AgentButton
        key="agent"
        sent={sent}
        notes={notes}
        onText={onText}
        focus={focus}
        theme={theme}
        {...which}
      />
    ) : (
      <PostButton key="post" {...post} focus={focus} theme={theme} {...which} />
    );
  }

  return (
    <View nativeID={id} style={styles.footer}>
      <FooterNote
        notes={[
          isFinding ? "Checking the pull request\u2026" : undefined,
          needs,
          unsendableSaid(sent.choice.agents, hasComments),
        ]}
        theme={theme}
      />
      <View style={styles.buttons}>
        {children}
        <View style={styles.spacer} />
        {buttonOf(secondary, "submitOther")}
        {buttonOf(primary, "submit")}
      </View>
    </View>
  );
}
