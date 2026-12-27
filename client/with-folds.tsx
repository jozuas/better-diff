import type { ReactElement, ReactNode } from "react";
import { useMemo, useSyncExternalStore } from "react";

import { foldedNow, FoldsContext, foldStore } from "./folds";
import type { Fold, FoldedNow } from "./folds";

// What's folded in the texts, as it is now, and what unfolds all of it, and folds what that did, which says
// whether there was any to.
export interface FoldedTexts extends FoldedNow {
  onUnfold: () => void;
  onFoldBack: () => boolean;
}

interface WithFoldsProps {
  // All that's folded in them.
  all: readonly Fold[];
  children: (folding: FoldedTexts) => ReactNode;
}

// Around what shows texts written on GitHub, whose keys unfold what's folded in them.
export function WithFolds({ all, children }: WithFoldsProps): ReactElement {
  const folds = useMemo(() => foldStore(), []);
  const turned = useSyncExternalStore(folds.subscribe, folds.turned);

  return (
    <FoldsContext value={folds}>
      {children({
        ...foldedNow(all, turned),
        onUnfold: () => {
          folds.onUnfold(all);
        },
        onFoldBack: () => folds.onFoldBack(all),
      })}
    </FoldsContext>
  );
}
