import type { RpcInput } from "@getpaseo/plugin";

import type { handedChangeRpc } from "../shared/handed";
import { handedKeptIn, handedWrittenBy, keepingHanded } from "../shared/kept-handed";
import type { KeptHanded } from "../shared/kept-handed";
import { keptByViews } from "./kept";
import type { KeptOnWorkspaces } from "./kept";
import type { InTurn } from "./workspace-metadata";

type Sent = RpcInput<typeof handedChangeRpc>;

// The threads sent to the agents of the host's workspaces, which each keeps apart from its review,
// changed in turn with whatever else changes them.
export function handedKept(inTurn?: InTurn): KeptOnWorkspaces<Sent> {
  return keptByViews<KeptHanded, Sent>(
    {
      keptIn: handedKeptIn,
      keeping: keepingHanded,
      writtenBy: handedWrittenBy,
      name: "threads sent to agents",
    },
    inTurn,
  );
}
