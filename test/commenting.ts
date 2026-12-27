import { vi } from "vitest";

import { controlsStore } from "../client/controls";
import type { Questions } from "../client/questions";
import type { Review } from "../client/review-context";

// What changes a view's review, and asks before it does, none of which does anything.
export function idleReview(): Omit<Review, "commentsIn" | "commentedOn" | "editing" | "revealing"> {
  const { state, subscribe } = controlsStore();

  return {
    base: undefined,
    changes: { pending: new Map(), written: undefined },
    onStart: vi.fn<Review["onStart"]>(),
    onEdit: vi.fn<Review["onEdit"]>(),
    written: vi.fn<Review["written"]>(),
    onWrite: vi.fn<Review["onWrite"]>(),
    asks: false,
    onCancel: vi.fn<Review["onCancel"]>(),
    onSave: vi.fn<Review["onSave"]>(),
    onDelete: vi.fn<Review["onDelete"]>(),
    onSend: vi.fn<Review["onSend"]>(),
    onStep: vi.fn<Review["onStep"]>(),
    onVisit: vi.fn<Review["onVisit"]>(),
    questions: {
      state,
      subscribe,
      ask: vi.fn<Questions["ask"]>(),
      cancel: vi.fn<Questions["cancel"]>(),
    },
  };
}
