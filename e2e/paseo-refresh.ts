import { randomUUID } from "node:crypto";
import { once } from "node:events";

import { z } from "zod";

import { addressOf } from "./paseo";
import type { Daemon } from "./paseo";

const answer = z.object({
  type: z.literal("session"),
  message: z.object({
    type: z.literal("checkout.refresh.response"),
    payload: z.object({ success: z.boolean(), error: z.json() }),
  }),
});

type Answer = z.infer<typeof answer>["message"]["payload"];

// Has the daemon read the repository again, and look for its branch's pull request, as a client of its
// own, and waits until it has, once a page shows its workspace: it keeps nothing of one that none does.
// Paseo reads a repository as soon as it has a workspace, which can be before a test has made it what
// it's to be, and misses what changes from then until it watches it.
export async function refreshInPaseo(daemon: Daemon, repository: string): Promise<void> {
  const { url } = addressOf(daemon);
  const socket = new WebSocket(new URL("/ws", url.replace(/^http/u, "ws")));

  function send(message: Readonly<Record<string, z.core.util.JSONType>>): void {
    socket.send(JSON.stringify(message));
  }

  try {
    await once(socket, "open");

    const greeted = once(socket, "message");

    send({ type: "hello", clientId: randomUUID(), clientType: "cli", protocolVersion: 1 });
    // Only then does it take requests.
    await greeted;

    const refreshed = new Promise<Answer>((resolve) => {
      socket.addEventListener("message", ({ data }) => {
        const { success, data: heard } = answer.safeParse(JSON.parse(String(data)));

        if (success) {
          resolve(heard.message.payload);
        }
      });
    });

    send({
      type: "session",
      message: { type: "checkout.refresh.request", cwd: repository, requestId: randomUUID() },
    });

    const { success, error } = await refreshed;

    if (!success) {
      throw new Error(`Paseo didn't read ${repository} again: ${JSON.stringify(error)}`);
    }
  } finally {
    socket.close();
  }
}
