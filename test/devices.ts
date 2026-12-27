import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { vi } from "vitest";

import { leftWrites } from "../client/left-writes";
import type { PageStorage } from "../client/left-writes";
import { reviewingThrough } from "../client/workspace-review";
import type { Reviewing } from "../client/workspace-review";
import { messageItem } from "../server/attempt-contents";
import { postingOn } from "../server/attempts";
import type { Started } from "../server/attempts";
import { reviewsKept } from "../server/reviews";
import { inTurns } from "../server/workspace-metadata";
import { toldIn } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { reviewChangeRpc } from "../shared/review";
import type { Review } from "../shared/review";
import { pageStorage } from "./page-storage";
import type { ReviewHost } from "./review-host";
import { hostWith, keptReview } from "./review-writes";

// What a device's connection to the host does with what crosses it: has it cross, though nothing sent
// arrives before it's let to, or loses it, or loses only what the host answers and tells it.
type Network = "up" | "down" | "deaf";

// A device with a workspace open in the plugin, whose page reloads.
export interface Device {
  review: () => Reviewing;
  // Its connection from now on. One that's up again hears of the workspace as it is, as Paseo asks for it.
  connect: (network: Network) => void;
  // Lets the oldest of what it's sent arrive, or has it hear the oldest of what the host told it.
  arrive: () => void;
  hear: () => void;
  // Reloads its page, once what it sent has arrived, or never will.
  reload: (arrives: boolean) => void;
  // Whether nothing's on its way.
  isQuiet: () => boolean;
}

interface Page {
  review: Reviewing;
  // Lets each that it's sent, the oldest first, arrive, or never.
  sent: ((arrives: boolean) => void)[];
  told: Metadata[];
}

function deviceOn(host: ReviewHost, reviews: ReturnType<typeof reviewsKept>): Device {
  const storage: PageStorage = pageStorage();
  let network: Network = "up";

  async function change(
    sent: Page["sent"],
    write: RpcInput<typeof reviewChangeRpc>,
  ): Promise<RpcOutput<typeof reviewChangeRpc>> {
    const input = reviewChangeRpc.input.parse(structuredClone(write));

    const arrives =
      network !== "down" &&
      (await new Promise<boolean>((resolve) => {
        sent.push(resolve);
      }));

    if (!arrives) {
      throw new Error("The host can't be reached.");
    }

    const answer = await reviews.change(input, { paseo: host.paseo });

    if (network !== "up") {
      throw new Error("The host's answer is lost.");
    }

    return reviewChangeRpc.output.parse(answer);
  }

  function opened(): Page {
    const sent: Page["sent"] = [];

    const review = reviewingThrough(
      "w",
      {
        current: {
          change: async (write) => {
            const answer = await change(sent, write);

            return answer;
          },
          failed: () => {},
        },
      },
      leftWrites("w", storage),
    );

    const now = network === "up" ? [host.metadata("w") ?? {}] : [];

    review.resend();

    return { review, sent, told: now };
  }

  let page = opened();

  host.watch("w", (metadata) => {
    if (network === "up") {
      page.told.push(metadata);
    }
  });

  return {
    review: () => page.review,
    connect: (next) => {
      if (next === "up" && network !== "up") {
        page.told = [host.metadata("w") ?? {}];
      }

      if (next === "down") {
        for (const arrive of page.sent.splice(0)) {
          arrive(false);
        }
      }

      network = next;
    },
    arrive: () => {
      page.sent.shift()?.(true);
    },
    hear: () => {
      const metadata = network === "up" ? page.told.shift() : undefined;

      if (metadata !== undefined) {
        page.review.told(toldIn(metadata, page.review.writer));
      }
    },
    reload: (arrives) => {
      page.review.leave();

      for (const arrive of page.sent.splice(0)) {
        arrive(arrives);
      }

      page = opened();
    },
    isQuiet: () => page.sent.length === 0 && page.told.length === 0,
  };
}

// Devices with one workspace open, on one host.
interface Devices {
  devices: Device[];
  // What the host keeps.
  kept: () => Review;
  // Has what the message says no longer pend, as it's posted by itself.
  post: (message: string) => Promise<void>;
  // Once each is connected, and has sent all it has and heard all it's told.
  settle: () => Promise<void>;
}

// The attempt that posts the message by itself.
function startedOf(message: Started["message"]): Started {
  return {
    comments: [],
    replies: [],
    message,
    state: "started",
    at: 0,
    pullRequest: { host: "github.com", repository: "ada/app", number: 12 },
    commit: "a".repeat(40),
    verdict: "COMMENT",
    last: null,
    review: null,
  };
}

// What's under way goes as far as it can.
export async function goOn(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

export function devicesOn(count: number): Devices {
  const host = hostWith();
  const turns = inTurns();
  const reviews = reviewsKept(turns);
  const devices = Array.from({ length: count }, () => deviceOn(host, reviews));

  async function finish(rounds: number): Promise<void> {
    for (const device of devices) {
      device.arrive();
      device.hear();
    }

    await vi.advanceTimersByTimeAsync(devices.every((device) => device.isQuiet()) ? 5000 : 0);

    if (rounds > 0) {
      await finish(devices.every((device) => device.isQuiet()) ? rounds - 1 : rounds);
    }
  }

  return {
    devices,
    kept: () => keptReview(host),
    post: async (message) => {
      const sent = startedOf(messageItem(message, message));

      await postingOn(host.paseo, "w", turns).clear("1a", sent, sent);
    },
    settle: async () => {
      for (const device of devices) {
        device.connect("up");
      }

      await finish(3);
    },
  };
}
