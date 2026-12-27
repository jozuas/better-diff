import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement, Ref } from "react";
import { useContext, useId, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { verdict as verdicts } from "../shared/posting";
import type { Verdict } from "../shared/posting";
import { useBarFocus } from "./bar-focus";
import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import type { Hint } from "./key-hints";
import { Hinted } from "./key-strip";
import { useCommands } from "./keyboard";
import type { CommandIn } from "./keymap";
import type { ListFocus, ListPlace } from "./list-focus";
import type { Refusal } from "./posting";
import { verdictLabel } from "./posting-said";
import { verdictCommand } from "./review-commands";
import { verdictLooks } from "./verdict-look";
import { useLatest } from "./web";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        row: {
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 10,
          rowGap: 4,
          marginHorizontal: 12,
          marginVertical: 4,
        },
        group: {
          flexDirection: "row",
          gap: 2,
          padding: 2,
          borderRadius: 8,
          backgroundColor: theme.colors.surface0,
        },
        // Rounded as its box is, for its focus ring.
        option: { borderRadius: 6 },
        box: {
          height: fonts.button - 4,
          justifyContent: "center",
          paddingHorizontal: fonts.buttonPadding,
          borderWidth: 1,
          borderRadius: 6,
          borderColor: "transparent",
        },
        hovered: { backgroundColor: theme.colors.surface1 },
        chosen: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface2 },
        refused: { opacity: 0.5 },
        label: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        chosenLabel: { color: theme.colors.foreground, fontWeight: "600" },
        reason: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
      }),
    [theme, fonts],
  );
}

interface VerdictChoiceProps {
  verdict: Verdict;
  onVerdict: (verdict: Verdict) => void;
  // Why the review can't be posted with each, if it can't.
  refusals: (verdict: Verdict) => Refusal | undefined;
  // The same of the one chosen, as it's said.
  refused: string | undefined;
  // Presses the review's first button, or its second, or answers what it asks.
  onSubmit: (command: CommandIn<"review">) => void;
  // The places in the review after its message, in their order, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  hints: () => Hint[];
  theme: PluginTheme;
}

interface OptionProps extends Pick<VerdictChoiceProps, "onVerdict" | "theme"> {
  optionRef: Ref<View>;
  option: Verdict;
  isChosen: boolean;
  refusal: Refusal | undefined;
}

function Option({
  optionRef,
  option,
  isChosen,
  refusal,
  onVerdict,
  theme,
}: OptionProps): ReactElement {
  const styles = useStyles(theme);
  const label = verdictLabel(option);

  return (
    <Hoverable
      ref={optionRef}
      accessibilityRole="radio"
      accessibilityLabel={label}
      aria-checked={isChosen}
      tabIndex={isChosen ? 0 : -1}
      disabled={refusal === "locked"}
      style={styles.option}
      onPress={() => {
        onVerdict(option);
      }}
    >
      {({ hovered }) => (
        <View
          style={[
            styles.box,
            verdictLooks({ hovered, chosen: isChosen, refused: refusal !== undefined }).map(
              (look) => styles[look],
            ),
          ]}
        >
          <Text selectable={false} style={[styles.label, isChosen && styles.chosenLabel]}>
            {label}
          </Text>
        </View>
      )}
    </Hoverable>
  );
}

// The verdict the review's posted with, to a pull request of someone else's, one stop for Tab, and for
// the keys that move focus through the review: ← and → choose another, one a press. One it can't be
// posted with is dimmed, and once it's chosen, why is said beside them, though what's still to be
// written can come after it's chosen.
export function VerdictChoice({
  verdict,
  onVerdict,
  refusals,
  refused,
  onSubmit,
  order,
  focus,
  hints,
  theme,
}: VerdictChoiceProps): ReactElement {
  const styles = useStyles(theme);
  const id = useId();
  const options = useRef(new Map<Verdict, View | null>());
  const { focused, handlers } = useBarFocus(id);
  const latest = useLatest(focused);
  const refusal = refusals(verdict);

  useLayoutEffect(
    () =>
      focus.add("verdict", {
        focus: () => {
          options.current.get(verdict)?.focus();
        },
      }),
    [focus, verdict],
  );

  // Focus goes with the choice, as keys change it, or as it's what it starts as again once it's posted.
  useLayoutEffect(() => {
    if (latest.current) {
      options.current.get(verdict)?.focus();
    }
  }, [verdict, latest]);

  useCommands(id, "verdict", (command) =>
    verdictCommand(command, {
      verdict,
      onVerdict: (next) => {
        if (refusal !== "locked") {
          onVerdict(next);
        }
      },
      onSubmit: () => {
        onSubmit("submit");
      },
      order,
      focus,
    }),
  );
  useCommands(id, "review", (command) => {
    onSubmit(command);

    return true;
  });

  return (
    <View style={styles.row}>
      <Hinted focused={focused} hints={hints} />
      <View
        nativeID={id}
        role="radiogroup"
        accessibilityLabel="Verdict"
        style={styles.group}
        {...handlers}
      >
        {verdicts.options.map((option) => (
          <Option
            key={option}
            optionRef={(element) => {
              options.current.set(option, element);
            }}
            option={option}
            isChosen={option === verdict}
            refusal={refusals(option)}
            onVerdict={onVerdict}
            theme={theme}
          />
        ))}
      </View>
      {refused === undefined ? null : (
        <Text role="status" style={styles.reason}>
          {refused}
        </Text>
      )}
    </View>
  );
}
