import type { Page } from "@playwright/test";

// Whether the page refuses a method's requests, as it starts and as it's told to.
type Refuses = "refusing" | "allowed";

// Where the page keeps whether it refuses the method's requests, across reloads, and how many it
// has refused.
function keysOf(method: string) {
  return {
    refuses: `better-diff-e2e-refusing-${method}`,
    refused: `better-diff-e2e-refused-${method}`,
  };
}

// Has the page's connection to the daemon refuse each request of the method it sends the plugin's
// server, with the error the daemon answers a request it can't serve with, while it keeps that it
// refuses them, which it starts as given, and count those it refuses.
function refusal(method: string, from: Refuses): string {
  const { refuses, refused } = keysOf(method);

  return `(() => {
    const refuses = () => {
      try {
        return sessionStorage.getItem(${JSON.stringify(refuses)}) === "refusing";
      } catch {
        return false;
      }
    };

    try {
      if (sessionStorage.getItem(${JSON.stringify(refuses)}) === null) {
        sessionStorage.setItem(${JSON.stringify(refuses)}, ${JSON.stringify(from)});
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
        refuses() &&
        request?.type === "plugin.rpc.invoke.request" &&
        request.method === ${JSON.stringify(method)}
      ) {
        const answer = JSON.stringify({
          type: "session",
          message: {
            type: "rpc_error",
            payload: { requestId: request.requestId, error: "The host can't be reached." },
          },
        });

        sessionStorage.setItem(
          ${JSON.stringify(refused)},
          String(Number(sessionStorage.getItem(${JSON.stringify(refused)})) + 1),
        );

        setTimeout(() => {
          this.dispatchEvent(new MessageEvent("message", { data: answer }));
        }, 0);

        return;
      }

      send.call(this, data);
    };
  })()`;
}

// What has the page refuse a method's requests, or let them through, and says how many it refused.
interface Refusing {
  refuse: () => Promise<void>;
  allow: () => Promise<void>;
  refused: () => Promise<number>;
}

// Has the daemon refuse each request of the method the page sends the plugin's server, as where
// the host can't be reached, though the page reloads, from the start or once it's told to, until
// it's told to let them through. Before the page connects. In the page itself, not by routing its
// connection, which Playwright passes through the test.
async function refusing(page: Page, method: string, from: Refuses): Promise<Refusing> {
  const { refuses, refused } = keysOf(method);

  await page.addInitScript(refusal(method, from));

  async function told(now: Refuses): Promise<void> {
    await page.evaluate(`sessionStorage.setItem(${JSON.stringify(refuses)}, "${now}")`);
  }

  return {
    refuse: async () => {
      await told("refusing");
    },
    allow: async () => {
      await told("allowed");
    },
    refused: async () => {
      const count = await page.evaluate(
        `Number(sessionStorage.getItem(${JSON.stringify(refused)}))`,
      );

      return Number(count);
    },
  };
}

// Has the daemon refuse each change of a review the page sends the plugin's server until the
// function it gives is called, and lets those after through.
export async function refuseChanges(page: Page): Promise<() => Promise<void>> {
  const changes = await refusing(page, "review.change", "refusing");

  return changes.allow;
}

// Has the daemon refuse each read of a selected commit the page sends the plugin's server once
// it's told to, until it's told to let them through.
export async function refuseCommitReads(page: Page): Promise<Refusing> {
  const reads = await refusing(page, "commits.read", "allowed");

  return reads;
}

// Has the daemon refuse each read of the commit what's typed in a picker names once it's told to.
export async function refuseResolving(page: Page): Promise<Refusing> {
  const reads = await refusing(page, "commits.resolve", "allowed");

  return reads;
}

// Has the daemon refuse to keep any base the page sends the plugin's server to keep.
export async function refuseKeeping(page: Page): Promise<void> {
  await refusing(page, "base.keep", "refusing");
}

// Has the daemon never answer the review the page has the plugin's server post, once it's told to, as
// where the host can't be reached any more.
export async function losePosts(page: Page): Promise<Refusing> {
  const posts = await refusing(page, "review.post", "allowed");

  return posts;
}
