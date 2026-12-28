import { vi } from "vitest";

import { leftReplies, leftWrites } from "../client/left-writes";
import type { PageStorage } from "../client/left-writes";
import { repliesThrough } from "../client/workspace-replies";
import type { WrittenReplies } from "../client/workspace-replies";
import { reviewingThrough } from "../client/workspace-review";
import type { Reviewing } from "../client/workspace-review";
import { messageItem } from "../server/attempt-contents";
import { postingOn } from "../server/attempts";
import type { Started } from "../server/attempts";
import { repliesKept } from "../server/replies";
import { reviewsKept } from "../server/reviews";
import { inTurns } from "../server/workspace-metadata";
import { repliesKeptIn, repliesToldIn } from "../shared/kept-replies";
import type { KeptReplies } from "../shared/kept-replies";
import { toldIn } from "../shared/kept-review";
import type { Metadata } from "../shared/kept-review";
import { replyChangeRpc } from "../shared/replies";
import { reviewChangeRpc } from "../shared/review";
import type { Review } from "../shared/review";
import { pageStorage } from "./page-storage";
import type { ReviewHost } from "./review-host";
import { hostWith, keptReview } from "./review-writes";

// What a device's connection to the host does with what crosses it: has it cross, though nothing sent
// arrives before it's let to, or loses it, or loses only what the host answers and tells it.
type Network = "up" | "down" | "deaf";

function failed(): void {}

// A device with a workspace open in the plugin, whose page reloads.
export interface Device {
  review: () => Reviewing;
  replies: () => WrittenReplies;
  // Its connection from now on. One that's up again hears of the workspace as it is, as Paseo asks for it.
  connect: (network: Network) => void;
  // Lets the oldest of what it's sent arrive, or has it hear the oldest of what the host told it.
  arrive: () => void;
  hear: () => void;
  // Hides its page, as behind another.
  hide: () => void;
  // Reloads its page, once what it sent has arrived, or never will.
  reload: (arrives: boolean) => void;
  // Whether nothing's on its way.
  isQuiet: () => boolean;
}

interface Page {
  review: Reviewing;
  replies: WrittenReplies;
  // Lets each that it's sent, the oldest first, arrive, or never.
  sent: ((arrives: boolean) => void)[];
  told: Metadata[];
}

function deviceOn(
  host: ReviewHost,
  {
    reviews,
    replies,
  }: { reviews: ReturnType<typeof reviewsKept>; replies: ReturnType<typeof repliesKept> },
): Device {
  const storage: PageStorage = pageStorage();
  let network: Network = "up";

  // Has the host keep what's sent, once that has arrived, and answer.
  async function across(
    sent: Page["sent"],
    keep: () => Promise<void>,
  ): Promise<Record<string, never>> {
    const arrives =
      network !== "down" &&
      (await new Promise<boolean>((resolve) => {
        sent.push(resolve);
      }));

    if (!arrives) {
      throw new Error("The host can't be reached.");
    }

    await keep();

    if (network !== "up") {
      throw new Error("The host's answer is lost.");
    }

    return {};
  }

  function opened(): Page {
    const sent: Page["sent"] = [];
    const context = { paseo: host.paseo };

    const review = reviewingThrough(
      "w",
      {
        current: {
          change: async (write) => {
            const input = reviewChangeRpc.input.parse(structuredClone(write));

            const answer = await across(sent, async () => {
              await reviews.change(input, context);
            });

            return answer;
          },
          failed,
        },
      },
      leftWrites("w", storage),
    );

    const written = repliesThrough(
      "w",
      {
        current: {
          change: async (write) => {
            const input = replyChangeRpc.input.parse(structuredClone(write));

            const answer = await across(sent, async () => {
              await replies.change(input, context);
            });

            return answer;
          },
          failed,
        },
      },
      leftReplies("w", storage),
    );

    const now = network === "up" ? [host.metadata("w") ?? {}] : [];

    review.resend();
    written.resend();

    return { review, replies: written, sent, told: now };
  }

  let page = opened();

  function hide(): void {
    page.review.leave();
    page.replies.leave();
  }

  host.watch("w", (metadata) => {
    if (network === "up") {
      page.told.push(metadata);
    }
  });

  return {
    review: () => page.review,
    replies: () => page.replies,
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
        page.replies.told(repliesToldIn(metadata, page.replies.writer));
      }
    },
    hide,
    reload: (arrives) => {
      hide();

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
  replies: () => KeptReplies["replies"];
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
  const servers = { reviews: reviewsKept(turns), replies: repliesKept(turns) };
  const devices = Array.from({ length: count }, () => deviceOn(host, servers));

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
    replies: () => {
      const kept = repliesKeptIn(host.metadata("w"));

      return kept === "unreadable" ? [] : kept.replies;
    },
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
