import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { PluginTab } from "@getpaseo/plugin/client";
import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { notifyManager, useQueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useContext, useEffect, useId, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { changesRpc, versionRpc } from "../shared/changes";
import { applyFileRpc, applyGroupRpc, applyLinesRpc, applyModeRpc, diffRpc } from "../shared/diff";
import type { Controls } from "./actions";
import { wasKeyed } from "./answering";
import type { Server, Where } from "./apply";
import { canStep } from "./commit-steps";
import {
  committedIn,
  comparisonIn,
  listingIn,
  sinceReviewListed,
  tabShown,
  tabTargets,
} from "./compared-model";
import { compareTargets, comparesBy } from "./comparison";
import { confirmation } from "./confirmation";
import { applyAndTell, controlsStore, pressing } from "./controls";
import type { Layout } from "./diff-style";
import { usePanelFind } from "./find-page";
import { KeyboardFocusContext, keyboardFocus } from "./focus";
import { useFocusBack, useFocusOnOpen } from "./focus-back";
import { useFocusFallback } from "./focus-fallback";
import { fileAfter } from "./groups";
import { ListShownContext } from "./hint-store";
import type { KeptPanelState } from "./kept-panel";
import { WithKeyStrip } from "./key-strip";
import { usePanelKeys, useTouches } from "./keyboard";
import type { ReviewHere } from "./left-behind";
import { OpenDiffs } from "./open-diffs";
import { showing } from "./panel-keys";
import { PullReadContext } from "./pull-context";
import { askWith } from "./questions";
import { latePresses } from "./read-in";
import { readAt, refreshOf } from "./refresh";
import { requests } from "./requests";
import { reviewKeys } from "./review-keys";
import { pendingCounts } from "./review-list";
import { pendingShown } from "./review-opens";
import { ReviewProvider } from "./review-provider";
import { ReviewedFiles } from "./reviewed-files";
import type { MarkedRead } from "./reviewed-query";
import { whileShown } from "./shown";
import { shownFileKey } from "./shown-diffs";
import { Sidebar } from "./sidebar";
import { TellsSinceYours } from "./since-yours";
import { clearSelection } from "./text-selection";
import { RefreshOnChanges } from "./watching";
import { useLatest } from "./web";
import { useWindowFocus } from "./window-events";

type Listed = RpcOutput<typeof changesRpc>;

type Diff = RpcOutput<typeof diffRpc>;

// Runs the actions the panel's buttons ask for, once confirmed where they ask for it, one at a time,
// on the diff `shownDiff` gives where they act on the one shown, as read with whitespace changes
// hidden or not. After each, the page's selection is cleared, since what it selected may be gone,
// `onApplied` hears of it, and a refused one says why. The controls stay the same, and which button is
// armed, and whether an action is running, reach only the buttons and views they change, so the
// bars rendered with them aren't rendered again as a button is armed, an action starts or ends, or
// the panel renders.
function useControls(
  where: Where,
  shownDiff: Server["shownDiff"],
  onApplied: () => Promise<void>,
): Controls {
  const toast = useToast();
  const store = useMemo(() => controlsStore(), []);

  const confirm = useMemo(
    () =>
      confirmation((armed) => {
        store.update({ armed });
      }),
    [store],
  );

  const server: Server = {
    shownDiff,
    applyFile: useRpc(applyFileRpc),
    applyLines: useRpc(applyLinesRpc),
    applyMode: useRpc(applyModeRpc),
    applyGroup: useRpc(applyGroupRpc),
  };

  const latest = useLatest({ server, where, toast, onApplied });
  const late = useMemo(() => latePresses(wasKeyed, () => store.state().busy), [store]);

  useEffect(() => confirm.dispose, [confirm]);

  return useMemo(
    () => ({
      state: store.state,
      subscribe: store.subscribe,
      press: pressing(
        { store, confirm, late },
        async ({ operation }, target) => {
          const now = latest.current;

          const isRefused = await applyAndTell(now.server, now.where, operation, target, {
            refused: (message) => {
              now.toast.show(message, { variant: "warning" });
            },
            failed: now.toast.error,
          });

          clearSelection();
          await now.onApplied();

          return isRefused;
        },
        // After the queries read again tell the views, which they do a tick later.
        (callback) => {
          notifyManager.schedule(callback);
        },
      ),
      onChanged: late.changed,
      ask: askWith(confirm, wasKeyed),
      cancel: confirm.cancel,
    }),
    [store, confirm, late, latest],
  );
}

export interface ChangesProps {
  // The workspace's ID, whose agents review comments are sent to.
  workspace: string;
  directory: string;
  layout: Layout;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // The review the workspace keeps, as the branch's pull request has it, with what changes it.
  review: ReviewHere;
  tab: PluginTab;
  theme: PluginTheme;
}

interface ChangesViewProps extends Omit<ChangesProps, "tab"> {
  // The worktree's changes, as listed.
  changes: UseQueryResult<Listed>;
  // What the panel shows of its tab, and what the tab compares, as read.
  kept: KeptPanelState;
  // The files that are as they were marked as reviewed.
  marked: MarkedRead;
}

// The panel, with what it shows as read: the sidebar, and the diffs of what's open.
export function ChangesView({
  workspace,
  directory,
  layout,
  hideWhitespace,
  review,
  theme,
  changes,
  kept,
  marked,
}: ChangesViewProps): ReactElement {
  const { sidebar, placeholder, compared, commits: commitsShown, comparison, given } = kept;
  const queryClient = useQueryClient();
  const listing = listingIn(compared);
  const pending = useMemo(() => pendingCounts(review.pending), [review.pending]);

  const [panelWidth, setPanelWidth] = useState(Number.POSITIVE_INFINITY);
  const shownDiffs = useMemo(() => new Map<string, Diff>(), []);
  const focus = useMemo(() => keyboardFocus(), []);
  const reviewing = useMemo(() => reviewKeys(), []);
  const where = { directory, hideWhitespace };

  const { filter, collapsed } = sidebar;

  const next = useMemo(
    () => fileAfter(sidebar.open, { filter, collapsed }, listing),
    [sidebar.open, filter, collapsed, listing],
  );

  const readVersion = useRpc(versionRpc);
  const refresh = useMemo(() => refreshOf(queryClient, directory), [queryClient, directory]);

  const refreshCommits = useMemo(
    () => refreshOf(queryClient, directory, "commits"),
    [queryClient, directory],
  );

  // The versions of the changes and of the commits now, if they can be found.
  async function versionsNow(): Promise<Partial<RpcOutput<typeof versionRpc>>> {
    try {
      const versions = await readVersion({ directory });

      return versions;
    } catch {
      return {};
    }
  }

  // Shows the changes, and the commits, as they are now, each unless what's shown of it was read
  // since it was. What's shown says why it couldn't be read, where it couldn't.
  async function refreshNow(): Promise<void> {
    const { version, commits } = await versionsNow();

    await Promise.allSettled([refresh(version), refreshCommits(commits)]);
  }

  const controls = useControls(where, (file) => shownDiffs.get(shownFileKey(file)), refreshNow);

  const hasPull = useContext(PullReadContext).pullRequest !== undefined;

  const tabs = tabTargets(compared, { ...sidebar, hasPull });

  const id = useId();
  const findBar = usePanelFind(id);

  usePanelKeys(
    id,
    focus,
    controls,
    findBar.keys,
    compareTargets(comparisonIn(compared), sidebar.onPicking, sidebar.onPick),
    tabs,
    reviewing,
  );
  useFocusFallback(id, focus, controls);
  useFocusOnOpen(requests, { workspace, panel: id }, focus, kept);
  useFocusBack(id, focus);
  useTouches(id, kept.onTouched);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        // It has focus after a click in it where nothing else takes it, so that keys pressed then
        // reach it, and shows it no more than the page does.
        panel: { flex: 1, backgroundColor: theme.colors.surface0, outlineWidth: 0 },
      }),
    [theme],
  );

  // Switching back from an editor may have changed what nothing tells of a change to, such as a
  // file outside the worktree that git reads.
  useWindowFocus(() => {
    void refreshNow();
  });

  return (
    <View
      nativeID={id}
      tabIndex={-1}
      style={styles.panel}
      onLayout={whileShown(({ width }) => {
        setPanelWidth(width);
      })}
    >
      <RefreshOnChanges
        directory={directory}
        changes={{ from: readAt(changes), refresh }}
        commits={{ from: readAt(comparison), refresh: refreshCommits }}
      />
      <KeyboardFocusContext value={focus}>
        <ListShownContext value={tabShown(compared, sidebar.sidebarTab, hasPull)}>
          <TellsSinceYours count={sinceReviewListed(compared)} onSelect={sidebar.onSelect}>
            <ReviewedFiles
              {...where}
              review={review}
              read={marked}
              committed={committedIn(compared)}
              repositories={changes.data?.repositories}
              shownDiffs={shownDiffs}
              refresh={refreshNow}
            >
              <WithKeyStrip
                panel={id}
                questions={controls}
                compares={{
                  ...comparesBy(comparisonIn(compared)),
                  steps: canStep(sidebar.selected, comparisonIn(compared)),
                }}
                sidebarHidden={sidebar.sidebarHidden}
                hasPull={hasPull}
                theme={theme}
              >
                <ReviewProvider
                  directory={directory}
                  workspace={workspace}
                  {...review}
                  compared={compared}
                  changes={changes.data}
                  open={sidebar.open}
                  onOpen={sidebar.onShowFile}
                  questions={controls}
                  keys={reviewing}
                  panel={id}
                  hideWhitespace={hideWhitespace}
                  given={given}
                  sidebar={
                    <Sidebar
                      {...sidebar}
                      directory={directory}
                      changes={changes}
                      compared={compared}
                      commits={commitsShown}
                      controls={controls}
                      refresh={refreshNow}
                      panelWidth={panelWidth}
                      pending={pendingShown(compared, pending)}
                      theme={theme}
                    />
                  }
                  sidebarHidden={sidebar.sidebarHidden}
                  onPull={() => {
                    showing("pull")({ focus, sidebar: tabs });
                  }}
                  theme={theme}
                >
                  <OpenDiffs
                    sidebar={sidebar}
                    placeholder={placeholder}
                    compared={compared}
                    layout={layout}
                    next={next}
                    {...where}
                    panelFind={findBar}
                    shownDiffs={shownDiffs}
                    controls={controls}
                    theme={theme}
                  />
                </ReviewProvider>
              </WithKeyStrip>
            </ReviewedFiles>
          </TellsSinceYours>
        </ListShownContext>
      </KeyboardFocusContext>
    </View>
  );
}
