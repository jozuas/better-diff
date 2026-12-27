import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { useHosts, useSettings, useWorkspace } from "@getpaseo/plugin/client";
import { Loading, useToast } from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useEffect, useMemo } from "react";

import { layoutSettings, viewSettings } from "../shared/settings";
import type { LayoutValues, ViewValues } from "../shared/settings";
import { Changes } from "./changes";
import { TabSizeContext } from "./diff-styles";
import { FontSizesProvider } from "./font-sizes";
import { KeysShownContext } from "./hint-store";
import { KeptHanded } from "./kept-handed";
import { KeptReplies } from "./kept-replies";
import { KeptReview } from "./kept-review";
import { readLost } from "./lost-reads";
import { agentOpener, OpenAgentContext } from "./open-agent";
import { layoutOf, noLayout, settingsOf, viewDefaults } from "./settings";
import { SyntaxColorsProvider } from "./syntax-colors";

interface PanelSettings {
  view: ViewValues;
  layout: LayoutValues;
}

// The host's settings and this device's layout, once both are read.
function usePanelSettings(): PanelSettings | undefined {
  const toast = useToast();
  const view = settingsOf(useSettings(viewSettings), viewDefaults, toast.error);
  const device = settingsOf(useSettings(layoutSettings), noLayout, toast.error);

  return view === undefined || device === undefined
    ? undefined
    : { view: view.values, layout: layoutOf(device.values, view.values) };
}

// Reads again what couldn't be read, as soon as Paseo's connected to the host again.
function useReadsLost(host: string): void {
  const client = useQueryClient();

  const isOnline = useHosts().some(
    ({ serverId, status }) => serverId === host && status === "online",
  );

  useEffect(() => {
    if (isOnline) {
      void readLost(client);
    }
  }, [client, isOnline]);
}

// The workspace's changed files, and the diff of the one opened, shown as the host's settings and
// this device's say, once they're read.
export function ChangesPanel({
  workspaceId,
  tab,
  navigation,
  host,
  theme,
}: PluginWorkspacePanelProps): ReactElement {
  const directory = useWorkspace(workspaceId, (workspace) => workspace.directory);
  const settings = usePanelSettings();
  const openAgent = useMemo(() => agentOpener(navigation), [navigation]);

  useReadsLost(host.id);

  if (directory === null || settings === undefined) {
    return <Loading />;
  }

  const { view, layout } = settings;

  return (
    <FontSizesProvider settings={layout}>
      <TabSizeContext value={view.tabSize}>
        <SyntaxColorsProvider theme={theme}>
          <KeysShownContext value={view.showKeys}>
            <KeptReplies key={workspaceId} workspace={workspaceId}>
              <KeptHanded workspace={workspaceId}>
                <OpenAgentContext value={openAgent}>
                  <KeptReview workspace={workspaceId} tab={tab}>
                    {(review) => (
                      <Changes
                        workspace={workspaceId}
                        directory={directory}
                        layout={layout}
                        hideWhitespace={view.hideWhitespace}
                        review={review}
                        tab={tab}
                        theme={theme}
                      />
                    )}
                  </KeptReview>
                </OpenAgentContext>
              </KeptHanded>
            </KeptReplies>
          </KeysShownContext>
        </SyntaxColorsProvider>
      </TabSizeContext>
    </FontSizesProvider>
  );
}
