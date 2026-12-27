import type { ReactElement, ReactNode } from "react";
import { useMemo } from "react";

import type { LayoutValues } from "../shared/settings";
import { fontSizes, FontSizesContext } from "./fonts";
import { useCommentTextSize } from "./style-rules";

interface FontSizesProviderProps {
  settings: LayoutValues;
  children: ReactNode;
}

// Gives what's in it the sizes the font size settings set, and the Markdown of comments in it theirs.
export function FontSizesProvider({ settings, children }: FontSizesProviderProps): ReactElement {
  const { panelFontSize, diffFontSize } = settings;

  const sizes = useMemo(
    () => fontSizes({ panelFontSize, diffFontSize }),
    [panelFontSize, diffFontSize],
  );

  useCommentTextSize(sizes);

  return <FontSizesContext value={sizes}>{children}</FontSizesContext>;
}
