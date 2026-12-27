import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";

import type { Controls } from "./actions";
import { FoldedText } from "./folded-text";
import { GitHubLink } from "./github-link";
import { linkIn } from "./overview-parts";
import { useOverviewStyles } from "./overview-styles";
import { PartBox } from "./part-box";
import type { More } from "./part-box";
import { ShowMore } from "./show-more";
import { KeptPlaceContext, scrollIntoView } from "./web";

interface Folding {
  folded: boolean;
  // Hears whether the start of the text isn't all of it.
  onLong: (isLong: boolean) => void;
  // What shows all of it, or only its start, where that isn't all.
  more: More | undefined;
}

// Whether the text of the part with the ID shows whole, or only its start, as it does at first. Once
// it's folded again, the view scrolls back to the part, where it was scrolled past its start.
function useFolding(id: string): Folding {
  const [isLong, setIsLong] = useState(false);
  const [folded, setFolded] = useState(true);
  const wasFolded = useRef(true);

  useLayoutEffect(() => {
    if (folded && !wasFolded.current) {
      scrollIntoView(id);
    }

    wasFolded.current = folded;
  }, [folded, id]);

  return {
    folded,
    onLong: setIsLong,
    more: isLong
      ? {
          label: folded ? "Show more" : "Show less",
          onMore: () => {
            setFolded(!folded);
          },
        }
      : undefined,
  };
}

// Has the view keep what's at its top in place each time the caller renders.
function useSettled(controls: Controls): void {
  const kept = useContext(KeptPlaceContext);

  useLayoutEffect(() => {
    kept.settle(controls.state().busy);
  });
}

interface OverviewPartProps {
  id: string;
  // Its index among the overview's parts.
  part: number;
  label: string;
  // What's in its first row, before the link to it on GitHub, and what's under that.
  title: ReactNode;
  children?: ReactNode;
  link: { href: string; label: string };
  // As Markdown.
  text: string;
  controls: Controls;
  theme: PluginTheme;
}

// A part of a pull request's overview that someone wrote on GitHub, with the start of its text, or all
// of it, if it has any. What the view shows at its top stays there as the part gets taller, or shorter.
export function OverviewPart({
  id,
  part,
  label,
  title,
  children,
  link,
  text,
  controls,
  theme,
}: OverviewPartProps): ReactElement {
  const styles = useOverviewStyles(theme);
  const { folded, onLong, more } = useFolding(id);

  useSettled(controls);

  return (
    <PartBox id={id} part={part} label={label} more={more} link={linkIn(id)} theme={theme}>
      <View style={styles.title}>
        {title}
        <GitHubLink id={linkIn(id)} {...link} theme={theme} />
      </View>
      {children}
      {text.trim() === "" ? null : (
        <FoldedText text={text} folded={folded} onLong={onLong} theme={theme} />
      )}
      {more === undefined ? null : <ShowMore {...more} theme={theme} />}
    </PartBox>
  );
}
