import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { keeping, keptIn } from "../shared/kept-review";
import type { Kept } from "../shared/kept-review";
import { unmadeOf } from "../shared/kept-writes";
import { changedBy } from "../shared/review";
import type { reviewChangeRpc } from "../shared/review";
import { inTurns, metadataOn } from "./workspace-metadata";
import type { Host } from "./workspace-metadata";

// What the workspace keeps of its review once a view's writes are made in it, but for those it keeps
// already: undefined where it keeps them all, as where they're sent again.
function writtenBy(before: Kept, sent: RpcInput<typeof reviewChangeRpc>): Kept | undefined {
  const unmade = unmadeOf(before, sent);

  return unmade && { review: changedBy(before.review, unmade.changes), taken: unmade.taken };
}

type Change = (
  input: RpcInput<typeof reviewChangeRpc>,
  context: { paseo: Host },
) => Promise<RpcOutput<typeof reviewChangeRpc>>;

// What changes the host's workspaces' reviews.
interface Reviews {
  // Makes the changes of the writes the workspace doesn't keep already, has the workspace keep the
  // review with all of them at once, and answers. Fails where the host hasn't the workspace, and where
  // the workspace keeps a review this version of the plugin can't read, which it leaves as it is.
  change: Change;
}

// What the workspace keeps, read anew.
async function keptOn(host: Host, workspace: string): Promise<Kept> {
  const kept = keptIn(await metadataOn(host, workspace));

  if (kept === "unreadable") {
    throw new Error(`Another version of Better Diff keeps the review of workspace ${workspace}.`);
  }

  return kept;
}

// The reviews of the host's workspaces, which the server has its views change, and keeps on the
// workspaces, where the views read them, as Paseo tells every client of a workspace's metadata once
// the workspace keeps it, so a view is never told of a change that's then lost. The server makes
// each change in the order it reaches it, whichever view it's from, one at a time, so that one
// view's change never takes back another's, unless it changes the same thing. It makes each in the
// review as the workspace keeps it then, rather than as it last had it kept, as the host can have
// another copy of the plugin, with a server of its own that changes the review too.
export function reviewsKept(): Reviews {
  const inTurn = inTurns();

  return {
    change: async (sent, { paseo }) => {
      const { workspace } = sent;

      await inTurn(workspace, async () => {
        const now = writtenBy(await keptOn(paseo, workspace), sent);

        if (now !== undefined) {
          await paseo.workspaces.ref(workspace).setMetadata(keeping(now));
        }
      });

      return {};
    },
  };
}
