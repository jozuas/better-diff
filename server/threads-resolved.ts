import type { RpcInput, RpcOutput, SubscriptionEvent, SubscriptionInput } from "@getpaseo/plugin";
import type { PluginSubscriptionContext } from "@getpaseo/plugin/server";

import type { resolvedRpc, resolveThreadRpc } from "../shared/pull-threads";
import { resolveThread } from "./resolve-thread";
import { pushTo } from "./subscribers";

type Subscriber = Pick<
  PluginSubscriptionContext<SubscriptionEvent<typeof resolvedRpc>>,
  "push" | "signal"
>;

interface ThreadsResolved {
  resolve: (
    asked: RpcInput<typeof resolveThreadRpc>,
  ) => Promise<RpcOutput<typeof resolveThreadRpc>>;
  // Tells the subscriber of each thread from then on, until it leaves.
  watch: (input: SubscriptionInput<typeof resolvedRpc>, subscriber: Subscriber) => void;
}

// Resolves threads, or unresolves them, for whichever client asks, and tells all those that subscribe of
// each once GitHub has done it.
export function threadsResolved(): ThreadsResolved {
  const subscribers = new Set<Subscriber["push"]>();

  return {
    resolve: async (asked) => {
      const { thread, isResolved } = asked;
      const answer = await resolveThread(asked);

      if (answer.kind === "done") {
        for (const push of subscribers) {
          void pushTo(push, { thread, isResolved });
        }
      }

      return answer;
    },
    watch: (_input, { push, signal }) => {
      subscribers.add(push);
      signal.addEventListener("abort", () => {
        subscribers.delete(push);
      });
    },
  };
}
