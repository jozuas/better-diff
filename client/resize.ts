// The file list's width before it's resized.
export const defaultWidth = 280;

// The narrowest the file list gets, and the narrowest it leaves the diff beside it.
const narrowest = { fileList: 160, diff: 240 };

// The width the file list gets for the width wanted, in a panel of the width: no narrower than its
// narrowest, nor so wide it leaves the diff narrower than its own, unless the panel is too narrow
// for both.
export function fileListWidth(wanted: number, panel: number): number {
  return Math.max(narrowest.fileList, Math.min(wanted, panel - narrowest.diff));
}

// The shortest the commits' pane gets at most, and the shortest it leaves the files above it.
const shortest = { commits: 80, files: 80 };

// The height the commits' pane gets at most for the height wanted, with the room under the filter
// that it and the files above it share: no shorter than its shortest, nor so tall it leaves the
// files shorter than theirs, unless there's too little room for both.
export function commitsHeight(wanted: number, room: number): number {
  return Math.max(shortest.commits, Math.min(wanted, room - shortest.files));
}

// Where on the page a drag of a separator started, along the way it's dragged, and the size then of
// what it resizes.
export interface DragStart {
  at: number;
  size: number;
}

// Which way what a separator resizes grows: as the separator moves along the page, as the file list
// left of its separator does as it moves right, or back, as the commits' pane below its separator
// does as it moves up.
export type Grows = "along" | "back";

// The size wanted as a drag reaches `at` on the page: the size at its start and how far it's gone,
// the way what's resized grows, or the size as it is without a drag.
export function draggedSize(
  start: DragStart | null,
  size: number,
  at: number,
  grows: Grows,
): number {
  if (start === null) {
    return size;
  }

  const gone = at - start.at;

  return grows === "along" ? start.size + gone : start.size - gone;
}
