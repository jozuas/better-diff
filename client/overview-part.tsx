import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";

import type { Controls } from "./actions";
import { focusAround } from "./focus-return";
import { FoldedText } from "./folded-text";
import { foldsIn, nextFold } from "./folds";
import { GitHubLink } from "./github-link";
import { linkIn } from "./overview-parts";
import { useOverviewStyles } from "./overview-styles";
import { PartBox } from "./part-box";
import type { More } from "./part-box";
import { ShowMore } from "./show-more";
import { KeptPlaceContext, scrollIntoView } from "./web";
import { WithFolds } from "./with-folds";
import type { FoldedTexts } from "./with-folds";

interface Shortening {
  folded: boolean;
  // Hears whether the start of the text isn't all of it.
  onLong: (isLong: boolean) => void;
  // What shows all of it, with what's folded in it, or only its start, with that folded again, where
  // there's more to show, or less, and the same where its start isn't all, which a button does too.
  more: More | undefined;
  button: More | undefined;
}

const labels = { more: "Show more", less: "Show less" } as const;

// Whether the text of the part with the ID shows whole, or only its start, as it does at first. Once
// it's folded again, the view scrolls back to the part, where it was scrolled past its start.
function useShortening(
  id: string,
  { hasFolded, hasUnfolded, onUnfold, onFoldBack }: FoldedTexts,
): Shortening {
  const [isLong, setIsLong] = useState(false);
  const [folded, setFolded] = useState(true);
  const wasFolded = useRef(true);

  useLayoutEffect(() => {
    if (folded && !wasFolded.current) {
      scrollIntoView(id);
    }

    wasFolded.current = folded;
  }, [folded, id]);

  const next = nextFold({ isStart: folded, isLong, hasFolded, hasUnfolded });
  const turns = { more: onUnfold, less: onFoldBack };

  const more = next && {
    label: labels[next],
    onMore: () => {
      setFolded(next === "less");
      turns[next]();
    },
  };

  return { folded, onLong: setIsLong, more, button: isLong ? more : undefined };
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
  described: string;
  // What's in its first row, before the link to it on GitHub, and what's under that.
  title: ReactNode;
  children?: ReactNode;
  link: { href: string; label: string };
  // As Markdown.
  text: string;
  controls: Controls;
  theme: PluginTheme;
}

interface PartShownProps extends OverviewPartProps {
  folding: FoldedTexts;
}

// The part, with what's folded in its text as it is now.
function PartShown({
  id,
  part,
  label,
  described,
  title,
  children,
  link,
  text,
  controls,
  folding,
  theme,
}: PartShownProps): ReactElement {
  const styles = useOverviewStyles(theme);
  const { folded, onLong, more, button } = useShortening(id, folding);

  useSettled(controls);

  return (
    <PartBox
      id={id}
      part={part}
      label={label}
      described={described}
      more={more}
      link={linkIn(id)}
      style={styles.part}
    >
      <View style={styles.title}>
        {title}
        <GitHubLink id={linkIn(id)} {...link} theme={theme} />
      </View>
      {children}
      {text.trim() === "" ? null : (
        <FoldedText text={text} folded={folded} onLong={onLong} theme={theme} />
      )}
      {button === undefined ? null : (
        <ShowMore
          label={button.label}
          onMore={() => {
            focusAround();
            button.onMore();
          }}
          theme={theme}
        />
      )}
    </PartBox>
  );
}

// A part of a pull request's overview that someone wrote on GitHub, with the start of its text, or all
// of it, if it has any. What the view shows at its top stays there as the part gets taller, or shorter.
export function OverviewPart(props: OverviewPartProps): ReactElement {
  const { text } = props;
  const all = useMemo(() => foldsIn("", text), [text]);

  return <WithFolds all={all}>{(folding) => <PartShown {...props} folding={folding} />}</WithFolds>;
}
