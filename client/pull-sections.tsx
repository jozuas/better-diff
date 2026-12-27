import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, ReactNode } from "react";
import { useMemo } from "react";
import { Text, View } from "react-native";

import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import type { PullSection, SectionName } from "./groups";
import type { ListPlace } from "./list-focus";
import { ListedThreadItem, RepliesPending } from "./listed-thread";
import type { ListingProps } from "./listed-thread";
import type { PullThreads } from "./pull-context";
import { PullHeading } from "./pull-heading";
import type { PullMoving } from "./pull-moving";
import { ReviewRow } from "./pull-reviews";
import type { Folding } from "./pull-reviews";
import { usePullStyles } from "./pull-styles";
import { threadKey, unresolvedOf } from "./pull-threads";
import { SendUnresolved } from "./send-buttons";
import { freshIn } from "./thread-news";
import { sectionHeading, threadSections, threadsShown } from "./thread-sections";
import type { PullListed } from "./thread-sections";

// Which sections are collapsed, and what collapses one, or expands it.
export interface Collapsing {
  collapsed: readonly SectionName[];
  onToggle: (section: SectionName) => void;
}

interface SectionProps extends Collapsing {
  section: PullSection;
  count: number;
  // How many of them its heading says there's something new in.
  fresh?: number;
  moving: PullMoving;
  theme: PluginTheme;
  children: ReactNode;
}

// What a section lists, under its heading, while it lists anything.
function Section({
  section,
  count,
  fresh,
  collapsed,
  onToggle,
  moving,
  theme,
  children,
}: SectionProps): ReactElement | null {
  const heading = sectionHeading(section, count, fresh);

  return count === 0 ? null : (
    <>
      <PullHeading
        section={section}
        heading={heading}
        expanded={!collapsed.includes(section)}
        onToggle={() => {
          onToggle(section);
        }}
        moving={moving}
        theme={theme}
      />
      <View role="list" accessibilityLabel={heading}>
        {children}
      </View>
    </>
  );
}

// What the tab calls the replies to threads the pull request no longer has.
const gone = "Its thread is gone";

type StraysProps = Omit<ListingProps, "threads"> & {
  strays: PullListed["strays"];
  order: readonly ListPlace[];
};

// The replies pending to threads the pull request no longer has, which can still be edited and
// deleted, which has focus go on to where it last was in the tab.
function Strays({ strays, theme, ...props }: StraysProps): ReactElement | null {
  const styles = usePullStyles(theme);

  return strays.length === 0 ? null : (
    <View role="list" accessibilityLabel={gone}>
      <Text style={styles.instead}>{gone}</Text>
      {strays.map((thread) => (
        <RepliesPending
          key={thread}
          thread={thread}
          onShowReply={undefined}
          onThread={props.moving.focus.toLast}
          theme={theme}
          {...props}
        />
      ))}
    </View>
  );
}

interface ReviewsProps extends Collapsing, Folding {
  reviews: readonly PullReview[];
  viewer: string;
  moving: PullMoving;
  theme: PluginTheme;
}

// The reviewers' reviews, one each.
function Reviews({ reviews, viewer, unfolded, onFold, ...section }: ReviewsProps): ReactElement {
  const { collapsed, moving, theme } = section;

  return (
    <Section section="reviews" count={reviews.length} {...section}>
      {collapsed.includes("reviews")
        ? null
        : reviews.map((review) => (
            <ReviewRow
              key={review.id}
              review={review}
              viewer={viewer}
              unfolded={unfolded}
              onFold={onFold}
              moving={moving}
              theme={theme}
            />
          ))}
    </Section>
  );
}

interface PullSectionsProps extends Omit<ListingProps, "threads">, Collapsing, Folding {
  threads: PullThreads;
  read: ThreadsRead;
  listed: PullListed;
  // The reviews to list, a reviewer's each.
  reviews: readonly PullReview[];
  // The threads there's something new in, by their IDs.
  news: ReadonlySet<string>;
  // The places keys move focus through, as they show.
  order: readonly ListPlace[];
}

// The reviews of the pull request, and its threads, by whose turn each is, with what sends those that
// aren't resolved to an agent.
export function PullSections({
  threads: { listed: all, onShow, onReach, onResolve },
  read,
  reviews,
  news,
  listed: { sections, strays },
  collapsed,
  onToggle,
  unfolded,
  onFold,
  order,
  ...listing
}: PullSectionsProps): ReactElement {
  const { moving, theme, replies } = listing;
  const styles = usePullStyles(theme);
  const { viewer } = read;
  const shared = { collapsed, onToggle, moving, theme };

  const threads = useMemo(() => ({ onShow, onReach, onResolve }), [onShow, onReach, onResolve]);

  return (
    <>
      <Reviews reviews={reviews} viewer={viewer} unfolded={unfolded} onFold={onFold} {...shared} />
      {all.length === 0 ? <Text style={styles.instead}>No review threads yet</Text> : null}
      {unresolvedOf(all).length === 0 ? null : (
        <View style={styles.actions}>
          <SendUnresolved isOwn={read.isOwn} theme={theme} />
        </View>
      )}
      {threadSections.map((section) => (
        <Section
          key={section}
          section={section}
          count={sections[section].length}
          fresh={freshIn(section, sections[section], news)}
          {...shared}
        >
          {threadsShown(sections[section], collapsed.includes(section), replies).map((each) => (
            <ListedThreadItem
              key={each.thread.id}
              listed={each}
              section={section}
              viewer={viewer}
              isNew={news.has(each.thread.id)}
              isUnfolded={unfolded.has(threadKey(each.thread))}
              onFold={onFold}
              threads={threads}
              order={order}
              {...listing}
            />
          ))}
        </Section>
      ))}
      <Strays strays={strays} order={order} {...listing} />
    </>
  );
}
