import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { Fragment, useEffect, useId } from "react";
import { Text, View } from "react-native";

import { Hoverable } from "./hoverable";
import { itemLook, itemName } from "./menu";
import type { MenuItem } from "./menu";
import { rowsShown } from "./send-choice";
import type { SendMenuStyles } from "./send-menu-styles";
import { scrollToShow } from "./web";

interface AgentRowProps {
  id: string;
  item: MenuItem;
  highlighted: boolean;
  styles: SendMenuStyles;
}

// What's in an agent's row, which looks as one the pointer's over does while it's highlighted.
function AgentLabel({ item, highlighted, styles }: Omit<AgentRowProps, "id">): ReactElement {
  const { label, detail, icon, disabled } = item;
  const look = itemLook(highlighted, disabled);

  return (
    <View style={[styles.item, look === "hovered" && styles.highlighted]}>
      <View style={styles.icon}>
        <Icon name={icon} size={styles.icon.width} color={styles.disabled.color} />
      </View>
      <Text
        selectable={false}
        numberOfLines={1}
        style={[styles.label, look === "disabled" && styles.disabled]}
      >
        {label}
      </Text>
      <Text selectable={false} style={styles.detail}>
        {detail}
      </Text>
    </View>
  );
}

// An agent to send to, or a new one.
function AgentRow({ id, item, highlighted, styles }: AgentRowProps): ReactElement {
  const { label, detail, disabled, onPress } = item;

  return (
    <Hoverable
      nativeID={id}
      accessibilityRole="menuitem"
      accessibilityLabel={itemName(label, detail)}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
    >
      {({ hovered }) => (
        <AgentLabel item={item} highlighted={highlighted || hovered} styles={styles} />
      )}
    </Hoverable>
  );
}

interface AgentsProps {
  id: string;
  items: readonly MenuItem[][];
  highlighted: number | undefined;
  rowId: (at: number) => string;
  styles: SendMenuStyles;
}

// The agents to choose from, in sections with a line between each.
export function Agents({ id, items, highlighted, rowId, styles }: AgentsProps): ReactElement {
  const list = useId();

  useEffect(() => {
    if (highlighted !== undefined) {
      scrollToShow(list, rowId(highlighted), 0);
    }
  }, [list, highlighted, rowId]);

  return (
    <ScrollView nativeID={list} style={styles.agents}>
      <View nativeID={id} role="menu" accessibilityLabel="Choose an agent">
        {rowsShown(items).map(({ start, rows }) => (
          <Fragment key={start}>
            {start === 0 ? null : <View role="separator" style={styles.separator} />}
            {rows.map(({ at, item }) => (
              <AgentRow
                key={at}
                id={rowId(at)}
                item={item}
                highlighted={at === highlighted}
                styles={styles}
              />
            ))}
          </Fragment>
        ))}
      </View>
    </ScrollView>
  );
}
