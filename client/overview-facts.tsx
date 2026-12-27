import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { Fragment, useContext } from "react";
import { Text, View } from "react-native";

import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import { Fact, Totals } from "./commit-bar";
import { useBarStyles } from "./commit-bar-styles";
import type { OfBranch } from "./committed-files";
import type { DiffQueriesOf } from "./diff-queries";
import { EachMinute } from "./minutes";
import {
  alsoOpenSaid,
  comparedSaid,
  commitsSaid,
  openedSaid,
  reviewsSaid,
  stateSaid,
} from "./overview-said";
import { PullApartContext } from "./pull-apart";
import { SinceYoursContext } from "./since-review";
import { SinceYoursLink } from "./since-yours";

export interface ChangedProps {
  branch: OfBranch;
  countsQuery: DiffQueriesOf["countsQuery"];
  theme: PluginTheme;
}

// How much the branch changes, in how many commits, and how those differ from the pull request's on
// GitHub.
export function Changed({
  branch: { between, commits },
  countsQuery,
  theme,
}: ChangedProps): ReactElement | null {
  const styles = useBarStyles(theme);
  const apart = useContext(PullApartContext);

  return between === undefined ? null : (
    <Fact label="Changed" styles={styles}>
      <Text selectable style={styles.value}>
        <Totals between={between} countsQuery={countsQuery} styles={styles} />
        {commitsSaid(commits, apart).map(({ said, isWarning }) => (
          <Fragment key={said}>
            {" \u00B7 "}
            <Text style={isWarning && styles.warning}>{said}</Text>
          </Fragment>
        ))}
      </Text>
    </Fact>
  );
}

interface SaidProps {
  label: string;
  // Nothing where there's nothing to say.
  value: string | undefined;
  theme: PluginTheme;
}

function Said({ label, value, theme }: SaidProps): ReactElement | null {
  const styles = useBarStyles(theme);

  return value === undefined ? null : (
    <Fact label={label} styles={styles}>
      <Text selectable style={styles.value}>
        {value}
      </Text>
    </Fact>
  );
}

// The others open from its branch, each a link to its page.
function AlsoOpen({
  alsoOpen,
  theme,
}: Pick<ThreadsRead, "alsoOpen"> & { theme: PluginTheme }): ReactElement | null {
  const styles = useBarStyles(theme);

  return alsoOpen.length === 0 ? null : (
    <Fact label="Also" styles={styles}>
      <View style={styles.others}>
        {alsoOpen.map((pull) => (
          <ExternalLink key={pull.url} href={pull.url} accessibilityLabel={alsoOpenSaid(pull)}>
            <Text style={styles.value}>{alsoOpenSaid(pull)}</Text>
          </ExternalLink>
        ))}
      </View>
    </Fact>
  );
}

interface ReviewsProps {
  read: ThreadsRead;
  now: number;
  theme: PluginTheme;
}

// Who reviewed it, and what's changed since the viewer did, if anything has, which it shows once pressed.
function Reviews({ read, now, theme }: ReviewsProps): ReactElement {
  const styles = useBarStyles(theme);
  const isMore = useContext(SinceYoursContext) !== undefined;

  return (
    <Fact label="Reviews" styles={styles}>
      <View style={styles.leads}>
        <Text selectable style={styles.value}>
          {reviewsSaid(read, now)}
          {isMore ? " \u00B7 " : ""}
        </Text>
        <SinceYoursLink theme={theme} />
      </View>
    </Fact>
  );
}

interface FactsProps extends ChangedProps {
  pullRequest: PullRequest;
  read: ThreadsRead;
}

// Whose the pull request is, what it's to do, how much it changes, and who reviewed it.
export function Facts({ pullRequest, read, ...changed }: FactsProps): ReactElement {
  const { theme, branch } = changed;
  const styles = useBarStyles(theme);

  return (
    <View style={styles.facts}>
      <EachMinute>
        {(now) => (
          <>
            <Said label="Author" value={openedSaid(read, now)} theme={theme} />
            <Said label="State" value={stateSaid(read, pullRequest)} theme={theme} />
            <AlsoOpen alsoOpen={read.alsoOpen} theme={theme} />
            <Changed {...changed} />
            <Said label="Compared" value={comparedSaid(pullRequest, branch.base)} theme={theme} />
            <Reviews read={read} now={now} theme={theme} />
          </>
        )}
      </EachMinute>
    </View>
  );
}
