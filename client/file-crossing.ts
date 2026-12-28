import { added } from "./added";
import type { BarAt } from "./focus";
import { compared } from "./focus-stops";
import type { Stop } from "./focus-stops";
import type { OpenFile } from "./groups";

// The files the sidebar lists, in which keys open the next file from a view of one.
interface ListedFiles {
  // The file listed after the file, 1, or before it, -1, if any.
  listed: (file: OpenFile, step: 1 | -1) => OpenFile | undefined;
  open: (file: OpenFile) => void;
}

export interface FileCrossing {
  addListed: (listed: ListedFiles) => () => void;
  // Has keys open the next file or the one before past the view's bars, as they do in a view of
  // one file.
  addCrossing: () => () => void;
}

interface Crossed {
  next: OpenFile;
  open: ListedFiles["open"];
}

interface AddedCrossing extends FileCrossing {
  // The file listed after the one of the bar at the place, or before it, while the view crosses files,
  // with what opens it.
  across: (at: BarAt, step: 1 | -1) => Crossed[];
}

export function fileCrossing(stops: ReadonlySet<Stop>): AddedCrossing {
  const listings = new Set<ListedFiles>();
  const crossings = new Set<object>();

  return {
    addListed: (listed) => added(listings, listed),
    addCrossing: () => added(crossings, {}),
    across: (at, step) => {
      const from = [...stops].find((stop) => compared(stop.at, at) === 0)?.file;

      if (from === undefined || crossings.size === 0) {
        return [];
      }

      return [...listings].flatMap(({ listed, open }) => {
        const next = listed(from, step);

        return next === undefined ? [] : [{ next, open }];
      });
    },
  };
}
