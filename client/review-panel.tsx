import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import type { diffRpc } from "../shared/diff";
import { Announcements } from "./announcements";
import { discarded, editorKeyUp } from "./comments";
import { FeedbackSending } from "./feedback-sending";
import type { Sending } from "./feedback-sending";
import type { CommentKey } from "./focus-into";
import { isHeldEnter } from "./key-events";
import { useCommands, useContextMenu, useKeys, useKeyUp } from "./keyboard";
import { listFocus } from "./list-focus";
import { panelPosition } from "./menu";
import type { Rect } from "./menu";
import type { CommentedFile } from "./numbering";
import { PullThreadsContext } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import { discardReview } from "./questions";
import type { Questions } from "./questions";
import { RepliesContext } from "./replying";
import { ReviewAsking } from "./review-asking";
import type { PostAsking } from "./review-asking";
import { DiscardReview, MessageBox } from "./review-controls";
import { ReviewFooter } from "./review-footer";
import { reviewList } from "./review-list";
import { reviewListing } from "./review-listing";
import type { ReviewListing } from "./review-listing";
import { ReviewLists } from "./review-lists";
import type { Showing } from "./review-lists";
import { Notices } from "./review-notices";
import { ReviewPosting } from "./review-posting";
import type { Posting, PostingProps } from "./review-posting";
import { useReviewStyles } from "./review-styles";
import { isDiscardable, reviewTitle } from "./review-text";
import { orderOf, submitHints, submitReview } from "./review-view";
import type { ReviewView } from "./review-view";
import { VerdictChoice } from "./verdict-choice";
import { onMac } from "./web";

export interface ReviewPanelProps extends PostingProps, Showing {
  // The button it's opened from, above which it goes, and the top of the panel, which it stays under.
  anchor: Rect;
  top: number;
  // Both diffs of each file comments are on, as read now, if they are.
  diffOf: (file: CommentedFile) => RpcOutput<typeof diffRpc> | undefined;
  onClose: () => void;
  theme: PluginTheme;
}

// Which button asks for confirmation now, before something's deleted, if one does.
function useArmed({ subscribe, state }: Questions): string | undefined {
  return useSyncExternalStore(subscribe, () => state().armed);
}

// Has one question asked at a time in the review with the id, of those its buttons ask before they
// delete something and the one asked before it's posted, and Escape take that back rather than close the
// review, as the panel's does, and closing the review take it back.
function useReviewQuestions(
  id: string,
  { cancel }: Questions,
  { cancel: cancelPosting }: PostAsking,
  armed: string | undefined,
): void {
  function takeBack(): boolean {
    return cancelPosting() || cancel();
  }

  useKeyUp(id, (event) => {
    if (editorKeyUp(event) === "cancel" && takeBack()) {
      event.stopPropagation();
    }
  });

  useEffect(() => {
    if (armed !== undefined) {
      cancelPosting();
    }
  }, [armed, cancelPosting]);

  useEffect(
    () => () => {
      cancel();
    },
    [cancel],
  );
}

// What the review lists.
function useReviewListing({
  comments,
  replies,
  diffOf,
  branch,
}: Pick<ReviewPanelProps, "comments" | "replies" | "diffOf" | "branch">): ReviewListing {
  const threads = useContext(PullThreadsContext)?.listed;
  const files = useMemo(() => reviewList(comments, diffOf, branch), [comments, diffOf, branch]);

  return useMemo(() => reviewListing(files, replies, threads ?? []), [files, replies, threads]);
}

interface ReviewDialogProps extends ReviewPanelProps {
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
  const listing = useReviewListing(props);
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
            onChange({ kind: "message", text });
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
          hasComments={comments.length > 0}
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
export function ReviewPanel(props: ReviewPanelProps): ReactElement {
  return (
    <ReviewPosting {...props}>
      {(posting) => (
        <FeedbackSending {...props}>
          {(sent) => (
            <ReviewAsking {...props} posting={posting}>
              {(view, asking) => (
                <ReviewDialog
                  {...props}
                  sent={sent}
                  posting={posting}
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
