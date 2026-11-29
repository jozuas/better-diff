import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { useEffect, useId, useMemo, useState } from "react";
import type {
  GestureResponderEvent,
  GestureResponderHandlers,
  NativeTouchEvent,
} from "react-native";
import { StyleSheet, View } from "react-native";

import { useDoubleClick } from "./keyboard";
import { draggedSize } from "./resize";
import type { DragStart, Grows } from "./resize";
import { resizing, showResizeCursor } from "./web";
import type { ResizeCursor } from "./web";

// The pixels either side of the separator's line that grab it too.
const grab = 6;

// The way a separator's line lies: down between what's left and right of it, as the file list and
// the diff are, resizing what's left of it, or across between what's above and below it, as the
// files and the commits are, resizing what's below it.
type Orientation = "vertical" | "horizontal";

// Where a drag of a separator lying the way is along the page, which way what it resizes grows, and
// the cursor it shows.
const ways: Record<
  Orientation,
  { at: (event: NativeTouchEvent) => number; grows: Grows; cursor: ResizeCursor }
> = {
  vertical: { at: ({ pageX }) => pageX, grows: "along", cursor: "col-resize" },
  horizontal: { at: ({ pageY }) => pageY, grows: "back", cursor: "row-resize" },
};

interface Resize {
  // The size of what it resizes: the file list's width, or the commits' pane's height.
  size: number;
  // Hear the size wanted as the separator is dragged, and once it's let go.
  onResize: (wanted: number) => void;
  onResized: (wanted: number) => void;
}

// A drag of the separator, and the end of the cursor it shows meanwhile.
interface Drag extends DragStart {
  stop: () => void;
}

function useDrag(orientation: Orientation, { size, onResize, onResized }: Resize) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const { at, grows, cursor } = ways[orientation];

  function end({ nativeEvent }: GestureResponderEvent): void {
    drag?.stop();
    setDrag(null);
    onResized(draggedSize(drag, size, at(nativeEvent), grows));
  }

  const handlers: GestureResponderHandlers = {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent }) => {
      setDrag({ at: at(nativeEvent), size, stop: resizing(cursor) });
    },
    onResponderMove: ({ nativeEvent }) => {
      onResize(draggedSize(drag, size, at(nativeEvent), grows));
    },
    onResponderRelease: end,
    onResponderTerminate: end,
  };

  return { dragging: drag !== null, handlers };
}

// Whether the pointer is over the separator, and what hears it come and go.
function useHovered() {
  const [hovered, setHovered] = useState(false);

  return {
    hovered,
    hover: {
      onPointerEnter: () => {
        setHovered(true);
      },
      onPointerLeave: () => {
        setHovered(false);
      },
    },
  };
}

// The styles of a separator lying the way, and of the line it shows, highlighted while it's dragged
// or the pointer is over it, with transparent pixels either side to grab it by, over the edges
// either side of it and taking no room from them: down over the file list's last pixel, or across
// over the commits' pane's first.
function useSeparatorStyles(orientation: Orientation, theme: PluginTheme, highlighted: boolean) {
  const styles = useMemo(() => {
    const line = { backgroundColor: theme.colors.border };
    const lit = { backgroundColor: theme.colors.accent };

    return StyleSheet.create(
      orientation === "vertical"
        ? {
            separator: {
              width: 2 * grab + 1,
              marginLeft: -(grab + 1),
              marginRight: -grab,
              zIndex: 1,
              alignItems: "center",
            },
            line: { ...line, flex: 1, width: 1 },
            highlighted: { ...lit, flex: 1, width: 1 },
          }
        : {
            separator: {
              height: 2 * grab + 1,
              marginTop: -grab,
              marginBottom: -(grab + 1),
              zIndex: 1,
              justifyContent: "center",
            },
            line: { ...line, height: 1 },
            highlighted: { ...lit, height: 1 },
          },
    );
  }, [orientation, theme]);

  return { separator: styles.separator, line: highlighted ? styles.highlighted : styles.line };
}

interface SeparatorProps extends Resize {
  orientation: Orientation;
  // What it's called: what it resizes, and how.
  label: string;
  // Fits what it resizes to what it shows, on a double click, if anything does.
  onFit?: () => void;
  theme: PluginTheme;
}

// A line between two parts of the panel, which resizes one of them as it's dragged.
export function Separator({
  orientation,
  label,
  size,
  onResize,
  onResized,
  onFit,
  theme,
}: SeparatorProps): ReactElement {
  const id = useId();
  const { dragging, handlers } = useDrag(orientation, { size, onResize, onResized });
  const { hovered, hover } = useHovered();
  const styles = useSeparatorStyles(orientation, theme, dragging || hovered);
  const { cursor } = ways[orientation];

  useDoubleClick(id, () => {
    onFit?.();
  });

  useEffect(() => {
    showResizeCursor(id, cursor);
  }, [id, cursor]);

  return (
    <View
      nativeID={id}
      role="separator"
      aria-orientation={orientation}
      accessibilityLabel={label}
      aria-valuenow={Math.round(size)}
      style={styles.separator}
      {...hover}
      {...handlers}
    >
      <View style={styles.line} />
    </View>
  );
}
