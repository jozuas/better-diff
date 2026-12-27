import { expect, test } from "vitest";

import { pullThread, threadsRead } from "../test/pull-threads";
import { threadsPrompt } from "./thread-prompt";
import type { SentThread } from "./thread-prompt";

const { url } = threadsRead();

// Threads of someone else's pull request, which grace reads, and of her own.
const pull = { number: 12, url, viewer: "grace", isOwn: false };
const own = { ...pull, isOwn: true };

const thread: SentThread = {
  thread: pullThread(),
  path: "a.txt",
  place: undefined,
  target: { path: "a.txt", side: "new", line: 1 },
};

const both = [thread, { ...thread, path: "b.txt" }];

test("on someone else's pull request, an agent's told what the user's note is about, which is all it's asked, and to change nothing unasked", () => {
  const paragraphs = threadsPrompt({ pull, threads: [thread], replies: [] }, "Is it so?").split(
    "\n\n",
  );

  expect(paragraphs.slice(0, 2)).toStrictEqual([
    "Is it so?",
    `This is about the review thread below, on someone else's pull request, #12, "${url}". Change files only if I've asked you to.`,
  ]);
  expect(paragraphs).toContain('The thread is on the file "a.txt", line 1:');
  expect(paragraphs.at(-1)).toBe(
    "Don't reply to the thread or resolve it on GitHub: I'll do that.",
  );
});

test("a note on several threads of someone else's pull request is said to be about them all", () => {
  const paragraphs = threadsPrompt({ pull, threads: both, replies: [] }, "Are they?").split("\n\n");

  expect(paragraphs[1]).toMatch(/^This is about the 2 review threads below, on someone else's/u);
  expect(paragraphs.at(-1)).toBe(
    "Don't reply to the threads or resolve them on GitHub: I'll do that.",
  );
});

test("without a note, an agent's asked to address threads whoever's pull request they're of", () => {
  const sent = { threads: both, replies: [] };

  expect(threadsPrompt({ pull, ...sent })).toBe(threadsPrompt({ pull: own, ...sent }));
  expect(threadsPrompt({ pull, ...sent })).toMatch(/^Please address these 2 review threads/u);
});
