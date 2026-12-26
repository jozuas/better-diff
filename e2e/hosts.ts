import type { BrowserContext, Page } from "@playwright/test";

// This computer, by any of its names, as Paseo reaches its daemon by another than it's opened at.
const here = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;

// Keeps what the context's pages ask any host but the daemon at the address from leaving the browser,
// whichever page asks, but for what a test answers itself, and gives all that's been asked so far.
// Another daemon on this computer, as the user's own, is another host. A WebSocket to one is among
// what's asked, but connects.
export async function askedElsewhere(context: BrowserContext, address: string): Promise<string[]> {
  const { port } = new URL(address);
  const asked: string[] = [];

  function isElsewhere(url: URL): boolean {
    return (
      /^(?:http|ws)s?:$/u.test(url.protocol) && (url.port !== port || !here.test(url.hostname))
    );
  }

  function watch(page: Page): void {
    page.on("websocket", (socket) => {
      if (isElsewhere(new URL(socket.url()))) {
        asked.push(socket.url());
      }
    });
  }

  for (const page of context.pages()) {
    watch(page);
  }

  context.on("page", watch);

  await context.route(isElsewhere, async (route) => {
    asked.push(route.request().url());
    await route.abort();
  });

  return asked;
}
