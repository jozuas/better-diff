import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode } from "react";
import { useContext, useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";

import { useCommentStyles } from "./comment-styles";
import { partsOf } from "./details";
import { foldKey, FoldsContext, foldStore, isUnfolded } from "./folds";
import type { Fold } from "./folds";
import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { withoutImages, withOtherTags } from "./markdown";
import { commentTextMark } from "./style-rules";
import { withSuggestions } from "./suggestions";

interface SummaryProps {
  summary: string;
  unfolded: boolean;
  onPress: () => void;
  theme: PluginTheme;
}

// What something's folded to, which unfolds it once pressed, and folds it.
function Summary({ summary, unfolded, onPress, theme }: SummaryProps): ReactElement {
  const styles = useCommentStyles(theme);
  const { buttonIcon } = useContext(FontSizesContext);
  const chevron = unfolded ? "ChevronDown" : "ChevronRight";

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={summary}
      aria-expanded={unfolded}
      style={styles.summary}
      onPress={onPress}
    >
      {({ hovered }) => (
        <View style={[styles.summaryRow, hovered && styles.hovered]}>
          <Icon name={chevron} size={buttonIcon} color={theme.colors.foregroundMuted} />
          <Text selectable={false} style={styles.summaryText}>
            {summary}
          </Text>
        </View>
      )}
    </Hoverable>
  );
}

interface FoldedProps extends Pick<SummaryProps, "summary" | "theme"> {
  fold: Fold;
  children: ReactNode;
}

// What a comment has folded, unfolded or not at first, and then as it's last been, by a press, or with
// what else is folded around it, by a key.
function Folded({ fold, summary, children, theme }: FoldedProps): ReactElement {
  const styles = useCommentStyles(theme);
  const own = useMemo(() => foldStore(), []);
  const { subscribe, turned, onTurn } = useContext(FoldsContext) ?? own;
  const unfolded = useSyncExternalStore(subscribe, () => isUnfolded(fold, turned()));

  return (
    <View style={styles.details}>
      <Summary
        summary={summary}
        unfolded={unfolded}
        onPress={() => {
          onTurn(fold);
        }}
        theme={theme}
      />
      {unfolded ? <View style={styles.inDetails}>{children}</View> : null}
    </View>
  );
}

interface CommentTextProps {
  // What tells it apart from the other texts whose folds keys turn with its own.
  id?: string;
  // As it's written, in Markdown.
  children: string;
  // The lines that a change suggested in it replaces, where they're known.
  replaced?: readonly string[] | undefined;
  theme: PluginTheme;
}

// What's written of a pull request, or to be, as Paseo's Markdown shows it, in the size of comments: its
// images as links to them, as one shown would tell whoever wrote it who's reading it, changes suggested in it
// as diffs, and what it has folded, folded.
export function CommentText({
  id = "",
  children,
  replaced,
  theme,
}: CommentTextProps): ReactElement {
  const styles = useCommentStyles(theme);

  return (
    <View dataSet={commentTextMark} style={styles.text}>
      {partsOf(children).map((part) =>
        "text" in part ? (
          <Markdown key={part.at}>
            {withoutImages(withOtherTags(withSuggestions(part.text, replaced)))}
          </Markdown>
        ) : (
          <Folded
            key={part.at}
            fold={{ key: foldKey(id, part.at), isOpen: part.details.isOpen }}
            summary={part.details.summary}
            theme={theme}
          >
            <CommentText id={foldKey(id, part.at)} replaced={replaced} theme={theme}>
              {part.details.body}
            </CommentText>
          </Folded>
        ),
      )}
    </View>
  );
}
