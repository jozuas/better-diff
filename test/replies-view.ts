import type { RpcInput } from "@getpaseo/plugin";

import type { PageStorage } from "../client/left-writes";
import { leftReplies } from "../client/left-writes";
import { repliesThrough } from "../client/workspace-replies";
import type { SendingReplies, WrittenReplies } from "../client/workspace-replies";
import { keepingReplies, repliesWrittenBy } from "../shared/kept-replies";
import type { KeptReplies } from "../shared/kept-replies";
import { replyChangeRpc } from "../shared/replies";
import { pageStorage } from "./page-storage";

// A view of the replies pending on the workspace, which sends its writes as given, or has them kept at
// once, and leaves them in the storage as its page goes away.
export function repliesView(
  sending: Partial<SendingReplies> = {},
  storage: PageStorage = pageStorage(),
): WrittenReplies {
  return repliesThrough(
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
    leftReplies("w", storage),
  );
}

interface RepliesWorkspace {
  kept: () => KeptReplies;
  metadata: () => ReturnType<typeof keepingReplies>;
  // Has the workspace keep a view's writes, once.
  keep: (written: RpcInput<typeof replyChangeRpc>) => void;
  // Calls the listener each time it does.
  watch: (listener: () => void) => void;
}

// A workspace's replies, as the plugin's server has the workspace keep them, and what hears of them,
// each time they're written.
export function repliesWorkspace(): RepliesWorkspace {
  let now: KeptReplies = { replies: [], taken: [] };
  const listeners: (() => void)[] = [];

  return {
    keep: (given) => {
      now = repliesWrittenBy(now, replyChangeRpc.input.parse(given)) ?? now;

      for (const listener of listeners) {
        listener();
      }
    },
    watch: (listener: () => void) => {
      listeners.push(listener);
    },
    kept: () => now,
    metadata: () => keepingReplies(now),
  };
}
