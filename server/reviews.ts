import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { keeping, keptIn, takenOf } from "../shared/kept-review";
import type { Kept } from "../shared/kept-review";
import { changedBy } from "../shared/review";
import type { reviewChangeRpc } from "../shared/review";
import { inTurns, metadataOn } from "./workspace-metadata";
import type { Host } from "./workspace-metadata";

// How many views' last writes a workspace keeps the numbers of.
const writersKept = 16;

// The numbers with the writer's write, as the latest, without those of the writers that wrote
// longest ago, beyond as many as a workspace keeps.
function withTaken(taken: Kept["taken"], writer: string, write: number): Kept["taken"] {
  const latest: Kept["taken"][number] = [writer, write];

  return [...taken.filter(([each]) => each !== writer), latest].slice(-writersKept);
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

// The reviews of the host's workspaces, which the server has its views change, and keeps on the
// workspaces, where the views read them, as Paseo tells every client of a workspace's metadata once
// the workspace keeps it, so a view is never told of a change that's then lost. The server makes
// each change in the order it reaches it, whichever view it's from, one at a time, so that one
// view's change never takes back another's, unless it changes the same thing. What the server has
// besides is only what it last read from the workspace or had it keep.
export function reviewsKept(): Reviews {
  // What each workspace keeps, as the server last read it or had it kept: unknown until it's read,
  // and once keeping it fails, as the host may have kept it or not.
  const held = new Map<string, Kept>();
  const inTurn = inTurns();

  // What the workspace keeps: read, where the server doesn't know.
  async function keptOn(host: Host, workspace: string): Promise<Kept> {
    const kept = held.get(workspace) ?? keptIn(await metadataOn(host, workspace));

    if (kept === "unreadable") {
      throw new Error(`Another version of Better Diff keeps the review of workspace ${workspace}.`);
    }

    held.set(workspace, kept);

    return kept;
  }

  return {
    change: async ({ workspace, writer, writes }, { paseo }) => {
      await inTurn(workspace, async () => {
        const before = await keptOn(paseo, workspace);
        const taken = takenOf(before, writer);
        const unmade = writes.filter(({ write }) => write > taken);
        const last = unmade.at(-1);

        if (last === undefined) {
          return;
        }

        const now = {
          review: changedBy(
            before.review,
            unmade.flatMap(({ changes }) => changes),
          ),
          taken: withTaken(before.taken, writer, last.write),
        };

        held.delete(workspace);
        await paseo.workspaces.ref(workspace).setMetadata(keeping(now));
        held.set(workspace, now);
      });

      return {};
    },
  };
}
