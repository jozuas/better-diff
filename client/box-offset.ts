// How far below the bars stuck at a view's top what's taller than the view shows from, so that the
// ring around it does too.
const ringRoom = 4;

// The heights that say where in a view a box under a line of a diff shows: of the view, of the bars
// stuck at its top, of what's between the top of the box's line and the box, and of the box.
interface BoxRoom {
  room: number;
  bars: number;
  above: number;
  height: number;
}

// How far below the view's top the box's shows: with its line in the middle of what's below the bars,
// where both fit, and else with the line right under the bars, or without it, where that would leave
// the box less than half of what's below them.
export function boxOffset({ room, bars, above, height }: BoxRoom): number {
  const rest = room - bars;
  const isFar = above + height > rest && above > rest / 2;
  const before = isFar ? 0 : above;

  return bars + before + Math.max(ringRoom, (rest - before - height) / 2);
}

// How far below the view's top a box that shows `top` below it is to show, all of it, moved no further
// than that takes: whole, and the ring around it, or where it's taller than what's below the bars, from
// its top.
export function wholeOffset({
  room,
  bars,
  top,
  height,
}: Omit<BoxRoom, "above"> & { top: number }): number {
  return Math.max(bars + ringRoom, Math.min(top, room - ringRoom - height));
}
