import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { pullApartRpc } from "../shared/pull-apart";
import { hashOf } from "./commits";
import { checkedOut } from "./comparison";
import { git } from "./git";
import { pushedTo, tipsOf } from "./refs";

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

// The commit the remote's branch that the one checked out is pushed to is at, as last fetched or pushed, if
// it's pushed to one, and the repository has it.
async function pushedOf(directory: string): Promise<string | undefined> {
  const [tips, branch] = await Promise.all([tipsOf(directory), checkedOut(directory)]);
  const pushed = pushedTo(tips, branch, []);

  return pushed === undefined ? undefined : hashOf(directory, pushed);
}

export async function readApart({
  directory,
  head,
  base,
}: RpcInput<typeof pullApartRpc>): Promise<RpcOutput<typeof pullApartRpc>> {
  const [here, pushed, there, onto] = await Promise.all([
    hashOf(directory, "HEAD"),
    pushedOf(directory),
    hashOf(directory, head),
    hashOf(directory, base),
  ]);

  const at = { here: here ?? null, pushed: pushed ?? null };

  if (here === undefined || there === undefined) {
    return { apart: null, at };
  }

  const bases = onto === undefined ? [] : [onto];
  const published = pushed === undefined ? [] : [pushed];

  const [behind, ahead] = await Promise.all([
    countOf(directory, there, [here, ...bases]),
    countOf(directory, here, [there, ...published, ...bases]),
  ]);

  return { apart: { behind, ahead }, at };
}
