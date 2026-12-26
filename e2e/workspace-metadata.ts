import type { Page } from "@playwright/test";
import { z } from "zod";

// What the page keeps its latest connection to the daemon as.
const connection = "betterDiffE2eConnection";

const answer = z.object({ accepted: z.boolean(), metadata: z.record(z.string(), z.json()) });

type Metadata = z.infer<typeof answer>["metadata"];

// Gives what sets keys of a workspace's metadata, as another version of the plugin does, and gives all
// the workspace's metadata then, through the page's own connection to the daemon. Before the page
// connects.
export async function metadataSetter(
  page: Page,
  workspace: string,
): Promise<(patch: Metadata) => Promise<Metadata>> {
  await page.addInitScript(`(() => {
    const send = WebSocket.prototype.send;

    WebSocket.prototype.send = function (data) {
      // Only once the daemon has answered the page's greeting does it take requests.
      if (typeof data === "string" && JSON.parse(data).type === "session") {
        window.${connection} = this;
      }

      send.call(this, data);
    };
  })()`);

  return async (patch) => {
    const requestId = `metadata-${Date.now()}-${Math.random()}`;

    const request = {
      type: "session",
      message: {
        type: "workspace.metadata.update.request",
        workspaceId: workspace,
        patch,
        requestId,
      },
    };

    await page.waitForFunction(`window.${connection} !== undefined`);

    const answered = await page.evaluate(`new Promise((resolve) => {
      const socket = window.${connection};

      const hear = ({ data }) => {
        const message = typeof data === "string" ? JSON.parse(data).message : undefined;

        if (message?.payload?.requestId === ${JSON.stringify(requestId)}) {
          socket.removeEventListener("message", hear);
          resolve(message.payload);
        }
      };

      socket.addEventListener("message", hear);
      socket.send(${JSON.stringify(JSON.stringify(request))});
    })`);

    const { accepted, metadata } = answer.parse(answered);

    if (!accepted) {
      throw new Error("The daemon refused to set the workspace's metadata.");
    }

    return metadata;
  };
}
