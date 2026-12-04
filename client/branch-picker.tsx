import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useId, useMemo, useState } from "react";
import type { StyleProp, TextStyle } from "react-native";
import { StyleSheet, Text, View } from "react-native";

import { branchesRpc, distanceRpc, resolveRpc } from "../shared/comparison";
import type { Pickable } from "../shared/comparison";
import { atMost } from "./at-most";
import type { Comparison } from "./comparison";
import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { useCommands } from "./keyboard";
import {
  activeRow,
  distanceText,
  moreText,
  otherOf,
  pickerLabels,
  pickerList,
  rowSteps,
  steppedRow,
} from "./picker";
import type { PickerRow, Picking } from "./picker";
import { commitsOf } from "./refresh";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () =>
      StyleSheet.create({
        picker: { paddingHorizontal: 8, paddingVertical: 8, gap: 6, minWidth: 280 },
        input: {
          minHeight: fonts.row,
          paddingHorizontal: 8,
          paddingVertical: 5,
          borderWidth: 1,
          borderRadius: 6,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface0,
          fontSize: fonts.text,
          color: theme.colors.foreground,
        },
        rows: { maxHeight: 360 },
        row: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
        active: { backgroundColor: theme.colors.surface2 },
        line: { flexDirection: "row", alignItems: "center", gap: 12 },
        label: { fontSize: fonts.text, color: theme.colors.foreground },
        distance: {
          marginLeft: "auto",
          fontSize: fonts.small,
          color: theme.colors.foregroundMuted,
        },
        detail: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
        more: { paddingHorizontal: 8, fontSize: fonts.small, color: theme.colors.foregroundMuted },
      }),
    [theme, fonts],
  );
}

type Styles = ReturnType<typeof useStyles>;

interface DimmedProps {
  text: string;
  style: StyleProp<TextStyle>;
}

// A row's dimmed text, while it has any.
function Dimmed({ text, style }: DimmedProps): ReactElement | null {
  return text === "" ? null : (
    <Text selectable={false} numberOfLines={1} style={style}>
      {text}
    </Text>
  );
}

interface RowFaceProps {
  row: PickerRow;
  // How far it is from the other of the two, once it's counted, as it's written.
  distance: string;
  // Whether it's the active one, or the pointer is over it.
  lit: boolean;
  styles: Styles;
}

// A branch's name, with how far it is from the other of the two at its end, and under it, dimmed,
// its last commit.
function RowFace({ row, distance, lit, styles }: RowFaceProps): ReactElement {
  return (
    <View style={[styles.row, lit && styles.active]}>
      <View style={styles.line}>
        <Text selectable={false} numberOfLines={1} style={styles.label}>
          {row.label}
        </Text>
        <Dimmed text={distance} style={styles.distance} />
      </View>
      <Dimmed text={row.detail} style={styles.detail} />
    </View>
  );
}

interface RowProps extends Omit<RowFaceProps, "lit"> {
  active: boolean;
  onPress: () => void;
}

// A picker's row, which picks what it names.
function Row({ row, distance, active, onPress, styles }: RowProps): ReactElement {
  return (
    <Hoverable
      accessibilityRole="button"
      accessibilityLabel={row.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
    >
      {({ hovered }) => (
        <RowFace row={row} distance={distance} lit={hovered || active} styles={styles} />
      )}
    </Hoverable>
  );
}

// What counts how far branches are from the other of the two: a few at a time, as each is a
// `git rev-list` of its own on the host, and a repository can have hundreds of branches.
const counting = atMost(4);

// A picker's rows, from the repository's branches and the commit what's typed names, as read, and
// how far each branch is from the other of the two, counted for each on its own, so the rows show
// no later for it, and once, as two commits stay as far apart. Only the commit what's typed now
// names is a row, not the one what was typed before it named, which Enter would pick in its place.
function usePickerRows(directory: string, picking: Picking, comparison: Comparison, typed: string) {
  const listBranches = useRpc(branchesRpc);
  const resolve = useRpc(resolveRpc);
  const readDistance = useRpc(distanceRpc);
  const other = otherOf(picking, comparison);

  const listed = useQuery({
    queryKey: [...commitsOf(directory), "branches"],
    queryFn: async () => {
      const { branches } = await listBranches({ directory });

      return { branches, readAt: Date.now() };
    },
  });

  const named = useQuery({
    queryKey: [...commitsOf(directory), "named commit", typed],
    queryFn: async () => {
      const { commit } = await resolve({ directory, text: typed });

      return commit;
    },
    enabled: typed !== "",
  });

  // What was read before what's typed now names, as before HEAD moved, isn't offered.
  const current = named.isSuccess && !named.isFetching ? named.data : undefined;
  const list = pickerList(picking, comparison, { listed: listed.data, typed, named: current });

  const distances = useQueries({
    queries: list.rows.map(({ commit }) => ({
      queryKey: ["distance", directory, commit, other],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        if (commit === undefined || other === null) {
          return null;
        }

        const distance = await counting(async () => {
          const counted = await readDistance({ directory, of: commit, from: other });

          return counted;
        }, signal);

        return distance;
      },
      staleTime: Infinity,
    })),
  });

  return { ...list, distances: distances.map(({ data }) => distanceText(data)) };
}

interface BranchPickerProps {
  directory: string;
  picking: Picking;
  comparison: Comparison;
  // Hears what's picked.
  onPick: (pick: Pickable) => void;
  theme: PluginTheme;
}

// What a picker picks from: the default, the repository's branches, the most recently committed to
// first, and the commit what's typed names, under a field that lists only those with what's typed
// in them. ↓ and ↑ move between them, and Enter picks one.
export function BranchPicker({
  directory,
  picking,
  comparison,
  onPick,
  theme,
}: BranchPickerProps): ReactElement {
  const styles = useStyles(theme);
  const [typed, setTyped] = useState("");
  const [active, setActive] = useState(0);
  const id = useId();
  const { rows, more, distances } = usePickerRows(directory, picking, comparison, typed);
  const shown = activeRow(active, rows.length);

  useCommands(id, "picker", (command) => {
    setActive(steppedRow(shown, rowSteps[command], rows.length));

    return true;
  });

  return (
    <View nativeID={id} style={styles.picker}>
      <TextInput
        accessibilityLabel={pickerLabels[picking]}
        placeholder="Branch or commit"
        placeholderTextColor={theme.colors.foregroundMuted}
        value={typed}
        onChangeText={(text) => {
          setTyped(text);
          setActive(0);
        }}
        onSubmitEditing={() => {
          for (const row of rows.slice(shown, shown + 1)) {
            onPick(row.pick);
          }
        }}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        style={styles.input}
      />
      <ScrollView style={styles.rows}>
        {rows.map((row, index) => (
          <Row
            key={row.pick}
            row={row}
            distance={distances[index] ?? ""}
            active={index === shown}
            onPress={() => {
              onPick(row.pick);
            }}
            styles={styles}
          />
        ))}
        <Dimmed text={moreText(more)} style={styles.more} />
      </ScrollView>
    </View>
  );
}
