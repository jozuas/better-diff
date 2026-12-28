import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { BranchAt, PullApart, pullApartRpc } from "../shared/pull-apart";
import { forkPointOf, hashOf, reaches } from "./commits";
import { checkedOut } from "./comparison";
import { git } from "./git";
import { pushedTo, tipsOf } from "./refs";
import type { Tip } from "./refs";
import { detached } from "./status-fields";
import { workedOn } from "./worked-on";

// How many commits the one has that none of the others has.
async function countOf(
  directory: string,
  commit: string,
  others: readonly string[],
): Promise<number> {
  const printed = await git(directory, "rev-list", [
    "--count",
    commit,
    ...others.map((other) => `^${other}`),
  ]);

  return Number(printed.toString());
}

// The remote's branch that the one checked out is pushed to, as last fetched or pushed, if it's pushed to
// one, and the repository has its commit. A remote's default branch, where git finds no other, is what the
// one checked out came off.
async function pushedOf(directory: string, branch: string | null): Promise<Tip | undefined> {
  const tips = await tipsOf(directory);

  const pushed = pushedTo(tips, branch, ...tips.map(({ names }) => names));

  const tip = tips.find(({ ref }) => ref === pushed);
  const commit = tip && (await hashOf(directory, tip.commit));

  return commit === undefined ? undefined : tip;
}

// Whether the branch has been at the commit.
async function hasBeenAt(directory: string, ref: string, commit: string): Promise<boolean> {
  const last = await forkPointOf(directory, ref, commit);

  return last === commit;
}

// Where the pull request's branch is on GitHub, by where it was read to be: where the remote's branch here
// is, once that's moved on from there, as the pull request is read again only after a push.
async function branchOnGitHub(
  directory: string,
  read: string,
  pushed: Tip | undefined,
): Promise<string> {
  const hasMoved =
    pushed !== undefined &&
    ((await reaches(directory, pushed.commit, read)) ||
      (await hasBeenAt(directory, pushed.ref, read)));

  return hasMoved ? pushed.commit : read;
}

// How HEAD and the pull request's branch on GitHub are apart.
export interface Apart {
  // None where the repository hasn't the branch's commit.
  apart: PullApart | null;
  at: BranchAt;
  // The last of HEAD's commits that the remote's branch here has had, if there's one.
  had: string | undefined;
}

// Reads that, by the commits the pull request's branch, and its base, were read to be at.
export async function apartOf(
  directory: string,
  { head, base }: Record<"head" | "base", string>,
): Promise<Apart> {
  const branch = await checkedOut(directory);

  const [here, pushed, read, onto] = await Promise.all([
    hashOf(directory, "HEAD"),
    pushedOf(directory, branch),
    hashOf(directory, head),
    hashOf(directory, base),
  ]);

  const at = {
    branch: branch ?? (await workedOn(directory, detached)),
    here: here ?? null,
    pushed: pushed?.commit ?? null,
    isOrigins: pushed?.ref.startsWith("refs/remotes/origin/") === true,
  };

  if (here === undefined || read === undefined) {
    return { apart: null, at, had: undefined };
  }

  const there = await branchOnGitHub(directory, read, pushed);
  const had = pushed && (await forkPointOf(directory, pushed.ref, here));
  const bases = onto === undefined ? [] : [onto];
  const published = had ?? pushed?.commit;

  const [behind, ahead, lost, wasThere] = await Promise.all([
    countOf(directory, there, [here, ...bases]),
    countOf(directory, here, [there, ...(published === undefined ? [] : [published]), ...bases]),
    had === undefined ? 0 : countOf(directory, had, [there, ...bases]),
    branch !== null && hasBeenAt(directory, branch, there),
  ]);

  if (lost > 0) {
    return { apart: { behind, ahead, rewritten: "onGitHub" }, at, had };
  }

  // Pushing by force would only take commits off GitHub where there are none here in their place.
  return behind > 0 && ahead > 0 && wasThere
    ? { apart: { behind: 0, ahead, rewritten: "here" }, at, had }
    : { apart: { behind, ahead }, at, had };
}

export async function readApart({
  directory,
  head,
  base,
}: RpcInput<typeof pullApartRpc>): Promise<RpcOutput<typeof pullApartRpc>> {
  const { apart, at } = await apartOf(directory, { head, base });

  return { apart, at };
}
