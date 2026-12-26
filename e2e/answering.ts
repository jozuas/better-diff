import type { PluginRpcContract, RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { Page } from "@playwright/test";

import { pluginId } from "./paseo";

// Has the page's connection to the daemon answer each request for the method that the page sends the
// plugin's server with what the page's function with the name gives for what it asks.
function answeringWith(method: string, given: string): string {
  return `(() => {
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
        request.pluginId !== ${JSON.stringify(pluginId)} ||
        request.method !== ${JSON.stringify(method)}
      ) {
        send.call(this, data);

        return;
      }

      void window[${JSON.stringify(given)}](request.input).then((output) => {
        const answer = JSON.stringify({
          type: "session",
          message: {
            type: "plugin.rpc.invoke.response",
            payload: { requestId: request.requestId, output },
          },
        });

        this.dispatchEvent(new MessageEvent("message", { data: answer }));
      });
    };
  })()`;
}

// Has each request for the method that the page sends the plugin's server answered as `answer` does,
// though the page reloads, rather than by the server, as for what no daemon a test runs can be
// brought to answer. Before the page connects.
export async function answerInPage<Contract extends PluginRpcContract>(
  page: Page,
  { name }: Contract,
  answer: (input: RpcInput<Contract>) => RpcOutput<Contract> | Promise<RpcOutput<Contract>>,
): Promise<void> {
  const given = `betterDiffEndToEnd ${name}`;

  await page.exposeFunction(given, answer);
  await page.addInitScript(answeringWith(name, given));
}
