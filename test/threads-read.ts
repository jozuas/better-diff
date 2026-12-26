import type { RpcOutput } from "@getpaseo/plugin";

import { pullThreadsRead } from "../server/pull-threads";
import { pullThreadsRpc } from "../shared/pull-threads";
import type { ThreadsRead } from "../shared/pull-threads";
import { host } from "./github";

// The pull request withPull opens, as Paseo reads it.
export const pullRequest = {
  number: 1,
  branch: "fix-login",
  base: "main",
  repository: "ada/app",
  host,
  isGitHub: true,
};

type Fetch = Parameters<typeof pullThreadsRead>[0];

async function allHere(): Promise<null> {
  await Promise.resolve();

  return null;
}

// What's answered to a client that asks for the pull request's threads, as the RPC's schemas take and
// give it, with as many read at once as given, by a server that fetches commits so, or has them all.
export async function threadsAnswered(
  page?: number,
  fetchCommits: Fetch = allHere,
): Promise<RpcOutput<typeof pullThreadsRpc>> {
  const read = pullThreadsRead(fetchCommits, page);

  const answer = await read(pullThreadsRpc.input.parse({ directory: "/repository", pullRequest }));

  return pullThreadsRpc.output.parse(answer);
}

// What's read of the threads, which can be.
export async function threadsRead(page?: number, fetchCommits?: Fetch): Promise<ThreadsRead> {
  const answer = await threadsAnswered(page, fetchCommits);

  if (answer.kind !== "read") {
    throw new Error(`Expected threads, but got ${JSON.stringify(answer)}`);
  }

  return answer;
}
