import { vi } from "vitest";
import type { Mock } from "vitest";

import { leftWrites } from "../client/left-writes";
import type { PageStorage } from "../client/left-writes";
import { reviewingThrough } from "../client/workspace-review";
import type { Reviewing } from "../client/workspace-review";
import type { Heard } from "../client/writing";
import type { Told } from "../shared/kept-review";
import type { Review, ReviewChange, ReviewComment } from "../shared/review";
import { pageStorage } from "./page-storage";

export const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

export const added: ReviewChange = { kind: "add", comment };

// The message typed over what it said.
export function typed(text: string, said = ""): ReviewChange {
  return { kind: "message", text, said };
}

export const deleted: ReviewChange = { kind: "delete", id: 2 };

interface Answer {
  resolve: () => void;
  reject: (error: Error) => void;
}

// A view whose writes are answered as the test says, each time it sends some, and which leaves them
// in the storage as its page goes away.
interface AnsweredView {
  review: Reviewing;
  // The writes it sent, each time it sent some.
  sent: { write: number; changes: ReviewChange[] }[][];
  // What it heard as it was told of the workspace.
  heard: Mock<(heard: Heard<Review, ReviewChange>) => void>;
  // What it said of those that couldn't be kept.
  failed: Mock<() => void>;
  // Answers what was sent at the index, the last by default: kept, or not.
  keep: (at?: number) => Promise<void>;
  fail: (at?: number) => Promise<void>;
}

export function viewOf(storage: PageStorage = pageStorage()): AnsweredView {
  const answers: Answer[] = [];
  const sent: AnsweredView["sent"] = [];
  const failed = vi.fn<() => void>();
  const heard = vi.fn<(heard: Heard<Review, ReviewChange>) => void>();

  const review = reviewingThrough(
    "w",
    {
      current: {
        change: async ({ writes }) => {
          sent.push(writes);

          await new Promise<void>((resolve, reject) => {
            answers.push({ resolve, reject });
          });

          return {};
        },
        failed,
        heard,
      },
    },
    leftWrites("w", storage),
  );

  return {
    review,
    sent,
    failed,
    heard,
    keep: async (at = -1) => {
      answers.at(at)?.resolve();
      await vi.advanceTimersByTimeAsync(0);
    },
    fail: async (at = -1) => {
      answers.at(at)?.reject(new Error("The host can't be reached."));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

export function told(review: Review, taken = 0): Told {
  return { taken, review };
}

// Makes the changes, and records once they're kept.
export function changing(
  review: Reviewing,
  kept: string[],
  name: string,
  ...changes: ReviewChange[]
): void {
  async function change(): Promise<void> {
    await review.change(...changes);
    kept.push(name);
  }

  void change();
}
