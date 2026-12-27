import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import { copyFace, deleteLeft } from "./actions";
import { Copying } from "./copying";
import { kindSaid, leftSaid } from "./left-behind";
import type { LeftGroup, LeftItem } from "./left-behind";
import type { ListFocus, ListPlace } from "./list-focus";
import { ListedPending } from "./listed-pending";
import { useListedStyles } from "./listed-styles";
import type { Questions } from "./questions";
import { TabStop } from "./tab-stop";
import { startOf } from "./thread-said";

interface ListedProps {
  // The places in the review after its message, in their order, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  questions: Questions;
  // Discards the review, once confirmed.
  onDiscard: () => void;
  theme: PluginTheme;
}

interface LeftRowProps extends ListedProps {
  item: LeftItem;
  number: string;
}

// One of them, whole, with keys and buttons that copy it, and delete it.
function LeftRow({ item, number, theme, ...listed }: LeftRowProps): ReactElement {
  const styles = useListedStyles(theme);
  const { place, kind, body, onDelete } = item;

  return (
    <Copying text={body}>
      {(isCopied, onCopy) => (
        <ListedPending
          place={place}
          where="review"
          label={leftSaid(item, number)}
          described={startOf(body)}
          first={copyFace(kind)}
          face={deleteLeft(kind)}
          onShow={undefined}
          onFirst={onCopy}
          onDelete={onDelete}
          theme={theme}
          {...listed}
        >
          <View style={[styles.link, styles.content]}>
            <Text style={styles.quiet}>
              {kindSaid[kind]}
              <Text accessibilityLiveRegion="polite">{isCopied ? " · Copied" : ""}</Text>
            </Text>
            <Text selectable style={styles.body}>
              {body}
            </Text>
          </View>
        </ListedPending>
      )}
    </Copying>
  );
}

interface LeftBehindListProps extends ListedProps {
  groups: readonly LeftGroup[];
}

// The replies and messages written for pull requests whose review this isn't, each under which it's for,
// with a link to that.
export function LeftBehindList({ groups, ...listed }: LeftBehindListProps): ReactElement {
  const styles = useListedStyles(listed.theme);

  return (
    <>
      {groups.map(({ number, heading, page, items }) => (
        <View key={number} role="list" accessibilityLabel={heading} style={styles.file}>
          <View style={styles.heading}>
            <Text style={styles.path}>{heading}</Text>
            {page === undefined ? null : (
              <TabStop does="Open on GitHub">
                <ExternalLink href={page} accessibilityLabel={`Open #${number} on GitHub`}>
                  <Text style={styles.quiet}>GitHub</Text>
                </ExternalLink>
              </TabStop>
            )}
          </View>
          {items.map((item) => (
            <LeftRow key={item.place} item={item} number={number} {...listed} />
          ))}
        </View>
      ))}
    </>
  );
}
