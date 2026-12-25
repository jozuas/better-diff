import type { RpcInput } from "@getpaseo/plugin";

import { reviewChangeRpc } from "../shared/review";

// What a view sends the server at once: writes of its own, in turn.
export type Sent = Omit<RpcInput<typeof reviewChangeRpc>, "workspace">;

// What keeps text by key though the page goes away, as a browser's localStorage does.
export interface PageStorage {
  readonly length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

// The writes that the workspace's views left as their pages went away, before they heard that the
// workspace keeps them.
export interface LeftWrites {
  read: () => Sent[];
  // Keeps the writer's writes, in place of those it left before.
  keep: (sent: Sent) => void;
  forget: (writer: string) => void;
}

const prefix = "better-diff.left-writes.";

// The writes a view left, from what the storage keeps of them, if they're of the workspace and can be
// read.
function writesIn(text: string, workspace: string): Sent[] {
  try {
    const { workspace: of, ...sent } = reviewChangeRpc.input.parse(JSON.parse(text));

    return of === workspace ? [sent] : [];
  } catch {
    return [];
  }
}

// The writes that the workspace's views left, as the storage keeps each view's under a key of its
// own, so that no window of Paseo takes another's. One it can't read, as of another version of
// Better Diff, is none.
export function leftWrites(workspace: string, storage: PageStorage): LeftWrites {
  return {
    read: () =>
      Array.from({ length: storage.length }, (_, index) => String(storage.key(index)))
        .filter((key) => key.startsWith(prefix))
        .flatMap((key) => writesIn(String(storage.getItem(key)), workspace)),
    keep: (sent) => {
      storage.setItem(`${prefix}${sent.writer}`, JSON.stringify({ workspace, ...sent }));
    },
    forget: (writer) => {
      storage.removeItem(`${prefix}${writer}`);
    },
  };
}
