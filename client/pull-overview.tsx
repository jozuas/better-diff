import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId, useLayoutEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import type { PullRequest } from "../shared/pull-request";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import type { Controls } from "./actions";
import { Ago } from "./ago-label";
import { RangeBar } from "./commit-bar";
import { useBarStyles } from "./commit-bar-styles";
import { KeyboardFocusContext } from "./focus";
import { overDiffs } from "./focus-stops";
import { Hoverable, TintLayer } from "./hoverable";
import { Changed, Facts } from "./overview-facts";
import type { ChangedProps } from "./overview-facts";
import { OverviewPart } from "./overview-part";
import { linkIn, overDiffsOf, partId, shownPartsOf } from "./overview-parts";
import type { OverDiffs } from "./overview-parts";
import {
  lineSaid,
  messageLabel,
  messagesOf,
  mostMessages,
  othersSaid,
  overviewDescribed,
  overviewLabel,
} from "./overview-said";
import { useOverviewStyles } from "./overview-styles";
import { PartBox } from "./part-box";
import { behindSaid, PullApartContext } from "./pull-apart";
import { PullReadContext, ShowsOverviewContext } from "./pull-context";
import { pullNamed, readingSaid } from "./pull-said";
import { verdictSaid } from "./reviewers";
import { ShowMore } from "./show-more";
import { startOf } from "./thread-said";
import { KeptPlaceContext } from "./web";

interface MessageProps {
  id: string;
  part: number;
  review: PullReview;
  viewer: string;
  controls: Controls;
  theme: PluginTheme;
}

// What a review says of the pull request as a whole, under who submitted it, what it does, and when.
function Message({ id, part, review, viewer, controls, theme }: MessageProps): ReactElement {
  const styles = useOverviewStyles(theme);
  const { who, said } = verdictSaid(review, viewer);

  return (
    <OverviewPart
      id={id}
      part={part}
      label={messageLabel(review)}
      described={startOf(review.body)}
      title={
        <Text style={styles.did}>
          <Text style={styles.author}>{who}</Text>
          {` ${said} \u00B7 `}
          <Ago since={review.submitted} isWithin theme={theme} />
        </Text>
      }
      link={{ href: review.url, label: "Open review on GitHub" }}
      text={review.body}
      controls={controls}
      theme={theme}
    />
  );
}

interface OthersProps {
  overview: string;
  // How many they are.
  others: number;
  // Shows them all, with focus on the first that didn't show.
  onAll: () => void;
  theme: PluginTheme;
}

// What shows the messages that don't show at first, where some don't.
function Others({ overview, others, onAll, theme }: OthersProps): ReactElement | null {
  const label = othersSaid(others);
  const part = mostMessages + 1;
  const styles = useOverviewStyles(theme);

  return label === undefined ? null : (
    <PartBox
      id={partId(overview, part)}
      part={part}
      label="More reviews"
      described={label}
      more={{ label: "Show more", onMore: onAll }}
      link={linkIn(partId(overview, 0))}
      style={styles.part}
    >
      <ShowMore label={label} onMore={onAll} theme={theme} />
    </PartBox>
  );
}

interface MessagesProps extends Pick<OthersProps, "overview" | "theme"> {
  read: Pick<ThreadsRead, "reviews" | "viewer">;
  controls: Controls;
}

// What each review says of the pull request as a whole, where it says something still, the first of
// them until the others are asked for.
function Messages({
  overview,
  read: { reviews, viewer },
  controls,
  theme,
}: MessagesProps): ReactElement {
  const kept = useContext(KeptPlaceContext);
  const focus = useContext(KeyboardFocusContext);
  const [most, setMost] = useState(mostMessages);
  const messages = useMemo(() => messagesOf(reviews), [reviews]);
  const shown = useMemo(() => messages.slice(0, most), [messages, most]);

  useLayoutEffect(
    () => kept.show(overview, shownPartsOf(overview, shown)),
    [kept, overview, shown],
  );

  useLayoutEffect(() => {
    if (most > mostMessages) {
      focus.toBarAt([overDiffs, mostMessages + 1]);
    }
  }, [most, focus]);

  return (
    <>
      {shown.map((review, index) => (
        <Message
          key={review.id}
          id={partId(overview, index + 1)}
          part={index + 1}
          review={review}
          viewer={viewer}
          controls={controls}
          theme={theme}
        />
      ))}
      <Others
        overview={overview}
        others={messages.length - shown.length}
        onAll={() => {
          setMost(Number.POSITIVE_INFINITY);
        }}
        theme={theme}
      />
    </>
  );
}

interface OverviewProps extends ChangedProps {
  pullRequest: PullRequest;
  read: ThreadsRead;
  controls: Controls;
}

// What the pull request of the branch is for, whose it is and what's been said of it, over all its
// diffs: its title, the facts, its description, and each review's message.
function Overview({ pullRequest, read, controls, ...changed }: OverviewProps): ReactElement {
  const { theme } = changed;
  const styles = useOverviewStyles(theme);
  const id = useId();
  const { number, title } = pullNamed(pullRequest, read);

  return (
    <View style={styles.overview}>
      <OverviewPart
        id={partId(id, 0)}
        part={0}
        label={overviewLabel(pullRequest)}
        described={overviewDescribed(pullRequest, read)}
        title={
          <Text selectable style={styles.name}>
            {title} <Text style={styles.number}>{number}</Text>
          </Text>
        }
        link={{ href: read.url, label: "Open pull request on GitHub" }}
        text={read.body}
        controls={controls}
        theme={theme}
      >
        <Facts pullRequest={pullRequest} read={read} {...changed} />
      </OverviewPart>
      <Messages overview={id} read={read} controls={controls} theme={theme} />
    </View>
  );
}

interface ReadingProps extends ChangedProps {
  pullRequest: PullRequest;
}

// Which pull request it is, and how much the branch changes, until the rest is read.
function ReadingPull({ pullRequest, ...changed }: ReadingProps): ReactElement {
  const { theme } = changed;
  const styles = useBarStyles(theme);

  return (
    <View role="group" accessibilityLabel={overviewLabel(pullRequest)} style={styles.bar}>
      <Text style={styles.reading}>{readingSaid(pullRequest)}</Text>
      <Changed {...changed} />
    </View>
  );
}

// Which pull request it is on one line, over files opened on their own, its title cut short for whose it
// is, where it stands, and what's said of its commits that aren't here, while there are some. Pressed, it
// shows the overview.
function OnOneLine({
  pullRequest,
  read,
  theme,
}: Pick<OverviewProps, "pullRequest" | "read" | "theme">): ReactElement {
  const styles = useBarStyles(theme);
  const behind = behindSaid(useContext(PullApartContext));
  const onShow = useContext(ShowsOverviewContext);
  const { name, rest, label } = lineSaid(pullRequest, read);

  return (
    <View role="group" accessibilityLabel={overviewLabel(pullRequest)}>
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.bar, styles.oneLine]}
        onPress={onShow}
      >
        {({ hovered, pressed }) => (
          <>
            <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} />
            <View style={styles.pull}>
              <Text selectable={false} numberOfLines={1} style={[styles.range, styles.cut]}>
                {name}
              </Text>
              <Text selectable={false} style={[styles.range, styles.whole]}>
                {rest}
              </Text>
            </View>
            {behind === undefined ? null : (
              <Text selectable={false} style={styles.behind}>
                {behind}
              </Text>
            )}
          </>
        )}
      </Hoverable>
    </View>
  );
}

interface ReadBarProps extends ChangedProps {
  over: Exclude<OverDiffs, { kind: "nothing" | "reading" }>;
  controls: Controls;
}

function ReadPull({ over, ...shown }: ReadBarProps): ReactElement {
  const { kind, pullRequest, read } = over;

  return kind === "all" ? (
    <Overview pullRequest={pullRequest} read={read} {...shown} />
  ) : (
    <OnOneLine pullRequest={pullRequest} read={read} theme={shown.theme} />
  );
}

interface BranchBarProps extends ChangedProps {
  // What's said of the branch where its pull request isn't known.
  range: string | undefined;
  // Whether it's over a file, or files, opened on their own.
  single: boolean;
  controls: Controls;
}

// Above the diffs of all that the branch checked out adds to its base: the overview of its pull request,
// or over files opened on their own, that on a line, and where it has none on GitHub, or it can't be
// read, which commits they're the files of.
export function BranchBar({
  range,
  single,
  controls,
  ...changed
}: BranchBarProps): ReactElement | null {
  const over = overDiffsOf(useContext(PullReadContext), single);

  if (over.kind === "nothing") {
    return <RangeBar range={range} theme={changed.theme} />;
  }

  return over.kind === "reading" ? (
    <ReadingPull pullRequest={over.pullRequest} {...changed} />
  ) : (
    <ReadPull over={over} controls={controls} {...changed} />
  );
}
