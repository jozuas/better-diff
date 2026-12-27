import type { ReactElement, ReactNode } from "react";
import { useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import { View } from "react-native";

import type { Addressee } from "../shared/review";
import {
  commentIn,
  draftFile,
  draftList,
  isStillRead,
  replyIn,
  shownNowhere,
} from "./being-written";
import type { BeingWritten } from "./being-written";
import { BesideSidebar } from "./beside-sidebar";
import type { CommentedRead } from "./commented-diffs";
import { restored, saved } from "./comments";
import type { CommentTarget, ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import type { Drafting } from "./drafting";
import { KeyboardFocusContext } from "./focus";
import type { FileInto } from "./focus-into";
import type { OpenFile } from "./groups";
import { KeyHintsContext } from "./hint-store";
import { useVisits } from "./marked";
import { changesOf, commentsByPath, rememberedIn, threadsByPath } from "./placing";
import type { WrittenNowhere } from "./placing";
import { PullReadContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { isReading } from "./pull-said";
import { holdsLinesOf, likelyFile } from "./pull-threads";
import type { Questions } from "./questions";
import {
  KeptRepliesContext,
  RepliesContext,
  repliesOf,
  repliesOn,
  visitableReplies,
} from "./replying";
import type { Replies } from "./replying";
import { ReviewBar } from "./review-bar";
import { ReviewContext } from "./review-context";
import type { Review } from "./review-context";
import { visitable, visitsOf } from "./review-keys";
import type { ReviewKeys } from "./review-keys";
import { openFileOf, reviewList } from "./review-list";
import type { Opens, ShownFile } from "./review-list";
import type { ThreadSendingProps } from "./send-threads";
import { goingOn, starting } from "./starting";
import type { DraftPlace } from "./starting";
import { isInTab } from "./thread-sections";
import type { FileComments } from "./under-line";
import { unsavedOf } from "./unsaved";
import { revealer, toWritten } from "./visiting";
import type { Revealing } from "./visiting";
import { useLatest } from "./web";

export interface ReviewProviderProps extends Omit<ThreadSendingProps, "threads" | "keys"> {
  // Those pending, and what they're to be sent with.
  comments: readonly ReviewComment[];
  message: string;
  messageTo: Addressee | undefined;
  // What opens a file that a group lists.
  onOpen: (file: OpenFile) => void;
  // What asks before a comment's deleted, or the review discarded, as before the panel's actions.
  questions: Questions;
  // What keys anywhere in the panel open the review with.
  keys: ReviewKeys;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  // What lists the changes, and the pull request, beside the diffs, and whether it's hidden.
  sidebar: ReactNode;
  sidebarHidden: boolean;
  // Shows the pull request there, and moves focus to it.
  onPull: () => void;
}

interface ReviewingProps extends ReviewProviderProps {
  // The files each group lists, as a comment pressed opens one, once they're listed: the worktree's
  // groups', and as COMMITTED FILES, the branch's.
  listed: Opens | undefined;
  // The pull request's threads, where they are here.
  threads: PullThreads;
  // What's being written.
  drafting: Drafting;
  // What's read of the files the comments are on.
  commented: CommentedRead;
}

// What shows what's being written, and what opens that.
interface WritingIn extends Pick<DraftPlace, "onOpen" | "keys" | "onPull"> {
  threads: PullThreads;
  // The files the groups list, and whether the diffs of those comments are on are still being read.
  listed: Opens | undefined;
  isReadingDiffs: boolean;
  // What's being written on a line of the file at the path, as its diffs show it.
  commentsIn: (path: string) => Pick<FileComments, "editing">;
  // The file whose diff shows the lines, if one that's listed does, or likely does, until it's read
  // which does.
  fileOf: (target: CommentTarget) => FileInto | undefined;
}

interface Writing {
  // Starts writing one, and says whether it did, rather than go back to what's being written.
  start: (next: BeingWritten) => boolean;
  // Goes on with what's being written, in its box.
  goOn: () => void;
  // The replies pending to the threads of the branch's pull request, with the one being written.
  replies: Replies;
  // What's being written, if anything, while no box shows it.
  nowhere: WrittenNowhere | undefined;
}

// What starts writing a comment or a reply in the view, one at a time, going back to what's being
// written where that would be lost.
function useWriting(
  { drafts, draft, box }: Drafting,
  { threads, listed, isReadingDiffs, commentsIn, fileOf, onOpen, keys, onPull }: WritingIn,
): Writing {
  const focus = useContext(KeyboardFocusContext);
  const pull = useContext(PullReadContext);
  const kept = useContext(KeptRepliesContext);
  const page = pull.read?.url;

  function inTab(thread: string): boolean {
    return isInTab(thread, threads.listed, repliesOn(kept, page));
  }

  const place: DraftPlace = {
    fileOf: (writing) => draftFile(writing, threads.listed, fileOf),
    isReading: (writing) =>
      isStillRead(writing, {
        threads: threads.listed,
        isReadingThreads: pull.pullRequest !== undefined && isReading(pull),
        isReadingDiffs,
        listed,
      }),
    listOf: (writing) => draftList(writing, inTab),
    onOpen,
    keys,
    onPull,
  };

  const latest = useLatest(place);

  const { start, goOn } = useMemo(() => {
    function now(): DraftPlace {
      return latest.current;
    }

    return { start: starting(focus, drafts, now), goOn: goingOn(focus, drafts, now) };
  }, [focus, drafts, latest]);

  const replying = replyIn(draft.writing);

  const replies = useMemo(
    () =>
      repliesOf(kept, pull.read, {
        replying,
        box,
        onStart: (reply) => {
          start(reply);
        },
        onEnd: drafts.end,
      }),
    [kept, pull.read, replying, drafts, box, start],
  );

  const nowhere = shownNowhere(draft, {
    commentsIn,
    onLines: threads.onLines,
    isInTab: inTab,
    fileOf: place.fileOf,
    isReading: place.isReading,
  });

  return { start, goOn, replies, nowhere };
}

// Has the diffs in it comment on their lines, one comment being written at a time: starting another
// leaves the one being written, but goes back to it instead where that would lose what's written. A
// comment's line is numbered as the review the agent reads numbers it, so it shows in whichever of its
// file's diffs has it, and follows its line as the file changes, placed on it in the file's versions as
// its diffs are read now. Under them, while comments are pending, a bar opens the review of them, which
// sends them to an agent, and shows any of them in the diff that has its line, an uncommitted one, or
// else the branch's committed one, where it stands out for a moment. Once a review's sent, until
// another comment's started, the bar restores it, its comments pending again, as for sending it to
// another agent. While the comment being written, or an edit of one saved, shows under no line, as its
// line is changed, the bar says so, and discards it.
export function Reviewing({
  comments,
  onChange,
  listed,
  onOpen,
  questions,
  keys,
  threads,
  drafting,
  commented: { paths, diffOf, isReading: isReadingDiffs, branch, versions },
  sidebar,
  sidebarHidden,
  children,
  ...bar
}: ReviewingProps): ReactElement {
  const { drafts, draft, box } = drafting;
  const editing = commentIn(draft.writing);
  const [restorable, setRestorable] = useState<SentReview>();
  const [revealing, setRevealing] = useState<Revealing>();
  const focus = useContext(KeyboardFocusContext);
  const reveal = useMemo(() => revealer(focus, setRevealing), [focus]);
  const { onLines: pullThreads } = threads;
  const threadsIn = useMemo(() => threadsByPath(comments, versions), [comments, versions]);

  const commentsIn = useMemo(
    () => commentsByPath(pullThreads, threadsIn, editing, versions),
    [pullThreads, threadsIn, editing, versions],
  );

  const changes = useMemo(
    () => changesOf(comments, editing, versions),
    [comments, editing, versions],
  );

  // Before another's written, as only what's written of it changes meanwhile.
  useLayoutEffect(() => {
    if (editing !== undefined) {
      drafts.keepAs(rememberedIn(editing, versions));
    }
  }, [drafts, editing, versions]);

  const visitableOf = useCallback(
    (each: readonly ReviewComment[]) =>
      visitable(
        reviewList(each, diffOf, branch).flatMap((file) => file.comments),
        listed,
      ),
    [diffOf, branch, listed],
  );

  const { start, goOn, replies, nowhere } = useWriting(drafting, {
    threads,
    listed,
    isReadingDiffs,
    commentsIn,
    fileOf: (target) =>
      visitableOf([{ ...target, id: 0, body: "" }])[0]?.file ??
      likelyFile(target, listed, isReadingDiffs),
    onOpen,
    keys,
    onPull: bar.onPull,
  });

  const inOrder = useMemo(
    () => [
      ...visitableReplies(threads.listed, threads.folded, replies.to),
      ...visitableOf(comments),
    ],
    [comments, visitableOf, threads, replies],
  );

  const visits = useVisits({ listed: inOrder, onOpen });
  const hints = useContext(KeyHintsContext);
  const { any, others } = visitsOf(inOrder);

  useLayoutEffect(() => keys.addSteps(visits.onStep), [keys, visits]);
  useLayoutEffect(() => {
    hints.having({ comments: any, otherComments: others });
  }, [hints, any, others]);

  const base = branch?.mergeBase;
  const { written } = box;
  const unsaved = useCallback(() => unsavedOf(draft, written()), [draft, written]);

  const review = useMemo<Review>(
    () => ({
      ...visits,
      ...box,
      base,
      commentsIn,
      commentedOn: (path) => paths.includes(path) || holdsLinesOf(pullThreads, path),
      editing,
      changes,
      revealing,
      onStart: (target, keyed = false) => {
        if (start({ target, id: undefined, where: "line", keyed })) {
          setRestorable(undefined);
        }
      },
      // As it was made, though it's shown on other lines since.
      onEdit: ({ id }, where) => {
        const comment = comments.find((each) => each.id === id);

        if (comment !== undefined) {
          start({ target: comment, id, said: comment.body, where });
        }
      },
      onSave: (text) => {
        if (editing === undefined) {
          return;
        }

        const change = saved(comments, editing, text);

        drafts.end();

        if (change !== undefined) {
          onChange(change);
          toWritten(focus, change, editing.keyed === true);
        }
      },
      onDelete: (id) => {
        visits.onVisit(id);
        onChange({ kind: "delete", id });
      },
      questions,
    }),
    [
      box,
      base,
      commentsIn,
      paths,
      pullThreads,
      editing,
      changes,
      revealing,
      comments,
      onChange,
      visits,
      focus,
      questions,
      start,
      drafts,
    ],
  );

  // The file whose diff has the comment's line, as a group lists it, if one does.
  function listedFile(shown: ShownFile): OpenFile | undefined {
    return listed === undefined ? undefined : openFileOf(shown, listed);
  }

  return (
    <ReviewContext value={review}>
      <RepliesContext value={replies}>
        {sidebar}
        <BesideSidebar hidden={sidebarHidden}>
          <View style={{ flex: 1 }}>{children}</View>
          <ReviewBar
            comments={comments}
            replies={replies.pending}
            onChange={onChange}
            restorable={restorable}
            onRestore={() => {
              if (restorable !== undefined) {
                onChange(restored(comments, restorable));
                setRestorable(undefined);
              }
            }}
            onSent={setRestorable}
            onPosted={() => {
              setRestorable(undefined);
            }}
            unsaved={unsaved}
            onGoOn={goOn}
            writtenNowhere={nowhere}
            asksDiscard={box.asks}
            onDiscardWritten={box.onCancel}
            diffOf={diffOf}
            branch={branch}
            onShow={(comment, shown) => {
              const file = listedFile(shown);

              if (file !== undefined) {
                reveal(comment.id, file, onOpen);
              }
            }}
            canShow={(file) => listedFile(file) !== undefined}
            questions={questions}
            keys={keys}
            {...bar}
          />
        </BesideSidebar>
      </RepliesContext>
    </ReviewContext>
  );
}
