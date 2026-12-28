import type { ReactElement } from "react";
import { useContext, useMemo } from "react";

import { ItsFileContext } from "./bar-commands";
import type { ItsFile } from "./bar-commands";
import { LabelRow } from "./diff-label";
import { FileThreads } from "./file-threads";
import { useCollapsedFile } from "./find-page";
import { Hunks } from "./hunks";
import type { HunksProps } from "./hunks";
import { HunksView } from "./hunks-view";
import { labelOf, showsLines } from "./labels";
import { markingText, MarksContext } from "./marks";
import { ModeBar } from "./mode-bar";
import { PullThreadsContext } from "./pull-context";
import { threadsOnFile } from "./pull-threads";
import { scrollToBox } from "./show-box";

export interface DiffBodyProps extends HunksProps {
  // Scrolls the view to show the diff of its file at the index from its start.
  onShowFile: (fileIndex: number) => void;
  // Asks for a collapsed diff's lines.
  onExpand: () => void;
}

// What's shown instead of a diff without lines, if it has none, with a button that shows a
// collapsed one's.
function Label({ diff, onExpand, theme }: Pick<DiffBodyProps, "diff" | "onExpand" | "theme">) {
  const label = labelOf(diff);

  return label === undefined ? null : (
    <LabelRow label={label} diff={diff} onExpand={onExpand} theme={theme} />
  );
}

// The diff's file, as keys act on it from what's under its lines, the same until it's marked otherwise.
function useItsFile({ file, fileIndex, onReviewed }: DiffBodyProps): ItsFile {
  const { marked } = useContext(MarksContext);
  const mark = onReviewed && markingText(marked, file.group, [file.path]);

  return useMemo(() => ({ fileIndex, onReviewed, mark }), [fileIndex, onReviewed, mark]);
}

// What shows over the diff's hunks, if anything: the pull request's threads on its file as a whole.
function useOver(props: DiffBodyProps): ReactElement | null {
  const { diff, file, fileIndex, sideBySide, theme } = props;
  const threads = threadsOnFile(file.path, diff, useContext(PullThreadsContext)?.onFiles);

  return threads.length === 0 ? null : (
    <FileThreads
      key="threads"
      threads={threads}
      fileIndex={fileIndex}
      sideBySide={sideBySide}
      theme={theme}
    />
  );
}

// The diff's hunks, with what shows over them, or that alone, where it has none to show.
function Shown(props: DiffBodyProps): ReactElement | null {
  const { diff, view, scrolls, theme } = props;
  const over = useOver(props);

  if (showsLines(diff)) {
    return <Hunks {...props} over={over} />;
  }

  return over === null ? null : (
    <HunksView
      view={view}
      scrolls={scrolls}
      bars={[]}
      onBox={(shown) => {
        scrollToBox(view, shown, () => props.barsBelow ?? 0);
      }}
      theme={theme}
    >
      {[over]}
    </HunksView>
  );
}

// The diff's mode change, if it has one, above its hunks, or what's shown instead of a diff without
// lines, and under it, for a diff labelled though it's read with its lines, as a rename on its own,
// those of them a comment keeps shown. Over the hunks, or under what's shown instead of them, are the
// pull request's threads on the file as a whole.
export function DiffBody(props: DiffBodyProps): ReactElement {
  const { diff, file, view, fileIndex, onExpand, onReviewed, theme } = props;
  const itsFile = useItsFile(props);

  useCollapsedFile(view, fileIndex, diff.collapsed !== undefined);

  return (
    <ItsFileContext value={itsFile}>
      {diff.mode === undefined ? null : (
        <ModeBar
          mode={diff.mode}
          version={diff.version}
          file={file}
          fileIndex={fileIndex}
          view={view}
          onShow={props.onShowFile}
          onFileRun={props.onFileRun}
          onReviewed={onReviewed}
          controls={props.controls}
          theme={theme}
        />
      )}
      <Label diff={diff} onExpand={onExpand} theme={theme} />
      <Shown {...props} />
    </ItsFileContext>
  );
}
