import type { ReactElement } from "react";
import { useContext } from "react";

import { actedOn } from "./groups";
import type { Open, OpenFile } from "./groups";
import { Hinted } from "./key-strip";
import { markingText, MarksContext } from "./marks";
import type { Reviewed } from "./marks";
import type { Bar } from "./shortcuts";
import { sidebarHintsIn } from "./sidebar-hints";
import type { StopHandlers } from "./stop-handlers";
import { onMac } from "./web";

interface RowHintsProps extends Pick<StopHandlers, "leadsFrom"> {
  focused: boolean;
  file: OpenFile;
  // What's open, as the row shows it.
  open: Open | undefined;
  // Its actions, and whether its group lists other files, to select with it.
  bar: Bar;
  others: boolean;
  // How far its review is, if it can be marked as reviewed.
  reviewed: Reviewed | undefined;
}

// A file's row's hints. Rendered again as files are marked, which V in one of those selected goes by, so
// that the row needn't be.
export function RowHints({
  focused,
  file,
  open,
  bar,
  others,
  reviewed,
  leadsFrom,
}: RowHintsProps): ReactElement {
  const { marked } = useContext(MarksContext);

  return (
    <Hinted
      focused={focused}
      hints={() =>
        sidebarHintsIn.row(
          {
            part: bar,
            others,
            mark: reviewed && markingText(marked, file.group, actedOn(open, file)),
            ...leadsFrom(file),
          },
          onMac(),
        )
      }
    />
  );
}
