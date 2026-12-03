import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { z } from "zod";

import { keeping, keptIn, takenOf } from "../shared/kept-review";
import type { Kept, Metadata } from "../shared/kept-review";
import { changedBy } from "../shared/review";
import type { reviewChangeRpc } from "../shared/review";

// How many views' last writes a workspace keeps the numbers of.
const writersKept = 16;

// What of Paseo's API the plugin's server keeps reviews on the host's workspaces with: a
// workspace's metadata, read anew, and what sets keys of it.
interface Host {
  workspaces: {
    ref: (workspace: string) => {
      refresh: () => Promise<{ metadata?: Metadata | undefined } | null>;
      setMetadata: (patch: Record<string, z.core.util.JSONType>) => Promise<void>;
    };
  };
}

// What the server has of a workspace's review.
interface Held {
  // What the workspace keeps, as the server last read it or had it kept: unknown until it's read,
  // and once keeping it fails, as the host may have kept it or not.
  kept: Kept | undefined;
  // What the server does with the review, each once the one before is done.
  turn: Promise<void>;
}

// The workspace's review as its metadata keeps it, or none, or undefined where the host hasn't
// the workspace.
async function read(host: Host, workspace: string): Promise<Kept | undefined> {
  const found = await host.workspaces.ref(workspace).refresh();

  return found === null ? undefined : keptIn(found.metadata);
}

// The numbers with the writer's write, as the latest, without those of the writers that wrote
// longest ago, beyond as many as a workspace keeps.
function withTaken(taken: Kept["taken"], writer: string, write: number): Kept["taken"] {
  const latest: Kept["taken"][number] = [writer, write];

  return [...taken.filter(([each]) => each !== writer), latest].slice(-writersKept);
}

async function after<Done>(before: Promise<void>, task: () => Promise<Done>): Promise<Done> {
  await before;

  const done = await task();

  return done;
}

async function over(doing: Promise<unknown>): Promise<void> {
  try {
    await doing;
  } catch {
    // What asked for it hears that it failed.
  }
}

// Does it once what the server was doing with the review is over, whether or not that failed.
async function inTurn<Done>(on: Held, task: () => Promise<Done>): Promise<Done> {
  const doing = after(on.turn, task);

  on.turn = over(doing);

  const done = await doing;

  return done;
}

// What the workspace keeps: read, where the server doesn't know. Undefined where the host hasn't
// the workspace, which is read again by whatever needs it next.
async function keptOn(on: Held, host: Host, workspace: string): Promise<Kept | undefined> {
  on.kept ??= await read(host, workspace);

  return on.kept;
}

type Change = (
  input: RpcInput<typeof reviewChangeRpc>,
  context: { paseo: Host },
) => Promise<RpcOutput<typeof reviewChangeRpc>>;

// What changes the host's workspaces' reviews.
interface Reviews {
  // Makes the changes of the writes the workspace doesn't keep already, has the workspace keep the
  // review with all of them at once, and answers. Fails where the host hasn't the workspace.
  change: Change;
}

// The reviews of the host's workspaces, which the server has its views change, and keeps on the
// workspaces, where the views read them, as Paseo tells every client of a workspace's metadata once
// the workspace keeps it, so a view is never told of a change that's then lost. The server makes
// each change in the order it reaches it, whichever view it's from, one at a time, so that one
// view's change never takes back another's, unless it changes the same thing. What the server has
// besides is only what it last read from the workspace or had it keep.
export function reviewsKept(): Reviews {
  const held = new Map<string, Held>();

  function heldOn(workspace: string): Held {
    const known = held.get(workspace);

    if (known !== undefined) {
      return known;
    }

    // Stryker disable next-line ObjectLiteral: unread until it's set, and the first turn waits on nothing either way, as awaiting undefined does.
    const on: Held = { kept: undefined, turn: Promise.resolve() };

    held.set(workspace, on);

    return on;
  }

  return {
    change: async ({ workspace, writer, writes }, { paseo }) => {
      const on = heldOn(workspace);

      await inTurn(on, async () => {
        const before = await keptOn(on, paseo, workspace);

        if (before === undefined) {
          throw new Error(`Paseo has no workspace ${workspace}.`);
        }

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

        on.kept = undefined;
        await paseo.workspaces.ref(workspace).setMetadata(keeping(now));
        on.kept = now;
      });

      return {};
    },
  };
}
