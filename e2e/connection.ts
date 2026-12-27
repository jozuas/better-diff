import type { Page } from "@playwright/test";

// What cuts the page off from the daemon, and lets it connect again, which it does by itself, some seconds
// later.
interface Connection {
  cut: () => Promise<void>;
  restore: () => void;
}

// What comes between the page and the daemon once it's told to, as where the host can't be reached. Before
// the page connects.
export async function connectionOf(page: Page): Promise<Connection> {
  const closings: (() => Promise<void>)[] = [];
  let isCut = false;

  await page.routeWebSocket(/./u, async (socket) => {
    if (isCut) {
      await socket.close({ code: 1011 });

      return;
    }

    const server = socket.connectToServer();

    closings.push(async () => {
      await Promise.all([socket.close({ code: 1011 }), server.close()]);
    });
  });

  return {
    cut: async () => {
      isCut = true;
      await Promise.all(
        closings.splice(0).map(async (close) => {
          await close();
        }),
      );
    },
    restore: () => {
      isCut = false;
    },
  };
}
