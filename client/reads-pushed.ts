import type { BranchAt } from "../shared/pull-apart";
import type { PullRequest } from "../shared/pull-request";

// What a pull request read again as it changes is told by: the commits its branch is at here, and what
// Paseo says has become of it, and what it's into.
interface Told extends Pick<BranchAt, "here" | "pushed"> {
  state: PullRequest["state"];
  base: string | undefined;
}

// How many milliseconds after what's pushed isn't on the pull request yet, as GitHub takes a while to
// have it there, it's read again.
const soon = 5000;

// What reads the pull request again as it's told of.
export interface ReadsPushed {
  told: (told: Told) => void;
  // Reads it no more.
  stop: () => void;
}

function nothingToStop(): void {}

// Reads the pull request again, by what gives the commit it's then at, if that's read, once what it's told
// by is another than before, and once more a little later where that isn't the one pushed.
export function readsPushed(read: () => Promise<string | undefined>): ReadsPushed {
  let last: string | undefined;
  let readsNoMore = nothingToStop;

  function stop(): void {
    last = undefined;
    readsNoMore();
  }

  async function readAgain(now: string, pushed: string | null): Promise<void> {
    const head = await read();

    if (now === last && pushed !== null && head !== undefined && head !== pushed) {
      const later = setTimeout(() => {
        void read();
      }, soon);

      readsNoMore = () => {
        clearTimeout(later);
      };
    }
  }

  return {
    told: ({ here, pushed, state, base }) => {
      const now = JSON.stringify([here, pushed, state, base]);
      const isMoved = last !== undefined && now !== last;

      last = now;

      if (isMoved) {
        readsNoMore();
        void readAgain(now, pushed);
      }
    },
    stop,
  };
}
