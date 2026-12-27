import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";

import { agentItems } from "./agent-items";
import type { AgentsShown } from "./agent-items";
import type { Destination } from "./feedback";
import { Hinted } from "./key-strip";
import { menuEndingAt } from "./menu";
import { Menu } from "./popup";
import { hintsInReview } from "./review-hints";
import { onMac } from "./web";

interface AgentMenuProps {
  // Undefined while it's closed.
  shown: AgentsShown | undefined;
  onChoose: (to: Destination) => void;
  onClose: () => void;
  theme: PluginTheme;
}

// The agents something can be sent to, to choose one from, each cut short where it's long.
export function AgentMenu({
  shown,
  onChoose,
  onClose,
  theme,
}: AgentMenuProps): ReactElement | null {
  return shown === undefined ? null : (
    <>
      <Hinted focused hints={() => hintsInReview.agentMenu(onMac())} />
      <Menu
        label="Choose an agent"
        point={shown.point}
        place={menuEndingAt}
        maxWidth={400}
        sections={agentItems(shown, onChoose)}
        onClose={onClose}
        theme={theme}
      />
    </>
  );
}
