import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { Announcements } from "./announcements";
import { discarded, editorKeyUp, messageTyped } from "./comments";
import type { Sending } from "./feedback-sending";
import type { CommentKey } from "./focus-into";
import { focusedElement, returnerTo } from "./focus-return";
import { InReviewContext } from "./hint-store";
import { isHeldEnter } from "./key-events";
import { useCommands, useContextMenu, useKeys, useKeyUp, useTabRound } from "./keyboard";
import type { CommandIn } from "./keymap";
import { listFocus, toPostButton } from "./list-focus";
import type { ListFocus } from "./list-focus";
import { panelPosition } from "./menu";
import type { Rect } from "./menu";
import { canPressAny } from "./posting-told";
import type { ListedThread } from "./pull-threads";
import { discardReview } from "./questions";
import type { Questions } from "./questions";
import { RepliesContext } from "./replying";
import type { PostAsking } from "./review-asking";
import { DiscardReview, MessageBox } from "./review-controls";
import { ReviewFooter } from "./review-footer";
import type { ReviewListing } from "./review-listing";
import { ReviewLists } from "./review-lists";
import type { Showing } from "./review-lists";
import { Notices } from "./review-notices";
import type { Posting, PostingProps } from "./review-posting";
import { useReviewStyles } from "./review-styles";
import { canPress, inReview, orderOf, submitReview, writingHints } from "./review-submits";
import { isDiscardable } from "./review-text";
import type { ReviewView } from "./review-view";
import { useStartsText } from "./typed-keys";
import { VerdictChoice } from "./verdict-choice";
import { onMac } from "./web";

// Has Escape in the review with the id take back what it asks rather than close it, as the panel's does.
function useTakenBack(
  id: string,
  { cancel }: Questions,
  { cancel: cancelPosting }: Pick<PostAsking, "cancel">,
): void {
  function takeBack(): boolean {
    return cancelPosting() || cancel();
  }

  useKeyUp(id, (event) => {
    if (editorKeyUp(event) === "cancel" && takeBack()) {
      event.stopPropagation();
    }
  });
}

export interface ReviewDialogProps extends PostingProps, Showing {
  // The button it's opened from, above which it goes, and the top of the panel, which it stays under.
  anchor: Rect;
  top: number;
  onClose: () => void;
  // What it lists, and what goes on with what's being written that isn't saved, in its box.
  listing: ReviewListing;
  onGoOn: () => void;
  // What sends it, and what posts it, with what it shows by what can be done with it now, and what asks
  // first.
  sent: Sending;
  posting: Posting;
  view: ReviewView;
  asking: PostAsking;
  theme: PluginTheme;
}

type SubmittingProps = Pick<ReviewDialogProps, "view" | "asking" | "sent" | "questions"> & {
  focus: ListFocus;
};

// What presses the review's buttons.
interface Submitting {
  // Does as the first does, or the second, or answers what's asked. With focus where the user writes, or
  // chooses the verdict, it `stays` there.
  submit: (command: CommandIn<"review">, stays: boolean) => void;
  // Asks before it's posted, or answers that, with all of it, or its replies alone.
  post: (which?: "alone", stays?: boolean) => void;
  // Asks which agent it goes to.
  chooseAgent: () => void;
  // Whether what's asked takes focus, and what moves it back to where it was then.
  takesFocus: boolean;
  onBack: () => void;
}

function useSubmitting({ view, asking, sent, questions, focus }: SubmittingProps): Submitting {
  const [takesFocus, setTakesFocus] = useState(false);
  const back = useRef<() => void>(undefined);

  function ask(stays: boolean): void {
    setTakesFocus(!stays);
    back.current = returnerTo(focusedElement(), () => {
      toPostButton(focus);
    });
  }

  // Once it's answered, what's asked goes, with what has focus in it.
  function answer(stays: boolean): void {
    if (asking.isReadable && !stays) {
      focus.to("message");
    }
  }

  function post(which?: "alone", stays = false): void {
    questions.cancel();
    (asking.asked === undefined ? ask : answer)(stays);
    asking.press(which);
  }

  function chooseAgent(): void {
    asking.cancel();
    sent.onChoose();
  }

  return {
    submit: (command, stays) => {
      submitReview(command, view, asking.asked, {
        onPost: () => {
          post(undefined, stays);
        },
        onAgent: chooseAgent,
      });
    },
    post,
    chooseAgent,
    takesFocus,
    onBack: () => {
      back.current?.();
    },
  };
}

// The review, with what sends it, and what posts it.
export function ReviewDialog(props: ReviewDialogProps): ReactElement {
  const { anchor, top, onClose, comments, message, onChange, sent, posting, theme } = props;
  const { view, asking, attempts, questions, listing } = props;
  const { onOpen } = attempts;
  const styles = useReviewStyles(theme);
  const window = useWindowDimensions();
  const dialog = useId();
  const backdrop = useId();
  const focus = useMemo(() => listFocus(), []);
  const replies = useContext(RepliesContext);
  const [started, setStarted] = useState(0);

  const { asked, cancel: cancelPosting } = asking;
  const submitting = useSubmitting({ view, asking, sent, questions, focus });
  const now = { asked, isSendable: !sent.choice.unsendable };
  const discardable = !attempts.sending && isDiscardable(props, message);

  const hasNotices = canPressAny(view.notices, attempts.last);
  const order = orderOf(view.takesVerdict, listing.places, canPress(view, now, discardable));

  // From where the user writes, or chooses the verdict, focus stays there.
  function submitHere(command: CommandIn<"review">): void {
    submitting.submit(command, true);
  }

  function discard(): void {
    if (!attempts.sending) {
      questions.ask(discardReview, () => {
        onChange(...discarded(comments, message));
        replies?.onDiscard();
        onClose();
      });
    }
  }

  // What's typed goes into the message, and answers nothing.
  function startText(): void {
    if (!attempts.sending) {
      cancelPosting();
      questions.cancel();
      sent.choice.close();
      setStarted((times) => times + 1);
    }
  }

  function showThread(thread: ListedThread, reply?: CommentKey): void {
    onClose();
    props.onShowThread(thread, reply);
  }

  useEffect(() => onOpen(), [onOpen]);
  useContextMenu(backdrop, onClose);
  useTakenBack(dialog, questions, asking);
  useKeys(dialog, isHeldEnter, true);
  useTabRound(dialog);
  useStartsText(dialog, startText);
  useCommands(dialog, "review", (command) => {
    submitting.submit(command, false);

    return true;
  });

  return (
    <InReviewContext value={inReview(view, now, onMac())}>
      <Modal transparent visible onRequestClose={onClose}>
        <View
          nativeID={dialog}
          role="dialog"
          accessibilityLabel="Review"
          style={[styles.panel, panelPosition(anchor, window, 560, top)]}
        >
          <Announcements />
          <Text style={styles.title}>{view.title}</Text>
          <Notices
            notices={view.notices}
            last={attempts.last}
            onRetry={() => {
              focus.to("message");
              posting.onRetry();
            }}
            onDismiss={() => {
              focus.to("message");
              attempts.onDismiss();
            }}
            onShowThread={showThread}
            focus={focus}
            theme={theme}
          />
          <MessageBox
            {...view.message}
            message={message}
            messageTo={view.messageTo}
            onTakeBack={onChange}
            onMessage={(text) => {
              cancelPosting();
              sent.choice.close();
              onChange(messageTyped(message, text, view.messageTo));
            }}
            onSubmit={submitHere}
            onList={() => {
              focus.to(order[0] ?? "message");
            }}
            hasNotices={hasNotices}
            onNotices={() => {
              focus.to("notices");
            }}
            started={started}
            focus={focus}
            hints={() =>
              writingHints("message", view, { ...now, hasNotices, next: order[0] }, onMac())
            }
            theme={theme}
          />
          {view.takesVerdict ? (
            <VerdictChoice
              verdict={view.verdict}
              onVerdict={(verdict) => {
                cancelPosting();
                attempts.onVerdict(verdict);
              }}
              refusals={view.refusals}
              refused={view.refused}
              onSubmit={submitHere}
              order={order}
              focus={focus}
              hints={() => writingHints("verdict", view, { ...now, next: order[1] }, onMac())}
              theme={theme}
            />
          ) : null}
          <ReviewLists
            listing={listing}
            order={order}
            focus={focus}
            questions={questions}
            onShow={(comment, file) => {
              onClose();
              props.onShow(comment, file);
            }}
            canShow={props.canShow}
            onGoOn={props.onGoOn}
            onShowThread={showThread}
            onDiscard={discard}
            places={posting.places}
            isQuiet={view.primary === "agent"}
            theme={theme}
          />
          <ReviewFooter
            primary={view.primary}
            secondary={view.secondary}
            sent={{ ...sent, onChoose: submitting.chooseAgent }}
            notes={view.agentNotes}
            hasComments={view.hasComments}
            needs={view.needs}
            onText={startText}
            post={{
              label: view.postSays,
              disabled: view.asks === "never",
              onPress: () => {
                submitting.post();
              },
            }}
            question={{
              asked,
              isReadable: asking.isReadable,
              takesFocus: submitting.takesFocus,
              onAnswer: submitting.post,
              onCancel: () => {
                cancelPosting();
              },
              onBack: submitting.onBack,
            }}
            isFinding={asking.isFinding}
            order={order}
            focus={focus}
            theme={theme}
          >
            <DiscardReview
              armed={asking.armed === discardReview}
              pending={props}
              onDiscard={discard}
              disabled={!discardable}
              theme={theme}
            />
          </ReviewFooter>
        </View>
        <Pressable
          nativeID={backdrop}
          accessibilityRole="button"
          accessibilityLabel="Close review"
          tabIndex={-1}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
      </Modal>
    </InReviewContext>
  );
}
