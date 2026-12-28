import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext } from "react";
import { Text, View } from "react-native";

import { isUnfinished } from "../shared/unfinished";
import { deleteLeft, leftFaces, moveFace } from "./actions";
import { Copying } from "./copying";
import { sendsAlone } from "./going";
import { kindSaid, lateHeading, lateName, leftSaid } from "./left-behind";
import type { LateItem, LeftComment, LeftGroup, LeftItem } from "./left-behind";
import type { ListFocus, ListPlace } from "./list-focus";
import { ListedPending } from "./listed-pending";
import type { ListedPendingProps } from "./listed-pending";
import { useListedStyles } from "./listed-styles";
import type { Questions } from "./questions";
import { ReviewContext } from "./review-context";
import { TabStop } from "./tab-stop";
import { wholeWhere } from "./thread-listing";
import { startOf } from "./thread-said";
import { unfinishedMark } from "./unfinished";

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
  // What a screen reader calls it.
  label: string;
  // What it's marked with, by what it is.
  said?: string;
  // Has it be the review's, where it can.
  onUse?: () => void;
  // What else there is to do with it.
  does?: Pick<ListedPendingProps, "second" | "onSend">;
}

// One of them, whole, with keys and buttons that have it be the review's, where it can, copy it, and delete
// it.
function LeftRow({
  item,
  label,
  said = kindSaid[item.kind],
  onUse,
  does,
  theme,
  ...listed
}: LeftRowProps): ReactElement {
  const styles = useListedStyles(theme);
  const { place, kind, body, onDelete } = item;

  return (
    <Copying text={body}>
      {(isCopied, onCopy) => (
        <ListedPending
          place={place}
          where="review"
          label={label}
          described={startOf(body)}
          {...leftFaces(kind, onCopy, onUse)}
          face={deleteLeft(kind)}
          onShow={undefined}
          onDelete={onDelete}
          theme={theme}
          {...does}
          {...listed}
        >
          <View style={[styles.link, styles.content]}>
            <Text style={styles.quiet}>
              {said}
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

interface LeftCommentRowProps extends ListedProps {
  item: LeftComment;
  label: string;
}

// One that's a comment, with where it is, and keys and buttons that send it to an agent, by itself, where it's
// finished, and have it be on the branch's pull request.
function LeftCommentRow({ item, ...listed }: LeftCommentRowProps): ReactElement {
  const { comment, place, to, onMove } = item;
  const { focus } = listed;
  const review = useContext(ReviewContext);
  const where = wholeWhere({ target: comment, path: comment.path });
  const said = `${kindSaid.comment} on ${where}`;

  return (
    <LeftRow
      item={item}
      said={isUnfinished(comment) ? `${said} \u00B7 ${unfinishedMark}` : said}
      does={{
        second: {
          ...moveFace(to),
          onPress: () => {
            focus.backTo(place);
            onMove();
          },
        },
        onSend: review && sendsAlone(comment, review.onSend),
      }}
      {...listed}
    />
  );
}

interface LateListProps extends ListedProps {
  late: readonly LateItem[];
}

// The messages that came late, as another was the review's by then, any of which can be in its place.
export function LateList({ late, ...listed }: LateListProps): ReactElement | null {
  const styles = useListedStyles(listed.theme);

  return late.length === 0 ? null : (
    <View role="list" accessibilityLabel={lateHeading} style={styles.file}>
      <Text style={styles.path}>{lateHeading}</Text>
      {late.map((item) => (
        <LeftRow
          key={item.place}
          item={item}
          label={lateName}
          onUse={() => {
            item.onUse();
            listed.focus.to("message");
          }}
          {...listed}
        />
      ))}
    </View>
  );
}

interface LeftBehindListProps extends ListedProps {
  groups: readonly LeftGroup[];
}

// The comments, replies and messages written for pull requests whose review this isn't, each under which it's for,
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
          {items.map((item) => {
            const label = leftSaid(item, number);

            return item.kind === "comment" ? (
              <LeftCommentRow key={item.place} item={item} label={label} {...listed} />
            ) : (
              <LeftRow key={item.place} item={item} label={label} {...listed} />
            );
          })}
        </View>
      ))}
    </>
  );
}
