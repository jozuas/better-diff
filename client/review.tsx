import type { ReactElement, ReactNode } from "react";
import { useCallback, useContext, useLayoutEffect, useMemo, useState } from "react";
import { View } from "react-native";

import type { Addressee } from "../shared/review";
import { AnnouncerContext } from "./announcer";
import { commentIn, isNowhere, replyIn } from "./being-written";
import type { BeingWritten, Held } from "./being-written";
import { BesideSidebar } from "./beside-sidebar";
import { pageHere, writtenFor } from "./comment-pulls";
import type { CommentedRead } from "./commented-diffs";
import { commentDeleted, commentSetAside, editOf, restored, saved } from "./comments";
import type { ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import { draftPlace } from "./draft-place";
import type { PlacedIn } from "./draft-place";
import type { Drafting } from "./drafting";
import { KeyboardFocusContext } from "./focus";
import type { Open, OpenFile } from "./groups";
import { KeyHintsContext } from "./hint-store";
import { useFollowedBox, useSetAside } from "./lost-box";
import { useVisits } from "./marked";
import { changesOf, commentsByPath, rememberedIn, threadsByPath } from "./placing";
import { uncommittedFiles } from "./pull-apart";
import { PullReadContext } from "./pull-context";
import type { PullThreads } from "./pull-context";
import { holdsLinesOf, likelyFile } from "./pull-threads";
import type { Questions } from "./questions";
import {
  KeptRepliesContext,
  RepliesContext,
  repliesOf,
  replySetAside,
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
import { keptSaid } from "./review-text";
import type { ThreadSendingProps } from "./send-threads";
import { goingOn, starting } from "./starting";
import type { FileComments } from "./under-line";
import { unsavedOf } from "./unsaved";
import { revealer, toWritten } from "./visiting";
import type { Revealing } from "./visiting";
import { useLatest } from "./web";

export interface ReviewProviderProps extends Omit<ThreadSendingProps, "threads" | "keys"> {
  // Those in the review, and all those pending, and what they're to be sent with.
  comments: readonly ReviewComment[];
  pending: readonly ReviewComment[];
  message: string;
  messageTo: Addressee | undefined;
  // What's open, and what opens a file that a group lists.
  open: Open | undefined;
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

type Shown = Omit<PlacedIn, "writing" | "threads">;

// What shows what's being written.
interface WritingIn extends Shown, Pick<ReviewingProps, "open" | "threads" | "onChange"> {
  // What's being written on a line of the file at the path, as its diffs show it.
  commentsIn: (path: string) => Pick<FileComments, "editing">;
}

interface Writing {
  // Starts writing one, setting aside what's being written, where that would be lost.
  start: (next: BeingWritten) => void;
  // Goes on with what's being written, in its box.
  goOn: () => void;
  // The replies pending to the threads of the branch's pull request, with the one being written.
  replies: Replies;
}

// What starts writing a comment or a reply in the view, one at a time, and keeps what's written of
// another that's set aside, as one pending that isn't finished.
function useWriting(
  { drafts, draft, box }: Drafting,
  { open, commentsIn, comments, onChange, ...shown }: WritingIn,
): Writing {
  const focus = useContext(KeyboardFocusContext);
  const pull = useContext(PullReadContext);
  const kept = useContext(KeptRepliesContext);
  const { say } = useContext(AnnouncerContext);
  const place = draftPlace({ ...shown, writing: draft.writing, comments }, pull, kept);

  function setAside({ writing, text }: Held): void {
    if ("target" in writing) {
      onChange(...commentSetAside(comments, writtenFor(writing, pageHere(pull)), text));
    } else {
      kept?.onChange(...replySetAside(kept.replies, writing, text));
    }
  }

  const latest = useLatest({ place, setAside });

  const { start, goOn } = useMemo(
    () => ({
      start: starting(focus, drafts, (held) => {
        latest.current.setAside(held);
        say(keptSaid(held.writing));
      }),
      goOn: goingOn(focus, drafts, () => latest.current.place),
    }),
    [focus, drafts, latest, say],
  );

  const replying = replyIn(draft.writing);

  const replies = useMemo(
    () => repliesOf(kept, pull.read, { replying, box, focus, onStart: start, onEnd: drafts.end }),
    [kept, pull.read, replying, drafts, box, focus, start],
  );

  useFollowedBox(drafts, place, open);
  useSetAside(
    drafts,
    (isShown) =>
      isNowhere(draft, { ...place, isShown, commentsIn, onLines: shown.threads.onLines }),
    setAside,
  );

  return { start, goOn, replies };
}

// Has the diffs in it comment on their lines, one comment being written at a time: starting another
// leaves the one being written, and where that would lose what's written, keeps it unfinished. A
// comment's line is numbered as the review the agent reads numbers it, so it shows in whichever of its
// file's diffs has it, and follows its line as the file changes, placed on it in the file's versions as
// its diffs are read now. Under them, while comments are pending, a bar opens the review of them, which
// sends them to an agent, and shows any of them in the diff that has its line, an uncommitted one, or
// else the branch's committed one, where it stands out for a moment. Once a review's sent, until
// another comment's started, the bar restores it, its comments pending again, as for sending it to
// another agent.
export function Reviewing({
  pending,
  onChange,
  listed,
  open,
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
  const page = pageHere(useContext(PullReadContext));
  const threadsIn = useMemo(() => threadsByPath(pending, versions), [pending, versions]);

  const commentsIn = useMemo(
    () => commentsByPath(pullThreads, threadsIn, editing, versions),
    [pullThreads, threadsIn, editing, versions],
  );

  const changes = useMemo(
    () => changesOf(pending, editing, versions),
    [pending, editing, versions],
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

  const { start, goOn, replies } = useWriting(drafting, {
    open,
    threads,
    comments: pending,
    onChange,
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
      ...visitableOf(pending),
    ],
    [pending, visitableOf, threads, replies],
  );

  const visits = useVisits({ listed: inOrder, onOpen });
  const hints = useContext(KeyHintsContext);
  const { any, others } = visitsOf(inOrder);

  useLayoutEffect(() => keys.addSteps(visits.onStep), [keys, visits]);
  useLayoutEffect(() => {
    hints.having({ comments: any, otherComments: others });
  }, [hints, any, others]);

  const base = branch?.mergeBase;
  const unsaved = useCallback(() => unsavedOf(draft, box.written(), page), [draft, box, page]);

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
        start(writtenFor({ target, id: undefined, where: "line", keyed }, page));
        setRestorable(undefined);
      },
      onEdit: ({ id }, where) => {
        for (const comment of pending.filter((each) => each.id === id)) {
          start(editOf(comment, where));
        }
      },
      onSave: (text) => {
        if (editing === undefined) {
          return;
        }

        const change = saved(pending, writtenFor(editing, page), text);

        drafts.end();

        if (change !== undefined) {
          onChange(change);
          toWritten(focus, change, editing.keyed === true);
        }
      },
      onDelete: (id) => {
        visits.onVisit(id);
        onChange(...pending.filter((each) => each.id === id).map(commentDeleted));
      },
      onSend: keys.sendComment,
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
      pending,
      page,
      onChange,
      visits,
      focus,
      questions,
      keys,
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
            pending={pending}
            replies={replies.pending}
            onChange={onChange}
            restorable={restorable}
            onRestore={() => {
              if (restorable !== undefined) {
                onChange(restored(pending, restorable));
                setRestorable(undefined);
              }
            }}
            onSent={setRestorable}
            onPosted={() => {
              setRestorable(undefined);
            }}
            unsaved={unsaved}
            uncommitted={uncommittedFiles(listed)}
            onGoOn={goOn}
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
