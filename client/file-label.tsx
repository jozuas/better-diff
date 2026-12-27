import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode } from "react";
import { useContext, useId, useMemo, useState } from "react";
import type { StyleProp, TextStyle } from "react-native";
import { StyleSheet, Text, View } from "react-native";

import { Extent } from "./extent";
import { fileIcon } from "./file-icons";
import { FontSizesContext } from "./fonts";
import type { FontSizes } from "./fonts";
import { pathParts } from "./path-parts";
import { WholeTip } from "./shortcut-tip";
import { isCut } from "./web";

function useStyles(fonts: FontSizes) {
  return useMemo(
    () =>
      StyleSheet.create({
        // Static, as its tip's room is the row's.
        label: {
          position: "static",
          flexGrow: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: fonts.fileIconGap,
        },
        // The SVG would shrink with the path, where it's cut short. A View doesn't.
        icon: { width: fonts.fileIcon, height: fonts.fileIcon },
        path: { flexShrink: 1, flexDirection: "row", overflow: "hidden" },
        // Cut short at their start, as it's their ends that tell files of the same name apart.
        folders: { flexShrink: 1, writingDirection: "rtl" },
        // Cut short only once there's no room left for any of the folders.
        name: { flexShrink: 0, maxWidth: "100%", flexDirection: "row" },
        start: { flexShrink: 1 },
        end: { flexShrink: 0 },
        // Over the rows before it, as those after it would be over it.
        tip: {
          top: "auto",
          bottom: "100%",
          left: 8,
          right: "auto",
          marginTop: 0,
          marginRight: 8,
          marginBottom: 2,
        },
      }),
    [fonts],
  );
}

// Has text read left to right, though it's cut short at its start.
const leftToRight = "\u200E";

interface PathProps {
  path: string;
  style: StyleProp<TextStyle>;
  // Whether the pointer rests on it, and what hears then whether it's cut short, now and once its room changes.
  hovered: boolean;
  onCut: (isCut: boolean) => void;
  styles: ReturnType<typeof useStyles>;
}

// The path, on one line, with as many of its folders as there's room for beside its file's name.
function Path({ path, style, hovered, onCut, styles }: PathProps): ReactElement {
  const id = useId();
  const { folders, start, end } = pathParts(path);

  return (
    <View nativeID={id} style={styles.path}>
      {folders === "" ? null : (
        <Text numberOfLines={1} style={[style, styles.folders]}>
          {`${leftToRight}${folders}${leftToRight}`}
        </Text>
      )}
      <View style={styles.name}>
        {start === "" ? null : (
          <Text numberOfLines={1} style={[style, styles.start]}>
            {start}
          </Text>
        )}
        <Text numberOfLines={1} style={[style, styles.end]}>
          {end}
        </Text>
      </View>
      <Extent
        heard={hovered}
        onWidth={() => {
          onCut(isCut(id));
        }}
      />
    </View>
  );
}

interface FileLabelProps extends Pick<PathProps, "path" | "style"> {
  // What else there is to say of the file, if anything.
  note: string | undefined;
  // What follows the path.
  children?: ReactNode;
  theme: PluginTheme;
}

// A file's path, after the icon Paseo's Changes tab draws for the file. Once the pointer rests here, a tip
// says the whole path, if there's no room for it, and what else there is to say of the file.
export function FileLabel({ path, note, style, children, theme }: FileLabelProps): ReactElement {
  const fonts = useContext(FontSizesContext);
  const styles = useStyles(fonts);
  const icon = useMemo(() => fileIcon(path), [path]);
  const [hovered, setHovered] = useState(false);
  const [cut, setCut] = useState(false);
  const [text, detail] = [cut ? path : undefined, note].filter((each) => each !== undefined);

  return (
    <View
      style={styles.label}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <View style={styles.icon}>
        <Icon icon={icon} size={fonts.fileIcon} />
      </View>
      <Path path={path} style={style} hovered={hovered} onCut={setCut} styles={styles} />
      {children}
      <WholeTip text={text} detail={detail} resting={hovered} style={styles.tip} theme={theme} />
    </View>
  );
}
