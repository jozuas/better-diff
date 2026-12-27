import { useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import { useCallback, useMemo } from "react";

import { handedChangeRpc } from "../shared/handed";
import type { HandedThread } from "../shared/handed";
import { handedKeptIn, handedToldIn } from "../shared/kept-handed";
import type { Metadata } from "../shared/kept-review";
import { KeptHandedContext } from "./handed";
import { KeptWrites } from "./kept-writes";
import { leftHanded } from "./left-writes";
import { useLatest } from "./web";
import { pageStorage } from "./window-events";
import { handedThrough } from "./workspace-handed";
import type { WrittenHanded } from "./workspace-handed";

const notSaved =
  "Which threads agents were sent isn't saved on the workspace yet. Better Diff will keep trying.";

const unreadable =
  "Another version of Better Diff saved which threads this workspace's agents were sent, which this one can't read. Reload Paseo or update Better Diff to see it.";

interface HandedShownProps {
  shown: readonly HandedThread[];
  onChange: WrittenHanded["change"];
  children: ReactNode;
}

// Has what's in it show the threads sent, the same until they're others.
function HandedShown({ shown, onChange, children }: HandedShownProps): ReactNode {
  const state = useMemo(
    () => ({
      threads: shown,
      onChange: (...changes: Parameters<typeof onChange>) => {
        void onChange(...changes);
      },
    }),
    [shown, onChange],
  );

  return <KeptHandedContext value={state}>{children}</KeptHandedContext>;
}

interface KeptHandedProps {
  workspace: string;
  // What shows them.
  children: ReactNode;
}

// The threads of its pull requests that the workspace's agents were sent, with what changes them,
// kept as its replies are, and apart from them.
export function KeptHanded({ workspace, children }: KeptHandedProps): ReactNode {
  const toast = useToast();
  const change = useRpc(handedChangeRpc);

  const latest = useLatest({
    change,
    failed: () => {
      toast.error(notSaved);
    },
  });

  const handed = useMemo(
    () => handedThrough(workspace, latest, leftHanded(workspace, pageStorage)),
    [workspace, latest],
  );

  const onTold = useCallback(
    (metadata: Metadata) => {
      handed.told(handedToldIn(metadata, handed.writer));

      return [];
    },
    [handed],
  );

  return (
    <KeptWrites
      workspace={workspace}
      writing={handed}
      onTold={onTold}
      isUnreadable={(metadata) => handedKeptIn(metadata) === "unreadable"}
      unreadable={unreadable}
    >
      {(shown) => (
        <HandedShown shown={shown} onChange={handed.change}>
          {children}
        </HandedShown>
      )}
    </KeptWrites>
  );
}
