import { expect, test } from "vitest";

import { isHeld } from "./held-keys";
import type { Command } from "./keymap";

const plain = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

test.each<Command>([
  "stage",
  "discard",
  "stageFile",
  "discardFile",
  "reviewed",
  "comment",
  "nextComment",
  "previousComment",
  "nextThread",
  "previousThread",
  "olderCommit",
  "newerCommit",
  "reply",
  "resolve",
  "onGitHub",
  "send",
  "openAgent",
  "sendThreads",
  "edit",
  "delete",
  "show",
  "discardReview",
  "menu",
  "more",
  "moreFile",
  "keep",
  "submit",
  "nextVerdict",
  "previousVerdict",
])("%s runs once however long its key is held down", (command) => {
  expect(isHeld(command, { ...plain, key: "x", code: "KeyX", repeat: true })).toBe(true);
  expect(isHeld(command, { ...plain, key: "x", code: "KeyX", repeat: false })).toBe(false);
});

test.each<Command>(["down", "up", "extendDown", "collapse", "single", "filter", "fold", "cancel"])(
  "%s runs again and again while its key is held down",
  (command) => {
    expect(isHeld(command, { ...plain, key: "x", code: "KeyX", repeat: true })).toBe(false);
  },
);
