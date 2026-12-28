import { useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import type { ReactNode } from "react";
import { useEffect, useSyncExternalStore } from "react";

import type { Metadata } from "../shared/kept-review";
import type { Toasted } from "./posting-told";
import { useLatest } from "./web";
import { usePageHidden, usePageHide } from "./window-events";
import type { Writing } from "./writing";

interface KeptWritesProps<Value, Change> {
  workspace: string;
  // What the view shows of it, and changes, the same while it's of the same workspace.
  writing: Pick<Writing<Value, Change>, "value" | "subscribe" | "leave" | "resend">;
  // Has it hear what the workspace's metadata keeps of it, and gives what's then said of that, in a toast
  // each, the same while the writing is.
  onTold: (metadata: Metadata) => readonly Toasted[];
  // Whether another version of Better Diff keeps what this one can't read, and what's said then.
  isUnreadable: (metadata: Metadata) => boolean;
  unreadable: string;
  // What shows it.
  children: (value: Value) => ReactNode;
}

// What a workspace keeps as its views write it, in its metadata, which Paseo tells each of the host's
// clients of: what the view shows of it, with what it's changed, first sending what the workspace's
// views left as their pages went away, and leaving what isn't kept yet as this one does, or is hidden.
export function KeptWrites<Value, Change>({
  workspace,
  writing,
  onTold,
  isUnreadable,
  unreadable,
  children,
}: KeptWritesProps<Value, Change>): ReactNode {
  const toast = useToast();
  const latest = useLatest({ toast });
  const shown = useSyncExternalStore(writing.subscribe, writing.value);
  const metadata = useWorkspace(workspace, (each) => each.metadata);
  const cannotRead = useWorkspace(workspace, (each) => isUnreadable(each.metadata)) ?? false;

  useEffect(() => {
    if (metadata === null) {
      return;
    }

    for (const { said, options } of onTold(metadata)) {
      latest.current.toast.show(said, options);
    }
  }, [metadata, onTold, latest]);

  useEffect(() => {
    if (cannotRead) {
      latest.current.toast.error(unreadable);
    }
  }, [cannotRead, unreadable, latest]);

  useEffect(() => {
    writing.resend();
  }, [writing]);

  usePageHide(writing.leave);
  usePageHidden(writing.leave);

  return <>{children(shown)}</>;
}
