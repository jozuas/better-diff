import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { pullApartRpc } from "../shared/pull-apart";
import { hashOf } from "./commits";
import { git } from "./git";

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

export async function readApart({
  directory,
  head,
  base,
}: RpcInput<typeof pullApartRpc>): Promise<RpcOutput<typeof pullApartRpc>> {
  const [here, there, onto] = await Promise.all([
    hashOf(directory, "HEAD"),
    hashOf(directory, head),
    hashOf(directory, base),
  ]);

  if (here === undefined || there === undefined) {
    return { apart: null };
  }

  const bases = onto === undefined ? [] : [onto];

  const [behind, ahead] = await Promise.all([
    countOf(directory, there, [here, ...bases]),
    countOf(directory, here, [there, ...bases]),
  ]);

  return { apart: { behind, ahead } };
}
