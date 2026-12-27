import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode } from "react";
import { useContext, useState } from "react";
import { Text, View } from "react-native";

import { useCommentStyles } from "./comment-styles";
import { partsOf } from "./details";
import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { withoutImages, withOtherTags } from "./markdown";
import { commentTextMark } from "./style-rules";

interface SummaryProps {
  summary: string;
  isUnfolded: boolean;
  onPress: () => void;
  theme: PluginTheme;
}

// What something's folded to, which unfolds it once pressed, and folds it.
function Summary({ summary, isUnfolded, onPress, theme }: SummaryProps): ReactElement {
  const styles = useCommentStyles(theme);
  const { buttonIcon } = useContext(FontSizesContext);
  const chevron = isUnfolded ? "ChevronDown" : "ChevronRight";

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={summary}
      aria-expanded={isUnfolded}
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

interface FoldedProps extends Pick<SummaryProps, "summary" | "isUnfolded" | "theme"> {
  children: ReactNode;
}

// What a comment has folded, unfolded or not at first, and then as it's last been.
function Folded({ summary, isUnfolded, children, theme }: FoldedProps): ReactElement {
  const styles = useCommentStyles(theme);
  const [chosen, setChosen] = useState<boolean>();
  const unfolded = chosen ?? isUnfolded;

  return (
    <View style={styles.details}>
      <Summary
        summary={summary}
        isUnfolded={unfolded}
        onPress={() => {
          setChosen(!unfolded);
        }}
        theme={theme}
      />
      {unfolded ? <View style={styles.inDetails}>{children}</View> : null}
    </View>
  );
}

interface CommentTextProps {
  // As it's written, in Markdown.
  children: string;
  theme: PluginTheme;
}

// What's written of a pull request, or to be, as Paseo's Markdown shows it, in the size of comments: its
// images as links to them, as one shown would tell whoever wrote it who's reading it, and what it has
// folded, folded.
export function CommentText({ children, theme }: CommentTextProps): ReactElement {
  const styles = useCommentStyles(theme);

  return (
    <View dataSet={commentTextMark} style={styles.text}>
      {partsOf(children).map((part) =>
        "text" in part ? (
          <Markdown key={part.at}>{withoutImages(withOtherTags(part.text))}</Markdown>
        ) : (
          <Folded
            key={part.at}
            summary={part.details.summary}
            isUnfolded={part.details.isOpen}
            theme={theme}
          >
            <CommentText theme={theme}>{part.details.body}</CommentText>
          </Folded>
        ),
      )}
    </View>
  );
}
