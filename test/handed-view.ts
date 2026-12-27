import type { RpcInput } from "@getpaseo/plugin";

import type { PageStorage } from "../client/left-writes";
import { leftHanded } from "../client/left-writes";
import { handedThrough } from "../client/workspace-handed";
import type { SendingHanded, WrittenHanded } from "../client/workspace-handed";
import { handedChangeRpc } from "../shared/handed";
import { keepingHanded, handedWrittenBy } from "../shared/kept-handed";
import type { KeptHanded } from "../shared/kept-handed";
import { pageStorage } from "./page-storage";

// A view of the threads the workspace's agents were sent, which sends its writes as given, or has
// them kept at once, and leaves them in the storage as its page goes away.
export function handedView(
  sending: Partial<SendingHanded> = {},
  storage: PageStorage = pageStorage(),
): WrittenHanded {
  return handedThrough(
    "w",
    {
      current: {
        change: async () => {
          await Promise.resolve();

          return {};
        },
        failed: () => {},
        ...sending,
      },
    },
    leftHanded("w", storage),
  );
}

interface HandedWorkspace {
  kept: () => KeptHanded;
  metadata: () => ReturnType<typeof keepingHanded>;
  // Has the workspace keep a view's writes, once.
  keep: (written: RpcInput<typeof handedChangeRpc>) => void;
  // Calls the listener each time it does.
  watch: (listener: () => void) => void;
}

// The threads a workspace's agents were sent, as the plugin's server has the workspace keep them, and
// what hears of them, each time they're written.
export function handedWorkspace(): HandedWorkspace {
  let now: KeptHanded = { threads: [], taken: [] };
  const listeners: (() => void)[] = [];

  return {
    keep: (given) => {
      now = handedWrittenBy(now, handedChangeRpc.input.parse(given)) ?? now;

      for (const listener of listeners) {
        listener();
      }
    },
    watch: (listener: () => void) => {
      listeners.push(listener);
    },
    kept: () => now,
    metadata: () => keepingHanded(now),
  };
}
