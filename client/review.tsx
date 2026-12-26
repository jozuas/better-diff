import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";

import { branchReviewRpc } from "../shared/branch-review";
import { diffRpc } from "../shared/diff";
import type { ReviewChange } from "../shared/review";
import { bothDiffs } from "./attachment";
import { branchQuery } from "./branch-query";
import { restored, saved } from "./comments";
import type { Editing, ReviewComment, SentReview } from "./comments";
import type { GivenBases } from "./comparison";
import { KeyboardFocusContext } from "./focus";
import type { CommentKey } from "./focus-into";
import type { OpenFile } from "./groups";
import { KeyHintsContext } from "./hint-store";
import { fileKey } from "./numbering";
import type { CommentedFile } from "./numbering";
import {
  commentedPaths,
  commentsByPath,
  keptPaths,
  threadsByPath,
  versionsByPath,
  writtenNowhere,
} from "./placing";
import type { Questions } from "./questions";
import { ReviewBar } from "./review-bar";
import { ReviewContext } from "./review-context";
import type { Review, Revealing } from "./review-context";
import { visitAfter, visitOf, visitable } from "./review-keys";
import type { ReviewKeys, Visitable, Visited } from "./review-keys";
import { openFileOf, reviewList } from "./review-list";
import type { Opens, ShownFile } from "./review-list";
import { useLatest } from "./web";

type Diff = RpcOutput<typeof diffRpc>;

// Both diffs of each of the files at the paths, which comments are on, or being written on, with
// every line of the file, as the unchanged lines around the hunks can be commented on, and the
// comments are placed on the lines of the file's versions, once they're read. The same while what's
// read is.
function useReviewedDiffs(directory: string, hideWhitespace: boolean, paths: readonly string[]) {
  const readDiff = useRpc(diffRpc);
  const files = useMemo(() => bothDiffs(paths), [paths]);

  const combine = useCallback(
    (results: UseQueryResult<Diff>[]) => results.map(({ data }) => data),
    [],
  );

  const read = useQueries({
    queries: files.map(({ diff, path }) => ({
      queryKey: [directory, "diff", diff, path, true, true, hideWhitespace],
      queryFn: async () => {
        const diffRead = await readDiff({
          directory,
          path,
          side: diff,
          expand: true,
          entire: true,
          hideWhitespace,
        });

        return diffRead;
      },
    })),
    combine,
  });

  return useMemo(() => {
    const diffs = new Map(files.map((file, at) => [fileKey(file), read[at]]));

    return (file: CommentedFile): Diff | undefined => diffs.get(fileKey(file));
  }, [files, read]);
}

// The paths of the files the comments are on, and the one being written is, if any, the same while
// they're the same ones, as keptPaths has them.
function useCommentedPaths(
  comments: readonly ReviewComment[],
  editing: Editing | undefined,
): readonly string[] {
  const now = commentedPaths(comments, editing);
  const [paths, setPaths] = useState<readonly string[]>(now);
  const kept = keptPaths(paths, now);

  if (kept !== paths) {
    setPaths(kept);
  }

  return kept;
}

// What moves focus through the comments, or the threads, the review lists, each in its file's diff,
// which `onOpen` opens while it doesn't show, and what has one of them be the one last visited, from
// which it moves on.
function useSteps(
  listed: readonly Visitable[],
  onOpen: (file: OpenFile) => void,
): Pick<Review, "onStep" | "onVisit"> {
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest({ listed, onOpen });
  const visited = useRef<Visited>(undefined);

  return useMemo(
    () => ({
      onStep: (by) => {
        const now = latest.current;
        const next = visitAfter(now.listed, visited.current, by);

        if (next === undefined) {
          return false;
        }

        visited.current = next;
        focus.toComment(next.key, next.file, () => {
          now.onOpen(next.file);
        });

        return true;
      },
      onVisit: (key) => {
        visited.current = visitOf(latest.current.listed, key);
      },
    }),
    [focus, latest],
  );
}

// How many milliseconds a comment or thread shown stands out for.
const revealedFor = 3000;

// The comment or thread the review was last asked to show, while it stands out, and what shows one:
// it opens the file whose diff shows it, and moves focus to it once the review closes, which has
// focus until then.
function useRevealing(onOpen: (file: OpenFile) => void) {
  const focus = useContext(KeyboardFocusContext);
  const [revealing, setRevealing] = useState<Revealing>();

  function reveal(key: CommentKey, file: OpenFile): void {
    const asked = { key };

    onOpen(file);
    setTimeout(() => {
      focus.toComment(key, file, () => {}, true);
    }, 0);
    setRevealing(asked);
    setTimeout(() => {
      setRevealing((current) => (current === asked ? undefined : current));
    }, revealedFor);
  }

  return { revealing, reveal };
}

interface ReviewProviderProps {
  // The worktree's, and its workspace's ID, whose agents the comments are sent to.
  directory: string;
  workspace: string;
  // Those pending, what they're to be sent with, and what changes them.
  comments: readonly ReviewComment[];
  message: string;
  onChange: (...changes: ReviewChange[]) => void;
  // The files each group lists, as a comment pressed opens one, once they're listed: the worktree's
  // groups', and as COMMITTED FILES, the branch's, and what opens a file of either.
  listed: Opens | undefined;
  onOpen: (file: OpenFile) => void;
  // What asks before a comment's deleted, or the review discarded, as before the panel's actions.
  questions: Questions;
  // What keys anywhere in the panel open the review with, and the panel's ID.
  keys: ReviewKeys;
  panel: string;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  theme: PluginTheme;
  // The diffs commented on.
  children: ReactNode;
}

// Has the diffs in it comment on their lines, one comment being written at a time: starting another
// leaves the one being written. A comment's line is numbered as the review the agent reads numbers
// it, so it shows in whichever of its file's diffs has it, and follows its line as the file
// changes, placed on it in the file's versions as its diffs are read now. Under them, while comments
// are pending, a bar opens the review of them, which sends them to an agent, and shows any of them
// in the diff that has its line, an uncommitted one, or else the branch's committed one, where it
// stands out for a moment. Once a review's sent, until another comment's started, the bar restores
// it, its comments pending again, as for sending it to another agent. While the comment being
// written, or an edit of one saved, shows under no line, as its line is changed, the bar says so,
// and discards it.
export function ReviewProvider({
  comments,
  onChange,
  listed,
  onOpen,
  questions,
  keys,
  children,
  ...bar
}: ReviewProviderProps): ReactElement {
  const [editing, setEditing] = useState<Editing>();
  const [restorable, setRestorable] = useState<SentReview>();
  const written = useRef("");
  const { revealing, reveal } = useRevealing(onOpen);
  const paths = useCommentedPaths(comments, editing);
  const { directory, hideWhitespace, given } = bar;
  const diffOf = useReviewedDiffs(directory, hideWhitespace, paths);
  const readBranch = useRpc(branchReviewRpc);

  const { data: branch } = useQuery(
    branchQuery({ directory, hideWhitespace, ...given }, paths, readBranch),
  );

  const versions = useMemo(() => versionsByPath(paths, diffOf, branch), [paths, diffOf, branch]);

  const threadsIn = useMemo(() => threadsByPath(comments, versions), [comments, versions]);

  const commentsIn = useMemo(
    () => commentsByPath(threadsIn, editing, versions),
    [threadsIn, editing, versions],
  );

  const inOrder = useMemo(
    () =>
      visitable(
        reviewList(comments, diffOf, branch).flatMap((file) => file.comments),
        listed,
      ),
    [comments, diffOf, branch, listed],
  );

  const { onStep, onVisit } = useSteps(inOrder, onOpen);

  useLayoutEffect(() => keys.addSteps(onStep), [keys, onStep]);

  const pending = comments.length > 0;
  const hints = useContext(KeyHintsContext);

  useLayoutEffect(() => {
    hints.having({ comments: pending, threads: false, review: pending });
  }, [hints, pending]);

  const base = branch?.mergeBase;

  const review = useMemo<Review>(
    () => ({
      base,
      commentsIn,
      commentedOn: (path) => paths.includes(path),
      editing,
      revealing,
      onStart: (target, keyed = false) => {
        written.current = "";
        setEditing({ target, id: undefined, where: "line", keyed });
        setRestorable(undefined);
      },
      onEdit: (comment, where, keyed = false) => {
        written.current = comment.body;
        setEditing({ target: comment, id: comment.id, said: comment.body, where, keyed });
      },
      written: () => written.current,
      onWrite: (text) => {
        written.current = text;
      },
      onCancel: () => {
        setEditing(undefined);
      },
      onSave: (text) => {
        const change = editing === undefined ? undefined : saved(comments, editing, text);

        setEditing(undefined);

        if (change !== undefined) {
          onChange(change);
        }
      },
      onDelete: (id) => {
        onVisit(id);
        onChange({ kind: "delete", id });
      },
      onStep,
      onVisit,
      questions,
    }),
    [base, commentsIn, paths, editing, revealing, comments, onChange, onStep, onVisit, questions],
  );

  // The file whose diff has the comment's line, as a group lists it, if one does.
  function listedFile(shown: ShownFile): OpenFile | undefined {
    return listed === undefined ? undefined : openFileOf(shown, listed);
  }

  return (
    <ReviewContext value={review}>
      <View style={{ flex: 1 }}>{children}</View>
      <ReviewBar
        comments={comments}
        onChange={onChange}
        reviewable={false}
        unresolved={0}
        restorable={restorable}
        onRestore={() => {
          if (restorable !== undefined) {
            onChange(restored(comments, restorable));
            setRestorable(undefined);
          }
        }}
        onSent={setRestorable}
        writtenNowhere={writtenNowhere(editing, commentsIn)}
        onDiscardWritten={() => {
          setEditing(undefined);
        }}
        diffOf={diffOf}
        branch={branch}
        onShow={(comment, shown) => {
          const file = listedFile(shown);

          if (file !== undefined) {
            reveal(comment.id, file);
          }
        }}
        canShow={(file) => listedFile(file) !== undefined}
        questions={questions}
        keys={keys}
        {...bar}
      />
    </ReviewContext>
  );
}
