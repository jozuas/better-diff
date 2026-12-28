import type { RpcInput } from "@getpaseo/plugin";

import type { applyFileRpc } from "../shared/diff";
import type { Action, Controls } from "./actions";
import { apply, misalignedMessage, staleMessage, unwritableMessage } from "./apply";
import type { Server, Target, Where } from "./apply";
import type { Confirmation } from "./confirmation";
import type { LatePresses } from "./read-in";

type Operation = RpcInput<typeof applyFileRpc>["operation"];

// What the panel's buttons share: the one armed, if any, and whether an action is running.
interface ControlsState {
  armed: string | undefined;
  busy: boolean;
}

// The buttons' state as it is now, and what hears it change. Each button hears it apart from the
// others, so arming one, or an action starting or ending, renders only the buttons it changes.
export interface ControlsStore {
  state: () => ControlsState;
  // Changes what the change gives, and calls the listeners if that changes the state.
  update: (change: Partial<ControlsState>) => void;
  // Calls the listener each time the state changes, until the returned function is called.
  subscribe: (listener: () => void) => () => void;
}

export function controlsStore(): ControlsStore {
  let state: ControlsState = { armed: undefined, busy: false };
  const listeners = new Set<() => void>();

  return {
    state: () => state,
    update: (change) => {
      const next = { ...state, ...change };

      if (next.armed !== state.armed || next.busy !== state.busy) {
        state = next;

        for (const listener of listeners) {
          listener();
        }
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Calls back once what an action changed shows.
type Shown = (callback: () => void) => void;

// Runs the action with the store busy until it's done, whether it fails or not, and then until
// `shown` calls back, as the view settles its focus and place on what the action changed as no action is
// running.
async function runBusy<Result>(
  store: ControlsStore,
  run: () => Promise<Result>,
  shown: Shown,
): Promise<Result> {
  store.update({ busy: true });

  try {
    return await run();
  } finally {
    await new Promise<void>((resolve) => {
      shown(() => {
        store.update({ busy: false });
        resolve();
      });
    });
  }
}

// What hears why an action was refused, or failed.
interface Telling {
  refused: (message: string) => void;
  failed: (message: string) => void;
}

type Refusal = Exclude<Awaited<ReturnType<typeof apply>>, "applied">;

// Why an operation on a target was refused.
const refusals: Record<Refusal, (operation: Operation, target: Target) => string> = {
  stale: (_, target) => staleMessage(target),
  misaligned: misalignedMessage,
  unwritable: unwritableMessage,
};

// Applies the operation to the target, and tells why if it's refused, as stale or as lined up
// otherwise with whitespace changes shown, or fails. Whether it was refused.
export async function applyAndTell(
  server: Server,
  where: Where,
  operation: Operation,
  target: Target,
  tell: Telling,
): Promise<boolean> {
  try {
    const status = await apply(server, where, operation, target);

    if (status !== "applied") {
      tell.refused(refusals[status](operation, target));
    }

    return status !== "applied";
  } catch (error) {
    tell.failed(error instanceof Error ? error.message : String(error));

    return false;
  }
}

// What pressing a button runs its action with: the panel's state, what asks for confirmation first, and
// what tells late presses of keys, which do nothing.
interface Pressing {
  store: ControlsStore;
  confirm: Pick<Confirmation, "press">;
  late: LatePresses;
}

// Presses the panel's buttons, which run their actions with `run`, once confirmed where they ask for it,
// and say whether they were refused: as what was acted on is something else then, and shows only now, a
// key pressed again right after is late.
export function pressing(
  { store, confirm, late }: Pressing,
  run: (action: Action, target: Target) => Promise<boolean>,
  shown: Shown,
): Controls["press"] {
  return (button, action, target, onRun) => {
    if (late.isLate()) {
      return;
    }

    confirm.press(button, action.confirmation !== undefined, async () => {
      onRun?.();

      const isRefused = await runBusy(
        store,
        async () => {
          const refused = await run(action, target);

          return refused;
        },
        shown,
      );

      if (isRefused) {
        late.changed();
      }
    });
  };
}
