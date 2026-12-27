import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useId } from "react";
import { Text, View } from "react-native";

import { Copying } from "./copying";
import { TintLayer } from "./hoverable";
import { useCommands } from "./keyboard";
import { paseoMonospace } from "./listed-styles";
import { behindAdvice, behindSaid, PullApartContext, UnfetchedContext } from "./pull-apart";
import { pullHintsIn } from "./pull-hints";
import { PullItem } from "./pull-item";
import type { PullMoving } from "./pull-moving";
import { asOfSaid } from "./pull-said";
import type { FailureSaid } from "./pull-said";
import { usePullStyles } from "./pull-styles";
import { SaidText } from "./said-text";
import { SinceYoursContext } from "./since-review";
import { pullItemCommand } from "./thread-keys";
import type { PullPlace } from "./thread-sections";
import { Told } from "./told";
import { onMac } from "./web";

interface NoticeButtonProps {
  place: PullPlace;
  // What it says, and what it's called, and what pressing it does, where that isn't what it's called.
  label: string;
  name: string;
  does?: string;
  disabled?: boolean;
  onPress: () => void;
  // Moves focus into the diffs it shows, where it shows any.
  onInto?: () => void;
  moving: PullMoving;
  theme: PluginTheme;
}

// A button of the notice, which keys move focus to as to the rest of what's listed.
function NoticeButton({
  place,
  label,
  name,
  does = name,
  disabled = false,
  onPress,
  onInto,
  moving: { focus, movesFrom, leadsFrom },
  theme,
}: NoticeButtonProps): ReactElement {
  const styles = usePullStyles(theme);
  const id = useId();

  useCommands(id, "pullItem", (command) => {
    pullItemCommand(command, { ...movesFrom(place), onInto });

    return true;
  });

  return (
    <PullItem
      id={id}
      place={place}
      focus={focus}
      label={name}
      hints={() =>
        pullHintsIn.item(
          {
            enter: disabled ? undefined : does,
            hasDiff: onInto !== undefined,
            onGitHub: false,
            ...leadsFrom(place),
          },
          onMac(),
        )
      }
      accessibilityState={{ disabled }}
      style={styles.noticeButton}
      onPress={() => {
        if (!disabled) {
          onPress();
        }
      }}
    >
      {({ hovered, pressed }) => (
        <View style={[styles.noticeFace, disabled && styles.disabled]}>
          <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} filled />
          <Text selectable={false} style={styles.noticeLabel}>
            {label}
          </Text>
        </View>
      )}
    </PullItem>
  );
}

interface CommandProps {
  command: string;
  place: PullPlace;
  moving: PullMoving;
  theme: PluginTheme;
}

// A command to run, with what copies it, and then, for a moment, says it has.
function Command({ command, place, moving, theme }: CommandProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <View style={styles.command}>
      <View dataSet={paseoMonospace} style={styles.commandText}>
        <Text selectable style={styles.commandFace}>
          {command}
        </Text>
      </View>
      <Copying text={command}>
        {(isCopied, onCopy) => (
          <NoticeButton
            place={place}
            label={isCopied ? "Copied" : "Copy"}
            name="Copy command"
            onPress={onCopy}
            moving={moving}
            theme={theme}
          />
        )}
      </Copying>
    </View>
  );
}

interface AdviceProps {
  command: string | undefined;
  page: FailureSaid["page"];
  moving: PullMoving;
  theme: PluginTheme;
}

// What to do about it: a command to run, or a page to go to.
function Advice({ command, page, ...props }: AdviceProps): ReactElement {
  const styles = usePullStyles(props.theme);

  return (
    <>
      {command === undefined ? null : <Command command={command} place="notice:copy" {...props} />}
      {page === undefined ? null : (
        <ExternalLink href={page.url} accessibilityLabel={page.name}>
          <Text style={styles.page}>{page.name}</Text>
        </ExternalLink>
      )}
    </>
  );
}

interface AsOfProps {
  asked: number;
  theme: PluginTheme;
}

// When what shows of the pull request was read.
function AsOf({ asked, theme }: AsOfProps): ReactElement {
  return <Told say={(now) => asOfSaid(asked, now)} theme={theme} />;
}

interface RetryProps {
  onRetry: () => Promise<void>;
  moving: PullMoving;
  theme: PluginTheme;
}

// Has the pull request read again at once.
function Retry({ onRetry, ...props }: RetryProps): ReactElement {
  const { mutate, isPending } = useMutation({ mutationFn: onRetry });

  return (
    <NoticeButton
      place="notice:retry"
      label={isPending ? "Trying…" : "Try again"}
      name="Try again"
      disabled={isPending}
      onPress={() => {
        mutate();
      }}
      {...props}
    />
  );
}

type PlacedNoticeProps = Pick<NoticeButtonProps, "moving" | "theme">;

// That the pull request has commits that aren't here, while it has some, and how to have them, over its threads, which can be on
// lines those have changed.
export function BehindNotice({ moving, theme }: PlacedNoticeProps): ReactElement | null {
  const styles = usePullStyles(theme);
  const apart = useContext(PullApartContext);
  const behind = behindSaid(apart);
  const { advice, command } = behindAdvice(apart, useContext(UnfetchedContext));

  return behind === undefined ? null : (
    <View role="status" style={styles.notice}>
      <Text selectable style={styles.noticeSaid}>
        {behind}
      </Text>
      <Text selectable style={styles.advice}>
        {advice}
      </Text>
      {command === undefined ? null : (
        <Command command={command} place="notice:pull" moving={moving} theme={theme} />
      )}
    </View>
  );
}

// What's changed since the viewer's review, while anything has and the pull request has no commits that
// aren't here, which it shows once pressed.
export function SinceNotice({ moving, theme }: PlacedNoticeProps): ReactElement | null {
  const styles = usePullStyles(theme);
  const since = useContext(SinceYoursContext);

  return since === undefined ? null : (
    <View role="status" style={styles.since}>
      <NoticeButton
        place="notice:since"
        label={since.said}
        name={since.said}
        does="Show changes"
        onPress={since.onShow}
        onInto={since.onInto}
        moving={moving}
        theme={theme}
      />
    </View>
  );
}

interface PullNoticeProps extends RetryProps {
  failure: FailureSaid;
  // When what shows under it was asked for, in milliseconds since 1970, if anything does.
  asOf: number | undefined;
}

// What keeps the pull request from being read, and what to do about it, over what was read of it before,
// with when that was, and what has it read again at once.
export function PullNotice({
  failure: { said, advice, command, page, reason },
  asOf,
  onRetry,
  moving,
  theme,
}: PullNoticeProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <View role="status" style={styles.notice}>
      <Text selectable style={styles.noticeSaid}>
        {said}
      </Text>
      <SaidText said={advice} style={styles.advice} />
      <Advice command={command} page={page} moving={moving} theme={theme} />
      {reason === undefined ? null : (
        <Text selectable style={styles.muted}>
          {reason}
        </Text>
      )}
      <View style={styles.retry}>
        <Retry onRetry={onRetry} moving={moving} theme={theme} />
        {asOf === undefined ? null : <AsOf asked={asOf} theme={theme} />}
      </View>
    </View>
  );
}
