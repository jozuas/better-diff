import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useEffect, useId, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { Announcements } from "./announcements";
import { discarded, messageTyped } from "./comments";
import { FeedbackSending } from "./feedback-sending";
import type { Sending } from "./feedback-sending";
import type { CommentKey } from "./focus-into";
import { isHeldEnter } from "./key-events";
import { useCommands, useContextMenu, useKeys } from "./keyboard";
import { listFocus } from "./list-focus";
import { panelPosition } from "./menu";
import type { Rect } from "./menu";
import type { ListedThread } from "./pull-threads";
import { discardReview } from "./questions";
import { RepliesContext } from "./replying";
import { ReviewAsking } from "./review-asking";
import type { PostAsking } from "./review-asking";
import { DiscardReview, MessageBox } from "./review-controls";
import { ReviewFooter } from "./review-footer";
import { useReviewListing } from "./review-listed";
import type { Reviewed } from "./review-listed";
import { ReviewLists } from "./review-lists";
import type { Showing } from "./review-lists";
import { Notices } from "./review-notices";
import { ReviewPosting } from "./review-posting";
import type { Posting, PostingProps } from "./review-posting";
import { useArmed, useReviewQuestions } from "./review-questions";
import { useReviewStyles } from "./review-styles";
import { isDiscardable, reviewTitle } from "./review-text";
import { orderOf, submitHints, submitReview } from "./review-view";
import type { ReviewView } from "./review-view";
import { unsavedMark } from "./unsaved";
import type { Unsaved } from "./unsaved";
import { VerdictChoice } from "./verdict-choice";
import { onMac } from "./web";

export interface ReviewPanelProps extends PostingProps, Showing, Reviewed {
  // The button it's opened from, above which it goes, and the top of the panel, which it stays under.
  anchor: Rect;
  top: number;
  onClose: () => void;
  // What's being written that isn't saved, if anything, and what goes on with it, in its box.
  unsaved: () => Unsaved | undefined;
  onGoOn: () => void;
  theme: PluginTheme;
}

interface ReviewDialogProps extends Omit<ReviewPanelProps, "unsaved"> {
  unsaved: Unsaved | undefined;
  sent: Sending;
  posting: Posting;
  view: ReviewView;
  asking: PostAsking;
}

// The review, with what sends it, and what posts it.
function ReviewDialog(props: ReviewDialogProps): ReactElement {
  const { anchor, top, onClose, comments, message, onChange, sent, posting, theme } = props;
  const { view, asking } = props;
  const { attempts, questions } = props;
  const { onOpen } = attempts;
  const styles = useReviewStyles(theme);
  const window = useWindowDimensions();
  const dialog = useId();
  const backdrop = useId();
  const focus = useMemo(() => listFocus(), []);
  const armed = useArmed(questions);
  const listing = useReviewListing(props, props.unsaved);
  const [takesFocus, setTakesFocus] = useState(false);
  const replies = useContext(RepliesContext);

  const { takesVerdict } = view;
  const { asked, cancel: cancelPosting } = asking;

  const order = useMemo(
    () => orderOf(takesVerdict, listing.places),
    [takesVerdict, listing.places],
  );

  function press(byButton: boolean): void {
    questions.cancel();
    setTakesFocus(byButton);
    asking.press();
  }

  function chooseAgent(): void {
    cancelPosting();
    sent.onChoose();
  }

  function submit(): void {
    submitReview(view, asked, {
      onPost: () => {
        press(false);
      },
      onAgent: chooseAgent,
    });
  }

  function discard(): void {
    if (!attempts.sending) {
      questions.ask(discardReview, () => {
        onChange(...discarded(comments));
        replies?.onDiscard();
        onClose();
      });
    }
  }

  function showThread(thread: ListedThread, reply?: CommentKey): void {
    onClose();
    props.onShowThread(thread, reply);
  }

  const now = { asked, isSendable: !sent.choice.unsendable };

  useEffect(() => onOpen(), [onOpen]);
  useContextMenu(backdrop, onClose);
  useReviewQuestions(dialog, questions, asking, armed);
  useKeys(dialog, isHeldEnter, true);
  useCommands(dialog, "review", () => {
    submit();

    return true;
  });

  return (
    <Modal transparent visible onRequestClose={onClose}>
      <View
        nativeID={dialog}
        role="dialog"
        accessibilityLabel="Review"
        style={[styles.panel, panelPosition(anchor, window, 560, top)]}
      >
        <Announcements />
        <Text style={styles.title}>{reviewTitle(props, view.pullRequest)}</Text>
        <Notices
          notices={view.notices}
          last={attempts.last}
          onRetry={posting.onRetry}
          onDismiss={attempts.onDismiss}
          onShowThread={showThread}
          theme={theme}
        />
        <MessageBox
          {...view.message}
          message={message}
          onMessage={(text) => {
            cancelPosting();
            onChange(messageTyped(text, view.messageTo));
          }}
          onSubmit={submit}
          onList={() => {
            focus.to(order[0] ?? "message");
          }}
          focus={focus}
          hints={() => submitHints("message", view, { ...now, next: order[0] }, onMac())}
          theme={theme}
        />
        {takesVerdict ? (
          <VerdictChoice
            verdict={view.verdict}
            onVerdict={(verdict) => {
              cancelPosting();
              attempts.onVerdict(verdict);
            }}
            refusals={view.refusals}
            refused={view.refused}
            onSubmit={submit}
            order={order}
            focus={focus}
            hints={() => submitHints("verdict", view, { ...now, next: order[1] }, onMac())}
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
          mark={unsavedMark(props.unsaved)}
          onShowThread={showThread}
          onDiscard={discard}
          places={posting.places}
          isQuiet={view.primary === "agent"}
          theme={theme}
        />
        <ReviewFooter
          primary={view.primary}
          secondary={view.secondary}
          sent={{ ...sent, onChoose: chooseAgent }}
          notes={view.agentNotes}
          hasComments={comments.length > 0}
          needs={view.needs}
          post={{
            label: view.postSays,
            disabled: view.asks === "never",
            onPress: () => {
              press(true);
            },
          }}
          question={{
            asked,
            isReadable: asking.isReadable,
            takesFocus,
            onAnswer: () => {
              focus.to("message");
              press(false);
            },
            onCancel: () => {
              cancelPosting();
            },
          }}
          isFinding={asking.isFinding}
          focus={focus}
          theme={theme}
        >
          <DiscardReview
            armed={armed === discardReview}
            pending={props}
            onDiscard={discard}
            disabled={attempts.sending || !isDiscardable(props, message)}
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
  );
}

// The review of what's pending, over the page above the button it's opened from, until it's closed, with
// Escape or a click outside it, or once it's sent, posted or discarded: its message, the verdict it's
// posted with to a pull request of someone else's, the comments under their files, each of which shows
// it in its file's diff, and the replies under theirs, and what posts it to the branch's pull request,
// sends it to an agent chosen from those in the workspace as they are then, or discards it.
export function ReviewPanel({ unsaved: unsavedNow, ...props }: ReviewPanelProps): ReactElement {
  const unsaved = useMemo(() => unsavedNow(), [unsavedNow]);

  return (
    <ReviewPosting {...props}>
      {(posting) => (
        <FeedbackSending {...props}>
          {(sent) => (
            <ReviewAsking {...props} posting={posting} unsaved={unsaved}>
              {(view, asking) => (
                <ReviewDialog
                  {...props}
                  sent={sent}
                  posting={posting}
                  unsaved={unsaved}
                  view={view}
                  asking={asking}
                />
              )}
            </ReviewAsking>
          )}
        </FeedbackSending>
      )}
    </ReviewPosting>
  );
}
