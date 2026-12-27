import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useContext, useId } from "react";
import { Text, View } from "react-native";

import type { PullReview } from "../shared/pull-threads";
import { Ago } from "./ago-label";
import { CommentText } from "./comment-text";
import { followLink } from "./follow-link";
import { GitHubLink } from "./github-link";
import { pullHintsIn } from "./pull-hints";
import type { PullMoving } from "./pull-moving";
import { PullRow } from "./pull-row";
import { usePullStyles } from "./pull-styles";
import { reviewShown } from "./reviewers";
import { RowEndContext } from "./row-end";
import { pullItemCommand } from "./thread-keys";
import { authorOf } from "./thread-said";
import type { PullPlace } from "./thread-sections";
import { onMac } from "./web";

// What rows of the pull request's tab are unfolded, and what folds one, or unfolds it.
export interface Folding {
  unfolded: ReadonlySet<PullPlace>;
  onFold: (place: PullPlace, isFolded: boolean) => void;
}

interface VerdictProps extends Pick<ReturnType<typeof reviewShown>, "who" | "said"> {
  since: number;
  theme: PluginTheme;
}

// Who reviewed the pull request, what they did, and how long ago.
function Verdict({ who, said, since, theme }: VerdictProps): ReactElement {
  const styles = usePullStyles(theme);
  const taken = useContext(RowEndContext);

  return (
    <View style={[styles.verdict, { marginRight: taken }]}>
      <Text numberOfLines={1} selectable={false} style={styles.reviewer}>
        {who}
      </Text>
      <Text numberOfLines={1} selectable={false} style={styles.said}>
        {said} · <Ago since={since} isWithin theme={theme} />
      </Text>
    </View>
  );
}

interface ReviewRowProps extends Folding {
  review: PullReview;
  viewer: string;
  moving: PullMoving;
  theme: PluginTheme;
}

// What a reviewer's review says of the pull request, and how it starts, or once it's unfolded, all of its
// message.
export function ReviewRow({
  review,
  viewer,
  unfolded,
  onFold,
  moving: { focus, movesFrom, leadsFrom },
  theme,
}: ReviewRowProps): ReactElement {
  const styles = usePullStyles(theme);
  const link = useId();
  const place = `review:${review.id}` as const;
  const shown = reviewShown(review, viewer, unfolded.has(place));

  return (
    <PullRow
      label={`Review by ${authorOf(review)}`}
      says={shown.says}
      place={place}
      keys="pullItem"
      onCommand={(command) => {
        pullItemCommand(command, {
          ...movesFrom(place),
          onFold: (isFolded) => {
            onFold(place, isFolded);
          },
          onGitHub: () => {
            followLink(link);
          },
        });

        return true;
      }}
      hints={() =>
        pullHintsIn.item({ unfolded: shown.unfolded, onGitHub: true, ...leadsFrom(place) }, onMac())
      }
      focus={focus}
      current={false}
      unfolded={shown.unfolded}
      onPress={() => {
        onFold(place, unfolded.has(place));
      }}
      buttons={
        <GitHubLink id={link} href={review.url} label="Open review on GitHub" bare theme={theme} />
      }
      under={
        shown.unfolded === true ? (
          <View style={styles.unfolded}>
            <CommentText theme={theme}>{review.body}</CommentText>
          </View>
        ) : null
      }
      theme={theme}
    >
      <Verdict who={shown.who} said={shown.said} since={review.submitted} theme={theme} />
      {shown.unfolded === false ? (
        <Text numberOfLines={2} selectable={false} style={styles.body}>
          {shown.start}
        </Text>
      ) : null}
    </PullRow>
  );
}
