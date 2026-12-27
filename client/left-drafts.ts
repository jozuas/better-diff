import { z } from "zod";

import { commentTarget } from "../shared/review";
import { writtenOf } from "./being-written";
import type { HeldDraft } from "./being-written";
import type { Editing } from "./comments";
import type { PageStorage } from "./left-writes";
import type { Replying } from "./replying";

const box = { id: z.int().positive().optional(), where: z.enum(["line", "list"]) };

const comment = z
  .object({
    ...box,
    target: commentTarget,
    said: z.string().exactOptional(),
    keyed: z.boolean().exactOptional(),
  })
  .transform(({ id, ...rest }): Editing => ({ ...rest, id }));

const reply = z
  .object({ ...box, thread: z.string(), said: z.string() })
  .transform(({ id, ...rest }): Replying => ({ ...rest, id }));

const leftDraft = z.object({
  workspace: z.string(),
  writing: z.union([comment, reply]),
  text: z.string(),
});

const prefix = "better-diff.left-draft.";

// The draft from what the storage keeps of one, if it's of the workspace and can be read, as one of
// another version of Better Diff may not be.
function draftsIn(text: string, workspace: string): HeldDraft[] {
  try {
    const left = leftDraft.parse(JSON.parse(text));

    return left.workspace === workspace ? [writtenOf(left.writing, left.text)] : [];
  } catch {
    return [];
  }
}

// What a view leaves of what's being written in it, as it goes, by closing or with its page, for
// the workspace's next view to go on with.
export interface LeftDrafts {
  // Keeps the draft, in place of the one the view left before, or none where leaving it loses
  // nothing.
  leave: (draft: HeldDraft) => void;
  // One that a view of the workspace left, if any did, which no other view then takes.
  take: () => HeldDraft | undefined;
}

// Those of the workspace, as the storage keeps each view's under a key of its own, the `view`'s
// among them, so that none takes the place of another's.
export function leftDrafts(workspace: string, view: string, storage: PageStorage): LeftDrafts {
  const own = `${prefix}${view}`;

  return {
    leave: ({ writing, text, losing }) => {
      if (losing === "same") {
        storage.removeItem(own);
      } else {
        storage.setItem(own, JSON.stringify({ workspace, writing, text }));
      }
    },
    take: () => {
      const [first] = Array.from({ length: storage.length }, (_, index) =>
        String(storage.key(index)),
      )
        .filter((key) => key.startsWith(prefix))
        .flatMap((key) =>
          draftsIn(String(storage.getItem(key)), workspace).map((draft) => ({ key, draft })),
        );

      if (first !== undefined) {
        storage.removeItem(first.key);
      }

      return first?.draft;
    },
  };
}
