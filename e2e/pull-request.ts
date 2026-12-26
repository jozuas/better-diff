import type { RpcOutput } from "@getpaseo/plugin";
import type { Page } from "@playwright/test";

import { pullRequestRpc } from "../shared/pull-request";
import { answerInPage } from "./answering";

type Read = RpcOutput<typeof pullRequestRpc>;

// Has the page told of the workspace's pull request as given, as Paseo reads it from GitHub, though
// the page reloads, and gives what changes what it's told. Before the page connects.
export async function answerPullRequest(page: Page, first: Read): Promise<(read: Read) => void> {
  let now = first;

  await answerInPage(page, pullRequestRpc, () => now);

  return (read) => {
    now = read;
  };
}
