import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Copying } from "./copying";
import { FontSizesContext } from "./fonts";
import { Hoverable, TintLayer } from "./hoverable";
import { paseoMonospace } from "./listed-styles";
import { UnaskedContext } from "./pull-context";
import { toSeePull } from "./pull-said";
import { usePullStyles } from "./pull-styles";
import { SaidText } from "./said-text";
import { TabStopsContext } from "./tab-stops";
import { pageStorage } from "./window-events";

// What this device keeps that it's been taken away under.
const goneKey = "better-diff.sign-in-hint-gone";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        hint: {
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
        },
        said: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        buttons: { flexDirection: "row", gap: 6 },
      }),
    [theme, fonts],
  );
}

interface HintButtonProps {
  label: string;
  // What it's called, where that says more.
  name?: string;
  onPress: () => void;
  theme: PluginTheme;
}

function HintButton({ label, name = label, onPress, theme }: HintButtonProps): ReactElement {
  const styles = usePullStyles(theme);

  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={name}
      style={styles.noticeButton}
      onPress={onPress}
    >
      {({ hovered, pressed }) => (
        <View style={styles.noticeFace}>
          <TintLayer color={theme.colors.foreground} hovered={hovered} pressed={pressed} filled />
          <Text selectable={false} style={styles.noticeLabel}>
            {label}
          </Text>
        </View>
      )}
    </Hoverable>
  );
}

interface StepProps extends Pick<ReturnType<typeof toSeePull>, "command" | "page"> {
  theme: PluginTheme;
}

// What to do for the pull request to show: the command to run, with what copies it, or the page to go to.
function Step({ command, page, theme }: StepProps): ReactElement {
  const styles = usePullStyles(theme);

  return command === undefined ? (
    <ExternalLink href={page} accessibilityLabel={page}>
      <Text style={styles.page}>{page}</Text>
    </ExternalLink>
  ) : (
    <View style={styles.command}>
      <View dataSet={paseoMonospace} style={styles.commandText}>
        <Text selectable style={styles.commandFace}>
          {command}
        </Text>
      </View>
      <Copying text={command}>
        {(isCopied, onCopy) => (
          <HintButton
            label={isCopied ? "Copied" : "Copy"}
            name="Copy command"
            onPress={onCopy}
            theme={theme}
          />
        )}
      </Copying>
    </View>
  );
}

// Under what Commits compares, that the branch's pull request would show were `gh` there, and signed in
// to GitHub, where the branch has been pushed there, until it's taken away, for good on this device. Tab
// reaches its buttons, as the panel's keys do nothing there.
export function SignInHint({ theme }: { theme: PluginTheme }): ReactElement | null {
  const styles = useStyles(theme);
  const unasked = useContext(UnaskedContext);
  const [isGone, setIsGone] = useState(() => pageStorage.getItem(goneKey) !== null);

  if (unasked === undefined || isGone) {
    return null;
  }

  const { said, ...step } = toSeePull(unasked);

  return (
    <TabStopsContext value>
      <View role="group" accessibilityLabel="GitHub" style={styles.hint}>
        <SaidText said={said} style={styles.said} />
        <Step {...step} theme={theme} />
        <View style={styles.buttons}>
          <HintButton
            label="Don't show again"
            onPress={() => {
              pageStorage.setItem(goneKey, "");
              setIsGone(true);
            }}
            theme={theme}
          />
        </View>
      </View>
    </TabStopsContext>
  );
}
