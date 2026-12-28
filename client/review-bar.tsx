import type { ReactElement } from "react";
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Dimensions, StyleSheet, View } from "react-native";

import type { ReviewComment, SentReview } from "./comments";
import { CommentSending } from "./feedback-sending";
import { useFocusReturn } from "./focus-return";
import { FontSizesContext } from "./fonts";
import { KeyHintsContext } from "./hint-store";
import { restMark } from "./key-events";
import { useKeptSelection } from "./keyboard";
import { chordOf } from "./keymap";
import { LeftBehindContext } from "./left-behind";
import type { LeftBehind } from "./left-behind";
import type { Rect } from "./menu";
import { PostAttempts } from "./post-attempts";
import type { Attempts } from "./post-attempts";
import { PostingNote } from "./posting-note";
import { PullReadContext, PullThreadsContext } from "./pull-context";
import { isReviewable } from "./pull-said";
import { RestoreButton } from "./restore-button";
import type { ReviewKeys } from "./review-keys";
import { ReviewPanel } from "./review-panel";
import type { ReviewPanelProps } from "./review-panel";
import { barShows, isReviewing, reviewLabel } from "./review-text";
import { shortcutText } from "./shortcuts";
import { StandingButton } from "./standing-button";
import { TextButton } from "./text-button";
import { ignoreTypedOn } from "./typed-keys";
import { onMac, rectOf, useLatest } from "./web";

type PanelProps = Omit<
  ReviewPanelProps,
  "anchor" | "top" | "onClose" | "onAllSent" | "onShowThread"
>;

type ButtonProps = PanelProps & {
  // What keys anywhere in the panel open the review with, and the panel's ID.
  keys: ReviewKeys;
  panel: string;
  // What was written for other pull requests, which the review lists too.
  left: LeftBehind;
};

// The button that opens the review, as its key does, which says how many comments and replies are
// pending, and the review, above it, until it's closed. Focus then goes back where it was, with the
// lines selected then, but once the review shows a comment, or a reply, in its diff.
function ReviewButton({ keys, panel, ...props }: ButtonProps): ReactElement {
  const { theme } = props;
  const label = reviewLabel(props);
  const button = useRef<View>(null);
  const [at, setAt] = useState<{ anchor: Rect; top: number }>();
  const isOpen = at !== undefined;
  const shown = useLatest(isOpen);
  const { keep, leave } = useFocusReturn(isOpen, panel);
  const { onOpened } = useContext(PullReadContext);
  const threads = useContext(PullThreadsContext);

  const place = useCallback(() => {
    button.current?.measureInWindow((x, y, width, height) => {
      setAt({ anchor: { x, y, width, height }, top: rectOf(panel).y });
    });
  }, [panel]);

  const open = useCallback(() => {
    keep();
    void onOpened();
    place();
  }, [keep, onOpened, place]);

  // What's typed on as it closes isn't for what gets focus back.
  function closeItself(): void {
    if (shown.current) {
      ignoreTypedOn({ typing: true });
    }

    setAt(undefined);
  }

  useLayoutEffect(() => keys.addOpener(open), [keys, open]);
  useLayoutEffect(
    () =>
      keys.addCloser(() => {
        leave();
        setAt(undefined);
      }),
    [keys, leave],
  );

  // The button moves as the window's size changes.
  useEffect(() => {
    if (!isOpen) {
      return () => {};
    }

    const heard = Dimensions.addEventListener("change", place);

    return () => {
      heard.remove();
    };
  }, [isOpen, place]);

  return (
    <>
      <TextButton
        buttonRef={button}
        label={label}
        accessibilityLabel={label}
        look="primary"
        disabled={false}
        onPress={open}
        shortcut={shortcutText(chordOf("panel", "review", onMac()), onMac())}
        dataSet={restMark}
        theme={theme}
      />
      {at === undefined ? null : (
        <ReviewPanel
          {...at}
          onClose={() => {
            setAt(undefined);
          }}
          onAllSent={closeItself}
          {...props}
          onShow={(comment, file) => {
            leave();
            props.onShow(comment, file);
          }}
          onShowThread={(thread, reply) => {
            leave();
            threads?.onShow(thread, reply);
          }}
        />
      )}
    </>
  );
}

type ReviewBarProps = Omit<ButtonProps, "attempts" | "left"> & {
  // All the comments pending, in the review or not.
  pending: readonly ReviewComment[];
  // Shows the pull request in the sidebar.
  onPull: () => void;
  // The review last sent, while it can be restored, and what restores it.
  restorable: SentReview | undefined;
  onRestore: () => void;
  // Has nothing be restored any more, as a review's been posted.
  onPosted: () => void;
};

type BarProps = Omit<ReviewBarProps, "onPosted" | "pending"> & {
  left: LeftBehind;
  // Whether the branch has a pull request that can be reviewed.
  reviewable: boolean;
  attempts: Attempts;
};

// The bar's parts: at its left, what the pull request stands at, and that the review's being posted,
// while it is, and at its right, what restores the review last sent, while it can be, and while there's a
// review, what opens it. Pressing the pointer on it leaves focus, and the lines selected, as they are
// in the panel, for the review to give back.
function Bar({ reviewable, onPull, restorable, onRestore, ...props }: BarProps): ReactElement {
  const { comments, replies, messageTo, left, theme } = props;
  const fonts = useContext(FontSizesContext);
  const id = useId();

  useKeptSelection(id, props.panel);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        // As tall whatever it says, so that the diff stays where it is.
        bar: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          minHeight: fonts.button + 13,
          paddingLeft: 6,
          paddingRight: 12,
          paddingVertical: 6,
          borderTopWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        standing: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
      }),
    [theme, fonts],
  );

  return (
    <View nativeID={id} style={styles.bar}>
      <View style={styles.standing}>
        <StandingButton onPull={onPull} theme={theme} />
        <PostingNote attempts={props.attempts} theme={theme} />
      </View>
      {restorable === undefined ? null : (
        <RestoreButton keys={props.keys} sent={restorable} onRestore={onRestore} theme={theme} />
      )}
      {isReviewing({ comments, replies, left, messageTo, reviewable }) ? (
        <ReviewButton {...props} />
      ) : null}
    </View>
  );
}

// Tells the strip of keys whether there's a review to open, or one to restore, which a key does.
function useReviewHints(
  props: Pick<
    BarProps,
    "comments" | "replies" | "left" | "reviewable" | "messageTo" | "restorable"
  >,
): void {
  const hints = useContext(KeyHintsContext);
  const review = isReviewing(props);
  const sent = props.restorable !== undefined;

  useLayoutEffect(() => {
    hints.having({ review, sent });
  }, [hints, review, sent]);
}

// While it has anything, as barShows has it, a bar under the diff that says what the branch's pull
// request stands at, whose button, which says how many comments are pending, opens the review, as
// GitHub's opens a review being written, and whose other button restores the review sent. The review is
// sent, or posted, once at a time, though it's closed and opened again while it is, as is a comment of it
// that's sent by itself.
export function ReviewBar({ onPosted, pending, ...props }: ReviewBarProps): ReactElement {
  const pull = useContext(PullReadContext);
  const left = useContext(LeftBehindContext);
  const [wasReviewable, setWasReviewable] = useState(false);
  const reviewable = isReviewable(pull, wasReviewable);

  if (reviewable !== wasReviewable) {
    setWasReviewable(reviewable);
  }

  const bar = { ...props, left, reviewable };
  const shows = barShows({ ...bar, hasPull: pull.pullRequest !== undefined });

  useReviewHints(bar);

  return (
    <PostAttempts
      workspace={props.workspace}
      pending={{ comments: pending, replies: props.replies }}
      onPosted={onPosted}
    >
      {(attempts) => (
        <>
          {shows ? <Bar {...bar} attempts={attempts} /> : null}
          <CommentSending {...props} pending={pending} attempts={attempts} />
        </>
      )}
    </PostAttempts>
  );
}
