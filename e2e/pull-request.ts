import type { RpcOutput } from "@getpaseo/plugin";
import type { Page } from "@playwright/test";

import type { pullRequestRpc } from "../shared/pull-request";

type Read = RpcOutput<typeof pullRequestRpc>;

const kept = "better-diff-e2e-pull-request";

// Has the page's connection to the daemon answer each request for the workspace's pull request the
// page sends the plugin's server as is kept, which it starts as given.
function answering(first: Read): string {
  return `(() => {
    try {
      if (sessionStorage.getItem(${JSON.stringify(kept)}) === null) {
        sessionStorage.setItem(${JSON.stringify(kept)}, ${JSON.stringify(JSON.stringify(first))});
      }
    } catch {
      return;
    }

    const send = WebSocket.prototype.send;

    WebSocket.prototype.send = function (data) {
      let request;

      try {
        request = typeof data === "string" ? JSON.parse(data).message : undefined;
      } catch {
        request = undefined;
      }

      if (
        request?.type !== "plugin.rpc.invoke.request" ||
        request.method !== "pull-request.read"
      ) {
        send.call(this, data);

        return;
      }

      const output = JSON.parse(sessionStorage.getItem(${JSON.stringify(kept)}));

      const answer = JSON.stringify({
        type: "session",
        message: {
          type: "plugin.rpc.invoke.response",
          payload: { requestId: request.requestId, output },
        },
      });

      setTimeout(() => {
        this.dispatchEvent(new MessageEvent("message", { data: answer }));
      }, 0);
    };
  })()`;
}

// Has the daemon answer each request for the workspace's pull request the page sends the plugin's
// server as given, as Paseo reads it from GitHub, though the page reloads, and gives what changes
// the answer. Before the page connects.
export async function answerPullRequest(
  page: Page,
  first: Read,
): Promise<(read: Read) => Promise<void>> {
  await page.addInitScript(answering(first));

  return async (read) => {
    await page.evaluate(
      `sessionStorage.setItem(${JSON.stringify(kept)}, ${JSON.stringify(JSON.stringify(read))})`,
    );
  };
}
