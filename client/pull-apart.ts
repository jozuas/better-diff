import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { keepPreviousData, skipToken } from "@tanstack/react-query";
import type { SkipToken } from "@tanstack/react-query";
import { createContext } from "react";

import type { BranchAt, PullApart, pullApartRpc } from "../shared/pull-apart";
import { isPullOf } from "../shared/pull-request";
import type { PullRequest } from "../shared/pull-request";
import type { ThreadsRead } from "../shared/pull-threads";
import type { Committed } from "./committed-files";
import { worktreeGroups } from "./groups";
import type { WorktreeGroup } from "./groups";
import { commitsOf } from "./refresh";

// How far they're apart, if it's known, and the commits here that's by.
interface ApartRead {
  apart: PullApart | null;
  at: BranchAt;
}

// The same, where it was read while HEAD was on the pull request's branch, rather than on another checked
// out since, or before.
export function apartOn(
  pullRequest: PullRequest | undefined,
  read: ApartRead | undefined,
): Partial<ApartRead> {
  return pullRequest && read && isPullOf(pullRequest, read.at.branch) ? read : {};
}

type AskApart = (input: RpcInput<typeof pullApartRpc>) => Promise<RpcOutput<typeof pullApartRpc>>;

// The query of how far HEAD and the pull request's branch are apart, as TanStack Query takes it.
interface ApartQuery {
  queryKey: string[];
  queryFn: (() => Promise<ApartRead>) | SkipToken;
  staleTime: number;
  placeholderData: typeof keepPreviousData;
}

// The query of how far the directory's HEAD and the pull request's branch are apart, as that was last
// read, asked of git alone, again as the commits change, and once one that couldn't be fetched may be
// here. Until it's answered, they're as far as they were.
export function apartQuery(
  directory: string,
  read: Pick<ThreadsRead, "head" | "base" | "unfetched"> | undefined,
  ask: AskApart,
): ApartQuery {
  return {
    queryKey: [
      ...commitsOf(directory),
      "pull request apart",
      JSON.stringify(read && [read.head, read.base, read.unfetched]),
    ],
    queryFn:
      read === undefined
        ? skipToken
        : async () => {
            const { head, base } = read;
            const answer = await ask({ directory, head, base });

            return answer;
          },
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  };
}

// The panel's, around all that it shows: null where the pull request's commit isn't here, and undefined
// until it's known, and where there's none.
export const PullApartContext = createContext<PullApart | null | undefined>(undefined);

// Whether there are commits on GitHub that aren't here, as far as that's known.
export function isBehind(apart: PullApart | null | undefined): boolean {
  return apart === null || (apart?.behind ?? 0) > 0;
}

// Whether commits on GitHub that aren't here are for Paseo to fetch, as it does by itself, or by hand.
export type Unfetched = "byPaseo" | "byHand";

// Which of those they are, while git has yet to fetch them, by where the pull request's branch was last
// read to be there, and the remote's branch here is: until it has, Paseo has none to pull.
export function unfetchedOf(
  apart: PullApart | null | undefined,
  at: Pick<BranchAt, "pushed" | "isOrigins"> | undefined,
  head: string | undefined,
): Unfetched | undefined {
  if (!isBehind(apart) || !at || at.pushed === null || at.pushed === head) {
    return undefined;
  }

  return at.isOrigins ? "byPaseo" : "byHand";
}

// The same, around all that the panel shows.
export const UnfetchedContext = createContext<Unfetched | undefined>(undefined);

// Which commits aren't here, while there are some, as they're counted.
function missing(apart: PullApart | null | undefined): string | undefined {
  if (!isBehind(apart)) {
    return undefined;
  }

  if (!apart) {
    return "Commits";
  }

  return apart.behind === 1 ? "1 commit" : `${apart.behind} commits`;
}

// What's said among other things of commits that were rewritten.
const rewrittenSaid = {
  here: "Rewritten here, not pushed",
  onGitHub: "Rewritten on GitHub",
};

// What's said of the commits on GitHub that aren't here, while there are some, or that either's were
// rewritten, among other things.
export function behindSaid(apart: PullApart | null | undefined): string | undefined {
  if (apart?.rewritten !== undefined) {
    return rewrittenSaid[apart.rewritten];
  }

  const commits = missing(apart);

  return commits === undefined
    ? undefined
    : `${commits} on GitHub ${apart?.behind === 1 ? "isn't" : "aren't"} here`;
}

// The same, on its own.
export function behindText(apart: PullApart | null | undefined): string | undefined {
  const said = behindSaid(apart);

  return said === undefined || apart?.rewritten !== undefined ? said : `${said} yet`;
}

// What the tab says of the same over all it lists, and what to do about it, with the command to run, if
// there's one: what `git pull` would do to commits rewritten is merge those they were before back in.
export function apartNotice(
  apart: PullApart | null | undefined,
  unfetched: Unfetched | undefined,
): { said: string; advice: string; command?: string } | undefined {
  const said = behindSaid(apart);

  if (said === undefined) {
    return undefined;
  }

  if (apart?.rewritten !== undefined) {
    return apart.rewritten === "here"
      ? {
          said: "You've rewritten commits that are on GitHub",
          advice: "Push with:",
          command: "git push --force-with-lease",
        }
      : {
          said: "The branch was rewritten on GitHub",
          advice: "Take it over with:",
          command: "git pull --rebase",
        };
  }

  const isOne = apart?.behind === 1;
  const them = isOne ? "it" : "them";

  if (unfetched === undefined) {
    return { said, advice: `Pull the branch to see what ${isOne ? "it changes" : "they change"}.` };
  }

  return {
    said,
    advice:
      unfetched === "byPaseo"
        ? `Paseo hasn't fetched ${them} yet. Pull in Paseo once it has, or run:`
        : `Paseo doesn't fetch ${them} by itself. Pull with:`,
    command: "git pull",
  };
}

// What's said of the commits that aren't here at the end of a row that says what's changed here, which
// those rewritten here change nothing of.
export function missingText(apart: PullApart | null | undefined): string | undefined {
  if (apart?.rewritten === "onGitHub") {
    return rewrittenSaid.onGitHub;
  }

  const commits = missing(apart);

  return commits === undefined ? undefined : `${commits} not here`;
}

// What's said of the commits here that aren't on GitHub, while there are some, and nothing else says so.
export function unpushedText(apart: PullApart | null | undefined): string | undefined {
  if (!apart || apart.ahead === 0 || apart.rewritten === "here") {
    return undefined;
  }

  return apart.ahead === 1
    ? "1 commit isn't pushed yet"
    : `${apart.ahead} commits aren't pushed yet`;
}

// How many files here have changes that aren't committed, once they're listed.
export function uncommittedFiles(
  listed: Readonly<Record<WorktreeGroup, readonly string[]>> | undefined,
): number {
  return listed === undefined ? 0 : new Set(worktreeGroups.flatMap((group) => listed[group])).size;
}

// What's said of those, by how many there are, while there are some.
export function uncommittedText(files: number): string | undefined {
  if (files === 0) {
    return undefined;
  }

  return files === 1 ? "1 file isn't committed" : `${files} files aren't committed`;
}

// What Commits says over its groups: which commits on GitHub aren't here, or that either's were
// rewritten, and then which of those here aren't there, as neither of the two can then just take the
// other's. Nothing where the row above has said which aren't here, and there's no more to say.
export function apartText(
  apart: PullApart | null | undefined,
  isSaidAbove: boolean,
): string | undefined {
  const behind = behindText(apart);
  const unpushed = unpushedText(apart);

  if (behind !== undefined && unpushed !== undefined) {
    return `${behind} \u00B7 ${unpushed}`;
  }

  return isSaidAbove && missingText(apart) !== undefined ? undefined : behind;
}

// What the view says of the committed files where there are none. Those changed since the last review
// may yet be on GitHub alone, so it says while there are commits there that aren't here.
export function emptyText(
  { empty, reviewed }: Pick<Committed, "empty" | "reviewed">,
  apart: PullApart | null | undefined,
): string {
  const behind = reviewed && behindText(apart);

  return behind === undefined ? empty : `${empty} \u00B7 ${behind}`;
}
