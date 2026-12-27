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
  // What's said over them of what's sent, a line each.
  notes: readonly string[];
  onChoose: (to: Destination) => void;
  // Hears text started with a key, rather than an agent chosen.
  onText: () => void;
  onClose: () => void;
  theme: PluginTheme;
}

// The agents something can be sent to, to choose one from, each cut short where it's long.
export function AgentMenu({
  shown,
  notes,
  onChoose,
  onText,
  onClose,
  theme,
}: AgentMenuProps): ReactElement | null {
  return shown === undefined ? null : (
    <>
      <Hinted focused hints={() => hintsInReview.agentMenu(onMac())} />
      <Menu
        label="Choose an agent"
        notes={notes}
        point={shown.point}
        place={menuEndingAt}
        maxWidth={400}
        sections={agentItems(shown, onChoose)}
        readsFirst
        onText={onText}
        onClose={onClose}
        theme={theme}
      />
    </>
  );
}
