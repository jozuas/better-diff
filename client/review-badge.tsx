import type { PluginWorkspaceRowBadgeItemProps } from "@getpaseo/plugin/client";
import { useWorkspace } from "@getpaseo/plugin/client";
import { WorkspaceRowBadge } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";

import { pendingIn } from "../shared/kept-review";
import { badgeLabel } from "./workspace-review";

// On a workspace's row in Paseo's sidebar, how many review comments the workspace has pending,
// while it has any, so that a review isn't left unsent in a workspace that's been left. Read from
// the workspace's metadata, which Paseo keeps up to date on every client, so that a row costs the
// plugin's server nothing.
export function ReviewBadge({
  workspaceId,
}: PluginWorkspaceRowBadgeItemProps): ReactElement | null {
  const count = useWorkspace(workspaceId, (workspace) => pendingIn(workspace.metadata)) ?? 0;

  return count === 0 ? null : (
    <WorkspaceRowBadge
      icon="MessageSquare"
      label={badgeLabel(count)}
      tone="info"
      accessibilityLabel={`Pending review: ${badgeLabel(count)}`}
    />
  );
}
