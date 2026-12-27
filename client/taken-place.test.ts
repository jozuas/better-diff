import { expect, test, vi } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import type { ListedThread } from "./pull-threads";
import { takenPlace } from "./taken-place";
import type { TakenPlace } from "./taken-place";

type Move = Parameters<typeof takenPlace>[0];

function listedOf(id: string, body = "Why?", path = "a.txt"): ListedThread {
  return {
    thread: pullThread({ id, comments: [threadComment({ body }), threadComment({ body: "So." })] }),
    path,
    place: undefined,
    inCommits: undefined,
    target: undefined,
    file: undefined,
  };
}

// What moves focus to a thread in the place of a comment gone, with where it's moved noted.
function noted(): TakenPlace & { move: ReturnType<typeof vi.fn<Move>> } {
  const move = vi.fn<Move>();

  return { move, ...takenPlace(move) };
}

const comment = { path: "a.txt", body: "Why?" };

function resting(): boolean {
  return true;
}

test("focus moves from the lines of a comment gone to the thread listed since on its file that starts with what it said, once", () => {
  const { move, list, ...taken } = noted();
  const before = [listedOf("same"), listedOf("other", "Hm.")];

  list(before);
  taken.await({ comment, isResting: resting });
  list([...before, listedOf("said", "So."), listedOf("elsewhere", "Why?", "b.txt")]);

  expect(move).not.toHaveBeenCalled();

  list([...before, listedOf("posted"), listedOf("later")]);
  list([...before, listedOf("posted"), listedOf("another")]);

  expect(move.mock.calls).toStrictEqual([["thread:posted"]]);
});

test("focus stays where it has moved on to by the time the thread's listed, also once it's back", () => {
  const { move, list, ...taken } = noted();
  let isResting = false;

  taken.await({ comment, isResting: () => isResting });
  list([listedOf("posted")]);
  isResting = true;
  list([]);
  list([listedOf("posted")]);

  expect(move).not.toHaveBeenCalled();
});

test("focus waits for the thread in the place of the last comment gone alone, and of none until one is", () => {
  const { move, list, ...taken } = noted();

  list([listedOf("first")]);
  taken.await({ comment, isResting: resting });
  taken.await({ comment: { path: "a.txt", body: "Hm." }, isResting: resting });
  list([listedOf("first"), listedOf("second")]);

  expect(move).not.toHaveBeenCalled();

  list([listedOf("third", "Hm.")]);

  expect(move.mock.calls).toStrictEqual([["thread:third"]]);
});

test("a thread of no comments takes no comment's place", () => {
  const { move, list, ...taken } = noted();

  taken.await({ comment, isResting: resting });
  list([{ ...listedOf("empty"), thread: pullThread({ id: "empty", comments: [] }) }]);

  expect(move).not.toHaveBeenCalled();
});
