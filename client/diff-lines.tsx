import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Fragment, memo, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { View } from "react-native";

import type { diffRpc } from "../shared/diff";
import type { BarRequests } from "./bar-requests";
import type { TextRange } from "./changed-text";
import { pairingOf } from "./changed-words";
import type { Commenting } from "./commenting";
import type { NumberedFile } from "./comments";
import { useStyles } from "./diff-styles";
import type { Styles } from "./diff-styles";
import { DraggedLines } from "./dragged-lines";
import { hunkSection } from "./find";
import type { FoundLines, FoundRange } from "./find";
import { FindContext } from "./find-store";
import { Block } from "./line-block";
import type { ChangedText, FoundText, IdOf, Selected } from "./line-block";
import type { Cursor } from "./line-cursor";
import { lineKeys, numberLines } from "./lines";
import type { NumberedLine } from "./lines";
import { markedLines } from "./marked-lines";
import type { PointedHunk, PointedLine } from "./pointed";
import { blocksOfRows, rendersBlock } from "./rendering";
import type { LineWindow } from "./rendering";
import type { FoldOver, RunLines } from "./runs";
import { isSelected, lineId, unchangedLineId } from "./selection";
import type { LineRange } from "./selection";
import { rowsOf } from "./side-by-side";
import type { Focus } from "./side-by-side";
import { FoldBar } from "./unchanged-bar";

type Hunk = RpcOutput<typeof diffRpc>["hunks"][number];

// The changed text of a line that has none, the same each time, so a line rendered again with it
// isn't rendered again for it.
const unchanged: readonly TextRange[] = [];

// The partners of lines outside hunks, which are unchanged.
const unpaired: ReadonlyMap<number, number> = new Map();

// What the find bar found in a line it found nothing in, the same each time.
const notFound: readonly FoundRange[] = [];

// What the find bar found in the lines of the section of the file shown at the container, as it
// finds it.
function useFoundLines(container: string, section: number): FoundLines {
  const find = useContext(FindContext);

  return useSyncExternalStore(find.subscribe, () => find.foundIn(container, section));
}

interface LinesProps {
  lines: NumberedLine[];
  // Where in the old version what they're told apart by counts from, as lineKeys has it.
  from?: number;
  idOf: IdOf;
  selected: Selected;
  // Undefined for an inline view.
  focus: Focus | undefined;
  changes: ChangedText;
  found: FoundText;
  // The index of the added line each paired removed line is paired with, by the removed line's.
  partners: ReadonlyMap<number, number>;
  // What shows over some of its rows, by their index, in their order.
  over: ReadonlyMap<number, ReactElement>;
  // The lines of the file's new version to render, of those the view renders a step at a time, or
  // undefined to render them all.
  window?: LineWindow | undefined;
  // Undefined for lines that can't be commented on.
  commenting?: Commenting | undefined;
  styles: Styles;
  theme: PluginTheme;
}

// How many rows of lines the browser renders as one block: it lays out, paints and finds what's under
// the pointer in only the blocks on screen, rather than in all of a file's lines.
const rowsPerBlock = 100;

// Nothing over any row.
const nothingOver: ReadonlyMap<number, ReactElement> = new Map();

// The lines in blocks, one under the other, or side by side, with what shows over some of them between
// blocks, which the one under it is told apart by, as lines show or go above both.
function Lines({
  lines,
  from,
  idOf,
  selected,
  focus,
  changes,
  found,
  partners,
  over,
  window,
  commenting,
  styles,
  theme,
}: LinesProps): ReactElement[] {
  const sideBySide = useMemo(
    () => (focus === undefined ? undefined : { rows: rowsOf(lines, partners), focus }),
    [lines, partners, focus],
  );

  const keys = useMemo(() => lineKeys(lines, from), [lines, from]);
  const rows = sideBySide?.rows.length ?? lines.length;

  return blocksOfRows(rows, rowsPerBlock, [...over.keys()]).map((block) => (
    <Fragment key={over.get(block.start)?.key ?? block.start}>
      {over.get(block.start)}
      <Block
        lines={lines}
        keys={keys}
        sideBySide={sideBySide}
        start={block.start}
        end={block.end}
        rendered={rendersBlock(window, lines, block)}
        idOf={idOf}
        selected={selected}
        changes={changes}
        found={found}
        commenting={commenting}
        styles={styles}
        theme={theme}
      />
    </Fragment>
  ));
}

interface HunkLinesProps {
  hunk: Hunk;
  index: number;
  // The file whose diff they're in, with how the review numbers its lines, or undefined while
  // they can't be commented on, as until that's known.
  file: NumberedFile | undefined;
  container: string;
  // Its lines the page's text selection touches, if any.
  selection: LineRange | undefined;
  // Which of the diff's hunks the pointer is over, and which of the hunk's lines.
  pointed: PointedHunk;
  pointedOver: PointedLine;
  // What asks for focus back in the lines a comment's on, or for a comment on those selected.
  requests: Pick<BarRequests, "enter" | "comment">;
  // Undefined for an inline view.
  focus: Focus | undefined;
  // Scrolls the view to show the line with the id.
  onReveal: (line: string) => void;
  // The diff's.
  theme: PluginTheme;
}

// The hunk's lines, which can be commented on.
function LinesOfHunk({
  hunk,
  index,
  file,
  container,
  selection,
  pointed,
  pointedOver,
  requests,
  focus,
  onReveal,
  theme,
}: HunkLinesProps): ReactElement {
  const styles = useStyles(theme);
  const lines = useMemo(() => numberLines(hunk), [hunk]);
  const kinds = useMemo(() => lines.map(({ kind }) => kind), [lines]);
  const pairing = useMemo(() => pairingOf(lines), [lines]);
  const found = useFoundLines(container, hunkSection(index));
  const marked = useMemo(() => markedLines(), []);

  const commenting = useMemo(
    () =>
      file === undefined
        ? undefined
        : {
            file,
            lines,
            pointed: pointedOver,
            marked,
            onEnter: (entered?: Cursor) => {
              requests.enter(index, entered);
            },
          },
    [file, lines, pointedOver, marked, requests, index],
  );

  return (
    <DraggedLines
      container={container}
      hunk={index}
      kinds={kinds}
      focus={focus}
      pointer={pointed.pointer(index)}
      onReveal={onReveal}
      onComment={() => {
        requests.comment(index, false);
      }}
    >
      <Lines
        lines={lines}
        from={hunk.oldStart}
        idOf={(line, focused) => lineId(container, index, line.index, focused)}
        selected={(line, side) => isSelected(selection, index, line, side)}
        focus={focus}
        changes={(line) => pairing.changes[line] ?? unchanged}
        found={(line) => found.get(line) ?? notFound}
        partners={pairing.partners}
        over={nothingOver}
        commenting={commenting}
        styles={styles}
        theme={theme}
      />
    </DraggedLines>
  );
}

// Rendered again only once what it's rendered with changes, as the text selection reaching into the
// hunk or leaving it does, and not as it changes in other hunks.
export const HunkLines = memo(LinesOfHunk);

interface UnchangedLinesProps {
  // What a run of unchanged lines shows.
  run: RunLines;
  // The path of their file.
  path: string;
  // The id of the file's diff they're in, and the section of it they are.
  container: string;
  section: number;
  // Undefined for an inline view.
  focus: Focus | undefined;
  // The lines of the file's new version to render, while the view renders them a step at a time.
  window?: LineWindow | undefined;
  // Undefined while they can't be commented on, as until it's known how the review numbers them.
  commenting: Commenting | undefined;
  // Shows lines left out.
  onUnfold: (fold: FoldOver) => void;
  style?: StyleProp<ViewStyle>;
  theme: PluginTheme;
}

// Lines of the file outside its hunks, if any show, which can be commented on, and where others are left
// out over them, a bar that shows those. A selection can copy them, but leaves them out of the lines it
// selects.
function LinesOutsideHunks({
  run: { lines, over },
  path,
  container,
  section,
  focus,
  window,
  commenting,
  onUnfold,
  style,
  theme,
}: UnchangedLinesProps): ReactElement | null {
  const styles = useStyles(theme);

  // The same each time, so that their blocks aren't rendered again for them. None of the lines is
  // selected, nor has changed text.
  const idOf = useCallback<IdOf>(
    ({ line }, focused) => unchangedLineId(container, line, focused),
    [container],
  );

  const selected = useCallback(() => false, []);
  const changes = useCallback(() => unchanged, []);
  const foundLines = useFoundLines(container, section);
  const found = useCallback((line: number) => foundLines.get(line) ?? notFound, [foundLines]);

  const bars = new Map(
    over.map((fold): [number, ReactElement] => [
      fold.index,
      <FoldBar
        key={fold.line.oldNumber}
        path={path}
        fold={fold}
        onUnfold={onUnfold}
        theme={theme}
      />,
    ]),
  );

  return lines.length === 0 ? null : (
    <View style={style}>
      <Lines
        lines={lines}
        idOf={idOf}
        selected={selected}
        focus={focus}
        changes={changes}
        found={found}
        partners={unpaired}
        over={bars}
        window={window}
        commenting={commenting}
        styles={styles}
        theme={theme}
      />
    </View>
  );
}

// Rendered again only once what it's rendered with changes.
export const UnchangedLines = memo(LinesOutsideHunks);
