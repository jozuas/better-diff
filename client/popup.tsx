import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode, Ref } from "react";
import { Fragment, useContext, useId, useMemo, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { FontSizesContext } from "./fonts";
import { Hoverable } from "./hoverable";
import { isHeldEnter } from "./key-events";
import { useCommands, useContextMenu, useKeys, useTabRound } from "./keyboard";
import { itemLook, itemName, menuPosition, menuStep, sectionsShown } from "./menu";
import type { MenuItem, Point, Position, Size } from "./menu";
import { useReadFirst, useStartsText } from "./typed-keys";

function useStyles(theme: PluginTheme) {
  const fonts = useContext(FontSizesContext);

  return useMemo(
    () => ({
      ...StyleSheet.create({
        // Over the backdrop, which comes after it so that the modal's focus goes to its first item.
        popup: {
          position: "absolute",
          zIndex: 1,
          minWidth: 180,
          paddingVertical: 4,
          borderWidth: 1,
          borderRadius: 8,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
        },
        // Until it's measured, and so can be placed.
        unmeasured: { opacity: 0 },
        // Highlighted short of the menu's edges, as Linear's are.
        item: {
          flexDirection: "row",
          alignItems: "center",
          gap: fonts.fileIconGap,
          minHeight: fonts.row,
          marginHorizontal: 4,
          paddingHorizontal: 8,
          borderRadius: 6,
        },
        // The SVG would shrink with the label, where it's cut short. A View doesn't.
        iconBox: { width: fonts.fileIcon, height: fonts.fileIcon },
        label: { flexShrink: 1, fontSize: fonts.text },
        // On one line, which a long label is cut short for.
        detail: {
          flexShrink: 0,
          marginLeft: "auto",
          paddingLeft: 12,
          fontSize: fonts.small,
          color: theme.colors.foregroundMuted,
        },
        separator: { height: 1, marginVertical: 4, backgroundColor: theme.colors.border },
        notes: { gap: 2, paddingHorizontal: 12, paddingVertical: 4 },
        note: { fontSize: fonts.small, color: theme.colors.foregroundMuted },
      }),
      // An item's background, and its label's colour, by how it looks.
      boxes: StyleSheet.create({
        plain: {},
        hovered: { backgroundColor: theme.colors.surface2 },
        disabled: {},
        armed: { backgroundColor: theme.colors.surface2 },
      }),
      labels: StyleSheet.create({
        plain: { color: theme.colors.foreground },
        hovered: { color: theme.colors.foreground },
        disabled: { color: theme.colors.foregroundMuted },
        armed: { color: theme.colors.statusDanger },
      }),
      // An item's icon, before its label.
      icon: { size: fonts.fileIcon, color: theme.colors.foregroundMuted },
    }),
    [theme, fonts],
  );
}

type Styles = ReturnType<typeof useStyles>;

interface PopupProps {
  // Its id on the page.
  id?: string;
  role: "menu" | "dialog";
  // Its accessible name, and the ID of what else is said of it, if there's anything.
  label: string;
  "aria-describedby"?: string | undefined;
  // Where it was opened.
  point: Point;
  // Where it goes from there, by its size.
  place: (point: Point, popup: Size, window: Size) => Position;
  // How wide it can be, if it can't be as wide as what's in it.
  maxWidth?: number | undefined;
  onClose: () => void;
  theme: PluginTheme;
  children: ReactNode;
}

// From the point, over the whole page, until it's closed: with Escape, or a click or a right click
// outside it.
export function Popup({
  id,
  role,
  label,
  point,
  place,
  maxWidth,
  onClose,
  theme,
  children,
  ...described
}: PopupProps): ReactElement {
  const styles = useStyles(theme);
  const window = useWindowDimensions();
  const [size, setSize] = useState<Size>();
  const backdrop = useId();

  useContextMenu(backdrop, onClose);

  return (
    <Modal transparent visible onRequestClose={onClose}>
      <View
        nativeID={id}
        role={role}
        accessibilityLabel={label}
        {...described}
        style={[
          styles.popup,
          { maxWidth },
          place(point, size ?? { width: 0, height: 0 }, window),
          size === undefined && styles.unmeasured,
        ]}
        onLayout={(event) => {
          setSize(event.nativeEvent.layout);
        }}
      >
        {children}
      </View>
      <Pressable
        nativeID={backdrop}
        accessibilityRole="button"
        accessibilityLabel="Close menu"
        tabIndex={-1}
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      />
    </Modal>
  );
}

interface MenuItemProps extends MenuItem {
  // Whether the pointer moved on it last, and no key has moved focus since.
  pointed: boolean;
  onFocus: () => void;
  // Hears the pointer move on it.
  onPoint: () => void;
  itemRef: Ref<View>;
  styles: Styles;
}

function Item({
  label,
  detail,
  icon,
  onPress,
  disabled,
  armed,
  pointed,
  onFocus,
  onPoint,
  itemRef,
  styles,
}: MenuItemProps): ReactElement {
  const look = itemLook(pointed, disabled, armed);

  return (
    <Hoverable
      ref={itemRef}
      accessibilityRole="menuitem"
      accessibilityLabel={itemName(label, detail)}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onPointerMove={onPoint}
    >
      {() => (
        <View style={[styles.item, styles.boxes[look]]}>
          <View style={styles.iconBox}>
            <Icon name={icon} size={styles.icon.size} color={styles.icon.color} />
          </View>
          <Text selectable={false} numberOfLines={1} style={[styles.label, styles.labels[look]]}>
            {label}
          </Text>
          {detail === undefined ? null : (
            <Text selectable={false} numberOfLines={1} style={styles.detail}>
              {detail}
            </Text>
          )}
        </View>
      )}
    </Hoverable>
  );
}

interface NotesProps {
  id: string;
  notes: readonly string[];
  styles: Styles;
}

// What's said over a menu's items of all of them.
function Notes({ id, notes, styles }: NotesProps): ReactElement | null {
  return notes.length === 0 ? null : (
    <>
      <View nativeID={id} style={styles.notes}>
        {notes.map((note) => (
          <Text key={note} selectable={false} style={styles.note}>
            {note}
          </Text>
        ))}
      </View>
      <View role="separator" style={styles.separator} />
    </>
  );
}

const none: readonly string[] = [];

interface MenuProps {
  // Its accessible name.
  label: string;
  // What's said over its items, a line each.
  notes?: readonly string[];
  point: Point;
  // Where it goes from there, by its size, if not as a right-click menu goes.
  place?: (point: Point, menu: Size, window: Size) => Position;
  // How wide it can be, its items' labels cut short to fit, if it can't be as wide as they are.
  maxWidth?: number;
  // Its items, in sections with a line between each. An empty section is left out.
  sections: readonly (readonly MenuItem[])[];
  // Whether a key that opened it chooses none of them, pressed again, before it can have been read, as
  // where what they do can't be taken back.
  readsFirst?: boolean;
  // Hears text started with a key, where it can go somewhere.
  onText?: () => void;
  onClose: () => void;
  theme: PluginTheme;
}

// A menu, at the point as a right-click menu is unless it's placed otherwise, which closes once an
// item is chosen, before the item runs, but for one that stays open for it to ask to be chosen
// again. ↓ and ↑ move focus from one item to the next or the one before, round from the last to
// the first and back, and the pointer to the one it moves on, so that Enter chooses the one that's
// highlighted, however it came to be. Enter held down since before it opened chooses none.
export function Menu({
  label,
  notes = none,
  point,
  place = menuPosition,
  maxWidth,
  sections,
  readsFirst,
  onText,
  onClose,
  theme,
}: MenuProps): ReactElement {
  const styles = useStyles(theme);
  const id = useId();
  const said = useId();
  const shown = sectionsShown(sections);
  const count = shown.flatMap(({ items: all }) => all).length;
  const items = useRef<(View | null)[]>([]);
  const focused = useRef(0);
  const [pointed, setPointed] = useState<number>();

  useKeys(id, isHeldEnter, true);
  useTabRound(id);
  useReadFirst(id, readsFirst);
  useStartsText(id, onText);
  useCommands(id, "menu", (command) => {
    const next = menuStep(command, focused.current, count);

    setPointed(undefined);
    items.current[next]?.focus();

    return next !== focused.current;
  });

  return (
    <Popup
      id={id}
      role="menu"
      label={label}
      aria-describedby={said}
      point={point}
      place={place}
      maxWidth={maxWidth}
      onClose={onClose}
      theme={theme}
    >
      <Notes id={said} notes={notes} styles={styles} />
      {shown.map(({ items: all, start }) => (
        <Fragment key={start}>
          {start === 0 ? null : <View role="separator" style={styles.separator} />}
          {all.map((item, position) => {
            const at = start + position;

            return (
              <Item
                key={at}
                {...item}
                onPress={() => {
                  if (item.stays !== true) {
                    onClose();
                  }

                  item.onPress();
                }}
                pointed={at === pointed}
                onFocus={() => {
                  focused.current = at;
                }}
                onPoint={() => {
                  items.current[at]?.focus();
                  setPointed(at);
                }}
                itemRef={(element) => {
                  items.current[at] = element;
                }}
                styles={styles}
              />
            );
          })}
        </Fragment>
      ))}
    </Popup>
  );
}
