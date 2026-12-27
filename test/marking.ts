import { vi } from "vitest";

import { markingFiles, pressReviewed } from "../client/marks";
import type { Marker } from "../client/marks";
import type { Reviewing } from "../client/workspace-review";
import type { Done } from "./reviewing";

const { nothing } = { nothing: undefined };

function ignored(): void {}

// Has the user mark the file as reviewed, at a version of its own by its number, or unmark it, where it
// shows as marked, and gives the versions that showed as marked, and those that do.
export function marked(
  review: Reviewing,
  { does, path }: { does: "mark" | "unmark"; path: string },
  number: number,
): Done {
  const { marks } = review.value();
  const version = `m${number}`;

  if (does === "mark") {
    void review.change({ kind: "mark", marks: [{ path, version }] });

    return { gone: [], made: [version] };
  }

  const those = marks.filter((mark) => mark.path === path);

  void pressReviewed("modified", those.length === 0 ? [] : [path], {
    marked: { modified: new Set([path]) },
    marks,
    repositories: nothing,
    committed: nothing,
    hideWhitespace: false,
    shownDiff: () => nothing,
    marking: markingFiles(),
    mark: vi.fn<Marker["mark"]>(),
    onChange: (change) => {
      void review.change(change);
    },
    say: ignored,
    onStale: ignored,
    failed: ignored,
  });

  return { gone: those.map((mark) => mark.version), made: [] };
}
