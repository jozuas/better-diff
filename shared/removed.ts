// Where the nth of the lines removed one after another comes among a version's lines, by their numbers,
// from the one before them, which has the number `after`: between that and the one after them, each
// after the ones removed before it, and in the first half of that, the quarter it starts with but for
// itself, which leaves room before the first of them.
export function placeRemoved(after: number, nth: number): number {
  return after + 0.5 - 0.5 / (nth + 1);
}
