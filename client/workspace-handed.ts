import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { handedChange } from "../shared/handed";
import type { HandedChange, handedChangeRpc, HandedThread } from "../shared/handed";
import { handedChangedBy } from "../shared/kept-handed";
import type { ToldHanded } from "../shared/kept-handed";
import type { LeftWrites } from "./left-writes";
import { newWriter, writing } from "./writing";
import type { Changing, Writing } from "./writing";

// A view's threads sent to the workspace's agents, as the plugin's server has the workspace keep
// them.
export interface WrittenHanded extends Omit<
  Writing<readonly HandedThread[], HandedChange>,
  "told"
> {
  told: (told?: ToldHanded) => void;
}

// How they're changed: each change says which threads were sent when, so all those made are sent, and
// stand however long after they were made they reach the server.
const changingHanded: Changing<readonly HandedThread[], HandedChange> = {
  none: [],
  changedBy: handedChangedBy,
  read: (change) => handedChange.parse(change),
  shownNext: (next) => next,
  joined: (unsent, made) => [...unsent, ...made],
  leaving: (change) => change,
};

// What a view sends its writes to the plugin's server with, and hears that a change couldn't be
// kept with.
export interface SendingHanded {
  change: (input: RpcInput<typeof handedChangeRpc>) => Promise<RpcOutput<typeof handedChangeRpc>>;
  failed: () => void;
}

// A view's threads sent to the workspace's agents, written as its replies are.
export function handedThrough(
  workspace: string,
  latest: { readonly current: SendingHanded },
  left: LeftWrites<HandedChange>,
): WrittenHanded {
  const handed = writing(changingHanded, {
    writer: newWriter(),
    send: async (sent) => {
      await latest.current.change({ workspace, ...sent });
    },
    failed: () => {
      latest.current.failed();
    },
    left,
  });

  return {
    ...handed,
    told: (told) => {
      handed.told(told === undefined ? undefined : { taken: told.taken, value: told.threads });
    },
  };
}
