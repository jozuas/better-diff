import { createContext } from "react";

import type { PullThread } from "../shared/pull-threads";
import { partsOf } from "./details";

// Something folded in a text on GitHub: what tells it apart from the others in what shows the text, and
// whether it's unfolded as it's written.
export interface Fold {
  key: string;
  isOpen: boolean;
}

// What tells apart what's folded there in the text, or in what's folded in it, with that key.
export function foldKey(text: string, at: number): string {
  return `${text}/${at}`;
}

// All that's folded in the text with the key, written as Markdown, and in what's folded in it.
export function foldsIn(text: string, markdown: string): Fold[] {
  return partsOf(markdown).flatMap((part) => {
    if ("text" in part) {
      return [];
    }

    const { isOpen, body } = part.details;
    const key = foldKey(text, part.at);

    return [[{ key, isOpen }], foldsIn(key, body)].flat();
  });
}

// The same in what a thread's comments say, each by its ID, but for those GitHub hides.
export function foldsOf({ comments }: Pick<PullThread, "comments">): Fold[] {
  return comments.flatMap(({ id, body, hidden }) => (hidden === null ? foldsIn(id, body) : []));
}

// The keys of what's been unfolded since, or folded, other than as it's written.
export type Turned = ReadonlySet<string>;

export function isUnfolded({ key, isOpen }: Fold, turned: Turned): boolean {
  return turned.has(key) !== isOpen;
}

// Whether it's been unfolded since, where it isn't as it's written.
function isUnfoldedSince({ key, isOpen }: Fold, turned: Turned): boolean {
  return !isOpen && turned.has(key);
}

// Of what's folded in a text, whether any of it's folded now, and whether any's been unfolded that
// isn't as it's written.
export interface FoldedNow {
  hasFolded: boolean;
  hasUnfolded: boolean;
}

export function foldedNow(all: readonly Fold[], turned: Turned): FoldedNow {
  return {
    hasFolded: all.some((fold) => !isUnfolded(fold, turned)),
    hasUnfolded: all.some((fold) => isUnfoldedSince(fold, turned)),
  };
}

// What's folded in what a thread says, or a part of an overview, as it's been turned since.
export interface Folds {
  // The same until that changes.
  turned: () => Turned;
  // Unfolds what's folded, or folds what's unfolded.
  onTurn: (fold: Fold) => void;
  // Unfolds all of those.
  onUnfold: (all: readonly Fold[]) => void;
  // Folds those of them unfolded since that aren't as they're written, and says whether there were any.
  onFoldBack: (all: readonly Fold[]) => boolean;
  // Calls the listener each time what's been turned changes, until the returned function is called.
  subscribe: (listener: () => void) => () => void;
}

export function foldStore(): Folds {
  let turned: Turned = new Set();
  const listeners = new Set<() => void>();

  function turn(folds: readonly Fold[]): void {
    const before = turned;
    const keys = folds.map(({ key }) => key);

    if (keys.length > 0) {
      turned = new Set([
        ...[...before].filter((key) => !keys.includes(key)),
        ...keys.filter((key) => !before.has(key)),
      ]);

      for (const listener of listeners) {
        listener();
      }
    }
  }

  return {
    turned: () => turned,
    onTurn: (fold) => {
      turn([fold]);
    },
    onUnfold: (all) => {
      turn(all.filter((fold) => !isUnfolded(fold, turned)));
    },
    onFoldBack: (all) => {
      const unfolded = all.filter((fold) => isUnfoldedSince(fold, turned));

      turn(unfolded);

      return unfolded.length > 0;
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Of what shows the text around it, where keys unfold it too.
export const FoldsContext = createContext<Folds | undefined>(undefined);

// How a part of an overview shows its text: whether it shows only its start, whether that isn't all of
// it, and what's folded in it.
interface PartFolded extends FoldedNow {
  isStart: boolean;
  isLong: boolean;
}

// What E does to it, if anything: shows more of it, all of it and what's folded in it, or less, and where
// it could do either, what it didn't do last.
export function nextFold({
  isStart,
  isLong,
  hasFolded,
  hasUnfolded,
}: PartFolded): "more" | "less" | undefined {
  const more = hasFolded || (isLong && isStart);
  const less = hasUnfolded || (isLong && !isStart);

  if (more && less) {
    return isStart ? "more" : "less";
  }

  if (more) {
    return "more";
  }

  return less ? "less" : undefined;
}
