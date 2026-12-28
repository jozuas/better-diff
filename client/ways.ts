// A way keys move focus on from somewhere: to what's after it, 1, or to what's before it, -1.
export type Way = 1 | -1;

const ways: readonly Way[] = [1, -1];

// The ways that lead somewhere.
export function waysThat(lead: (way: Way) => boolean): readonly Way[] {
  return ways.filter(lead);
}
