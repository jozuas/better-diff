// The review of the comments pending, as keys anywhere in the panel act on it. Each says whether it
// did anything, as while no comment is pending it can't.
export interface ReviewTargets {
  // Opens the review.
  open: () => boolean;
}

// The review, with what opens it, while something can.
export interface ReviewKeys extends ReviewTargets {
  // Has `open` open the review, until the returned function is called.
  addOpener: (open: () => void) => () => void;
}

export function reviewKeys(): ReviewKeys {
  let opener: (() => void) | undefined;

  return {
    open: () => {
      opener?.();

      return opener !== undefined;
    },
    addOpener: (open) => {
      opener = open;

      return () => {
        if (opener === open) {
          opener = undefined;
        }
      };
    },
  };
}
