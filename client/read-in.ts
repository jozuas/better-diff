// How long a question shows before what answers it can, in milliseconds, so that a press meant for what
// was there before it, as the second of two quick ones, doesn't.
export const readIn = 400;

// Tells presses of keys that act that are late: meant for what had focus before, as what has it now is
// something else, or has changed, though no key made it so, and hasn't shown for long enough to be read.
export interface LatePresses {
  // Tells that what has focus is something else now, or has changed: not while an action runs, as that
  // may have made it so.
  changed: () => void;
  // Whether what's pressed now is late. The pointer never is, as it presses what it's on.
  isLate: () => boolean;
}

export function latePresses(isKeyed: () => boolean, isBusy: () => boolean): LatePresses {
  let since = Number.NEGATIVE_INFINITY;

  return {
    changed: () => {
      if (!isBusy()) {
        since = Date.now();
      }
    },
    isLate: () => isKeyed() && Date.now() - since < readIn,
  };
}
